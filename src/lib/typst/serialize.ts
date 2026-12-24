import type { TypDoc, Inline, Panel } from '../document/typdoc.generated.js';
import { fontSizes, textScale } from '../document/typography.js';

function quote(value: string) {
	return (
		'"' +
		Array.from(value, (c) =>
			c.charCodeAt(0) < 32
				? '\\u{' + c.charCodeAt(0).toString(16) + '}'
				: c === '"' || c === '\\'
					? '\\' + c
					: c
		).join('') +
		'"'
	);
}

export function math(source: string, block = true) {
	// Accept math notation only. Never evaluate arbitrary Typst code.
	if (
		!source.trim() ||
		Array.from(source).some((c) => c.charCodeAt(0) < 32) ||
		/[#$\\]|\/\/|\/\*|\*\//u.test(source)
	)
		throw new Error('Use math notation without code, comments or dollar signs.');
	// Typst treats spaces inside the dollar signs as a request for a display equation.
	return block ? '$ ' + source + ' $' : '$' + source.trim() + '$';
}

function inline(nodes: Inline = []) {
	return nodes
		.map((node) => {
			let expr: string;
			switch (node.type) {
				case 'text':
					expr = 'text(' + quote(node.text) + ')';
					break;
				case 'hardBreak':
					expr = 'linebreak()';
					break;
				case 'footnote':
					expr = 'footnote(' + quote(node.attrs.note) + ')';
					break;
				case 'citation':
					expr = 'cite(label(' + quote(node.attrs.key) + '))';
					break;
				case 'crossReference':
					expr = 'ref(label(' + quote(node.attrs.target) + '))';
					break;
				case 'inlineEquation':
					expr = '(' + math(node.attrs.source, false) + ')';
					break;
			}
			const functions = { bold: 'strong', italic: 'emph', superscript: 'super', subscript: 'sub' };
			for (const mark of node.marks ?? []) expr = functions[mark.type] + '(' + expr + ')';
			return '#' + expr;
		})
		.join('');
}

function figure(panels: Panel[], html: boolean) {
	if (!panels.length) throw new Error('Add an image to the empty figure.');
	const rows: Panel[][] = [];
	for (const panel of panels) {
		if (!rows.length || panel.breakBefore) rows.push([]);
		rows.at(-1)!.push(panel);
	}
	let i = 0;
	return rows
		.map((row) => {
			const columns = row.map((p) => p.width + 'fr').join(', ');
			const cells = row.map(
				(panel) =>
					'[ #image(' +
					quote(panel.src) +
					', width: ' +
					(row.length === 1 ? panel.width : 100) +
					'%) ' +
					(panels.length > 1 ? String.fromCharCode(97 + i++) + '.' : '') +
					']'
			);
			// Typst's HTML export ignores grids and their contents.
			if (html) return cells.map((cell) => '#box' + cell).join(' ');
			return '#grid(columns: (' + columns + ',), gutter: 8pt, ' + cells.join(', ') + ')';
		})
		.join('\n\n');
}

type Block = TypDoc['content']['content'][number];

function titleText(block: Extract<Block, { type: 'title' }>) {
	return block.content?.map((node) => node.text).join('') ?? '';
}

function basicBlock(
	block: Extract<
		Block,
		{
			type: 'paragraph' | 'blockquote' | 'codeBlock' | 'bulletList' | 'orderedList' | 'table';
		}
	>
): string {
	switch (block.type) {
		case 'paragraph':
			return inline(block.content) || '#v(1em)';
		case 'blockquote':
			return '#quote(block: true)[' + block.content.map(basicBlock).join('\n\n') + ']';
		case 'codeBlock':
			return '#raw(' + quote(block.content?.[0]?.text ?? '') + ', block: true)';
		case 'bulletList':
		case 'orderedList': {
			const items = block.content.map(
				(item) => '[' + item.content.map(basicBlock).join('\n\n') + ']'
			);
			return '#' + (block.type === 'bulletList' ? 'list' : 'enum') + '(' + items.join(', ') + ')';
		}
		case 'table': {
			const [first, ...rest] = block.content;
			const cell = (value: (typeof first.content)[number]) =>
				'[' + value.content.map(basicBlock).join('\n\n') + ']';
			const rows = first.content.every((value) => value.type === 'tableHeader')
				? [
						'table.header(' + first.content.map(cell).join(', ') + ')',
						...rest.flatMap((row) => row.content.map(cell))
					]
				: block.content.flatMap((row) => row.content.map(cell));
			return '#table(columns: ' + first.content.length + ', ' + rows.join(', ') + ')';
		}
	}
}

type ContentNode = { type: string; content?: ContentNode[] };

function hasCrossReference(node: ContentNode): boolean {
	return node.type === 'crossReference' || !!node.content?.some(hasCrossReference);
}

function sized(scale: number) {
	return scale === 1 ? 'font-size' : scale + ' * font-size';
}

const preprintScale = textScale('preprint');
const defaultScale = textScale('default');

// A single-column layout in the style of common arXiv preprints.
const preprintStyle = `#set page(
  paper: "us-letter",
  margin: 1in,
  numbering: "1",
  header: context if counter(page).get().first() > 1 {
    set text(size: ${sized(preprintScale.small)})
    manuscript-title
    h(1fr)
    smallcaps("A Preprint")
    v(-0.6em)
    line(length: 100%, stroke: 0.4pt)
  },
)
#set text(font: ("New Computer Modern", "Libertinus Serif"), size: font-size)
#set par(justify: true, leading: 0.55em, spacing: 1em)
#set heading(numbering: "1.1")
#show heading: set block(above: 1.6em, below: 0.9em)
#show heading: set text(size: ${sized(preprintScale.h2)})
#show heading.where(level: 1): set text(size: ${sized(preprintScale.h1)})
#show title: set text(size: ${sized(preprintScale.title)}, weight: "bold")
#show title: set align(center)
#show title: it => {
  block(width: 100%, stroke: (top: 2pt, bottom: 1pt), inset: (y: 16pt), it)
}
#show figure.caption: set text(size: ${sized(preprintScale.small)})
#set table(stroke: (x, y) => (top: if y == 1 { 0.5pt }))
#set table(align: left)
#show table: it => align(center, block(stroke: (y: 0.9pt), it))
#set bibliography(title: "References")
#show bibliography: set text(size: ${sized(preprintScale.small)})
#let author-list = block(
  width: 100%,
  above: 1.6em,
  below: 2em,
  align(center, authors.map(strong).join([ #h(2em) ])),
)
#let abstract(body) = {
  align(center, smallcaps(strong[Abstract]))
  pad(x: 0.5in, body)
}`;

const defaultStyle = `#set page(paper: "a4", numbering: "1")
#set text(font: "Libertinus Serif", size: font-size)
#show heading: set text(size: font-size)
#show heading.where(level: 1): set text(size: ${sized(defaultScale.h1)})
#show heading.where(level: 2): set text(size: ${sized(defaultScale.h2)})
#show title: set text(size: ${sized(defaultScale.title)}, weight: "bold")
#let author-list = align(center, authors.join(", "))
#let abstract(body) = block(inset: 12pt)[*Abstract* #body]`;

// HTML export discards page layout, including the contents of align and pad.
const htmlStyle = `#let author-list = par(authors.join(", "))
#let abstract(body) = block[*Abstract* #body]`;

export function serializeTypst(doc: TypDoc, html = false) {
	const preprint = doc.publication.template === 'preprint';
	const blocks = doc.content.content;
	const metadataTitle = blocks.find((block) => block.type === 'title' && titleText(block).trim());
	const title = metadataTitle?.type === 'title' ? titleText(metadataTitle) : '';
	const authors = blocks.some((block) => block.type === 'authors') ? doc.metadata.authors : [];
	const authorLine = authors.length ? '#author-list' : '';
	const body = blocks.map((block) => {
		const label =
			'attrs' in block && 'id' in block.attrs ? '#label(' + quote(block.attrs.id) + ')' : '';
		switch (block.type) {
			case 'title':
				return titleText(block)
					? '#title(' +
							(block === metadataTitle ? 'manuscript-title' : quote(titleText(block))) +
							')' +
							(preprint && !html && block === metadataTitle
								? '\n#align(center, smallcaps("A Preprint"))'
								: '')
					: '';
			case 'paragraph':
			case 'blockquote':
			case 'codeBlock':
			case 'bulletList':
			case 'orderedList':
			case 'table':
				return basicBlock(block);
			case 'heading':
				return '#heading(level: ' + block.attrs.level + ')[' + inline(block.content) + ']' + label;
			case 'abstract':
				return '#abstract[' + inline(block.content) + ']';
			case 'authors':
				return authorLine;
			case 'contents':
				return '#outline()';
			case 'bibliography':
				return block.attrs.files.length
					? '#bibliography((' + block.attrs.files.map((file) => quote(file) + ',').join(' ') + '))'
					: '';
			case 'equation':
				return math(block.attrs.source) + label;
			case 'figure':
				return (
					'#figure([' +
					figure(block.attrs.panels, html) +
					'], kind: image, caption: [' +
					'#text(' +
					quote(block.attrs.caption) +
					')])' +
					label
				);
		}
	});
	return [
		'#let manuscript-title = ' + quote(title),
		'#let authors = (' + authors.map((author) => quote(author) + ',').join(' ') + ')',
		'#set document(title: manuscript-title, author: authors)',
		// Browsers choose the text size of an HTML export.
		html
			? ''
			: '#let font-size = ' + (doc.publication.options.fontSize ?? fontSizes.default) + 'pt',
		html ? htmlStyle : preprint ? preprintStyle : defaultStyle,
		'#set math.equation(numbering: "(1)")',
		(html && preprint) || (!preprint && blocks.some(hasCrossReference))
			? '#set heading(numbering: "1.")'
			: '',
		'',
		body.join('\n\n'),
		''
	].join('\n');
}
