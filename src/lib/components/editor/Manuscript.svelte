<script lang="ts">
	import { onMount, tick, untrack, type ComponentProps } from 'svelte';
	import { Editor } from '@tiptap/core';
	import { NodeSelection, Selection } from '@tiptap/pm/state';
	import type { Attrs, Node as ProseMirrorNode, Slice } from '@tiptap/pm/model';
	import type { Citation } from '#lib/document/academic.js';
	import { relativeTo } from '#lib/paths.js';
	import { documentExtensions } from '#lib/document/content.js';
	import type { TypDoc } from '#lib/document/schema.js';
	import { editing, listSections, listUses, styles, type Section, type Use } from './extensions.js';
	import { changedAuthors } from './authors-history.js';
	import { dropBlock, dropElement, insertElement } from './insertion.js';
	import { ManuscriptSession } from './session.svelte.js';
	import { Publishing } from './publishing.svelte.js';
	import { headingNumbers } from './heading-numbers.svelte.js';
	import PageEdges from './PageEdges.svelte';
	import { pagePosition } from './page-position.svelte.js';
	import { zoom } from './zoom.svelte.js';
	import { figureView, stackFigures } from './margin-figures.svelte.js';
	import BrokenReference from './BrokenReference.svelte';
	import { findBroken, replaceTarget, setCitationKeys } from './broken-references.js';
	import { CitationKeys } from './citation-keys.svelte.js';
	import CitationEditor from './CitationEditor.svelte';
	import SideCard from './SideCard.svelte';
	import EquationEditor from './EquationEditor.svelte';
	import EditorToolbar from './EditorToolbar.svelte';
	import { BibSources } from './bib-sources.svelte.js';
	import { componentViews } from './component-views.svelte.js';
	import { FormattedReferences } from './formatted-references.svelte.js';
	import Conflict from './Conflict.svelte';
	import EditorStatus from './EditorStatus.svelte';
	import Preview from './Preview.svelte';
	import type PreviewControls from './PreviewControls.svelte';
	import type DocumentSettings from './DocumentSettings.svelte';
	import { findTemplate } from '#lib/typst/templates/index.js';
	import FindReplace from './FindReplace.svelte';
	import { countDocument, countSelection, type Counts } from './counts.js';
	import MarginComments from './MarginComments.svelte';
	import type Comments from './Comments.svelte';
	import { commentView } from './comment-view.svelte.js';
	import {
		addComment,
		canComment,
		changeComment,
		commentAt,
		listComments,
		removeComment,
		type Comment
	} from './comments.js';

	let {
		workspaceId: workspace,
		path: documentPath,
		active,
		bibVersion,
		oncounts,
		onpreview,
		onsettings,
		oncomments,
		onoutline,
		onrefs,
		onbibchange,
		onfileschange
	}: {
		workspaceId: string;
		path: string;
		active: boolean;
		bibVersion: number;
		oncounts: (counts: Counts) => void;
		onpreview: (controls?: ComponentProps<typeof PreviewControls>) => void;
		onsettings: (settings: ComponentProps<typeof DocumentSettings>) => void;
		oncomments: (comments: ComponentProps<typeof Comments>) => void;
		onrefs: (bibs: string[], broken: Use[]) => void;
		onbibchange: () => void;
		onfileschange: () => void;
		onoutline: (sections: Section[], uses: Record<string, Use[]>) => void;
	} = $props();
	let host: HTMLDivElement;
	let editor = $state.raw<Editor>();
	let sections = $state.raw<Section[]>([]);
	// What the table of contents of an export lists.
	const contents = $derived(
		sections.filter(
			({ kind, position }) =>
				kind === 'heading' ||
				(kind === 'bibliography' &&
					!!(currentDocument?.nodeAt(position)?.attrs.files as string[] | undefined)?.length)
		)
	);
	let uses = $state.raw<Record<string, Use[]>>({});
	let counts = $state.raw<Counts>({ words: 0, characters: 0, selected: false });
	let selectedCounts = $state.raw<Counts>();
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
	let comments = $state.raw<Comment[]>([]);
	let range = $state.raw<Selection>();
	// The comment being written, or else the one at the cursor.
	let focused = $state('');
	const current = $derived(focused || (range ? commentAt(range) : ''));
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
						formatted,
						() => contents,
						(position) => void jump(position)
					)
				],
				content,
				editable,
				editorProps: {
					handleDrop: (_view, event, slice, moved) => drop(event, slice, moved),
					attributes: { role: 'textbox', 'aria-label': 'Manuscript body', 'aria-multiline': 'true' }
				},
				onTransaction: ({ editor: e, transaction }) => {
					const authors = changedAuthors(transaction);
					if (authors !== undefined) {
						session.authors = authors;
						// The page's content stays the same, so onUpdate does not run.
						session.changed();
					}
					selection(e);
				},
				onUpdate: ({ editor: e }) => {
					describe(e);
					session.changed();
				}
			});
			describe(editor);
			range = editor.state.selection;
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
	const citationKeys = new CitationKeys(path, () => onbibchange());
	const bibFiles = $derived(
		citations &&
			JSON.stringify([...new Set((JSON.parse(citations) as { blocks: string[][] }).blocks.flat())])
	);
	$effect(() => {
		void bibVersion;
		if (bibFiles) return citationKeys.load(JSON.parse(bibFiles) as string[]);
	});
	$effect(() => {
		const { known } = citationKeys;
		const { view, state } = editor ?? {};
		if (view && state) untrack(() => view.dispatch(setCitationKeys(state, known)));
	});
	const broken = $derived(currentDocument ? findBroken(currentDocument, citationKeys.known) : []);
	const brokenUses = $derived.by(() => {
		const positions = new Set(broken.map(({ position }) => position));
		return Object.values(uses)
			.flat()
			.filter(({ position }) => positions.has(position))
			.sort((a, b) => a.position - b.position);
	});
	const chosenBroken = $derived(
		chosen === 'citation' || chosen === 'crossReference'
			? broken.find(({ position }) => position === chosenAt)?.node
			: undefined
	);
	const replacements = $derived(
		chosen === 'citation'
			? (citationKeys.known ?? []).map((key): [string, string] => [key, '@' + key])
			: sections
					.filter(({ id }) => id)
					.map(({ id, title, detail }): [string, string] => [
						id,
						title + (detail ? ': ' + detail : '')
					])
	);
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

	const relative = (src: string) => relativeTo(path, src);
	function resolveImage(src: string) {
		const parts = path.split('/').slice(0, -1);
		for (const p of src.split('/')) {
			if (p === '..') {
				if (!parts.length) return '';
				parts.pop();
			} else if (p !== '.') parts.push(p);
		}
		return parts.join('/');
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
		insertElement(editor, name, value);
		if (name === 'equation' || name === 'inlineEquation') void editEquation();
	}
	async function editEquation() {
		await tick();
		const field = host.closest('.page')?.querySelector('textarea[aria-label="Typst math"]');
		if (field instanceof HTMLTextAreaElement) field.select();
	}

	const commenting = {
		focus: (id: string) => (focused = id),
		change(id: string, text: string) {
			if (editor && session.token) editor.view.dispatch(changeComment(editor.state, id, text));
		},
		remove(id: string) {
			if (editor && session.token) editor.view.dispatch(removeComment(editor.state, id));
		},
		leave: () => void editor?.commands.focus(null, { scrollIntoView: false })
	};
	async function comment() {
		if (!editor || !session.token || publishing.preview || !canComment(editor.state)) return;
		if (!commentView.shown) commentView.toggle();
		const id = crypto.randomUUID();
		focused = id;
		editor.view.dispatch(addComment(editor.state, id));
		await tick();
		const card = host.closest('.page')?.querySelector('[data-card="' + id + '"] textarea');
		if (card instanceof HTMLTextAreaElement) card.focus({ preventScroll: true });
	}

	function drop(event: DragEvent, slice: Slice, moved: boolean) {
		if (!editor || !session.token) return false;
		return dropElement(editor, event, insert, relative) || dropBlock(editor, event, slice, moved);
	}
	$effect(() => {
		if (editor && currentDocument && figureView.aside) return stackFigures(editor.view.dom);
	});
	function selection(e: Editor) {
		range = e.state.selection;
		selectedCounts = countSelection(e.state.doc, range);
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
		comments = listComments(e.state.doc);
		const blocks = groups.map((files) => files.split('\n').filter(Boolean));
		citations = JSON.stringify({ blocks, cited: [...new Set(keys)] });
		bibs = [...new Set(groups.filter(Boolean))];
		currentDocument = e.state.doc;
		counts = countDocument(e.state.doc);
	}
	$effect(() => {
		if (active) onoutline(sections, uses);
		if (active) onsettings({ session, publishing });
		if (active) onrefs(bibs, brokenUses);
		if (active) oncomments({ comments, current, ...commenting, writable: !!session.token, jump });
		if (active) oncounts(selectedCounts ?? counts);
		if (active)
			onpreview(publishing.preview ? { session, publishing, exit: togglePreview } : undefined);
	});
	export async function jump(pos: number) {
		if (publishing.preview) {
			publishing.exit();
			await tick();
		}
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

	export async function save() {
		await session.save();
		return !session.dirty && !bibSources.dirty;
	}

	export async function prepareMove() {
		return !bibSources.dirty && (await session.close(false));
	}

	onMount(() => {
		figureView.load();
		zoom.load();
		pagePosition.load();
		commentView.load();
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
		// With Alt, some keyboards report another character.
		if (event.altKey && event.code === 'KeyM') {
			event.preventDefault();
			void comment();
		}
		if (key === 'f' && editor && !publishing.preview) {
			event.preventDefault();
			findOpen = true;
			host.closest('article')?.querySelector<HTMLInputElement>('[aria-label="Find text"]')?.focus();
		}
	}
</script>

<svelte:window
	onfocus={() => {
		void citationKeys.recheck();
		void session.recheck();
	}}
	onkeydown={shortcut}
	onbeforeunload={(event: BeforeUnloadEvent) => {
		if (session.dirty || bibSources.dirty) event.preventDefault();
	}}
	onpagehide={() => session.pageHide()}
	onpageshow={(event: PageTransitionEvent) => session.pageShow(event)}
/>
{#snippet repair()}
	{#if chosenBroken}
		<BrokenReference
			node={chosenBroken}
			options={replacements}
			writable={!!session.token}
			replace={(target: string) => {
				if (editor && session.token && chosenBroken)
					editor.view.dispatch(replaceTarget(editor.state, chosenBroken, target));
			}}
		/>
	{/if}
{/snippet}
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
	{#if session.conflict && session.token}
		<Conflict {session} onkept={() => onfileschange()} />
	{/if}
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
{#if session.problem && !session.conflict}<p role="alert">{session.problem}</p>{/if}
{#if publishing.preview}
	<Preview {publishing} />
{/if}
<div
	class={[
		'page',
		headingNumbers.style,
		{
			aside: figureView.aside,
			comments: commentView.shown,
			commented: commentView.shown && comments.length
		}
	]}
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
	{#if editor && range && commentView.shown}
		<MarginComments
			{editor}
			selection={range}
			{comments}
			{current}
			writing={!!focused}
			writable={!!session.token}
			add={() => void comment()}
			{...commenting}
		/>
	{/if}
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
		>
			{@render repair()}
		</CitationEditor>
	{:else if editor && currentDocument && chosenBroken}
		<SideCard label="Cross-reference" {editor} document={currentDocument} position={chosenAt}>
			{@render repair()}
		</SideCard>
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
		color: black;
	}
	.sheet :global(.current-match) {
		background: #ffb84d;
		color: black;
		outline: 1px solid #b36b00;
	}
	.sheet :global([data-kind]:not([data-kind='title'])) {
		padding: 8px;
		border: 1px solid var(--line);
		margin: 10px 0;
	}
	.comments .sheet :global([data-comment]) {
		background: var(--commented);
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
	.sheet :global(.tiptap span[data-kind].broken-reference) {
		border-color: var(--danger);
		background: var(--danger-soft);
		color: var(--danger);
		text-decoration: underline wavy;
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
		color: var(--danger);
		font: 12px system-ui;
	}
	/* The equation's card shows the problem during editing. */
	.sheet :global(.tiptap .ProseMirror-selectednode > img + .problem),
	.sheet :global(.tiptap :not(.ProseMirror-selectednode) > img:has(+ .problem)) {
		display: none;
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
		background: var(--panel);
		border: 1px solid var(--line);
		padding: calc(clamp(20px, 5vw, 72px) * var(--zoom));
	}
	.page {
		position: relative;
		container-type: inline-size;
		display: grid;
		min-height: calc(100% - 65px);
	}
	/* Narrow panes keep figures inline and show comments below their text because the text would
	   become unreadable. */
	@container (min-width: 640px) {
		:is(.aside, .commented) .sheet {
			--side: clamp(160px, 26cqi, 280px);
			--gap: 24px;
			--pad: calc(clamp(20px, 5cqi, 64px) * var(--zoom));
			--sheet: min(740px * var(--zoom), 100cqi - var(--side) - var(--gap));
			width: var(--sheet);
			padding: var(--pad);
			margin-left: calc(
				(100cqi - var(--sheet) - var(--side) - var(--gap)) / 2 * (1 + var(--shift))
			);
		}
		.aside .sheet {
			--side: clamp(190px, 30cqi, 480px);
			/* Figures keep the size they have inside the text, where borders and padding take 20px. */
			--text: calc(
				min(740px * var(--zoom), 100cqi) - 2 * clamp(20px, 5vw, 72px) * var(--zoom) - 20px
			);
		}
		.aside .sheet :global(figure[data-kind='figure']) {
			position: absolute;
			left: calc(100% + var(--pad) + var(--gap));
			width: var(--side);
			margin: var(--shift, 0px) 0 0;
			background: var(--panel);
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
			border-top: 1px solid var(--guide);
		}
		.aside .sheet :global(figure[data-kind='figure']::after) {
			height: calc(var(--shift, 0px) + 1px);
			border-left: 1px solid var(--guide);
		}
	}
	.sheet :global(.tiptap) {
		outline: none;
		min-height: 47vh;
		font: calc(var(--font-size) * var(--zoom)) / 1.75 var(--serif);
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
	/* Matches the label of the authors. */
	.sheet :global(.tiptap [data-kind='abstract']::before) {
		content: 'Abstract';
		display: block;
		margin-bottom: 4px;
		font: 12px system-ui;
		color: var(--muted);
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
	.sheet
		:global(
			.tiptap :is(h1, h2, h3):not([data-kind]):has(> .ProseMirror-trailingBreak:only-child)::before
		) {
		content: var(--ghost);
		color: var(--muted);
		pointer-events: none;
		float: left;
		height: 0;
	}
	.sheet :global(.tiptap h1) {
		--ghost: 'Heading 1';
	}
	.sheet :global(.tiptap h3) {
		--ghost: 'Heading 3';
	}
	.sheet :global(.tiptap h2) {
		--ghost: 'Heading 2';
		font-size: var(--h2);
	}
	/* Tiptap hides the cursor and selected text while a block is selected, even in the block's own
	   text fields. */
	.sheet :global(.tiptap.ProseMirror-hideselection *) {
		caret-color: auto;
	}
	.sheet :global(.tiptap.ProseMirror-hideselection :is(input, textarea)::selection) {
		background: Highlight;
		color: HighlightText;
	}
	.sheet :global(.tiptap .folded) {
		display: none;
	}
	/* Takes no space and sits where the heading below it starts. */
	.sheet :global(.fold-mark) {
		position: relative;
		height: 0;
		margin-top: 1em;
		font-size: 1em;
	}
	.sheet :global(.fold-mark[data-level='1']) {
		font-size: var(--h1);
	}
	.sheet :global(.fold-mark[data-level='2']) {
		font-size: var(--h2);
	}
	.sheet :global(.fold-arrow) {
		position: absolute;
		top: 0;
		right: 100%;
		display: grid;
		place-items: center;
		width: 20px;
		height: 1.75em;
		opacity: 0;
	}
	.sheet :global(.fold-arrow::before) {
		content: '';
		width: 5px;
		height: 5px;
		border: solid var(--muted);
		border-width: 0 1.5px 1.5px 0;
		transform: rotate(45deg);
	}
	.sheet :global(.fold-arrow[aria-expanded='false']::before) {
		transform: rotate(-45deg);
	}
	/* A collapsed section keeps its arrow, since nothing else shows that text is hidden. */
	.sheet :global(.fold-mark:is(:hover, :has(+ :hover)) .fold-arrow),
	.sheet :global([data-kind='contents']:hover .fold-arrow),
	.sheet :global(.fold-arrow:is(:focus-visible, [aria-expanded='false'])) {
		opacity: 1;
	}
	@media (hover: none) {
		.sheet :global(.fold-arrow) {
			opacity: 0.5;
		}
	}
	/* The arrow keeps its place beside the heading, and only the area around it grows. */
	@media (pointer: coarse) {
		.sheet :global(.fold-arrow) {
			min-width: 0;
			min-height: 0;
		}
		.sheet :global(.fold-arrow::after) {
			content: '';
			position: absolute;
			inset: -8px -4px -8px -16px;
		}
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
	.sheet :global(.tiptap :is([data-kind='equation'], [data-kind='inlineEquation']) img) {
		filter: var(--drawing);
		mix-blend-mode: var(--drawing-blend);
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
		background: var(--warning-soft);
	}
</style>
