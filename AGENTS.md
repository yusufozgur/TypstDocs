# TypstDocs

A local, browser-based editor for academic papers, built with SvelteKit, Tiptap and Typst.
It opens a directory, edits `.typdoc` manuscripts (JSON) and exports PDF, HTML or Typst source.

## Commands

Node, pnpm and Typst come from the Nix shell. Run everything as `nix develop -c <command>`.

| Command                                 | Purpose                                   |
| --------------------------------------- | ----------------------------------------- |
| `pnpm install --frozen-lockfile`        | Install dependencies                      |
| `pnpm dev`                              | Start the development server              |
| `pnpm check`, `pnpm lint`               | Check types, formatting and ESLint rules  |
| `pnpm test:unit --run`, `pnpm test:e2e` | Run Vitest, or Playwright against a build |
| `SLOW_FRAMES=1 pnpm test:e2e`           | Draw frames late, which exposes races     |
| `pnpm schema:generate`                  | Regenerate types after a schema change    |
| `pnpm build:standalone`                 | Build the single-file Linux executable    |
| `pnpm build:web`, `pnpm test:web`       | Build the browser version, then test it   |

## Where things are

- `schemas/`: the manuscript format. The newest version is authoritative.
- `src/lib/document/`: validation, migration and the document nodes. Runs without a browser.
- `src/lib/typst/`: conversion to Typst, and the export templates as `.typ` files.
- `src/lib/components/editor/`: the editor.
- `src/lib/server/`: workspace files, locks, saving and Typst compilation.
- `src/lib/files.ts`: the rules for workspace files that the server and the browser version share.
  `tests/integration/backends.spec.ts` sends both the same requests.
- `src/lib/browser/`: the worker that replaces the server in the browser version. It answers the
  same requests, so a change to `src/routes/api` usually needs one here too. It keeps files in
  IndexedDB (`store.ts`) or in a folder of the device (`folder-store.ts`).
- `docs/interface.md`: the names of the parts of the interface.
- `pwa/`: the manifest, icons and service worker that make the browser version installable.
- `typst-web/`: Typst as WebAssembly for the browser version, built by `flake.nix`.
- `tests/unit`, `tests/integration`, `tests/e2e`, and `tests/web` for the browser version.

## Rules

- Never lose an author's work. Reject unknown content instead of dropping it, check the file's
  revision before saving, and keep file access inside the workspace.
- A change to the stored format needs a new schema version and a migration. Keep the old schemas.
- Tiptap owns the live document. Do not mirror it in a store.
- Page position, zoom and similar view settings belong to the browser. Whatever affects exports
  belongs to the manuscript.
- Prefer built-ins and existing dependencies. A new or updated package must be at least seven days
  old. Review it, its install scripts and its transitive dependencies before running it, and
  report what you could not verify.
- Browser tests must also pass with `SLOW_FRAMES=1`. Fix a race in the editor if an author could
  hit it. Otherwise let the test wait for what it needs, not for a time. Do not retry tests.
- Give each revision you make a one-line description with `jj describe`. Start a new revision with
  `jj new` for unrelated work.
