<div align="center">

<img src="favicon.svg" alt="Nook logo" width="88" height="88">

# Nook

**A private, offline-first Markdown workspace for personal notes.**

Write, organize, and revisit your notes in a quiet browser workspace.<br>
Your library stays on your device — no account, no cloud sync, no analytics.

[![Live demo](https://img.shields.io/badge/demo-nook--weld.vercel.app-2f2f2f?style=flat-square)](https://nook-weld.vercel.app)
[![License: Unlicense](https://img.shields.io/badge/license-Unlicense-2f2f2f?style=flat-square)](LICENSE)
[![Dependencies: none](https://img.shields.io/badge/runtime%20dependencies-0-2f2f2f?style=flat-square)](#tech-stack)
[![Offline-first PWA](https://img.shields.io/badge/offline--first-PWA-2f2f2f?style=flat-square)](docs/user-guide.md#offline-access-and-storage-health)

[**Try the demo**](https://nook-weld.vercel.app) ·
[Quick start](#quick-start) ·
[User guide](docs/user-guide.md) ·
[Architecture](docs/architecture.md) ·
[Report a bug](https://github.com/raynguyen148/nook/issues)

</div>

<br>

![Nook's Light theme with a searchable library of sample notes](docs/screenshots/readme-library.jpg)

## Why Nook

- **Private by design.** Notes, images, and history live in your browser's
  IndexedDB. Nook makes no network calls with your content and has no backend.
- **Works offline.** Open `index.html` directly, or install it as an app on
  HTTPS/localhost and reopen it without a connection.
- **Plain Markdown, always.** Notes are stored as the exact Markdown you wrote.
  Copy and export give you the raw source, never a proprietary format.
- **Zero build, zero dependencies.** Vanilla HTML, CSS, and JavaScript. Clone it
  and it runs.

## Features

| | |
| --- | --- |
| **Markdown editor** | Markdown, Split, and Preview modes with synchronized scrolling, formatting shortcuts, local image paste, and task checkboxes you can tick right in Preview. |
| **Safe rendering** | A dependency-free renderer for a broad CommonMark/GFM subset: tables, task lists, footnotes, alerts, code blocks, and more. Raw HTML stays inert. |
| **Library** | Note types, tags, pins, full-text search, filters, sorting, and three layouts. |
| **Side note** | Keep a second note open next to the one you are editing. |
| **Workflows** | Quick actions, reusable templates, Daily notes, multi-select batch actions, and Markdown import. |
| **Safety nets** | Autosave, version history, Trash with Undo, Draft Recovery, and conflict detection across tabs. |
| **Portability** | Full JSON backups (notes, images, and history) plus per-note Markdown export. |
| **Themes** | Nine themes plus Auto, an optional glass appearance, and adjustable reading size. |
| **Accessibility** | Semantic HTML, native dialogs, keyboard shortcuts, visible focus, and reduced-motion and forced-colors support. |

<details>
<summary><b>See the Markdown workspace</b></summary>
<br>

Write and preview side by side in Split view, shown here in Midnight.

![A sample code review checklist open in Nook's Markdown editor and live preview](docs/screenshots/readme-workspace.jpg)

</details>

### Themes

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/screenshots/readme-themes-mobile-dark.png">
  <source media="(max-width: 600px)" srcset="docs/screenshots/readme-themes-mobile.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/readme-themes-dark.png">
  <img src="docs/screenshots/readme-themes.png" alt="Skeleton previews of Light, Zen, Coffee, Study, Forest, Retro, Dark, Midnight, and Aurora">
</picture>

<sub>Screenshots use the fictional [demo library](docs/sample-data/nook-demo-library.json).</sub>

## Quick start

**Use it online:** open the [live demo](https://nook-weld.vercel.app). Your
notes are still stored only in your own browser.

**Run it locally:** clone the repository and serve it on localhost.

```bash
git clone https://github.com/raynguyen148/nook.git
cd nook
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8000>. There is no build step or package
installation. You can also open `index.html` directly from disk; offline
caching and app installation require HTTPS or localhost.

> [!NOTE]
> Each browser profile and site address (`file://`, `localhost`, a hosted
> domain) has its own separate library. Use a JSON backup to move notes between
> them.

## Your data

Nook stores notes, local images, and saved history in IndexedDB in the current
browser profile. UI preferences and unfinished drafts use localStorage. Notes
do not sync between devices.

> [!IMPORTANT]
> **Browser storage is not a backup.** Clearing site data deletes your notes.
> Export a JSON backup regularly from **Settings → Data**. Backups include your
> library, images, and saved history, but not unfinished drafts, and they are
> not encrypted by Nook.

See [Backup, restore, and demo data](docs/user-guide.md#backup-restore-and-demo-data)
for moving or recovering a library. Merge flags differences in saved history
even when the current notes match.

## Browser support

Nook runs on modern browsers that provide IndexedDB, the native `<dialog>`
element, and localStorage. BroadcastChannel, the Storage API, and Service
Workers are used when available and are optional. See
[Browser support](docs/user-guide.md#browser-support) for details.

## Tech stack

- **UI:** vanilla HTML, CSS, and JavaScript loaded as classic scripts — no
  framework, bundler, or `package.json`.
- **Storage:** IndexedDB behind a single validated storage API, with explicit
  schema migrations and backward-compatible backups.
- **Rendering:** an in-house Markdown-to-DOM renderer that never uses
  `innerHTML` for note content.
- **Offline:** a versioned Service Worker cache and a web app manifest.
- **Testing:** Node's built-in `node:test` for regression tests, plus optional
  Playwright scripts for browser QA.

```text
index.html            App shell and script loading order
css/                  Ordered style layers and themes
js/storage.js         IndexedDB, validation, migrations, backup import/export
js/markdown.js        Safe Markdown renderer
js/app/               Feature modules (editor, library, search, sync, …)
sw.js                 Offline asset cache
tests/                Node regression tests and browser harnesses
scripts/              QA and maintenance scripts
docs/                 User guide, architecture, and development docs
```

## Development

```bash
node --test tests/*.test.js
```

- [Development guide](docs/development.md) — setup, checks, and browser QA.
- [Architecture](docs/architecture.md) — storage, modules, and rendering.
- [Agent guide](docs/agent-guide.md) — repository conventions and change workflow.

## Contributing

Bug reports are welcome in [Issues](https://github.com/raynguyen148/nook/issues).
Nook follows a focused personal workflow, so major feature additions and large
pull requests are generally outside its scope.

## License

Released into the public domain under the [Unlicense](LICENSE).
