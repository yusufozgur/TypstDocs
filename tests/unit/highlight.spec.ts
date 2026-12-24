import { expect, test } from 'vitest';
import { highlightTypst } from '../../src/lib/typst/highlight.js';

function kinds(source: string) {
	const tokens = highlightTypst(source);
	expect(tokens.map((token) => token.text).join('')).toBe(source);
	return tokens.filter((token) => token.kind).map(({ kind, text }) => [kind, text]);
}

test('colors settings, calls, lengths and math', () => {
	expect(kinds('#show title: set text(size: 1.7 * font-size, fill: 10pt)\n$ x_1 $')).toEqual([
		['keyword', '#show'],
		['parameter', 'title'],
		['keyword', 'set'],
		['function', 'text'],
		['parameter', 'size'],
		['number', '1.7'],
		['parameter', 'fill'],
		['number', '10pt'],
		['math', '$ x_1 $']
	]);
});

test('leaves code-like text and escaped quotes inside strings alone', () => {
	const string = String.raw`"set \"x\" to $5 (or #let y: 2) \\"`;
	expect(kinds('#text(' + string + ')#label("a")')).toEqual([
		['function', '#text'],
		['string', string],
		['function', '#label'],
		['string', '"a"']
	]);
});
