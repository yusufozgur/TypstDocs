import { expect, test } from 'vitest';
import { createDocument } from '../../src/lib/document/defaults.js';
import { validateDocument } from '../../src/lib/document/schema.js';
import { compileTypst } from '../../src/lib/server/typst.js';
import { formatReferences } from '../../src/lib/typst/publish.js';
import { serializeTypst } from '../../src/lib/typst/serialize.js';

const works = `
@article{many, title={Many}, author={Ash, Ada and Birch, Bob and Cedar, Cy and Dogwood, Di}, year={2020}}
@article{two, title={Two}, author={Elm, Eve and Fir, Flo}, year={2021}}
`;

const cite = (key: string, form: 'parenthetical' | 'prose', supplement = '') => ({
	type: 'citation' as const,
	attrs: { key, form, supplement }
});
const space = { type: 'text' as const, text: ' ' };

// Compiles both styles to HTML, which shows the text of the citations.
test.each([
	['PDF', false],
	['HTML', true]
])('shortens the authors of prose citations in a preprint as %s', async (_format, html) => {
	const doc = createDocument();
	doc.publication.template = 'preprint';
	doc.content.content = [
		{
			type: 'paragraph',
			content: [
				cite('two', 'parenthetical'),
				space,
				cite('many', 'prose', 'p. 3'),
				space,
				cite('two', 'prose')
			]
		},
		{ type: 'bibliography', attrs: { files: ['works.bib'] } }
	];
	const page = await compileTypst(
		'html',
		serializeTypst(doc, html),
		new Map([['works.bib', new TextEncoder().encode(works)]]),
		{ signal: AbortSignal.timeout(15000), systemFonts: false }
	);
	const text = new TextDecoder()
		.decode(page)
		.replace(/<[^>]*>/gu, '')
		.replace(/&nbsp;|&#xa0;|\s+/giu, ' ');
	expect(text).toContain('[1] Ash et al. [2, p. 3] Elm and Fir [1]');
	// The reference list still names everyone.
	expect(text).toContain('A. Ash, B. Birch, C. Cedar, and D. Dogwood');
});

test.each([
	['PDF', false],
	['HTML', true]
])('shows citations and cross-references in captions as %s', async (_format, html) => {
	const doc = createDocument();
	const cell = { type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'Cell' }] };
	doc.content.content = [
		{ type: 'heading', attrs: { id: 'h', level: 1 }, content: [{ type: 'text', text: 'Data' }] },
		{
			type: 'table',
			attrs: {
				id: 't',
				caption: [
					{ type: 'text', text: 'From ' },
					cite('two', 'prose'),
					space,
					{ type: 'crossReference', attrs: { target: 'h' } }
				]
			},
			content: [
				{
					type: 'tableRow',
					content: [
						{
							type: 'tableCell',
							attrs: { colspan: 1, rowspan: 1, colwidth: null },
							content: [cell]
						}
					]
				}
			]
		},
		{ type: 'bibliography', attrs: { files: ['works.bib'] } }
	] as typeof doc.content.content;
	const page = await compileTypst(
		'html',
		serializeTypst(validateDocument(doc), html),
		new Map([['works.bib', new TextEncoder().encode(works)]]),
		{ signal: AbortSignal.timeout(15000), systemFonts: false }
	);
	const text = new TextDecoder()
		.decode(page)
		.replace(/<[^>]*>/gu, '')
		.replace(/&nbsp;|&#xa0;|\s+/giu, ' ');
	expect(text).toMatch(/From \S.*Section 1/u);
	expect(text).toContain('Two');
});

test('lists the references of each block in the order of the exports', async () => {
	const lists = async (blocks: string[][], cited: string[][]) => {
		const request = new Request('http://localhost/api/references', {
			method: 'POST',
			body: JSON.stringify({ path: 'paper.typdoc', blocks, cited })
		});
		const read = () => Promise.resolve(new TextEncoder().encode(works));
		const response = await formatReferences(request, { read, compile: compileTypst });
		expect(response.status).toBe(200);
		return (await response.text())
			.split('role="doc-bibliography"')
			.slice(1)
			.map((list) => [...list.matchAll(/Many|Two/gu)].map(([title]) => title));
	};
	expect(await lists([['works.bib']], [['two', 'many'], []])).toEqual([['Two', 'Many']]);
	expect(await lists([['works.bib']], [['many'], ['two', 'gone']])).toEqual([['Many', 'Two']]);
	expect(await lists([['a.bib'], ['b.bib']], [['two'], ['many'], []])).toEqual([['Two'], ['Many']]);
});
