"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { performance } = require("node:perf_hooks");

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

const api = loadMarkdown();

// Compact HTML-like serialization of the rendered stub tree. Code block
// chrome (header, copy button, icons) and highlight spans are flattened so
// assertions compare structure and text only.
function serialize(node) {
  if (node.nodeType === 3) return node._text;
  const tag = node.tagName.toLowerCase();
  if (tag === "svg" || node.className === "markdown-code-header") return "";
  const inner = node._text + node.children.map(serialize).join("");
  if (tag === "fragment" || (tag === "span" && /\btoken\b/.test(node.className || ""))) return inner;
  const language = tag === "code" && node.dataset.language ? ` lang="${node.dataset.language}"` : "";
  return `<${tag}${language}>${inner}</${tag}>`;
}

function render(source) {
  const container = new NodeStub("div");
  api.renderInto(container, source);
  return container.children.map(serialize).join("");
}

test("fenced code accepts multi-word info strings and uses the first word as the language", () => {
  assert.equal(
    render('```js title="x"\nconst a = 1;\n```\n\nafter'),
    '<pre><code lang="js">const a = 1;</code></pre><p>after</p>',
  );
  assert.equal(render("~~~ py `tilde` info\nz\n~~~\nafter"), '<pre><code lang="py">z</code></pre><p>after</p>');
  assert.equal(render("```   \nplain\n```"), "<pre><code>plain</code></pre>");
});

test("a backtick info string containing backticks is an inline code span, not a fence", () => {
  assert.equal(render("```js```\n\nafter"), "<p><code>js</code></p><p>after</p>");
  assert.equal(render("```a`b\nnext"), "<p>```a`b<br></br>next</p>");
});

test("reference definitions inside a fence with an info string stay code", () => {
  assert.equal(
    render('```md title="refs"\n[a]: https://example.com\n```\n\n[a]'),
    '<pre><code lang="md">[a]: https://example.com</code></pre><p>[a]</p>',
  );
});

test("fences with info strings interrupt paragraphs and blockquote lazy continuation", () => {
  assert.equal(render('text\n```sh title="x"\nls\n```'), '<p>text</p><pre><code lang="sh">ls</code></pre>');
  assert.equal(render('> quote\n```sh title="x"\nls\n```'), '<blockquote><p>quote</p></blockquote><pre><code lang="sh">ls</code></pre>');
});

test("plain-text previews treat multi-word info string fences as code", () => {
  assert.equal(api.toPlainText('```js title="x"\nconst a = 1;\n```\nafter **bold**', { preserveBlocks: true }), "const a = 1;\nafter bold");
});

test("an unindented thematic break ends the list instead of becoming a setext heading", () => {
  assert.equal(render("- a\n- b\n---\nafter"), "<ul><li><p>a</p></li><li><p>b</p></li></ul><hr></hr><p>after</p>");
  assert.equal(render("- item\n---\nafter"), "<ul><li><p>item</p></li></ul><hr></hr><p>after</p>");
  assert.equal(render("> quote\n---"), "<blockquote><p>quote</p></blockquote><hr></hr>");
  assert.equal(render("Title\n---"), "<h2>Title</h2>");
  assert.equal(render("* a\n* * *\nafter"), "<ul><li><p>a</p></li></ul><hr></hr><p>after</p>");
});

test("a dash divider below bold or multi-line text does not turn the last line into a heading", () => {
  assert.equal(
    render("**a**\n**b**\n**c**\n---\n\n2. d"),
    "<p><strong>a</strong><br></br><strong>b</strong><br></br><strong>c</strong></p><hr></hr><ol><li><p>d</p></li></ol>",
  );
  assert.equal(render("a\nb\n---\nafter"), "<p>a<br></br>b</p><hr></hr><p>after</p>");
  assert.equal(render("**a**\n---"), "<p><strong>a</strong></p><hr></hr>");
  assert.equal(render("__a__\n---"), "<p><strong>a</strong></p><hr></hr>");
  assert.equal(render("***a***\n---"), "<p><em><strong>a</strong></em></p><hr></hr>");
  assert.equal(render("- **a**\n  **b**\n  ---"), "<ul><li><p><strong>a</strong><br></br><strong>b</strong></p><hr></hr></li></ul>");
  assert.equal(render("> **a**\n> ---"), "<blockquote><p><strong>a</strong></p><hr></hr></blockquote>");
});

test("single-line setext headings keep working", () => {
  assert.equal(render("Title\n---"), "<h2>Title</h2>");
  assert.equal(render("Title\n==="), "<h1>Title</h1>");
  assert.equal(render("**Title**\n==="), "<h1><strong>Title</strong></h1>");
  assert.equal(render("**Part** one\n---"), "<h2><strong>Part</strong> one</h2>");
  assert.equal(render("**a** and **b**\n---"), "<h2><strong>a</strong> and <strong>b</strong></h2>");
});

test("unindented headings, blockquotes, fences, and details end the list", () => {
  assert.equal(render("- a\n## Heading"), "<ul><li><p>a</p></li></ul><h2>Heading</h2>");
  assert.equal(render("- a\n  - b\n> c"), "<ul><li><p>a</p><ul><li><p>b</p></li></ul></li></ul><blockquote><p>c</p></blockquote>");
  assert.equal(render("- a\n```\ncode\n```"), "<ul><li><p>a</p></li></ul><pre><code>code</code></pre>");
  assert.equal(render("- a\n<details>\n<summary>S</summary>\nbody\n</details>"), "<ul><li><p>a</p></li></ul><details><summary>S</summary><p>body</p></details>");
});

test("lazy continuation only extends an open paragraph in the item", () => {
  assert.equal(render("- a\nlazy\n- b"), "<ul><li><p>a<br></br>lazy</p></li><li><p>b</p></li></ul>");
  assert.equal(render("- a\n  - b\nlazy"), "<ul><li><p>a</p><ul><li><p>b<br></br>lazy</p></li></ul></li></ul>");
  assert.equal(render("- # H\ntext"), "<ul><li><h1>H</h1></li></ul><p>text</p>");
  assert.equal(render("- ```\n  code\n  ```\ntext"), "<ul><li><pre><code>code</code></pre></li></ul><p>text</p>");
  assert.equal(render("- a\n\nafter"), "<ul><li><p>a</p></li></ul><p>after</p>");
});

test("properly indented child blocks stay inside the list item", () => {
  assert.equal(render("- a\n  > q\n  more\n- b"), "<ul><li><p>a</p><blockquote><p>q<br></br>more</p></blockquote></li><li><p>b</p></li></ul>");
  assert.equal(render("- a\n  ## H\n  ---"), "<ul><li><p>a</p><h2>H</h2><hr></hr></li></ul>");
  assert.equal(render('- a\n  ```js title="x"\n  x\n  ```\n- b'), '<ul><li><p>a</p><pre><code lang="js">x</code></pre></li><li><p>b</p></li></ul>');
  assert.equal(render("- a\n\n  para\n- b"), "<ul><li><p>a</p><p>para</p></li><li><p>b</p></li></ul>");
  assert.equal(render("1. a\n   1. b\n2. c"), "<ol><li><p>a</p><ol><li><p>b</p></li></ol></li><li><p>c</p></li></ol>");
});

test("a single emphasis delimiter never closes on half of a double run", () => {
  assert.equal(render("*a **b** c*"), "<p><em>a <strong>b</strong> c</em></p>");
  assert.equal(render("_a __b__ c_"), "<p><em>a <strong>b</strong> c</em></p>");
  assert.equal(render("**a *b* c**"), "<p><strong>a <em>b</em> c</strong></p>");
  assert.equal(render("*foo**bar*"), "<p><em>foo**bar</em></p>");
});

test("triple delimiter runs nest emphasis and strong emphasis", () => {
  assert.equal(render("***bold italic***"), "<p><em><strong>bold italic</strong></em></p>");
  assert.equal(render("___bold italic___"), "<p><em><strong>bold italic</strong></em></p>");
  assert.equal(render("***a** b*"), "<p><em><strong>a</strong> b</em></p>");
  assert.equal(render("***a* b**"), "<p><strong><em>a</em> b</strong></p>");
  assert.equal(render("*a **b***"), "<p><em>a <strong>b</strong></em></p>");
  assert.equal(render("**a *b***"), "<p><strong>a <em>b</em></strong></p>");
});

test("unbalanced delimiter runs leave the extra characters literal", () => {
  assert.equal(render("*a***"), "<p><em>a</em>**</p>");
  assert.equal(render("***a**"), "<p>*<strong>a</strong></p>");
  assert.equal(render("**a*"), "<p>*<em>a</em></p>");
  assert.equal(render("2 * 3 * 4"), "<p>2 * 3 * 4</p>");
  assert.equal(render("snake_case_name and __init__"), "<p>snake_case_name and <strong>init</strong></p>");
  assert.equal(render("**bold** *it* ~~gone~~"), "<p><strong>bold</strong> <em>it</em> <del>gone</del></p>");
});

test("backslashes are literal inside code spans", () => {
  assert.equal(render("`C:\\Users\\` done"), "<p><code>C:\\Users\\</code> done</p>");
  assert.equal(render("`a\\`b`"), "<p><code>a\\</code>b`</p>");
  assert.equal(render("\\`not code`"), "<p>`not code`</p>");
});

test("code spans close only on a backtick run of the same length", () => {
  assert.equal(render("`` a ` b ``"), "<p><code>a ` b</code></p>");
  assert.equal(render("``a`"), "<p>``a`</p>");
  assert.equal(render("`a``b`"), "<p><code>a``b</code></p>");
});

test("escaped dollar signs render literally and never delimit inline math", () => {
  assert.equal(render("Price \\$5"), "<p>Price $5</p>");
  assert.equal(render("\\$a\\$ and $x^2$"), "<p>$a$ and <span>x^2</span></p>");
  assert.equal(render("$a \\$ b$"), "<p><span>a \\$ b</span></p>");
  assert.equal(render("[cost](https://example.com/\\$5)").includes("<a>cost</a>"), true);
});

test("long runs of escaped dollars and unmatched delimiters render in bounded time", () => {
  const cases = [
    ["\\$".repeat(40000), "$".repeat(40000)],
    [`$x${"\\$".repeat(40000)}`, `$x${"$".repeat(40000)}`],
    [`x${"*".repeat(40000)}x`, null],
    [`x${"_".repeat(40000)}x`, null],
    ["*a **".repeat(10000), null],
    [`\`\`a${"`b".repeat(20000)}`, null],
    [`${"\\".repeat(40001)}\``, null],
  ];
  for (const [source, expectedText] of cases) {
    const container = new NodeStub("div");
    const startedAt = performance.now();
    api.renderInto(container, source);
    const duration = performance.now() - startedAt;
    if (expectedText !== null) assert.equal(container.textContent, expectedText);
    assert.ok(duration < 750, `${JSON.stringify(source.slice(0, 12))}... blocked rendering for ${Math.round(duration)}ms`);
  }
});
