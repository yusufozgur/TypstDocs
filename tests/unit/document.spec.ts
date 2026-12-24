import { expect, test } from 'vitest';
import { createDocument } from '../../src/lib/document/defaults.js';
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
	doc.bibliographies = ['../shared/references.bib'];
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
		}
	];
	expect(parseDocument(serializeDocument(doc))).toEqual(doc);
});

test.each([0, 5])(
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
	{ bibliographies: ['/etc/refs.bib'] },
	{ bibliographies: ['C:/refs.bib'] },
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
