"use strict";

const { spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { createServer } = require("node:net");
const path = require("node:path");

const channel = process.env.NOOK_BROWSER_CHANNEL ?? "chrome";
const suites = ["workflows", "attachments", "note-switcher", "ui-interactions", "maintainability"];

async function preflight() {
  if (Number(process.versions.node.split(".")[0]) < 20) {
    throw new Error("Browser QA needs Node 20 or newer. Current version: " + process.version);
  }
  const { chromium } = require(process.env.NOOK_PLAYWRIGHT_MODULE || "playwright");
  const server = createServer();
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
  } catch (error) {
    throw new Error(`Cannot start a loopback server (${error.message}). Run in a terminal that permits localhost.`);
  } finally {
    if (server.listening) server.close();
  }
  const browser = await chromium.launch({ headless: true, channel: channel || undefined });
  try {
    const page = await browser.newPage();
    await page.goto("about:blank");
    console.log(`Ready: Node ${process.version}, ${channel || "bundled Chromium"} ${browser.version()}, localhost.`);
  } finally {
    await browser.close();
  }
}

async function main() {
  await preflight();
  const failed = [];
  for (const suite of suites) {
    console.log(`\nRunning ${suite}…`);
    const result = spawnSync(process.execPath, [path.join(__dirname, `test-${suite}.cjs`)], {
      stdio: "inherit",
      env: { ...process.env, NOOK_BROWSER_CHANNEL: channel, NOOK_LARGE_STORAGE_TESTS: "1", NOOK_UI_BASELINE: "0" },
    });
    if (result.error) throw result.error;
    if (result.signal) throw new Error(`${suite} stopped by ${result.signal}`);
    if (result.status !== 0) failed.push(suite);
  }
  console.log(`\nBrowser suites passed: ${suites.length - failed.length}/${suites.length}`);
  if (failed.length) throw new Error(`Failed suites: ${failed.join(", ")}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
