import { expect, test } from 'vitest';
import { findChoices, listChoices } from '../../src/lib/components/editor/reference-menu.svelte.js';

const work = (key: string, author: string, title: string) => ({
	key,
	authors: [author],
	title,
	year: '2020'
});
const choices = listChoices(
	[
		work('banana1', 'Smith', 'Fruit'),
		work('name1', 'Mädje', 'Typesetting'),
		work('name2', 'Doe', 'Napkins')
	],
	[
		{ id: 'h', kind: 'heading', level: 1, title: 'Natural methods', position: 1 },
		{ id: 'f', kind: 'figure', level: 2, title: 'Figure 1', detail: 'A frog @sec', position: 9 }
	]
);

test.each([
	['', ['banana1', 'name1', 'name2', 'h', 'f']],
	// Keys that start with the text come before titles, and those before matches inside words.
	['na', ['name1', 'name2', 'h', 'banana1']],
	['NAME2', ['name2']],
	['madje', ['name1']],
	['figure1', ['f']],
	['frog', ['f']],
	['section', ['h']],
	['nothing', []]
])('finds the references for @%s', (query, expected) => {
	expect(findChoices(choices, query).map(({ value }) => value)).toEqual(expected);
});
