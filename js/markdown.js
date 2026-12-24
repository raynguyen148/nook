(() => {
  "use strict";

  const SAFE_LINK_SCHEME = /^(?:https?:|mailto:|tel:)/i;
  const SAFE_RELATIVE_LINK = /^(?:[./#?]|$)/;
  const ESCAPABLE_PUNCTUATION = /[\\`*_{}[\]()#+.\-!~|>$]/;
  const WORD_CHARACTER = /[\p{L}\p{N}]/u;
  const ALERT_TYPES = new Set(["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"]);
  const ALERT_ICON_PATHS = Object.freeze({
    note: [
      "M12 8h.01",
      "M12 12v4",
      "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z",
    ],
    tip: [
      "M9 18h6",
      "M10 22h4",
      "M12 2a7 7 0 0 0-7 7c0 2.5 1.5 4.5 3 6h8c1.5-1.5 3-3.5 3-6a7 7 0 0 0-7-7z",
    ],
    important: [
      "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
      "M12 7v4",
      "M12 14h.01",
    ],
    warning: [
      "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z",
      "M12 9v4",
      "M12 17h.01",
    ],
    caution: [
      "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
      "M12 8v4",
      "M12 16h.01",
    ],
  });
  const HTML_ENTITIES = Object.freeze({
    amp: "&",
    apos: "'",
    gt: ">",
    hellip: "…",
    ldquo: "“",
    lsquo: "‘",
    mdash: "—",
    nbsp: "\u00a0",
    ndash: "–",
    quot: '"',
    rdquo: "”",
    rsquo: "’",
  });
  const MAX_SOURCE_LINES = 5000;
  const MAX_BLOCK_DEPTH = 24;
  let renderSequence = 0;
  let emailFeedbackPopover = null;
  let emailFeedbackTimer = 0;

  class MarkdownSafetyError extends Error {}

  function createElement(tagName, className = "") {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    return element;
  }

  function createAlertIcon(kind) {
    const paths = ALERT_ICON_PATHS[kind] || ALERT_ICON_PATHS.note;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("markdown-alert__icon");
    paths.forEach((d) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      svg.append(path);
    });
    return svg;
  }

  function appendText(parent, text) {
    if (text) parent.append(document.createTextNode(text));
  }

  function decodeEntity(entity) {
    const named = entity.slice(1, -1);
    if (HTML_ENTITIES[named]) return HTML_ENTITIES[named];
    const numeric = named.match(/^#(x[\da-f]+|\d+)$/i);
    if (numeric) {
      const codePoint = numeric[1].toLowerCase().startsWith("x")
        ? Number.parseInt(numeric[1].slice(1), 16)
        : Number.parseInt(numeric[1], 10);
      if (Number.isSafeInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
        try {
          return String.fromCodePoint(codePoint);
        } catch {
          return entity;
        }
      }
    }
    return entity;
  }

  function appendDecodedText(parent, text) {
    let start = 0;
    const entityPattern = /&(?:#x[\da-f]+|#\d+|[a-z][a-z\d]+);/gi;
    let match = entityPattern.exec(text);
    while (match) {
      appendText(parent, text.slice(start, match.index));
      appendText(parent, decodeEntity(match[0]));
      start = match.index + match[0].length;
      match = entityPattern.exec(text);
    }
    appendText(parent, text.slice(start));
  }

  function unescapeMarkdown(value) {
    return value.replace(/\\([\\`*_{}[\]()#+.\-!~|>$])/g, "$1");
  }

  function normalizeReferenceLabel(value) {
    return unescapeMarkdown(value).trim().replace(/[\t\r\n ]+/g, " ").toLocaleLowerCase();
  }

  function normalizeLines(source) {
    return String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  }

  function createRenderScope(options) {
    renderSequence += 1;
    let prefix = String(options?.idPrefix ?? "markdown").trim().replace(/[^a-z\d_-]+/gi, "-");
    prefix = prefix.replace(/^-+|-+$/g, "") || "markdown";
    if (!/^[a-z_]/i.test(prefix)) prefix = `md-${prefix}`;
    return `${prefix}-${renderSequence}`;
  }

  function assertBlockDepth(depth) {
    if (depth > MAX_BLOCK_DEPTH) {
      throw new MarkdownSafetyError("Markdown block nesting exceeds the safety limit.");
    }
  }

  function withSourceLineNumbers(lines, sourceLineNumbers) {
    Object.defineProperty(lines, "sourceLineNumbers", {
      value: sourceLineNumbers,
      configurable: true,
    });
    return lines;
  }

  function sourceLineAt(lines, index, context) {
    if (index >= lines.length) {
      // Nested blocks carry original line numbers. Their end is local to that
      // slice, not the end of the entire document (used by top-level lines).
      const lastSourceLine = lines.sourceLineNumbers?.at(-1);
      return Number.isInteger(lastSourceLine) ? lastSourceLine + 1 : context?.sourceLineCount ?? index;
    }
    return lines.sourceLineNumbers?.[index] ?? index;
  }

  function sourceLineRange(lines, startIndex, endIndex, context) {
    const sourceStart = sourceLineAt(lines, startIndex, context);
    const sourceEnd = Math.max(sourceStart + 1, sourceLineAt(lines, endIndex, context));
    return { sourceStart, sourceEnd };
  }

  function addSourceLineRange(block, lines, startIndex, endIndex, context) {
    return Object.assign(block, sourceLineRange(lines, startIndex, endIndex, context));
  }

  function countIndent(line) {
    const match = line.match(/^[ \t]*/);
    return (match?.[0] || "").replace(/\t/g, "    ").length;
  }

  function isSafeLink(value) {
    const url = unescapeMarkdown(value).trim();
    if (!url || /[\u0000-\u0020]/.test(url)) return false;
    if (/^www\./i.test(url)) return true;
    return SAFE_LINK_SCHEME.test(url) || SAFE_RELATIVE_LINK.test(url);
  }

  function createInlinePairMaps(source) {
    const brackets = new Map();
    const parentheses = new Map();
    const angles = new Map();
    const bracketStack = [];
    const parenthesisStack = [];
    const angleStack = [];
    for (let index = 0; index < source.length; index += 1) {
      if (source[index] === "\\") {
        index += 1;
        continue;
      }
      if (source[index] === "[") bracketStack.push(index);
      else if (source[index] === "]" && bracketStack.length) brackets.set(bracketStack.pop(), index);
      else if (source[index] === "(") parenthesisStack.push(index);
      else if (source[index] === ")" && parenthesisStack.length) parentheses.set(parenthesisStack.pop(), index);
      else if (source[index] === "<") angleStack.push(index);
      else if (source[index] === ">" && angleStack.length) angles.set(angleStack.pop(), index);
    }
    return { angles, brackets, parentheses };
  }

  function findClosingDelimiter(source, start, delimiter) {
    let index = start;
    while (index < source.length) {
      if (source[index] === "\\") {
        index += 2;
        continue;
      }
      if (source.startsWith(delimiter, index)) return index;
      index += 1;
    }
    return -1;
  }

  // Code spans close only on a backtick run of exactly the opener's length,
  // and backslashes inside them are literal. A failed search is remembered per
  // run length: any later opener of that length searches a suffix of it.
  function findCodeSpanClose(source, start, runLength, misses) {
    if (start >= (misses.get(runLength) ?? Infinity)) return -1;
    let index = source.indexOf("`", start);
    while (index !== -1) {
      let end = index + 1;
      while (source[end] === "`") end += 1;
      if (end - index === runLength) return index;
      index = source.indexOf("`", end);
    }
    misses.set(runLength, start);
    return -1;
  }

  // Finds the first `char` delimiter run after `start` that can close
  // emphasis of `kind` (1 = em, 2 = strong, 3 = either). Runs are matched by
  // length, so one "*" never closes on half of a "**" run. `skippedOdd`
  // reports an unbalanced inner run of the other size, which tells the caller
  // to close on the end of a 3+ run ("*a **b***") rather than its start
  // ("*a***"). Failed scans are remembered per kind, as later openers only
  // search a suffix of the same text.
  function findEmphasisCloser(source, start, char, kind, misses) {
    const key = `${char}${kind}`;
    if (start >= (misses.get(key) ?? Infinity)) return null;
    let skipped = 0;
    let index = start;
    while (index < source.length) {
      if (source[index] === "\\") {
        index += 2;
        continue;
      }
      if (source[index] !== char) {
        index += 1;
        continue;
      }
      let end = index + 1;
      while (source[end] === char) end += 1;
      const length = end - index;
      const canClose = index > start &&
        !/\s/.test(source[index - 1]) &&
        (char !== "_" || !WORD_CHARACTER.test(source[end] || ""));
      if (canClose && (kind === 3 || length === kind || length >= 3)) {
        return { index, length, skippedOdd: skipped % 2 === 1 };
      }
      if (kind !== 3 && length < 3 && length !== kind) skipped += 1;
      index = end;
    }
    misses.set(key, start);
    return null;
  }

  function emphasisCloserPosition(closer, width) {
    return closer.length >= 3 && closer.skippedOdd ? closer.index + closer.length - width : closer.index;
  }

  // Matches emphasis opened by a `runLength` delimiter run at `index`:
  // "*" => em, "**" => strong, and "***" => em and strong nested in the order
  // their closers appear. Returns null when the run has no usable closer.
  function matchEmphasisAt(source, index, runLength, misses) {
    const char = source[index];
    if (runLength < 3) {
      const closer = findEmphasisCloser(source, index + runLength, char, runLength, misses);
      if (!closer) return null;
      const closeAt = emphasisCloserPosition(closer, runLength);
      return {
        openStart: index,
        tags: [runLength === 1 ? "em" : "strong"],
        contentStart: index + runLength,
        contentEnd: closeAt,
        end: closeAt + runLength,
      };
    }
    const openStart = index + runLength - 3;
    const first = findEmphasisCloser(source, index + runLength, char, 3, misses);
    if (!first) return null;
    if (first.length >= 3) {
      return { openStart, tags: ["em", "strong"], contentStart: openStart + 3, contentEnd: first.index, end: first.index + 3 };
    }
    // The inner pair closes first; the outer one needs its own closer later.
    const outerWidth = first.length === 2 ? 1 : 2;
    const outer = findEmphasisCloser(source, first.index + first.length, char, outerWidth, misses);
    if (!outer) return null;
    const closeAt = emphasisCloserPosition(outer, outerWidth);
    return {
      openStart,
      tags: [outerWidth === 1 ? "em" : "strong"],
      contentStart: openStart + outerWidth,
      contentEnd: closeAt,
      end: closeAt + outerWidth,
    };
  }

  function parseLinkDestination(body) {
    const value = body.trim();
    if (!value) return null;
    let url = "";
    let remainder = "";
    if (value.startsWith("<")) {
      const end = value.indexOf(">");
      if (end === -1) return null;
      url = value.slice(1, end);
      remainder = value.slice(end + 1).trim();
    } else {
      const match = value.match(/^(\S+)/);
      if (!match) return null;
      url = match[1];
      remainder = value.slice(match[1].length).trim();
    }
    const titleMatch = remainder.match(/^(?:"([^"]*)"|'([^']*)'|\(([^)]*)\))$/);
    return { url: unescapeMarkdown(url), title: titleMatch ? titleMatch[1] ?? titleMatch[2] ?? titleMatch[3] : "" };
  }

  function getEmailAddressFromMailto(url) {
    const address = url.slice("mailto:".length).split("?")[0];
    try {
      return decodeURIComponent(address);
    } catch {
      return address;
    }
  }

  async function writeClipboardText(text) {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement("textarea");
    const activeElement = document.activeElement;
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.append(textarea);
    let copied = false;
    try {
      textarea.focus();
      textarea.select();
      copied = document.execCommand("copy");
    } finally {
      textarea.remove();
      if (activeElement?.isConnected && activeElement !== document.body) {
        try {
          activeElement.focus({ preventScroll: true });
        } catch { /* Keep the copy result even if focus cannot be restored. */ }
      }
    }
    if (!copied) throw new Error("Copy is not available in this browser.");
  }

  function positionEmailFeedbackPopover(anchor) {
    if (!emailFeedbackPopover || !anchor.isConnected) return;
    const anchorRect = anchor.getBoundingClientRect();
    const popoverRect = emailFeedbackPopover.getBoundingClientRect();
    const edge = 8;
    const gap = 8;
    const maxLeft = Math.max(edge, window.innerWidth - popoverRect.width - edge);
    const left = Math.min(maxLeft, Math.max(edge, anchorRect.left + (anchorRect.width - popoverRect.width) / 2));
    let top = anchorRect.top - popoverRect.height - gap;
    if (top < edge) top = Math.min(window.innerHeight - popoverRect.height - edge, anchorRect.bottom + gap);
    emailFeedbackPopover.style.left = `${Math.round(left)}px`;
    emailFeedbackPopover.style.top = `${Math.round(Math.max(edge, top))}px`;
  }

  function showEmailFeedbackPopover(anchor, copied) {
    if (!anchor.isConnected) return;
    if (!emailFeedbackPopover) {
      emailFeedbackPopover = createElement("div", "markdown-email-feedback");
      emailFeedbackPopover.setAttribute("popover", "auto");
      emailFeedbackPopover.setAttribute("role", "status");
      emailFeedbackPopover.setAttribute("aria-live", "polite");
    }
    const popoverHost = anchor.closest("dialog[open]") || document.body;
    if (emailFeedbackPopover.parentElement !== popoverHost) popoverHost.append(emailFeedbackPopover);
    emailFeedbackPopover.textContent = copied ? "Email copied" : "Could not copy email";
    emailFeedbackPopover.classList.toggle("markdown-email-feedback--error", !copied);

    if (typeof emailFeedbackPopover.showPopover === "function") {
      if (emailFeedbackPopover.matches(":popover-open")) emailFeedbackPopover.hidePopover();
      emailFeedbackPopover.showPopover();
      positionEmailFeedbackPopover(anchor);
    } else {
      emailFeedbackPopover.removeAttribute("popover");
      emailFeedbackPopover.classList.add("is-visible");
      positionEmailFeedbackPopover(anchor);
    }

    window.clearTimeout(emailFeedbackTimer);
    emailFeedbackTimer = window.setTimeout(() => {
      if (!emailFeedbackPopover) return;
      if (typeof emailFeedbackPopover.hidePopover === "function" && emailFeedbackPopover.matches(":popover-open")) {
        emailFeedbackPopover.hidePopover();
      } else {
        emailFeedbackPopover.classList.remove("is-visible");
      }
    }, 1600);
  }

  function makeEmailCopyButton(label, url, context, destination) {
    const email = getEmailAddressFromMailto(url);
    const button = createElement("button", "markdown-email-copy");
    button.type = "button";
    button.setAttribute("aria-label", `Copy email address: ${email}`);
    button.title = "Copy email address";
    const plainLabel = label === destination.url || label === unescapeMarkdown(destination.url) || label === destination.url.replace(/^mailto:/i, "");
    if (plainLabel) appendDecodedText(button, label);
    else appendInline(button, label, context);
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (button.getAttribute("aria-busy") === "true") return;
      button.setAttribute("aria-busy", "true");
      try {
        await writeClipboardText(email);
        showEmailFeedbackPopover(button, true);
      } catch {
        showEmailFeedbackPopover(button, false);
      } finally {
        button.removeAttribute("aria-busy");
      }
    });
    return button;
  }

  function makeLink(label, destination, context) {
    if (!destination || !isSafeLink(destination.url)) return null;
    const link = createElement("a");
    const url = unescapeMarkdown(destination.url).trim();
    if (url.toLowerCase().startsWith("mailto:")) return makeEmailCopyButton(label, url, context, destination);
    link.href = url.startsWith("www.") ? `https://${url}` : url;
    link.rel = "noreferrer noopener";
    link.target = "_blank";
    if (destination.title) link.title = destination.title;
    const plainLabel = label === destination.url || label === unescapeMarkdown(destination.url) || label === destination.url.replace(/^mailto:/i, "");
    if (plainLabel) appendDecodedText(link, label);
    else appendInline(link, label, context);
    return link;
  }

  function makeImage(label, destination) {
    // Keep image syntax offline: expose its accessible label without creating a fetchable element.
    const imageAlt = createElement("span", "markdown-image-alt");
    const local = /^nook-asset:([a-zA-Z0-9_-]{1,100})$/.exec(destination?.url || "");
    if (local) {
      imageAlt.className = "markdown-local-image";
      imageAlt.dataset.nookAssetId = local[1];
      const width = /^width=(\d{2,4})$/.exec(destination.title || "");
      if (width) imageAlt.dataset.nookImageWidth = String(Math.max(80, Math.min(4096, Number(width[1]))));
    }
    imageAlt.setAttribute("role", "img");
    imageAlt.setAttribute("aria-label", `Image: ${label || "untitled"}`);
    appendText(imageAlt, label || "Image");
    return imageAlt;
  }

  function parseInlineLinkAt(source, index, context, pairs) {
    const labelStart = source[index] === "!" ? index + 1 : index;
    if (source[labelStart] !== "[") return null;
    const labelEnd = pairs.brackets.get(labelStart);
    if (labelEnd === undefined) return null;
    const label = source.slice(labelStart + 1, labelEnd);
    const afterLabel = labelEnd + 1;
    if (source[afterLabel] === "(") {
      const destinationEnd = pairs.parentheses.get(afterLabel);
      if (destinationEnd === undefined) return null;
      const destination = parseLinkDestination(source.slice(afterLabel + 1, destinationEnd));
      return destination ? { end: destinationEnd + 1, label, destination } : null;
    }
    let referenceEnd = afterLabel;
    let referenceLabel = label;
    if (source[afterLabel] === "[") {
      const end = pairs.brackets.get(afterLabel);
      if (end === undefined) return null;
      referenceEnd = end + 1;
      referenceLabel = source.slice(afterLabel + 1, end) || label;
    }
    const reference = context.references.get(normalizeReferenceLabel(referenceLabel));
    if (!reference) return null;
    return { end: referenceEnd, label, destination: reference };
  }

  function stripMarkdownLinks(source) {
    const pairs = createInlinePairMaps(source);
    let result = "";
    let cursor = 0;
    let index = 0;
    while (index < source.length) {
      const image = source[index] === "!" && source[index + 1] === "[";
      const labelStart = image ? index + 1 : index;
      if (source[labelStart] !== "[") {
        index += 1;
        continue;
      }
      const labelEnd = pairs.brackets.get(labelStart);
      if (labelEnd === undefined) {
        index += 1;
        continue;
      }
      const destinationStart = labelEnd + 1;
      const destinationEnd = source[destinationStart] === "("
        ? pairs.parentheses.get(destinationStart)
        : source[destinationStart] === "["
          ? pairs.brackets.get(destinationStart)
          : undefined;
      if (destinationEnd === undefined) {
        index += 1;
        continue;
      }
      result += source.slice(cursor, index);
      result += source.slice(labelStart + 1, labelEnd);
      cursor = destinationEnd + 1;
      index = cursor;
    }
    return `${result}${source.slice(cursor)}`;
  }

  function stripAngleSyntax(source) {
    let result = "";
    let cursor = 0;
    let opening = source.indexOf("<");
    while (opening !== -1) {
      const closing = source.indexOf(">", opening + 1);
      if (closing === -1) break;
      const candidate = source.slice(opening + 1, closing);
      const autolink = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:[^<>]+|[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)$/.test(candidate);
      result += source.slice(cursor, opening);
      if (autolink) result += candidate;
      cursor = closing + 1;
      opening = source.indexOf("<", cursor);
    }
    return `${result}${source.slice(cursor)}`;
  }

  function trimAutolinkPunctuation(value) {
    let result = value;
    while (/[.,!?;:]$/.test(result)) result = result.slice(0, -1);
    if (result.endsWith(")") && (result.match(/\(/g) || []).length < (result.match(/\)/g) || []).length) {
      result = result.slice(0, -1);
    }
    return result;
  }

  function parseAutolinkAt(source, index) {
    const previous = source[index - 1] || "";
    if (previous && !/[\s([<{]/.test(previous)) return null;
    const value = source.slice(index);
    const urlMatch = value.match(/^(?:https?:\/\/|www\.)[^\s<>]+/i);
    if (urlMatch) {
      const raw = trimAutolinkPunctuation(urlMatch[0]);
      if (raw && isSafeLink(raw)) return { end: index + raw.length, label: raw, url: raw };
    }
    const emailMatch = value.match(/^[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
    if (emailMatch) {
      const email = emailMatch[0];
      return { end: index + email.length, label: email, url: `mailto:${email}` };
    }
    return null;
  }

  function appendInline(parent, source, context, depth = 0) {
    if (depth > MAX_BLOCK_DEPTH) {
      throw new MarkdownSafetyError("Markdown inline nesting exceeds the safety limit.");
    }
    let index = 0;
    let textStart = 0;
    const pairs = createInlinePairMaps(source);
    const codeSpanMisses = new Map();
    const emphasisMisses = new Map();
    let mathMissFrom = Infinity;
    let delimiterRunEnd = 0;

    const flushText = (end) => {
      appendDecodedText(parent, source.slice(textStart, end));
    };

    const appendNested = (tagName, content, className = "") => {
      const element = createElement(tagName, className);
      appendInline(element, content, context, depth + 1);
      parent.append(element);
    };

    while (index < source.length) {
      const character = source[index];

      if (character === "\\" && ESCAPABLE_PUNCTUATION.test(source[index + 1] || "")) {
        flushText(index);
        appendText(parent, source[index + 1]);
        index += 2;
        textStart = index;
        continue;
      }

      if (character === "`") {
        let runLength = 1;
        while (source[index + runLength] === "`") runLength += 1;
        const closingIndex = findCodeSpanClose(source, index + runLength, runLength, codeSpanMisses);
        if (closingIndex !== -1) {
          flushText(index);
          const code = createElement("code");
          appendText(code, source.slice(index + runLength, closingIndex).replace(/\n/g, " ").trim());
          parent.append(code);
          index = closingIndex + runLength;
          textStart = index;
          continue;
        }
        // An unmatched backtick run is literal as a whole; a shorter run
        // inside it must not open a code span.
        index += runLength;
        continue;
      }

      if (character === "!" && source[index + 1] === "[") {
        const image = parseInlineLinkAt(source, index, context, pairs);
        if (image) {
          flushText(index);
          const element = makeImage(image.label, image.destination);
          if (element?.dataset.nookAssetId) {
            element.dataset.nookImageSource = source.slice(index, image.end);
            element.dataset.nookImageLabel = image.label;
          }
          if (element) parent.append(element);
          else appendDecodedText(parent, source.slice(index, image.end));
          index = image.end;
          textStart = index;
          continue;
        }
      }

      if (character === "[") {
        if (source[index + 1] === "^") {
          const footnoteEnd = pairs.brackets.get(index);
          const footnoteLabel = footnoteEnd === undefined ? "" : source.slice(index + 2, footnoteEnd);
          if (footnoteLabel && context.footnotes.has(normalizeReferenceLabel(footnoteLabel))) {
            flushText(index);
            const normalizedLabel = normalizeReferenceLabel(footnoteLabel);
            const number = registerFootnote(context, normalizedLabel);
            const referenceCount = context.footnoteReferenceCounts.get(normalizedLabel) || 0;
            const referenceNumber = referenceCount + 1;
            context.footnoteReferenceCounts.set(normalizedLabel, referenceNumber);
            const referenceId = getFootnoteReferenceId(context, number, referenceNumber);
            const references = context.footnoteReferences.get(normalizedLabel) || [];
            references.push(referenceId);
            context.footnoteReferences.set(normalizedLabel, references);
            const sup = createElement("sup", "markdown-footnote-ref");
            const link = createElement("a");
            link.href = `#${getFootnoteId(context, number)}`;
            link.id = referenceId;
            link.textContent = `[${number}]`;
            sup.append(link);
            parent.append(sup);
            index = footnoteEnd + 1;
            textStart = index;
            continue;
          }
        }
        const link = parseInlineLinkAt(source, index, context, pairs);
        if (link) {
          flushText(index);
          const element = makeLink(link.label, link.destination, context);
          if (element) parent.append(element);
          else appendDecodedText(parent, source.slice(index, link.end));
          index = link.end;
          textStart = index;
          continue;
        }
      }

      if (character === "<") {
        const closingIndex = pairs.angles.get(index);
        if (closingIndex !== undefined) {
          const candidate = source.slice(index + 1, closingIndex);
          const url = candidate.match(/^(?:https?:\/\/|mailto:)[^\s<>]+$/i) ? candidate : null;
          const email = candidate.match(/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i);
          if (url || email) {
            flushText(index);
            const link = makeLink(candidate, { url: url || `mailto:${candidate}` }, context);
            if (link) parent.append(link);
            index = closingIndex + 1;
            textStart = index;
            continue;
          }
        }
      }

      if ((character === "h" && source.startsWith("http", index)) || (character === "w" && source.startsWith("www.", index)) || /[\w.+-]/.test(character)) {
        const autolink = parseAutolinkAt(source, index);
        if (autolink) {
          flushText(index);
          const link = makeLink(autolink.label, { url: autolink.url }, context);
          if (link) parent.append(link);
          index = autolink.end;
          textStart = index;
          continue;
        }
      }

      if (character === "$" && source[index + 1] !== "$" && !/\s/.test(source[index + 1] || "") && index + 1 < mathMissFrom) {
        // "\$" is escaped (handled above) and never closes math either. A
        // failed search covers every later opener, so it is not repeated.
        const closingIndex = findClosingDelimiter(source, index + 1, "$");
        if (closingIndex === -1) mathMissFrom = index + 1;
        if (closingIndex > index + 1 && !/\s/.test(source[closingIndex - 1] || "")) {
          flushText(index);
          const math = createElement("span", "markdown-math");
          math.setAttribute("aria-label", "Mathematical expression");
          appendText(math, source.slice(index + 1, closingIndex));
          parent.append(math);
          index = closingIndex + 1;
          textStart = index;
          continue;
        }
      }

      if (character === "*" || character === "_") {
        // Positions inside one run share its end; reuse it so retrying each
        // shorter suffix of a long unmatched run stays linear.
        if (index >= delimiterRunEnd || source[delimiterRunEnd - 1] !== character) {
          delimiterRunEnd = index + 1;
          while (source[delimiterRunEnd] === character) delimiterRunEnd += 1;
        }
        const runEnd = delimiterRunEnd;
        const next = source[runEnd] || "";
        const canOpen = next && !/\s/.test(next) && (character !== "_" || !WORD_CHARACTER.test(source[index - 1] || ""));
        const emphasis = canOpen ? matchEmphasisAt(source, index, runEnd - index, emphasisMisses) : null;
        if (emphasis) {
          // Extra opener characters beyond the matched pair stay literal text.
          flushText(emphasis.openStart);
          const outer = createElement(emphasis.tags[0]);
          let inner = outer;
          emphasis.tags.slice(1).forEach((tagName) => {
            const element = createElement(tagName);
            inner.append(element);
            inner = element;
          });
          appendInline(inner, source.slice(emphasis.contentStart, emphasis.contentEnd), context, depth + 1);
          parent.append(outer);
          index = emphasis.end;
          textStart = index;
          continue;
        }
      }

      if (character === "~" && source[index + 1] === "~") {
        const closingIndex = findClosingDelimiter(source, index + 2, "~~");
        if (closingIndex > index + 2 && source[index + 2] !== " ") {
          flushText(index);
          appendNested("del", source.slice(index + 2, closingIndex));
          index = closingIndex + 2;
          textStart = index;
          continue;
        }
      }

      index += 1;
    }

    flushText(source.length);
  }

  function appendInlineLines(parent, lines, context) {
    lines.forEach((line, index) => {
      let value = line;
      const hardBreak = / {2,}$/.test(value) || /\\$/.test(value);
      if (hardBreak) value = value.replace(/ {2,}$|\\$/, "");
      appendInline(parent, value, context);
      if (index < lines.length - 1) parent.append(document.createElement("br"));
      else if (hardBreak) parent.append(document.createElement("br"));
    });
  }

  function appendParagraph(parent, lines, context) {
    const paragraph = createElement("p");
    appendInlineLines(paragraph, lines, context);
    parent.append(paragraph);
  }

  const JS_KEYWORDS = new Set([
    "async", "await", "break", "case", "catch", "class", "const", "continue",
    "debugger", "default", "delete", "do", "else", "enum", "export", "extends",
    "finally", "for", "from", "function", "if", "implements", "import",
    "in", "instanceof", "interface", "let", "new", "of", "package",
    "private", "protected", "public", "readonly", "return", "static", "super",
    "switch", "this", "throw", "try", "type", "typeof", "var", "void", "while",
    "with", "yield"
  ]);

  const JS_LITERALS = new Set([
    "true", "false", "null", "undefined", "NaN", "Infinity"
  ]);

  const PY_KEYWORDS = new Set([
    "and", "as", "assert", "async", "await", "break", "class", "continue", "def",
    "del", "elif", "else", "except", "finally", "for", "from", "global", "if",
    "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise",
    "return", "try", "while", "with", "yield", "self", "cls"
  ]);

  const PY_LITERALS = new Set([
    "True", "False", "None"
  ]);

  const SQL_KEYWORDS = new Set([
    "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET",
    "DELETE", "CREATE", "TABLE", "DROP", "ALTER", "JOIN", "LEFT", "RIGHT",
    "INNER", "OUTER", "FULL", "CROSS", "ON", "GROUP", "BY", "ORDER", "HAVING",
    "LIMIT", "OFFSET", "AND", "OR", "NOT", "NULL", "PRIMARY", "KEY", "FOREIGN",
    "REFERENCES", "AS", "DISTINCT", "UNION", "ALL", "CASE", "WHEN", "THEN",
    "ELSE", "END", "EXISTS", "IN", "LIKE", "IS", "INDEX", "VIEW", "TRIGGER",
    "COUNT", "SUM", "AVG", "MIN", "MAX", "COALESCE", "CAST", "BEGIN", "COMMIT",
    "ROLLBACK", "TRANSACTION", "BETWEEN", "ASC", "DESC"
  ]);

  const BASH_KEYWORDS = new Set([
    "if", "then", "else", "elif", "fi", "for", "while", "do", "done", "in",
    "case", "esac", "function", "return", "exit", "select", "until", "export",
    "local", "declare", "readonly"
  ]);

  function pushToken(tokens, type, text) {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.type === type && type === "plain") {
      last.text += text;
    } else {
      tokens.push({ type, text });
    }
  }

  function tokenizeCode(code, language) {
    const lang = (language || "").toLowerCase().trim();
    const tokens = [];
    let i = 0;
    const len = code.length;
    let lastSigToken = "";

    if (lang === "javascript" || lang === "js" || lang === "typescript" || lang === "ts" || lang === "jsx" || lang === "tsx") {
      while (i < len) {
        if (code[i] === "/" && code[i + 1] === "/") {
          const end = code.indexOf("\n", i + 2);
          const comment = end === -1 ? code.slice(i) : code.slice(i, end);
          pushToken(tokens, "comment", comment);
          i = end === -1 ? len : end;
          continue;
        }
        if (code[i] === "/" && code[i + 1] === "*") {
          const end = code.indexOf("*/", i + 2);
          const comment = end === -1 ? code.slice(i) : code.slice(i, end + 2);
          pushToken(tokens, "comment", comment);
          i = end === -1 ? len : end + 2;
          continue;
        }
        // Regex literals
        if (code[i] === "/" && code[i + 1] !== "/" && code[i + 1] !== "*") {
          const isRegexContext = !lastSigToken ||
            /[=([{:;,!&|?+*\-%^~<>]/.test(lastSigToken) ||
            /^(?:return|case|typeof|void|delete|yield|await)$/.test(lastSigToken);
          if (isRegexContext) {
            let end = i + 1;
            let inCharClass = false;
            while (end < len) {
              if (code[end] === "\\") {
                end += 2;
              } else if (code[end] === "[" && !inCharClass) {
                inCharClass = true;
                end += 1;
              } else if (code[end] === "]" && inCharClass) {
                inCharClass = false;
                end += 1;
              } else if (code[end] === "/" && !inCharClass) {
                end += 1;
                while (end < len && /[gimsuy]/.test(code[end])) end += 1;
                break;
              } else if (code[end] === "\n") {
                break;
              } else {
                end += 1;
              }
            }
            if (end <= len && code[end - 1] !== "\n") {
              const regexStr = code.slice(i, end);
              pushToken(tokens, "string", regexStr);
              lastSigToken = "/";
              i = end;
              continue;
            }
          }
        }
        if (code[i] === '"' || code[i] === "'" || code[i] === "`") {
          const quote = code[i];
          let end = i + 1;
          while (end < len) {
            if (code[end] === "\\") {
              end += 2;
            } else if (code[end] === quote) {
              end += 1;
              break;
            } else {
              end += 1;
            }
          }
          pushToken(tokens, "string", code.slice(i, end));
          lastSigToken = quote;
          i = end;
          continue;
        }
        if (/\d/.test(code[i]) || (code[i] === "." && /\d/.test(code[i + 1] || ""))) {
          const match = code.slice(i).match(/^(?:0x[\da-fA-F]+|0b[01]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
          if (match) {
            pushToken(tokens, "number", match[0]);
            lastSigToken = match[0];
            i += match[0].length;
            continue;
          }
        }
        if (/[a-zA-Z_$]/.test(code[i])) {
          const match = code.slice(i).match(/^[a-zA-Z0-9_$]+/);
          if (match) {
            const word = match[0];
            const nextIndex = i + word.length;
            let peek = nextIndex;
            while (peek < len && /[ \t]/.test(code[peek])) peek += 1;

            if (JS_KEYWORDS.has(word)) {
              pushToken(tokens, "keyword", word);
            } else if (JS_LITERALS.has(word)) {
              pushToken(tokens, "boolean", word);
            } else if (code[peek] === "(") {
              pushToken(tokens, "function", word);
            } else if (/^[A-Z]/.test(word)) {
              pushToken(tokens, "type", word);
            } else {
              pushToken(tokens, "plain", word);
            }
            lastSigToken = word;
            i = nextIndex;
            continue;
          }
        }
        const opMatch = code.slice(i).match(/^(?:=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\:|\+\+|--|\+=|-=|\*=|\/=|[\+\-\*\/%&|^~<>=!?:;,.\(\)\{\}\[\]])/);
        if (opMatch) {
          pushToken(tokens, "operator", opMatch[0]);
          lastSigToken = opMatch[0];
          i += opMatch[0].length;
          continue;
        }
        pushToken(tokens, "plain", code[i]);
        i += 1;
      }
    } else if (lang === "python" || lang === "py") {
      while (i < len) {
        if (code[i] === "#") {
          const end = code.indexOf("\n", i + 1);
          const comment = end === -1 ? code.slice(i) : code.slice(i, end);
          pushToken(tokens, "comment", comment);
          i = end === -1 ? len : end;
          continue;
        }
        if (code.startsWith('"""', i) || code.startsWith("'''", i)) {
          const quote = code.slice(i, i + 3);
          const end = code.indexOf(quote, i + 3);
          const str = end === -1 ? code.slice(i) : code.slice(i, end + 3);
          pushToken(tokens, "string", str);
          i = end === -1 ? len : end + 3;
          continue;
        }
        if (code[i] === '"' || code[i] === "'") {
          const quote = code[i];
          let end = i + 1;
          while (end < len) {
            if (code[end] === "\\") {
              end += 2;
            } else if (code[end] === quote) {
              end += 1;
              break;
            } else {
              end += 1;
            }
          }
          pushToken(tokens, "string", code.slice(i, end));
          i = end;
          continue;
        }
        if (/\d/.test(code[i])) {
          const match = code.slice(i).match(/^(?:0x[\da-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
          if (match) {
            pushToken(tokens, "number", match[0]);
            i += match[0].length;
            continue;
          }
        }
        if (code[i] === "@" && /[a-zA-Z_]/.test(code[i + 1] || "")) {
          const match = code.slice(i).match(/^@[a-zA-Z0-9_.]+/);
          if (match) {
            pushToken(tokens, "keyword", match[0]);
            i += match[0].length;
            continue;
          }
        }
        if (/[a-zA-Z_]/.test(code[i])) {
          const match = code.slice(i).match(/^[a-zA-Z0-9_]+/);
          if (match) {
            const word = match[0];
            const nextIndex = i + word.length;
            let peek = nextIndex;
            while (peek < len && /[ \t]/.test(code[peek])) peek += 1;

            if (PY_KEYWORDS.has(word)) {
              pushToken(tokens, "keyword", word);
            } else if (PY_LITERALS.has(word)) {
              pushToken(tokens, "boolean", word);
            } else if (code[peek] === "(") {
              pushToken(tokens, "function", word);
            } else if (/^[A-Z]/.test(word)) {
              pushToken(tokens, "type", word);
            } else {
              pushToken(tokens, "plain", word);
            }
            i = nextIndex;
            continue;
          }
        }
        const opMatch = code.slice(i).match(/^(?:==|!=|<=|>=|\+=|-=|\*=|\/\/=|\/\/|\*\*|->|[\+\-\*\/%&|^~<>=!?:;,.\(\)\{\}\[\]])/);
        if (opMatch) {
          pushToken(tokens, "operator", opMatch[0]);
          i += opMatch[0].length;
          continue;
        }
        pushToken(tokens, "plain", code[i]);
        i += 1;
      }
    } else if (lang === "json") {
      while (i < len) {
        if (code[i] === '"') {
          let end = i + 1;
          while (end < len) {
            if (code[end] === "\\") end += 2;
            else if (code[end] === '"') { end += 1; break; }
            else end += 1;
          }
          const str = code.slice(i, end);
          let peek = end;
          while (peek < len && /[ \t\r\n]/.test(code[peek])) peek += 1;
          if (code[peek] === ":") {
            pushToken(tokens, "property", str);
          } else {
            pushToken(tokens, "string", str);
          }
          i = end;
          continue;
        }
        if (/\d/.test(code[i]) || code[i] === "-") {
          const match = code.slice(i).match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
          if (match) {
            pushToken(tokens, "number", match[0]);
            i += match[0].length;
            continue;
          }
        }
        if (code.startsWith("true", i) || code.startsWith("false", i) || code.startsWith("null", i)) {
          const match = code.slice(i).match(/^(?:true|false|null)/);
          pushToken(tokens, "boolean", match[0]);
          i += match[0].length;
          continue;
        }
        if (/[{}\[\],:]/.test(code[i])) {
          pushToken(tokens, "operator", code[i]);
          i += 1;
          continue;
        }
        pushToken(tokens, "plain", code[i]);
        i += 1;
      }
    } else if (lang === "html" || lang === "xml" || lang === "svg") {
      while (i < len) {
        if (code.startsWith("<!--", i)) {
          const end = code.indexOf("-->", i + 4);
          const comment = end === -1 ? code.slice(i) : code.slice(i, end + 3);
          pushToken(tokens, "comment", comment);
          i = end === -1 ? len : end + 3;
          continue;
        }
        if (code.startsWith("</", i) || code[i] === "<") {
          const match = code.slice(i).match(/^<\/?([a-zA-Z0-9:-]+)/);
          if (match) {
            pushToken(tokens, "operator", code.slice(i, i + (match[0].startsWith("</") ? 2 : 1)));
            pushToken(tokens, "tag", match[1]);
            i += match[0].length;
            continue;
          }
        }
        if (code[i] === '"' || code[i] === "'") {
          const quote = code[i];
          let end = i + 1;
          while (end < len && code[end] !== quote) {
            if (code[end] === "\\") end += 2;
            else end += 1;
          }
          if (end < len) end += 1;
          pushToken(tokens, "string", code.slice(i, end));
          i = end;
          continue;
        }
        if (/[a-zA-Z:-]/.test(code[i])) {
          const match = code.slice(i).match(/^[a-zA-Z0-9:-]+/);
          let peek = i + match[0].length;
          while (peek < len && /[ \t]/.test(code[peek])) peek += 1;
          if (code[peek] === "=") {
            pushToken(tokens, "property", match[0]);
          } else {
            pushToken(tokens, "plain", match[0]);
          }
          i += match[0].length;
          continue;
        }
        if (/[=>\/]/.test(code[i])) {
          pushToken(tokens, "operator", code[i]);
          i += 1;
          continue;
        }
        pushToken(tokens, "plain", code[i]);
        i += 1;
      }
    } else if (lang === "css" || lang === "scss") {
      while (i < len) {
        if (code[i] === "/" && code[i + 1] === "*") {
          const end = code.indexOf("*/", i + 2);
          const comment = end === -1 ? code.slice(i) : code.slice(i, end + 2);
          pushToken(tokens, "comment", comment);
          i = end === -1 ? len : end + 2;
          continue;
        }
        if (code[i] === '"' || code[i] === "'") {
          const quote = code[i];
          let end = i + 1;
          while (end < len && code[end] !== quote) {
            if (code[end] === "\\") end += 2;
            else end += 1;
          }
          if (end < len) end += 1;
          pushToken(tokens, "string", code.slice(i, end));
          i = end;
          continue;
        }
        if (code.startsWith("--", i)) {
          const match = code.slice(i).match(/^--[a-zA-Z0-9_-]+/);
          if (match) {
            pushToken(tokens, "property", match[0]);
            i += match[0].length;
            continue;
          }
        }
        if (code[i] === "#" && /[0-9a-fA-F]/.test(code[i + 1] || "")) {
          const match = code.slice(i).match(/^#[0-9a-fA-F]{3,8}/);
          if (match) {
            pushToken(tokens, "number", match[0]);
            i += match[0].length;
            continue;
          }
        }
        if (/\d/.test(code[i])) {
          const match = code.slice(i).match(/^\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms|deg|fr)?/);
          if (match) {
            pushToken(tokens, "number", match[0]);
            i += match[0].length;
            continue;
          }
        }
        if (/[a-zA-Z_-]/.test(code[i])) {
          const match = code.slice(i).match(/^[a-zA-Z0-9_-]+/);
          const word = match[0];
          let peek = i + word.length;
          while (peek < len && /[ \t]/.test(code[peek])) peek += 1;
          if (code[peek] === ":") {
            pushToken(tokens, "property", word);
          } else if (code[peek] === "(") {
            pushToken(tokens, "function", word);
          } else {
            pushToken(tokens, "keyword", word);
          }
          i += word.length;
          continue;
        }
        if (/[{}:;,().>+*~=]/.test(code[i])) {
          pushToken(tokens, "operator", code[i]);
          i += 1;
          continue;
        }
        pushToken(tokens, "plain", code[i]);
        i += 1;
      }
    } else if (lang === "sql") {
      while (i < len) {
        if (code.startsWith("--", i)) {
          const end = code.indexOf("\n", i + 2);
          const comment = end === -1 ? code.slice(i) : code.slice(i, end);
          pushToken(tokens, "comment", comment);
          i = end === -1 ? len : end;
          continue;
        }
        if (code.startsWith("/*", i)) {
          const end = code.indexOf("*/", i + 2);
          const comment = end === -1 ? code.slice(i) : code.slice(i, end + 2);
          pushToken(tokens, "comment", comment);
          i = end === -1 ? len : end + 2;
          continue;
        }
        if (code[i] === "'" || code[i] === '"') {
          const quote = code[i];
          let end = i + 1;
          while (end < len) {
            if (code[end] === "\\") {
              end += 2;
              continue;
            }
            if (code[end] === quote) {
              if (code[end + 1] === quote) {
                end += 2;
                continue;
              }
              break;
            }
            end += 1;
          }
          if (end < len) end += 1;
          pushToken(tokens, "string", code.slice(i, end));
          i = end;
          continue;
        }
        if (/\d/.test(code[i])) {
          const match = code.slice(i).match(/^\d+(?:\.\d+)?/);
          pushToken(tokens, "number", match[0]);
          i += match[0].length;
          continue;
        }
        if (/[a-zA-Z_]/.test(code[i])) {
          const match = code.slice(i).match(/^[a-zA-Z0-9_]+/);
          const word = match[0];
          if (SQL_KEYWORDS.has(word.toUpperCase())) {
            pushToken(tokens, "keyword", word);
          } else {
            pushToken(tokens, "plain", word);
          }
          i += word.length;
          continue;
        }
        if (/[,;()=<>+\-*\/.]/.test(code[i])) {
          pushToken(tokens, "operator", code[i]);
          i += 1;
          continue;
        }
        pushToken(tokens, "plain", code[i]);
        i += 1;
      }
    } else if (lang === "bash" || lang === "sh" || lang === "zsh" || lang === "shell") {
      while (i < len) {
        if (code[i] === "#") {
          const end = code.indexOf("\n", i + 1);
          const comment = end === -1 ? code.slice(i) : code.slice(i, end);
          pushToken(tokens, "comment", comment);
          i = end === -1 ? len : end;
          continue;
        }
        if (code[i] === '"' || code[i] === "'") {
          const quote = code[i];
          let end = i + 1;
          while (end < len && code[end] !== quote) {
            if (code[end] === "\\") end += 2;
            else end += 1;
          }
          if (end < len) end += 1;
          pushToken(tokens, "string", code.slice(i, end));
          i = end;
          continue;
        }
        if (code[i] === "$") {
          const match = code.slice(i).match(/^\$(?:\{[^}]+\}|[a-zA-Z0-9_?#]+)/);
          if (match) {
            pushToken(tokens, "property", match[0]);
            i += match[0].length;
            continue;
          }
        }
        if (code[i] === "-" && /[a-zA-Z-]/.test(code[i + 1] || "")) {
          const match = code.slice(i).match(/^--?[a-zA-Z0-9-]+/);
          if (match) {
            pushToken(tokens, "number", match[0]);
            i += match[0].length;
            continue;
          }
        }
        if (/[a-zA-Z_]/.test(code[i])) {
          const match = code.slice(i).match(/^[a-zA-Z0-9_.-]+/);
          const word = match[0];
          if (BASH_KEYWORDS.has(word)) {
            pushToken(tokens, "keyword", word);
          } else {
            pushToken(tokens, "plain", word);
          }
          i += word.length;
          continue;
        }
        if (/[|&;=()<>]/.test(code[i])) {
          pushToken(tokens, "operator", code[i]);
          i += 1;
          continue;
        }
        pushToken(tokens, "plain", code[i]);
        i += 1;
      }
    } else {
      pushToken(tokens, "plain", code);
    }

    return tokens;
  }

  function createCopyCodeIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("markdown-code-copy-icon", "copy-icon");

    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", "8.25");
    rect.setAttribute("y", "8.25");
    rect.setAttribute("width", "11.5");
    rect.setAttribute("height", "11.5");
    rect.setAttribute("rx", "2");
    svg.append(rect);

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M15.75 8.25V6.5a2.25 2.25 0 0 0-2.25-2.25H6.5A2.25 2.25 0 0 0 4.25 6.5v7A2.25 2.25 0 0 0 6.5 15.75h1.75");
    svg.append(path);

    return svg;
  }

  function createCheckCodeIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("markdown-code-check-icon", "check-icon");

    const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    polyline.setAttribute("points", "20 6 9 17 4 12");
    svg.append(polyline);

    return svg;
  }

  function createWrapCodeIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("markdown-code-wrap-icon");

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M4 6h16M4 12h12.5a3 3 0 0 1 0 6H12m2.5-2.5L12 18l2.5 2.5M4 18h4");
    svg.append(path);

    return svg;
  }

  // The application owns the preference; the page attribute carries its state.
  function syncCodeWrapButton(button) {
    const isWrapped = document.documentElement?.dataset.codeWrap === "true";
    button.setAttribute("aria-pressed", String(isWrapped));
    button.setAttribute("title", isWrapped ? "Turn off word wrap" : "Turn on word wrap");
  }

  function syncCodeWrapButtons(root) {
    root.querySelectorAll(".markdown-code-wrap-btn").forEach(syncCodeWrapButton);
  }

  function appendCodeBlock(parent, codeLines, language = "") {
    const pre = createElement("pre", "markdown-code-block");
    const code = createElement("code");
    const rawCode = codeLines.join("\n");
    const normalizedLanguage = language.trim().split(/[\s,]+/)[0].replace(/[^a-z\d_-]/gi, "");

    const header = createElement("div", "markdown-code-header");
    const langLabel = createElement("span", "markdown-code-lang");
    langLabel.textContent = (normalizedLanguage || "code").toUpperCase();
    header.append(langLabel);

    const wrapBtn = createElement("button", "markdown-code-copy-btn markdown-code-wrap-btn");
    wrapBtn.type = "button";
    wrapBtn.setAttribute("aria-label", "Word wrap");
    wrapBtn.append(createWrapCodeIcon());
    syncCodeWrapButton(wrapBtn);
    wrapBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      window.dispatchEvent(new CustomEvent("nook:toggle-code-wrap"));
    });
    header.append(wrapBtn);

    const copyBtn = createElement("button", "markdown-code-copy-btn");
    copyBtn.type = "button";
    copyBtn.setAttribute("aria-label", "Copy code");
    copyBtn.setAttribute("title", "Copy code");

    const copyText = createElement("span", "markdown-code-copy-text");
    copyText.textContent = "Copy";

    copyBtn.append(createCopyCodeIcon(), createCheckCodeIcon(), copyText);

    copyBtn.addEventListener("click", async (event) => {
      event.stopPropagation();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(rawCode);
        } else {
          const textarea = document.createElement("textarea");
          textarea.value = rawCode;
          textarea.style.position = "fixed";
          textarea.style.opacity = "0";
          document.body.append(textarea);
          textarea.select();
          document.execCommand("copy");
          textarea.remove();
        }
        copyBtn.classList.add("is-copied");
        copyText.textContent = "Copied!";
        copyBtn.setAttribute("title", "Copied to clipboard!");

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("nook:toast", {
            detail: { message: "Code copied to clipboard.", tone: "success" }
          }));
        }

        if (copyBtn._copyTimeout) {
          clearTimeout(copyBtn._copyTimeout);
        }
        copyBtn._copyTimeout = setTimeout(() => {
          copyBtn.classList.remove("is-copied");
          copyText.textContent = "Copy";
          copyBtn.setAttribute("title", "Copy code");
          copyBtn._copyTimeout = null;
        }, 2000);
      } catch (err) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("nook:toast", {
            detail: { message: "Could not copy code to clipboard.", tone: "error" }
          }));
        }
      }
    });

    header.append(copyBtn);
    pre.append(header);

    if (normalizedLanguage) {
      code.dataset.language = normalizedLanguage;
      code.classList.add(`language-${normalizedLanguage.toLowerCase()}`);
      const tokens = tokenizeCode(rawCode, normalizedLanguage);
      const fragment = document.createDocumentFragment();
      for (let idx = 0; idx < tokens.length; idx++) {
        const token = tokens[idx];
        if (token.type === "plain") {
          appendText(fragment, token.text);
        } else {
          const span = createElement("span", `token token-${token.type}`);
          appendText(span, token.text);
          fragment.append(span);
        }
      }
      code.append(fragment);
    } else {
      appendText(code, rawCode);
    }

    pre.append(code);
    parent.append(pre);
  }

  function getListMarker(line) {
    const match = line.match(/^(\s{0,3})([-+*]|\d+[.)])[ \t]+(.*)$/);
    if (!match) return null;
    return {
      content: match[3],
      contentIndent: match[0].length - match[3].length,
      indent: match[1].replace(/\t/g, "    ").length,
      marker: match[2],
      ordered: /^\d/.test(match[2]),
      start: /^\d/.test(match[2]) ? Number.parseInt(match[2], 10) : 1,
    };
  }

  function parseList(lines, startIndex, context, depth) {
    const first = getListMarker(lines[startIndex]);
    const items = [];
    let index = startIndex;
    let itemHasBlankBefore = false;
    while (index < lines.length) {
      const marker = getListMarker(lines[index]);
      if (!marker || marker.indent !== first.indent || marker.ordered !== first.ordered) break;
      // "* * *" or "- - -" is a thematic break, which takes precedence.
      if (index !== startIndex && isThematicBreak(lines[index])) break;
      const itemStartIndex = index;
      const itemLines = [marker.content];
      const itemSourceLineNumbers = [sourceLineAt(lines, index, context)];
      const task = marker.content.match(/^\[([ xX])\][ \t]+(.*)$/);
      if (task) itemLines[0] = task[2];
      index += 1;
      let sawBlank = false;
      // Tracks whether the item's last line can take a lazy continuation:
      // only an open paragraph can, never a fence, heading, or rule.
      let openFence = null;
      let paragraphOpen = false;
      const trackItemLine = (value) => {
        if (openFence) {
          if (isFenceClose(value, openFence)) openFence = null;
          paragraphOpen = false;
          return;
        }
        openFence = parseFenceOpener(value);
        paragraphOpen = Boolean(value.trim()) && !openFence && !isAtxHeading(value) && !isThematicBreak(value) && !/^\s*\$\$\s*$/.test(value);
      };
      trackItemLine(itemLines[0]);

      while (index < lines.length) {
        const line = lines[index];
        const nextMarker = getListMarker(line);
        // A marker at the list's own indent (or shallower) always ends the
        // item. A different list type at the same indent starts a new list.
        if (nextMarker && nextMarker.indent <= first.indent) break;
        if (!line.trim()) {
          itemLines.push("");
          itemSourceLineNumbers.push(sourceLineAt(lines, index, context));
          sawBlank = true;
          paragraphOpen = false;
          index += 1;
          continue;
        }
        const indent = countIndent(line);
        // Continuation blocks belong to the item's content column, including
        // deeper-indented code. Marker widths differ for bullets and 10., etc.
        if (sawBlank && indent < marker.contentIndent) break;
        // Below the content column a line may only continue an open paragraph
        // lazily (or nest a deeper marker); block starts end the list.
        if (
          indent < marker.contentIndent &&
          !(nextMarker && nextMarker.indent > first.indent) &&
          (openFence ||
            !paragraphOpen ||
            isThematicBreak(line) ||
            isAtxHeading(line) ||
            parseFenceOpener(line) ||
            isDetailsStart(line) ||
            /^\s{0,3}>/.test(line))
        ) {
          break;
        }
        if (indent > first.indent) {
          const strip = Math.min(indent, marker.contentIndent);
          itemLines.push(lines[index].slice(strip));
        } else {
          itemLines.push(lines[index].trim());
        }
        trackItemLine(itemLines.at(-1));
        itemSourceLineNumbers.push(sourceLineAt(lines, index, context));
        index += 1;
      }
      items.push({
        checked: task ? task[1].toLocaleLowerCase() === "x" : null,
        spacedBefore: itemHasBlankBefore,
        ...sourceLineRange(lines, itemStartIndex, index, context),
        children: parseBlocks(withSourceLineNumbers(itemLines, itemSourceLineNumbers), context, depth + 1),
      });
      itemHasBlankBefore = sawBlank;
    }
    return {
      block: { type: "list", items, ordered: first.ordered, start: first.start },
      nextIndex: index,
    };
  }

  function hasUnescapedPipe(line) {
    let inCode = 0;
    for (let index = 0; index < line.length; index += 1) {
      if (line[index] === "\\") {
        index += 1;
        continue;
      }
      if (line[index] === "`") {
        let run = 1;
        while (line[index + run] === "`") run += 1;
        inCode = inCode === run ? 0 : inCode || run;
        index += run - 1;
        continue;
      }
      if (line[index] === "|" && !inCode) return true;
    }
    return false;
  }

  function splitTableRow(line) {
    let value = line.trim();
    if (value.startsWith("|")) value = value.slice(1);
    if (value.endsWith("|") && !value.endsWith("\\|")) value = value.slice(0, -1);
    const cells = [];
    let start = 0;
    let inCode = 0;
    for (let index = 0; index < value.length; index += 1) {
      if (value[index] === "\\") {
        index += 1;
        continue;
      }
      if (value[index] === "`") {
        let run = 1;
        while (value[index + run] === "`") run += 1;
        inCode = inCode === run ? 0 : inCode || run;
        index += run - 1;
        continue;
      }
      if (value[index] === "|" && !inCode) {
        cells.push(value.slice(start, index).trim());
        start = index + 1;
      }
    }
    cells.push(value.slice(start).trim());
    return cells;
  }

  function parseTableDelimiter(line) {
    if (!hasUnescapedPipe(line)) return null;
    const cells = splitTableRow(line);
    if (!cells.length || cells.some((cell) => !/^:?-+:?$/.test(cell))) return null;
    return cells.map((cell) => {
      const left = cell.startsWith(":");
      const right = cell.endsWith(":");
      return left && right ? "center" : right ? "right" : "left";
    });
  }

  function parseTableAt(lines, index) {
    if (!hasUnescapedPipe(lines[index]) || index + 1 >= lines.length) return null;
    const alignments = parseTableDelimiter(lines[index + 1]);
    if (!alignments) return null;
    const header = splitTableRow(lines[index]);
    if (header.length < 2 || alignments.length < 2) return null;
    const rows = [];
    const rowSourceLines = [sourceLineAt(lines, index)];
    let nextIndex = index + 2;
    while (nextIndex < lines.length && lines[nextIndex].trim() && hasUnescapedPipe(lines[nextIndex])) {
      rows.push(splitTableRow(lines[nextIndex]));
      rowSourceLines.push(sourceLineAt(lines, nextIndex));
      nextIndex += 1;
    }
    const normalizeRow = (row) => row.slice(0, header.length).concat(Array(Math.max(0, header.length - row.length)).fill(""));
    return {
      block: {
        type: "table",
        alignments: alignments.slice(0, header.length),
        header: normalizeRow(header),
        rows: rows.map(normalizeRow),
        rowSourceLines,
      },
      nextIndex,
    };
  }

  function parseReferenceDefinition(line) {
    const match = line.match(/^\s{0,3}\[([^\]^]+)\]:[ \t]*(?:<([^>]+)>|(\S+))(?:[ \t]+(?:"([^"]*)"|'([^']*)'|\(([^)]*)\)))?[ \t]*$/);
    if (!match) return null;
    return {
      label: normalizeReferenceLabel(match[1]),
      url: unescapeMarkdown(match[2] || match[3] || ""),
      title: match[4] ?? match[5] ?? match[6] ?? "",
    };
  }

  function extractDefinitions(lines, context) {
    const result = [];
    const sourceLineNumbers = [];
    const keepLine = (line, sourceLine) => {
      result.push(line);
      sourceLineNumbers.push(sourceLine);
    };
    let openFence = null;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (openFence) {
        if (isFenceClose(line, openFence)) openFence = null;
        keepLine(line, index);
        continue;
      }
      const fence = parseFenceOpener(line);
      if (fence) {
        openFence = fence;
        keepLine(line, index);
        continue;
      }
      const footnote = line.match(/^\s{0,3}\[\^([^\]]+)\]:[ \t]*(.*)$/);
      if (footnote) {
        const sourceStart = index;
        const body = [footnote[2]];
        const bodySourceLineNumbers = [index];
        index += 1;
        while (index < lines.length) {
          if (/^ {4}/.test(lines[index])) {
            body.push(lines[index].slice(4));
            bodySourceLineNumbers.push(index);
            index += 1;
          } else if (!lines[index].trim() && /^ {4}/.test(lines[index + 1] || "")) {
            body.push("");
            bodySourceLineNumbers.push(index);
            index += 1;
          } else {
            break;
          }
        }
        context.footnotes.set(normalizeReferenceLabel(footnote[1]), {
          lines: withSourceLineNumbers(body, bodySourceLineNumbers),
          sourceStart,
          sourceEnd: Math.max(sourceStart + 1, index),
        });
        index -= 1;
        continue;
      }
      const reference = parseReferenceDefinition(line);
      if (reference) {
        context.references.set(reference.label, { url: reference.url, title: reference.title });
        continue;
      }
      keepLine(line, index);
    }
    return withSourceLineNumbers(result, sourceLineNumbers);
  }

  // CommonMark fences: a backtick info string may not contain backticks (so
  // "```js```" stays an inline code span); a tilde info string may contain
  // anything. The language is the first word of the info string.
  function parseFenceOpener(line) {
    const match = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!match) return null;
    const info = match[2].trim();
    if (match[1][0] === "`" && info.includes("`")) return null;
    return { marker: match[1][0], length: match[1].length, info, language: info.split(/\s+/)[0] };
  }

  function isFenceClose(line, fence) {
    const match = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
    return Boolean(match && match[1][0] === fence.marker && match[1].length >= fence.length);
  }

  function isThematicBreak(line) {
    return /^\s{0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(line);
  }

  function isAtxHeading(line) {
    return /^\s{0,3}#{1,6}(?:[ \t]+|$)/.test(line);
  }

  function isBoldLine(line) {
    return /^\s{0,3}(\*{2,3}|_{2,3})(?:(?!\1).)+\1\s*$/.test(line);
  }

  function isSetextHeading(lines, index, continuesParagraph = false) {
    const line = lines[index];
    if (!line?.trim() || !lines[index + 1] || !/^\s{0,3}(?:=+|-+)\s*$/.test(lines[index + 1])) return false;
    // Only a paragraph line can be underlined; list items, quotes and rules
    // keep their own block and the underline becomes a separate block.
    // "---" is also a divider: below a longer paragraph or a bold line it stays
    // one, so bold text is not restyled as a heading.
    if (isThematicBreak(lines[index + 1]) && (continuesParagraph || isBoldLine(line))) return false;
    return !getListMarker(line) && !/^\s{0,3}>/.test(line) && !isThematicBreak(line);
  }

  function isDetailsStart(line) {
    return /^\s{0,3}<details(?:\s[^>]*)?>\s*$/i.test(line);
  }

  // Whether a line inside an open paragraph ends it by starting another block.
  function isBlockStart(lines, index) {
    const line = lines[index] || "";
    return Boolean(
      parseFenceOpener(line) ||
        isDetailsStart(line) ||
        isAtxHeading(line) ||
        isThematicBreak(line) ||
        /^\s{0,3}>/.test(line) ||
        getListMarker(line) ||
        /^ {4}/.test(line) ||
        isSetextHeading(lines, index, true) ||
        parseTableAt(lines, index),
    );
  }

  function parseBlocks(lines, context, depth = 0) {
    assertBlockDepth(depth);
    const blocks = [];
    const pushBlock = (block, startIndex, endIndex) => {
      blocks.push(addSourceLineRange(block, lines, startIndex, endIndex, context));
    };
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) {
        index += 1;
        continue;
      }
      const blockStart = index;

      const fence = parseFenceOpener(line);
      if (fence) {
        const codeLines = [];
        index += 1;
        while (index < lines.length && !isFenceClose(lines[index], fence)) {
          codeLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        pushBlock({ type: "code", language: fence.language, lines: codeLines }, blockStart, index);
        continue;
      }

      if (/^\s*\$\$\s*$/.test(line)) {
        const mathLines = [];
        index += 1;
        while (index < lines.length && !/^\s*\$\$\s*$/.test(lines[index])) {
          mathLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        pushBlock({ type: "math", lines: mathLines }, blockStart, index);
        continue;
      }

      if (isDetailsStart(line)) {
        const body = [];
        const bodySourceLineNumbers = [];
        let end = index + 1;
        let detailsDepth = 1;
        while (end < lines.length && detailsDepth > 0) {
          if (isDetailsStart(lines[end])) {
            detailsDepth += 1;
          } else if (/^\s{0,3}<\/details>\s*$/i.test(lines[end])) {
            detailsDepth -= 1;
            if (detailsDepth === 0) break;
          }
          body.push(lines[end]);
          bodySourceLineNumbers.push(sourceLineAt(lines, end, context));
          end += 1;
        }
        if (detailsDepth === 0) {
          let summary = "Details";
          if (/^\s*<summary>[\s\S]*<\/summary>\s*$/i.test(body[0] || "")) {
            summary = body.shift().replace(/^\s*<summary>/i, "").replace(/<\/summary>\s*$/i, "");
            bodySourceLineNumbers.shift();
          }
          pushBlock({
            type: "details",
            open: /\sopen(?:\s|>)/i.test(line),
            summary,
            children: parseBlocks(withSourceLineNumbers(body, bodySourceLineNumbers), context, depth + 1),
          }, blockStart, end + 1);
          index = end + 1;
          continue;
        }
      }

      if (/^\s{0,3}#{1,6}(?:[ \t]+|$)/.test(line)) {
        const heading = line.match(/^\s{0,3}(#{1,6})(?:[ \t]+(.*)|$)/);
        const text = (heading[2] || "").replace(/[ \t]+#+[ \t]*$/, "").trim();
        index += 1;
        pushBlock({ type: "heading", level: heading[1].length, lines: [text] }, blockStart, index);
        continue;
      }

      if (isSetextHeading(lines, index)) {
        index += 2;
        pushBlock({ type: "heading", level: lines[blockStart + 1].trim().startsWith("=") ? 1 : 2, lines: [line.trim()] }, blockStart, index);
        continue;
      }

      const table = parseTableAt(lines, index);
      if (table) {
        index = table.nextIndex;
        pushBlock(table.block, blockStart, index);
        continue;
      }

      if (isThematicBreak(line)) {
        index += 1;
        pushBlock({ type: "hr" }, blockStart, index);
        continue;
      }

      if (/^\s{0,3}>/.test(line)) {
        const quoteLines = [];
        const quoteSourceLineNumbers = [];
        while (index < lines.length) {
          const currentLine = lines[index];
          if (/^\s{0,3}>/.test(currentLine)) {
            quoteLines.push(currentLine.replace(/^\s{0,3}>[ \t]?/, ""));
            quoteSourceLineNumbers.push(sourceLineAt(lines, index, context));
            index += 1;
          } else if (
            currentLine.trim() &&
            quoteLines.length > 0 &&
            quoteLines[quoteLines.length - 1].trim() &&
            !/^\s{0,3}#{1,6}\s/.test(currentLine) &&
            !parseFenceOpener(currentLine) &&
            !isThematicBreak(currentLine) &&
            !getListMarker(currentLine)
          ) {
            quoteLines.push(currentLine.trim());
            quoteSourceLineNumbers.push(sourceLineAt(lines, index, context));
            index += 1;
          } else {
            break;
          }
        }
        const alert = quoteLines[0]?.match(/^\[!([A-Z]+)\]\s*$/i);
        if (alert && ALERT_TYPES.has(alert[1].toUpperCase())) {
          pushBlock({
            type: "alert",
            kind: alert[1].toLowerCase(),
            children: parseBlocks(withSourceLineNumbers(quoteLines.slice(1), quoteSourceLineNumbers.slice(1)), context, depth + 1),
          }, blockStart, index);
        } else {
          pushBlock({
            type: "blockquote",
            children: parseBlocks(withSourceLineNumbers(quoteLines, quoteSourceLineNumbers), context, depth + 1),
          }, blockStart, index);
        }
        continue;
      }

      if (getListMarker(line)) {
        const list = parseList(lines, index, context, depth);
        index = list.nextIndex;
        pushBlock(list.block, blockStart, index);
        continue;
      }

      if (/^ {4}/.test(line)) {
        const codeLines = [];
        while (index < lines.length && (/^ {4}/.test(lines[index]) || !lines[index].trim())) {
          codeLines.push(lines[index].startsWith("    ") ? lines[index].slice(4) : "");
          index += 1;
        }
        while (codeLines.at(-1) === "") codeLines.pop();
        pushBlock({ type: "code", language: "", lines: codeLines }, blockStart, index);
        continue;
      }

      const paragraphLines = [line];
      const paragraphSourceLineNumbers = [sourceLineAt(lines, index, context)];
      index += 1;
      while (index < lines.length && lines[index].trim() && !isBlockStart(lines, index)) {
        paragraphLines.push(lines[index]);
        paragraphSourceLineNumbers.push(sourceLineAt(lines, index, context));
        index += 1;
      }
      pushBlock({
        type: "paragraph",
        lines: withSourceLineNumbers(paragraphLines, paragraphSourceLineNumbers),
      }, blockStart, index);
    }
    return blocks;
  }

  function getFootnoteId(context, number) {
    return `fn-${context.scope}-${number}`;
  }

  function getFootnoteReferenceId(context, number, referenceNumber) {
    return `fnref-${context.scope}-${number}-${referenceNumber}`;
  }

  function registerFootnote(context, label) {
    const existingNumber = context.footnoteNumbers.get(label);
    if (existingNumber) return existingNumber;
    const number = context.footnoteOrder.length + 1;
    context.footnoteOrder.push(label);
    context.footnoteNumbers.set(label, number);
    return number;
  }

  function applySourceMapAttributes(element, sourceStart, sourceEnd, options) {
    if (!options?.sourceMap || !element || !Number.isInteger(sourceStart)) return;
    element.dataset.markdownSourceStart = String(sourceStart);
    if (Number.isInteger(sourceEnd)) element.dataset.markdownSourceEnd = String(sourceEnd);
  }

  function renderTable(parent, block, context, options) {
    const wrapper = createElement("div", "markdown-table-wrapper");
    const table = createElement("table", "markdown-table");
    const thead = createElement("thead");
    const headerRow = createElement("tr");
    block.header.forEach((cell, index) => {
      const header = createElement("th");
      header.scope = "col";
      header.dataset.align = block.alignments[index] || "left";
      appendInline(header, cell, context);
      headerRow.append(header);
    });
    applySourceMapAttributes(headerRow, block.rowSourceLines?.[0], block.rowSourceLines?.[1] ?? block.sourceEnd, options);
    thead.append(headerRow);
    table.append(thead);
    if (block.rows.length) {
      const tbody = createElement("tbody");
      block.rows.forEach((row, rowIndex) => {
        const tableRow = createElement("tr");
        row.forEach((cell, index) => {
          const dataCell = createElement("td");
          dataCell.dataset.align = block.alignments[index] || "left";
          appendInline(dataCell, cell, context);
          tableRow.append(dataCell);
        });
        applySourceMapAttributes(
          tableRow,
          block.rowSourceLines?.[rowIndex + 1],
          block.rowSourceLines?.[rowIndex + 2] ?? block.sourceEnd,
          options,
        );
        tbody.append(tableRow);
      });
      table.append(tbody);
    }
    wrapper.append(table);
    parent.append(wrapper);
  }

  function renderList(parent, block, context, options) {
    const list = createElement(block.ordered ? "ol" : "ul");
    if (block.ordered && block.start !== 1) list.start = block.start;
    block.items.forEach((item) => {
      const listItem = createElement("li");
      if (item.spacedBefore) listItem.classList.add("markdown-list-item--spaced");
      const children = item.children;
      if (item.checked !== null) {
        listItem.classList.add("markdown-task-item");
        const checkbox = createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = item.checked;
        // Interactive previews map each box to its source line so the app can
        // toggle the Markdown marker; every other render scope stays read-only.
        const interactive = Boolean(options?.interactiveTasks) && Number.isInteger(item.sourceStart);
        checkbox.disabled = !interactive;
        if (interactive) checkbox.dataset.markdownTaskLine = String(item.sourceStart);
        const baseTaskLabel = item.checked ? "Completed task" : "Incomplete task";
        checkbox.setAttribute("aria-label", baseTaskLabel);
        listItem.append(checkbox);
        const first = children.shift();
        if (first?.type === "paragraph") {
          const taskContent = createElement("span", "markdown-task-content");
          appendInlineLines(taskContent, first.lines, context);
          const taskText = taskContent.textContent.trim();
          if (taskText) {
            checkbox.setAttribute("aria-label", `${baseTaskLabel}: ${taskText}`);
          }
          listItem.append(taskContent);
        } else if (first) {
          renderBlock(listItem, first, context, options);
        }
      }
      renderBlocks(listItem, children, context, options);
      applySourceMapAttributes(listItem, item.sourceStart, item.sourceEnd, options);
      list.append(listItem);
    });
    parent.append(list);
  }

  function renderFootnotes(parent, context, options) {
    if (!context.footnoteOrder.length) return;
    const section = createElement("section", "markdown-footnotes");
    section.setAttribute("aria-label", "Footnotes");
    const heading = createElement("h4");
    heading.textContent = "Footnotes";
    section.append(heading);
    const list = createElement("ol");
    let sourceStart = Number.POSITIVE_INFINITY;
    let sourceEnd = 0;
    const renderedItems = [];
    for (let footnoteIndex = 0; footnoteIndex < context.footnoteOrder.length; footnoteIndex += 1) {
      const label = context.footnoteOrder[footnoteIndex];
      const number = footnoteIndex + 1;
      const item = createElement("li");
      item.id = getFootnoteId(context, number);
      const footnote = context.footnotes.get(label);
      renderBlocks(item, parseBlocks(footnote?.lines || [], context), context, options);
      applySourceMapAttributes(item, footnote?.sourceStart, footnote?.sourceEnd, options);
      if (Number.isInteger(footnote?.sourceStart)) sourceStart = Math.min(sourceStart, footnote.sourceStart);
      if (Number.isInteger(footnote?.sourceEnd)) sourceEnd = Math.max(sourceEnd, footnote.sourceEnd);
      list.append(item);
      renderedItems.push({ item, label });
    }
    renderedItems.forEach(({ item, label }) => {
      const references = context.footnoteReferences.get(label) || [];
      // Keep the back link on the footnote's last line, as GitHub does,
      // instead of letting it drop below the paragraph block.
      const lastBlock = item.lastElementChild;
      const backrefParent = lastBlock?.tagName === "P" ? lastBlock : item;
      references.forEach((referenceId, referenceIndex) => {
        const back = createElement("a", "markdown-footnote-backref");
        back.href = `#${referenceId}`;
        back.textContent = references.length > 1 ? ` ↩ ${referenceIndex + 1}` : " ↩";
        back.setAttribute(
          "aria-label",
          references.length > 1 ? `Back to footnote reference ${referenceIndex + 1}` : "Back to footnote reference",
        );
        backrefParent.append(back);
      });
    });
    section.append(list);
    applySourceMapAttributes(section, Number.isFinite(sourceStart) ? sourceStart : undefined, sourceEnd, options);
    parent.append(section);
  }

  function renderBlock(parent, block, context, options = {}) {
    const previousElement = parent.lastElementChild;
    if (block.type === "paragraph") {
      appendParagraph(parent, block.lines, context);
    } else if (block.type === "heading") {
      const heading = createElement(`h${block.level}`);
      appendInlineLines(heading, block.lines, context);
      parent.append(heading);
    } else if (block.type === "code") {
      appendCodeBlock(parent, block.lines, block.language);
    } else if (block.type === "math") {
      const math = createElement("div", "markdown-math markdown-math--block");
      math.setAttribute("aria-label", "Mathematical expression");
      appendText(math, block.lines.join("\n"));
      parent.append(math);
    } else if (block.type === "hr") {
      parent.append(createElement("hr"));
    } else if (block.type === "table") {
      renderTable(parent, block, context, options);
    } else if (block.type === "list") {
      renderList(parent, block, context, options);
    } else if (block.type === "blockquote") {
      const quote = createElement("blockquote");
      renderBlocks(quote, block.children, context, options);
      parent.append(quote);
    } else if (block.type === "alert") {
      const alert = createElement("aside", `markdown-alert markdown-alert--${block.kind}`);
      alert.setAttribute("role", block.kind === "warning" || block.kind === "caution" ? "alert" : "note");
      const title = createElement("p", "markdown-alert__title");
      title.append(createAlertIcon(block.kind));
      const label = createElement("span", "markdown-alert__title-text");
      label.textContent = block.kind[0].toLocaleUpperCase() + block.kind.slice(1);
      title.append(label);
      alert.append(title);
      renderBlocks(alert, block.children, context, options);
      parent.append(alert);
    } else if (block.type === "details") {
      const details = createElement("details", "markdown-details");
      if (block.open) details.open = true;
      const summary = createElement("summary");
      appendInline(summary, block.summary, context);
      details.append(summary);
      renderBlocks(details, block.children, context, options);
      parent.append(details);
    }
    const renderedElement = parent.lastElementChild;
    if (renderedElement !== previousElement) {
      applySourceMapAttributes(renderedElement, block.sourceStart, block.sourceEnd, options);
    }
  }

  function renderBlocks(parent, blocks, context, options = {}) {
    blocks.forEach((block) => renderBlock(parent, block, context, options));
  }

  function renderFallback(container, text, sourceLineCount, options) {
    container.replaceChildren();
    const fallback = createElement("pre", "markdown-fallback");
    appendText(fallback, text);
    applySourceMapAttributes(fallback, 0, sourceLineCount, options);
    container.append(fallback);
  }

  function renderInto(container, source, emptyText = "No content yet.", options = {}) {
    container.replaceChildren();
    const text = String(source ?? "");
    if (!text.trim()) {
      const empty = createElement("p", "markdown-empty");
      appendText(empty, emptyText);
      container.append(empty);
      return;
    }
    const sourceLines = normalizeLines(text);
    if (sourceLines.length > MAX_SOURCE_LINES) {
      renderFallback(container, text, sourceLines.length, options);
      return;
    }
    const context = {
      footnoteOrder: [],
      footnoteReferenceCounts: new Map(),
      footnoteNumbers: new Map(),
      footnoteReferences: new Map(),
      footnotes: new Map(),
      references: new Map(),
      scope: createRenderScope(options),
    };
    context.sourceLineCount = sourceLines.length;
    try {
      const lines = extractDefinitions(sourceLines, context);
      renderBlocks(container, parseBlocks(lines, context), context, options);
      renderFootnotes(container, context, options);
    } catch (error) {
      if (error instanceof MarkdownSafetyError || error instanceof RangeError) {
        renderFallback(container, text, sourceLines.length, options);
        return;
      }
      throw error;
    }
  }

  const PLAIN_TEXT_BLOCK_START = /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~|[=-]{2,}\s*$|(?:[-*_]\s*){3,}$)/;

  // Joins soft-wrapped paragraph lines so each remaining line is one block.
  // Fenced code keeps its own lines; every other block start begins a line.
  function joinSoftWrappedLines(source) {
    const lines = source.replace(/\r\n?/g, "\n").split("\n");
    const output = [];
    let openFence = null;
    let joinable = false;
    lines.forEach((line) => {
      if (openFence) {
        output.push(line);
        if (isFenceClose(line, openFence)) openFence = null;
        joinable = false;
        return;
      }
      openFence = parseFenceOpener(line);
      if (openFence) {
        output.push(line);
        joinable = false;
        return;
      }
      if (!line.trim()) {
        output.push("");
        joinable = false;
        return;
      }
      const isBlockStart = PLAIN_TEXT_BLOCK_START.test(line);
      if (joinable && !isBlockStart) {
        output[output.length - 1] += ` ${line.trim()}`;
      } else {
        output.push(line);
      }
      joinable = !isBlockStart || /^\s*(?:[-*+]\s|\d+[.)]\s|>)/.test(line);
    });
    return output.join("\n");
  }

  function toPlainText(source, { preserveBlocks = false } = {}) {
    if (!source) return "";
    let text = preserveBlocks ? joinSoftWrappedLines(String(source)) : String(source);

    // HTML comments
    text = text.replace(/<!--[\s\S]*?-->/g, "");

    // Fenced code blocks ```...``` and ~~~...~~~
    text = text.replace(/```[\s\S]*?```/g, (match) => {
      return match.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
    });
    text = text.replace(/~~~[\s\S]*?~~~/g, (match) => {
      return match.replace(/^~~~[^\n]*\n?/, "").replace(/\n?~~~$/, "");
    });

    // GitHub-style alert headers
    text = text.replace(/^>\s*\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][^\n]*/gim, "");

    // Blockquotes prefix
    text = text.replace(/^>+\s?/gm, "");

    // ATX headings (# ... ######)
    text = text.replace(/^#{1,6}\s+(.+)$/gm, "$1");

    // Setext headings
    text = text.replace(/^([^\n]+)\n[=-]{2,}\s*$/gm, "$1");

    // Horizontal rules
    text = text.replace(/^(?:[-*_]\s*){3,}$/gm, "");

    // Table delimiter rows and pipe separators
    text = text.replace(/^[ \t]*(?=[^\n]*\|)\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/gm, "");
    text = text.replace(/^\||\|$/gm, "").replace(/\|/g, " ");

    // Task list checkboxes
    text = text.replace(/^(\s*[-*+]\s+)\[[ xX]\]\s+/gm, "$1");

    // List item markers
    text = text.replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "");

    // Images and links retain their visible label without repeated rescans of
    // malformed, unmatched delimiters.
    text = stripMarkdownLinks(text);

    // Footnotes
    text = text.replace(/^\[\^[^\]]+\]:\s*/gm, "");
    text = text.replace(/\[\^[^\]]+\]/g, "");

    // Bold & italic with asterisks
    text = text.replace(/\*\*\*(.*?)\*\*\*/g, "$1");
    text = text.replace(/\*\*(.*?)\*\*/g, "$1");
    text = text.replace(/\*(.*?)\*/g, "$1");

    // Strikethrough
    text = text.replace(/~~(.*?)~~/g, "$1");

    // Bold & italic with underscores at word boundaries
    text = text.replace(/(?<=^|[\s\p{P}])___(.*?)___(?=[\s\p{P}]|$)/gu, "$1");
    text = text.replace(/(?<=^|[\s\p{P}])__(.*?)__(?=[\s\p{P}]|$)/gu, "$1");
    text = text.replace(/(?<=^|[\s\p{P}])_(.*?)_(?=[\s\p{P}]|$)/gu, "$1");

    // Inline code
    text = text.replace(/`+([^`]+)`+/g, "$1");

    // Math
    text = text.replace(/\$\$([\s\S]*?)\$\$/g, "$1");
    text = text.replace(/\$([^$\n]+)\$/g, "$1");

    // Autolinks retain their destination; HTML tags are omitted from previews.
    text = stripAngleSyntax(text);

    // HTML entities
    text = text
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&nbsp;/gi, " ");

    if (preserveBlocks) {
      return text
        .split("\n")
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("\n");
    }
    return text.replace(/\s+/g, " ").trim();
  }

  const TASK_LIST_MARKER = /(?:[-+*]|\d{1,9}[.)])[ \t]/y;
  const TASK_STATE_MARKER = /\[([ xX])\][ \t]/y;

  // Finds the task state character on a rendered task item's source line.
  // Blockquote and list prefixes may precede it; the line must still end its
  // prefix with a list marker, matching how renderList() recognizes tasks.
  function locateTaskMarker(source, line) {
    const text = String(source ?? "");
    if (!Number.isInteger(line) || line < 0) return null;
    const breaks = /\r\n?|\n/g;
    let lineStart = 0;
    for (let index = 0; index < line; index += 1) {
      if (!breaks.exec(text)) return null;
      lineStart = breaks.lastIndex;
    }
    breaks.lastIndex = lineStart;
    const lineEnd = breaks.exec(text)?.index ?? text.length;
    const lineText = text.slice(lineStart, lineEnd);
    let position = 0;
    let afterListMarker = false;
    while (position < lineText.length) {
      while (lineText[position] === " " || lineText[position] === "\t") position += 1;
      if (lineText[position] === ">") {
        position += 1;
        afterListMarker = false;
        continue;
      }
      TASK_LIST_MARKER.lastIndex = position;
      if (!TASK_LIST_MARKER.test(lineText)) break;
      position = TASK_LIST_MARKER.lastIndex;
      afterListMarker = true;
    }
    if (!afterListMarker) return null;
    TASK_STATE_MARKER.lastIndex = position;
    const state = TASK_STATE_MARKER.exec(lineText);
    if (!state) return null;
    return { offset: lineStart + position + 1, checked: state[1] !== " " };
  }

  globalThis.NookMarkdown = Object.freeze({ renderInto, toPlainText, locateTaskMarker, syncCodeWrapButtons });
})();
