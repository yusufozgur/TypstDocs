import { getTextBetween, type TextSerializer } from '@tiptap/core';
import { DOMSerializer, type Node, type Schema } from '@tiptap/pm/model';
import type { Selection } from '@tiptap/pm/state';
import type { Citation } from '#lib/document/academic.js';
import { plainText } from '#lib/document/linked-text.js';
import type { LinkedText } from '#lib/document/typdoc.generated.js';
import { math } from '#lib/typst/serialize.js';

function equation(source: string, block: boolean) {
	if (!source.trim()) return '';
	try {
		return math(source, block);
	} catch {
		// Unfinished math stays readable.
		return block ? '$ ' + source + ' $' : '$' + source.trim() + '$';
	}
}

// The short form of Typst, also for prose citations.
function citation({ key, supplement }: Citation) {
	const place = supplement.trim();
	return '@' + key + (place && '[' + place + ']');
}

// The selected content as plain text, for programs that do not take the formatted version. Items
// that have a Typst notation use it. The function names the target of a cross-reference, whose
// label means nothing outside the manuscript.
export function copiedText(doc: Node, selection: Selection, nameOf: (id: string) => string) {
	const textSerializers: Record<string, TextSerializer> = {
		inlineEquation: ({ node }) => equation(String(node.attrs.source), false),
		equation: ({ node }) => equation(String(node.attrs.source), true),
		citation: ({ node }) => citation(node.attrs as Citation),
		crossReference: ({ node }) => nameOf(String(node.attrs.target)),
		footnote: ({ node }) => '#footnote[' + plainText(node.attrs.note as LinkedText) + ']',
		hardBreak: () => '\n'
	};
	// Selected table cells are separate ranges, which can be in reverse order.
	return [...selection.ranges]
		.sort((a, b) => a.$from.pos - b.$from.pos)
		.map(({ $from, $to }) =>
			getTextBetween(doc, { from: $from.pos, to: $to.pos }, { textSerializers })
		)
		.join('\n\n');
}

// Writes the formatted version of a copy. Other programs show the same text for citations and
// cross-references, and a manuscript reads the attributes.
export function copySerializer(schema: Schema, nameOf: (id: string) => string) {
	const { nodes, marks } = DOMSerializer.fromSchema(schema);
	const withText = (name: string, textOf: (node: Node) => string) => (node: Node) => {
		const [tag, attributes] = nodes[name](node) as [string, object];
		return [tag, attributes, textOf(node)] as const;
	};
	return new DOMSerializer(
		{
			...nodes,
			citation: withText('citation', (node) => citation(node.attrs as Citation)),
			crossReference: withText('crossReference', (node) => nameOf(String(node.attrs.target)))
		},
		marks
	);
}
