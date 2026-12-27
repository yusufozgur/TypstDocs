#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
	echo "The standalone build currently targets Linux x86-64." >&2
	exit 1
fi

node_version=24.22.3
typst_version=0.15.1
# The tests ran with the versions of the Nix shell, so the release must contain the same ones.
if [[ $(node --version) != "v$node_version" || $(typst --version) != "typst $typst_version "* ]]; then
	echo "Node $node_version and Typst $typst_version differ from the Nix shell:" \
		"Node $(node --version), $(typst --version). Update the versions and checksums here." >&2
	exit 1
fi
node_archive="node-v$node_version-linux-x64.tar.xz"
typst_archive=typst-x86_64-unknown-linux-musl.tar.xz
mkdir -p dist/runtime-downloads
output="$PWD/dist/typstdocs-linux-x64"
work=$(mktemp -d "$PWD/dist/.standalone.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
stage="$work/release"
mkdir -p "$stage/bin" "$stage/licenses"

fetch() {
	local url=$1 checksum=$2 target=$3
	if [[ -f $target ]] && printf '%s  %s\n' "$checksum" "$target" | sha256sum --check --status; then
		return
	fi
	curl --fail --silent --show-error --location --retry 2 "$url" -o "$work/download"
	printf '%s  %s\n' "$checksum" "$work/download" | sha256sum --check
	mv -f -- "$work/download" "$target"
}

fetch "https://nodejs.org/dist/v$node_version/$node_archive" \
	4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb "dist/runtime-downloads/$node_archive"
fetch "https://github.com/typst/typst/releases/download/v$typst_version/$typst_archive" \
	a6d077d0a95eed5a2eba715b2dae06be954f624ccbf85758a03f389ded33118c \
	"dist/runtime-downloads/typst-$typst_version-$typst_archive"

mkdir "$work/node" "$work/typst"
tar -xJf "dist/runtime-downloads/$node_archive" --strip-components=1 -C "$work/node"
tar -xJf "dist/runtime-downloads/typst-$typst_version-$typst_archive" --strip-components=1 -C "$work/typst"
install -m 755 "$work/node/bin/node" "$work/typst/typst" "$stage/bin/"
install -m 644 "$work/node/LICENSE" "$stage/licenses/Node.js.txt"
install -m 644 "$work/typst/LICENSE" "$stage/licenses/Typst.txt"
install -m 644 "$work/typst/NOTICE" "$stage/licenses/Typst-NOTICE.txt"
install -m 644 src/lib/assets/fonts/OFL.txt "$stage/licenses/Source-Serif-4.txt"

pnpm build
cp -R build "$stage/"
cp package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc "$stage/"
pnpm --dir "$stage" install --prod --frozen-lockfile --ignore-scripts --prefer-offline
rm -- "$stage/.npmrc" "$stage/pnpm-lock.yaml" "$stage/pnpm-workspace.yaml"

{
	cat scripts/standalone-launcher.sh
	printf '__TYPSTDOCS_PAYLOAD__\n'
	tar -czf - -C "$stage" .
} > "$work/typstdocs"
chmod 755 "$work/typstdocs"
mv -f -- "$work/typstdocs" "$output"
printf '%s\n' "$output"
