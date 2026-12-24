(() => {
  "use strict";

  // Markdown source editing operations and formatting scroll cues.
  globalThis[Symbol.for("nook.app.modules")].register("formatting", (app) => {

    const { api, elements, library, ui } = app;


    function replaceNoteContentSelection(replacement, selectionStart, selectionEnd, nextSelectionStart, nextSelectionEnd, targetTextarea = elements.noteContent) {
      const textarea = targetTextarea || elements.noteContent;
      if (!textarea) return;
      textarea.focus();
      const original = textarea.value;
      const expected = original.slice(0, selectionStart) + replacement + original.slice(selectionEnd);
      let inputFired = false;
      const observeInput = () => { inputFired = true; };
      textarea.setSelectionRange(selectionStart, selectionEnd);
      textarea.addEventListener("input", observeInput);
      try {
        // Native text insertion retains the browser's Undo/Redo history.
        // setRangeText remains the fallback for browsers without this command.
        if (document.activeElement === textarea &&
            (textarea.maxLength < 0 || expected.length <= textarea.maxLength)) {
          document.execCommand?.("insertText", false, replacement);
        }
      } catch { /* Fall back without losing the selected source. */ }
      textarea.removeEventListener("input", observeInput);
      if (textarea.value !== expected) {
        if (textarea.value !== original) textarea.value = original;
        textarea.setRangeText(replacement, selectionStart, selectionEnd, "preserve");
        inputFired = false;
      }
      textarea.setSelectionRange(nextSelectionStart, nextSelectionEnd);
      if (!inputFired) textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }

    // Quote, list, task, and heading syntax that opens a line.
    const linePrefixPattern = /^(?:[ \t]|>|[-+*][ \t]+(?:\[[ xX]\][ \t]+)?|\d+[.)][ \t]+|#{1,6}[ \t]+)*/;
    const blockMarkerPattern = /^([ \t]*(?:>[ \t]?)*[ \t]*)((?:[-+*][ \t]+(?:\[[ xX]\][ \t]+)?|\d+[.)][ \t]+|#{1,6}[ \t]+)?)/;
    const fencePattern = /^[ \t>]*(`{3,}(?!.*`)|~{3,})/;
    const rulePattern = /^[ \t>]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
    const tableRowPattern = /^[ \t>]*\|/;
    const quotePattern = /^[ \t]*>[ \t]?/;
    const alertHeaderPattern = /^[ \t]*>[ \t]*\[!([A-Za-z]+)\][ \t]*$/;

    // A separator line keeps these markers so it stays inside its quote or alert.
    function quoteMarkers(line) {
      return /^[ \t]*(?:>[ \t]?)*/.exec(line)[0].trimEnd();
    }

    function lineStartAt(value, offset) {
      return offset > 0 ? value.lastIndexOf("\n", offset - 1) + 1 : 0;
    }

    function lineEndAt(value, offset) {
      const lineBreak = value.indexOf("\n", offset);
      return lineBreak === -1 ? value.length : lineBreak;
    }

    // Returns the open fence after this line, or "" outside fenced code.
    function advanceFence(fence, line) {
      const marker = fencePattern.exec(line)?.[1] || "";
      if (!fence) return marker;
      const closes = marker[0] === fence[0] && marker.length >= fence.length && line.trimEnd().endsWith(marker);
      return closes ? "" : fence;
    }

    // Separates lines that can take formatting from syntax that would break.
    function describeLines(text) {
      let fence = "";
      return text.split("\n").map((line) => {
        const previousFence = fence;
        fence = advanceFence(fence, line);
        if (previousFence || fence) return { line, kind: "code" };
        // A line of quote markers alone is a blank line inside a quote or alert.
        if (!line.replace(/^[ \t>]*/, "").trim()) return { line, kind: "blank" };
        if (rulePattern.test(line) || alertHeaderPattern.test(line)) return { line, kind: "syntax" };
        if (!tableRowPattern.test(line)) return { line, kind: "text" };
        const isDelimiter = line.includes("-") && /^[ \t>]*\|[ \t:|-]*$/.test(line);
        return { line, kind: isDelimiter ? "syntax" : "table" };
      });
    }

    // Inline Markdown cannot span a blank line, block, or table cell, so each
    // selected run of text is formatted separately, without its line syntax.
    function selectedInlineSegments(value, selectionStart, selectionEnd) {
      const segments = [];
      const addSegment = (contentStart, contentEnd) => {
        const from = Math.max(selectionStart, contentStart);
        const text = value.slice(from, Math.max(from, Math.min(selectionEnd, contentEnd)));
        if (!text.trim()) return;
        segments.push({ start: from + text.length - text.trimStart().length, end: from + text.trimEnd().length });
      };
      let offset = lineStartAt(value, selectionStart);
      describeLines(value.slice(offset, lineEndAt(value, selectionEnd))).forEach(({ line, kind }) => {
        if (kind === "text") {
          addSegment(offset + linePrefixPattern.exec(line)[0].length, offset + line.length);
        } else if (kind === "table") {
          const cellsStart = offset + tableRowPattern.exec(line)[0].length;
          for (const cell of value.slice(cellsStart, offset + line.length).matchAll(/(?:\\.|[^\\|])+/g)) {
            addSegment(cellsStart + cell.index, cellsStart + cell.index + cell[0].length);
          }
        }
        offset += line.length + 1;
      });
      return segments;
    }

    function markerRunLength(value, offset, step, character) {
      let length = 0;
      while (value[offset + length * step] === character) length += 1;
      return length;
    }

    // Bold and italic share a character: "**" is bold only, "***" is both.
    function markerRunIncludes(runLength, marker) {
      return marker === "*" ? runLength % 2 === 1 : runLength >= marker.length;
    }

    // Formatting a whole run replaces the same formatting on parts of it.
    // Escaped markers, code spans, and unpaired markers stay as they are.
    function removeInnerMarkers(text, marker) {
      const tokens = text.split(/(\\[^]|`+[^`]*`+|\*+|~+)/);
      const isMarkerRun = (token, index) => index % 2 === 1 && token[0] === marker[0] &&
        markerRunIncludes(token.length, marker) &&
        (/\S$/.test(tokens[index - 1]) || /^\S/.test(tokens[index + 1]) || !tokens[index - 1] || !tokens[index + 1]);
      const runs = tokens.filter(isMarkerRun);
      if (!runs.length || runs.length % 2) return text;
      return tokens.map((token, index) => isMarkerRun(token, index) ? token.slice(marker.length) : token).join("");
    }

    function wrapInlineText(text, marker) {
      if (marker !== "`") {
        const content = removeInnerMarkers(text, marker);
        // "***a** b*" is ambiguous, so use underscores next to other asterisks,
        // unless the text has underscores of its own that they could pair with.
        const isAmbiguous = marker[0] === "*" && /^\*|\*$/.test(content) && !content.includes("_") &&
          unwrapInlineText(content, marker === "*" ? "**" : "*") === null;
        const delimiter = isAmbiguous ? marker.replaceAll("*", "_") : marker;
        return `${delimiter}${content}${delimiter}`;
      }
      const codeRuns = text.match(/`+/g);
      if (!codeRuns) return `${marker}${text}${marker}`;
      // Code that contains backticks needs a longer delimiter.
      const delimiter = "`".repeat(Math.max(...codeRuns.map((run) => run.length)) + 1);
      const padding = text.startsWith("`") || text.endsWith("`") ? " " : "";
      return `${delimiter}${padding}${text}${padding}${delimiter}`;
    }

    // Returns the text without its wrapper, or null when it is not wrapped.
    function unwrapInlineText(text, marker) {
      if (marker[0] === "*" && text.startsWith("_")) {
        const swap = (value) => value.replace(/[*_]/g, (character) => character === "*" ? "_" : "*");
        const unwrapped = unwrapInlineText(swap(text), marker);
        return unwrapped === null ? null : swap(unwrapped);
      }
      const opening = markerRunLength(text, 0, 1, marker[0]);
      const closing = markerRunLength(text, text.length - 1, -1, marker[0]);
      if (opening + closing >= text.length) return null;
      const inner = text.slice(opening, text.length - closing);
      if (marker === "`") {
        if (!opening || opening !== closing || inner.match(/`+/g)?.some((run) => run.length === opening)) return null;
        return /^ .*` $|^ `.* $/.test(inner) ? inner.slice(1, -1) : inner;
      }
      if (!markerRunIncludes(opening, marker) || !markerRunIncludes(closing, marker)) return null;
      if ((marker === "*" ? inner.replaceAll("**", "") : inner).includes(marker)) return null;
      return text.slice(marker.length, -marker.length);
    }

    function replaceSegments(textarea, segments, replaceText) {
      const { value } = textarea;
      const start = segments[0].start;
      const end = segments[segments.length - 1].end;
      let position = start;
      let replacement = "";
      segments.forEach((segment, index) => {
        replacement += value.slice(position, segment.start) + replaceText(value.slice(segment.start, segment.end), index);
        position = segment.end;
      });
      replaceNoteContentSelection(replacement, start, end, start, start + replacement.length, textarea);
      return start;
    }

    function toggleNoteContentWrapper(marker, targetTextarea = elements.noteContent) {
      const textarea = targetTextarea || elements.noteContent;
      if (!textarea) return;
      const { value, selectionStart, selectionEnd } = textarea;
      const before = markerRunLength(value, selectionStart - 1, -1, marker[0]);
      const after = markerRunLength(value, selectionEnd, 1, marker[0]);
      const isFlanked = markerRunIncludes(before, marker) && markerRunIncludes(after, marker);

      if (selectionStart === selectionEnd) {
        const length = marker.length;
        if (isFlanked) {
          replaceNoteContentSelection("", selectionStart - length, selectionEnd + length, selectionStart - length, selectionStart - length, textarea);
        } else {
          replaceNoteContentSelection(marker + marker, selectionStart, selectionEnd, selectionStart + length, selectionStart + length, textarea);
        }
        return;
      }

      // Markers just outside the selection count when they surround it, or when
      // they open or close the line that the selection reaches. Another tool's
      // markers there ("**" for italic) stay outside the new pair.
      const opensLine = markerRunIncludes(before, marker) &&
        !value.slice(lineStartAt(value, selectionStart), selectionStart - before).replace(linePrefixPattern, "");
      const closesLine = markerRunIncludes(after, marker) &&
        !value.slice(selectionEnd + after, lineEndAt(value, selectionEnd)).trim();
      const segments = selectedInlineSegments(
        value,
        isFlanked || opensLine ? selectionStart - before : selectionStart,
        isFlanked || closesLine ? selectionEnd + after : selectionEnd,
      );
      if (!segments.length) return;

      const texts = segments.map(({ start, end }) => value.slice(start, end));
      const unwrapped = texts.map((text) => unwrapInlineText(text, marker));
      if (unwrapped.every((text) => text !== null)) {
        replaceSegments(textarea, segments, (_, index) => unwrapped[index]);
        return;
      }

      // One pair around several lines never renders; remove it as a pair.
      const lastIndex = texts.length - 1;
      const hasOneMarker = (text) => text.split(marker).length === 2;
      if (lastIndex > 0 && texts[0].startsWith(marker) && hasOneMarker(texts[0]) &&
          texts[lastIndex].endsWith(marker) && hasOneMarker(texts[lastIndex])) {
        replaceSegments(textarea, segments, (text, index) => {
          if (index === 0) return text.slice(marker.length);
          return index === lastIndex ? text.slice(0, -marker.length) : text;
        });
        return;
      }

      const start = replaceSegments(textarea, segments, (text, index) => (
        unwrapped[index] === null ? wrapInlineText(text, marker) : text
      ));
      // Keep a single run selected without its markers, ready to retype.
      if (lastIndex === 0 && wrapInlineText(texts[0], marker) === `${marker}${texts[0]}${marker}`) {
        textarea.setSelectionRange(start + marker.length, start + marker.length + texts[0].length);
      }
    }

    function insertNoteLink(targetTextarea = elements.noteContent) {
      const textarea = targetTextarea || elements.noteContent;
      if (!textarea) return;
      const { value, selectionStart, selectionEnd } = textarea;
      const urlPlaceholder = "https://";
      const segments = selectionStart === selectionEnd
        ? [{ start: selectionStart, end: selectionEnd }]
        : selectedInlineSegments(value, selectionStart, selectionEnd);
      if (!segments.length) return;
      const firstText = value.slice(segments[0].start, segments[0].end) || "link text";
      const start = replaceSegments(textarea, segments, (text) => `[${text || "link text"}](${urlPlaceholder})`);
      const urlStart = start + firstText.length + 3;
      textarea.setSelectionRange(urlStart, urlStart + urlPlaceholder.length);
    }

    function applyNoteFormattingShortcut(formatting, targetTextarea = elements.noteContent) {
      if (formatting === "link") return insertNoteLink(targetTextarea);
      applyNoteFormatting(formatting, targetTextarea);
    }

    // The full lines that hold the selected text. A line that only contributes
    // its line break is not part of the selection.
    function selectedNoteContentLineRange(targetTextarea = elements.noteContent) {
      const textarea = targetTextarea || elements.noteContent;
      const { value = "", selectionStart = 0, selectionEnd = 0 } = textarea || {};
      const selected = value.slice(selectionStart, selectionEnd);
      const hasText = Boolean(selected.trim());
      const start = lineStartAt(value, selectionStart + (hasText ? selected.length - selected.trimStart().length : 0));
      const end = lineEndAt(value, selectionStart + (hasText ? selected.trimEnd().length : 0));
      return { start, end, text: value.slice(start, end), hasText };
    }

    function blockMarkerType(marker) {
      if (!marker) return "";
      if (marker.startsWith("#")) return "heading";
      if (/^\d/.test(marker)) return "ordered-list";
      return marker.includes("[") ? "task-list" : "bullet-list";
    }

    // Headings and lists replace each other instead of stacking their markers.
    function toggleNoteContentLinePrefix(type, targetTextarea = elements.noteContent) {
      const textarea = targetTextarea || elements.noteContent;
      const { start, end, text } = selectedNoteContentLineRange(textarea);
      const lines = describeLines(text);
      const isTarget = ({ kind }) => kind === "text" || (kind === "blank" && lines.length === 1);
      const targets = lines.filter(isTarget);
      if (!targets.length) return;
      const removePrefix = targets.every(({ line }) => blockMarkerType(blockMarkerPattern.exec(line)[2]) === type);
      const levels = [];
      const nextNumber = (indent) => {
        while (levels.length && levels[levels.length - 1].indent > indent) levels.pop();
        if (!levels.length || levels[levels.length - 1].indent < indent) levels.push({ indent, count: 0 });
        return (levels[levels.length - 1].count += 1);
      };
      let replacement = lines.map((entry) => {
        if (!isTarget(entry)) return entry.line;
        const [prefix, indent] = blockMarkerPattern.exec(entry.line);
        const content = entry.line.slice(prefix.length);
        // Text outside a list must not keep an indent that reads as code.
        const flatIndent = indent.includes(">") ? indent.trimEnd() + " " : "";
        if (removePrefix) return flatIndent + content;
        if (type === "heading") return `${flatIndent}## ${content}`;
        if (type === "ordered-list") return `${indent}${nextNumber(indent.length)}. ${content}`;
        return `${indent}${type === "task-list" ? "- [ ] " : "- "}${content}`;
      }).join("\n");
      const { length } = replacement;
      // A list item absorbs plain text on the next line, so keep them apart.
      const { value } = textarea;
      const isListLine = (line) => /-list$/.test(blockMarkerType(blockMarkerPattern.exec(line)[2]));
      const previousLine = start > 0 ? value.slice(lineStartAt(value, start - 1), start - 1) : "";
      const nextLine = end < value.length ? value.slice(end + 1, lineEndAt(value, end + 1)) : "";
      const before = removePrefix && type !== "heading" && isListLine(previousLine)
        ? `${quoteMarkers(lines[0].line)}\n` : "";
      if (!removePrefix && type !== "heading" && /^\S/.test(nextLine) &&
          describeLines(nextLine)[0].kind === "text" && !blockMarkerPattern.exec(nextLine)[2]) {
        replacement += `\n${quoteMarkers(lines[lines.length - 1].line)}`;
      }
      const selectionStart = start + before.length;
      replaceNoteContentSelection(before + replacement, start, end, selectionStart, selectionStart + length, textarea);
    }

    // Blocks occupy whole lines, with a blank line between them and other text.
    function replaceNoteContentBlock(textarea, start, end, block, selectionOffset, selectionLength) {
      const { value } = textarea;
      const followsText = start > 0 && value.slice(lineStartAt(value, start - 1), start - 1).trim();
      const precedesText = end < value.length && value.slice(end + 1, lineEndAt(value, end + 1)).trim();
      const before = followsText ? "\n" : "";
      const selectionStart = start + before.length + selectionOffset;
      replaceNoteContentSelection(
        before + block + (precedesText ? "\n" : ""), start, end, selectionStart, selectionStart + selectionLength, textarea,
      );
    }

    // Without selected text, a new block starts below the caret's line.
    function insertNoteContentBlock(textarea, range, block, selectionOffset, selectionLength) {
      if (range.hasText || !range.text.trim()) {
        replaceNoteContentBlock(textarea, range.start, range.end, block, selectionOffset, selectionLength);
        return;
      }
      const { value } = textarea;
      const precedesText = range.end < value.length && value.slice(range.end + 1, lineEndAt(value, range.end + 1)).trim();
      const selectionStart = range.end + 2 + selectionOffset;
      replaceNoteContentSelection(
        `\n\n${block}${precedesText ? "\n" : ""}`, range.end, range.end, selectionStart, selectionStart + selectionLength, textarea,
      );
    }

    function findFencedBlock(value, start, end) {
      let fence = "";
      let block = null;
      let offset = 0;
      for (const line of value.split("\n")) {
        const lineEnd = offset + line.length;
        const nextFence = advanceFence(fence, line);
        if (!fence && nextFence) {
          block = { start: offset, contentStart: lineEnd + 1 };
        } else if (fence && !nextFence && block.start <= start && lineEnd >= end) {
          return { ...block, contentEnd: Math.max(block.contentStart, offset - 1), end: lineEnd };
        }
        fence = nextFence;
        offset = lineEnd + 1;
        if (offset > end && !fence) break;
      }
      return null;
    }

    function toggleNoteContentCodeBlock(textarea) {
      const range = selectedNoteContentLineRange(textarea);
      const existing = findFencedBlock(textarea.value, range.start, range.end);
      if (existing) {
        const content = textarea.value.slice(existing.contentStart, existing.contentEnd);
        replaceNoteContentSelection(content, existing.start, existing.end, existing.start, existing.start + content.length, textarea);
        return;
      }
      const text = range.hasText ? range.text : "";
      const longestRun = Math.max(0, ...(text.match(/`+/g) || []).map((run) => run.length));
      const fence = "`".repeat(Math.max(3, longestRun + 1));
      insertNoteContentBlock(textarea, range, `${fence}\n${text}\n${fence}`, fence.length + 1, text.length);
    }

    // The range grown to the whole alert when it starts inside one.
    function expandToAlert(value, { start, end }) {
      let alertStart = start;
      while (!alertHeaderPattern.test(value.slice(alertStart, lineEndAt(value, alertStart)))) {
        if (!alertStart || !quotePattern.test(value.slice(alertStart, lineEndAt(value, alertStart)))) return null;
        alertStart = lineStartAt(value, alertStart - 1);
      }
      let alertEnd = end;
      while (alertEnd < value.length) {
        const nextLine = value.slice(alertEnd + 1, lineEndAt(value, alertEnd + 1));
        if (!quotePattern.test(nextLine) || alertHeaderPattern.test(nextLine)) break;
        alertEnd += nextLine.length + 1;
      }
      return { start: alertStart, end: alertEnd, lines: value.slice(alertStart, alertEnd).split("\n") };
    }

    function toggleNoteContentAlert(textarea) {
      const range = selectedNoteContentLineRange(textarea);
      const existing = expandToAlert(textarea.value, range);
      const quoteLines = (lines) => lines.map((line) => line.trim() ? `> ${line}` : ">").join("\n");
      if (existing) {
        const content = existing.lines.slice(1).map((line) => line.replace(quotePattern, ""));
        if (existing.lines.every((line) => quotePattern.test(line))) {
          const text = content.join("\n");
          replaceNoteContentSelection(text, existing.start, existing.end, existing.start, existing.start + text.length, textarea);
          return;
        }
        // The selection continues past the alert, so extend the alert over it.
        const header = existing.lines[0];
        const body = quoteLines(content);
        replaceNoteContentBlock(textarea, existing.start, existing.end, `${header}\n${body}`, header.length + 1, body.length);
        return;
      }
      const body = quoteLines(range.hasText ? range.text.split("\n") : ["Add a note"]);
      insertNoteContentBlock(textarea, range, `> [!NOTE]\n${body}`, 12, body.length - 2);
    }

    // Each selected line becomes a row; the header keeps placeholder names.
    function insertNoteContentTable(textarea) {
      const range = selectedNoteContentLineRange(textarea);
      const lines = range.hasText ? range.text.split("\n").filter((line) => line.trim()) : [];
      if (lines.length && lines.every((line) => tableRowPattern.test(line))) return;
      const rows = lines.map((line) => `| ${line.replace(linePrefixPattern, "").trim().replace(/\\?\|/g, "\\|")} | |`);
      if (!rows.length) rows.push("| Cell 1 | Cell 2 |");
      insertNoteContentBlock(
        textarea, range, ["| Column 1 | Column 2 |", "| --- | --- |", ...rows].join("\n"), 2, "Column 1".length,
      );
    }

    // The reference follows the selected text and its definition goes to the end
    // of the note, so neither splits the surrounding text.
    function insertNoteContentFootnote(textarea) {
      const { value, selectionStart, selectionEnd } = textarea;
      const segments = selectedInlineSegments(value, selectionStart, selectionEnd);
      if (selectionStart !== selectionEnd && !segments.length) return;
      const position = segments.length ? segments[segments.length - 1].end : selectionEnd;
      const label = `[^${nextFootnoteNumber(textarea)}]`;
      const text = label + value.slice(position);
      const gap = text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n";
      const replacement = `${text}${gap}${label}: `;
      const caret = position + replacement.length;
      replaceNoteContentSelection(replacement, position, value.length, caret, caret, textarea);
    }

    function nextFootnoteNumber(targetTextarea = elements.noteContent) {
      const textarea = targetTextarea || elements.noteContent;
      if (!textarea) return 1;
      const references = [...textarea.value.matchAll(/\[\^(\d+)\]/g)]
        .map((match) => Number.parseInt(match[1], 10))
        .filter(Number.isFinite);
      return references.length ? Math.max(...references) + 1 : 1;
    }

    function applyNoteFormatting(formatting, targetTextarea = elements.noteContent) {
      const textarea = targetTextarea || elements.noteContent;
      if (!textarea) return;
      if (formatting === "bold") return toggleNoteContentWrapper("**", textarea);
      if (formatting === "italic") return toggleNoteContentWrapper("*", textarea);
      if (formatting === "strikethrough") return toggleNoteContentWrapper("~~", textarea);
      if (formatting === "inline-code") return toggleNoteContentWrapper("`", textarea);
      if (["heading", "bullet-list", "task-list", "ordered-list"].includes(formatting)) {
        return toggleNoteContentLinePrefix(formatting, textarea);
      }
      if (formatting === "code-block") return toggleNoteContentCodeBlock(textarea);
      if (formatting === "table") return insertNoteContentTable(textarea);
      if (formatting === "alert") return toggleNoteContentAlert(textarea);
      if (formatting === "footnote") return insertNoteContentFootnote(textarea);
    }

    function syncFormattingScrollCues() {
      document.querySelectorAll(".note-formatting-toolbar").forEach((toolbar) => {
        const track = toolbar.querySelector(".formatting-scroll-track");
        if (!track) return;
        const mobile = window.matchMedia("(max-width: 820px)").matches;
        const before = toolbar.querySelector('[data-formatting-scroll="before"]');
        const after = toolbar.querySelector('[data-formatting-scroll="after"]');
        before.hidden = !mobile || track.scrollLeft <= 1;
        after.hidden = !mobile || track.scrollWidth - track.clientWidth - track.scrollLeft <= 1;
      });
    }

    function bindFormattingScrollCues() {
      const observer = typeof ResizeObserver === "function" ? new ResizeObserver(syncFormattingScrollCues) : null;
      document.querySelectorAll(".note-formatting-toolbar").forEach((toolbar) => {
        const track = api.createElement("div", { className: "formatting-scroll-track" });
        track.append(...toolbar.childNodes);
        const before = api.createElement("button", { type: "button", className: "formatting-scroll-button", text: "←",
          dataset: { formattingScroll: "before" }, attributes: { "aria-label": "Earlier formatting tools" } });
        const after = api.createElement("button", { type: "button", className: "formatting-scroll-button", text: "More →",
          dataset: { formattingScroll: "after" }, attributes: { "aria-label": "More formatting tools" } });
        toolbar.append(before, track, after);
        [before, after].forEach((button) => button.addEventListener("click", () => {
          track.scrollBy({ left: (button === before ? -1 : 1) * Math.max(120, track.clientWidth * 0.7),
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }));
        track.addEventListener("scroll", syncFormattingScrollCues, { passive: true });
        observer?.observe(toolbar); observer?.observe(track);
      });
      window.addEventListener("resize", syncFormattingScrollCues);
      syncFormattingScrollCues();
    }

    function taskCheckboxLabel(checkbox) {
      const text = checkbox.nextElementSibling?.classList.contains("markdown-task-content")
        ? checkbox.nextElementSibling.textContent.trim()
        : "";
      const base = checkbox.checked ? "Completed task" : "Incomplete task";
      return text ? `${base}: ${text}` : base;
    }

    function previewTaskNoteId(textarea) {
      return textarea === elements.noteContent ? elements.noteId.value : ui.secondaryNoteId;
    }

    // A preview checkbox edits only the task marker character in the pane's
    // source textarea, then reuses that textarea's input pipeline for dirty
    // state, preview rendering, and autosave.
    function toggleTaskFromPreview(container, textarea, checkbox) {
      const line = Number(checkbox.dataset.markdownTaskLine);
      const checked = checkbox.checked;
      const noteId = previewTaskNoteId(textarea);
      const trashed = Boolean(noteId && library.notes.find((note) => note.id === noteId)?.deletedAt);
      const marker = globalThis.NookMarkdown.locateTaskMarker(textarea.value, line);
      if (textarea.disabled || textarea.readOnly || trashed || !marker || marker.checked === checked) {
        checkbox.checked = !checked;
        api.showToast(
          trashed ? "Restore this note before changing its tasks." : "This task can't be changed right now.",
          "error",
        );
        return;
      }

      const hadFocus = document.activeElement === checkbox;
      const scrollTop = container.scrollTop;
      textarea.setRangeText(checked ? "x" : " ", marker.offset, marker.offset + 1, "preserve");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));

      // Preview mode re-renders synchronously, Split mode on the next frame,
      // and Side note preview not at all; follow whichever box is current.
      const syncRenderedTask = () => {
        const current = checkbox.isConnected
          ? checkbox
          : container.querySelector(`input[data-markdown-task-line="${line}"]`);
        if (!current) return;
        current.setAttribute("aria-label", taskCheckboxLabel(current));
        if (hadFocus && document.activeElement !== current) current.focus({ preventScroll: true });
      };
      if (!checkbox.isConnected) container.scrollTop = scrollTop;
      syncRenderedTask();
      window.requestAnimationFrame(syncRenderedTask);
    }

    Object.assign(api, {
      toggleTaskFromPreview,
      bindFormattingScrollCues,
      syncFormattingScrollCues,
      replaceNoteContentSelection,
      toggleNoteContentWrapper,
      insertNoteLink,
      applyNoteFormattingShortcut,
      selectedNoteContentLineRange,
      toggleNoteContentLinePrefix,
      nextFootnoteNumber,
      applyNoteFormatting,
    });
  });
})();
