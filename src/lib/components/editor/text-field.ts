import { getSchema } from '@tiptap/core';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';
import { citation, crossReference, link } from '#lib/document/academic.js';
import type { CaptionText } from '#lib/document/typdoc.generated.js';

const schemaOf = (content: string, items: (typeof citation)[] = []) =>
	getSchema([
		Document.extend({ content }),
		// The page styles its own paragraphs.
		Paragraph.extend({ renderHTML: () => ['div', 0] }),
		Text,
		link,
		...items
	]);
const schemas = {
	line: schemaOf('paragraph'),
	lines: schemaOf('paragraph+'),
	// Captions can contain references.
	caption: schemaOf('paragraph', [citation, crossReference])
};
export type FieldKind = keyof typeof schemas;

export function documentOf(lines: CaptionText[], kind: FieldKind) {
	const content = (lines.length ? lines : [[]]).map((content) => ({ type: 'paragraph', content }));
	return schemas[kind].nodeFromJSON({ type: 'doc', content });
}

export function linesOf(document: Node): CaptionText[] {
	return document.children.map((line) => (line.content.toJSON() ?? []) as CaptionText);
}

// Joins pasted lines, for a field that has only one.
export function joinLines(slice: Slice) {
	const parts: Node[] = [];
	slice.content.descendants((node) => {
		if (node.isTextblock && parts.length) parts.push(node.type.schema.text(' '));
		if (node.isInline && !node.isText) parts.push(node);
		const text = node.text?.replaceAll(/\s*[\r\n\t]+\s*/g, ' ');
		if (text) parts.push(node.type.schema.text(text, node.marks));
	});
	return new Slice(Fragment.fromArray(parts), 0, 0);
}
