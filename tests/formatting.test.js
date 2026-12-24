"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "..", "js", "app", "formatting.js");

function loadFormatting() {
  const api = {};
  const context = {
    document: {},
    Event: class { constructor(type) { this.type = type; } },
    [Symbol.for("nook.app.modules")]: {
      register: (_, install) => install({ api, elements: {}, library: {}, ui: {} }),
    },
  };
  context.globalThis = context;
  vm.runInNewContext(fs.readFileSync(sourcePath, "utf8"), context, { filename: sourcePath });
  return api;
}

const api = loadFormatting();
const inlineTools = { bold: "**", italic: "*", strikethrough: "~~", "inline-code": "`" };

// "[" and "]" mark the selection in both the input and the expected result.
function createTextarea(source) {
  const selectionStart = source.indexOf("[");
  const selectionEnd = source.indexOf("]") - 1;
  return {
    value: source.replace("[", "").replace("]", ""),
    selectionStart,
    selectionEnd,
    maxLength: -1,
    focus() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
    setRangeText(text, start, end) { this.value = this.value.slice(0, start) + text + this.value.slice(end); },
  };
}

function read({ value, selectionStart, selectionEnd }) {
  return `${value.slice(0, selectionStart)}[${value.slice(selectionStart, selectionEnd)}]${value.slice(selectionEnd)}`;
}

function format(source, formatting = "bold") {
  const textarea = createTextarea(source);
  api.applyNoteFormatting(formatting, textarea);
  return read(textarea);
}

test("inline tools wrap each selected line and leave blank lines alone", () => {
  for (const [tool, m] of Object.entries(inlineTools)) {
    assert.equal(format("[Row 1\n\nRow 2\n\nRow 3]", tool), `[${m}Row 1${m}\n\n${m}Row 2${m}\n\n${m}Row 3${m}]`, tool);
    assert.equal(format("[Row 1 \nRow 2]\nRow 3", tool), `[${m}Row 1${m} \n${m}Row 2${m}]\nRow 3`, tool);
    assert.equal(format("a [b\nc] d", tool), `a [${m}b${m}\n${m}c${m}] d`, tool);
  }
});

test("inline markers never touch selected whitespace or line breaks", () => {
  assert.equal(format("[Question?\n]"), "**[Question?]**\n");
  assert.equal(format("a[ b ]c"), "a **[b]** c");
  assert.equal(format("[\n\n]"), "[\n\n]");
});

test("toggling an inline tool again restores the source", () => {
  for (const tool of Object.keys(inlineTools)) {
    for (const source of ["[Row 1\n\nRow 2\n\nRow 3]", "a [b] c", "[a\nb]\nc", "[Use `x` here]"]) {
      const textarea = createTextarea(source);
      api.applyNoteFormatting(tool, textarea);
      api.applyNoteFormatting(tool, textarea);
      assert.equal(read(textarea), source, `${tool}: ${source}`);
    }
  }
  assert.equal(format("**[Row 1**\n\n**Row 2]**"), "[Row 1\n\nRow 2]");
  assert.equal(format("**[Row 1**\n\n**Row 2**]"), "[Row 1\n\nRow 2]");
  assert.equal(format("a [**b**] c"), "a [b] c");
});

test("a single marker pair around several lines is removed as one pair", () => {
  assert.equal(format("**[Row 1\n\nRow 2\n\nRow 3]**"), "[Row 1\n\nRow 2\n\nRow 3]");
  assert.equal(format("[**Row 1\n\nRow 2**]"), "[Row 1\n\nRow 2]");
  assert.equal(format("**[Question?\n]**"), "[Question?\n]");
});

test("inline tools combine without doubling or stripping other markers", () => {
  assert.equal(format("[**Row 1**\nRow 2]"), "[**Row 1**\n**Row 2**]");
  assert.equal(format("a **[b]** c", "italic"), "a ***[b]*** c");
  assert.equal(format("[**a**\n**b**]", "italic"), "[***a***\n***b***]");
  assert.equal(format("[***a***\n***b***]", "italic"), "[**a**\n**b**]");
  assert.equal(format("[***a***\n***b***]"), "[*a*\n*b*]");
});

test("another tool's markers at the start or end of a line stay outside the new pair", () => {
  assert.equal(format("**[bold]** text", "italic"), "***[bold]*** text");
  assert.equal(format("text **[bold]**", "italic"), "text ***[bold]***");
  assert.equal(format("*[a]* b", "bold"), "***[a]*** b");
  assert.equal(format("## *[a]*", "bold"), "## ***[a]***");
  assert.equal(format("- ~~[a]~~", "bold"), "- ~~**[a]**~~");
});

test("formatting a whole line replaces the same formatting inside it", () => {
  assert.equal(format("[**a** b\nc **d**]"), "[**a b**\n**c d**]");
  assert.equal(format("[*a* b]", "italic"), "[*a b*]");
  assert.equal(format("[a ~~b~~]", "strikethrough"), "[~~a b~~]");
  assert.equal(format("[2 ** 3 and `**x**`]"), "**[2 ** 3 and `**x**`]**");
  assert.equal(format("[**a** b]", "italic"), "[_**a** b_]");
  assert.equal(format("[_**a** b_]", "italic"), "[**a** b]");
  assert.equal(format("[*a* b]"), "[__*a* b__]");
  assert.equal(format("[__*a* b__]"), "[*a* b]");
});

test("underscore emphasis in the selection keeps asterisk delimiters", () => {
  assert.equal(format("[*a* __b__]"), "**[*a* __b__]**");
  assert.equal(format("[_a_ **b**]", "italic"), "*[_a_ **b**]*");
  assert.equal(format("[a __b__ *c*]"), "**[a __b__ *c*]**");
});

test("inline code around backticks uses a longer delimiter", () => {
  assert.equal(format("[Use `x` here]", "inline-code"), "[``Use `x` here``]");
  assert.equal(format("[`x` and `y`]", "inline-code"), "[`` `x` and `y` ``]");
});

test("inline markers go after list, task, quote, and heading syntax", () => {
  const textarea = createTextarea("[]");
  textarea.value = "- a\n  1. b\n- [x] c\n> d\n## e";
  textarea.selectionStart = 0;
  textarea.selectionEnd = textarea.value.length;
  api.applyNoteFormatting("bold", textarea);
  assert.equal(textarea.value, "- **a**\n  1. **b**\n- [x] **c**\n> **d**\n## **e**");
});

test("inline tools keep rules, tables, and fenced code intact", () => {
  assert.equal(format("[a\n---\nb]"), "[**a**\n---\n**b**]");
  assert.equal(format("[a\n| b | c |\n| - | - |\nd]"), "[**a**\n| **b** | **c** |\n| - | - |\n**d**]");
  assert.equal(format("| [b] | c |"), "| **[b]** | c |");
  assert.equal(format("[a\n```js\nb\n```\nc]"), "[**a**\n```js\nb\n```\n**c**]");
});

test("inline tools without a selection insert and remove an empty pair", () => {
  assert.equal(format("a[] b"), "a**[]** b");
  assert.equal(format("a**[]** b"), "a[] b");
  assert.equal(format("a [b] c"), "a **[b]** c");
});

test("links wrap each selected line and select the first URL", () => {
  const link = (source) => {
    const textarea = createTextarea(source);
    api.applyNoteFormattingShortcut("link", textarea);
    return [textarea.value, textarea.value.slice(textarea.selectionStart, textarea.selectionEnd), textarea.selectionStart];
  };
  assert.deepEqual(link("[a\n\nb]"), ["[a](https://)\n\n[b](https://)", "https://", 4]);
  assert.deepEqual(link("x[]"), ["x[link text](https://)", "https://", 13]);
});

test("line tools format only the lines that hold selected text", () => {
  const prefixes = { heading: ["## ", "## "], "bullet-list": ["- ", "- "], "ordered-list": ["1. ", "2. "] };
  for (const [tool, [first, second]] of Object.entries(prefixes)) {
    assert.equal(format("[a\n\nb]", tool), `[${first}a\n\n${second}b]`, tool);
    assert.equal(format("x[\na\nb\n]\nc", tool), `x\n[${first}a\n${second}b]\n\nc`, tool);
    const textarea = createTextarea("[a\n\nb]");
    api.applyNoteFormatting(tool, textarea);
    api.applyNoteFormatting(tool, textarea);
    assert.equal(read(textarea), "[a\n\nb]", tool);
  }
  assert.equal(format("[]", "bullet-list"), "[- ]");
  assert.equal(format("[a\n---\nb]", "bullet-list"), "[- a\n---\n- b]");
});

test("a list never absorbs the plain text around the selection", () => {
  assert.equal(format("[a\nb\n]next", "bullet-list"), "[- a\n- b]\n\nnext");
  assert.equal(format("[a\nb\n]- next", "bullet-list"), "[- a\n- b]\n- next");
  assert.equal(format("- a\n[- b]", "bullet-list"), "- a\n\n[b]");
  assert.equal(format("[a\n]next", "heading"), "[## a]\nnext");
});

test("line tools inside a quote or alert skip its blank lines and keep separators inside it", () => {
  for (const [tool, first, second] of [["bullet-list", "- ", "- "], ["ordered-list", "1. ", "2. "], ["heading", "## ", "## "]]) {
    assert.equal(format("> [a\n>\n> b]", tool), `[> ${first}a\n>\n> ${second}b]`, tool);
  }
  assert.equal(formatSource("> [!NOTE]\n> a\n>\n> b", "bullet-list"), "> [!NOTE]\n> - a\n>\n> - b");
  assert.equal(format("> [q1]\n> q2", "bullet-list"), "[> - q1]\n>\n> q2");
  assert.equal(format("> - a\n> [- b]", "bullet-list"), "> - a\n>\n[> b]");
});

function formatSource(value, tool) {
  const textarea = createTextarea("[]");
  Object.assign(textarea, { value, selectionStart: 0, selectionEnd: value.length });
  api.applyNoteFormatting(tool, textarea);
  return textarea.value;
}

test("headings and lists replace each other instead of stacking", () => {
  assert.equal(formatSource("- a\n- b", "ordered-list"), "1. a\n2. b");
  assert.equal(formatSource("1. a\n2. b", "task-list"), "- [ ] a\n- [ ] b");
  assert.equal(formatSource("- [ ] a\n- [x] b", "bullet-list"), "- a\n- b");
  assert.equal(formatSource("# a\nb", "heading"), "## a\n## b");
  assert.equal(formatSource("- a\n  - b\n  - c\n- d", "ordered-list"), "1. a\n  1. b\n  2. c\n2. d");
  assert.equal(formatSource("> a\n> b", "bullet-list"), "> - a\n> - b");
});

test("code blocks fence whole lines and toggle off", () => {
  assert.equal(format("[a\n\nb]\nc", "code-block"), "```\n[a\n\nb]\n```\n\nc");
  assert.equal(format("x\ny [b] z", "code-block"), "x\n\n```\n[y b z]\n```");
  assert.equal(format("```js\n[a\nb]\n```", "code-block"), "[a\nb]");
  assert.equal(format("```\na\n```\n[mid]\n```\nb\n```", "code-block"), "```\na\n```\n\n```\n[mid]\n```\n\n```\nb\n```");
  assert.equal(format("[```\na\n```\nb]", "code-block"), "````\n[```\na\n```\nb]\n````");
  assert.equal(format("[]", "code-block"), "```\n[]\n```");
  assert.equal(format("a[]", "code-block"), "a\n\n```\n[]\n```");
});

test("tables keep every selected line as a row", () => {
  const header = "| [Column 1] | Column 2 |\n| --- | --- |\n";
  assert.equal(format("[Row 1\n\n- Row 2\na | b]", "table"), `${header}| Row 1 | |\n| Row 2 | |\n| a \\| b | |`);
  assert.equal(format("[]", "table"), `${header}| Cell 1 | Cell 2 |`);
  assert.equal(format("| [Column 1] | Column 2 |\n| --- | --- |", "table"), "| [Column 1] | Column 2 |\n| --- | --- |");
});

test("alerts quote every selected line, extend over new lines, and toggle off", () => {
  const alert = (source, start, end) => {
    const textarea = createTextarea("[]");
    Object.assign(textarea, { value: source, selectionStart: start, selectionEnd: end ?? source.length });
    api.applyNoteFormatting("alert", textarea);
    return textarea.value;
  };
  const full = "> [!NOTE]\n> Row 1\n>\n> Row 2\n>\n> Row 3";
  assert.equal(alert("Row 1\n\nRow 2\n\nRow 3", 0), full);
  assert.equal(alert("> [!NOTE]\n> Row 1\n\nRow 2\n\nRow 3", 12), full);
  assert.equal(alert("a\nb", 0, 1), "> [!NOTE]\n> a\n\nb");
  assert.equal(alert(full, 12), "Row 1\n\nRow 2\n\nRow 3");
  assert.equal(alert("> [!TIP]\n> a\n\nb", 0), "> [!TIP]\n> a\n>\n> b");
  assert.equal(alert("", 0), "> [!NOTE]\n> Add a note");
});

test("footnotes keep the surrounding text and define the note at the end", () => {
  assert.equal(format("x [sel] y\nz", "footnote"), "x sel[^1] y\nz\n\n[^1]: []");
  assert.equal(format("[a\n\nb\n]\nc", "footnote"), "a\n\nb[^1]\n\nc\n\n[^1]: []");
  assert.equal(format("[```js]\na\n```", "footnote"), "[```js]\na\n```");
  assert.equal(formatSource("a[^1]\n\n[^1]: x", "footnote"), "a[^1]\n\n[^1]: x[^2]\n\n[^2]: ");
});
