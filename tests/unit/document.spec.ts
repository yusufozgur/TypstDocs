import { expect, test } from 'vitest';
import { createDocument } from '../../src/lib/document/defaults.js';
import { serializeTypst } from '../../src/lib/typst/serialize.js';
import { templates } from '../../src/lib/typst/templates/index.js';
import {
	parseDocument,
	serializeDocument,
	validateDocument
} from '../../src/lib/document/schema.js';

test('blank documents are independent and use readable JSON', () => {
	const doc = createDocument();
	doc.metadata.authors.push('Ada');
	expect(createDocument().metadata.authors).toEqual([]);
	const json = serializeDocument(doc);
	expect(json).toBe(JSON.stringify(doc, null, 2) + '\n');
	expect(parseDocument(json)).toEqual(doc);
});

const heading = { type: 'heading', attrs: { level: 2, id: 'intro' } } as const;
const text = { type: 'text', text: 'λ' } as const;

test('round trips Unicode metadata, relative paths, overrides and formatted text', () => {
	const doc = createDocument();
	doc.publication.options = { columns: 2 };
	doc.content.content = [
		{ type: 'title', content: [{ type: 'text', text: 'H₂O at λ = 532 nm' }] },
		{ ...heading, content: [text] },
		{
			type: 'paragraph',
			content: [
				...(['bold', 'italic', 'superscript', 'subscript'] as const).map((type) => ({
					...text,
					marks: [{ type }]
				})),
				{ type: 'hardBreak' }
			]
		},
		{ type: 'bibliography', attrs: { files: ['../shared/references.bib'] } },
		{ type: 'bibliography', attrs: { files: [] } }
	];
	expect(parseDocument(serializeDocument(doc))).toEqual(doc);
});

test.each([0, 6])(
	'rejects version %i before validating the rest of the document',
	(schemaVersion) => {
		expect(() => validateDocument({ schemaVersion })).toThrow(
			/Unsupported document schema version/
		);
	}
);
test('rejects invalid JSON', () => {
	expect(() => parseDocument('{')).toThrow(SyntaxError);
});
test.each([
	{ unknown: true },
	{ metadata: { ...createDocument().metadata, title: 123 } },
	{ bibliographies: [] },
	{ content: { type: 'paragraph' } },
	{ content: { type: 'doc' } },
	{ content: { type: 'doc', content: [text] } }
])('rejects malformed envelopes or trees %j', (fields) => {
	expect(() => validateDocument({ ...createDocument(), ...fields })).toThrow();
});
test.each([
	[heading, heading],
	[{ type: 'heading' }],
	[{ ...heading, attrs: { level: 7, id: 'x' } }],
	[{ ...heading, attrs: { ...heading.attrs, custom: true } }],
	[{ type: 'figure' }],
	[{ type: 'bibliography' }],
	[{ type: 'bibliography', attrs: { files: ['/etc/refs.bib'] } }],
	[{ type: 'bibliography', attrs: { files: ['C:/refs.bib'] } }],
	[{ type: 'title', content: [{ ...text, marks: [{ type: 'bold' }] }] }],
	[{ type: 'paragraph', content: [{ ...text, marks: [{ type: 'custom' }] }] }],
	[{ type: 'paragraph', content: [{ ...text, extra: 'preserve me' }] }]
])('rejects invalid blocks %j without repairing them', (...content) => {
	expect(() =>
		validateDocument({ ...createDocument(), content: { type: 'doc', content } })
	).toThrow();
});

test('rejects keys that would be silently stripped from publication options', () => {
	const doc = createDocument();
	doc.publication.options = { nested: { ['__proto__']: 'preserve me' } };
	expect(() => serializeDocument(doc)).toThrow();
});

function version4(content: object[]) {
	return JSON.stringify({
		...createDocument(),
		schemaVersion: 4,
		metadata: { authors: ['Ada'], language: 'en' },
		bibliographies: ['a.bib', 'b.bib'],
		content: { type: 'doc', content }
	});
}
const title = { type: 'title', content: [text] };
const paragraph = { type: 'paragraph' };
const references = { type: 'bibliography', attrs: { files: ['a.bib', 'b.bib'] } };

test.each([
	[
		[title, paragraph],
		[title, { type: 'authors' }, paragraph, references]
	],
	[[paragraph], [{ type: 'authors' }, paragraph, references]],
	[
		[{ type: 'bibliography' }, title, paragraph, { type: 'authors' }],
		[references, title, paragraph, { type: 'authors' }]
	]
])('moves version 4 authors and BibTeX files into blocks %#', (before, after) => {
	const doc = parseDocument(version4(before));
	expect(doc.content.content).toEqual(after);
	expect(doc.metadata.authors).toEqual(['Ada']);
	expect(doc).not.toHaveProperty('bibliographies');
});

test('exports each references block and only displayed authors', () => {
	const doc = createDocument();
	doc.metadata.authors = ['Ada'];
	doc.content.content = [
		{ type: 'bibliography', attrs: { files: ['a.bib'] } },
		{ type: 'bibliography', attrs: { files: [] } },
		{ type: 'bibliography', attrs: { files: ['b.bib'] } }
	];
	const source = serializeTypst(doc);
	expect(source.match(/#bibliography.*/g)).toEqual([
		'#bibliography(("a.bib",))',
		'#bibliography(("b.bib",))'
	]);
	expect(source).not.toContain('Ada');
	doc.content.content.push({ type: 'authors' });
	expect(serializeTypst(doc)).toContain('Ada');
});

test.each(Object.keys(templates))('the %s template uses the document font size', (template) => {
	const doc = createDocument();
	doc.publication.template = template;
	expect(serializeTypst(doc)).toContain('#let font-size = 12pt');
	doc.publication.options = { fontSize: 10.5 };
	const source = serializeTypst(validateDocument(doc));
	expect(source).toContain('#let font-size = 10.5pt');
	expect(source).not.toMatch(/size: [\d.]+pt/);
	doc.publication.options = { fontSize: 100 };
	expect(() => validateDocument(doc)).toThrow(/fontSize/);
});

test('HTML export avoids layout functions that discard their contents', () => {
	const doc = createDocument();
	doc.publication.template = 'preprint';
	doc.metadata.authors = ['Ada'];
	doc.content.content = [
		{ type: 'authors' },
		{ type: 'abstract', content: [text] },
		{
			type: 'figure',
			attrs: { id: 'f', caption: '', panels: [{ src: 'a.png', width: 50, breakBefore: false }] }
		}
	];
	expect(serializeTypst(doc)).toMatch(/align\(|pad\(|grid\(/);
	expect(serializeTypst(doc, true)).not.toMatch(/align\(|pad\(|grid\(/);
});

test('exports inline math within its paragraph and display math as a block', () => {
	const doc = createDocument();
	doc.content.content = [
		{ type: 'paragraph', content: [text, { type: 'inlineEquation', attrs: { source: ' x^2 ' } }] },
		{ type: 'equation', attrs: { id: 'e', source: 'y^2' } }
	];
	const source = serializeTypst(doc);
	expect(source).toContain('#($x^2$)');
	expect(source).toContain('$ y^2 $');
});
