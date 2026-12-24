#set page(paper: "a4", numbering: "1")
#set text(font: "Libertinus Serif", size: font-size)
#show heading: set text(size: font-size)
#show heading.where(level: 1): set text(size: heading-size)
#show heading.where(level: 2): set text(size: subheading-size)
#show title: set text(size: title-size, weight: "bold")
#let author-list = align(center, authors.join(", "))
#let abstract(body) = block(inset: 12pt)[*Abstract* #body]
