"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "..", "js", "markdown.js");
const sourceCode = fs.readFileSync(sourcePath, "utf8");

class NodeStub {
  constructor(tagName = "", text = "") {
    this.tagName = tagName.toUpperCase();
    this.nodeType = tagName ? 1 : 3;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.attributes = new Map();
    this._text = text;
    this.classList = { add() {}, remove() {}, toggle() {} };
  }

  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; this._text = ""; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  addEventListener() {}
  get lastElementChild() { return [...this.children].reverse().find((child) => child?.nodeType === 1) || null; }
  get textContent() { return this._text + this.children.map((child) => child?.textContent || "").join(""); }
  set textContent(value) { this._text = String(value); this.children = []; }
}

function loadMarkdown() {
  const document = {
    createDocumentFragment: () => new NodeStub("fragment"),
    createElement: (tagName) => new NodeStub(tagName),
    createElementNS: (_, tagName) => new NodeStub(tagName),
    createTextNode: (value) => new NodeStub("", String(value)),
  };
  const context = { console, document, Map, navigator: {}, URL, window: { isSecureContext: false } };
  context.globalThis = context;
  vm.runInNewContext(sourceCode, context, { filename: sourcePath });
  return context.NookMarkdown;
}

function checkboxes(node, found = []) {
  if (node.tagName === "INPUT" && node.type === "checkbox") found.push(node);
  node.children.forEach((child) => checkboxes(child, found));
  return found;
}

function toggle(api, source, line) {
  const marker = api.locateTaskMarker(source, line);
  if (!marker) return null;
  const next = marker.checked ? " " : "x";
  return source.slice(0, marker.offset) + next + source.slice(marker.offset + 1);
}

const api = loadMarkdown();
const { locateTaskMarker } = api;

test("task markers are located on bullet, ordered, nested, and quoted task lines", () => {
  const source = [
    "# Plan",            // 0
    "- [ ] dash",        // 1
    "* [x] star",        // 2
    "+ [X] plus",        // 3
    "1. [ ] ordered",    // 4
    "2) [ ] paren",      // 5
    "  - [ ] nested",    // 6
    "> - [ ] quoted",    // 7
    ">> 1. [x] deep",    // 8
    "- - [ ] list in list", // 9
    "\t- [ ] tab indent", // 10
  ].join("\n");
  assert.equal(toggle(api, source, 1).split("\n")[1], "- [x] dash");
  assert.equal(toggle(api, source, 2).split("\n")[2], "* [ ] star");
  assert.equal(toggle(api, source, 3).split("\n")[3], "+ [ ] plus");
  assert.equal(toggle(api, source, 4).split("\n")[4], "1. [x] ordered");
  assert.equal(toggle(api, source, 5).split("\n")[5], "2) [x] paren");
  assert.equal(toggle(api, source, 6).split("\n")[6], "  - [x] nested");
  assert.equal(toggle(api, source, 7).split("\n")[7], "> - [x] quoted");
  assert.equal(toggle(api, source, 8).split("\n")[8], ">> 1. [ ] deep");
  assert.equal(toggle(api, source, 9).split("\n")[9], "- - [x] list in list");
  assert.equal(toggle(api, source, 10).split("\n")[10], "\t- [x] tab indent");
  assert.deepEqual({ ...locateTaskMarker(source, 3) }, { offset: source.indexOf("[X]") + 1, checked: true });
});

test("only the state character changes and other bytes are preserved", () => {
  const source = "intro  \n- [ ] keep   trailing  \n\nafter\n";
  const toggled = toggle(api, source, 1);
  assert.equal(toggled, "intro  \n- [x] keep   trailing  \n\nafter\n");
  assert.equal(toggled.length, source.length);
});

test("CR and CRLF line breaks map lines the same way as the renderer", () => {
  assert.equal(toggle(api, "a\r\n- [ ] one\r\n- [ ] two", 2), "a\r\n- [ ] one\r\n- [x] two");
  assert.equal(toggle(api, "a\r- [ ] one", 1), "a\r- [x] one");
});

test("non-task lines and out-of-range lines are rejected", () => {
  const source = "[ ] bare\n> [ ] quote only\n- plain item\n- [ ]no space\n- [y] other\ntext - [ ] later\n";
  for (let line = 0; line < 7; line += 1) assert.equal(locateTaskMarker(source, line), null, `line ${line}`);
  assert.equal(locateTaskMarker(source, -1), null);
  assert.equal(locateTaskMarker(source, 1.5), null);
  assert.equal(locateTaskMarker(source, 99), null);
});

test("task checkboxes stay read-only unless the render scope opts in", () => {
  const source = "Intro\n\n- [ ] first\n  - [x] child\n> - [ ] quoted";
  const readOnly = new NodeStub("div");
  api.renderInto(readOnly, source);
  assert.deepEqual(checkboxes(readOnly).map((box) => [box.disabled, box.dataset.markdownTaskLine]), [
    [true, undefined], [true, undefined], [true, undefined],
  ]);

  const interactive = new NodeStub("div");
  api.renderInto(interactive, source, "", { sourceMap: true, interactiveTasks: true });
  const boxes = checkboxes(interactive);
  assert.deepEqual(boxes.map((box) => [box.disabled, box.checked, box.dataset.markdownTaskLine]), [
    [false, false, "2"], [false, true, "3"], [false, false, "4"],
  ]);
  // Every rendered box resolves to a marker with the same state in the source.
  boxes.forEach((box) => {
    assert.equal(locateTaskMarker(source, Number(box.dataset.markdownTaskLine))?.checked, box.checked);
  });
});

test("rendered task lines stay aligned after reference definitions are removed", () => {
  const source = "[docs]: https://example.com\n\n- [ ] after definition\n\n[^1]: note\n\n- [x] after footnote";
  const container = new NodeStub("div");
  api.renderInto(container, source, "", { sourceMap: true, interactiveTasks: true });
  checkboxes(container).forEach((box) => {
    assert.equal(locateTaskMarker(source, Number(box.dataset.markdownTaskLine))?.checked, box.checked);
  });
  assert.equal(checkboxes(container).length, 2);
});
