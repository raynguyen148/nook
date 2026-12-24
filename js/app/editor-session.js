(() => {
  "use strict";

  const APP_MODULES_KEY = Symbol.for("nook.app.modules");
  const DRAFT_RECOVERY_PREFIX = "nook:editor-draft:v2:";
  const DRAFT_RECOVERY_VERSION = 2;
  const DRAFT_TAB_SESSION_KEY = "nook:editor-tab:v1";
  const DEFAULT_DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
  const DRAFT_FIELDS = Object.freeze(["id", "title", "typeId", "tagIds", "content"]);
  const SESSION_PHASES = Object.freeze({
    IDLE: "idle",
    DIRTY: "dirty",
    SAVING: "saving",
    SAVED: "saved",
    ERROR: "error",
    CONFLICT: "conflict",
    DISPOSED: "disposed",
  });

  let nextSessionNumber = 0;
  let cachedDefaultTabId = "";
  // Shared by both pane controllers and Draft Recovery. A failed local write
  // must not expose an older draft when the pane is closed or replaced.
  const temporaryDrafts = new Map();
  let temporaryLoaded = false;
  let onTemporaryChange = null;

  function loadTemporaryDrafts() {
    if (temporaryLoaded) return;
    temporaryLoaded = true;
    try {
      const tab = globalThis.sessionStorage;
      for (let index = 0; index < tab.length; index += 1) {
        const key = tab.key(index);
        if (key?.startsWith(DRAFT_RECOVERY_PREFIX)) temporaryDrafts.set(key, tab.getItem(key));
      }
    } catch { /* Memory remains available when browser storage is blocked. */ }
  }

  function clearTemporaryDraft(key) {
    if (!temporaryDrafts.delete(key)) return;
    try { globalThis.sessionStorage.removeItem(key); } catch { /* Best effort. */ }
    if (!temporaryDrafts.size) onTemporaryChange?.(false);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function getDefaultStorage() {
    try {
      return globalThis.localStorage;
    } catch {
      return null;
    }
  }

  function isValidRevision(value, { allowZero = true } = {}) {
    return Number.isInteger(value) && value >= (allowZero ? 0 : 1);
  }

  function assertRevision(value, label = "revision") {
    if (!isValidRevision(value)) {
      throw new TypeError(`${label} must be a non-negative integer.`);
    }
    return value;
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function normalizeTagIds(tagIds) {
    if (!Array.isArray(tagIds) || tagIds.some((tagId) => typeof tagId !== "string")) {
      throw new TypeError("Editor draft tagIds must be an array of strings.");
    }
    return [...new Set(tagIds.map((tagId) => tagId.trim()).filter(Boolean))];
  }

  function cloneDraft(value, label = "Editor draft") {
    if (!isPlainObject(value)) throw new TypeError(`${label} must be an object.`);
    DRAFT_FIELDS.forEach((field) => {
      if (field === "tagIds") return;
      if (typeof value[field] !== "string") {
        throw new TypeError(`${label}.${field} must be a string.`);
      }
    });
    return {
      id: value.id,
      title: value.title,
      typeId: value.typeId,
      tagIds: normalizeTagIds(value.tagIds),
      content: value.content,
    };
  }

  function emptyDraft() {
    return { id: "", title: "", typeId: "", tagIds: [], content: "" };
  }

  function draftKey(value) {
    return JSON.stringify(cloneDraft(value));
  }

  function draftsEqual(left, right) {
    if (!left || !right) return false;
    return draftKey(left) === draftKey(right);
  }

  function draftFromNote(note, label = "Note") {
    if (!isPlainObject(note)) throw new TypeError(`${label} must be an object.`);
    return cloneDraft({
      id: typeof note.id === "string" ? note.id : "",
      title: note.title,
      typeId: note.typeId,
      tagIds: note.tagIds,
      content: note.content,
    }, `${label} draft`);
  }

  function revisionFromNote(note, fallback = 0) {
    return isValidRevision(note?.revision, { allowZero: false })
      ? note.revision
      : fallback;
  }

  function safeError(error) {
    if (error instanceof Error) return error;
    const normalized = new Error(String(error?.message || error || "Save failed."));
    if (isPlainObject(error)) {
      Object.assign(normalized, error);
      if (typeof error.name === "string") normalized.name = error.name;
      if (typeof error.stack === "string") normalized.stack = error.stack;
    }
    return normalized;
  }

  function conflictLatest(error) {
    return error?.latestNote || error?.latest || error?.note || error?.current || null;
  }

  function makeSessionId(pane) {
    nextSessionNumber += 1;
    const normalizedPane = typeof pane === "string" && pane.trim() ? pane.trim() : "editor";
    return `${normalizedPane}-${Date.now().toString(36)}-${nextSessionNumber.toString(36)}`;
  }

  function makeTabId() {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return `tab-${globalThis.crypto.randomUUID()}`;
    }
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      const values = new Uint32Array(4);
      globalThis.crypto.getRandomValues(values);
      return `tab-${[...values].map((value) => value.toString(36)).join("-")}`;
    }
    return `${makeSessionId("tab")}-${Math.random().toString(36).slice(2)}`;
  }

  function defaultTabId() {
    if (cachedDefaultTabId) return cachedDefaultTabId;
    let sessionStore;
    try {
      sessionStore = globalThis.sessionStorage;
    } catch {
      sessionStore = null;
    }
    if (!sessionStore) {
      cachedDefaultTabId = makeTabId();
      return cachedDefaultTabId;
    }
    try {
      const existing = sessionStore.getItem(DRAFT_TAB_SESSION_KEY);
      if (existing) {
        cachedDefaultTabId = existing;
        return cachedDefaultTabId;
      }
      const created = makeTabId();
      sessionStore.setItem(DRAFT_TAB_SESSION_KEY, created);
      cachedDefaultTabId = created;
      return cachedDefaultTabId;
    } catch {
      cachedDefaultTabId = makeTabId();
      return cachedDefaultTabId;
    }
  }

  function createDraftRecoveryStore({
    storage = getDefaultStorage(),
    now = () => Date.now(),
    maxAgeMs = DEFAULT_DRAFT_MAX_AGE_MS,
    tabId = "",
  } = {}) {
    loadTemporaryDrafts();
    const resolvedTabId = String(tabId || defaultTabId());
    const imageProtections = new Map();

    function protectImages(key, contents, savedAt, force = false) {
      const imageStorage = globalThis.PersonalNotesStorage;
      if (!imageStorage?.protectDraftAttachments) return;
      const signature = [...new Set(contents.flatMap(imageStorage.attachmentIds))].sort().join("\n");
      const previous = imageProtections.get(key);
      if (!force && ((!signature && !previous) || (previous?.signature === signature && Date.now() - previous.at < 60 * 60 * 1000))) return;
      const protection = { signature, at: Date.now() };
      imageProtections.set(key, protection);
      // Binary references also survive localStorage quota/write failures. These
      // small IndexedDB pins are updated only when the image set changes/hourly.
      void imageStorage.protectDraftAttachments(key, contents, savedAt).then(() => {
        if (!signature && imageProtections.get(key) === protection) imageProtections.delete(key);
      }).catch(() => {
        if (imageProtections.get(key) === protection) imageProtections.delete(key);
      });
    }
    const resolvedMaxAge = Number.isFinite(maxAgeMs) && maxAgeMs >= 0
      ? maxAgeMs
      : DEFAULT_DRAFT_MAX_AGE_MS;

    function normalizeIdentity(identity) {
      if (typeof identity === "string" && identity.trim()) {
        return { tabId: resolvedTabId, pane: "editor", sessionId: identity.trim() };
      }
      if (!isPlainObject(identity)) return null;
      const sessionId = identity.sessionId ?? identity.id;
      const pane = identity.pane ?? identity.kind ?? "editor";
      const identityTabId = identity.tabId ?? identity.tab ?? resolvedTabId;
      if (
        typeof sessionId !== "string" || !sessionId.trim() ||
        typeof pane !== "string" || !pane.trim() ||
        typeof identityTabId !== "string" || !identityTabId.trim()
      ) return null;
      return {
        tabId: identityTabId.trim(),
        pane: pane.trim(),
        sessionId: sessionId.trim(),
      };
    }

    function encodePart(value) {
      return encodeURIComponent(value);
    }

    function decodePart(value) {
      return decodeURIComponent(value);
    }

    function keyFor(identity) {
      const normalized = normalizeIdentity(identity);
      if (!normalized) return "";
      return `${DRAFT_RECOVERY_PREFIX}${encodePart(normalized.tabId)}:${encodePart(normalized.pane)}:${encodePart(normalized.sessionId)}`;
    }

    function identityFromKey(key) {
      if (typeof key !== "string" || !key.startsWith(DRAFT_RECOVERY_PREFIX)) return null;
      const encoded = key.slice(DRAFT_RECOVERY_PREFIX.length).split(":");
      if (encoded.length !== 3 || encoded.some((part) => !part)) return null;
      try {
        return {
          tabId: decodePart(encoded[0]),
          pane: decodePart(encoded[1]),
          sessionId: decodePart(encoded[2]),
        };
      } catch {
        return null;
      }
    }

    function clockMs() {
      const value = typeof now === "function" ? now() : Date.now();
      if (typeof value === "number") return value;
      const parsed = Date.parse(String(value));
      return Number.isNaN(parsed) ? Date.now() : parsed;
    }

    function timestampMs(value) {
      if (typeof value !== "string") return NaN;
      const parsed = Date.parse(value);
      return Number.isNaN(parsed) ? NaN : parsed;
    }

    function validateRecord(value, { key = "", checkAge = false } = {}) {
      if (!isPlainObject(value) || value.version !== DRAFT_RECOVERY_VERSION) return null;
      if (
        typeof value.tabId !== "string" || !value.tabId.trim() ||
        typeof value.pane !== "string" || !value.pane.trim() ||
        typeof value.sessionId !== "string" || !value.sessionId.trim()
      ) return null;
      const identity = normalizeIdentity({
        tabId: value.tabId,
        pane: value.pane,
        sessionId: value.sessionId,
      });
      if (!identity || !timestampMs(value.savedAt)) return null;
      if (!isValidRevision(value.baseRevision)) return null;
      let draft;
      let committedSnapshot = null;
      try {
        draft = cloneDraft(value.draft, "Recovery draft");
        if (value.committedSnapshot) committedSnapshot = cloneDraft(value.committedSnapshot);
      } catch {
        return null;
      }
      if (checkAge && clockMs() - timestampMs(value.savedAt) > resolvedMaxAge) return null;
      const expectedKey = keyFor(identity);
      if (key && expectedKey !== key) return null;
      return {
        key: expectedKey,
        version: DRAFT_RECOVERY_VERSION,
        tabId: identity.tabId,
        pane: identity.pane,
        sessionId: identity.sessionId,
        savedAt: value.savedAt,
        baseRevision: value.baseRevision,
        draft,
        committedSnapshot,
        conflicted: value.conflicted === true,
        sources: Array.isArray(value.sources) ? value.sources.filter((source) =>
          typeof source?.key === "string" && source.key.startsWith(DRAFT_RECOVERY_PREFIX) && Number.isFinite(timestampMs(source.savedAt)),
        ).map(({ key: sourceKey, savedAt }) => ({ key: sourceKey, savedAt })) : [],
      };
    }

    function removeKey(key) {
      if (!key || !key.startsWith(DRAFT_RECOVERY_PREFIX)) return false;
      const temporary = temporaryDrafts.get(key);
      let raw = temporary || "";
      let savedAt = nowIso();
      try {
        raw ||= storage?.getItem(key) || "";
        savedAt = JSON.parse(raw || "null")?.savedAt || savedAt;
      } catch { /* Malformed recovery can still be discarded. */ }
      try {
        storage?.removeItem(key);
      } catch {
        if (!temporary) return false;
      }
      clearTemporaryDraft(key);
      if (imageProtections.has(key) || raw.includes("nook-asset:")) protectImages(key, [], savedAt, true);
      return true;
    }

    function parseRecord(key, raw) {
      if (!raw) return null;
      try {
        return validateRecord(JSON.parse(raw), { key, checkAge: true });
      } catch {
        return null;
      }
    }

    function readKey(key, prune = true) {
      if (!key) return null;
      let raw;
      try { raw = storage?.getItem(key); } catch { /* Try the tab copy. */ }
      const persisted = parseRecord(key, raw);
      if (temporaryDrafts.has(key)) {
        const temporary = parseRecord(key, temporaryDrafts.get(key));
        // Another tab may have updated the source since this copy was made.
        if (temporary && (!persisted || timestampMs(temporary.savedAt) > timestampMs(persisted.savedAt))) {
          return { ...temporary, temporary: true };
        }
        if (prune) clearTemporaryDraft(key);
      }
      if (raw && !persisted && prune) removeKey(key);
      return persisted;
    }

    function read(identity) {
      return readKey(keyFor(identity));
    }

    function write(identity, draft, { baseRevision = 0, savedAt = "", committedSnapshot = null, conflicted = false, sources = [] } = {}) {
      const normalizedIdentity = normalizeIdentity(identity);
      if (!normalizedIdentity) return false;
      const key = keyFor(normalizedIdentity);
      let normalizedDraft;
      try {
        normalizedDraft = cloneDraft(draft);
        assertRevision(baseRevision, "baseRevision");
        if (!savedAt) {
          const previous = read(identity);
          savedAt = new Date(Math.max(clockMs(), (timestampMs(previous?.savedAt) || 0) + 1)).toISOString();
        }
        if (!timestampMs(savedAt)) throw new TypeError("savedAt must be an ISO timestamp.");
      } catch {
        return false;
      }
      const record = {
        version: DRAFT_RECOVERY_VERSION,
        tabId: normalizedIdentity.tabId,
        pane: normalizedIdentity.pane,
        sessionId: normalizedIdentity.sessionId,
        savedAt,
        baseRevision,
        draft: normalizedDraft,
        committedSnapshot: committedSnapshot ? cloneDraft(committedSnapshot) : null,
        conflicted,
        sources,
      };
      protectImages(key, [normalizedDraft.content, committedSnapshot?.content || ""], savedAt);
      const raw = JSON.stringify(record);
      try {
        storage.setItem(key, raw);
        clearTemporaryDraft(key);
        return true;
      } catch {
        const first = !temporaryDrafts.size;
        temporaryDrafts.set(key, raw);
        try { globalThis.sessionStorage.setItem(key, raw); } catch { /* Memory only. */ }
        if (first) onTemporaryChange?.(true);
        return false;
      }
    }

    function remove(identityOrKey) {
      const key = typeof identityOrKey === "string" && identityOrKey.startsWith(DRAFT_RECOVERY_PREFIX)
        ? identityOrKey
        : keyFor(identityOrKey);
      return removeKey(key);
    }

    function removeUnchanged(source) {
      const identity = identityFromKey(source?.key);
      const record = identity && read(identity);
      return record?.savedAt === source?.savedAt ? removeKey(source.key) : false;
    }

    function enumerate({ prune = true } = {}) {
      const keys = new Set(temporaryDrafts.keys());
      try {
        const length = storage?.length || 0;
        for (let index = 0; index < length; index += 1) {
          const key = storage.key(index);
          if (key?.startsWith(DRAFT_RECOVERY_PREFIX)) keys.add(key);
        }
      } catch { /* Still expose all tab-only copies. */ }
      return [...keys].map((key) => readKey(key, prune)).filter(Boolean);
    }

    function prune() {
      enumerate({ prune: true });
      return true;
    }

    // Drafts live outside IndexedDB. Compare the actual copies (including
    // fallback writes) without pruning anything while a reset is pending.
    function prepareReset(legacyKey, isOpen) {
      function capture() {
        const copies = new Map();
        try {
          for (let index = 0; index < storage.length; index += 1) {
            const key = storage.key(index);
            if (key === legacyKey || key?.startsWith(DRAFT_RECOVERY_PREFIX)) {
              copies.set(key, storage.getItem(key));
            }
          }
        } catch {
          throw new Error("Cannot check recovery drafts. Allow browser storage before deleting all data.");
        }
        return copies;
      }

      const saved = capture();
      const temporary = new Map(temporaryDrafts);
      function matches(before, after) {
        return before.size === after.size && [...before].every(([key, raw]) => after.get(key) === raw);
      }

      function check() {
        if (!matches(saved, capture()) || !matches(temporary, temporaryDrafts)) {
          throw new Error("Recovery drafts changed. Reopen Delete all data to review the latest drafts.");
        }
        if (enumerate({ prune: false }).some(isOpen)) {
          throw new Error("A draft is open. Save or close drafts in all Nook tabs before deleting all data.");
        }
      }

      function cleanup() {
        // A writer can still run between the transaction and its completion.
        try {
          check();
          for (const [key, raw] of saved) {
            if (storage.getItem(key) !== raw) return false;
            storage.removeItem(key);
          }
          for (const [key, raw] of temporary) {
            if (temporaryDrafts.get(key) !== raw) return false;
            clearTemporaryDraft(key);
          }
          return true;
        } catch {
          return false;
        }
      }

      return { check, cleanup };
    }

    return Object.freeze({
      prefix: DRAFT_RECOVERY_PREFIX,
      version: DRAFT_RECOVERY_VERSION,
      tabId: resolvedTabId,
      keyFor,
      validate: (value, options) => validateRecord(value, options),
      read,
      write,
      remove,
      removeUnchanged,
      prepareReset,
      enumerate,
      prune,
    });
  }

  function createEditorSession({
    storage,
    pane = "editor",
    sessionId = makeSessionId(pane),
    noteId = "",
    baseRevision = 0,
    committed = null,
    committedSnapshot = committed,
    draft = null,
    currentDraft = draft,
    recoveryStore = null,
    draftRecoveryStore = recoveryStore,
    recoveryIdentity = null,
    recoverySources = [],
    initialConflict = null,
  } = {}) {
    const saveNote = typeof storage === "function"
      ? storage
      : storage?.saveNote || storage?.save;
    if (typeof saveNote !== "function") {
      throw new TypeError("createEditorSession requires an injected storage.saveNote function.");
    }

    const normalizedPane = typeof pane === "string" && pane.trim() ? pane.trim() : "editor";
    const normalizedSessionId = String(sessionId || makeSessionId(normalizedPane));
    let token = Object.freeze({ pane: normalizedPane, sessionId: normalizedSessionId });
    let disposed = false;
    let revision = assertRevision(baseRevision, "baseRevision");
    let committedDraft = committedSnapshot == null ? null : cloneDraft(committedSnapshot, "Committed draft");
    let draftValue = currentDraft == null
      ? (committedDraft ? cloneDraft(committedDraft) : emptyDraft())
      : cloneDraft(currentDraft, "Current draft");
    if (revision === 0 && isValidRevision(committedSnapshot?.revision, { allowZero: false })) {
      revision = committedSnapshot.revision;
    }
    let noteKey = typeof noteId === "string" && noteId
      ? noteId
      : (committedDraft?.id || draftValue.id || "");
    let draftVersion = 0;
    let saveSequence = 0;
    let phase = draftsEqual(draftValue, committedDraft) ? SESSION_PHASES.SAVED : SESSION_PHASES.DIRTY;
    if (!committedDraft && !draftValue.title && !draftValue.typeId && !draftValue.content && !draftValue.tagIds.length) {
      phase = SESSION_PHASES.IDLE;
    }
    let lastError = null;
    let conflict = initialConflict ? {
      code: "NOTE_CONFLICT",
      deleted: initialConflict.deleted === true,
      latest: cloneDraft(initialConflict.latest || committedDraft || draftValue),
      latestRevision: revision,
      draft: cloneDraft(draftValue),
      attemptedDraft: cloneDraft(draftValue),
      expectedRevision: initialConflict.expectedRevision ?? revision,
      saveSequence: 0,
    } : null;
    if (conflict) phase = SESSION_PHASES.CONFLICT;
    let activeIntent = null;
    let pendingIntent = null;
    let recovery = draftRecoveryStore;
    let recoveryFailed = false;
    const identity = recoveryIdentity || {
      pane: normalizedPane,
      sessionId: normalizedSessionId,
    };

    function isCurrent(candidate = token) {
      return !disposed && candidate === token;
    }

    function isDirty() {
      if (committedDraft) return !draftsEqual(draftValue, committedDraft);
      return Boolean(
        draftValue.id ||
        draftValue.title.trim() ||
        draftValue.typeId ||
        draftValue.tagIds.length ||
        draftValue.content,
      );
    }

    function recoverySync() {
      if (!recovery) return;
      const hasRecoveryContent = draftValue.id || draftValue.title.trim() || draftValue.content || draftValue.tagIds.length;
      if ((isDirty() || conflict) && hasRecoveryContent) {
        recoveryFailed = recovery.write(identity, draftValue, { baseRevision: revision, committedSnapshot: committedDraft,
          conflicted: Boolean(conflict), sources: recoverySources }) === false;
      } else {
        recoveryFailed = false;
        recovery.remove(identity);
        if (!isDirty() && !conflict) recoverySources.forEach((source) => recovery.removeUnchanged?.(source));
      }
    }

    function stateSnapshot() {
      return {
        pane: normalizedPane,
        sessionId: normalizedSessionId,
        token,
        noteId: noteKey,
        baseRevision: revision,
        committedSnapshot: committedDraft ? cloneDraft(committedDraft) : null,
        currentDraft: cloneDraft(draftValue),
        draftVersion,
        saveSequence,
        phase,
        status: phase,
        dirty: isDirty(),
        saving: Boolean(activeIntent),
        conflict: conflict
          ? {
              code: conflict.code,
              deleted: conflict.deleted === true,
              latest: cloneDraft(conflict.latest),
              latestRevision: conflict.latestRevision,
              draft: cloneDraft(conflict.draft),
              attemptedDraft: cloneDraft(conflict.attemptedDraft),
              expectedRevision: conflict.expectedRevision,
              saveSequence: conflict.saveSequence,
            }
          : null,
        error: lastError,
      };
    }

    function markPhase() {
      if (disposed) {
        phase = SESSION_PHASES.DISPOSED;
        return;
      }
      if (conflict) {
        phase = SESSION_PHASES.CONFLICT;
        return;
      }
      if (activeIntent) {
        phase = SESSION_PHASES.SAVING;
        return;
      }
      if (isDirty()) {
        phase = SESSION_PHASES.DIRTY;
        return;
      }
      phase = committedDraft ? SESSION_PHASES.SAVED : SESSION_PHASES.IDLE;
    }

    function updateDraft(nextDraft, { preserveConflict = true } = {}) {
      if (disposed) return { ignored: true, state: stateSnapshot() };
      const candidate = typeof nextDraft === "function"
        ? nextDraft(cloneDraft(draftValue))
        : nextDraft;
      const normalized = cloneDraft(candidate, "Current draft");
      const changed = !draftsEqual(normalized, draftValue);
      if (changed) {
        draftValue = normalized;
        draftVersion += 1;
        lastError = null;
        if (!preserveConflict) conflict = null;
        markPhase();
        recoverySync();
      }
      return { changed, state: stateSnapshot() };
    }

    function captureIntent(options = {}) {
      const sequence = ++saveSequence;
      const capturedDraft = cloneDraft(draftValue);
      return {
        sequence,
        token,
        pane: normalizedPane,
        sessionId: normalizedSessionId,
        noteId: noteKey,
        draft: capturedDraft,
        draftVersion,
        baseRevision: revision,
        committedDraft: committedDraft ? cloneDraft(committedDraft) : null,
        expectedRevision: isValidRevision(options.expectedRevision)
          ? options.expectedRevision
          : (capturedDraft.id ? revision : undefined),
      };
    }

    function storageInput(intent) {
      const input = {
        ...cloneDraft(intent.draft),
      };
      if (intent.expectedRevision !== undefined && input.id) input.expectedRevision = intent.expectedRevision;
      if (intent.committedDraft && input.id) input.expectedSnapshot = cloneDraft(intent.committedDraft);
      return input;
    }

    function latestFromConflictError(error, fallbackDraft) {
      const latest = conflictLatest(error);
      if (!latest) return null;
      const fallbackRevision = isValidRevision(error?.latestRevision, { allowZero: false })
        ? error.latestRevision
        : revision;
      try {
        return {
          note: latest,
          draft: draftFromNote(latest, "Conflict latest note"),
          revision: revisionFromNote(latest, fallbackRevision),
        };
      } catch {
        return {
          note: null,
          draft: cloneDraft(fallbackDraft),
          revision: fallbackRevision,
        };
      }
    }

    function makeResult(status, intent, extra = {}) {
      return {
        status,
        sequence: intent?.sequence ?? null,
        sessionId: normalizedSessionId,
        token: intent?.token || token,
        noteId: noteKey,
        draftVersion,
        dirty: isDirty(),
        ...extra,
      };
    }

    function settleWaiters(waiters, result) {
      waiters.splice(0).forEach((resolve) => resolve(result));
    }

    function executeIntent(intent, waiters = []) {
      if (disposed || !isCurrent(intent.token)) {
        const result = makeResult("stale", intent, { ignored: true });
        settleWaiters(waiters, result);
        return Promise.resolve(result);
      }

      // A queued save should capture the latest draft and revision at the
      // moment it starts. This keeps input typed during the previous save.
      if (intent.queued) {
        intent.draft = cloneDraft(draftValue);
        intent.draftVersion = draftVersion;
        intent.baseRevision = revision;
        intent.expectedRevision = intent.draft.id ? revision : undefined;
        intent.committedDraft = committedDraft ? cloneDraft(committedDraft) : null;
        intent.noteId = noteKey;
      }

      activeIntent = intent;
      lastError = null;
      markPhase();
      const input = storageInput(intent);
      const savePromise = Promise.resolve().then(() => saveNote.call(storage, input));
      return savePromise.then((savedValue) => {
        if (disposed || !isCurrent(intent.token)) {
          activeIntent = null;
          const result = makeResult("stale", intent, { ignored: true });
          settleWaiters(waiters, result);
          return result;
        }

        activeIntent = null;
        const savedNote = isPlainObject(savedValue) ? savedValue : input;
        const savedDraft = draftFromNote({
          ...savedNote,
          id: typeof savedNote.id === "string" ? savedNote.id : intent.draft.id,
          title: typeof savedNote.title === "string" ? savedNote.title : intent.draft.title,
          typeId: typeof savedNote.typeId === "string" ? savedNote.typeId : intent.draft.typeId,
          tagIds: Array.isArray(savedNote.tagIds) ? savedNote.tagIds : intent.draft.tagIds,
          content: typeof savedNote.content === "string" ? savedNote.content : intent.draft.content,
        }, "Saved note");
        noteKey = savedDraft.id;
        revision = revisionFromNote(savedNote, intent.draft.id ? revision + 1 : 1);
        committedDraft = savedDraft;
        conflict = null;
        lastError = null;
        const currentMatchesCapture = draftVersion === intent.draftVersion && draftsEqual(draftValue, intent.draft);
        if (currentMatchesCapture) {
          // A newly-created note receives its durable id from storage. Keep the
          // in-memory draft aligned with that committed identity so the session
          // does not become dirty immediately after a successful first save.
          draftValue = cloneDraft(savedDraft);
        }
        markPhase();
        recoverySync();
        const result = makeResult("saved", intent, {
          savedNote: { ...savedValue, ...savedDraft, revision },
          currentMatchesCapture,
        });
        settleWaiters(waiters, result);

        if (pendingIntent) {
          const queued = pendingIntent;
          pendingIntent = null;
          queued.intent.queued = true;
          executeIntent(queued.intent, queued.waiters);
        } else {
          markPhase();
        }
        return result;
      }).catch((rawError) => {
        if (disposed || !isCurrent(intent.token)) {
          activeIntent = null;
          const result = makeResult("stale", intent, { ignored: true });
          settleWaiters(waiters, result);
          return result;
        }

        activeIntent = null;
        const error = safeError(rawError);
        if (error.code === "NOTE_CONFLICT") {
          const deleted = !error.latestNote;
          const latest = latestFromConflictError(error, intent.draft) || {
            note: null,
            draft: committedDraft ? cloneDraft(committedDraft) : cloneDraft(intent.draft),
            revision,
          };
          committedDraft = latest.draft;
          revision = latest.revision;
          noteKey = latest.draft.id || noteKey;
          conflict = {
            code: "NOTE_CONFLICT",
            deleted,
            latest: latest.draft,
            latestRevision: latest.revision,
            draft: cloneDraft(draftValue),
            attemptedDraft: cloneDraft(intent.draft),
            expectedRevision: intent.expectedRevision,
            saveSequence: intent.sequence,
          };
          lastError = error;
          markPhase();
          recoverySync();
          const result = makeResult("conflict", intent, {
            error,
            latest: latest.draft,
            latestNote: latest.note ? { ...latest.note } : null,
            latestRevision: latest.revision,
            deleted,
          });
          settleWaiters(waiters, result);
          if (pendingIntent) {
            settleWaiters(pendingIntent.waiters, result);
            pendingIntent = null;
          }
          return result;
        }

        lastError = error;
        conflict = null;
        phase = SESSION_PHASES.ERROR;
        recoverySync();
        const result = makeResult("error", intent, { error });
        settleWaiters(waiters, result);
        if (pendingIntent) {
          settleWaiters(pendingIntent.waiters, result);
          pendingIntent = null;
        }
        return result;
      });
    }

    function save(options = {}) {
      if (disposed) return Promise.resolve(makeResult("stale", null, { ignored: true }));
      if (conflict && !options.force) {
        return Promise.resolve(makeResult("conflict", null, {
          error: lastError,
          latest: cloneDraft(conflict.latest),
          latestRevision: conflict.latestRevision,
          latestNote: null,
          deleted: conflict.deleted === true,
        }));
      }
      if (!options.force && !isDirty() && !activeIntent) {
        markPhase();
        return Promise.resolve(makeResult("noop", null, { skipped: true }));
      }
      const intent = captureIntent(options);
      if (activeIntent) {
        if (pendingIntent) {
          pendingIntent.intent = intent;
        } else {
          pendingIntent = { intent, waiters: [] };
        }
        intent.queued = true;
        markPhase();
        recoverySync();
        return new Promise((resolve) => {
          pendingIntent.waiters.push(resolve);
        });
      }
      return executeIntent(intent);
    }

    function resolveConflict(strategy = "keep-editing") {
      if (!conflict) return Promise.resolve(makeResult("noop", null, { skipped: true }));
      if (strategy === "view-latest" || strategy === "latest" || strategy === "discard-local") {
        if (conflict.deleted) {
          markPhase();
          return Promise.resolve(makeResult("keep-editing", null, { deleted: true }));
        }
        draftValue = cloneDraft(conflict.latest);
        committedDraft = cloneDraft(conflict.latest);
        revision = conflict.latestRevision;
        noteKey = draftValue.id;
        draftVersion += 1;
        conflict = null;
        lastError = null;
        markPhase();
        recoverySync();
        return Promise.resolve(makeResult("view-latest", null));
      }
      if (strategy === "keep-mine" || strategy === "mine" || strategy === "retry") {
        if (conflict.deleted) {
          noteKey = "";
          revision = 0;
          committedDraft = null;
          draftValue = { ...cloneDraft(draftValue), id: "" };
          draftVersion += 1;
          conflict = null;
          lastError = null;
          markPhase();
          recoverySync();
          return save({ force: true });
        }
        committedDraft = cloneDraft(conflict.latest);
        revision = conflict.latestRevision;
        noteKey = committedDraft.id || noteKey;
        conflict = null;
        lastError = null;
        markPhase();
        recoverySync();
        return save({ force: true });
      }
      markPhase();
      return Promise.resolve(makeResult("keep-editing", null));
    }

    function applyExternalSnapshot(note) {
      if (disposed) return { ignored: true, state: stateSnapshot() };
      const latest = draftFromNote(note, "External note");
      const latestRevision = revisionFromNote(note, revision);
      if (latestRevision === revision && draftsEqual(latest, committedDraft)) return { ignored: true, state: stateSnapshot() };
      if (isDirty() || activeIntent) {
        const expectedRevision = revision;
        committedDraft = latest;
        revision = latestRevision;
        noteKey = latest.id || noteKey;
        conflict = {
          code: "NOTE_CONFLICT",
          deleted: false,
          latest: cloneDraft(latest),
          latestRevision,
          draft: cloneDraft(draftValue),
          attemptedDraft: cloneDraft(draftValue),
          expectedRevision,
          saveSequence,
        };
        markPhase();
        recoverySync();
        return { conflict: true, state: stateSnapshot() };
      }
      committedDraft = latest;
      draftValue = cloneDraft(latest);
      revision = latestRevision;
      noteKey = latest.id || noteKey;
      draftVersion += 1;
      conflict = null;
      lastError = null;
      markPhase();
      recoverySync();
      return { applied: true, state: stateSnapshot() };
    }

    function dispose() {
      if (disposed) return;
      if (isDirty()) recoverySync();
      disposed = true;
      activeIntent = null;
      token = Object.freeze({ pane: normalizedPane, sessionId: `${normalizedSessionId}:disposed` });
      phase = SESSION_PHASES.DISPOSED;
      if (pendingIntent) {
        settleWaiters(
          pendingIntent.waiters,
          makeResult("stale", pendingIntent.intent, { ignored: true }),
        );
        pendingIntent = null;
      }
    }

    const session = {
      get token() { return token; },
      get pane() { return normalizedPane; },
      get sessionId() { return normalizedSessionId; },
      get noteId() { return noteKey; },
      get baseRevision() { return revision; },
      get committedSnapshot() { return committedDraft ? cloneDraft(committedDraft) : null; },
      get currentDraft() { return cloneDraft(draftValue); },
      get draftVersion() { return draftVersion; },
      get saveSequence() { return saveSequence; },
      get phase() { return phase; },
      get status() { return phase; },
      get dirty() { return isDirty(); },
      get recoveryFailed() { return recoveryFailed; },
      get saving() { return Boolean(activeIntent); },
      get conflict() { return stateSnapshot().conflict; },
      getState: stateSnapshot,
      isCurrent,
      isDirty,
      hasUnsavedChanges: isDirty,
      captureDraft: () => cloneDraft(draftValue),
      updateDraft,
      setDraft: updateDraft,
      save,
      retryKeepMine: () => resolveConflict("keep-mine"),
      keepMine: () => resolveConflict("keep-mine"),
      viewLatest: () => resolveConflict("view-latest"),
      keepEditing: () => resolveConflict("keep-editing"),
      resolveConflict,
      discardRecovery() {
        recovery?.remove(identity);
        recoverySources.forEach((source) => recovery?.removeUnchanged?.(source));
      },
      applyExternalSnapshot,
      receiveExternalSnapshot: applyExternalSnapshot,
      dispose,
    };

    recoverySync();
    return Object.freeze(session);
  }

  const registry = globalThis[APP_MODULES_KEY];
  registry.register("editor-session", (app) => {
    Object.assign(app.api, {
      createEditorSession,
      createDraftRecoveryStore,
      hasTemporaryDrafts: () => temporaryDrafts.size > 0,
      watchTemporaryDrafts(listener) {
        onTemporaryChange = listener;
        listener(temporaryDrafts.size > 0);
      },
      editorSessionPhases: SESSION_PHASES,
    });
  });
})();
