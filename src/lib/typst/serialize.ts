import type { TypDoc, Inline } from '../document/typdoc.generated.js';

// Quoted strings keep user text out of Typst's markup and code parsers.
function quote(text: string) {
	return JSON.stringify(text).replace(
		/\\(?:u([0-9a-f]{4})|([bf]))/g,
		(_m: string, hex: string, control: string) =>
			'\\u{' + (hex ?? (control === 'b' ? '8' : 'c')) + '}'
	);
}
function inline(nodes: Inline = []) {
	return nodes
		.map((node) => {
			let expr = node.type === 'text' ? 'text(' + quote(node.text) + ')' : 'linebreak()';
			const functions = { bold: 'strong', italic: 'emph', superscript: 'super', subscript: 'sub' };
			for (const mark of node.marks ?? []) expr = functions[mark.type] + '(' + expr + ')';
			return '#' + expr;
		})
		.join('');
}
export function serializeTypst(doc: TypDoc) {
	const { title, authors } = doc.metadata;
	const preprint = doc.publication.template === 'preprint';
	const body = doc.content.content.map((block) => {
		const text = inline(block.content);
		return block.type === 'heading'
			? '#heading(level: ' + block.attrs.level + ')[' + text + ']'
			: text || '#v(1em)';
	});
	return [
		'#let title = ' + quote(title),
		'#let authors = (' + authors.map((author) => quote(author) + ',').join(' ') + ')',
		'#set document(title: title, author: authors)',
		'#set page(paper: "a4", numbering: "1")',
		preprint
			? '#set text(font: ("New Computer Modern", "Libertinus Serif"), size: 11pt)'
			: '#set text(font: "Libertinus Serif", size: 12pt)',
		'#set par(justify: ' + String(preprint) + ')',
		preprint ? '#set heading(numbering: "1.")' : '',
		title ? '#align(center, text(size: 20pt, weight: "bold", title))' : '',
		authors.length ? '#align(center, authors.join(", "))' : '',
		'',
		body.join('\n\n'),
		''
	].join('\n');
}
