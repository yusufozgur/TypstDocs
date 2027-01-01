import type { CaptionText, TypDoc, Inline, Panel } from '../document/typdoc.generated.js';
import { fontSizes } from '../document/typography.js';
import { plainText, withoutControls } from '../document/linked-text.js';
import { panelRows } from '../document/panels.js';
import { findTemplate, type TextScale } from './templates/index.js';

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

// For what the author wrote. File names stay as they are.
function quoteText(value: string) {
	return quote(withoutControls(value));
}

export function math(written: string, block = true) {
	const source = withoutControls(written);
	if (!source.trim()) throw new Error('An equation is empty.');
	// Accept math notation only. Never evaluate arbitrary Typst code.
	if (
		Array.from(source).some((c) => c.charCodeAt(0) < 32 && c !== '\n') ||
		/[#$]|\/\/|\/\*|\*\//u.test(source)
	)
		throw new Error('Use math notation without code, comments or dollar signs.');
	// Typst treats spaces inside the dollar signs as a request for a display equation.
	if (block) return '$ ' + source + ' $';
	const text = source.trim();
	// A line break at the end must not escape the closing dollar sign.
	return '$' + text + (text.endsWith('\\') ? ' $' : '$');
}

// Removes comments and joins the text they divided, which could change how it is typeset.
export function withoutComments<T>(node: T): T {
	const { content, marks, ...rest } = node as ContentNode;
	const kept = marks?.filter((mark) => mark.type !== 'comment');
	const joined: ContentNode[] = [];
	for (const child of content?.map(withoutComments) ?? []) {
		const last = joined.at(-1);
		if (
			child.type === 'text' &&
			last?.type === 'text' &&
			JSON.stringify(last.marks) === JSON.stringify(child.marks)
		)
			last.text = (last.text ?? '') + child.text;
		else joined.push(child);
	}
	return {
		...rest,
		...(kept?.length && { marks: kept }),
		...(content && { content: joined })
	} as T;
}

function isProse(node?: Inline[number]) {
	return node?.type === 'citation' && node.attrs.form === 'prose';
}

function inline(nodes: Inline = []) {
	return nodes
		.map((node, i) => {
			const before = nodes[i - 1];
			// Typst merges neighboring citations, but only across a space in the markup. Those in prose
			// stay apart, since each is part of the sentence.
			if (
				node.type === 'text' &&
				/^ +$/u.test(node.text) &&
				before?.type === 'citation' &&
				nodes[i + 1]?.type === 'citation' &&
				!isProse(before) &&
				!isProse(nodes[i + 1])
			)
				return ' ';
			let expr: string;
			switch (node.type) {
				case 'text':
					expr = 'text(' + quoteText(node.text) + ')';
					break;
				case 'hardBreak':
					expr = 'linebreak()';
					break;
				case 'footnote':
					expr = 'footnote([' + inline(node.attrs.note) + '])';
					break;
				case 'citation': {
					const { key, form, supplement } = node.attrs;
					expr =
						'cite(label(' +
						quote(key) +
						')' +
						(form === 'prose' ? ', form: "prose"' : '') +
						(supplement.trim() ? ', supplement: ' + quoteText(supplement.trim()) : '') +
						')';
					break;
				}
				case 'crossReference':
					expr = 'ref(label(' + quote(node.attrs.target) + '))';
					break;
				case 'inlineEquation':
					expr = '(' + math(node.attrs.source, false) + ')';
					break;
			}
			const functions = { bold: 'strong', italic: 'emph', superscript: 'super', subscript: 'sub' };
			for (const mark of node.marks ?? []) {
				if (mark.type === 'link') {
					// These are links of their own, and HTML cannot nest links.
					if (!['citation', 'crossReference', 'footnote'].includes(node.type))
						expr = 'link(' + quote(mark.attrs.href) + ', underline(' + expr + '))';
				} else if (mark.type !== 'comment') expr = functions[mark.type] + '(' + expr + ')';
			}
			const apart =
				before?.type === 'citation' &&
				node.type === 'citation' &&
				(isProse(before) || isProse(node));
			return (apart ? '#text("")' : '') + '#' + expr;
		})
		.join('');
}

function figure(panels: Panel[], html: boolean) {
	if (!panels.length) throw new Error('Add an image to the empty figure.');
	let i = 0;
	return panelRows(panels)
		.map((row) => {
			// Typst's HTML export ignores grids and their contents.
			if (html)
				return (
					'#html.div(class: "panels")[' +
					row
						.map(
							(panel) =>
								'#html.div(style: "width: ' +
								panel.width +
								'%")[#image(' +
								quote(panel.src) +
								', width: 100%) ' +
								(panels.length > 1 ? String.fromCharCode(97 + i++) + '.' : '') +
								']'
						)
						.join('') +
					']'
				);
			const columns = row.map((p) => p.width + 'fr').join(', ');
			const cells = row.map(
				(panel) =>
					'[ #fitted(' +
					quote(panel.src) +
					', ' +
					(row.length === 1 ? panel.width : 100) +
					'%) ' +
					(panels.length > 1 ? String.fromCharCode(97 + i++) + '.' : '') +
					']'
			);
			const grid = 'grid(columns: (' + columns + ',), gutter: 8pt, ' + cells.join(', ') + ')';
			const width = row.reduce((sum, panel) => sum + panel.width, 0);
			return row.length > 1 && width < 100
				? '#block(width: ' + width + '%, ' + grid + ')'
				: '#' + grid;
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
			type: 'paragraph' | 'blockquote' | 'codeBlock' | 'bulletList' | 'orderedList';
		}
	>
): string {
	switch (block.type) {
		case 'paragraph':
			return inline(block.content) || '#v(1em)';
		case 'blockquote':
			return '#quote(block: true)[' + block.content.map(basicBlock).join('\n\n') + ']';
		case 'codeBlock':
			return '#raw(' + quoteText(block.content?.[0]?.text ?? '') + ', block: true)';
		case 'bulletList':
		case 'orderedList': {
			const items = block.content.map(
				(item) => '[' + item.content.map(basicBlock).join('\n\n') + ']'
			);
			return '#' + (block.type === 'bulletList' ? 'list' : 'enum') + '(' + items.join(', ') + ')';
		}
	}
}

function table(rows: Extract<Block, { type: 'table' }>['content']) {
	const [first, ...rest] = rows;
	const cell = (value: (typeof first.content)[number]) =>
		'[' + value.content.map(basicBlock).join('\n\n') + ']';
	const cells = first.content.every((value) => value.type === 'tableHeader')
		? [
				'table.header(' + first.content.map(cell).join(', ') + ')',
				...rest.flatMap((row) => row.content.map(cell))
			]
		: rows.flatMap((row) => row.content.map(cell));
	return 'table(columns: ' + first.content.length + ', ' + cells.join(', ') + ')';
}

function caption(text: CaptionText) {
	return 'caption: [' + (inline(text) || '#text("")') + ']';
}

function bibliography(files: string[]) {
	return '#bibliography((' + files.map((file) => quote(file) + ',').join(' ') + '))';
}

type ContentNode = {
	type: string;
	text?: string;
	marks?: { type: string }[];
	attrs?: object;
	content?: ContentNode[];
};

// The variables every template can use.
function sizes(fontSize: number, scale: TextScale) {
	const relative = (ratio: number) => (ratio === 1 ? 'font-size' : ratio + ' * font-size');
	return [
		'#let font-size = ' + fontSize + 'pt',
		'#let title-size = ' + relative(scale.title),
		'#let heading-size = ' + relative(scale.h1),
		'#let subheading-size = ' + relative(scale.h2),
		'#let small-size = ' + relative(scale.small)
	].join('\n');
}

// Captions go above tables, and long tables continue on the next page.
const tableStyle = [
	'#show figure.where(kind: table): set figure.caption(position: top)',
	'#show figure.where(kind: table): set block(breakable: true)',
	'#set table(align: start)'
].join('\n');

// The title of the table of contents is a heading too, but not one that the outline lists.
const headingNumbers = [
	'#set heading(numbering: "1.1")',
	'#show heading.where(level: 1, outlined: true): set heading(numbering: "1.")'
].join('\n');

// Makes images that are too tall for the page smaller, which leaves room for a caption.
const fittedImage = `#let fitted(path, width) = layout(area => {
  let full = image(path, width: width * area.width)
  let limit = 0.85 * area.height
  if measure(full).height > limit { align(center, image(path, height: limit)) } else { full }
})`;

// Notes and citations in headings would count twice if the table of contents repeated them.
function contentsStyle(html: boolean) {
	const entry = html
		? '[#it.prefix() #unnoted(it.body())]'
		: 'it.indented(it.prefix(), [#unnoted(it.body()) #box(width: 1fr, it.fill) #it.page()])';
	return `#let unnoted(body) = {
  if body.func() in (cite, footnote) { none }
  else if body.has("children") { body.children.map(unnoted).join() }
  else if body.func() in (strong, emph, super, sub) { (body.func())(unnoted(body.body)) }
  else { body }
}
#show outline.entry: it => link(it.element.location(), ${entry})`;
}

export function serializeTypst(doc: TypDoc, html = false) {
	const template = findTemplate(doc.publication.template);
	const blocks = withoutComments(doc.content).content;
	const repeatsNotes =
		blocks.some((block) => block.type === 'contents') &&
		blocks.some(
			(block) =>
				block.type === 'heading' &&
				block.content?.some(({ type }) => type === 'citation' || type === 'footnote')
		);
	const metadataTitle = blocks.find((block) => block.type === 'title' && titleText(block).trim());
	const title = metadataTitle?.type === 'title' ? titleText(metadataTitle) : '';
	const authors = blocks.some((block) => block.type === 'authors') ? doc.metadata.authors : [];
	const names = authors.map((author) => quoteText(plainText(author)) + ',').join(' ');
	const linked = authors.some((author) => author.some(({ marks }) => marks));
	const authorLine = authors.length ? '#author-list' : '';
	const body = blocks.map((block) => {
		const label =
			'attrs' in block && 'id' in block.attrs ? '#label(' + quote(block.attrs.id) + ')' : '';
		switch (block.type) {
			case 'title':
				return titleText(block)
					? '#title(' +
							(block === metadataTitle ? 'manuscript-title' : quoteText(titleText(block))) +
							')'
					: '';
			case 'paragraph':
			case 'blockquote':
			case 'codeBlock':
			case 'bulletList':
			case 'orderedList':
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
				return block.attrs.files.length ? bibliography(block.attrs.files) : '';
			case 'equation':
				return math(block.attrs.source) + label;
			case 'figure':
				return (
					'#figure([' +
					figure(block.attrs.panels, html) +
					'], kind: image, ' +
					caption(block.attrs.caption) +
					')' +
					label
				);
			case 'table':
				return (
					'#figure(' +
					table(block.content) +
					', kind: table, ' +
					caption(block.attrs.caption) +
					')' +
					label
				);
		}
	});
	return [
		'#let manuscript-title = ' + quoteText(title),
		'#let authors = (' +
			(linked ? authors.map((author) => '[' + inline(author) + '],').join(' ') : names) +
			')',
		// The properties of a PDF hold only text.
		'#set document(title: manuscript-title, author: ' +
			(linked ? '(' + names + ')' : 'authors') +
			')',
		// Browsers choose the text size of an HTML export.
		html ? '' : sizes(doc.publication.options.fontSize ?? fontSizes.default, template.scale),
		!html && blocks.some((block) => block.type === 'figure') ? fittedImage : '',
		repeatsNotes ? contentsStyle(html) : '',
		// Templates can replace these rules.
		headingNumbers,
		blocks.some((block) => block.type === 'table') ? tableStyle : '',
		(html ? template.html.style : template.style).trimEnd(),
		'#set math.equation(numbering: "(1)")',
		'',
		body.join('\n\n'),
		''
	].join('\n');
}

// Lists the cited works of each references block for the editor, in the style that exports use, and
// the short names of their authors. Takes the keys cited before each block, and those after the last.
// The order decides the numbers.
export function serializeReferences(blocks: string[][], cited: string[][]) {
	return cited
		.flatMap((keys, i) => [
			...keys.map((key) => '#cite(label(' + quote(key) + '), form: none)'),
			// Only some styles name the authors, so this does not depend on the style of the exports.
			...keys.map(
				(key) =>
					'#html.span(class: "authors", title: ' +
					quote(key) +
					', cite(label(' +
					quote(key) +
					'), form: "author", style: "apa"))'
			),
			...blocks.slice(i, i + 1).map(bibliography)
		])
		.join('\n');
}
