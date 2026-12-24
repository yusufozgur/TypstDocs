// HTML export discards page layout, including the contents of align and pad. The style sheets
// beside this file lay out the page by the classes below.
#let author-list = html.p(class: "authors", authors.join(", "))
#let abstract(body) = html.div(class: "abstract")[*Abstract* #body]
#show math.equation.where(block: true): it => html.div(class: "equation", it)
