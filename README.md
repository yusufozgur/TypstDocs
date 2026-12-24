# TypstDocs

A browser-based academic writing workspace powered by SvelteKit and Typst.
This initial scaffold serves a placeholder page.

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
HOST=127.0.0.1 node build
```

## Tooling

- `pnpm lint` checks formatting and ESLint rules. Run `pnpm format` to apply Prettier.
- `pnpm test:unit --run` runs Vitest once.
- `pnpm test:e2e` builds the app and tests it in headless Chromium.
- `pnpm test` runs both suites.

The Linux Nix shell supplies Chromium. Elsewhere, run `pnpm exec playwright install chromium`
once or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to a local Chromium executable.
