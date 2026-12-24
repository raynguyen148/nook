# Nook architecture

Nook is a dependency-free, offline-first static application. It keeps note
content in the current browser's IndexedDB and keeps UI preferences and
unfinished editor recovery records in localStorage. There is no backend,
account, sync service, analytics, CDN, hosted font, bundler, or framework.

The product boundary is intentionally local:

- `file://` remains a supported way to open the app.
- HTTPS and localhost may add a Service Worker cache for app resources, but the
  Service Worker never owns note data.
- Application modules use the frozen `globalThis.PersonalNotesStorage` API;
  normal UI code does not open IndexedDB directly.
- JSON backup is the portability and recovery boundary. Browser persistence and
  Service Worker caching are not backups.

## Bootstrap and classic-script registry

`index.html` loads the registry and theme catalogue in the head before first
paint, then loads storage, Markdown, and classic feature scripts in the body. `js/app/runtime.js` creates the temporary registry at
`Symbol.for("nook.app.modules")`. Each application file registers one named
installer; the runtime initializes installers only after all required names are
present.

The installer order is explicit and is the dependency contract:

```text
theme-config
→ elements
→ core
→ local-state
→ search
→ preferences
→ feedback
→ editor-session
→ pane-controller
→ attachments
→ note-actions
→ library-sidebar
→ library
→ workspace
→ workspace-resize
→ clipboard
→ side-note
→ note-pickers
→ split-scroll
→ split-resize
→ formatting
→ editor
→ note-switcher
→ split-selection
→ history
→ organize
→ sync
→ offline
→ mobile
→ recovery
→ data-import
→ productivity
→ bulk-actions
→ onboarding
→ events
```

The order of feature `<script>` tags does not replace this contract. The
runtime rejects unknown or duplicate registrations, conflicting API owners,
and reports missing modules
without touching IndexedDB. `events.js` freezes the assembled application API,
removes the temporary registry, and runs bootstrap; bootstrap then initializes
storage and refreshes the first library view before enabling the app.

This is a classic-script registry, not an ES Module graph. Keep the app
openable from a static file or server: do not introduce `type="module"`, a
bundler, a package install, or a remote runtime dependency without an explicit
product decision.

## Module ownership

| Module | Owns |
| --- | --- |
| `js/storage.js` | IndexedDB v4, binary images, validation, migrations, revisioned note CRUD, history, Trash lifecycle, and backup parsing/import/export |
| `js/markdown.js` | Safe Markdown-to-DOM rendering and plain-text conversion; no external parser or network asset loading |
| `js/app/elements.js` | Cached DOM references |
| `js/app/core.js` | Shared application state, constants, stored preferences, and pure UI helpers |
| `js/app/local-state.js` | Legacy recovery compatibility and backup health |
| `js/app/search.js` | Search indexing/highlighting, filter primitives, ordering, and query scheduling |
| `js/app/library-sidebar.js` | Sidebar filters, metadata badges, and card tag fitting |
| `js/app/workspace.js` | Primary note preview, detail workspace, and shared primary/Side note surface animation policy; glass transitions keep opacity stable so backdrop blur remains continuous |
| `js/app/clipboard.js` | Raw-Markdown copy and transient copy feedback |
| `js/app/attachments.js` | Local image paste/picker, safe preview hydration, resize, progress/errors, and cleanup UI |
| `js/app/note-pickers.js` | Shared type/tag picker components and both panes’ picker rendering |
| `js/app/formatting.js` | Markdown editing operations and mobile formatting scroll cues |
| `js/app/split-scroll.js` | Split preview rendering and scroll mapping/synchronization |
| `js/app/theme-config.js` | Theme catalogue and normalized background/glass preference for startup and runtime |
| `js/app/pane-controller.js` | Shared pane session, save, conflict, and recovery lifecycle |
| `js/app/onboarding.js` | Dismissible local-data introduction and explicit ordinary guide-note creation |
| `js/app/preferences.js` | Theme, background/glass, layout, sidebar, responsive controls, and preference persistence |
| `js/app/feedback.js` | Toasts, confirmation dialogs, focus restoration, and shared pane save-status presentation |
| `js/app/editor-session.js` | DOM-independent editor state machines, save sequencing, CAS inputs, conflict state, and per-session draft recovery |
| `js/app/note-actions.js` | Pin, move-to-Trash with Undo, restore, permanent-delete, and empty-Trash mutations shared by cards and editor surfaces |
| `js/app/library.js` | Library cards, pagination, Trash presentation, and sort controls |
| `css/note-card-actions.css` | Persistent More/pin controls, shared action popovers, and tag/timestamp footers across library layouts and both note pickers |
| `js/app/side-note.js` | Side note navigation, DOM/editor adapter, and autosave presentation |
| `js/app/workspace-resize.js` | Measured single-note width, bounded Side note ratio, pointer/keyboard resize, and browser-local size preferences |
| `js/app/split-resize.js` | Independent Markdown/Preview column ratios, bounded pointer/keyboard resizing, cancellation and scroll-map refresh |
| `js/app/note-switcher.js` | Shared note picker rendering, per-pane browsing state, cancellation, and guarded note switching |
| `js/app/editor.js` | Primary DOM/editor adapter, validation, modes, autosave, and safe draft hydration |
| `js/app/split-selection.js` | Split-mode source/preview selection mapping and highlight lifecycle |
| `js/app/history.js` | Version-history list, safe preview, restore confirmation, and history-dialog focus behavior |
| `js/app/organize.js` | Type/tag management, export UI, delete-all flow, and library refresh orchestration |
| `js/app/sync.js` | Optional same-origin `BroadcastChannel` notifications and guarded external refreshes |
| `js/app/offline.js` | Optional quota/persistence reporting and explicit hosted Service Worker update flow |
| `js/app/mobile.js` | Responsive control placement, mobile dialogs/navigation, viewport geometry, and Back-button guards |
| `js/app/recovery.js` | All-tab draft enumeration, preview/copy/export/recover/discard, source cleanup, and best-effort tab presence |
| `js/app/data-import.js` | File reading limits, Markdown batches, merge preview, and explicit backup replacement |
| `js/app/productivity.js` | Quick actions, async navigation guards, template/Daily-note UI, and shared workflow dialogs |
| `js/app/bulk-actions.js` | Selection across pages/filters, atomic batch UI, and selection export |
| `js/app/events.js` | Event binding, startup sequencing, and startup error handling |
| `sw.js` | Versioned cache of local app assets only; never reads or writes note records |

Cross-module calls are late-bound through the runtime API where necessary for
cycles. A module cannot replace an API export owned by another installer. Keep
private functions local, declare direct dependencies at the installer boundary,
and use a late-bound call only when a later installer owns the function.

`pane-controller.js` owns session replacement, draft synchronization, save
serialization, conflict choices, stale completion guards, and recovery context.
Primary and Side note adapters read their DOM and present status; they still
own validation, autosave timing, and rendering after a commit. `editor-session.js`
remains the DOM-independent state machine and storage comparison boundary.

`contracts.d.ts` defines these interfaces. `jsconfig.json` enables strict
development checking for the controller and theme catalogue only; it emits no
JavaScript and introduces no runtime tooling. Grow this checked boundary as
individual modules are changed, rather than treating the rest of the app as
already type-checked.

UI state stays separate from persisted records; after a storage
mutation, the library is refreshed instead of guessing derived counts.

## IndexedDB and stored-data contract

`js/storage.js` opens database `personal-notes` at version `4`. The stores
are:

| Store | Key/index | Purpose |
| --- | --- | --- |
| `notes` | keyPath `id` | Current note records |
| `types` | keyPath `id`, unique `by-normalized-name` | Note types |
| `tags` | keyPath `id`, unique `by-normalized-name` | Reusable tags |
| `noteVersions` | keyPath `id`, index `by-note-id` | Archived committed snapshots |
| `attachments` | keyPath `id` | Binary local images, MIME type, file name, and paste protection lease |
| `meta` | keyPath `key` | Bootstrap and mutation metadata |

The v3 upgrade creates `noteVersions` and normalizes every existing note with a
positive integer `revision`; old v1/v2 notes begin at revision `1`. The
migration does not clear or recreate the database. A missing history store or
index is created in the upgrade transaction.

The v4 upgrade adds `attachments` without changing existing notes. Each record
holds a `Uint8Array`, validated MIME type, name, creation time, and short paste
lease. SHA-256 IDs deduplicate identical files where Web Crypto is available;
the fallback uses unique IDs. Blobs and object URLs are created only for active
previews, shared across panes and released when the last preview drops them.
The ordinary library snapshot does not read image bytes. Metadata tracks the
50 MB image budget, with 10 MB per image and a UI decode limit of 24 megapixels.

`attachments.js` owns paste/file selection, inline progress/errors, image URL
lifetime, resize handles, and cleanup review. All app Markdown surfaces call
its `api.renderMarkdown()` wrapper. The renderer creates inert placeholders
only for exact `nook-asset:` destinations. Image resolution never accepts URLs
from Markdown. Display width uses a bounded Markdown title (`"width=320"`),
preserving the note model and per-occurrence history. Resizing verifies the
editor session and captured source before changing the mapped source block.
Image insertion uses the shared formatting helper's native `insertText` command
to preserve Undo/Redo, with `setRangeText` as the compatibility fallback. It
dispatches synthetic input only when native insertion did not already emit it.
Active resize cancellation owns Escape before workspace navigation, and focus
restoration waits for the same image's replacement handle to load.
Pending insertions have a pane/session-bound preview skeleton near the captured
source position. It is rebuilt after preview renders and removed on completion,
failure, or session replacement, without inserting temporary Markdown or IDs.

SVG passes a strict XML/element/URL/CSS validation boundary on paste and import.
No script, event handler, entity, processing instruction, animation, embedded
document/image, or external resource is accepted. Validated SVG is displayed
only through `<img src="blob:…">`, never inline DOM, object, or iframe.

Unused-image review and deletion share the full read-write transaction scope
with notes and image writes. Deletion is restricted to reviewed IDs and checks
current notes (including Trash), all retained history, current pane drafts,
all-tab localStorage recovery, and unexpired IndexedDB draft-image pins again.
New insertions have a five-minute grace lease. Draft pins update only when the
reference set changes or hourly, expire with the 30-day recovery window, and
compare timestamps to avoid clearing newer references. They protect image
bytes even if localStorage cannot write; unreadable recovery blocks cleanup.

Current note fields are:

```text
id, title, typeId, tagIds, content, createdAt, updatedAt,
isPinned, deletedAt, revision
```

`title` is limited to 160 characters, type/tag names to 48 characters, and raw
Markdown content to 50,000 characters. The storage layer owns normalization,
validation, line-ending normalization, and reference checks.

### Revisioned save and history invariants

`PersonalNotesStorage.saveNote(input)` accepts an optional
`input.expectedRevision` for an existing note. The targeted read and revision
comparison happen in the same IndexedDB read-write transaction as the note and
history writes:

1. Read the current note, selected type/tags, and that note's history.
2. Compare `expectedRevision` and optional `expectedSnapshot` editor fields when supplied.
3. Return `NOTE_CONFLICT` with `latestNote` on a mismatch; write nothing.
4. Return the current note unchanged for a semantic no-op.
5. For an actual mutation, archive the current snapshot, trim history, and
   write the next integer revision atomically.

New notes start at revision `1`. A no-op does not change revision, timestamps,
or history. Title, content, type, and tag changes use the editor-save path;
pin and Trash state changes also archive and increment when they change the
stored note. Catalog operations that reassign or remove a note's type/tag
reference archive the affected notes as well. Timestamps are metadata, not
concurrency tokens.

The last valid revision is `Number.MAX_SAFE_INTEGER`. It can be imported
and exported. A mutation that would exceed it fails before archiving and
aborts the whole transaction, including any earlier writes in a batch.

History records use a derived id of `<noteId>::<revision>` and retain the
committed note fields plus `archivedAt`. Retention is the newest 50 records and
at most 5 MiB of UTF-8 content per note. `listNoteVersions`,
`getNoteVersion`, and `restoreNoteVersion` expose the read/restore contract.
Restore archives the current record first, then creates a new current revision;
it never silently removes the only current copy. A historical snapshot referring
to a deleted type or tag can remain in a backup, but restore rejects it until
its references are valid again.

The UI reaches this contract only through the frozen
`globalThis.PersonalNotesStorage` object. Useful additions to that namespace
must preserve static/file mode, old callers, and the no-reset migration rule.

## Editor sessions, recovery, and conflicts

`js/app/editor-session.js` supplies the same state machine to the primary
editor and the Side note. A session has a pane identity, session id, note id,
base revision, committed snapshot, current draft, draft/save sequences, phase,
and conflict payload. Its save boundary is sequence-aware: a slow, rejected,
or stale result cannot mutate a disposed or replaced session, nor overwrite
text typed while an earlier save was in flight.

The primary and Side note sessions are independent. Each recovery record is
keyed by tab, pane, and session under the
`nook:editor-draft:v2:` localStorage prefix. One per-tab identity is kept in
sessionStorage so the primary and Side note share the tab boundary across a
reload without claiming another open tab's records. Records contain the
pane/session identity, draft fields, `baseRevision`, committed snapshot,
conflict flag, recovery-source references, and a saved timestamp;
malformed or older-than-30-day records are pruned.
After a localStorage write failure the tab keeps the v2 record in memory
and attempts a sessionStorage copy. The pane and Recovery Center mark it
temporary. The newest timestamp wins when both copies exist. A temporary
record guards page exit and hosted updates until saved or discarded. Disposing a session
preserves a dirty draft for recovery; explicit discard removes only that
session's record. The optional fields extend the existing v2 recovery record;
older records still parse, but a recovered existing note without a known base
snapshot requires explicit conflict resolution. Source timestamps advance
monotonically. Source cleanup compares the captured timestamp so a newer draft
in another tab is never removed by completing an older recovery.

The Recovery Center enumerates all tabs/panes, hides only unchanged source
records represented by a recovered copy, and uses local presence heartbeats
as a best-effort indication of sessions still open. Recovery opens in the
primary editor without scheduling an immediate autosave. Missing/trashed
originals become new drafts. Export retains the draft; save/explicit discard
clears only unchanged source records. Empty new editors with no title, content,
or tags do not create recovery records.

When a newer note revision arrives from another tab or a CAS save returns
`NOTE_CONFLICT`, the session keeps the local draft and exposes three explicit
paths: keep editing, view the latest committed note, or keep mine by rebasing
against the latest revision and retrying. If the saved note was deleted, the
latest view is unavailable and keeping the draft saves it as a new note.
External refreshes compare both revision and fields, including equal/lower
revisions after an import, and never replace a dirty draft. Backup replacement and delete-all flows require active dirty drafts to be
saved or closed first; recovery drafts are not included in backups.

Delete all captures persistent and tab-local draft copies when the dialog
opens. A synchronous check in the reset transaction rejects changed copies
or known live drafts. After commit, cleanup rechecks the reviewed copies.
Web Storage and IndexedDB cannot commit atomically. A late change can leave
drafts behind after the library and its images have already been deleted.
Other tabs' memory-only and session-only copies are outside this check.

Trash, Pin and Restore compare the displayed revision and note fields
inside the write transaction. Undo uses the record returned by Trash.
Selection export validates the captured notes against the same read snapshot
used for serialization. History and images come from that read snapshot.

In the detail workspace, pointer/focus determines the active pane. Mode,
formatting, and save shortcuts target the focused/active pane. Both panes have
their own autosave timer, conflict path, recovery record, and version-history
action. The history controller blocks restore while either relevant draft is
dirty, previews committed Markdown through `NookMarkdown`, and archives the
current note before confirming restore.

The shared note switcher hides a pane's reader without disposing its session.
It pauses pending autosave, keeps independent search/sort/layout/scroll state
for each picker, and excludes notes already open in either pane. Cancellation
restores the existing DOM and scroll positions, resuming a previously scheduled
autosave. Selection waits for that pane's adapter to finish a protected save
before replacing its session. Sequence and session checks prevent a canceled or
closed picker from navigating after a late save; save failures and unresolved
conflicts return to the retained draft. The other pane's session is untouched.

## Backup contract

`buildExport()` emits:

```json
{
  "format": "personal-notes-backup",
  "schemaVersion": 4,
  "exportedAt": "...",
  "data": {
    "noteTypes": [],
    "tags": [],
    "notes": [],
    "noteVersions": [],
    "attachments": []
  }
}
```

The parser accepts schema versions 1, 2, 3, and 4, the older `data.types` name,
and the legacy `interviewQuestions`/`protoblocNotes` shape. Missing revision
fields in older backups normalize to revision `1`; older backups begin with no
history. v3 history is normalized, bounded, and checked against current notes
before import.

Replacement has two boundaries:

1. `inspectBackup()` parses and validates the complete candidate and returns
   counts, including saved history versions. It does not change the library.
2. `importBackup()` replaces notes, types, tags, history, and metadata in one
   IndexedDB transaction after validation completes. A validation or transaction
   failure leaves the previous library intact.

Permanent note deletion, type/tag deletion, Empty Trash, Replace library,
and Delete all data capture the
displayed library's mutation ID when opening the dialog. Refreshing in the
background does not advance that confirmation. The write transaction reads
the ID again before applying changes. Any intervening library commit requires
a new confirmation, including imports that reuse note IDs and revisions.
History restore instead rereads the reviewed version after confirmation and
rejects it if anything differs, so this tab's own autosave does not cancel it.
The mutation ID taken before that check covers any later commit.

`inspectBackupMerge()` computes additions and per-note statuses without writes.
`mergeBackup()` performs that plan inside one transaction, optionally rejecting
a stale preview using the unique library mutation ID in `meta`. Type/tag names
are matched after normalization; colliding IDs for different names are remapped.
For matching note IDs and current fields, every incoming revision must match
the local archived fields and timestamps after catalog and image remapping.
Extra local revisions are preserved. Preview and commit both load history
when the backup includes versions, images, tags or non-default types. IDs
referenced by local history stay reserved even after catalog deletion.
History-only differences use
the same conflict policy as current edits. Differing records are
either skipped or copied with a new ID and remapped history. Merge never changes
an existing note. Historical references to deleted catalogs remain missing
rather than accidentally binding to a different local record.

`inspectMarkdownFiles()` validates file names and source against the existing
title/content limits; `importMarkdownFiles()` validates all inputs and catalog
references before adding a complete batch atomically. UI file limits are
100 MiB per JSON backup, or 100 Markdown files/10 MB per batch/200 KB per file.
Manual creation and imports enforce the parser's 10,000-record limit per
collection in the write transaction. `buildExportFile()` validates the envelope,
retained version count and exact UTF-8 Blob size for full and selection downloads.
`buildExport({ noteIds })` filters notes/history for selection downloads while
retaining the catalog and the schema v4 envelope. For legacy libraries already
above the tag limit, selection export includes only tags used by selected
notes and their retained history. Legacy conversion checks the distinct tag
count before any replacement. Only images referenced by
selected notes/history are included, encoded as Base64 at the backup boundary.
Image payloads and reference completeness are validated before writes. Merge
and replacement remap conflicting image IDs in note/history Markdown without
overwriting existing images. Both paths recheck content lengths and history
byte limits after remapping. An identical note in Merge can recover missing
image payloads referenced by its current or archived local content without
writing a note or a version. Duplicate image IDs invalidate the entire import.
Replacement keeps incoming images, local images matching missing references in
incoming notes or history, and images protected by recovery records, draft
pins, or recent-insertion leases. A missing payload cannot be compared with
local bytes. Both the preview and final confirmation explain this limitation.
It deletes the other prior images in the replacement transaction and validates
the combined retained/incoming image budget before writes. Reset clears images and
pins together with the rest of the library. Older backups contain no images.
Already missing references (including source-only Markdown imports) are listed
explicitly in `data.missingAttachments`; their source can still round-trip.
Undeclared missing payloads in a v4 backup fail validation.

The UI confirmation describes the replacement and explicitly says recovery
drafts are not in the file. Export creates a Blob and requests a browser
download; that request is not proof that a file was written, so the user must
confirm the download before deleting local data. JSON backups are plain text and
are not encrypted.

## Templates, Daily notes, and batch changes

Custom templates are ordinary notes tagged `template`, created through
`createTemplateNote()` atomically with their tag. Template use expands local
date/time placeholders into a new draft and removes only that marker tag.
`getOrCreateDailyNote()` uses `note-daily-YYYY-MM-DD` as its stable note ID;
concurrent calls return the same note and renaming it does not change its date
identity. An existing trashed Daily note requires an explicit restore. No
IndexedDB version or backup schema changes are needed.

The toolbar captures the selection before opening its confirmation dialog.
Background refreshes cannot reduce the set submitted for validation.
`updateNotesBatch()` reads every selected note/history and selected catalog in
the shared read-write transaction. It validates all captured revisions/fields
before queuing mutations, then archives changed records through the existing
history path. A stale/missing note or catalog aborts the complete batch. The UI
keeps a map of captured snapshots across filters/pages and clears selection
when changing collection. The selection UI offers JSON export, Trash, and
Restore on desktop only. At 820px and below, selection controls and its command
entry are hidden; captured selections survive resize and reappear on desktop.
Type/tag changes use the individual note editor. Selection export
does not claim a full backup.

## Markdown safety

`NookMarkdown` stores raw Markdown unchanged and renders through DOM
construction (`textContent`, created elements, and allowlisted attributes),
not `innerHTML`. Raw HTML remains inert text except for the explicit
`<details>`/`<summary>` block syntax. Images become accessible alt text
instead of loading remote assets. Links allow safe HTTP(S), `mailto`, `tel`,
and relative destinations; unsafe schemes remain text. Rendered `mailto` links
act as copy controls: activating one copies its address and shows brief
feedback without launching a mail app.

Rendering has explicit safety bounds:

- more than 5,000 source lines renders as an inert `<pre>` fallback;
- block or inline nesting deeper than 24 levels renders the original source in
  the same fallback;
- a parser `RangeError` also falls back rather than allowing a partial render.

Footnote definitions are collected per render call. References and back-links
are numbered within that render, and generated ids include a render-specific
scope (plus an optional caller prefix). A preview in one pane therefore cannot
link to a footnote element in another pane or an older render.

## Offline access, quota, and update semantics

`js/app/offline.js` is capability-driven. It uses
`navigator.storage.estimate()` and `navigator.storage.persisted()` when
available to report approximate usage, quota, and persistence state. It offers
`navigator.storage.persist()` as a best-effort request; a denial or unsupported
API is reported without changing notes. Persistent storage may reduce eviction
risk but is not guaranteed and is never a replacement for an external JSON
backup.

`sw.js` is registered only for HTTPS, `localhost`, or `127.0.0.1`. It
pre-caches the local app shell/assets under a content-fingerprinted cache, serves
same-origin cached assets first, and never intercepts note data as a remote
service. `node scripts/update-service-worker-cache.cjs` hashes every manifest
entry plus the normalized worker source. Installation requests use
`cache: "reload"` so an older HTTP cache cannot seed the new versioned cache;
`tests/service-worker.test.js` fails when a referenced runtime asset is missing
or the fingerprint is stale.
`file://` skips registration and continues to use the static scripts and
browser-local storage directly.

An updated worker waits until the user selects **Apply update**. The UI refuses
to activate it while either pane has a dirty draft. If activation occurs while
a draft is dirty through another path, the controller avoids an automatic
reload and tells the user to reload after saving/preserving the draft. There is
no forced reload during active editing.

## CSS ownership

`css/app.css` is the shared ordered cascade manifest. Foundations and shared
components load first; feature rules and accessibility follow. `index.html`
then loads exactly one active theme stylesheet and the focused layers below,
so inactive theme stylesheets are not parsed or added to the live cascade.

- `base.css`: reset, tokens, shell, and primitives.
- `note-components.css`, `dialogs.css`, `management.css`, `markdown.css`:
  reusable surfaces and rendered content.
- `library.css`, `organize.css`, `note-detail.css`: feature layout.
- `interactions.css`: shared interactive states and motion.
- `responsive.css`: cross-feature responsive behavior.
- `accessibility.css`: focus, reduced-motion, and forced-colors behavior.
- `themes/*.css`: one active theme's tokens and intentional structural overrides.
- `mobile.css`: responsive geometry loaded after the active theme.
- `note-typography.css` and `workflows.css`: focused detail typography and
  theme-aware productivity surfaces, loaded after mobile geometry.
- `appearance.css`: optional fixed theme artwork and glass films, loaded last.
  The canonical SVGs in `images/nature/` are also encoded in CSS for
  `file://` compatibility; the appearance tests keep those copies in sync.
  Main scenes use alpha masks tinted by each theme. Coffee (steaming cup),
  Retro (vintage keyboard), and Zen (ensō above stacked stones) have
  separate sidebar artwork: simple filled silhouettes using the same tinted
  alpha-mask treatment as other themes. These absolute background layers add
  no layout height or scrolling space and contain no outlines or shading.
  All source SVGs are cached with the app for hosted offline use.
  Films live on pseudo-elements so fixed UI controls retain their viewport
  positioning. On desktop with glass enabled, `sidebar__scroll` owns navigation
  scrolling while the sidebar shell and its full-height film remain stationary;
  tag fitting accounts for either scroll owner. Without glass and on mobile,
  the wrapper uses `display: contents` to preserve the existing layout.
  `node scripts/test-appearance-sidebar.cjs` is optional isolated Chrome QA for
  this scroll/film boundary across all seven themes. It requires existing local
  Playwright, accepts `NOOK_PLAYWRIGHT_MODULE` and `NOOK_SCREENSHOT_DIR`, and uses
  synthetic notes on an ephemeral localhost origin.
  Cards use translucent state-aware surfaces over one shared library
  blur film (transparent on mobile to preserve the borderless layout). Each note
  pane uses its own film across Preview/Edit/Split; the scene stays visible when
  detail opens. Reading/editing backgrounds, pane headers/footers and formatting
  bars are cleared to share that film without stacking additional opacity. Menus,
  dialog controls, and Markdown code/callout backgrounds retain their surfaces.

The `nook:glass` preference defaults off and stores only an enabled flag, an
integer transparency from 10–50 (older values below 10 normalize to 10), and a
`frost` level of `clear`, `soft` (default), or `frosted`. Records without `frost`,
or with an unknown value, normalize to `soft`, so older preferences keep working.
`theme-config.js` mirrors the level to `html[data-glass-frost]` before first
paint; `appearance.css` maps it to blur, saturation, haze, and grain variables
only, never to the readability tint floors.
Each theme's Ambient artwork is one inline SVG built the same way: a gradient base, three
overlapping folds with a lit crest edge, satin sheen bands, two fans of hairline threads
(`<use>` copies of a crest path), a halo of rings around the light source (no dots, which read as stray pixels), and a
vignette. Palettes are per theme. CSS caps its opacity at 72% and puts no `filter` on the
full-viewport layers (they would re-rasterize at device resolution), so the hairlines survive
in the gutters while the frost films diffuse the rest;
Nature keeps its original mask and strength behavior. Shared material tokens
define faint directional reflections, hairline inset highlights, and elevation (no blurred
inner glow, which read as smudge); grain and haze belong to Frosted only;
the lit rim sits on each decorative film rather than its host, since a host's
own shadow paints beneath the film. Dark themes reduce reflection brightness
and use a lighter haze. The frost filter is `blur() saturate()` only; each film's blur radius
is the main GPU cost because the library film moves over the fixed art while the page scrolls,
so the defaults are 5px (Clear), 14px (Soft), and 26px (Frosted, 20px on phones). Library tint ranges from 64–32% and card
tint from 66–53% (`applyGlass` writes `78 − 1.4t` and `78 − 1.2t`; the CSS floors are 32% and
53%), so the colour behind them shows at the default setting. Reading panes keep an 84% floor
and dialog panes 88%. Mobile cards have no panel behind them and keep a 72% floor; pinned cards
use 94%. Sidebar tint ranges from 95–75%.
Ambient glass also adds a static `body::after` layer of three soft glows, coloured by
`--glass-orb-a/b/c` (explicit palettes in Light, Midnight, and Aurora, derived from the accent for the
other themes). Its opacity follows `--glass-reveal` and Nature scenery does not use it. The
artwork, glows, and tints were audited together: render the theme's SVG, blur it like the
film, add the glows, then the panel and card tints, and measure card text over the whole
library area, without crediting the gloss. Every theme stays at 4.5:1 or better at transparency
10, 30, and 50 and at 5, 14, and 26px blur (lowest 4.62:1); keep new palettes there.
Secondary sidebar and card labels use stronger theme-aware ink; library titles,
descriptions and result counts use the strong text role over their shared film.
The desktop workbench and pinned controls use decorative glass films without
filtering their fixed-menu ancestors. The workbench stacking context stays above
the library while its controls are pinned. Quick actions and Settings use a
stationary reading film on their dialog pseudo-element, with transparent header/footer
chrome. Settings' fixed mobile navigation retains its separate background and
backdrop blur to obscure panel content scrolling behind it; native top-layer
placement and picker containing blocks stay intact.
These two glass dialogs do not fade: ancestor
opacity below 1 creates a backdrop root that prevents the child film from
sampling the page until the entrance finishes. Normal opaque-dialog motion is
unchanged; Settings' inner panel transitions remain independent of the film.
Solid controls and code/callout surfaces remain.
The theme catalogue applies it before paint;
preferences owns the controls and persistence, and storage events synchronize
tabs. Unsupported filters/color mixing, reduced transparency, and forced colors
keep the normal appearance. It does not change note records or backup formats.

Keep selectors in their owning layer, reuse existing semantic tokens, and
preserve the manifest order when moving rules. Tag resting colors use
`--tag-chip-border/text/surface`; menu roles use `--picker-menu-border/surface/shadow`
and `--tag-menu-border/surface/shadow`. Default fallbacks stay in the component
owner. Coffee, Forest, Dark, and Midnight supply palette values rather than
repeating the same color selectors. `management.css` owns common type/color
menu geometry; the component rules retain only their differences. Retro and
Zen keep their intentional typography, shapes, and state overrides. Aurora
ends its theme file with a signature layer (aurora glow backdrop,
gradient wordmark, primary buttons, pinned crest, and card hover edge) with
reduced-motion and forced-colors fallbacks. This is
a focused consolidation, not a claim that every historic theme override has
been removed.

Do not mix storage, editor
session, or Service Worker behavior into CSS changes.

## Workspace and first-use UI state

`workspace-resize.js` measures the actual content track, excluding the sidebar
and outer gutters. An invisible CSS sizing guide preserves the former single
note width (including its normal/collapsed-sidebar cap and responsive insets).
Single-note expansion runs from -1 to 1: 0 is this default width, positive
values are a fraction of the room up to the full track, and negative values are
a fraction of the room down to the 600px floor. Values saved before narrowing
existed keep their meaning. Below 740px the workspace gets `is-compact`, which
reduces the mode buttons to icons so the command bar stays on one row. Side note uses a separate ratio clamped to 30–70% and a 400px pane
floor (560px in Split). When the usable width is below the sum of both pane
floors, each gets half the track and resizing is disabled. Mode changes update
these bounds immediately. CSS owns the layout; measured custom
properties are its only runtime geometry input. A ResizeObserver tracks shell
and sizing-guide changes, including sidebar transitions. Pane changes, blur,
pointer cancellation, and Escape cancel active drags. Width changes refresh
editor heights, formatting overflow cues, and both Split scroll maps without
saving or replacing drafts. `css/workspace-resize.css` loads after mobile and
the focused styles. Preferences use `nook:note-detail-expansion` and
`nook:note-detail-ratio` in localStorage; no data schema or backup changes.

`split-resize.js` owns the internal Markdown/Preview separator in both panes.
It measures the content grid minus its gap, bounds each column to at least
220px and 25% where possible, and locks narrow grids at 50–50. Pointer moves
are coalesced per animation frame; completed drags and keyboard changes persist
independent `nook:split-ratio:primary` and `nook:split-ratio:secondary` preferences.
Escape, pointer cancellation/lost capture, blur, mode or viewport changes cancel
an active drag. Column changes rebuild the existing Split scroll map; selection
overlays retain their existing ResizeObserver lifecycle. The separator has
keyboard controls and live ARIA values; `css/split-resize.css` hides it at 820px
and below. No note data or editor save state is changed by resizing.

Side note temporarily collapses the sidebar at 960–1200px. The automatic state
is never persisted. Closing the pane or widening the viewport restores the
saved preference; an explicit sidebar toggle while the pane is open remains
user intent. Dirty close continues through the existing guarded save flow.
The primary footer says **Save & return** and both panes use Saved, Saving,
Unsaved changes, and Save failed status wording.
`feedback.renderNoteSaveStatus()` owns their labels, descriptions, icons, and
state classes. Each pane retains its own save policy and lifecycle. Side note
keeps an empty title in the draft, pauses autosave while required fields are
invalid, and focuses an inline error on explicit save. After a save refresh,
it rechecks session dirtiness before normalizing controls so newer typing
remains available for the next autosave.

Catalog forms expose `aria-busy` and disable their controls during a mutation.
Edit operations use a kind/id key across search-driven form replacement, and
pending callbacks clear only the captured edit. Transient management drafts
remain in UI state across refreshes; they do not change the storage contract.

On mobile, the formatting track scrolls separately from its visible More/back
controls. Overflow cues update after layout changes and disappear at either
end. Settings row Delete actions are disclosed in a More menu and keep the
existing confirmation and storage behavior.

The first-use card explains browser-local persistence and JSON portability.
Its dismissal is a localStorage preference. Existing libraries are marked as
seen; merely opening Nook creates no note. **Add a guide note** is an explicit
storage action that creates an ordinary note through PersonalNotesStorage.
It can be edited, trashed, and backed up normally.

## Validation and evidence boundaries

Static checks are separate from browser checks:

```bash
node --check js/storage.js
node --check js/markdown.js
for file in js/app/*.js; do node --check "$file"; done
node --test tests/*.test.js
git diff --check
```

The IndexedDB contract harness is
`tests/browser/storage-harness.html`. Run each scenario on a fresh isolated
localhost origin: `v1`, `v2`, `save`, `bytes`, and `backup`. It covers
migration, CAS conflict/no-op, history retention/restore, byte retention,
old-backup compatibility, v3 round-trip, and invalid-import atomicity. Its
database is separate from any user origin; do not use a production or personal
origin for write-path tests.

The EditorSession and Markdown harnesses test different boundaries. A passing
storage harness does not prove rendered application startup, two-tab behavior,
Service Worker reopen/update behavior, quota grants, or
responsive/accessibility QA. Report those as unverified until their actual
browser paths have run.

`scripts/test-workflows.cjs` is optional end-to-end QA using an existing local
Playwright installation and Node 20+. It serves the repository on localhost,
uses isolated synthetic browser contexts, and exercises the new storage APIs
through real IndexedDB plus rendered productivity flows. Set
`NOOK_PLAYWRIGHT_MODULE` for a locally installed module outside the repository.
Browser checks remain separate from the dependency-free `node:test` suite.
`node scripts/test-maintainability.cjs` uses the same optional tooling for
onboarding, aliases, sidebar restoration/manual overrides, guarded pane closes,
settings menus, metadata/pickers, and mobile formatting on all seven themes.
Optional `NOOK_SCREENSHOT_DIR` keeps local screenshots.

`node scripts/test-workspace-resize.cjs` uses isolated synthetic browser data
to check both single-note edges, divider bounds, keyboard controls, reset,
cancellation, mode-specific floors, size preferences, all seven themes, and
mobile fallback. `NOOK_BROWSER_CHANNEL` can select an already installed browser.

When changing stored data, inspect the current migration and parser first,
preserve old backups, and keep the change behind
`PersonalNotesStorage`. Never silently reset the database or log note content.
