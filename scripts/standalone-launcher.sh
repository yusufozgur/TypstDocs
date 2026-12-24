#!/bin/sh
set -eu

if [ "$(uname -s)" != Linux ] || [ "$(uname -m)" != x86_64 ]; then
	echo "This TypstDocs release requires Linux x86-64." >&2
	exit 1
fi

umask 077
cache="${XDG_CACHE_HOME:-$HOME/.cache}/typstdocs"
checksum=$(sha256sum < "$0")
runtime="$cache/${checksum%% *}"

if [ ! -x "$runtime/bin/node" ]; then
	mkdir -p "$cache"
	staging=$(mktemp -d "$cache/.unpack.XXXXXXXX")
	trap 'rm -rf -- "$staging"' EXIT
	trap 'exit 1' HUP INT TERM
	payload=$(awk '/^__TYPSTDOCS_PAYLOAD__$/ { print NR + 1; exit }' "$0")
	test -n "$payload"
	tail -n "+$payload" "$0" | tar --no-same-owner --no-same-permissions -xzf - -C "$staging"
	test -x "$staging/bin/node"
	test -x "$staging/bin/typst"
	# Another launcher may have installed this exact release first.
	mv -T -- "$staging" "$runtime" || test -x "$runtime/bin/node"
fi

export PATH="$runtime/bin:$PATH"
exec "$runtime/bin/node" "$runtime/build/cli/index.js" "$@"
