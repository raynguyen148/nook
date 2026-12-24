globalThis[Symbol.for("nook.app.modules")].register("note-actions", (app) => {
  "use strict";

  // Note mutations shared by library cards, the editor, and Trash controls.
  const { api, storage, elements, library, ui } = app;

  const pluralize = (...args) => api.pluralize(...args);
  const requestConfirmation = (...args) => api.requestConfirmation(...args);
  const showError = (...args) => api.showError(...args);
  const showToast = (...args) => api.showToast(...args);
  const refreshLibrary = (...args) => api.refreshLibrary(...args);
  const isDeletedNote = (...args) => api.isDeletedNote(...args);

  function noteGuard(note) {
    return { expectedRevision: note.revision, expectedSnapshot: { ...note, tagIds: [...note.tagIds] } };
  }

  async function moveNoteToTrash(note, { preserveSidePicker = false } = {}) {
    if (!note || ui.noteSaveInFlight) return false;

    const guard = noteGuard(note);
    const discardsUnsavedEdits = ui.editingNoteId === note.id && api.hasUnsavedNoteChanges?.();
    if (discardsUnsavedEdits) {
      // An autosave behind the question would save the edits being discarded
      // and make the reviewed revision stale.
      api.clearNoteAutoSave?.();
      const confirmed = await requestConfirmation({
        title: "Move note and discard unsaved edits?",
        description: `“${note.title}” can be restored from Trash, but its unsaved edits cannot be recovered.`,
        confirmLabel: "Move to Trash",
        cancelLabel: "Keep editing",
      });
      if (!confirmed) {
        api.scheduleNoteAutoSave?.();
        return false;
      }
    }

    const keepPicker = preserveSidePicker && note.id !== ui.editingNoteId &&
      (api.isPaneNotePickerOpen?.("primary") ||
        (elements.secondaryPickerView && !elements.secondaryPickerView.classList.contains("is-hidden")));
    if (ui.dualPaneOpen && !keepPicker) {
      const sideClosed = await api.closeDualPane?.();
      if (!sideClosed || ui.dualPaneOpen) {
        if (discardsUnsavedEdits) api.scheduleNoteAutoSave?.();
        return false;
      }
    }

    try {
      const trashed = await storage.deleteNote(note.id, guard);
      const undoGuard = noteGuard(trashed);
      // Close before refreshing so reconciliation does not report the user's
      // own (already confirmed) Trash action as a removal elsewhere.
      if (ui.editingNoteId === note.id) api.closeNoteEditor?.({ discardStoredDraft: true });
      await refreshLibrary({ broadcast: true });
      showToast("Note moved to Trash.", "success", {
        label: "Undo",
        onClick: async () => {
          try {
            await storage.restoreNote(note.id, undoGuard);
            await refreshLibrary({ broadcast: true });
          } catch (error) {
            showError(error, "We could not undo moving this note to Trash.");
          }
        },
      });
      return true;
    } catch (error) {
      if (discardsUnsavedEdits) api.scheduleNoteAutoSave?.();
      showError(error, "We could not move this note to Trash.");
      return false;
    }
  }

  async function toggleNotePinned(note) {
    try {
      await storage.setNotePinned(note.id, !note.isPinned, noteGuard(note));
      await refreshLibrary({ broadcast: true });
      return true;
    } catch (error) {
      showError(error, "We could not update this note's pin state.");
      return false;
    }
  }

  async function restoreNoteWithFeedback(note) {
    try {
      await storage.restoreNote(note.id, noteGuard(note));
      await refreshLibrary({ broadcast: true });
      return true;
    } catch (error) {
      showError(error, "We could not restore this note.");
      return false;
    }
  }

  async function permanentlyDeleteNoteWithConfirmation(note) {
    const expectedMutationId = library.mutationId;
    if (!note || ui.noteSaveInFlight) return false;
    const confirmed = await requestConfirmation({
      title: "Delete note permanently?",
      description: `“${note.title}” will be deleted permanently from this browser. This cannot be undone.`,
      confirmLabel: "Delete permanently",
      cancelLabel: "Keep note",
    });
    if (!confirmed) return false;
    try {
      await storage.permanentlyDeleteNote(note.id, { expectedMutationId });
      await refreshLibrary({ broadcast: true });
      return true;
    } catch (error) {
      showError(error, "We could not permanently delete this note.");
      return false;
    }
  }

  async function emptyTrashWithConfirmation() {
    const expectedMutationId = library.mutationId;
    const trashedCount = library.notes.filter(isDeletedNote).length;
    if (!trashedCount) return false;
    const confirmed = await requestConfirmation({
      title: "Empty Trash?",
      description: `This will permanently delete ${pluralize(trashedCount, "note")} from this browser. This cannot be undone.`,
      confirmLabel: "Empty Trash",
      cancelLabel: "Keep Trash",
    });
    if (!confirmed) return false;
    try {
      await storage.emptyTrash({ expectedMutationId });
      await refreshLibrary({ broadcast: true });
      return true;
    } catch (error) {
      showError(error, "We could not empty Trash.");
      return false;
    }
  }

  Object.assign(api, {
    moveNoteToTrash,
    toggleNotePinned,
    restoreNoteWithFeedback,
    permanentlyDeleteNoteWithConfirmation,
    emptyTrashWithConfirmation,
  });
});
