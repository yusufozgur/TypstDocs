# TypstDocs

A browser-based academic writing workspace powered by SvelteKit and Typst.
Open a workspace directory to create and edit JSON `.typdoc` manuscripts.
Keep images and BibTeX files alongside the manuscript using relative paths.

## Development

```sh
nix develop
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite.

## Checks and production build

```sh
pnpm check
pnpm build
pnpm start . --no-open
```

## Tooling

- `pnpm lint` checks formatting and ESLint rules. Run `pnpm format` to apply Prettier.
- `pnpm test:unit --run` runs Vitest once.
- `pnpm test:e2e` builds the app and tests it in headless Chromium.
- `pnpm test` runs both suites.

The Linux Nix shell supplies Chromium. Elsewhere, run `pnpm exec playwright install chromium`
once or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to a local Chromium executable.

## Dependency review

Require a minimum release age of seven days for dependency resolutions.

Before adopting or running any new or updated dependency, review the exact
versions introduced, including development tools and transitive dependencies.
Prefer existing dependencies or built-ins when they meet the need.

1. Resolve candidates in isolation with lifecycle scripts disabled. Review the
   lockfile diff, publisher, source repository, release history and advisories.
2. Verify registry signatures, provenance attestations where available and
   artifact integrity against the lockfile. Compare installed files with the
   verified artifacts. Use equivalent source and hash checks for Nix inputs.
3. Inspect install scripts, native binaries and loaders before execution.
   Flag missing provenance and distinguish verified downloads from independently
   reproduced builds. Stop on integrity mismatches or suspicious changes.
4. Report findings and verification gaps to the user. Preserve the reviewed
   versions in the lockfile and use frozen installs.

## Architecture decisions

The decisions below include planned behavior. The editor supports split views,
autosave, draft recovery, academic elements and on-demand Typst preview.
The current Typst download contains source only. Keep its dependencies in place.

The authoritative format is `schemas/typdoc-v5.schema.json`. Run
`pnpm schema:generate` after schema changes. Keep previous schema versions
for validating inputs before migration. Opening an older document migrates it
in memory. A legacy metadata title becomes a title block at the top of the
manuscript. Its first save preserves a backup of the original bytes.

## 1. Workspace and application boundaries

### Decision

Run TypstDocs as a single-user SvelteKit application in the browser. Starting
`typstdocs .` will serve the selected directory from one local Node.js process.
Stopping that process ends the session. No background daemon, project database
or desktop wrapper is required.

The workspace is an ordinary directory. Authors can keep multiple manuscripts,
bibliographies and image folders together without creating a project manifest.
The file browser starts at the workspace root. Server-side file operations must
stay within that root, including when resolving symbolic links.

The page address records the open files and the active tab. Reloading the page
restores them.

The Files pane creates UTF-8 text files and opens them in a source editor.
Source edits use explicit, revision-checked saves. Rename preserves the entry's
parent directory and never replaces an existing name. Delete moves the entry
into a private folder under the workspace's hidden `.typstdocs-trash` directory.
The file browser saves open edits before moving entries and reports conflicts.
Manuscript dependency paths are relative to each manuscript and are not
rewritten by individual file renames.

### Responsibilities

- Svelte owns the interface, navigation and pane-specific view state.
- Tiptap owns the live document, selections and undo history. Avoid mirroring
  the manuscript in a reactive store.
- Shared TypeScript modules validate documents with Ajv against the authoritative JSON Schema, derive the outline and
  serialize content. They must run without a browser or filesystem.
- SvelteKit routes delegate to server modules for filesystem access, editing
  rights, saves and Typst compilation.

Each manuscript pane owns a `ManuscriptSession` for its lock, save queue,
metadata and recovery drafts. The pane supplies the current Tiptap content
when the session needs a snapshot. The publishing controller compiles snapshots
on demand and owns the preview artifact and its lifetime.

Keep unit tests in `tests/unit` and browser workflows in `tests/e2e`.

### Consequences

Authors choose their own directory layout. Missing dependencies need visible
diagnostics. Jujutsu manages application development. Manuscript history is
a separate future feature.

## 2. Manuscript format and dependencies

### Decision

One UTF-8 JSON file with the extension `.typdoc` holds a continuous manuscript.
A versioned envelope contains metadata, publication preferences, bibliography
references and a constrained Tiptap-compatible document tree. TypstDocs owns
the supported nodes, marks and attributes. Adding an editor extension that
persists new data requires decisions about validation, migration and export.

Chapters are top-level headings. Derive the outline from heading levels and
document order. A section ends at the next heading of equal or higher rank.
Use stable identifiers for reference targets so renaming or reordering a section
does not break references.

Author details live in metadata. A draggable author block displays and edits them.
Exports include authors only when that block is present. Generated blocks such as
the table of contents and references also record placement. Each references block
stores its own BibTeX paths, and a manuscript can contain several. Keep document
structure flexible while rejecting invalid nesting and duplicate singleton blocks
such as the table of contents. Multiple plain-text title blocks are allowed. The first nonempty title supplies the
exported document metadata title.

### Portability

For a manuscript at `papers/article.typdoc`, the image path `figures/setup.svg`
resolves to `papers/figures/setup.svg` regardless of the launch directory.
Keep images and bibliography files external. Copy the manuscript and its
dependencies together, preserving their relative paths.

Validate before loading or saving. Preserve the original on invalid JSON,
unknown content or unsupported versions. Never silently drop nodes or replace
an unreadable file with a blank document. Back up originals before migration.

### Dragging, clipboard and tables

During a drag, a cursor marks where the content will land. An outline marks a figure or
references block that will receive the file instead.

Pasted headings, figures and display equations receive fresh identifiers.
Cross-references between nodes in the same paste follow the new targets.
Figure paths retain their manuscript-relative meaning. Duplicate document-wide
blocks are skipped when pasting. A duplicate abstract is pasted as a paragraph.

Tables use a rectangular grid with an optional header row. The editor supports
inserting and removing rows and columns.

## 3. Editing rights, autosave and recovery

### Decision

One pane at a time may edit a given manuscript. Other panes remain readable
and can request control. Changing keyboard focus never transfers ownership.

| Mechanism                                                           | Purpose                                                        |
| ------------------------------------------------------------------- | -------------------------------------------------------------- |
| OS advisory lock on a neighboring file such as `.paper.typdoc.lock` | Coordinate independent TypstDocs processes on the same machine |
| In-memory pane token                                                | Reject requests from a previous editor after a transfer        |
| Revision check against disk                                         | Detect intervening changes, including edits by other programs  |
| IndexedDB draft                                                     | Recover unsaved work after a failed save or lost ownership     |

Hide sidecars in the workspace explorer. On clean close or shutdown, remove
them through coordinated cleanup. A leftover file alone does not prove that
another process owns the lock.

### Save and takeover

1. Debounce edits by roughly 600 ms and save periodically during continuous
   typing. Allow one in-flight save per document. Ctrl+S saves immediately.
   Offer a retry button only after a failed save.
2. Serialize saves and ownership changes for the same file. Hold exclusive
   access through token and revision validation and atomic replacement.
   Write the temporary file in the destination directory.
3. On ordinary transfer, finish pending saves, invalidate the old token and
   reload persisted content for the new owner. On forced takeover, preserve
   the displaced pane's pending edits as a recoverable draft.
4. Renew pane ownership with heartbeats. Expire abandoned sessions. After
   restart, reacquire ownership and compare drafts with disk before restoring.

Surface conflicts and failed saves. Fast autosave reduces the amount of pending
work but cannot guarantee recovery. External tools can ignore advisory locks.

### Sidecar lifecycle

Hold an exclusive advisory lock on the open sidecar descriptor. After acquiring it,
verify the pathname still points to the same device and inode. Unlink the matching
sidecar before closing the descriptor. Never treat existence alone as ownership.
Takeover applies within one server. A second process must wait for release.
The server expires idle editing tokens after 30 seconds without a heartbeat or save.
A pane whose token expired reacquires it when the file revision is unchanged and no
other pane is editing.

## 4. Writing, preview and export

### Decision

Use a narrow, continuous writing column. The left pane offers files.
The right pane contains draggable elements, references, document settings and an
outline for navigating to headings and referenceable elements. A formula appears rendered in the manuscript while its Typst math
source can be edited in the margin. Selecting an equation opens its source beside
it, or below it in narrow panes. Edits render without a debounce, and the last valid
rendering stays visible until the next one is ready. The card shows Typst's error
message, its position and hints. Outside editing, an invalid equation shows its error
in place of the rendering. The same card switches between
inline and block layout. Switching to a block splits a top-level paragraph.
Switching to inline joins the preceding paragraph, and the following one when it
continues the sentence. A cross-referenced equation stays a block.

Show figures inline by default. Dropping an image between paragraphs creates
a figure. Dropping it into a figure adds a panel. Store relative sizes and
explicit row breaks so authors can split a row using a subtle break control.
Generate panel labels in reading order and keep captions editable.
Each figure edits its caption in place. Buttons on an image add an image from the
workspace to its row, move it to a new row or remove it. Dragging its edge or corner
resizes it and keeps its aspect ratio. Clicking an image opens a large view with zoom
and pan. Widths are percentages of the text
width, and a row never exceeds the text.

A checkbox in the Document tab moves figures into the margin beside the text. A thin line marks
each figure's position. Images keep the size they have in the
text and shrink only when the margin is too narrow. Panes narrower than 640 pixels keep figures inline. This is
a personal view setting stored in the browser.

Dragging the left or right edge of the page moves it sideways within the free space of
its pane, without changing the zoom. It snaps to the center, and a double-click centers
it. The browser stores the position.

The Document tab can number sections in the editor and the outline as 1.1 or 1.a. The
browser stores this view setting. Templates choose the numbering of exports.

The zoom button in the toolbar shows the current percentage and opens a slider that scales the page and its text together, so lines keep
their breaks while the page fits the pane. The browser stores the zoom.

The Document tab in the right pane sets the body font size in points. It stays
available during preview. The manuscript stores the size in
`publication.options.fontSize`, with 12 pt as the default. The editor and PDF
use the same size and the same relative heading sizes from
`src/lib/typst/templates/index.ts`. Current templates scale from this size and must
not replace it. HTML exports leave text size to the browser.

Each template is a `.typ` file in `src/lib/typst/templates`, listed in `index.ts`
with its label and relative sizes. The build embeds these files, and the serializer
defines the variables they use. Exported sources include the template's code.

### Bibliography and cross-references

A references block selects or creates a workspace BibTeX file inline and stores its
manuscript-relative path. Migrated blocks with multiple paths retain them until
the author selects a replacement. BibTeX drafts are keyed by file so that moving
or removing a block does not discard them. The source editor saves
explicitly and keeps its draft when the file revision on disk has changed.
BibTeX writes reuse atomic file replacement with a short-lived sidecar lock.

Each references block lists the works cited from its files. Typst formats the lists of all
blocks together on the server, so their style and numbers match the exports.

The References pane lists the citation keys of one references block. A dropdown
chooses between blocks with different files. Authors add references blocks from
the Elements pane or by dropping a BibTeX file into the manuscript. The
outline and the References pane count the citations of each item. The count opens a list
of the places, which jump to the text. The outline lists figures and equations by number below their section and inserts
references to stable IDs. The editor numbers figure captions. References show the
section name or the figure or equation number,
while Typst resolves native heading, figure and equation numbering in PDF.

### Preview

A toolbar toggle switches between the editor and preview. During preview, the
right pane holds labeled controls for returning, the template and exports.
Preview temporarily replaces the editor. Restore the selection and scroll
position when the author returns. Offer a default style and a LaTeX-inspired
preprint style. Save publication choices with the manuscript. Keep personal
view settings such as sidebar width separate.

Serialize a consistent snapshot deterministically, escaping ordinary text.
Run the Typst CLI on the server with isolated inputs and resource limits.
Discard outdated results. A compilation error must leave saving available
and identify any displayed output as the previous successful build.

### Outputs

- The export format chooses what the preview shows: the PDF, the HTML page in a
  sandboxed frame or the read-only, syntax-colored Typst source. Downloads use the exact artifact
  displayed. Templates apply to PDF and Typst source only.
- Editable Typst export uses readable native constructs, named variables for
  metadata and reusable template functions. Include dependencies with relative
  paths so the exported project compiles independently of TypstDocs.
- HTML export targets semantic markup. Validate support for academic elements
  and styling separately from PDF before promising equivalent output.

Generated files are disposable. Removing them must leave all source data intact.

### Open questions

Evaluate heading samples versus compact labels in the elements panel.
Decide which HTML features the initial exporter can support.

## Standalone Linux release

From a fresh checkout, install the locked dependencies once with
`nix develop -c pnpm install --frozen-lockfile`. Build a release with
`nix develop -c pnpm build:standalone`. The output is
`dist/typstdocs-linux-x64`. Copy it to a Linux x86-64 system with a compatible
glibc runtime and launch it from a workspace directory, or pass the workspace
path as an argument. PDF and HTML export use the bundled Typst executable.

The launcher caches its payload under `${XDG_CACHE_HOME:-$HOME/.cache}/typstdocs`
by file hash. The build caches its downloaded archives in
`dist/runtime-downloads` and checks the pinned SHA-256 values before extraction.
Pin runtime updates to official releases and verify the accompanying release
metadata. The Node.js 24.22.3 checksum came from the signed Node.js release
manifest. The Typst 0.15.1 checksum came from its GitHub release asset metadata.
