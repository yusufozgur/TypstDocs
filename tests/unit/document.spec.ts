import { expect, test } from 'vitest';
import { parseCaption, parseText, textOf } from '../../src/lib/document/linked-text.js';
import { createDocument } from '../../src/lib/document/defaults.js';
import { math, serializeTypst } from '../../src/lib/typst/serialize.js';
import { templates } from '../../src/lib/typst/templates/index.js';
import {
	parseDocument,
	serializeDocument,
	validateDocument
} from '../../src/lib/document/schema.js';

test('blank documents are independent and use readable JSON', () => {
	const doc = createDocument();
	doc.metadata.authors.push(textOf('Ada'));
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

test.each([0, 11])(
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
	expect(doc.metadata.authors).toEqual([textOf('Ada')]);
	expect(doc).not.toHaveProperty('bibliographies');
});

test('exports each references block and only displayed authors', () => {
	const doc = createDocument();
	doc.metadata.authors = [textOf('Ada')];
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
	doc.metadata.authors = [textOf('Ada')];
	doc.content.content = [
		{ type: 'authors' },
		{ type: 'abstract', content: [text] },
		{
			type: 'figure',
			attrs: { id: 'f', caption: [], panels: [{ src: 'a.png', width: 50, breakBefore: false }] }
		}
	];
	expect(serializeTypst(doc)).toMatch(/align\(|pad\(|grid\(/);
	const html = serializeTypst(doc, true);
	expect(html).not.toMatch(/align\(|pad\(|grid\(/);
	expect(html).toContain('style: "width: 50%"');
	expect(html).toContain('#set heading(numbering: "1.1")');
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

const cell = <T extends 'tableCell' | 'tableHeader'>(type: T) => ({
	type,
	attrs: { colspan: 1 as const, rowspan: 1 as const, colwidth: null },
	content: [{ type: 'paragraph' as const, content: [text] }]
});
const rows = [
	{ type: 'tableRow' as const, content: [cell('tableHeader')] },
	{ type: 'tableRow' as const, content: [cell('tableCell')] }
];

test('gives version 5 tables an identifier and citations the parenthetical form', () => {
	const citation = { type: 'citation', attrs: { key: 'ada' }, marks: [{ type: 'bold' }] };
	const quoted = { type: 'blockquote', content: [{ ...paragraph, content: [citation] }] };
	const table = { type: 'table', content: rows };
	const { content } = parseDocument(
		JSON.stringify({
			...createDocument(),
			schemaVersion: 5,
			content: { type: 'doc', content: [table, quoted, table] }
		})
	).content;
	expect(content[1]).toMatchObject({
		content: [
			{
				content: [{ ...citation, attrs: { key: 'ada', form: 'parenthetical', supplement: '' } }]
			}
		]
	});
	const ids = content.flatMap((block) => (block.type === 'table' ? [block.attrs.id] : []));
	expect(new Set(ids).size).toBe(2);
	expect(content[0]).toMatchObject({ attrs: { caption: [] }, content: rows });
});

test('exports tables as numbered figures that references can target', () => {
	const doc = createDocument();
	expect(serializeTypst(doc)).not.toContain('kind: table');
	doc.content.content = [
		{ type: 'table', attrs: { id: 't', caption: textOf('Say "hi"') }, content: rows },
		{ type: 'paragraph', content: [{ type: 'crossReference', attrs: { target: 't' } }] }
	];
	const source = serializeTypst(validateDocument(doc));
	expect(source).toContain('#figure(table(columns: 1, table.header([#text("λ")]), [#text("λ")])');
	expect(source).toContain('caption: [#text("Say \\"hi\\"")])#label("t")');
	expect(source).toContain('#ref(label("t"))');
});

test('exports parenthetical and prose citations with the cited place', () => {
	const doc = createDocument();
	const cite = (form: 'parenthetical' | 'prose', supplement: string) => ({
		type: 'citation' as const,
		attrs: { key: 'ada', form, supplement }
	});
	doc.content.content = [
		{ type: 'paragraph', content: [cite('parenthetical', ' '), cite('prose', 'p. 12 ')] }
	];
	expect(serializeTypst(validateDocument(doc))).toContain(
		'#cite(label("ada"))#text("")#cite(label("ada"), form: "prose", supplement: "p. 12")'
	);
});

test('leaves invisible characters out of exports', () => {
	const doc = createDocument();
	const text = 'a\u0002b\u007f\tc';
	doc.content.content = [
		{ type: 'title', content: [{ type: 'text', text }] },
		{ type: 'paragraph', content: [{ type: 'text', text }] },
		{ type: 'codeBlock', content: [{ type: 'text', text: text + '\n' }] },
		{ type: 'equation', attrs: { id: 'e', source: 'x\u0002 + y' } }
	];
	const source = serializeTypst(validateDocument(doc));
	expect(source).toContain('#let manuscript-title = "ab\\u{9}c"');
	expect(source).toContain('#text("ab\\u{9}c")');
	expect(source).toContain('#raw("ab\\u{9}c\\u{a}"');
	expect(source).toContain('$ x + y $');
});

test('allows line breaks in math but no code', () => {
	expect(math('a &= b \\\n &= c')).toBe('$ a &= b \\\n &= c $');
	expect(math('a \\', false)).toBe('$a \\ $');
	for (const source of ['#a', 'a $', 'a \\$', '/* a', 'a \t b'])
		expect(() => math(source)).toThrow();
});

const note = { type: 'comment', attrs: { id: 'c', text: 'Why?' } };

test.each([6, 7, 8, 9])('opens version %i documents unchanged', (schemaVersion) => {
	const { content } = createDocument();
	const document = { ...createDocument(), content, schemaVersion };
	expect(parseDocument(JSON.stringify(document)).content).toEqual(content);
});

test('keeps comments in the manuscript and leaves them out of exports', () => {
	const marked = (value: string, ...marks: object[]) => ({ type: 'text', text: value, marks });
	const blocks = (comment: object[]) => [
		{ type: 'title', content: [{ type: 'text', text: 'A ' }, marked('title', ...comment)] },
		{
			type: 'paragraph',
			content: [
				{ type: 'text', text: 'Some "quo' },
				marked('ted" ', ...comment),
				marked('bold', { type: 'bold' }, ...comment)
			]
		},
		{ type: 'codeBlock', content: [marked('let ', ...comment), { type: 'text', text: 'x' }] }
	];
	const document = {
		...createDocument(),
		content: { type: 'doc', content: blocks([note]) }
	};
	const json = JSON.stringify(document);
	expect(JSON.parse(serializeDocument(parseDocument(json)))).toEqual(document);
	const source = serializeTypst(parseDocument(json));
	expect(source).not.toContain('Why?');
	expect(source).toContain('#let manuscript-title = "A title"');
	expect(source).toContain('#text("Some \\"quoted\\" ")#strong(text("bold"))');
	expect(source).toContain('#raw("let x", block: true)');
});

const linked = (href: string, ...marks: object[]) => ({
	type: 'paragraph',
	content: [{ ...text, marks: [{ type: 'link', attrs: { href } }, ...marks] }]
});

test('stores links and exports them underlined', () => {
	const block = linked('https://example.com/?q="a"', { type: 'bold' }, note);
	const document = { ...createDocument(), content: { type: 'doc', content: [block] } };
	const parsed = parseDocument(JSON.stringify(document));
	expect(JSON.parse(serializeDocument(parsed))).toEqual(document);
	expect(serializeTypst(parsed)).toContain(
		'#strong(link("https://example.com/?q=\\"a\\"", underline(text("λ"))))'
	);
});

test('leaves elements that are links themselves out of a link', () => {
	const marks = [{ type: 'link', attrs: { href: 'https://example.com' } }];
	const reference = { type: 'crossReference', attrs: { target: 'intro' }, marks };
	const content = { type: 'doc', content: [heading, { type: 'paragraph', content: [reference] }] };
	const source = serializeTypst(validateDocument({ ...createDocument(), content }));
	expect(source).toContain('#ref(label("intro"))');
	expect(source).not.toContain('link(');
});

test.each(['javascript:alert(1)', 'file:///etc/passwd', '#intro', 'https://a b', ''])(
	'rejects a link to %j',
	(href) => {
		const content = { type: 'doc', content: [linked(href)] };
		expect(() => validateDocument({ ...createDocument(), content })).toThrow();
	}
);

test('exports only a space between citations as markup, so that Typst merges them', () => {
	const cite = (key: string) => ({
		type: 'citation' as const,
		attrs: { key, form: 'parenthetical' as const, supplement: '' }
	});
	const text = (value: string) => ({ type: 'text' as const, text: value });
	const document = createDocument();
	document.content.content = [
		{
			type: 'paragraph',
			content: [text(' '), cite('a'), text(' '), cite('b'), text(', '), cite('c'), text(' ')]
		}
	];
	expect(serializeTypst(document)).toContain(
		'#text(" ")#cite(label("a")) #cite(label("b"))#text(", ")#cite(label("c"))#text(" ")'
	);
});

const site = { type: 'link' as const, attrs: { href: 'https://example.com' } };
const linkedText = [
	{ type: 'text' as const, text: 'By ' },
	{ type: 'text' as const, text: 'Ada', marks: [site] }
];

test('turns the captions, footnotes and authors of version 8 into text that can hold links', () => {
	const footnote = (note: unknown) => ({ type: 'footnote', attrs: { note } });
	const figure = (caption: unknown) => ({
		type: 'figure',
		attrs: { id: 'f', panels: [], caption }
	});
	const table = (caption: unknown, note: unknown) => ({
		type: 'table',
		attrs: { id: 't', caption },
		content: [
			{
				type: 'tableRow',
				content: [
					{ ...cell('tableCell'), content: [{ type: 'paragraph', content: [footnote(note)] }] }
				]
			}
		]
	});
	const old = {
		...createDocument(),
		schemaVersion: 8,
		metadata: { authors: ['Ada', 'Grace'], language: 'en' },
		content: { type: 'doc', content: [figure('A "plot"'), table('', 'See\nbelow')] }
	};
	const { metadata, content } = parseDocument(JSON.stringify(old));
	expect(metadata.authors).toEqual([textOf('Ada'), textOf('Grace')]);
	expect(content.content).toEqual([figure(textOf('A "plot"')), table([], textOf('See\nbelow'))]);
});

test('exports links in captions, footnotes and author names', () => {
	const doc = createDocument();
	doc.metadata.authors = [linkedText, textOf('Grace')];
	doc.content.content = [
		{ type: 'authors' },
		{ type: 'table', attrs: { id: 't', caption: linkedText }, content: rows },
		{ type: 'paragraph', content: [{ type: 'footnote', attrs: { note: linkedText } }] }
	];
	expect(JSON.parse(serializeDocument(doc))).toEqual(doc);
	const source = serializeTypst(doc);
	const text = '#text("By ")#link("https://example.com", underline(text("Ada")))';
	expect(source).toContain('caption: [' + text + ']');
	expect(source).toContain('#footnote([' + text + '])');
	expect(source).toContain('#let authors = ([' + text + '], [#text("Grace")],)');
	expect(source).toContain('author: ("By Ada", "Grace",))');
});

test('reads copied text without keeping what it cannot store', () => {
	expect(parseText(JSON.stringify(linkedText))).toEqual(linkedText);
	const unsafe = [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }];
	const parts = [null, 1, { text: '' }, { type: 'image', text: 'a', marks: unsafe, extra: true }];
	expect(parseText(JSON.stringify(parts))).toEqual(textOf('a'));
	expect(parseText('{')).toEqual([]);
	expect(parseText()).toEqual([]);
});

const caption = [
	{ type: 'text' as const, text: 'From ' },
	{
		type: 'citation' as const,
		attrs: { key: 'ada', form: 'prose' as const, supplement: 'p. 2' },
		marks: [site]
	},
	{ type: 'crossReference' as const, attrs: { target: 'intro' } }
];

test('stores and exports citations and cross-references in captions', () => {
	const doc = createDocument();
	doc.publication.template = 'default';
	doc.content.content = [
		{ ...heading, type: 'heading' },
		{ type: 'table', attrs: { id: 't', caption }, content: rows }
	] as typeof doc.content.content;
	expect(parseDocument(serializeDocument(doc))).toEqual(doc);
	const source = serializeTypst(doc);
	expect(source).toContain(
		'caption: [#text("From ")#cite(label("ada"), form: "prose", supplement: "p. 2")#ref(label("intro"))]'
	);
});

test('rejects what captions cannot show', () => {
	const document = (part: object) => ({
		...createDocument(),
		content: {
			type: 'doc',
			content: [{ type: 'table', attrs: { id: 't', caption: [part] }, content: rows }]
		}
	});
	const [, citation] = caption;
	expect(() => validateDocument(document(citation))).not.toThrow();
	for (const part of [
		{ type: 'footnote', attrs: { note: [] } },
		{ ...citation, marks: [{ type: 'bold' }] },
		{ ...citation, attrs: { key: ' ', form: 'prose', supplement: '' } }
	])
		expect(() => validateDocument(document(part))).toThrow();
});

test('reads copied captions with their references, which footnotes drop', () => {
	const json = JSON.stringify([...caption, { type: 'citation', attrs: { key: ' ' } }, null]);
	expect(parseCaption(json)).toEqual(caption);
	expect(parseText(json)).toEqual(textOf('From '));
});
