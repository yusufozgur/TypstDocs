import { expect, test } from 'vitest';
import { createDocument } from '../../src/lib/document/defaults.js';
import { validateDocument } from '../../src/lib/document/schema.js';
import { compileTypst } from '../../src/lib/server/typst.js';
import { serializeTypst } from '../../src/lib/typst/serialize.js';
import { templates } from '../../src/lib/typst/templates/index.js';

const works = `
@article{ash, title={Frogs}, author={Ash, Ada}, year={2020}}
@article{elm, title={Toads}, author={Elm, Eve}, year={2021}}
`;
const words = (text: string) => ({ type: 'text', text });
const paragraph = (...content: object[]) => ({ type: 'paragraph', content });
const heading = (id: string, level: number, ...content: object[]) => ({
	type: 'heading',
	attrs: { id, level },
	content
});
const cite = (key: string, form = 'parenthetical') => ({
	type: 'citation',
	attrs: { key, form, supplement: '' }
});
const references = { type: 'bibliography', attrs: { files: ['works.bib'] } };
const options = () => ({ signal: AbortSignal.timeout(15000), systemFonts: false });

function source(template: string, content: object[], html: boolean) {
	const doc = { ...createDocument(), content: { type: 'doc', content } };
	doc.publication.template = template;
	return serializeTypst(validateDocument(doc), html);
}

// The text of an export. Typst's HTML shows it for the rules of both formats.
async function read(template: string, content: object[], html: boolean) {
	const files = new Map([['works.bib', new TextEncoder().encode(works)]]);
	const page = await compileTypst('html', source(template, content, html), files, options());
	return new TextDecoder()
		.decode(page)
		.replace(/<head>.*?<\/head>/su, '')
		.replace(/<[^>]*>/gu, '')
		.replace(/&nbsp;|&#xa0;|\s+/giu, ' ');
}

const styles = Object.keys(templates).flatMap((name) => [
	{ name, html: false },
	{ name, html: true }
]);

test.each(styles)('numbers all headings in $name, html: $html', async ({ name, html }) => {
	const see = (target: string) => ({ type: 'crossReference', attrs: { target } });
	const content = [
		{ type: 'contents' },
		heading('a', 1, words('Intro')),
		heading('b', 2, words('Ponds')),
		paragraph(words('See '), see('a'), words(', '), see('b'), words('; '), cite('ash')),
		references,
		heading('c', 1, words('After'))
	];
	const text = await read(name, content, html);
	expect(text).toMatch(/1\. ?Intro ?1\.1 ?Ponds ?See Section 1, Section 1\.1;/u);
	expect(text).toMatch(/2\. ?(References|Bibliography)/u);
	expect(text).toMatch(/3\. ?After ?$/u);
	expect(text).not.toMatch(/\d\.? ?Contents/u);
});

test.each(styles)(
	'keeps notes and citations out of the contents of $name, html: $html',
	async ({ name, html }) => {
		const note = { type: 'footnote', attrs: { note: [words('In May.')] } };
		const content = [
			{ type: 'contents' },
			heading('a', 1, words('Intro')),
			paragraph(words('First '), cite('ash')),
			heading('b', 1, words('Frogs '), cite('elm'), note),
			references
		];
		const text = await read(name, content, html);
		expect(text).toContain('First [1]');
		expect(text.match(/Frogs \[2\]/gu)).toHaveLength(1);
		expect(text.match(/In May\./gu)).toHaveLength(1);
	}
);

test.each(styles)('keeps prose citations apart in $name, html: $html', async ({ name, html }) => {
	const neighbours = [cite('elm'), words(' '), cite('ash', 'prose'), cite('elm')];
	const text = await read(name, [paragraph(...neighbours), references], html);
	expect(text).toMatch(/\[1\] \S*.*Ash \[2\]\[1\]/u);
});

test('fits a tall image on the page with its caption', async () => {
	const image = (height: number) =>
		new TextEncoder().encode(
			'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="' + height + '"/>'
		);
	const panels = [{ src: 'tall.svg', width: 100, breakBefore: false }];
	const figure = { type: 'figure', attrs: { id: 'f', panels, caption: [words('Calls')] } };
	// Typst writes an SVG only if everything is on one page. What follows the caption must also be
	// above the bottom margin, or else the image covers the caption.
	const check = `#metadata(none)<end>
#context assert(locate(<end>).position().y < page.height - 90pt)`;
	for (const height of [50, 400])
		for (const name of Object.keys(templates)) {
			const files = new Map([['tall.svg', image(height)]]);
			const typst = source(name, [figure], false) + check;
			await expect(compileTypst('svg', typst, files, options())).resolves.toBeTruthy();
		}
});

test('exports despite many warnings', async () => {
	const lines = Array.from({ length: 600 }, (_, i) => '#text(font: "missing ' + i + '")[a]');
	await expect(compileTypst('pdf', lines.join('\n'), new Map(), options())).resolves.toBeTruthy();
});
