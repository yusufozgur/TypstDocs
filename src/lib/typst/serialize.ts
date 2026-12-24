import type { TypDoc, Inline, Panel } from '../document/typdoc.generated.js';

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

export function math(source: string) {
	// Accept math notation only. Never evaluate arbitrary Typst code.
	if (
		!source.trim() ||
		Array.from(source).some((c) => c.charCodeAt(0) < 32) ||
		/[#$\\]|\/\/|\/\*|\*\//u.test(source)
	)
		throw new Error('Use math notation without code, comments or dollar signs.');
	return '$ ' + source + ' $';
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
					expr = '(' + math(node.attrs.source) + ')';
					break;
			}
			const functions = { bold: 'strong', italic: 'emph', superscript: 'super', subscript: 'sub' };
			for (const mark of node.marks ?? []) expr = functions[mark.type] + '(' + expr + ')';
			return '#' + expr;
		})
		.join('');
}

function figure(panels: Panel[]) {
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

export function serializeTypst(doc: TypDoc) {
	const { authors } = doc.metadata;
	const preprint = doc.publication.template === 'preprint';
	const blocks = doc.content.content;
	const firstTitle = blocks.find((block) => block.type === 'title');
	const metadataTitle = blocks.find((block) => block.type === 'title' && titleText(block).trim());
	const title = metadataTitle?.type === 'title' ? titleText(metadataTitle) : '';
	const hasAuthorsBlock = blocks.some((block) => block.type === 'authors');
	const authorLine = authors.length ? '#align(center, authors.join(", "))' : '';
	const refs = doc.bibliographies.length
		? '#bibliography((' + doc.bibliographies.map((b) => quote(b) + ',').join(' ') + '))'
		: '';
	const body = blocks.map((block) => {
		const label = 'attrs' in block ? '#label(' + quote(block.attrs.id) + ')' : '';
		switch (block.type) {
			case 'title':
				return [
					titleText(block)
						? '#title(text(size: 20pt, weight: "bold", ' +
							(block === metadataTitle ? 'manuscript-title' : quote(titleText(block))) +
							'))'
						: '',
					block === firstTitle && !hasAuthorsBlock ? authorLine : ''
				]
					.filter(Boolean)
					.join('\n');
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
				return '#block(inset: 12pt)[*Abstract* ' + inline(block.content) + ']';
			case 'authors':
				return authorLine;
			case 'contents':
				return '#outline()';
			case 'bibliography':
				return refs;
			case 'equation':
				return math(block.attrs.source) + label;
			case 'figure':
				return (
					'#figure([' +
					figure(block.attrs.panels) +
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
		'#set page(paper: "a4", numbering: "1")',
		preprint
			? '#set text(font: ("New Computer Modern", "Libertinus Serif"), size: 11pt)'
			: '#set text(font: "Libertinus Serif", size: 12pt)',
		'#set par(justify: ' + String(preprint) + ')',
		'#set math.equation(numbering: "(1)")',
		preprint || blocks.some(hasCrossReference) ? '#set heading(numbering: "1.")' : '',
		!firstTitle && !hasAuthorsBlock ? authorLine : '',
		'',
		body.join('\n\n'),
		blocks.some((b) => b.type === 'bibliography') ? '' : refs,
		''
	].join('\n');
}
