// HTML export discards page layout, including the contents of align and pad.
#let author-list = par(authors.join(", "))
#let abstract(body) = block[*Abstract* #body]
