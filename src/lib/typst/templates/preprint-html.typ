#set heading(numbering: "1.1")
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
