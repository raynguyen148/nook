"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "../js/app/note-actions.js");
const source = fs.readFileSync(sourcePath, "utf8");

function fixture({ confirm = true, dirty = false } = {}) {
  const calls = [];
  let toastOptions = null;
  let installer;
  const context = { Symbol };
  context.globalThis = context;
  context[Symbol.for("nook.app.modules")] = {
    register(name, install) {
      assert.equal(name, "note-actions");
      installer = install;
    },
  };
  vm.runInNewContext(source, context, { filename: sourcePath });

  const storage = {
    async deleteNote(id, guard) {
      calls.push(["delete", id]);
      return { ...guard.expectedSnapshot, revision: guard.expectedRevision + 1, deletedAt: "2026-12-14" };
    },
    async restoreNote(id) { calls.push(["restore", id]); },
    async setNotePinned(id, pinned) { calls.push(["pin", id, pinned]); },
    async permanentlyDeleteNote(id) { calls.push(["permanent", id]); },
    async emptyTrash() { calls.push(["empty"]); return 1; },
  };
  const ui = { noteSaveInFlight: false, editingNoteId: "", dualPaneOpen: false };
  const api = {
    pluralize: (count, label) => `${count} ${label}${count === 1 ? "" : "s"}`,
    async requestConfirmation(options) { calls.push(["confirm", options.title]); return confirm; },
    showError(error, message) { calls.push(["error", message, error]); },
    showToast(message, tone, options) { calls.push(["toast", message, tone]); toastOptions = options; },
    async refreshLibrary(options) { calls.push(["refresh", options.broadcast]); },
    isDeletedNote: (note) => Boolean(note.deletedAt),
    hasUnsavedNoteChanges: () => dirty,
    closeNoteEditor(options) { calls.push(["close-editor", options.discardStoredDraft]); },
    async closeDualPane() { ui.dualPaneOpen = false; return true; },
  };
  const app = {
    api,
    storage,
    elements: { secondaryPickerView: { classList: { contains: () => true } } },
    library: { notes: [{ id: "note-1", deletedAt: "2026-09-28" }] },
    ui,
  };
  installer(app);
  return { api, calls, ui, storage, library: app.library, getToastOptions: () => toastOptions };
}

test("background refresh cannot renew an irreversible Trash confirmation", async () => {
  const f = fixture();
  for (const action of ["permanentlyDeleteNote", "emptyTrash"]) {
    f.library.mutationId = "reviewed";
    f.api.requestConfirmation = async () => {
      f.library.mutationId = "newer";
      return true;
    };
    let token;
    f.storage[action] = async (...args) => { token = args.at(-1).expectedMutationId; };
    await f.api[action + "WithConfirmation"](f.library.notes[0]);
    assert.equal(token, "reviewed");
  }
});

for (const action of ["trash", "restore"]) {
  test(`bulk ${action} validates the original selection even if refresh removes a row`, async () => {
    const source = fs.readFileSync(path.join(__dirname, "../js/app/bulk-actions.js"), "utf8");
    const trashOnly = action === "restore";
    const library = { notes: ["a", "b"].map(id => ({ id, revision: 1, tagIds: [], deletedAt: trashOnly ? "date" : null })) };
    const elements = new Proxy({}, {
      get(target, key) {
        return target[key] ??= {
          addEventListener(event, listener) { this[event] = listener; },
          classList: { toggle() {} }, setAttribute() {},
        };
      },
    });
    let pending;
    let submitted;
    const api = {
      getVisibleNotes: () => library.notes,
      renderNotes: () => api.syncBulkSelection(),
      runWorkflow(work) { pending = work(); },
      hasUnsavedNoteChanges: () => false,
      async requestConfirmation() {
        library.notes.shift();
        api.syncBulkSelection();
        assert.equal(elements.bulkSelectionCount.textContent, "1 selected");
        return true;
      },
      async refreshLibrary() {},
      showToast() {},
    };
    const storage = {
      async updateNotesBatch(selection, changes) {
        submitted = { ids: Array.from(selection, item => item.id), action: changes.action };
        return { changed: 2 };
      },
    };
    vm.runInNewContext(source, {
      window: { matchMedia: () => ({ matches: false, addEventListener() {} }) },
      [Symbol.for("nook.app.modules")]: {
        register(name, install) { install({ api, elements, library, storage, ui: { trashOnly } }); },
      },
    });
    api.bindBulkEvents();
    elements.bulkSelectResults.click();
    elements.bulkTrash.click();
    await pending;
    assert.deepEqual(submitted, { ids: ["a", "b"], action });
  });
}

test("a clean note moves directly to Trash and exposes Undo", async () => {
  const f = fixture();
  const note = { id: "note-1", title: "Example", isPinned: false, tagIds: [], revision: 1 };
  assert.equal(await f.api.moveNoteToTrash(note), true);
  assert.equal(f.calls.some(([name]) => name === "confirm"), false);
  assert.deepEqual(f.calls.slice(0, 3), [
    ["delete", "note-1"],
    ["refresh", true],
    ["toast", "Note moved to Trash.", "success"],
  ]);
  await f.getToastOptions().onClick();
  assert.deepEqual(f.calls.slice(-2), [["restore", "note-1"], ["refresh", true]]);
});

test("moving the open note confirms only when unsaved edits would be lost", async () => {
  const cancelled = fixture({ confirm: false, dirty: true });
  cancelled.ui.editingNoteId = "note-1";
  const note = { id: "note-1", title: "Draft", tagIds: [], revision: 1 };
  assert.equal(await cancelled.api.moveNoteToTrash(note), false);
  assert.deepEqual(cancelled.calls, [["confirm", "Move note and discard unsaved edits?"]]);

  const accepted = fixture({ confirm: true, dirty: true });
  accepted.ui.editingNoteId = "note-1";
  assert.equal(await accepted.api.moveNoteToTrash(note), true);
  // The editor closes before the refresh, so reconciliation never reports the
  // user's own Trash action as a removal elsewhere.
  assert.deepEqual(accepted.calls.slice(1, 4), [
    ["delete", "note-1"],
    ["close-editor", true],
    ["refresh", true],
  ]);
});

test("autosave waits while Trash asks to discard edits and resumes when the note stays", async () => {
  for (const [confirm, expected] of [[true, ["pause", "ask", "delete"]], [false, ["pause", "ask", "resume"]]]) {
    const f = fixture({ dirty: true });
    const steps = [];
    f.ui.editingNoteId = "a";
    f.api.clearNoteAutoSave = () => steps.push("pause");
    f.api.scheduleNoteAutoSave = () => steps.push("resume");
    f.api.requestConfirmation = async () => { steps.push("ask"); return confirm; };
    const remove = f.storage.deleteNote;
    f.storage.deleteNote = (...args) => { steps.push("delete"); return remove(...args); };
    assert.equal(await f.api.moveNoteToTrash({ id: "a", title: "Draft", tagIds: [], revision: 1 }), confirm);
    assert.deepEqual(steps, expected);
  }
  const failed = fixture({ dirty: true });
  let resumed = 0;
  failed.ui.editingNoteId = "a";
  failed.api.scheduleNoteAutoSave = () => { resumed += 1; };
  failed.storage.deleteNote = async () => { throw new Error("changed elsewhere"); };
  assert.equal(await failed.api.moveNoteToTrash({ id: "a", title: "Draft", tagIds: [], revision: 1 }), false);
  assert.equal(resumed, 1, "a rejected Trash action keeps autosave running for the open draft");
});

test("Trash keeps the reviewed snapshot and Undo uses the actual committed result", async () => {
  const f = fixture({ dirty: true });
  const note = { id: "a", revision: 2, tagIds: ["old"], content: "reviewed" };
  f.ui.editingNoteId = note.id;
  f.api.requestConfirmation = async () => {
    note.content = "newer";
    note.tagIds.push("new");
    return true;
  };
  f.storage.deleteNote = async (id, guard) => {
    assert.equal(guard.expectedSnapshot.content, "reviewed");
    assert.deepEqual(Array.from(guard.expectedSnapshot.tagIds), ["old"]);
    return { ...guard.expectedSnapshot, revision: 3, deletedAt: "2026-12-14" };
  };
  let undo;
  f.storage.restoreNote = async (id, guard) => { undo = guard; };
  assert.equal(await f.api.moveNoteToTrash(note), true);
  await f.getToastOptions().onClick();
  assert.equal(undo.expectedRevision, 3);
  assert.equal(undo.expectedSnapshot.deletedAt, "2026-12-14");
});

test("irreversible Trash actions still require confirmation", async () => {
  const f = fixture();
  assert.equal(await f.api.permanentlyDeleteNoteWithConfirmation({ id: "note-1", title: "Old" }), true);
  assert.equal(await f.api.emptyTrashWithConfirmation(), true);
  assert.deepEqual(f.calls.filter(([name]) => name === "confirm").map(([, title]) => title), [
    "Delete note permanently?",
    "Empty Trash?",
  ]);
  assert.ok(f.calls.some(([name]) => name === "permanent"));
  assert.ok(f.calls.some(([name]) => name === "empty"));
});
