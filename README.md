# Nook

An offline-first Markdown workspace for personal notes.

Write, organize, and revisit your notes in a quiet browser workspace. Your
library stays on your device, with no account, cloud sync, or analytics.

[Get started](#quick-start) · [User guide](docs/user-guide.md) · [Development](docs/development.md)

![Nook's Light theme with a searchable library of sample notes](docs/screenshots/readme-library.jpg)

## Features

- **Markdown with live preview.** Write in plain text, add local images, and
  read alongside your source in Split view.
- **A searchable library.** Organize with note types, tags, and pins. Find notes
  with full-text search and filters.
- **Room for context.** Keep two notes open side by side, use reusable
  templates, and return to a Daily note.
- **History and portability.** Revisit saved versions, recover interrupted
  drafts, and move your library with JSON backups or export individual notes
  as Markdown.

<details>
<summary>See the Markdown workspace</summary>

Write and preview side by side in Split view, shown here in Midnight.

![A sample code review checklist open in Nook's Markdown editor and live preview](docs/screenshots/readme-workspace.jpg)

</details>

## Themes

Nine themes, plus Auto to follow your system.

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/screenshots/readme-themes-mobile-dark.png">
  <source media="(max-width: 600px)" srcset="docs/screenshots/readme-themes-mobile.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/readme-themes-dark.png">
  <img src="docs/screenshots/readme-themes.png" alt="Skeleton previews of Light, Zen, Coffee, Study, Forest, Retro, Dark, Midnight, and Aurora">
</picture>

Screenshots use the fictional [demo library](docs/sample-data/nook-demo-library.json).

## Quick start

Clone the repository and serve it locally:

```bash
git clone https://github.com/raynguyen148/nook.git
cd nook
python3 -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000> in a modern browser. There is no build step or
package installation.

You can also open `index.html` directly. Hosted offline access and app
installation require HTTPS or localhost; see the [user guide](docs/user-guide.md#offline-access-and-storage-health).

## Local data and privacy

Notes and images are stored in your browser using IndexedDB. Each browser
profile and site address has its own library; notes do not sync automatically.

**Keep a backup.** Clearing site data deletes your notes. Export a JSON backup
from **Settings → Data** to preserve your library, images, and saved history.
Unfinished drafts are excluded. Backups are not encrypted by Nook.

See [backup and restore](docs/user-guide.md#backup-restore-and-demo-data) for
moving or recovering a library.

## Development

Built with vanilla HTML, CSS, and JavaScript, with no runtime dependencies.

- [Development guide](docs/development.md) — setup, checks, and browser QA.
- [Architecture](docs/architecture.md) — storage, modules, and rendering.
- [Agent guide](docs/agent-guide.md) — repository conventions and change workflow.

Bug reports are welcome in [Issues](https://github.com/raynguyen148/nook/issues).
Nook follows a focused personal workflow; major feature additions and large
pull requests are generally outside its scope.

## License

[Unlicense](LICENSE).
