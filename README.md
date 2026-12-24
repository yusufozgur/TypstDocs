## Building

From a fresh checkout, install the pinned dependencies and build the standalone
Linux x86-64 executable:

```sh
nix develop -c pnpm install --frozen-lockfile
nix develop -c pnpm build:standalone
```

The executable is `dist/typstdocs-linux-x64`. Copy it to a compatible Linux
x86-64 system and run it with a workspace directory:

```sh
./typstdocs-linux-x64 ~/Research
```

The executable bundles Node.js and Typst. The target machine needs a compatible
glibc runtime and a browser.
