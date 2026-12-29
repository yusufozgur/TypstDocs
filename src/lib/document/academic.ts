import type { DOMOutputSpec, Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Mark, Node } from '@tiptap/core';
import { panelRows } from './panels.js';
import { isAddress, parseText, plainText } from './linked-text.js';
import type { LinkedText, Panel } from './typdoc.generated.js';
export const blocks = {
	authors: 'Authors',
	abstract: 'Abstract',
	contents: 'Table of contents',
	figure: 'Figure',
	equation: 'Equation',
	bibliography: 'References'
};
export const singletons = ['authors', 'contents', 'abstract'];
// Blocks that are numbered by type, with the attribute that describes each one in the outline.
export const numbered: Record<string, { label: string; detail: string }> = {
	figure: { label: 'Figure', detail: 'caption' },
	table: { label: 'Table', detail: 'caption' },
	equation: { label: 'Equation', detail: 'source' }
};
export const referenceable = ['heading', ...Object.keys(numbered)];

// Cutting a section can leave its heading behind without text.
export function isEmptyHeading(node: ProseMirrorNode) {
	return node.type.name === 'heading' && !node.childCount;
}

export type Citation = { key: string; form: 'parenthetical' | 'prose'; supplement: string };

// How the editor shows a citation: [@key, p. 12], or @key [p. 12] in prose, as in Typst.
export function citationText({ key, form, supplement }: Citation) {
	const place = supplement.trim();
	if (form === 'prose') return '@' + key + (place && ' [' + place + ']');
	return '[@' + key + (place && ', ' + place) + ']';
}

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

export const link = Mark.create({
	name: 'link',
	// Text typed after a link is not part of it.
	inclusive: false,
	addAttributes() {
		return { href: { default: null } };
	},
	parseHTML: () => [
		{
			tag: 'a[href]',
			// Other addresses, such as a place in the page the text was copied from, lead nowhere here.
			getAttrs: (el) => (isAddress(el.getAttribute('href')) ? null : false)
		}
	],
	renderHTML: ({ mark }) => [
		'a',
		{ href: String(mark.attrs.href), target: '_blank', rel: 'noreferrer' },
		0
	]
});

// A comment stays with its text, so that moving, deleting or restoring the text does the same to it.
export const comment = Mark.create({
	name: 'comment',
	inclusive: false,
	// Comments can overlap.
	excludes: '',
	addAttributes() {
		return {
			id: { default: null, parseHTML: (el) => el.dataset.comment },
			text: { default: '', parseHTML: (el) => el.dataset.commentText ?? '' }
		};
	},
	parseHTML: () => [
		{
			tag: 'span[data-comment]',
			getAttrs: (el) => (/\S/u.test(el.dataset.comment ?? '') ? null : false)
		}
	],
	renderHTML: ({ mark }) => [
		'span',
		{ 'data-comment': String(mark.attrs.id), 'data-comment-text': String(mark.attrs.text) },
		0
	]
});

export const academic = [
	Node.create({
		name: 'title',
		content: 'text*',
		marks: 'comment',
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
				String(node.attrs.source).trim()
					? '$ ' + String(node.attrs.source) + ' $'
					: 'Enter an equation'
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
				// Other programs paste this text.
				source.trim() ? '$' + source.trim() + '$' : 'Enter math'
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
				caption: { default: [], parseHTML: (el) => parseText(el.dataset.caption) }
			};
		},
		parseHTML: () => [{ tag: 'figure[data-kind="figure"][data-panels]' }],
		renderHTML({ node }) {
			const panels = node.attrs.panels as Panel[];
			let i = 0;
			const rows = panelRows(panels).map((row): DOMOutputSpec => [
				'div',
				{ class: 'panels' },
				...row.map((panel): DOMOutputSpec => [
					'div',
					{ style: '--width:' + panel.width },
					['img', { 'data-src': panel.src, alt: panel.src }],
					panels.length > 1 ? String.fromCharCode(97 + i++) + '.' : ''
				])
			]);
			return [
				'figure',
				{
					'data-kind': 'figure',
					'data-id': String(node.attrs.id),
					'data-panels': JSON.stringify(panels),
					'data-caption': JSON.stringify(node.attrs.caption)
				},
				...rows,
				[
					'figcaption',
					{},
					plainText(node.attrs.caption as LinkedText) || (panels.length ? '' : 'Drop an image here')
				]
			];
		}
	}),
	Node.create({
		name: 'citation',
		inline: true,
		group: 'inline',
		atom: true,
		addAttributes() {
			return {
				key: { default: '', parseHTML: (el) => el.dataset.value },
				form: {
					default: 'parenthetical',
					parseHTML: (el) => (el.dataset.form === 'prose' ? 'prose' : 'parenthetical')
				},
				supplement: { default: '', parseHTML: (el) => el.dataset.supplement ?? '' }
			};
		},
		parseHTML: () => [
			{
				tag: 'span[data-kind="citation"][data-value]',
				getAttrs: (el) => (/\S/u.test(el.dataset.value ?? '') ? null : false)
			}
		],
		renderHTML({ node }) {
			const citation = node.attrs as Citation;
			return [
				'span',
				{
					'data-kind': 'citation',
					'data-value': citation.key,
					'data-form': citation.form,
					'data-supplement': citation.supplement
				},
				['span', citationText(citation)]
			];
		}
	}),
	Node.create({
		name: 'crossReference',
		inline: true,
		group: 'inline',
		atom: true,
		addAttributes() {
			return { target: { default: '', parseHTML: (el) => el.dataset.value } };
		},
		parseHTML: () => [
			{
				tag: 'span[data-kind="crossReference"][data-value]',
				getAttrs: (el) => (/\S/u.test(el.dataset.value ?? '') ? null : false)
			}
		],
		renderHTML({ node }) {
			const target = String(node.attrs.target);
			return [
				'span',
				{ 'data-kind': 'crossReference', 'data-value': target },
				['span', '[' + target + ']']
			];
		}
	}),
	Node.create({
		name: 'footnote',
		inline: true,
		group: 'inline',
		atom: true,
		addAttributes() {
			return { note: { default: [], parseHTML: (el) => parseText(el.dataset.note) } };
		},
		parseHTML: () => [{ tag: 'span[data-kind="footnote"][data-note]' }],
		renderHTML({ node }) {
			const note = node.attrs.note as LinkedText;
			return [
				'span',
				{ 'data-kind': 'footnote', 'data-note': JSON.stringify(note) },
				'[' + (plainText(note) || 'Footnote') + ']'
			];
		}
	})
];
