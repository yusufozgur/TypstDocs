# TypstDocs

TypstDocs is a visual academic writing editor. It runs locally on
your browser. It supports figures, tables, equations, bibliographies, and more.
It allows you to easily export nice-looking documents in PDF or HTML format,
with couple well designed templates out of the box. The exports are powered by
the new typesetting language called Typst, which keeps the outputs much easily
customizable. If one wishes to customize their exports even further, there is an
option to export a Typst project directly.

You can **[try the demo in your
browser](https://yusufozgur.github.io/TypstDocs/?open=example.typdoc)**, no
installation is required for the demo.

<img src="docs/typstdocs-editor.png" alt="TypstDocs editor showing the first and second halves of the example manuscript" width="840">

Figure 1: TypstDocs, editor mode.

<img src="docs/typstdocs-preview.png" alt="TypstDocs preview showing both PDF pages of the example in the Preprint template" width="840">

Figure 2: TypstDocs, preview mode.

## Motivation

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

Figure 3: Example of classical two-pane setup in code-based typesetters. ([Image
Source and
license](https://commons.wikimedia.org/wiki/File:Screenshot_of_Overleaf.png))

## Equations

LaTeX equations are hard to read before they are compiled. Typst writes the same
equations with far fewer backslashes and braces, so the source stays close to
what you would write by hand:

| LaTeX                                                                                   | Typst                                                          |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `\frac{a + b}{\sqrt{1 + x^2}}`                                                          | `(a + b) / sqrt(1 + x^2)`                                      |
| `f(x) = \frac{1}{\sigma \sqrt{2\pi}} \exp\left(-\frac{(x - \mu)^2}{2\sigma^2}\right)`   | `f(x) = 1 / (sigma sqrt(2 pi)) exp(-(x - mu)^2 / (2 sigma^2))` |
| `R = \begin{pmatrix} \cos\theta & -\sin\theta \\ \sin\theta & \cos\theta \end{pmatrix}` | `R = mat(cos theta, -sin theta; sin theta, cos theta)`         |
| `g(x) = \begin{cases} x & \text{if } x \ge 0 \\ 0 & \text{otherwise} \end{cases}`       | `g(x) = cases(x &"if" x >= 0, 0 &"otherwise")`                 |

Fractions need only a slash, brackets grow with their content, and symbols go by
their names.

In TypstDocs, you write this notation inside the formatted page. Type `$x^2$` and
press Tab, and the equation takes its place in the sentence. Click an equation to
change it: a small editor opens below it, and the equation is redrawn as you
type. If something is wrong, the error is shown right there, so you never have to
search for it in a compiler log.

<img src="docs/typstdocs-equations.png" alt="Three equations in the TypstDocs editor. The last one is selected, and its Typst source is open in a small editor below it" width="560">

Figure 4: Editing an equation in TypstDocs. The page shows the last three
equations of the table.

## Android

TypstDocs also works on phones, without a computer. Open [the
site](https://yusufozgur.github.io/TypstDocs/) in Chrome and tap "Install app"
below the file list. Once the site says that it is ready to use offline, you can
write and export without a connection. The same steps work on a computer.

Tap "Open a folder" to edit the files in a folder of your phone directly. They
stay normal files, so other apps can open them, and a program like Syncthing can
keep them in sync with your computer. This needs Chrome, since some other
browsers, such as Brave, do not let websites open folders.

<img src="docs/typstdocs-android.png" alt="TypstDocs on a phone, with two screens of the editor and two of the preview, showing the start of the example manuscript and its equations" width="840">

Figure 5: TypstDocs on a phone, editor mode (left) and preview mode (right).

Without a folder, your files are stored in the browser, and clearing its site
data deletes them. When an update is ready, tap "Update now" below the file list.
It saves your work first.

## Building

Make sure nix is available.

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
glibc runtime(in debian, ubuntu, nixos, not in alpine) and a browser.

If you want a hot-reloaded server during development:

```sh
TYPSTDOCS_WORKSPACE=TARGET_PATH nix develop -c pnpm dev
```

### Browser version

TypstDocs can also run as a website without a server. Typst then runs in the
browser. Files are stored in a folder that you open, or only in that browser. In
that case, download a copy of your work.

```sh
nix develop -c pnpm build:web
```

This writes the site to `dist/web`. The first build compiles Typst, which takes
several minutes. The workflow in `.github/workflows/pages.yml` publishes the
site to GitHub Pages on every push to `main`, after you set Settings > Pages >
Source to "GitHub Actions".

## Features

**Writing**

- Edit the paper as a formatted page, with headings, lists, block quotes, code
  blocks and footnotes. Click the number of a footnote to read or change it, or show
  footnotes in the margin with the option in the Document tab.
- Link text to web and email addresses with Ctrl+K, also in captions, footnotes and
  author names.
- Drag figures, tables, equations and reference lists into place. The page scrolls
  while you drag to its top or bottom.
- Select text and type an opening bracket to enclose it, also in equations. Type
  `$` or `$$` to turn the selected text into an equation. Press Backspace after an inline
  equation, or Delete before it, to edit it as text again.
- Move a line or the selected lines with Alt+↑ and Alt+↓.
- Paste images with Ctrl+V, or drop them from other programs. They are saved
  beside the manuscript.
- Put several images in one figure and arrange them in rows. Drag an image to
  reorder it or move it to another figure, and drag its edge to resize it.
  Hold Shift to resize all images of the figure together, or click ↔ to make them
  equally wide. A single image then fills the text width.
- Write inline or block equations in Typst math notation. Type `$x^2$`
  or `$$x^2$$` and press Tab to accept the suggested inline or block equation.
  The suggestion returns when the cursor does.
  While you edit an equation, Tab continues after it.
  Equations render as you type, syntax errors are shown next to the equation, and a
  help button links to Typst's math reference.
- Copy text with equations, citations and footnotes into other programs, where they
  appear in Typst notation, such as `$x^2$` or `@smith2020`.
- Find and replace text, move around with the outline, collapse sections, and
  open two files side by side. The outline highlights the section in view, and an
  option in the Document tab shows it as lines beside the page. Another sets how many
  levels of headings it lists, and whether it includes figures, tables and equations.

**Citations and cross-references**

- Cite from your own BibTeX files, as "(Smith, 2020, p. 12)" or
  "Smith (2020)". The editor shows the authors of the second form.
- Type `@` and part of a citation key, author, title or caption to choose from a list. Enter
  inserts the reference, and Escape keeps the text.
- Cite and refer to other elements in the captions of figures and tables, too.
- See the reference list in APA style while you write.
- Refer to sections, figures, tables and equations by number. Click or drag the @ button below
  a figure, beside a heading or an equation, or in the outline to insert a reference. The numbers
  update when the document changes.
- See where each source, figure or section is cited.
- The status bar warns about citations and cross-references that point to nothing.
  Click the warning to list them, go to each one and choose a replacement. They show
  the name of what they pointed to, if it disappeared in the same browser.
- References to a section still work after it is cut and pasted elsewhere.

**Export**

- Preview and download the paper as PDF, HTML or Typst source.
- Choose between the Default and Preprint templates, in the preview or the Document tab.
- Export a Typst project as a `.zip` with its images and BibTeX files, ready to
  compile or customize.

**Files**

- Manuscripts are JSON files (`.typdoc`) in a folder on your computer.
- Create, rename, move and delete files in the sidebar. Manuscripts keep
  their images and BibTeX files when either of them moves.
- Continue with the files that were open last time.
- In the browser version, edit a folder of your phone or computer directly, or
  keep the files in the browser. Right-click a file or folder, or tap ⋮ on a phone,
  to download it.
- Changes save automatically, and unsaved work is also kept in the browser as a
  backup.
- If a manuscript changes somewhere else while you edit it, choose which version
  to use. The other one is kept too.

**Display**

- Switch between light and dark mode, or follow your device.
- On a phone, swipe sideways to open the sidebars.
