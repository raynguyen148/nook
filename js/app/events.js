globalThis[Symbol.for("nook.app.modules")].register("events", (app) => {
  "use strict";

  // Event registration and the final application bootstrap.
  const APP_MODULES_KEY = Symbol.for("nook.app.modules");
  const { api, storage, elements, library, ui, constants, shared } = app;
  const {
    NOTE_PREVIEW_LINES_DEFAULT,
    NOTE_PREVIEW_LINES_STORAGE_KEY,
    NOTE_DETAIL_FONT_SIZE_DEFAULT,
    NOTE_DETAIL_FONT_SIZE_STORAGE_KEY,
    CODE_WRAP_STORAGE_KEY,
    MOTION,
    THEME_STORAGE_KEY,
    THEMES,
  } = constants;
  const { openColorPickers } = shared;
  const {
    getNextTheme,
    enhanceThemePicker,
    closeThemePicker,
    toggleThemePicker,
    setThemePickerValue,
    handleThemePickerTriggerKeydown,
    handleThemePickerMenuClick,
    handleThemePickerMenuPreload,
    handleThemeTogglePreload,
    handleThemePickerMenuKeydown,
    handleThemePickerDocumentPointerdown,
    isThemeMenuOpen,
    closeThemeMenu,
    toggleThemeMenu,
    handleThemeToggleKeydown,
    handleThemeMenuClick,
    handleThemeMenuKeydown,
    syncThemeUI,
    syncGlassUI,
    setGlass,
    setBackgroundStyle,
    refreshAutoTheme,
    setTheme,
    syncSidebarUI,
    positionSidebarToggleTooltip,
    toggleSidebar,
    syncPinnedTopbarControlMetrics,
    scheduleTopbarActionsPinning,
    toggleMobileFilters,
    persistSort,
    getStoredBackupHealth,
    storeBackupHealth,
    syncBackupHealth,
    usesMacKeyboardShortcuts,
    syncSearchShortcutHint,
    syncNoteSaveShortcutHint,
    setViewMode,
    syncNotePreviewLinesUI,
    setNotePreviewLines,
    syncNoteDetailFontSizeUI,
    setNoteDetailFontSize,
    syncCodeWrapUI,
    setCodeWrap,
    handleNoteFontSizeClick,
    positionNoteFontSizePopover,
    closeNoteFontSizePopover,
    cleanTagInput,
    activeModalDialog,
    setupLibrarySync,
    syncToastHost,
    showToast,
    dismissToast,
    closeConfirmation,
    finishConfirmationClose,
    closeConflictResolution,
    finishConflictResolution,
    showError,
    resetToFirstPage,
    clearSearchRenderTimer,
    scheduleSearchRender,
    toggleTodayFilter,
    toggleUpdatedTodayFilter,
    showAllNotesSpace,
    showTrashSpace,
    clearFilters,
    scheduleTagFilterLayout,
    toggleTagFilterExpansion,
    observeTagFilterLayout,
    observeResponsivePagination,
    renderQuickView,
    syncNotePreviewActions,
    isDetailWorkspaceOpen,
    isQuickViewOpen,
    isNoteEditorOpen,
    scheduleQuickViewHeightSync,
    closeQuickView,
    copyQuickViewContent,
    emptyTrashWithConfirmation,
    renderNotes,
    closeNoteTypePicker,
    enhanceNoteTypeSelect,
    enhanceSortSelect,
    renderSelectedNoteTags,
    renderTagSuggestions,
    normalizeTagEditorInput,
    syncNoteEditorScroll,
    scheduleNoteEditorScrollMap,
    scheduleNoteEditorPreview,
    setNoteEditorMode,
    toggleNotePreviewHeader,
    toggleSecondaryNotePreviewHeader,
    scheduleNoteEditorHeight,
    scheduleNoteAutoSave,
    revalidateNoteEditorField,
    syncNoteDialogTitle,
    applyNoteFormattingShortcut,
    applyNoteFormatting,
    openNoteEditor,
    offerStoredNoteDraftRecovery,
    requestNoteEditorClose,
    setTagInputExpanded,
    addTagFromEditor,
    renderSecondarySelectedNoteTags,
    renderSecondaryTagSuggestions,
    normalizeSecondaryTagEditorInput,
    setSecondaryTagInputExpanded,
    addSecondaryTagFromEditor,
    saveNote,
    moveNoteToTrash,
    setManagementTab,
    setManagementCreateMode,
    handleManagementTabKeydown,
    createColorOptions,
    closeColorPicker,
    enhanceColorSelect,
    renderTypeManagement,
    renderTagManagement,
    renderSearchResults,
    refreshLibrary,
    openOrganize,
    closeOrganize,
    syncDeleteLibraryConfirmation,
    openDeleteLibraryDialog,
    closeDeleteLibraryDialog,
    finishDeleteLibraryClose,
    exportBeforeDeleteLibrary,
    deleteLibraryData,
    addNewType,
    addNewTag,
    exportCurrentNote,
    exportLibrary,
    importLibrary,
    toggleDualPane,
    closeDualPane,
    copySecondaryNoteContent,
    exportSecondaryNoteMarkdown,
    setSecondaryNoteMode,
    onSecondaryNoteInput,
    saveSecondaryNote,
    openNoteHistory,
    closeNoteHistory,
    handleHistoryListKeydown,
    finishNoteHistoryClose,
    restoreSelectedNoteVersion,
    setupStorageAndOfflineCapabilities,
  } = api;

  function isThemeShortcutTypingTarget(target) {
    return (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    );
  }

  function matchesGlobalThemeShortcut(event) {
    return (
      event.key.toLowerCase() === "t" &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey &&
      !event.repeat &&
      !event.isComposing &&
      !event.defaultPrevented &&
      !isThemeShortcutTypingTarget(event.target)
    );
  }

  function bindEvents() {
    api.bindAttachmentEvents();
    api.bindNoteCardEvents();
    api.bindNoteDetailResizeEvents();
    api.bindSplitResizeEvents();
    api.bindMobileEvents();
    api.bindSplitSelectionEvents();
    api.bindFormattingScrollCues();
    api.bindManagementMenuEvents();
    api.bindOnboardingEvents();
    const activateManagementTab = (tab) => {
      closeThemePicker();
      setManagementTab(tab);
    };
    const handleManagementTabNavigation = (event) => {
      closeThemePicker();
      handleManagementTabKeydown(event);
    };
    observeResponsivePagination();
    elements.mobileFilterToggle.addEventListener("click", toggleMobileFilters);
    elements.sidebarToggle?.addEventListener("click", () => toggleSidebar());
    elements.sidebarToggle?.addEventListener("pointerenter", positionSidebarToggleTooltip);
    elements.sidebarToggle?.addEventListener("focus", positionSidebarToggleTooltip);
    elements.tagFilterToggle.addEventListener("click", toggleTagFilterExpansion);
    elements.createdTodayFilter.addEventListener("click", toggleTodayFilter);
    elements.updatedTodayFilter.addEventListener("click", toggleUpdatedTodayFilter);
    elements.allNotesSpace.addEventListener("click", showAllNotesSpace);
    elements.trashSpace.addEventListener("click", showTrashSpace);
    elements.emptyTrash.addEventListener("click", emptyTrashWithConfirmation);
    elements.clearFilters.addEventListener("click", () => clearFilters());
    elements.toastAction.addEventListener("click", async () => {
      const action = ui.toastAction;
      dismissToast();
      if (!action?.onClick) return;
      try {
        await action.onClick();
      } catch (error) {
        showError(error);
      }
    });
    window.addEventListener("nook:toast", (event) => {
      const message = event?.detail?.message;
      const tone = event?.detail?.tone || "success";
      if (message) showToast(message, tone);
    });
    window.addEventListener("nook:toggle-code-wrap", () => setCodeWrap(!ui.codeWrap));
    window.addEventListener("storage", (event) => {
      if (event.key === app.theme.glass.storageKey || event.key === null) {
        setGlass(app.theme.glass.parse(event.key === null ? null : event.newValue), { persist: false });
      }
      if (app.theme.backgroundStyle && (event.key === app.theme.backgroundStyle.storageKey || event.key === null)) {
        setBackgroundStyle(event.key === null ? null : event.newValue, { persist: false });
      }
      const theme = event.newValue === "warm" ? "coffee" : event.newValue === "midnight-blue" ? "midnight" : event.newValue;
      if (event.key === THEME_STORAGE_KEY && THEMES.includes(theme) && theme !== ui.theme) {
        setTheme(theme, { persist: false });
      }
      if (event.key === NOTE_PREVIEW_LINES_STORAGE_KEY) {
        setNotePreviewLines(event.newValue ?? NOTE_PREVIEW_LINES_DEFAULT, { persist: false });
      }
      if (event.key === NOTE_DETAIL_FONT_SIZE_STORAGE_KEY || event.key === null) {
        setNoteDetailFontSize(event.newValue ?? NOTE_DETAIL_FONT_SIZE_DEFAULT, { persist: false });
      }
      if (event.key === CODE_WRAP_STORAGE_KEY || event.key === null) {
        setCodeWrap(event.newValue === "true", { persist: false });
      }
    });
    elements.themeToggle.addEventListener("click", toggleThemeMenu);
    elements.themeToggle.addEventListener("keydown", handleThemeToggleKeydown);
    elements.themeMenu?.addEventListener("click", handleThemeMenuClick);
    elements.themeMenu?.addEventListener("keydown", handleThemeMenuKeydown);
    elements.themeMenu?.addEventListener("pointerover", handleThemePickerMenuPreload);
    elements.themeMenu?.addEventListener("focusin", handleThemePickerMenuPreload);
    elements.themeSelect.addEventListener("change", () => setThemePickerValue(elements.themeSelect.value));
    elements.themePickerTrigger.addEventListener("click", toggleThemePicker);
    elements.themePickerTrigger.addEventListener("keydown", handleThemePickerTriggerKeydown);
    elements.themePickerMenu.addEventListener("click", handleThemePickerMenuClick);
    elements.themePickerMenu.addEventListener("pointerover", handleThemePickerMenuPreload);
    elements.themePickerMenu.addEventListener("focusin", handleThemePickerMenuPreload);
    elements.themeToggle.addEventListener("pointerenter", handleThemeTogglePreload);
    elements.themeToggle.addEventListener("focus", handleThemeTogglePreload);
    elements.themePickerMenu.addEventListener("keydown", handleThemePickerMenuKeydown);
    document.addEventListener("pointerdown", handleThemePickerDocumentPointerdown);
    // The popover is placed from the trigger's position, so it closes rather
    // than drifting when the panel scrolls or the viewport changes.
    elements.displayPanel.addEventListener("scroll", (event) => {
      if (event.target === elements.displayPanel) closeThemePicker();
    });
    window.addEventListener("resize", () => closeThemePicker());
    document.addEventListener("visibilitychange", refreshAutoTheme);
    window.addEventListener("focus", refreshAutoTheme);
    window.addEventListener("pageshow", refreshAutoTheme);
    elements.organize.addEventListener("click", () => openOrganize());
    elements.import?.addEventListener("click", () => elements.importInput.click());
    elements.importInput.addEventListener("change", importLibrary);
    elements.newNote.addEventListener("click", () => openNoteEditor());
    elements.search.addEventListener("input", () => {
      ui.query = elements.search.value;
      resetToFirstPage();
      elements.notesList.setAttribute("aria-busy", "true");
      scheduleSearchRender();
    });
    elements.clearSearch.addEventListener("click", () => {
      clearSearchRenderTimer();
      ui.query = "";
      elements.search.value = "";
      resetToFirstPage();
      renderSearchResults();
      elements.search.focus();
    });
    elements.sort.addEventListener("change", () => {
      ui.sort = elements.sort.value;
      persistSort();
      resetToFirstPage();
      renderNotes({ motion: "sort" });
    });
    elements.compactView?.addEventListener("click", () => setViewMode("compact"));
    if (elements.focusView && elements.focusView !== elements.compactView) {
      elements.focusView.addEventListener("click", () => setViewMode("compact"));
    }
    elements.comfortableView?.addEventListener("click", () => setViewMode("comfortable"));
    elements.gridView?.addEventListener("click", () => setViewMode("grid"));
    elements.noteForm.addEventListener("submit", saveNote);
    elements.noteTitle.addEventListener("input", () => {
      revalidateNoteEditorField("title");
      syncNoteDialogTitle();
      if (ui.noteEditorMode === "preview") renderQuickView();
      scheduleNoteAutoSave();
    });
    elements.noteContent.addEventListener("input", () => {
      if (ui.noteEditorMode === "preview") renderQuickView();
      syncNotePreviewActions();
      scheduleNoteEditorPreview();
      scheduleNoteEditorHeight();
      scheduleNoteAutoSave();
    });
    [
      [elements.quickViewContent, elements.noteContent],
      [elements.noteContentPreview, elements.noteContent],
      [elements.secondaryNoteContent, elements.secondaryNoteContentEditor],
      [elements.secondarySplitPreview, elements.secondaryNoteContentEditor],
    ].forEach(([container, textarea]) => {
      container?.addEventListener("change", (event) => {
        const checkbox = event.target.closest?.("input[data-markdown-task-line]");
        if (checkbox && textarea) api.toggleTaskFromPreview(container, textarea, checkbox);
      });
    });
    elements.noteContent.addEventListener("scroll", () => {
      syncNoteEditorScroll(elements.noteContent, elements.noteContentPreview);
    });
    elements.noteFormattingButtons.forEach((button) => {
      button.addEventListener("pointerdown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        if (!ui.noteSaveInFlight) applyNoteFormatting(button.dataset.noteFormatting);
      });
    });
    elements.secondaryNoteFormattingButtons?.forEach((button) => {
      button.addEventListener("pointerdown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        if (!shared.secondaryEditorSession?.saving) {
          applyNoteFormatting(button.dataset.secondaryNoteFormatting, elements.secondaryNoteContentEditor);
        }
      });
    });
    elements.noteContentPreview.addEventListener("scroll", () => {
      syncNoteEditorScroll(elements.noteContentPreview, elements.noteContent);
    });
    elements.noteContentPreview.addEventListener("toggle", () => {
      scheduleNoteEditorScrollMap(elements.noteContentPreview);
    }, true);
    elements.noteType.addEventListener("change", () => {
      revalidateNoteEditorField("type");
      scheduleNoteAutoSave();
    });
    elements.noteEditorModeButtons.forEach((button) => {
      button.addEventListener("click", () => {
        if (!ui.noteSaveInFlight) setNoteEditorMode(button.dataset.noteEditorMode);
      });
    });
    elements.closeNoteDialog.addEventListener("click", requestNoteEditorClose);
    elements.cancelNote.addEventListener("click", requestNoteEditorClose);
    elements.quickSaveNote.addEventListener("click", () => saveNote({ preventDefault() {} }, { closeAfterSave: false }));
    elements.noteHistory?.addEventListener("click", () => {
      if (elements.noteId.value) openNoteHistory(elements.noteId.value, elements.noteHistory);
    });
    elements.quickViewHeaderToggle.addEventListener("click", toggleNotePreviewHeader);
    elements.deleteNote.addEventListener("click", () => {
      const note = library.notes.find(({ id }) => id === elements.noteId.value);
      if (note?.deletedAt) api.restoreOpenNoteFromTrash(note);
      else moveNoteToTrash(note);
    });
    elements.copyNoteContent.addEventListener("click", copyQuickViewContent);
    elements.exportNoteMarkdown.addEventListener("click", exportCurrentNote);
    elements.toggleDualPane?.addEventListener("click", toggleDualPane);
    api.bindPaneNotePickers();
    elements.closeSecondaryPane?.addEventListener("click", closeDualPane);
    elements.secondaryReaderClose?.addEventListener("click", closeDualPane);
    elements.secondaryFooterClose?.addEventListener("click", closeDualPane);
    elements.secondaryFooterDone?.addEventListener("click", closeDualPane);
    elements.secondarySurface?.addEventListener("pointerdown", (event) => {
      ui.activePane = "secondary";
      if (!event.target.closest("input, textarea, select, button, a, [tabindex]")) {
        elements.secondarySurface.focus({ preventScroll: true });
      }
    });
    elements.noteDialog?.addEventListener("pointerdown", () => {
      ui.activePane = "primary";
    });
    elements.secondarySurface?.addEventListener("focusin", () => {
      ui.activePane = "secondary";
    });
    elements.noteDialog?.addEventListener("focusin", () => {
      ui.activePane = "primary";
    });
    elements.secondaryCopyContent?.addEventListener("click", copySecondaryNoteContent);
    elements.secondaryExportMd?.addEventListener("click", exportSecondaryNoteMarkdown);
    elements.secondaryQuickViewHeaderToggle?.addEventListener("click", toggleSecondaryNotePreviewHeader);
    elements.secondaryNoteHistory?.addEventListener("click", () => {
      if (ui.secondaryNoteId) openNoteHistory(ui.secondaryNoteId, elements.secondaryNoteHistory);
    });
    elements.secondaryModeButtons?.forEach((button) => {
      button.addEventListener("click", () => {
        if (!shared.secondaryEditorSession?.saving) {
          setSecondaryNoteMode(button.dataset.secondaryEditorMode);
        }
      });
    });
    elements.secondaryNoteContentEditor?.addEventListener("input", onSecondaryNoteInput);
    elements.secondaryNoteContentEditor?.addEventListener("scroll", () => {
      syncNoteEditorScroll(elements.secondaryNoteContentEditor, elements.secondarySplitPreview);
    });
    elements.secondarySplitPreview?.addEventListener("scroll", () => {
      syncNoteEditorScroll(elements.secondarySplitPreview, elements.secondaryNoteContentEditor);
    });
    elements.secondarySplitPreview?.addEventListener("toggle", () => {
      scheduleNoteEditorScrollMap(elements.secondarySplitPreview);
    }, true);
    elements.secondaryNoteTitleInput?.addEventListener("input", onSecondaryNoteInput);
    elements.secondaryEditorTypeSelect?.addEventListener("change", () => {
      onSecondaryNoteInput();
    });
    elements.secondaryTagInput?.addEventListener("input", normalizeSecondaryTagEditorInput);
    elements.secondaryTagInput?.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        addSecondaryTagFromEditor();
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSecondaryTagInputExpanded(false);
        elements.secondaryAddTag?.focus({ preventScroll: true });
        return;
      }
      if (
        event.key === "Backspace" &&
        !event.isComposing &&
        !elements.secondaryTagInput.value &&
        ui.secondarySelectedNoteTagIds?.size
      ) {
        event.preventDefault();
        const tagIds = [...ui.secondarySelectedNoteTagIds];
        ui.secondarySelectedNoteTagIds.delete(tagIds[tagIds.length - 1]);
        renderSecondarySelectedNoteTags();
        renderSecondaryTagSuggestions();
        onSecondaryNoteInput();
      }
    });
    elements.secondaryAddTag?.addEventListener("click", () => {
      if (!ui.secondaryTagInputExpanded) {
        setSecondaryTagInputExpanded(true, { focus: true });
        return;
      }
      if (!cleanTagInput(elements.secondaryTagInput.value)) {
        setSecondaryTagInputExpanded(false);
        return;
      }
      addSecondaryTagFromEditor();
    });
    elements.secondarySaveChanges?.addEventListener("click", () => {
      void saveSecondaryNote({ isAutoSave: false });
    });
    elements.closeConfirmation.addEventListener("click", () => closeConfirmation());
    elements.cancelConfirmation.addEventListener("click", () => closeConfirmation());
    elements.confirmAction.addEventListener("click", () => closeConfirmation(true));
    elements.confirmationDialog.addEventListener("close", finishConfirmationClose);
    elements.closeConflictDialog?.addEventListener("click", () => closeConflictResolution("keep-editing"));
    elements.conflictKeepEditing?.addEventListener("click", () => closeConflictResolution("keep-editing"));
    elements.conflictViewLatest?.addEventListener("click", () => closeConflictResolution("view-latest"));
    elements.conflictKeepMine?.addEventListener("click", () => closeConflictResolution("keep-mine"));
    elements.conflictDialog?.addEventListener("close", finishConflictResolution);
    elements.closeHistoryDialog?.addEventListener("click", closeNoteHistory);
    elements.historyCancel?.addEventListener("click", closeNoteHistory);
    elements.historyRestore?.addEventListener("click", restoreSelectedNoteVersion);
    elements.historyList?.addEventListener("keydown", handleHistoryListKeydown);
    elements.historyDialog?.addEventListener("close", finishNoteHistoryClose);
    window.addEventListener("resize", () => {
      positionNoteFontSizePopover();
      scheduleQuickViewHeightSync();
      scheduleNoteEditorHeight();
      scheduleNoteEditorScrollMap(
        elements.noteContentPreview.contains(document.activeElement)
          ? elements.noteContentPreview
          : elements.noteContent,
      );
      if (ui.dualPaneOpen && ui.secondaryNoteMode === "split" && elements.secondaryNoteContentEditor) {
        scheduleNoteEditorScrollMap(
          elements.secondarySplitPreview?.contains(document.activeElement)
            ? elements.secondarySplitPreview
            : elements.secondaryNoteContentEditor,
        );
      }
      scheduleTopbarActionsPinning();
      scheduleTagFilterLayout();
      api.syncSidePaneSidebar();
      positionSidebarToggleTooltip();
      if (window.innerWidth < 960 && (ui.dualPaneOpen || ui.secondaryClosing)) {
        closeDualPane({ immediate: true });
      }
      window.requestAnimationFrame(syncPinnedTopbarControlMetrics);
    });
    window.addEventListener("scroll", scheduleTopbarActionsPinning, { passive: true });
    window.addEventListener("pagehide", () => api.syncEditorDraftRecovery?.());
    elements.tagInput.addEventListener("input", normalizeTagEditorInput);
    elements.tagInput.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        addTagFromEditor();
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setTagInputExpanded(false);
        elements.addTag.focus({ preventScroll: true });
        return;
      }
      if (
        event.key === "Backspace" &&
        !event.isComposing &&
        !elements.tagInput.value &&
        ui.selectedNoteTagIds.size
      ) {
        event.preventDefault();
        const tagIds = [...ui.selectedNoteTagIds];
        ui.selectedNoteTagIds.delete(tagIds[tagIds.length - 1]);
        renderSelectedNoteTags();
        renderTagSuggestions();
        scheduleNoteAutoSave();
      }
    });
    elements.addTag.addEventListener("click", () => {
      if (!ui.tagInputExpanded) {
        setTagInputExpanded(true, { focus: true });
        return;
      }
      if (!cleanTagInput(elements.tagInput.value)) {
        setTagInputExpanded(false);
        return;
      }
      addTagFromEditor();
    });
    elements.closeOrganizeDialog.addEventListener("click", closeOrganize);
    [elements.confirmationDialog, elements.deleteLibraryDialog, elements.organizeDialog].forEach((dialog) => {
      dialog.addEventListener("close", () => window.queueMicrotask(syncToastHost));
    });
    elements.organizeDialog.addEventListener("cancel", () => closeThemePicker({ immediate: true }));
    elements.organizeDialog.addEventListener("close", () => closeThemePicker({ immediate: true }));
    elements.typesTab.addEventListener("click", () => activateManagementTab("types"));
    elements.tagsTab.addEventListener("click", () => activateManagementTab("tags"));
    elements.displayTab.addEventListener("click", () => activateManagementTab("display"));
    elements.dataTab.addEventListener("click", () => activateManagementTab("data"));
    elements.shortcutsTab.addEventListener("click", () => activateManagementTab("shortcuts"));
    elements.typesTab.addEventListener("keydown", handleManagementTabNavigation);
    elements.tagsTab.addEventListener("keydown", handleManagementTabNavigation);
    elements.displayTab.addEventListener("keydown", handleManagementTabNavigation);
    elements.dataTab.addEventListener("keydown", handleManagementTabNavigation);
    elements.shortcutsTab.addEventListener("keydown", handleManagementTabNavigation);
    elements.dataExport.addEventListener("click", () => exportLibrary());
    elements.dataImport.addEventListener("click", () => elements.importInput.click());
    elements.deleteLibrary.addEventListener("click", openDeleteLibraryDialog);
    elements.closeDeleteLibraryDialog.addEventListener("click", closeDeleteLibraryDialog);
    elements.cancelDeleteLibrary.addEventListener("click", closeDeleteLibraryDialog);
    elements.deleteLibraryBackup.addEventListener("click", exportBeforeDeleteLibrary);
    elements.deleteLibraryConfirmation.addEventListener("input", syncDeleteLibraryConfirmation);
    elements.deleteLibraryConfirmation.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !elements.confirmDeleteLibrary.disabled) {
        event.preventDefault();
        deleteLibraryData();
      }
    });
    elements.confirmDeleteLibrary.addEventListener("click", deleteLibraryData);
    elements.deleteLibraryDialog.addEventListener("cancel", (event) => {
      if (ui.deleteLibraryInFlight) event.preventDefault();
    });
    elements.deleteLibraryDialog.addEventListener("close", finishDeleteLibraryClose);
    elements.notePreviewLines.addEventListener("input", () => setNotePreviewLines(elements.notePreviewLines.value));
    elements.glassEnabled.addEventListener("change", () => setGlass({ ...ui.glass, enabled: elements.glassEnabled.checked }));
    elements.glassTransparency.addEventListener("input", () => setGlass({ ...ui.glass, transparency: Number(elements.glassTransparency.value) }));
    elements.glassFrostInputs.forEach(input => {
      input.addEventListener("change", () => {
        if (input.checked) setGlass({ ...ui.glass, frost: input.value });
      });
    });
    if (elements.glassStyleSelect) {
      elements.glassStyleSelect.addEventListener("change", () => setBackgroundStyle(elements.glassStyleSelect.value));
    }
    api.bindBackgroundStylePicker();
    elements.noteFontSizeControls.forEach((control) => {
      control.addEventListener("click", handleNoteFontSizeClick);
    });
    elements.noteFontSizePopover.addEventListener("beforetoggle", positionNoteFontSizePopover);
    elements.noteFontSizePopover.addEventListener("toggle", positionNoteFontSizePopover);
    elements.addTypeToggle.addEventListener("click", () => {
      setManagementCreateMode(ui.managementCreateKind === "types" ? "" : "types");
    });
    elements.addTagToggle.addEventListener("click", () => {
      setManagementCreateMode(ui.managementCreateKind === "tags" ? "" : "tags");
    });
    elements.typesManagementSearch.addEventListener("input", () => {
      ui.managementQueries.types = elements.typesManagementSearch.value;
      if (ui.managementEditing?.kind === "types") ui.managementEditing = null;
      renderTypeManagement({ animate: true });
    });
    elements.tagsManagementSearch.addEventListener("input", () => {
      ui.managementQueries.tags = elements.tagsManagementSearch.value;
      if (ui.managementEditing?.kind === "tags") ui.managementEditing = null;
      renderTagManagement({ animate: true });
    });
    [
      [elements.typesManagementSearch, elements.typesClearSearch],
      [elements.tagsManagementSearch, elements.tagsClearSearch],
    ].forEach(([search, clear]) => {
      clear.addEventListener("click", () => {
        search.value = "";
        search.dispatchEvent(new Event("input", { bubbles: true }));
        search.focus();
      });
    });
    elements.newTypeForm.addEventListener("submit", addNewType);
    elements.newTagForm.addEventListener("submit", addNewTag);
    document.addEventListener("pointerdown", (event) => {
      document.documentElement.dataset.inputModality = "pointer";
      openColorPickers.forEach((picker) => {
        if (!picker.select.parentElement.contains(event.target)) closeColorPicker(picker);
      });
      const inPrimaryTypePicker = shared.noteTypePicker && shared.noteTypePicker.root.contains(event.target);
      const inSecondaryTypePicker = shared.secondaryNoteTypePicker && shared.secondaryNoteTypePicker.root.contains(event.target);
      if (!inPrimaryTypePicker && !inSecondaryTypePicker) closeNoteTypePicker();
      if (
        ui.secondaryTagInputExpanded &&
        elements.secondaryTagInput &&
        !cleanTagInput(elements.secondaryTagInput.value) &&
        !elements.secondaryTagInputRow?.contains(event.target) &&
        !elements.secondaryAddTag?.contains(event.target) &&
        !elements.secondaryTagSuggestions?.contains(event.target)
      ) {
        setSecondaryTagInputExpanded(false);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Tab") document.documentElement.dataset.inputModality = "keyboard";
      if (event.key === "Escape" && api.closeNoteCardMenu({ focusTrigger: true })) {
        event.preventDefault();
        return;
      }
      if (event.key === "Escape" && elements.noteFontSizePopover.matches(":popover-open")) {
        event.preventDefault();
        closeNoteFontSizePopover();
        elements.noteFontSizeTrigger.focus({ preventScroll: true });
        return;
      }
      const pickerPane = api.activePaneNotePicker(event.target) || api.activePaneNotePicker();
      if (event.key === "Escape" && !event.defaultPrevented && !activeModalDialog() && pickerPane) {
        event.preventDefault();
        api.cancelPaneNotePicker(pickerPane);
        return;
      }
      if (event.key === "Escape" && !activeModalDialog() && ui.dualPaneOpen && elements.secondarySurface?.contains(document.activeElement)) {
        event.preventDefault();
        void closeDualPane().then((closed) => {
          if (closed) elements.toggleDualPane?.focus();
        });
        return;
      }
      if (event.key === "Escape" && !activeModalDialog() && isNoteEditorOpen()) {
        event.preventDefault();
        requestNoteEditorClose();
        return;
      }
      if (event.key === "Escape" && !activeModalDialog() && isQuickViewOpen()) {
        event.preventDefault();
        closeQuickView();
        return;
      }
      if (event.key === "Escape" && isThemeMenuOpen()) {
        event.preventDefault();
        closeThemeMenu({ focusTrigger: true });
        return;
      }
      if (matchesGlobalThemeShortcut(event)) {
        event.preventDefault();
        setTheme(getNextTheme(ui.theme));
        return;
      }
      const target = event.target;
      const editingText =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable);
      if (
        elements.organizeDialog.open &&
        activeModalDialog() === elements.organizeDialog &&
        event.key.toLowerCase() === "s" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        !event.defaultPrevented &&
        !editingText &&
        !openColorPickers.size &&
        !elements.themePicker?.classList.contains("is-open")
      ) {
        event.preventDefault();
        closeOrganize();
        return;
      }
      if (activeModalDialog()) return;
      const usesCommandKey = usesMacKeyboardShortcuts();
      const hasSaveModifier = usesCommandKey ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      const formattingKey = event.key.toLowerCase();
      const noteFormattingShortcut = !event.shiftKey
        ? { b: "bold", e: "inline-code", i: "italic", k: "link" }[formattingKey]
        : { Digit7: "ordered-list", Digit8: "bullet-list" }[event.code];
      const targetTextarea = event.target === elements.noteContent
        ? elements.noteContent
        : (event.target === elements.secondaryNoteContentEditor ? elements.secondaryNoteContentEditor : null);
      const matchesNoteFormattingShortcut = Boolean(
        targetTextarea &&
        noteFormattingShortcut &&
        !event.altKey &&
        hasSaveModifier,
      );

      if (matchesNoteFormattingShortcut) {
        event.preventDefault();
        if (!event.repeat && !event.isComposing) applyNoteFormattingShortcut(noteFormattingShortcut, targetTextarea);
        return;
      }

      const matchesQuickSaveNoteShortcut =
        event.key.toLowerCase() === "s" &&
        !event.altKey &&
        event.shiftKey &&
        hasSaveModifier;

      const secondaryEditorActive = Boolean(
        ui.dualPaneOpen &&
        !elements.secondaryReaderView?.classList.contains("is-hidden") &&
        (elements.secondarySurface?.contains(event.target) ||
          elements.secondarySurface?.contains(document.activeElement) ||
          ui.activePane === "secondary"),
      );

      if (matchesQuickSaveNoteShortcut && (isNoteEditorOpen() || secondaryEditorActive)) {
        event.preventDefault();
        if (pickerPane) return;
        if (!event.repeat && !event.isComposing) {
          if (secondaryEditorActive) void saveSecondaryNote({ isAutoSave: false });
          else if (!ui.noteSaveInFlight) saveNote({ preventDefault() {} }, { closeAfterSave: false });
        }
        return;
      }

      const matchesSaveNoteShortcut =
        event.key === "Enter" &&
        !event.altKey &&
        !event.shiftKey &&
        hasSaveModifier;

      if (matchesSaveNoteShortcut && (isNoteEditorOpen() || secondaryEditorActive)) {
        event.preventDefault();
        if (pickerPane) return;
        if (!event.repeat && !event.isComposing) {
          if (secondaryEditorActive) void saveSecondaryNote({ isAutoSave: false });
          else elements.noteForm.requestSubmit();
        }
        return;
      }

      const matchesSearchShortcut =
        event.key.toLowerCase() === "f" &&
        !event.altKey &&
        !event.shiftKey &&
        (usesCommandKey ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);

      if (matchesSearchShortcut && !activeModalDialog() && !isDetailWorkspaceOpen()) {
        event.preventDefault();
        api.focusMobileSearch();
        return;
      }

      const matchesSidebarShortcut =
        event.key === "\\" &&
        !event.altKey &&
        !event.shiftKey &&
        hasSaveModifier &&
        !activeModalDialog();

      if (matchesSidebarShortcut) {
        event.preventDefault();
        toggleSidebar();
        return;
      }

      const isModeKey = ["1", "2", "3"].includes(formattingKey);
      const selection = window.getSelection();
      const hasTextSelection = Boolean(selection && !selection.isCollapsed);
      const matchesModifierFree =
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        !event.isComposing &&
        !event.defaultPrevented &&
        !editingText;

      if (
        formattingKey === "4" && matchesModifierFree && isNoteEditorOpen() &&
        !ui.noteSaveInFlight && !ui.detailClosing && !ui.secondaryClosing &&
        !hasTextSelection &&
        !(target instanceof HTMLElement && target.closest('[role="textbox"], [role="combobox"], [role="listbox"]')) &&
        elements.toggleDualPane?.getClientRects().length && !elements.toggleDualPane.disabled
      ) {
        event.preventDefault();
        elements.toggleDualPane.click();
        return;
      }

      if (isModeKey && matchesModifierFree && pickerPane) {
        if (!activeModalDialog() && !window.getSelection()?.toString()) {
          event.preventDefault();
          api.setPaneNotePickerLayout(pickerPane, { 1: "compact", 2: "focus", 3: "comfortable" }[formattingKey]);
        }
        return;
      }

      if (isModeKey && matchesModifierFree) {
        const isSecondaryReaderActive =
          ui.dualPaneOpen &&
          elements.secondaryReaderView &&
          !elements.secondaryReaderView.classList.contains("is-hidden");
        const focusInSecondary =
          isSecondaryReaderActive &&
          (elements.secondarySurface?.contains(document.activeElement) ||
            elements.secondarySurface?.contains(target) ||
            (ui.activePane === "secondary" && !elements.noteDialog?.contains(document.activeElement)));

        if (focusInSecondary) {
          event.preventDefault();
          if (!shared.secondaryEditorSession?.saving) {
            const mode = { 1: "edit", 2: "split", 3: "preview" }[formattingKey];
            setSecondaryNoteMode(mode);
          }
          return;
        }

        if (isNoteEditorOpen() && !ui.noteSaveInFlight) {
          event.preventDefault();
          const mode = { 1: "edit", 2: "split", 3: "preview" }[formattingKey];
          setNoteEditorMode(mode);
          return;
        }
      }

      const hoveredNotePreviewButton = document.querySelector(".note-card:hover .note-card__title");
      const matchesHoveredNotePreviewShortcut =
        formattingKey === "v" &&
        hoveredNotePreviewButton instanceof HTMLButtonElement &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        !event.isComposing &&
        !event.defaultPrevented &&
        !editingText &&
        !hasTextSelection &&
        !activeModalDialog() &&
        !isDetailWorkspaceOpen();

      if (matchesHoveredNotePreviewShortcut) {
        event.preventDefault();
        hoveredNotePreviewButton.click();
        return;
      }

      const libraryViewShortcutButton = {
        1: elements.compactView || elements.focusView,
        2: elements.comfortableView,
        3: elements.gridView,
      }[event.key];
      const matchesLibraryViewShortcut =
        libraryViewShortcutButton &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        !event.isComposing &&
        !event.defaultPrevented &&
        !editingText &&
        !hasTextSelection &&
        !activeModalDialog() &&
        !isDetailWorkspaceOpen();

      if (matchesLibraryViewShortcut) {
        event.preventDefault();
        libraryViewShortcutButton.click();
        return;
      }

      const matchesQuickCaptureShortcut =
        event.key.toLowerCase() === "c" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        !event.isComposing;

      if (matchesQuickCaptureShortcut && !editingText && !activeModalDialog() && !isDetailWorkspaceOpen()) {
        event.preventDefault();
        openNoteEditor();
        return;
      }

      if (
        event.key === "/" &&
        !editingText &&
        !activeModalDialog() &&
        !isDetailWorkspaceOpen()
      ) {
        event.preventDefault();
        api.focusMobileSearch();
        return;
      }

      const matchesSettingsShortcut =
        event.key.toLowerCase() === "s" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        !event.isComposing;

      if (matchesSettingsShortcut && !editingText) {
        if (elements.organizeDialog.open) {
          event.preventDefault();
          closeOrganize();
          return;
        }
        if (!activeModalDialog() && !isDetailWorkspaceOpen()) {
          event.preventDefault();
          openOrganize();
          return;
        }
      }
    });
  }

  function showStartupError(error) {
    document.querySelector(".app-shell")?.classList.add("is-hidden");
    elements.startupError.classList.remove("is-hidden");
    const message = error instanceof Error && error.message ? error.message : "Your browser could not open the local note database.";
    elements.startupErrorMessage.textContent = `${message} Your existing browser data was not changed.`;
  }

  // Measured from navigation start, so the splash stays up at least ~1s after first paint.
  const LAUNCH_SPLASH_MIN_MS = 1200;

  function dismissLaunchSplash() {
    const splash = document.getElementById("launch-splash");
    if (!splash) return;
    const finish = () => {
      splash.remove();
      document.documentElement.classList.remove("has-launch-splash");
    };
    const leave = () => {
      if (api.prefersReducedMotion()) {
        finish();
        return;
      }
      splash.classList.add("is-leaving");
      splash.addEventListener("transitionend", finish, { once: true });
      window.setTimeout(finish, 600);
    };
    window.setTimeout(leave, Math.max(0, LAUNCH_SPLASH_MIN_MS - performance.now()));
  }

  async function bootstrap() {
    if (!storage) {
      showStartupError(new Error("The local storage module could not be loaded."));
      return;
    }
    try {
      const result = await storage.initialize();
      await refreshLibrary();
      enhanceNoteTypeSelect();
      enhanceSortSelect();
      enhanceThemePicker();
      elements.newTypeColor.replaceChildren(createColorOptions(elements.newTypeColor.value));
      enhanceColorSelect(elements.newTypeColor);
      bindEvents();
      api.bindProductivityEvents();
      api.bindRecoveryEvents();
      api.bindDataImportEvents();
      api.bindBulkEvents();
      setupStorageAndOfflineCapabilities();
      observeTagFilterLayout();
      setupLibrarySync();
      syncThemeUI();
      syncGlassUI();
      syncSidebarUI();
      syncNotePreviewLinesUI();
      syncNoteDetailFontSizeUI();
      syncCodeWrapUI();
      syncSearchShortcutHint();
      syncNoteSaveShortcutHint();
      storeBackupHealth(getStoredBackupHealth());
      syncBackupHealth();
      elements.appShell.inert = false;
      elements.appShell.removeAttribute("inert");
      elements.appShell.setAttribute("aria-busy", "false");
      // Ease the first real cards in over the skeleton they replaced.
      if (!api.prefersReducedMotion()) {
        elements.notesList.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.short, easing: MOTION.easeOut });
      }
      scheduleTopbarActionsPinning();
      dismissLaunchSplash();
      if (result.notice) showToast(result.notice, "error");
      await offerStoredNoteDraftRecovery();
    } catch (error) {
      dismissLaunchSplash();
      showStartupError(error);
    }
  }

  Object.freeze(api);
  delete globalThis[APP_MODULES_KEY];
  bootstrap();
});
