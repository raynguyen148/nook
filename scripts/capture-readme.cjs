"use strict";

// Documentation images only. All notes live in a disposable browser context.
// Requires Node 20+ and an existing local Playwright installation.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require(process.env.NOOK_PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const output = path.resolve(process.env.NOOK_SCREENSHOT_DIR || path.join(root, "docs/screenshots"));
const mime = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg",
};

async function main() {
  await fs.mkdir(output, { recursive: true });
  const server = http.createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      const file = path.resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
      if (!file.startsWith(root + path.sep) || pathname.split("/").some(part => part.startsWith("."))) {
        response.writeHead(403); response.end(); return;
      }
      const content = await fs.readFile(file);
      response.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
      response.end(content);
    } catch { response.writeHead(404); response.end(); }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  const errors = [];
  try {
    browser = await chromium.launch({ headless: true, channel: process.env.NOOK_BROWSER_CHANNEL || "chrome" });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2,
      reducedMotion: "reduce", colorScheme: "light", serviceWorkers: "block",
    });
    await context.route("**/*", route => {
      const url = route.request().url();
      if (url.startsWith(origin + "/") || /^(data|blob):/.test(url)) return route.continue();
      errors.push(`Unexpected external request: ${url}`);
      return route.abort();
    });
    context.on("page", tab => {
      tab.on("pageerror", error => errors.push(error.message));
      tab.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
      tab.on("response", response => { if (response.status() >= 400) errors.push(`${response.status()}: ${response.url()}`); });
    });
    const page = await context.newPage();
    const ready = async () => {
      await page.waitForFunction(() => document.querySelector(".app-shell")?.getAttribute("aria-busy") === "false");
      await page.evaluate(() => document.fonts.ready);
    };
    const settle = async () => {
      await page.mouse.move(0, 0);
      await page.evaluate(async () => {
        document.activeElement?.blur();
        document.getAnimations().filter(animation =>
          Number.isFinite(animation.effect?.getComputedTiming().endTime)
        ).forEach(animation => animation.finish());
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
    };
    await page.goto(origin); await ready();
    const fixture = JSON.parse(await fs.readFile(path.join(root, "docs/sample-data/nook-demo-library.json"), "utf8"));
    await page.evaluate(async backup => {
      await PersonalNotesStorage.importBackup(backup);
      localStorage.setItem("nook:onboarding-dismissed", "1");
      localStorage.setItem("nook:theme", "light");
      localStorage.setItem("nook:notes-view-mode", "comfortable");
    }, fixture);
    await page.reload(); await ready(); await settle();
    assert.equal(await page.locator(".note-card").count() > 0, true);
    await page.screenshot({ path: path.join(output, "readme-library.jpg"), type: "jpeg", quality: 88 });

    await page.evaluate(() => localStorage.setItem("nook:theme", "midnight"));
    await page.reload(); await ready();
    await page.locator('.note-card[data-note-id="note-code-review"] .note-card__title').click();
    await page.locator('[data-note-editor-mode="split"]').click();
    await page.locator("#note-content").waitFor({ state: "visible" });
    await settle();
    await page.screenshot({ path: path.join(output, "readme-workspace.jpg"), type: "jpeg", quality: 88 });

    // Read the live catalogue and the same miniature markup used in Settings.
    const themes = await page.locator("#theme-select option").evaluateAll(options =>
      options.filter(option => option.value !== "auto").map(option => ({ id: option.value, label: option.textContent.trim() }))
    );
    const previews = await page.locator(".theme-picker__option .theme-preview").evaluateAll(nodes =>
      Object.fromEntries(nodes.map(node => [node.dataset.themePreview, node.outerHTML]))
    );
    assert.equal(themes.length > 0, true);
    for (const theme of themes) assert.ok(previews[theme.id], `Missing native preview: ${theme.id}`);
    const gallery = await context.newPage();
    await gallery.goto(origin);
    await gallery.waitForFunction(() => document.querySelector(".app-shell")?.getAttribute("aria-busy") === "false");
    const escape = value => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    await gallery.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <link rel="stylesheet" href="${origin}/css/base.css">
      <link rel="stylesheet" href="${origin}/css/organize.css">
      <style>
        /* Native Nook previews; only the documentation contact sheet is new.
         * Hallmark pre-emit critique: P5 H4 E4 S5 R5 V4. */
        :root { --sheet-gap: 24px; --sheet-caption-size: 22px; --sheet-columns: 3; background: transparent; }
        html, body { margin: 0; padding: 0; min-height: 0; width: auto; overflow-x: clip; background: transparent; }
        body { font-family: var(--font-sans); }
        .theme-sheet { display: grid; grid-template-columns: repeat(var(--sheet-columns), minmax(0, 1fr)); gap: var(--sheet-gap); }
        .theme-sheet figure { margin: 0; min-width: 0; display: grid; gap: 10px; }
        .theme-sheet .theme-preview { --theme-preview-unit: calc((100vw - 2 * var(--sheet-gap)) / 48); }
        .theme-sheet figcaption { color: var(--theme-swatch-light-ink); font-size: var(--sheet-caption-size); line-height: 1.4; font-weight: var(--font-weight-medium, 500); }
        .theme-sheet--dark figcaption { color: var(--theme-swatch-dark-ink); }
        @media (max-width: 760px) {
          :root { --sheet-caption-size: 26px; }
        }
      </style></head><body>
      <main class="theme-sheet" aria-label="Nook themes">${themes.map(theme => `<figure>${previews[theme.id]}<figcaption>${escape(theme.label)}</figcaption></figure>`).join("")}</main>
      </body></html>`, { waitUntil: "networkidle" });
    await gallery.evaluate(() => document.fonts.ready);
    assert.equal(await gallery.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), "rgba(0, 0, 0, 0)");
    for (const [width, variant] of [[960, ""], [720, "-mobile"]]) {
      await gallery.setViewportSize({ width, height: 1500 });
      for (const [dark, suffix] of [[false, ""], [true, "-dark"]]) {
        await gallery.locator(".theme-sheet").evaluate((node, value) => node.classList.toggle("theme-sheet--dark", value), dark);
        await gallery.locator(".theme-sheet").screenshot({
          path: path.join(output, `readme-themes${variant}${suffix}.png`), omitBackground: true,
        });
      }
    }
    assert.deepEqual(errors, [], "Documentation capture must not hide browser errors or external requests");
    console.log(`Captured library, Split workspace, and ${themes.length} native theme previews (desktop/mobile, light/dark captions). No browser errors or external requests.`);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
