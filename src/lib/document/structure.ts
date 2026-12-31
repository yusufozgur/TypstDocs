import { Extension, Node } from '@tiptap/core';
import { parseCaption } from './linked-text.js';

const list = (name: string, tag: string) =>
	Node.create({
		name,
		group: 'block',
		content: 'listItem+',
		parseHTML: () => [{ tag }],
		renderHTML: () => [tag, 0]
	});

const tableRoles = {
	table: 'table',
	tableRow: 'row',
	tableCell: 'cell',
	tableHeader: 'header_cell'
};

const tableCell = (name: string, tag: string) =>
	Node.create({
		name,
		content: 'paragraph+',
		isolating: true,
		addAttributes() {
			return {
				colspan: { default: 1, rendered: false, parseHTML: () => 1 },
				rowspan: { default: 1, rendered: false, parseHTML: () => 1 },
				colwidth: { default: null, rendered: false, parseHTML: () => null }
			};
		},
		parseHTML: () => [{ tag }],
		renderHTML: () => [tag, 0]
	});

export const structure = [
	list('bulletList', 'ul'),
	list('orderedList', 'ol'),
	Node.create({
		name: 'listItem',
		content: 'paragraph (paragraph | bulletList | orderedList)*',
		defining: true,
		parseHTML: () => [{ tag: 'li' }],
		renderHTML: () => ['li', 0]
	}),
	Node.create({
		name: 'blockquote',
		group: 'block',
		content: 'paragraph+',
		defining: true,
		parseHTML: () => [{ tag: 'blockquote' }],
		renderHTML: () => ['blockquote', 0]
	}),
	Node.create({
		name: 'codeBlock',
		group: 'block',
		content: 'text*',
		marks: 'comment',
		code: true,
		defining: true,
		parseHTML: () => [{ tag: 'pre', preserveWhitespace: 'full' }],
		renderHTML: () => ['pre', ['code', 0]]
	}),
	Extension.create({
		name: 'tableRoles',
		extendNodeSchema(extension) {
			const role = tableRoles[extension.name as keyof typeof tableRoles];
			return role ? { tableRole: role } : {};
		}
	}),
	Node.create({
		name: 'table',
		group: 'block',
		content: 'tableRow+',
		isolating: true,
		addAttributes() {
			return {
				id: { default: null, parseHTML: (el) => el.dataset.id },
				caption: { default: [], parseHTML: (el) => parseCaption(el.dataset.caption) }
			};
		},
		parseHTML: () => [{ tag: 'table' }],
		renderHTML: ({ node }) => [
			'table',
			{ 'data-id': String(node.attrs.id), 'data-caption': JSON.stringify(node.attrs.caption) },
			['tbody', 0]
		]
	}),
	Node.create({
		name: 'tableRow',
		content: '(tableCell | tableHeader)+',
		parseHTML: () => [{ tag: 'tr' }],
		renderHTML: () => ['tr', 0]
	}),
	tableCell('tableCell', 'td'),
	tableCell('tableHeader', 'th')
];
