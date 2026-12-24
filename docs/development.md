# Nook development guide

Nook is a static application. Open `index.html` or follow the
[local setup](../README.md#quick-start); no build step or package installation
is required. See [Architecture](architecture.md) for module ownership, storage
contracts, and the source map.

## Development and validation

Run the commands below from the repository root.

### README images

Run `node scripts/capture-readme.cjs` with Node 20+ and an existing local
Playwright installation to refresh the README images. It uses installed Chrome
by default (`NOOK_BROWSER_CHANNEL` selects another channel) and a disposable
browser context with the fictional demo library. `NOOK_SCREENSHOT_DIR` selects
an alternative output directory; `NOOK_PLAYWRIGHT_MODULE` selects a local
Playwright installation. Theme thumbnails reuse the live catalogue and Settings
miniatures, with responsive layouts and light/dark captions for GitHub.
Documentation images are outside the Service Worker asset cache.

### Checks

Agents and contributors should start with [AGENTS.md](../AGENTS.md) and the
[agent guide](agent-guide.md) for the reading order, code ownership, coding
conventions, UI/CSS rules, and change-validation workflow.

There is no `package.json`, bundler, framework, or remote runtime dependency.
The regression tests use Node's built-in `node:test` module. If TypeScript is
already available as a development tool, `tsc -p jsconfig.json` checks the shared
pane and theme boundaries. It emits no files and adds no browser dependency; it
does not type-check every legacy module. Useful checks are:

```bash
node --check js/storage.js
node --check js/markdown.js
for file in js/app/*.js; do node --check "$file"; done
node --test tests/*.test.js
git diff --check
```

Run `node scripts/test-browser.cjs` with Node 20+, local Playwright and
installed Chrome for workflows, attachments, note switching, UI interactions
and maintainability. It first checks localhost binding and browser startup.
The attachments suite includes all eight storage scenarios in this run,
including the memory-intensive 10,000-record and 100 MiB cases. Each suite
uses disposable contexts. The runner exits nonzero if any suite fails.
Use `NOOK_BROWSER_CHANNEL= node scripts/test-browser.cjs` for Playwright's
bundled Chromium instead. No browser is installed automatically.

For the focused refactor/UI checks, run `node scripts/test-maintainability.cjs`
with Node 20+ and an existing local Playwright installation. Set
`NOOK_SCREENSHOT_DIR` to retain screenshots in a temporary directory.
These checks cover first-use
state, explicit guide creation, theme aliases, temporary sidebar collapse and
manual preference changes, safe pane close/save, settings menus, and theme
palettes at mobile widths.

Run `node scripts/test-note-switcher.cjs` with the same local setup for both
pane pickers, unsaved drafts, cancellation during a slow save, failed saves,
second-tab conflicts, scroll restoration, and theme/responsive checks. Set
`NOOK_BROWSER_CHANNEL=chrome` to use an already installed Chrome instead of
Playwright's bundled Chromium.

For the productivity workflows, run `node scripts/test-workflows.cjs` with
Node 20+ and Playwright already available locally. Alternatively set
`NOOK_PLAYWRIGHT_MODULE` to a locally installed Playwright module path. No
dependency is loaded into the app. The script starts its own localhost server,
uses fresh Chromium contexts with synthetic data, and closes them afterward.
It checks import atomicity, merge conflicts/history, stale batch rejection,
templates, Daily note identity, draft recovery across tabs/reload, two-tab
permanent deletion and bulk Trash confirmations during refresh, responsive
layouts, themes, hosted offline reopen, and static file mode. It does not prove
Safari, Firefox, device hardware, or storage-quota behavior.

For the UI surface audit, run `NOOK_SCREENSHOT_DIR=/tmp/nook-ui-review node
scripts/test-ui-standardization.cjs` with the same existing local Playwright
setup. It captures theme palettes, library layouts, settings panels,
workflows, and widths from 320 to 1440 px in a fresh synthetic library. It also
checks Quick actions focus, Side note validation and continued typing during
refresh, catalog retries and search-driven re-rendering, and Zen/forced-colors
focus. Contrast and target-size diagnostics support manual review; they are
not a complete accessibility certification. `NOOK_UI_THEMES` can narrow the
palette captures. The [UI audit record](ui-standardization-audit.md)
contains coverage, before/after evidence, and remaining verification limits.

Run `node scripts/update-service-worker-cache.cjs` after changing hosted HTML,
CSS, JavaScript, fonts, icons, manifest assets, or Service Worker behavior.
Documentation-only changes do not require a cache update. The regression test
recomputes the same fingerprint and fails if the cache version or asset manifest
is stale. Worker installation bypasses an older HTTP cache before populating the
new versioned cache.

The Node suite verifies Service Worker asset completeness, cache fingerprints,
installation, activation cleanup, theme loading, and note-action behavior. The
storage contract harness is `tests/browser/storage-harness.html`; run its
`v1`, `v2`, `v3`, `save`, `bytes`, `backup`, `capacity`, and `file-size` scenarios on a fresh isolated
localhost origin. The last two exercise 10,000 records and the 100 MiB file
limit respectively. The EditorSession and Markdown harnesses cover their own
boundaries. These harnesses do not prove full application startup, two-tab
rendering, a real-browser cross-release Service Worker activation, quota grants,
or responsive and accessibility QA.

When changing behavior, manually exercise the affected flow through a local
server or by opening `index.html`. For editor and responsive changes, check new
notes, existing notes, dirty-draft confirmation, keyboard focus, sidebar state,
and a narrow mobile viewport. For storage changes, check save, Trash restore,
permanent deletion, import/export, validation, and backward-compatible data.

Keep changes focused and preserve the offline-only boundary. Do not add hosted
fonts, CDNs, analytics, authentication, external APIs, or a framework without
an explicit product decision.
