(() => {
  "use strict";

  // Search indexing, highlighting, filtering, sorting, and query scheduling.
  globalThis[Symbol.for("nook.app.modules")].register("search", (app) => {

    const { api, storage, elements, library, ui } = app;
    const SEARCH_RENDER_DELAY = 150;
    const NOTE_CARD_PREVIEW_MAX_LENGTH = 1200;
    const SEARCH_PREVIEW_BEFORE = 58;
    const SEARCH_PREVIEW_AFTER = 110;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    const persistFilters = (...args) => api.persistFilters(...args);
    const persistSort = (...args) => api.persistSort(...args);
    const renderLibrary = (...args) => api.renderLibrary(...args);
    const renderSearchResults = (...args) => api.renderSearchResults(...args);
    const createElement = (...args) => api.createElement(...args);

    function normalizedSearchQuery() {
      return ui.query.trim().toLocaleLowerCase();
    }

    // Lowercasing can change string length (for example, "İ" becomes two code
    // units), so matches found in the lowercased text are mapped back to the
    // original text's offsets before slicing it.
    function lowercaseWithOffsets(text) {
      const lower = text.toLocaleLowerCase();
      if (lower.length === text.length) return { lower, start: (index) => index, end: (index) => index };
      const starts = [];
      const ends = [];
      let mapped = "";
      let position = 0;
      for (const character of text) {
        const originalEnd = position + character.length;
        const lowered = character.toLocaleLowerCase();
        for (let offset = 0; offset < lowered.length; offset += 1) {
          starts.push(position);
          ends.push(originalEnd);
        }
        mapped += lowered;
        position = originalEnd;
      }
      return {
        lower: mapped,
        start: (index) => (index < starts.length ? starts[index] : text.length),
        end: (index) => (index > 0 ? ends[Math.min(index, ends.length) - 1] : 0),
      };
    }

    function appendHighlightedText(element, value) {
      const text = String(value ?? "");
      const normalizedQuery = normalizedSearchQuery();

      if (!normalizedQuery) {
        element.textContent = text;
        return;
      }

      const { lower: normalizedText, start: originalStart, end: originalEnd } = lowercaseWithOffsets(text);
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      let matchIndex = normalizedText.indexOf(normalizedQuery);

      while (matchIndex !== -1) {
        const matchStart = originalStart(matchIndex);
        const matchEnd = originalEnd(matchIndex + normalizedQuery.length);
        fragment.append(document.createTextNode(text.slice(cursor, matchStart)));
        fragment.append(
          createElement("mark", {
            className: "search-highlight",
            text: text.slice(matchStart, matchEnd),
          }),
        );
        cursor = matchEnd;
        matchIndex = normalizedText.indexOf(normalizedQuery, matchIndex + normalizedQuery.length);
      }

      fragment.append(document.createTextNode(text.slice(cursor)));
      element.replaceChildren(fragment);
    }

    function normalizePreviewText(value) {
      return String(value || "").replace(/\s+/g, " ").trim();
    }

    function comparablePreviewText(value) {
      return normalizePreviewText(value).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    }

    // The card already shows the title, so an opening heading that repeats it
    // (or is its leading phrase) only duplicates it in the excerpt.
    function withoutTitleHeading(content, title) {
      const match = /^\s*#{1,6}[ \t]+([^\n]+?)[ \t#]*(?:\n|$)/.exec(content);
      if (!match) return content;
      const heading = comparablePreviewText(match[1]);
      const comparableTitle = comparablePreviewText(title);
      if (!heading || !comparableTitle) return content;
      const repeatsTitle = comparableTitle === heading || comparableTitle.startsWith(`${heading} `);
      return repeatsTitle ? content.slice(match[0].length) : content;
    }

    // Separates blocks that lost their line breaks, unless the previous block
    // already ends a sentence.
    function joinPreviewBlocks(text) {
      return String(text || "")
        .split("\n")
        .map(normalizePreviewText)
        .filter(Boolean)
        .reduce((joined, block) => {
          if (!joined) return block;
          return /[.!?:;…。！？]$/u.test(joined) ? `${joined} ${block}` : `${joined} · ${block}`;
        }, "");
    }

    function noteCardPreview(note) {
      const content = String(note?.content || "");
      const title = String(note?.title || "");
      const cached = library.previewIndex.get(note?.id);
      if (cached?.content === content && cached.title === title) return cached.preview;
      const source = withoutTitleHeading(content, title);
      const plainText = globalThis.NookMarkdown?.toPlainText
        ? globalThis.NookMarkdown.toPlainText(source, { preserveBlocks: true })
        : source;
      const normalized = joinPreviewBlocks(plainText);
      const preview = normalized.length > NOTE_CARD_PREVIEW_MAX_LENGTH
        ? `${normalized.slice(0, NOTE_CARD_PREVIEW_MAX_LENGTH).trimEnd()}…`
        : normalized;
      if (note?.id) library.previewIndex.set(note.id, { content, title, preview });
      return preview;
    }

    function syncNotePreviewIndex(notes = library.notes) {
      const currentContent = new Map(notes.map(({ id, content }) => [id, String(content || "")]));
      library.previewIndex.forEach((cached, id) => {
        if (currentContent.get(id) !== cached.content) library.previewIndex.delete(id);
      });
    }

    function previewForSearch(note) {
      const preview = noteCardPreview(note);
      const normalizedQuery = normalizedSearchQuery();
      if (!preview || !normalizedQuery) return preview || "No content yet.";

      const content = String(note?.content || "");
      const contentOffsets = lowercaseWithOffsets(content);
      const lowerMatchIndex = contentOffsets.lower.indexOf(normalizedQuery);
      if (lowerMatchIndex === -1) return preview;
      const rawMatchIndex = contentOffsets.start(lowerMatchIndex);
      const rawMatchEnd = contentOffsets.end(lowerMatchIndex + normalizedQuery.length);
      const excerptStart = Math.max(0, rawMatchIndex - SEARCH_PREVIEW_BEFORE * 2);
      const excerptEnd = Math.min(content.length, rawMatchEnd + SEARCH_PREVIEW_AFTER * 2);
      const rawExcerpt = content.slice(excerptStart, excerptEnd);
      const plainExcerpt = globalThis.NookMarkdown?.toPlainText
        ? globalThis.NookMarkdown.toPlainText(rawExcerpt)
        : rawExcerpt;
      const excerpt = normalizePreviewText(plainExcerpt);
      const excerptOffsets = lowercaseWithOffsets(excerpt);
      const lowerExcerptIndex = excerptOffsets.lower.indexOf(normalizedQuery);
      if (lowerExcerptIndex === -1) return preview;
      const matchIndex = excerptOffsets.start(lowerExcerptIndex);
      const matchEnd = excerptOffsets.end(lowerExcerptIndex + normalizedQuery.length);

      const start = Math.max(0, matchIndex - SEARCH_PREVIEW_BEFORE);
      const end = Math.min(excerpt.length, matchEnd + SEARCH_PREVIEW_AFTER);
      const leadingEllipsis = excerptStart > 0 || start > 0 ? "…" : "";
      const trailingEllipsis = excerptEnd < content.length || end < excerpt.length ? "…" : "";
      return `${leadingEllipsis}${excerpt.slice(start, end).trim()}${trailingEllipsis}`;
    }

    function resetToFirstPage() {
      ui.page = 1;
    }

    function clearSearchRenderTimer() {
      if (!ui.searchRenderTimer) return;
      window.clearTimeout(ui.searchRenderTimer);
      ui.searchRenderTimer = 0;
    }

    function scheduleSearchRender() {
      clearSearchRenderTimer();
      ui.searchRenderTimer = window.setTimeout(() => {
        ui.searchRenderTimer = 0;
        renderSearchResults();
      }, SEARCH_RENDER_DELAY);
    }

    function setTypeFilter(typeId) {
      ui.typeId = ui.typeId === typeId ? "all" : typeId;
      persistFilters();
      resetToFirstPage();
      renderLibrary({ motion: "filter" });
    }

    function toggleTagFilter(tagId) {
      if (ui.tagIds.has(tagId)) ui.tagIds.delete(tagId);
      else ui.tagIds.add(tagId);
      persistFilters();
      resetToFirstPage();
      renderLibrary({ motion: "filter" });
    }

    function toggleTodayFilter() {
      ui.todayOnly = !ui.todayOnly;
      persistFilters();
      resetToFirstPage();
      renderLibrary({ motion: "filter" });
    }

    function toggleUpdatedTodayFilter() {
      ui.updatedTodayOnly = !ui.updatedTodayOnly;
      persistFilters();
      resetToFirstPage();
      renderLibrary({ motion: "filter" });
    }

    function isDeletedNote(note) {
      return Boolean(note?.deletedAt);
    }

    function notesInActiveCollection() {
      return library.notes.filter((note) => ui.trashOnly === isDeletedNote(note));
    }

    function resetRegularFilters() {
      clearSearchRenderTimer();
      ui.query = "";
      ui.typeId = "all";
      ui.tagIds.clear();
      ui.todayOnly = false;
      ui.updatedTodayOnly = false;
      elements.search.value = "";
    }

    function showAllNotesSpace() {
      resetRegularFilters();
      ui.trashOnly = false;
      persistFilters();
      resetToFirstPage();
      renderLibrary({ motion: "filter" });
    }

    function showTrashSpace() {
      resetRegularFilters();
      ui.trashOnly = true;
      persistFilters();
      resetToFirstPage();
      renderLibrary({ motion: "filter" });
    }

    function clearFilters({ preserveSort = true } = {}) {
      resetRegularFilters();
      persistFilters();
      if (!preserveSort) {
        ui.sort = "created-desc";
        persistSort();
      }
      elements.search.value = "";
      elements.sort.value = ui.sort;
      resetToFirstPage();
      renderLibrary({ motion: "filter" });
    }

    function ensureUiReferencesAreValid() {
      const availableTypeIds = new Set(library.types.map(({ id }) => id));
      const availableTagIds = new Set(library.tags.map(({ id }) => id));
      const previousTypeId = ui.typeId;
      const previousTagIds = [...ui.tagIds];
      if (ui.typeId !== "all" && !availableTypeIds.has(ui.typeId)) ui.typeId = "all";
      ui.tagIds = new Set(previousTagIds.filter((tagId) => availableTagIds.has(tagId)));
      ui.selectedNoteTagIds = new Set(
        [...ui.selectedNoteTagIds].filter((tagId) => availableTagIds.has(tagId)),
      );
      if (ui.secondarySelectedNoteTagIds) {
        ui.secondarySelectedNoteTagIds = new Set(
          [...ui.secondarySelectedNoteTagIds].filter((tagId) => availableTagIds.has(tagId)),
        );
      }
      if (ui.secondaryNoteTypeId && !availableTypeIds.has(ui.secondaryNoteTypeId)) {
        ui.secondaryNoteTypeId = storage.FALLBACK_TYPE_ID;
      }
      if (ui.typeId !== previousTypeId || ui.tagIds.size !== previousTagIds.length) persistFilters();
    }

    function hasActiveFilters() {
      return Boolean(ui.query) || ui.typeId !== "all" || ui.tagIds.size > 0 || ui.todayOnly || ui.updatedTodayOnly;
    }

    function syncClearFiltersState() {
      elements.clearFilters.disabled = !hasActiveFilters();
    }

    function getVisibleNotes() {
      const normalizedQuery = normalizedSearchQuery();
      const selectedTagIds = [...ui.tagIds];
      const timestamps = new Map();
      const today = new Date();
      const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
      const tomorrowStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
      const notes = library.notes.filter((note) => {
        if (ui.trashOnly !== isDeletedNote(note)) return false;
        if (ui.typeId !== "all" && note.typeId !== ui.typeId) return false;
        if (selectedTagIds.some((tagId) => !note.tagIds.includes(tagId))) return false;
        const createdAt = Date.parse(note.createdAt);
        if (ui.todayOnly && (Number.isNaN(createdAt) || createdAt < todayStart || createdAt >= tomorrowStart)) return false;
        const updatedAt = Date.parse(note.updatedAt);
        if (ui.updatedTodayOnly && (Number.isNaN(updatedAt) || updatedAt < todayStart || updatedAt >= tomorrowStart)) return false;
        timestamps.set(note, { createdAt, updatedAt });
        if (!normalizedQuery) return true;
        const searchableText =
          library.searchIndex.get(note.id) || `${note.title}\n${note.content}`.toLocaleLowerCase();
        return searchableText.includes(normalizedQuery);
      });

      return notes.sort((left, right) => {
        if (left.isPinned !== right.isPinned) return left.isPinned ? -1 : 1;
        const leftTime = timestamps.get(left);
        const rightTime = timestamps.get(right);
        if (ui.sort === "title-asc" || ui.sort === "title-desc") {
          const direction = ui.sort === "title-asc" ? 1 : -1;
          const titleComparison = collator.compare(left.title, right.title);
          if (titleComparison) return titleComparison * direction;
        } else if (ui.sort === "updated-asc" || ui.sort === "updated-desc") {
          const direction = ui.sort === "updated-asc" ? 1 : -1;
          const updatedComparison = leftTime.updatedAt - rightTime.updatedAt;
          if (!Number.isNaN(updatedComparison) && updatedComparison) return updatedComparison * direction;
        } else {
          const direction = ui.sort === "created-asc" ? 1 : -1;
          const dateComparison = leftTime.createdAt - rightTime.createdAt;
          if (!Number.isNaN(dateComparison) && dateComparison) return dateComparison * direction;
        }

        const timestampComparison = rightTime.createdAt - leftTime.createdAt;
        if (!Number.isNaN(timestampComparison) && timestampComparison) return timestampComparison;
        return collator.compare(left.id, right.id);
      });
    }

    Object.assign(api, {
      normalizedSearchQuery,
      appendHighlightedText,
      previewForSearch,
      syncNotePreviewIndex,
      resetToFirstPage,
      clearSearchRenderTimer,
      scheduleSearchRender,
      setTypeFilter,
      toggleTagFilter,
      toggleTodayFilter,
      toggleUpdatedTodayFilter,
      isDeletedNote,
      notesInActiveCollection,
      resetRegularFilters,
      showAllNotesSpace,
      showTrashSpace,
      clearFilters,
      ensureUiReferencesAreValid,
      hasActiveFilters,
      syncClearFiltersState,
      getVisibleNotes,
    });
  });
})();
