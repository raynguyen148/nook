# Nook user guide

Detailed workflows, keyboard shortcuts, and local-data guidance.
For a short introduction, see the [README](../README.md).

- [Quick start](#quick-start)
- [Browser support](#browser-support)
- [Using Nook](#using-nook)
- [Productivity workflows](#productivity-workflows)
- [Markdown support](#markdown-support)
- [Local data and privacy](#local-data-and-privacy)
- [Offline access and storage health](#offline-access-and-storage-health)
- [Limitations and FAQ](#limitations-and-faq)
- [Backup, restore, and demo data](#backup-restore-and-demo-data)

## Quick start

Nook has no build step and no package installation. Open [`index.html`](../index.html)
directly in a modern browser:

```text
index.html → Open with your browser
```

For a consistent localhost origin, you can optionally serve the repository with
any static web server:

```bash
git clone https://github.com/raynguyen148/nook.git
cd nook
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8000>. JavaScript is required in both modes.

`file://`, `localhost`, and different ports are separate browser origins, so
their IndexedDB and localStorage data do not transfer automatically. Export a
JSON backup before moving between origins, browsers, or browser profiles. The
Service Worker is optional and is used only on HTTPS, `localhost`, or
`127.0.0.1`; direct `file://` use remains supported without it.

## Browser support

Nook relies on modern Web APIs and runs without compilation. It requires a browser that provides:

- **IndexedDB**: For local data persistence.
- **`<dialog>` element**: For native accessible modals.
- **`localStorage`**: For UI preferences and unfinished editor recovery when available.
- **`BroadcastChannel`**: Optional same-origin tab notifications; the app still works without it.
- **`navigator.storage`** and **Service Worker**: Optional storage-health and hosted offline capabilities.

Application code uses classic `<script>` tags and a small registry; it does not
require native ES Modules, a bundler, or a package install. Browser support is
feature-based rather than a claim that every browser/version has been fully
validated.

## Using Nook

### Create and edit a note

1. Select **New note**.
2. Enter a title and choose a note type.
3. Add existing tags or type a new tag and press Enter.
4. Write raw Markdown in the editor.
5. Select **Done** to save and close, or **Save changes** to save while keeping the editor open.

Opening a saved note's Preview action takes you to the detail workspace. Use
**Edit**, **Split**, and **Preview** in the command bar to change the surface
without losing the note context. The back action returns to the library and
restores the previous scroll position when possible.

On desktop, drag either side edge of a single note to widen it. Edge indicators
appear only on hover, keyboard focus, or during a drag. Its default
width is the minimum; its maximum fills the content area beside the sidebar,
with a small outer gutter. With a Side note open, drag only the divider between
the panes. Edit, Split, and Preview content follows the pane width, keeping its
normal inner padding even on very wide screens. Each pane keeps at least 400px
where space permits (560px in Split) and at least 30% of the usable width.
If the workspace cannot fit both pane
minimums, they stay equally sized and resizing is disabled. Mobile keeps the
full-width note layout.
Focus a resize edge and use Left/Right (Shift for larger steps), Home/End for
the limits, or Enter to reset. Double-click also resets; Escape cancels a drag.
Single-note expansion and the two-pane ratio are remembered separately in
this browser, with a session-only fallback if preference storage is blocked.

Inside **Split**, hover the line between Markdown and Preview and drag to resize
the columns. Each column keeps at least 220px and 25% where space permits;
narrow panes stay evenly divided. The separator supports Left/Right (Shift for
larger steps), Home/End, Enter or double-click to reset to 50–50, and Escape to
cancel a drag. Primary and Side note column ratios are remembered separately.
Split column resizing is available above the mobile breakpoint (820px).

Use **Switch** in either pane to browse the same searchable card picker
inside that pane. Pinned notes always appear first; the selected sort applies
within the pinned and unpinned groups, including search results.
Both pickers offer **Compact**, **Focus**, and **Comfortable** layouts (keys
`1` / `2` / `3` outside text fields). Compact shares the library's note-row
styling and mobile card presentation. Layout state is
independent for each pane; the Side note layout is also remembered after reload.
The other pane stays open. Opening the picker pauses that
pane's pending autosave without saving or replacing its draft. **Back to note**
or Escape restores the same note, mode, and scroll position. Choosing another
note saves pending changes first; a failed save or unresolved conflict returns
to the original draft. **All notes** returns to the library and closes the
detail workspace. Notes already open in either pane are excluded from the picker.

Existing titled notes autosave after about 1.5 seconds of inactivity. A new
untitled draft is not persisted until its first explicit save. Nook keeps the
primary editor and Side note in separate editor sessions. Each session tracks
its committed snapshot, draft, save sequence, base revision, and conflict
state; a late save result cannot overwrite a newer session or draft.

Unfinished drafts are stored locally in separate, per-tab/per-pane recovery
records. A tab keeps its recovery identity in `sessionStorage`, so reloading it
does not make it claim or discard another open tab's draft. Draft Recovery lists
unfinished drafts from all tabs, including closed tabs, and records expire after about 30 days.
Closing a dirty editor asks before discarding changes.
Recovery records are not part of a JSON backup. Conflict context survives a
reload; recovering a draft is not permission to overwrite another saved version.

If another tab or pane saves the same note first, Nook reports a conflict and
keeps the local draft. **Keep editing** leaves the draft untouched, **View
latest** previews the newer committed note, and **Keep mine** retries with the
latest revision as the new comparison point. If the saved note was deleted,
Nook replaces the unavailable actions with **Save as new**. The conflict flow
does not silently overwrite either copy.

### Find and organize notes

- Search the title and raw Markdown content from the library search field.
- Choose a type from the sidebar or from a note card's type badge.
- Select one or more tags. A note must contain every selected tag to match.
- Use **Created Today** or **Updated Today** for date-based review.
- Remove filters from the active-filter pills or select **Clear**.
- Choose a sort order from the toolbar. Pinned notes remain above unpinned notes.
- Use **Compact**, **Comfortable**, and **Grid** to change the card layout.
- On narrow screens, open **Filters** to reveal spaces, date filters, types, and tags without leaving the library.
- Use the sidebar toggle to keep the navigation available as a narrow icon rail.

**Settings → Organize Notes** lets you add, rename, recolor, and delete note
types and tags. Every note has one type. The built-in **General** type cannot be
deleted; notes from a deleted custom type move to General. Tags are optional and
can be shared by many notes.

Card titles show at most two lines (one in Compact view). In **Settings → Display**,
choose **Preview lines** from 2 to 10 for card content; the default is 3.

### Quick View and note actions

Note cards keep a horizontal **More actions (⋯)** button visible at the top
right. It opens a menu for Edit, Copy, Side Note, and the separated Trash action.
The pin button sits to its left: unpinned notes reveal it on hover or keyboard
focus, while pinned notes always show the highlighted pin. Compact rows keep
these controls at the far right. The primary and Side Note switchers share the
same menu, with actions appropriate to their pane. Touch controls are at least
44px; Escape closes the menu and returns focus to More actions.

Comfortable and Grid cards show tags on the left of the footer and the latest
relative timestamp on the right: **Created 5m ago** for a new note, or
**Updated 1d ago** after an edit. This timestamp is independent of sorting and
refreshes while the app is visible. Tags that do not fit collapse into the
existing **+N** badge; the full timestamp is available on hover.

The detail workspace provides:

- **Copy** — copies the raw Markdown source.
- **Export `.md`** — downloads the original Markdown.
- **Edit**, **Split**, and **Preview** — switch the current detail surface.
- **Close** — returns to the library.

The pin control is available on each active note card. In Trash, a note can be
restored or permanently deleted. Moving a note to Trash is recoverable until it
is permanently deleted or Trash is emptied.

### Version history

Open **Version history** from the primary note detail workspace or the Side
note. Earlier committed versions are listed newest first and can be previewed
before restore. Nook retains at most 50 versions and 5 MiB of version content
per note. Restoring archives the current note first and then creates a new
current revision, so the current state is not silently discarded. Save or close
an unfinished draft before restoring history.

The Side note is an independent pane in the detail workspace. The active pane
is selected by focus or pointer interaction. Mode shortcuts (`1`, `2`, `3`),
formatting shortcuts, and save shortcuts route to that active pane; each pane
has its own autosave, recovery record, conflict state, and history action.

### Themes

Nook has a light, clean interface by default. You can use the theme button (or `T`) to cycle between ten
modes: Auto, Light, Zen, Coffee, Study, Forest, Retro, Dark, Midnight, and Aurora. Study uses cream paper,
mint panels, pastel icon tiles, layered edges, and outlined pill buttons inspired by AIO English.
Its Bricolage Grotesque headings, Nunito interface, and Newsreader reading text are bundled locally
with Vietnamese coverage. Glass keeps a mint tint in the headers. Auto matches
your device's system color scheme preference (Light or Dark). Hover over or keyboard-focus the button to see the
current and next theme. Auto stays selected after reload and updates when the system theme changes.

In Settings → Display (Appearance on mobile), **Enable glass** turns on a fixed,
theme-specific illustration and glass in the library, cards, and note detail together. With Nature Scenery, Light has
warm stone mountain layers, Coffee soft highland slopes with a fruiting coffee branch, Forest a pine lake, Midnight
mountains and a moon, Dark a night woodland, Aurora folded curtains of northern light over a fjord and pine shore, Retro a striped mid-century sun over moss hills and trees, and Zen a
moonlit lake with misty ridges and bamboo. Study has a sunlit garden with an arch and rounded hills.
Coffee's sidebar has a steaming cup, Retro's a vintage keyboard, and Zen's a brushed
ensō above balanced stones. These simple silhouettes are subtle, single-tone
backgrounds that do not take up navigation space. Auto follows
the Light or Dark scene. The effect is off by default. Transparency ranges from
10–50%; higher values reveal more background. **Frost** sets how diffused the
glass looks: Clear keeps the background sharp, Soft (the default) is a light,
clean frost, and Frosted adds a stronger blur, fine grain, and a pale haze. Frost
changes only blur and texture, so the readability tint floors below still apply,
and phones cap the Frosted blur. Turn off Enable glass to return
to the normal appearance. Glass uses softly diffused Ambient colors, illuminated
edges and directional reflections, with deeper shadows on focused cards. Ambient
glass draws each theme's backdrop as layered satin folds: soft tonal gradients, a thin lit
edge on each crest, fine threads fanning from it, and a faint halo around the light source.
A few static colour glows sit above it (theme-specific in Light, Midnight, and Aurora, accent-derived
elsewhere) so the frost has something to diffuse; Nature retains its crisp silhouettes
without either. Light and dark themes have separate reflection
strengths. On desktop the library panel and cards run lighter than reading areas so the
colour shows at the default setting: cards retain at least 53% surface tint (72% on
mobile), reading panes 84%, and Settings and Quick actions 88%, so increasing
transparency keeps text readable. Controls and Markdown code/callout surfaces stay solid
for clarity. Secondary labels use stronger theme-aware ink over glass; pinned cards retain
at least 94% tint with a stronger border and pin control.
The preference stays in this browser; accessibility
preferences and unsupported browser effects retain the normal appearance.
On mobile, the range changes how strongly the scenery shows through and the
existing library header's transparency, keeping the borderless library layout.
Cards share one blur layer; Preview, Edit, Split, and Side note share their pane's
reading layer, including headers, footers, and formatting bars, without putting
filters on ancestors of fixed menus. Quick actions and Settings use the same
reading film, including their headers and footers. The fixed mobile navigation in Settings
keeps its own background and blur so menu labels stay readable as content scrolls behind it.
The desktop workbench bar and its pinned controls use the same glass material;
mobile navigation keeps a stronger tint above scrolling content. Buttons and
menus retain their own surfaces. Reflections are static, with no continuous
background animation or per-card blur.
On desktop, navigation scrolls inside the sidebar while its artwork and glass
stay fixed across the full panel, including with all tags expanded.

### Keyboard shortcuts

The modifier is `Command` on macOS and `Control` on Windows/Linux.

| Context | Shortcut | Action |
| --- | --- | --- |
| Library | `⌘/Ctrl + F` or `/` | Focus search when no modal dialog is open |
| Library | `C` | Start a new note when focus is not inside a form field |
| Library | `V` | Preview the note card currently under the pointer |
| Library | `1` / `2` / `3` | Switch to Compact / Comfortable / Grid layout |
| App | `⌘/Ctrl + \` | Toggle the sidebar when no modal dialog is open |
| App, outside form controls | `T` | Cycle to the next theme |
| Library / Settings | `S` | Open or close Settings |
| Active note editor pane | `1` / `2` / `3` | Switch to Markdown / Split / Preview mode |
| Desktop note detail, outside form fields with no text selection | `4` | Toggle Side Note |
| Active note editor pane | `⌘/Ctrl + B` | Toggle bold around selected editor text |
| Active note editor pane | `⌘/Ctrl + I` | Toggle italic around selected editor text |
| Active note editor pane | `⌘/Ctrl + K` | Insert a link around selected editor text |
| Active note editor pane | `⌘/Ctrl + E` | Toggle inline code around selected editor text |
| Active note editor pane | `⌘/Ctrl + Shift + 7` | Toggle a numbered list on the selected lines |
| Active note editor pane | `⌘/Ctrl + Shift + 8` | Toggle a bullet list on the selected lines |
| Active note editor pane | `⌘/Ctrl + Shift + S` | Save changes and keep the pane open |
| Active note editor pane | `⌘/Ctrl + Enter` | Save changes and close the pane |
| Note view / dialog | `Esc` | Close the current view or dialog |

The complete shortcut reference is available in Settings. Shortcut and Markdown
help also remain available from the editor footer through hover and keyboard
focus. Plain keys are scoped away from editable fields so typing inside a note
is unaffected. Version history is opened with its note action rather than a
global keyboard shortcut.

## Productivity workflows

### Quick actions

Select **Actions** in the library/editor to open Quick actions, or press **Cmd/Ctrl+Shift+P**.
The library header groups Actions, the theme toggle, and Settings in one control strip.
Search saved notes by title/content and open one, or run actions such as New
note, Daily note, Templates, Draft Recovery, import, backup, and Settings.
The search stays above separately labeled action and note groups; keyboard hints
and the active library's note count stay in the footer while results scroll.
Arrow keys choose a result and Enter opens it. Note results cover the whole
active library independently of current filters; Trash notes are excluded.
The first 30 matching notes are shown. Narrow the search for more results.
Switching notes protects unfinished drafts in both panes. Save/template actions
use the active pane when a Side note is open.

### Draft Recovery

Open **Draft Recovery** from Quick actions, Settings → Data, or the **Recover
drafts** indicator in the library. Every retained primary/Side-note recovery
record in this browser is available, including drafts from closed tabs.

- **Recover draft** opens the draft in the primary editor. A missing or trashed
  original becomes a new draft. A changed original requires explicit conflict
  resolution before any overwrite; recovery does not automatically save.
- **Save as new** saves a separate note. The original saved note stays intact.
  Missing types fall back to General and missing tags are omitted.
- **Export .md** requests a download of the raw draft and keeps it locally.
- **Discard** requires confirmation and removes only that recovery draft.

A source record stays until successful save or explicit discard. If it has
changed in another tab, the newer record is kept. Drafts detected as still open
can be copied/exported, but cannot be claimed or discarded from the center.
Tab presence is best effort and may be delayed by browser background throttling.
Keep important drafts in a saved note or downloaded file; recovery uses
localStorage and is not a substitute for backup.

### Markdown import

Select **Import Markdown files** in Quick actions or **Choose files** under
Settings → Data → Import Markdown. Choose up to 100 `.md`/`.markdown` files
and 10 MB per batch. Preview the titles and source, choose one note type, then
import. File names without extensions become titles; front matter and Markdown
stay in the content rather than being interpreted as metadata. Each file is
limited to 200 KB and the normal 50,000-character content limit. All files are
validated before one atomic write; a rejected file leaves the library intact.

### Templates and Daily notes

Open **Templates** from Quick actions. Meeting, Learning, and Daily reflection
are available as built-in starters. **New template** opens a draft tagged
`template`; **Save current note as template** saves a separate copy. Edit or
Trash custom templates like ordinary notes. They are included in JSON backups.
Using a template copies its type, tags, and raw Markdown into a new draft,
removes the `template` tag, and expands `{{date}}` (local YYYY-MM-DD) and
`{{time}}` (local HH:mm). The source template is kept intact.

**Open today's Daily note** creates or reopens one note per local calendar
date. Its stable date ID survives title edits and JSON restore. It starts with
Focus, Notes, and Reflection sections and the `daily-note` tag. If that Daily
note is in Trash, restore it before reopening it; Nook does not silently create
another copy.

### Select multiple notes

On desktop, choose **Select** in the layout control group and check the
notes you want. **Select all (count)** adds all notes matching the current filters,
including other pages. Once every result is selected, it becomes **Deselect all**
and removes those results from the selection, keeping selections outside the
current filters. Unchecking an individual result returns the button to **Select all**.
The count includes notes selected under previous filters. Switching between
All notes and Trash clears the selection.

Selection is hidden on mobile (820px and below), including the toolbar,
card checkboxes, and Actions entry. Narrowing a desktop window suspends the
selection UI; returning to desktop restores the existing selection. Actions
already in progress continue safely. Individual note actions remain available
on mobile.

The Select/layout group expands into the selection toolbar in the same header
position while selection is active, without adding a row below the header.
The count includes selections across pages and filters; hover it for that context.

**Export** downloads
only the selected notes and their history as JSON in the existing
backup format, with the library's type/tag catalog; it does not reset the full
library backup indicator. **Trash** and **Restore** require
confirmation. Batch changes check every selected note's revision and original
fields in one transaction. A changed note cancels the complete action; reselect
the latest records before retrying. The toolbar's **Done selecting** close button
clears the selection and returns the Select notes button. Change note types and
tags in each note's editor; the selection toolbar does not edit note fields.

## Markdown support

### Local images

Paste one image with Cmd/Ctrl+V, or use **Insert image** in either formatting
toolbar. Nook accepts PNG, JPEG, GIF, WebP, and static, self-contained SVG files.
Each image can be up to 10 MB and 24 million pixels; local images share a 50 MB
budget. An inline skeleton shows image processing, with actionable failures.
An image is inserted only after it is safely stored; newer typing is preserved.
Split and Preview show a temporary image skeleton while an insertion is being
prepared. It stays near the insertion position, clears on failure or cancellation,
and never becomes part of the saved Markdown or backups.
Image insertion supports the browser's native Undo/Redo in supported browsers.

Images are stored as binary attachments in IndexedDB. Markdown holds a short
reference such as `![Diagram](nook-asset:image-id)`. Split and Preview show the
image. Drag its corner handle to resize, or focus the handle and use the left/
right arrows; Home resets to its original width. A title such as `"width=320"`
stores display size per occurrence without changing the original file.
Escape cancels an active resize drag and keeps the note open. Keyboard resize
returns focus to the same image even when another image is unavailable.
History previews and notes in Trash are read-only. Ambiguous references (for
example identical image syntax inside inline code in the same paragraph) must
be placed on a separate Markdown line before resizing.

SVG is validated before display and rendered only as an image. Scripts, event
handlers, embedded documents/images, animation, external references, CSS imports/
escapes, and XML entities are rejected. PNG export is an alternative for SVG
files outside this supported subset. Markdown never loads remote images.

**Settings → Data → Local images → Remove unused images…** shows the removable
count and size before confirmation. Cleanup checks saved notes, Trash, history,
and all-tab recovery again when deleting. Recent insertions are kept for five
minutes. Recovery references also have small IndexedDB protection records, so
a localStorage write failure cannot expose an active draft's images to cleanup.
Unreadable recovery data blocks cleanup. Remove a reference to hide an image;
its binary data stays until nothing needs it and cleanup is confirmed.

JSON backups include images used by saved notes and history. Recovery drafts
and their exclusive images remain local. Replacing a library keeps existing
images still needed by drafts or recent insertions; other old images are removed
atomically with the old library. A backup plus protected images must fit the
50 MB budget. Standalone `.md`
downloads and copied Markdown contain references, not the image files: use a
JSON backup to transfer notes with images. Clearing site data deletes both
notes and images; clearing only the browser's cached files does not.
Already unavailable references remain visible as errors and are explicitly
recorded in backups, so a broken image cannot block backing up other notes.

### Supported syntax

Nook includes a dependency-free, safe Markdown-to-DOM renderer. It supports a
broad CommonMark/GFM-style subset, including:

- ATX and setext headings; bold, italic, strikethrough, inline code, entities, and hard line breaks
- Fenced and indented code blocks with an optional language label
- Unordered, ordered, nested, and task lists
- Blockquotes and GitHub-style alerts: `NOTE`, `TIP`, `IMPORTANT`, `WARNING`, and `CAUTION`
- Inline links, reference links, autolinks, and safe `http`, `https`, `mailto`, and `tel` destinations.
  Rendered email links copy their address and show brief feedback instead of opening a mail app.
- Tables with alignment, footnotes, allowlisted `<details>`/`<summary>` blocks, and mathematical-expression text blocks
- Horizontal rules

This is not a claim of complete GitHub renderer parity. Math is displayed as
text rather than typeset. Remote images are represented by accessible alt text
so Nook does not load untrusted image assets. Raw HTML remains inert except for
the explicitly supported details/summary syntax, and unsafe URL schemes are
not rendered as links.

Rendering is bounded for safety: sources over 5,000 lines or block/inline
nesting deeper than 24 levels fall back to an inert `<pre>` containing the raw
source. Footnote definitions and references are scoped to one render call, and
generated footnote IDs include a render-specific scope so previews in different
surfaces cannot collide.

## Local data and privacy

Nook keeps notes, local images, and saved history in IndexedDB in the current
browser profile. UI preferences and unfinished drafts use localStorage.
Recovery drafts are not included in library backups.

The app does not send note content to a server and does not call external APIs.
Browser site data is not a backup: clearing site data, changing browser
profiles, or using another browser can make the local library unavailable. JSON
backups are plain text and are not encrypted by Nook.

The [architecture guide](architecture.md#indexeddb-and-stored-data-contract)
documents the stored data model, validation rules, and save behavior.

## Offline access and storage health

Nook remains usable as a static `file://` site. A Service Worker is not
registered there. On HTTPS, `localhost`, or `127.0.0.1`, Nook may register the
versioned local-resource cache in `sw.js` and reopen the app offline after the
assets have been cached. Other hosted origins keep local IndexedDB behavior but
do not receive this Service Worker path.

On a supported desktop browser, open Settings → Data and choose **Install app**
when it is available. Nook then opens in a standalone window and receives its
own desktop, dock, or app-launcher icon. Browsers that do not expose the in-app
prompt may offer **Install App** or **Add to Dock** in their own menu. Standard
PWA installation requires HTTPS or localhost and is not available from
`file://`.

When a new worker is waiting, Nook offers **Apply update**. It does not force a
reload while the primary editor or Side note has unsaved changes; save or
preserve those drafts first. The worker is activated only after an explicit
request, and a reload is performed only when no active draft remains.

The Settings storage panel uses `navigator.storage.estimate()` and
`navigator.storage.persisted()` when available. It reports usage/quota when the
browser exposes them and offers a best-effort `navigator.storage.persist()`
request. A granted persistent-storage flag can reduce eviction risk but is not
guaranteed, does not increase the browser's quota contract, and never replaces
a separate JSON backup. Unsupported or failed APIs are reported without
changing note data.

## Limitations and FAQ

- **Will I lose my notes if I clear browser data?** Yes. Nook strictly relies on the browser's IndexedDB. If you clear "Site Data" or use strict anti-tracking modes that clear local data on exit, your notes will be permanently deleted. Regularly export JSON backups.
- **Does it sync across my devices?** No. Nook is purely local to the current browser profile. To move data, export a backup on one device and import it on the other.
- **Storage Limits**: Browsers may cap IndexedDB storage or automatically evict it if the OS runs out of disk space. For raw Markdown notes, you are highly unlikely to hit size limits, but eviction remains a risk on full disks.

## Backup, restore, and demo data

### Full library backup

Select **Export backup** in Settings → Data, or **Export library backup** in
Quick actions, to request a browser download named like
`personal-notes-backup-YYYY-MM-DD.json`. The current format is:

```json
{
  "format": "personal-notes-backup",
  "schemaVersion": 4,
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "data": {
    "noteTypes": [],
    "tags": [],
    "notes": [],
    "noteVersions": [],
    "attachments": []
  }
}
```

The download action creates a local Blob and asks the browser to download it;
the browser may still block or redirect the download, so confirm that the file
appears before deleting local data. The backup contains notes, types, tags,
Trash state, retained version history, and their referenced local images.
Unfinished editor recovery drafts are intentionally excluded.

Select **Import backup** in Settings → Data or **Import or merge backup** in
Quick actions to inspect a JSON file. **Add to library** is the default. Matching
type/tag names reuse local records; new names are added with safe ID remapping.
Identical notes with matching IDs are skipped. For differing notes with the
same ID, choose **Keep both** (import a copy, including its history) or **Keep
local** (skip the incoming note). Local notes are never overwritten by merge.
If the library changes after preview, inspect the file again before importing.

**Replace library** is still available after an explicit confirmation. It
replaces the saved library, including its images, in one atomic IndexedDB
transaction. Existing images still needed by local drafts or recent insertions
are retained.
Save or close dirty primary/Side note drafts first. Both modes validate before
writing, support older backups, and keep recovery drafts outside the backup.
The file picker accepts JSON backups up to 100 MB. Merge is limited to 10,000
notes, types, and tags in the resulting library, matching the backup parser.

The [Nook demo library](sample-data/nook-demo-library.json) is a reusable,
fictional sample collection for exploring the app and practicing import/export.
It contains active notes plus four Trash records
so restore and permanent-delete states are available immediately. Import it
through **Settings → Data → Import backup** whenever you need the same demo
state again.

Nook exports schema version `4` and accepts schema versions `1`, `2`, `3`, and `4`,
including the older `types` naming in place of `noteTypes`. It also accepts the
legacy library shape containing `interviewQuestions` and `protoblocNotes`.
Legacy and older backups are upgraded into the current note/type/tag model;
older notes begin at revision 1 and have no history until a new committed
mutation occurs.
