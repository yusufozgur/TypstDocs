// A single-column layout in the style of common arXiv preprints.
#set page(
  paper: "us-letter",
  margin: 1in,
  numbering: "1",
  header: context if counter(page).get().first() > 1 {
    set text(size: small-size)
    manuscript-title
    v(-0.6em)
    line(length: 100%, stroke: 0.4pt)
  },
)
#set text(font: ("New Computer Modern", "Libertinus Serif"), size: font-size)
#set par(justify: true, leading: 0.55em, spacing: 1em)
#set heading(numbering: "1.1")
#show heading: set block(above: 1.6em, below: 0.9em)
#show heading: set text(size: subheading-size)
#show heading.where(level: 1): set text(size: heading-size)
#show title: set text(size: title-size, weight: "bold")
#show title: set align(center)
#show title: it => {
  block(width: 100%, stroke: (top: 2pt, bottom: 1pt), inset: (y: 16pt), it)
}
#show figure.caption: set text(size: small-size)
#set table(stroke: (x, y) => (top: if y == 1 { 0.5pt }))
#set table(align: left)
#show table: it => align(center, block(stroke: (y: 0.9pt), it))
#set bibliography(title: "References")
// Prose citations name the authors as in "Smith et al. [1]". The empty texts keep Typst from merging
// neighboring citations, which would skip this rule.
#show cite.where(form: "prose"): it => {
  text("")
  cite(it.key, form: "author", style: "chicago-author-date")
  text("")
  [~]
  cite(it.key, supplement: it.supplement)
  text("")
}
#show bibliography: set text(size: small-size)
#let author-list = block(
  width: 100%,
  above: 1.6em,
  below: 2em,
  align(center, authors.map(strong).join([ #h(2em) ])),
)
#let abstract(body) = {
  align(center, smallcaps(strong[Abstract]))
  pad(x: 0.5in, body)
}
