import type { DOMOutputSpec } from '@tiptap/pm/model';
import { Node } from '@tiptap/core';
import type { Panel } from './typdoc.generated.js';
export const blocks = {
	authors: 'Authors',
	abstract: 'Abstract',
	contents: 'Table of contents',
	figure: 'Figure',
	equation: 'Equation',
	bibliography: 'References'
};
export const singletons = ['authors', 'contents', 'abstract'];
export const referenceable = ['heading', 'equation', 'figure'];

function parsePanels(element: HTMLElement): Panel[] {
	try {
		const panels: unknown = JSON.parse(element.dataset.panels ?? '[]');
		if (!Array.isArray(panels)) return [];
		return panels.flatMap((item: Partial<Panel>) => {
			if (
				!item ||
				typeof item.src !== 'string' ||
				!item.src ||
				/^(?:[a-z]:|\/)|[\\\0]/iu.test(item.src)
			)
				return [];
			const width = Number(item.width);
			return [
				{
					src: item.src,
					width: Number.isInteger(width) && width >= 10 && width <= 100 ? width : 100,
					breakBefore: item.breakBefore === true
				}
			];
		});
	} catch {
		return [];
	}
}

function parseFiles(element: HTMLElement): string[] {
	try {
		const files: unknown = JSON.parse(element.dataset.files ?? '[]');
		if (!Array.isArray(files)) return [];
		return files.filter(
			(file): file is string =>
				typeof file === 'string' && !!file && !/^(?:[a-z]:|\/)|[\\\0]/iu.test(file)
		);
	} catch {
		return [];
	}
}

export const academic = [
	Node.create({
		name: 'title',
		content: 'text*',
		marks: '',
		defining: true,
		parseHTML: () => [{ tag: 'h1[data-kind="title"]', preserveWhitespace: 'full' }],
		renderHTML: () => ['h1', { 'data-kind': 'title', 'data-placeholder': 'Untitled manuscript' }, 0]
	}),
	Node.create({
		name: 'abstract',
		group: 'block',
		content: 'inline*',
		parseHTML: () => [{ tag: 'section[data-kind="abstract"]' }],
		renderHTML() {
			return ['section', { 'data-kind': 'abstract' }, 0];
		}
	}),
	...['authors', 'contents'].map((name) =>
		Node.create({
			name,
			group: 'block',
			atom: true,
			draggable: true,
			parseHTML: () => [{ tag: 'div[data-kind="' + name + '"]' }],
			renderHTML() {
				return ['div', { 'data-kind': name }, blocks[name as keyof typeof blocks]];
			}
		})
	),
	Node.create({
		name: 'bibliography',
		group: 'block',
		atom: true,
		draggable: true,
		addAttributes() {
			return { files: { default: [], parseHTML: parseFiles } };
		},
		parseHTML: () => [{ tag: 'div[data-kind="bibliography"]' }],
		renderHTML({ node }) {
			return [
				'div',
				{ 'data-kind': 'bibliography', 'data-files': JSON.stringify(node.attrs.files) },
				blocks.bibliography
			];
		}
	}),
	Node.create({
		name: 'equation',
		group: 'block',
		atom: true,
		draggable: true,
		addAttributes() {
			return {
				id: { default: null, parseHTML: (el) => el.dataset.id },
				source: { default: 'E = m c^2', parseHTML: (el) => el.dataset.source }
			};
		},
		parseHTML: () => [{ tag: 'div[data-kind="equation"][data-source]' }],
		renderHTML({ node }) {
			return [
				'div',
				{
					'data-kind': 'equation',
					'data-id': String(node.attrs.id),
					'data-source': String(node.attrs.source)
				},
				String(node.attrs.source) || 'Enter an equation'
			];
		}
	}),
	Node.create({
		name: 'inlineEquation',
		group: 'inline',
		inline: true,
		atom: true,
		addAttributes() {
			return { source: { default: 'x^2', parseHTML: (el) => el.dataset.source } };
		},
		parseHTML: () => [{ tag: 'span[data-kind="inlineEquation"][data-source]' }],
		renderHTML({ node }) {
			const source = String(node.attrs.source);
			return [
				'span',
				{ 'data-kind': 'inlineEquation', 'data-source': source },
				source || 'Enter math'
			];
		}
	}),
	Node.create({
		name: 'figure',
		group: 'block',
		atom: true,
		draggable: true,
		addAttributes() {
			return {
				id: { default: null, parseHTML: (el) => el.dataset.id },
				panels: { default: [], parseHTML: parsePanels },
				caption: { default: '', parseHTML: (el) => el.dataset.caption }
			};
		},
		parseHTML: () => [{ tag: 'figure[data-kind="figure"][data-panels]' }],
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
				{
					'data-kind': 'figure',
					'data-id': String(node.attrs.id),
					'data-panels': JSON.stringify(panels),
					'data-caption': String(node.attrs.caption)
				},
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
					return { [key]: { default: '', parseHTML: (el) => el.dataset.value } };
				},
				parseHTML() {
					return [
						{
							tag: 'span[data-kind="' + name + '"][data-value]',
							getAttrs: (el) =>
								key === 'note' || /\S/u.test(el.dataset.value ?? '') ? null : false
						}
					];
				},
				renderHTML({ node }) {
					const value = String(node.attrs[key]);
					return [
						'span',
						{ 'data-kind': name, 'data-value': value },
						name === 'crossReference' ? ['span', '[' + value + ']'] : '[' + value + ']'
					];
				}
			})
	)
];
