import type { DOMOutputSpec } from '@tiptap/pm/model';
import { Node } from '@tiptap/core';
import type { Panel } from './typdoc.generated.js';
export const blocks = {
	authors: 'Authors',
	abstract: 'Abstract',
	contents: 'Table of contents',
	figure: 'Figure',
	equation: 'Equation',
	bibliography: 'Bibliography'
};
export const singletons = ['authors', 'contents', 'bibliography', 'abstract'];
export const referenceable = ['heading', 'equation', 'figure'];
export const academic = [
	Node.create({
		name: 'abstract',
		group: 'block',
		content: 'inline*',
		renderHTML() {
			return ['section', { 'data-kind': 'abstract' }, 0];
		}
	}),
	...['authors', 'contents', 'bibliography'].map((name) =>
		Node.create({
			name,
			group: 'block',
			atom: true,
			draggable: true,
			renderHTML() {
				return ['div', { 'data-kind': name }, blocks[name as keyof typeof blocks]];
			}
		})
	),
	Node.create({
		name: 'equation',
		group: 'block',
		atom: true,
		draggable: true,
		addAttributes() {
			return { id: { default: null }, source: { default: 'E = m c^2' } };
		},
		renderHTML({ node }) {
			return [
				'div',
				{ 'data-kind': 'equation', 'data-id': String(node.attrs.id) },
				String(node.attrs.source) || 'Enter an equation'
			];
		}
	}),
	Node.create({
		name: 'figure',
		group: 'block',
		atom: true,
		draggable: true,
		addAttributes() {
			return { id: { default: null }, panels: { default: [] }, caption: { default: '' } };
		},
		renderHTML({ node }) {
			const panels = node.attrs.panels as Panel[];
			const rows: [string, { class: string }, ...DOMOutputSpec[]][] = [];
			panels.forEach((panel, i) => {
				if (!i || panel.breakBefore) rows.push(['div', { class: 'panels' }]);
				const row = rows.at(-1)!;
				row.push([
					'div',
					{ style: 'flex:0 1 ' + panel.width + '%' },
					['img', { 'data-src': panel.src, alt: panel.src }],
					panels.length > 1 ? String.fromCharCode(97 + i) + '.' : ''
				]);
			});
			return [
				'figure',
				{ 'data-kind': 'figure', 'data-id': String(node.attrs.id) },
				...rows,
				[
					'figcaption',
					{},
					String(node.attrs.caption) || (panels.length ? 'Figure' : 'Drop an image here')
				]
			];
		}
	}),
	...Object.entries({ citation: 'key', crossReference: 'target', footnote: 'note' }).map(
		([name, key]) =>
			Node.create({
				name,
				inline: true,
				group: 'inline',
				atom: true,
				addAttributes() {
					return { [key]: { default: '' } };
				},
				renderHTML({ node }) {
					return ['span', { 'data-kind': name }, '[' + String(node.attrs[key]) + ']'];
				}
			})
	)
];
