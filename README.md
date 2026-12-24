# TypstDocs

TypstDocs is a 

As a computational researcher, I have found most typesetting options available
to be inconvenient. Word and google docs are the most used typesetters, but
writing equations is cumbersome, and their exports need much work to make it
look good. LaTex was most common for researchers but world is moving to
alternatives with vastly better experience, like Typst. Typst is good for
writing up pretty documents easily. However, code based typesetting solutions,
be it Typst or LaTex, they are distracting while writing the document as their
usual workflow involve two-pane setup, one being the code and one being the
previews. A huge disadvantage of the usual two-pane setup in my experience was
that it is inherently distracting. The eyes of the writer keeps moving between
two views of the same document, creating friction while writing. There are
visual editing option like SciFlow, which combines a visual editor with various
export options for nicely typesetted papers. To write my papers, I envisioned a
similar visual editor but with Typst exports. This way we will get better
writing experience, and an easier way to produce the final typesetted paper.


<img src="docs/overleaf-screenshot.png" alt="Overleaf editor with LaTeX source and a PDF preview" width="360">

Figure 1: Example of classical two-pane setup in code-based typesetters. ([Image
Source and
license](https://commons.wikimedia.org/wiki/File:Screenshot_of_Overleaf.png))

<img src="docs/typstdocs-editor.png" alt="TypstDocs editor showing the first and second halves of the example manuscript" width="840">

Figure 2: TypstDocs, editor mode.

<img src="docs/typstdocs-preview.png" alt="TypstDocs preview showing both PDF pages of the example in the Preprint template" width="840">

Figure 3: TypstDocs, preview mode.


## Building

Make sure nix is available.

```sh
nix develop -c pnpm install --frozen-lockfile
nix develop -c pnpm build:standaloneV
```

The executable is `dist/typstdocs-linux-x64`. Copy it to a compatible Linux
x86-64 system and run it with a workspace directory:

```sh
./typstdocs-linux-x64 ~/Research
```

The executable bundles Node.js and Typst. The target machine needs a compatible
glibc runtime(in debian, ubuntu, nixos, not in alpine) and a browser.

If you want a hot-reloaded server during development:
```sh
nix develop -c pnpm dev
```
