import { expect, test } from 'vitest';
import { listEntries } from '../../src/lib/typst/bibtex.js';

test('reads the authors, title and year of BibTeX entries', () => {
	const source = String.raw`
@string{press = "Press"}
@article{muller2020,
  author = {M{\"u}ller, Anna and Jos\'e Garc{\'\i}a and {World Health Organization}},
  title = "The {DNA} of \emph{things} \& more",
  booktitle = {Not this},
  year = 2020,
}
@book(plain, editor={Ada Lovelace}, title={A {Nested {Title}}}, date={1999-05-01})
@misc{empty,
}`;
	expect(listEntries(source)).toEqual([
		{
			key: 'muller2020',
			authors: ['Müller', 'García', 'World Health Organization'],
			title: 'The DNA of things & more',
			year: '2020'
		},
		{ key: 'plain', authors: ['Lovelace'], title: 'A Nested Title', year: '1999' },
		{ key: 'empty', authors: [], title: '', year: '' }
	]);
});

test('reads unfinished entries without failing', () => {
	expect(
		listEntries('@book{open, title={Never closed, author={A}\n@book{next, title={N}}')
	).toEqual([
		{ key: 'open', authors: ['A'], title: '', year: '' },
		{ key: 'next', authors: [], title: 'N', year: '' }
	]);
});
