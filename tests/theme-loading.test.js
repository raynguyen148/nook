"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

test("the page loads only one active theme between the shared and mobile layers", () => {
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const manifest = fs.readFileSync(path.join(root, "css/app.css"), "utf8");
  const bootstrap = fs.readFileSync(path.join(root, "js/app/theme-config.js"), "utf8");
  assert.equal(/@import[^;]+themes\//.test(manifest), false);
  assert.equal(/@import[^;]+mobile\.css/.test(manifest), false);

  const sharedIndex = index.indexOf('href="css/app.css"');
  const themeIndex = index.indexOf('src="js/app/theme-config.js"');
  const mobileIndex = index.indexOf('href="css/mobile.css"');
  assert.ok(sharedIndex >= 0 && themeIndex > sharedIndex && mobileIndex > themeIndex);
  assert.equal((bootstrap.match(/id = "nook-theme-stylesheet"/g) || []).length, 1);
  assert.equal((index.match(/src="js\/app\/theme-config.js"/g) || []).length, 1);
});

test("active CSS stays below the all-theme parse cost", () => {
  const manifest = fs.readFileSync(path.join(root, "css/app.css"), "utf8");
  const imported = [...manifest.matchAll(/@import url\("\.\/([^"\n]+)"\)/g)].map((match) => match[1]);
  const sharedBytes = imported.reduce(
    (total, file) => total + fs.statSync(path.join(root, "css", file)).size,
    fs.statSync(path.join(root, "css/app.css")).size + fs.statSync(path.join(root, "css/mobile.css")).size,
  );
  const activeThemeBytes = ["classic", "coffee", "study", "forest", "midnight", "dark", "aurora", "retro", "eink"]
    .map((theme) => fs.statSync(path.join(root, `css/themes/${theme}.css`)).size);
  const maximumActiveBytes = sharedBytes + Math.max(...activeThemeBytes);
  const allThemeBytes = activeThemeBytes.reduce((total, size) => total + size, sharedBytes);
  assert.ok(maximumActiveBytes < allThemeBytes * 0.7, `${maximumActiveBytes} should stay well below ${allThemeBytes}`);
});

test("Coffee interface text uses a Vietnamese-complete local fallback", () => {
  const coffee = fs.readFileSync(path.join(root, "css/themes/coffee.css"), "utf8");
  const fontStack = coffee.match(/--font-sans:\s*([^;]+);/)?.[1] ?? "";
  assert.match(fontStack, /"Avenir Next"/);
  assert.match(fontStack, /"Geist"/);
  assert.doesNotMatch(fontStack, /Seravek|(?:^|,\s*)Avenir(?:,|$)/);
});
