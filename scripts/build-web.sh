#!/usr/bin/env bash
# Builds the browser version into dist/web. TYPST_WEB can name an existing build of Typst.
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
typst=${TYPST_WEB:-$(nix build .#typst-web --no-link --print-out-paths)}

# The app shows the date of its last change.
VITE_VERSION_DATE=$(git log -1 --format=%cI 2>/dev/null || true)
export VITE_VERSION_DATE
VITE_BROWSER_ONLY=true pnpm exec vite build
mkdir dist/web/typst
cp -R --no-preserve=mode "$typst"/. dist/web/typst/
cp src/lib/assets/fonts/OFL.txt dist/web/typst/licenses/Source-Serif-4.txt
(cd dist/web/typst && node -p 'JSON.stringify(fs.readdirSync(".").filter((name) => /[.][ot]tf$/.test(name)))' > fonts.json)
cp pwa/* dist/web/
node scripts/write-service-worker.ts
echo dist/web
