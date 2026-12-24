<script lang="ts">
	import { onMount, tick, untrack, type ComponentProps } from 'svelte';
	import { Editor } from '@tiptap/core';
	import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
	import { Fragment, Slice, type Attrs, type Node as ProseMirrorNode } from '@tiptap/pm/model';
	import { closeHistory } from '@tiptap/pm/history';
	import { dropPoint } from '@tiptap/pm/transform';
	import { blocks, singletons, type Citation } from '#lib/document/academic.js';
	import { documentExtensions } from '#lib/document/content.js';
	import type { TypDoc } from '#lib/document/schema.js';
	import type { Panel } from '#lib/document/typdoc.generated.js';
	import { editing, listSections, listUses, styles, type Section, type Use } from './extensions.js';
	import { ManuscriptSession } from './session.svelte.js';
	import { Publishing } from './publishing.svelte.js';
	import { headingNumbers } from './heading-numbers.svelte.js';
	import PageEdges from './PageEdges.svelte';
	import { pagePosition } from './page-position.svelte.js';
	import { zoom } from './zoom.svelte.js';
	import { figureView, stackFigures } from './margin-figures.svelte.js';
	import CitationEditor from './CitationEditor.svelte';
	import EquationEditor from './EquationEditor.svelte';
	import EditorToolbar from './EditorToolbar.svelte';
	import { BibSources } from './bib-sources.svelte.js';
	import { componentViews } from './component-views.svelte.js';
	import { FormattedReferences } from './formatted-references.svelte.js';
	import EditorStatus from './EditorStatus.svelte';
	import Preview from './Preview.svelte';
	import type PreviewControls from './PreviewControls.svelte';
	import type DocumentSettings from './DocumentSettings.svelte';
	import { addPanel } from '#lib/document/panels.js';
	import { findTemplate } from '#lib/typst/templates/index.js';
	import FindReplace from './FindReplace.svelte';

	let {
		workspaceId: workspace,
		path: documentPath,
		active,
		bibVersion,
		oncounts,
		onpreview,
		onsettings,
		onoutline,
		onrefs,
		onbibchange,
		onfileschange
	}: {
		workspaceId: string;
		path: string;
		active: boolean;
		bibVersion: number;
		oncounts: (counts: { words: number; characters: number }) => void;
		onpreview: (controls?: ComponentProps<typeof PreviewControls>) => void;
		onsettings: (settings: ComponentProps<typeof DocumentSettings>) => void;
		onrefs: (bibs: string[]) => void;
		onbibchange: () => void;
		onfileschange: () => void;
		onoutline: (sections: Section[], uses: Record<string, Use[]>) => void;
	} = $props();
	let host: HTMLDivElement;
	let editor = $state.raw<Editor>();
	let sections = $state.raw<Section[]>([]);
	let uses = $state.raw<Record<string, Use[]>>({});
	let words = $state(0);
	let characters = $state(0);
	let currentDocument = $state.raw<ProseMirrorNode>();
	let inTable = $state(false);
	let findOpen = $state(false);
	let format = $state('0');
	let marks = $state<string[]>([]);
	let chosen = $state('');
	let chosenAt = $state(0);
	let chosenAttrs = $state.raw<Attrs>({});
	let bibs = $state.raw<string[]>([]);
	// The files of each references block and the cited keys, as JSON. A string stays equal while
	// other content changes.
	let citations = $state('');
	let scroll = 0;

	// Each mounted pane is bound to a single document until it closes.
	const { path, workspaceId } = untrack(() => ({ path: documentPath, workspaceId: workspace }));
	const session = new ManuscriptSession(path, workspaceId + '/' + path, {
		read: () => editor!.getJSON() as TypDoc['content'],
		load: (content, editable) => {
			editor?.destroy();
			editor = new Editor({
				element: host,
				extensions: [
					...documentExtensions,
					editing,
					componentViews(
						session,
						bibSources,
						relative,
						resolveImage,
						() => onfileschange(),
						formatted
					)
				],
				content,
				editable,
				editorProps: {
					handleDrop: (_view, event) => drop(event),
					attributes: { role: 'textbox', 'aria-label': 'Manuscript body', 'aria-multiline': 'true' }
				},
				onTransaction: ({ editor: e }) => selection(e),
				onUpdate: ({ editor: e }) => {
					describe(e);
					session.changed();
				}
			});
			describe(editor);
		},
		restore: (content) => editor?.commands.setContent(content),
		makeReadOnly: () => editor?.setEditable(false, false)
	});
	const publishing = new Publishing(path);
	const formatted = new FormattedReferences(path);
	$effect(() => {
		void bibVersion;
		if (!citations) return;
		const { blocks, cited } = JSON.parse(citations) as { blocks: string[][]; cited: string[] };
		return formatted.load(blocks, cited);
	});
	const scale = $derived(findTemplate(session.template).scale);
	const bibSources = new BibSources(path, () => onbibchange());

	function togglePreview() {
		const article = host.closest('article');
		if (publishing.preview) {
			publishing.exit();
			requestAnimationFrame(() => {
				if (article) article.scrollTop = scroll;
			});
		} else {
			scroll = article?.scrollTop ?? 0;
			if (article) article.scrollTop = 0;
			publishing.enter(session.contents());
		}
	}

	function relative(src: string) {
		const from = path.split('/').slice(0, -1);
		const to = src.split('/');
		while (from.length && from[0] === to[0]) {
			from.shift();
			to.shift();
		}
		return '../'.repeat(from.length) + to.join('/');
	}
	function resolveImage(src: string) {
		const parts = path.split('/').slice(0, -1);
		for (const p of src.split('/')) {
			if (p === '..') {
				if (!parts.length) return '';
				parts.pop();
			} else if (p !== '.') parts.push(p);
		}
		return '/api/image?path=' + encodeURIComponent(parts.join('/'));
	}
	function selectBlock(e: Editor) {
		const selected = e.state.selection;
		const node = selected instanceof NodeSelection ? selected.node : null;
		chosen = node?.type.name ?? '';
		chosenAt = selected.from;
		chosenAttrs = node?.attrs ?? {};
	}
	function update(attrs: Record<string, unknown>) {
		if (!session.token || !editor) return;
		const tr = editor.state.tr;
		const pos = editor.state.selection.from;
		const node = editor.state.doc.nodeAt(pos);
		if (node?.type.name !== chosen) return;
		tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
		tr.setSelection(NodeSelection.create(tr.doc, pos));
		editor.view.dispatch(tr);
	}
	export function insert(name: string, value?: string) {
		if (!editor || !session.token || publishing.preview) return;
		const e = editor;
		if (name === 'title') {
			placeTitle(e.state.selection.from);
			return;
		}
		if (name === 'bibliography') {
			placeReferences(e.state.selection.to);
			return;
		}
		if (name === 'crossReference' && !sections.some((section) => section.id === value)) return;
		if (singletons.includes(name)) {
			let existing: number | undefined;
			e.state.doc.forEach((node, position) => {
				if (node.type.name === name) existing = position;
			});
			if (existing !== undefined) return;
		}
		const selected = e.state.selection;
		if (selected instanceof NodeSelection) {
			const after = selected.to;
			if (selected.node.isBlock) {
				const tr = e.state.tr.insert(after, e.schema.nodes.paragraph.create());
				e.view.dispatch(tr);
				e.commands.setTextSelection(after + 1);
			} else e.commands.setTextSelection(after);
		}
		if (name === 'paragraph') {
			e.chain().focus().setParagraph().run();
			return;
		}
		if (name === 'h1' || name === 'h2' || name === 'h3') {
			e.chain()
				.focus()
				.setHeading({ level: Number(name[1]) as 1 | 2 | 3 })
				.run();
			return;
		}
		if (name === 'inlineEquation') {
			if (e.chain().focus().insertContent({ type: name }).run()) {
				const pos = e.state.selection.from - 1;
				if (e.state.doc.nodeAt(pos)?.type.name === name) e.commands.setNodeSelection(pos);
				void editEquation();
			}
			return;
		}
		if (name === 'citation' || name === 'footnote' || name === 'crossReference') {
			const text = name === 'footnote' ? (value ?? prompt('Footnote')) : value;
			if (text)
				e.chain()
					.focus()
					.insertContent({
						type: name,
						attrs: { [name === 'citation' ? 'key' : name === 'footnote' ? 'note' : 'target']: text }
					})
					.run();
			return;
		}
		if (!Object.hasOwn(blocks, name)) return;
		const id = crypto.randomUUID();
		const attrs =
			name === 'figure'
				? { id, panels: value ? addPanel([], value) : [] }
				: name === 'equation'
					? { id }
					: {};
		e.chain().focus().insertContent({ type: name, attrs }).run();
		e.state.doc.forEach((node, pos) => {
			if (node.type.name === name && (singletons.includes(name) || node.attrs.id === id)) {
				if (name === 'abstract') e.commands.setTextSelection(pos + 1);
				else e.commands.setNodeSelection(pos);
			}
		});
		if (name === 'equation') void editEquation();
	}
	async function editEquation() {
		await tick();
		const field = host.closest('.page')?.querySelector('textarea[aria-label="Typst math"]');
		if (field instanceof HTMLTextAreaElement) field.select();
	}

	function placeTitle(hit: number) {
		if (!editor || !session.token || publishing.preview) return;
		const title = editor.schema.nodes.title.create();
		const tr = editor.state.tr;
		const position = dropPoint(tr.doc, hit, new Slice(Fragment.from(title), 0, 0));
		if (position === null) return;
		tr.insert(position, title).setSelection(TextSelection.create(tr.doc, position + 1));
		editor.view.dispatch(tr.scrollIntoView());
		editor.view.focus();
	}

	function placeReferences(hit: number, files: string[] = []) {
		if (!editor || !session.token || publishing.preview) return;
		const references = editor.schema.nodes.bibliography.create({ files });
		const tr = closeHistory(editor.state.tr);
		const position = dropPoint(tr.doc, hit, new Slice(Fragment.from(references), 0, 0));
		if (position === null) return;
		tr.insert(position, references).setSelection(NodeSelection.create(tr.doc, position));
		editor.view.dispatch(tr.scrollIntoView());
		editor.view.focus();
	}

	function drop(event: DragEvent) {
		const asset = event.dataTransfer?.getData('application/x-typstdocs-file');
		const kind = event.dataTransfer?.getData('application/x-typstdocs-kind');
		const cite = event.dataTransfer?.getData('application/x-typstdocs-cite');
		const target = event.dataTransfer?.getData('application/x-typstdocs-ref');
		if (!editor || !session.token || (!asset && !kind && !target && !cite)) return false;
		event.preventDefault();
		const hit = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
		if (asset && /\.bib$/i.test(asset)) {
			const block =
				event.target instanceof Element && event.target.closest('[data-kind="bibliography"]');
			if (block) {
				const position = editor.view.posAtDOM(block, 0);
				const current = editor.state.doc.nodeAt(position);
				if (current?.type.name === 'bibliography')
					editor.view.dispatch(
						closeHistory(editor.state.tr).setNodeMarkup(position, undefined, {
							files: [relative(asset)]
						})
					);
			} else if (hit) placeReferences(hit.pos, [relative(asset)]);
			editor.view.focus();
			return true;
		}
		const figure = event.target instanceof Element ? event.target.closest('figure') : null;
		if (asset && figure) {
			const position = editor.view.posAtDOM(figure, 0);
			const node = editor.state.doc.nodeAt(position);
			if (node?.type.name === 'figure') {
				editor.commands.setNodeSelection(position);
				const row = event.target instanceof Element && event.target.closest('.panels');
				const rows = [...figure.querySelectorAll('.panels')];
				const index = row ? rows.indexOf(row) : Math.max(0, rows.length - 1);
				update({ panels: addPanel(node.attrs.panels as Panel[], relative(asset), index) });
				return true;
			}
		}
		if (kind === 'title' && hit) {
			placeTitle(hit.pos);
			return true;
		}
		if (kind === 'bibliography' && hit) {
			placeReferences(hit.pos);
			return true;
		}
		if (hit) editor.commands.setTextSelection(hit.pos);
		if (asset) insert('figure', relative(asset));
		else if (cite) insert('citation', cite);
		else if (target) insert('crossReference', target);
		else if (kind) insert(kind);
		return true;
	}
	$effect(() => {
		if (editor && currentDocument && figureView.aside) return stackFigures(editor.view.dom);
	});
	function selection(e: Editor) {
		selectBlock(e);
		format = String(e.getAttributes('heading').level ?? 0);
		marks = styles.map(([mark]) => mark).filter((mark) => e.isActive(mark));
		inTable = e.isActive('table');
	}
	function describe(e: Editor) {
		const groups: string[] = [];
		const keys: string[] = [];
		e.state.doc.descendants((node) => {
			if (node.type.name === 'citation') keys.push(String(node.attrs.key));
			if (node.type.name === 'bibliography') groups.push((node.attrs.files as string[]).join('\n'));
		});
		sections = listSections(e.state.doc);
		uses = listUses(e.state.doc);
		const blocks = groups.map((files) => files.split('\n').filter(Boolean));
		citations = JSON.stringify({ blocks, cited: [...new Set(keys)] });
		bibs = [...new Set(groups.filter(Boolean))];
		currentDocument = e.state.doc;
		const text = e.getText();
		words = text.match(/\S+/gu)?.length ?? 0;
		characters = Array.from(text).length;
	}
	$effect(() => {
		if (active) onoutline(sections, uses);
		if (active) onsettings({ session, publishing });
		if (active) onrefs(bibs);
		if (active) oncounts({ words, characters });
		if (active)
			onpreview(publishing.preview ? { session, publishing, exit: togglePreview } : undefined);
	});
	export function jump(pos: number) {
		const node = editor?.state.doc.nodeAt(pos);
		if (editor && node?.isAtom && !node.isText) {
			editor.chain().focus().setNodeSelection(pos).scrollIntoView().run();
			return;
		}
		if (!editor) return;
		// A table's position lies outside its text.
		const text = Selection.near(editor.state.doc.resolve(pos)).from;
		editor.chain().focus().setTextSelection(text).scrollIntoView().run();
	}

	export async function close() {
		if (bibSources.dirty && !confirm('Close the manuscript and discard unsaved BibTeX edits?'))
			return false;
		return session.close();
	}

	export async function prepareMove() {
		return !bibSources.dirty && (await session.close(false));
	}

	onMount(() => {
		figureView.load();
		zoom.load();
		pagePosition.load();
		headingNumbers.load();
		const stop = session.start();
		return () => {
			stop();
			publishing.exit();
			editor?.destroy();
		};
	});
	function shortcut(event: KeyboardEvent) {
		if (!active || !(event.ctrlKey || event.metaKey)) return;
		const key = event.key.toLowerCase();
		if (key === 's') {
			event.preventDefault();
			void session.save();
		}
		if (key === 'f' && editor && !publishing.preview) {
			event.preventDefault();
			findOpen = true;
			host.closest('article')?.querySelector<HTMLInputElement>('[aria-label="Find text"]')?.focus();
		}
	}
</script>

<svelte:window
	onkeydown={shortcut}
	onbeforeunload={(event: BeforeUnloadEvent) => {
		if (session.dirty || bibSources.dirty) event.preventDefault();
	}}
	onpagehide={() => session.pageHide()}
	onpageshow={(event: PageTransitionEvent) => session.pageShow(event)}
/>
<EditorStatus {session} />
<div class="top">
	<EditorToolbar
		{editor}
		{session}
		{publishing}
		{format}
		{marks}
		{inTable}
		insertMath={() => insert('inlineEquation')}
		toggleFind={() => (findOpen = !findOpen)}
		{togglePreview}
	/>
	{#if findOpen && editor && currentDocument && !publishing.preview}
		<FindReplace
			{editor}
			document={currentDocument}
			writable={!!session.token}
			close={() => {
				findOpen = false;
				editor?.commands.focus();
			}}
		/>
	{/if}
</div>
{#if session.problem}<p role="alert">{session.problem}</p>{/if}
{#if publishing.preview}
	<Preview {publishing} />
{/if}
<div
	class={['page', headingNumbers.style, { aside: figureView.aside }]}
	hidden={!editor || publishing.preview}
>
	<div
		class="sheet"
		style:--shift={pagePosition.shift}
		style:--zoom={zoom.percent / 100}
		style:--font-size={session.fontSize + 'pt'}
		style:--title={scale.title + 'em'}
		style:--h1={scale.h1 + 'em'}
		style:--h2={scale.h2 + 'em'}
		style:--small={scale.small + 'em'}
	>
		<div bind:this={host}></div>
		<PageEdges />
	</div>
	{#if editor && currentDocument && (chosen === 'equation' || chosen === 'inlineEquation')}
		<EquationEditor
			{editor}
			document={currentDocument}
			position={chosenAt}
			source={String(chosenAttrs.source)}
			block={chosen === 'equation'}
			writable={!!session.token}
			{update}
		/>
	{:else if editor && currentDocument && chosen === 'citation'}
		<CitationEditor
			{editor}
			document={currentDocument}
			position={chosenAt}
			citation={chosenAttrs as Citation}
			writable={!!session.token}
			{update}
		/>
	{/if}
</div>

<style>
	.top {
		position: sticky;
		top: 0;
		z-index: 1;
		margin: 0 -18px 18px;
	}
	.sheet :global(.match) {
		background: #ffe9a8;
	}
	.sheet :global(.current-match) {
		background: #ffb84d;
		outline: 1px solid #b36b00;
	}
	.sheet :global([data-kind]:not([data-kind='title'])) {
		padding: 8px;
		border: 1px solid var(--line);
		margin: 10px 0;
	}
	.sheet :global(.ProseMirror-selectednode) {
		outline: 2px solid var(--accent);
	}
	.sheet :global([data-kind] img) {
		margin: auto;
		max-width: 100%;
	}
	.sheet :global(span[data-kind]) {
		padding: 1px 3px;
		font-size: 0.85em;
	}
	.sheet :global(.tiptap span[data-kind='inlineEquation']) {
		padding: 0;
		border: 0;
		font-size: 1em;
		cursor: pointer;
	}
	.sheet :global(.tiptap span[data-kind='inlineEquation']:hover) {
		outline: 1px solid var(--line);
	}
	.page :global(.drop-cursor) {
		z-index: 1;
		background: var(--accent);
	}
	.page:has(:global(.drop-target)) :global(.drop-cursor) {
		display: none;
	}
	.sheet :global(.drop-target) {
		outline: 2px dashed var(--accent);
	}
	.sheet :global(.tiptap .problem) {
		color: #b3261e;
		font: 12px system-ui;
	}
	/* The equation's card shows the problem during editing. */
	.sheet :global(.tiptap .ProseMirror-selectednode > img + .problem),
	.sheet :global(.tiptap :not(.ProseMirror-selectednode) > img:has(+ .problem)) {
		display: none;
	}
	.sheet :global(.tiptap) {
		counter-reset: figure table;
	}
	.sheet :global(figure[data-kind='figure']) {
		counter-increment: figure;
	}
	.sheet :global([data-reference-title] > span) {
		display: none;
	}
	.sheet :global([data-reference-title]::after) {
		content: attr(data-reference-title);
	}
	.sheet {
		--text: 100%;
		--sheet: min(740px * var(--zoom), 100cqi);
		position: relative;
		width: var(--sheet);
		margin: 8px 0 0 calc((100cqi - var(--sheet)) / 2 * (1 + var(--shift)));
		background: white;
		border: 1px solid var(--line);
		padding: calc(clamp(20px, 5vw, 72px) * var(--zoom));
	}
	.page {
		position: relative;
		container-type: inline-size;
		display: grid;
		min-height: calc(100% - 65px);
	}
	/* Narrow panes keep figures inline because the text would become unreadable. */
	@container (min-width: 640px) {
		.aside .sheet {
			--side: clamp(190px, 30cqi, 480px);
			--gap: 24px;
			--pad: calc(clamp(20px, 5cqi, 64px) * var(--zoom));
			--sheet: min(740px * var(--zoom), 100cqi - var(--side) - var(--gap));
			/* Figures keep the size they have inside the text, where borders and padding take 20px. */
			--text: calc(
				min(740px * var(--zoom), 100cqi) - 2 * clamp(20px, 5vw, 72px) * var(--zoom) - 20px
			);
			width: var(--sheet);
			padding: var(--pad);
			margin-left: calc(
				(100cqi - var(--sheet) - var(--side) - var(--gap)) / 2 * (1 + var(--shift))
			);
		}
		.aside .sheet :global(figure[data-kind='figure']) {
			position: absolute;
			left: calc(100% + var(--pad) + var(--gap));
			width: var(--side);
			margin: var(--shift, 0px) 0 0;
			background: white;
		}
		/* A line across the text marks the figure's position. */
		.aside .sheet :global(figure[data-kind='figure']::before),
		.aside .sheet :global(figure[data-kind='figure']::after) {
			content: '';
			position: absolute;
			top: calc(-1px - var(--shift, 0px));
			right: 100%;
			pointer-events: none;
		}
		.aside .sheet :global(figure[data-kind='figure']::before) {
			width: calc(var(--sheet) - var(--pad) + var(--gap));
			border-top: 1px solid #aaa;
		}
		.aside .sheet :global(figure[data-kind='figure']::after) {
			height: calc(var(--shift, 0px) + 1px);
			border-left: 1px solid #aaa;
		}
	}
	.sheet :global(.tiptap) {
		outline: none;
		min-height: 47vh;
		font:
			calc(var(--font-size) * var(--zoom)) / 1.75 Georgia,
			serif;
		overflow-wrap: anywhere;
	}
	.sheet :global(.tiptap p) {
		margin-bottom: 1em;
	}
	.sheet :global(.tiptap :is(h1, h2, h3, h4, h5, h6)) {
		font-weight: bold;
		margin: 1em 0 0.45em;
		scroll-margin-top: 90px;
	}
	.decimal .sheet :global([data-decimal]::before) {
		content: attr(data-decimal) '\2002';
	}
	.letters .sheet :global([data-letters]::before) {
		content: attr(data-letters) '\2002';
	}
	.sheet :global(.tiptap h1) {
		font-size: var(--h1);
	}
	.sheet :global(.tiptap h1[data-kind='title']) {
		font-size: var(--title);
		line-height: 1.25;
		margin: 0.75em 0;
	}
	.sheet :global(.tiptap h1[data-kind='title']:has(> .ProseMirror-trailingBreak)::before) {
		content: attr(data-placeholder);
		color: var(--muted);
		pointer-events: none;
		float: left;
		height: 0;
	}
	.sheet :global(.tiptap h2) {
		font-size: var(--h2);
	}
	.sheet :global(.tiptap ul) {
		list-style: disc;
		padding-inline-start: 1.5em;
	}
	.sheet :global(.tiptap ol) {
		list-style: decimal;
		padding-inline-start: 1.5em;
	}
	.sheet :global(.tiptap li p) {
		margin-bottom: 0.25em;
	}
	.sheet :global(.tiptap blockquote) {
		border-inline-start: 3px solid var(--line);
		padding-inline-start: 1em;
	}
	.sheet :global(.tiptap pre) {
		font-size: 0.8em;
		background: var(--hover);
		padding: 10px;
		overflow-x: auto;
	}
	.sheet :global(.tiptap .table) {
		counter-increment: table;
		margin-block: 1em;
		scroll-margin-top: 90px;
	}
	.sheet :global(.tiptap table) {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.sheet :global(.tiptap :is(td, th)) {
		border: 1px solid var(--line);
		padding: 4px 8px;
		vertical-align: top;
	}
	.sheet :global(.tiptap :is(td, th) p:last-child) {
		margin-bottom: 0;
	}
	.sheet :global(.tiptap .selectedCell) {
		background: var(--selected);
	}
	.sheet :global(.tiptap [data-kind='inlineEquation'] img) {
		display: inline-block;
		vertical-align: middle;
		/* CSS centers on the x-height, but Typst measures up to the cap height. */
		position: relative;
		top: -0.1em;
	}
	[role='alert'] {
		padding: 12px;
		background: #fff2e1;
	}
</style>
