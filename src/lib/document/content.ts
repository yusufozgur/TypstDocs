import { getSchema } from '@tiptap/core';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Heading from '@tiptap/extension-heading';
import Text from '@tiptap/extension-text';
import HardBreak from '@tiptap/extension-hard-break';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';

export const documentExtensions = [
	Document,
	Paragraph,
	Text,
	HardBreak,
	Heading.extend({
		addAttributes() {
			return { ...this.parent?.(), id: { default: null } };
		}
	}),
	Bold,
	Italic,
	Superscript,
	Subscript
];

const schema = getSchema(documentExtensions);

// ProseMirror silently discards unrecognized fields and normalizes marks.
// Require its serialized form, ignoring only object key order.
function checkRoundTrip(input: unknown, output: unknown, path: string) {
	if (input === output) return;
	if (
		input &&
		output &&
		typeof input === 'object' &&
		typeof output === 'object' &&
		Array.isArray(input) === Array.isArray(output)
	) {
		for (const [key, value] of Object.entries(input)) {
			if (!Object.hasOwn(output, key)) throw new Error('Unsupported field at ' + path + '.' + key);
			checkRoundTrip(value, (output as Record<string, unknown>)[key], path + '.' + key);
		}
		if (Object.keys(input).length === Object.keys(output).length) return;
	}
	throw new Error('Expected canonical JSON at ' + path);
}

export function validateContent(content: unknown) {
	const doc = schema.nodeFromJSON(content);
	doc.check();
	const ids = new Set<string>();
	doc.descendants((node) => {
		if (node.type.name !== 'heading') return;
		const id = node.attrs.id as string;
		if (ids.has(id)) throw new Error('Duplicate heading id: ' + id);
		ids.add(id);
	});
	checkRoundTrip(content, doc.toJSON(), 'content');
}
