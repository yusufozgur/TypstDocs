<script lang="ts">
	import { onMount, tick, untrack, type ComponentProps } from 'svelte';
	import { Editor, Extension } from '@tiptap/core';
	import { isHistoryTransaction } from '@tiptap/pm/history';
	import { NodeSelection, Selection, type Transaction } from '@tiptap/pm/state';
	import type { Attrs, Node as ProseMirrorNode, Slice } from '@tiptap/pm/model';
	import type { Citation } from '#lib/document/linked-text.js';
	import { beside, relativeTo } from '#lib/paths.js';
	import { documentExtensions } from '#lib/document/content.js';
	import type { TypDoc } from '#lib/document/schema.js';
	import type { LinkedText, Panel } from '#lib/document/typdoc.generated.js';
	import { relocate as relocateDocument } from '#lib/document/relocate.js';
	import {
		copySelection,
		editing,
		listSections,
		listUses,
		referenceNames,
		type Section,
		type Use
	} from './extensions.js';
	import { activeStyles } from './chosen-styles.js';
	import { changedAuthors } from './authors-history.js';
	import {
		dropBlock,
		dropElement,
		dropPanel,
		imagePlace,
		insertElement,
		placeImages,
		type ImagePlace
	} from './insertion.js';
	import { carriedImages, storeImage } from './images.js';
	import { scrollDuringDrag } from './drag-scroll.js';
	import { ManuscriptSession } from './session.svelte.js';
	import { Publishing } from './publishing.svelte.js';
	import { headingNumbers } from './heading-numbers.svelte.js';
	import { CurrentSection } from './current-section.svelte.js';
	import { limitOutline, outlineDepth } from './outline-depth.svelte.js';
	import { isSection, pageOutline } from './page-outline.svelte.js';
	import PageOutline from './PageOutline.svelte';
	import Sheet from './Sheet.svelte';
	import { pagePosition } from './page-position.svelte.js';
	import { zoom } from './zoom.svelte.js';
	import { figureView, footnoteView, stackMargin } from './margin-figures.svelte.js';
	import BrokenReference from './BrokenReference.svelte';
	import { listReferences, referenceTargets, type References } from './caption-items.js';
	import {
		findBroken,
		listTargetIds,
		replaceTarget,
		setCitationKeys
	} from './broken-references.js';
	import { setCitationNames } from './citation-names.js';
	import { CitationKeys } from './citation-keys.svelte.js';
	import CitationEditor from './CitationEditor.svelte';
	import SideCard from './SideCard.svelte';
	import FootnoteEditor from './FootnoteEditor.svelte';
	import { listChoices, ReferenceMenu } from './reference-menu.svelte.js';
	import ReferenceMenuList from './ReferenceMenu.svelte';
	import EquationSuggestion from './EquationSuggestion.svelte';
	import { convertEquation, suggestedEquation } from './typed-equation.js';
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
	import LinkEditor from './LinkEditor.svelte';
	import { canLink, linkAt, newLink, removeLink, setLink, setLinkText } from './links.js';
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
		onsection,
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
		// Reports the position of the section that the author sees.
		onsection: (position?: number) => void;
	} = $props();
	let host = $state.raw<HTMLDivElement>()!;
	let editor = $state.raw<Editor>();
	let sections = $state.raw<Section[]>([]);
	// What the Outline tab and the page outline list.
	const outlined = $derived(limitOutline(sections, outlineDepth.depth));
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
	let hasFootnotes = $state(false);
	let range = $state.raw<Selection>();
	// The comment being written, or else the one at the cursor.
	let focused = $state('');
	const current = $derived(focused || (range ? commentAt(range) : ''));
	// Whether the author is entering the address of a new link.
	let linking = $state(false);
	const link = $derived(range && (linkAt(range) ?? (linking ? newLink(range) : undefined)));
	let suggestion = $state.raw<ReturnType<typeof suggestedEquation>>();
	let scroll = 0;
	let imageProblem = $state('');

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
					Extension.create({
						name: 'referenceMenu',
						addProseMirrorPlugins: () => [menu.plugin()]
					}),
					componentViews(
						session,
						bibSources,
						relative,
						resolveImage,
						() => onfileschange(),
						formatted,
						references,
						() => contents,
						(position) => void jump(position),
						(id) => {
							// The button took the focus from the field.
							if (!insertInField(lastField ?? pressedAfter, 'crossReference', id))
								insertOnPage('crossReference', id);
						}
					)
				],
				content,
				editable,
				editorProps: {
					// The toolbar covers the top of the area that scrolls.
					scrollThreshold: { top: 56, right: 0, bottom: 0, left: 0 },
					scrollMargin: { top: 110, right: 5, bottom: 40, left: 5 },
					clipboardTextSerializer: (_slice, view) => copySelection(view),
					handleKeyDown: (_view, event) => menu.answer(event),
					handleDrop: (_view, event, slice, moved) => drop(event, slice, moved),
					handlePaste: (_view, event) => receiveImages(event.clipboardData),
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
					if (isHistoryTransaction(transaction)) followMoves(transaction.before);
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
		setEditable: (editable) => editor?.setEditable(editable, false)
	});
	const publishing = new Publishing(path);
	const formatted = new FormattedReferences(path);
	$effect(() => {
		void bibVersion;
		if (!citations) return;
		const { blocks, cited } = JSON.parse(citations) as { blocks: string[][]; cited: string[][] };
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
	$effect(() => {
		const { names } = formatted;
		const { view, state } = editor ?? {};
		if (view && state) untrack(() => view.dispatch(setCitationNames(state, names)));
	});
	const broken = $derived(currentDocument ? findBroken(currentDocument, citationKeys.known) : []);
	const brokenUses = $derived.by(() => {
		const places = new Set(
			broken.map(({ node, position, caption }) => {
				const target = String(node.attrs[referenceTargets[node.type.name]]);
				return position + (caption ? '.' + caption.index : '') + ' ' + target;
			})
		);
		return Object.entries(uses)
			.flatMap(([target, list]) => list.filter(({ place }) => places.has(place + ' ' + target)))
			.sort((a, b) => a.position - b.position);
	});
	const chosenBroken = $derived(
		chosen === 'citation' || chosen === 'crossReference'
			? broken.find(({ position }) => position === chosenAt)?.node
			: undefined
	);
	const replacements = (kind: string) =>
		kind === 'citation'
			? (citationKeys.known ?? []).map((key): [string, string] => [key, '@' + key])
			: sections
					.filter(({ id }) => id)
					.map(({ id, title, detail }): [string, string] => [
						id,
						title + (detail ? ': ' + detail : '')
					]);
	const targets = $derived(currentDocument ? listTargetIds(currentDocument) : new Set<unknown>());
	const targetName = $derived(currentDocument ? referenceNames(currentDocument) : String);
	const choices = $derived(
		listChoices(
			citationKeys.works ?? [],
			sections.filter(({ id }) => targets.has(id))
		)
	);
	const menu = new ReferenceMenu(() => choices);
	const references: References = {
		get keys() {
			return citationKeys.known;
		},
		get names() {
			return formatted.names;
		},
		get targets() {
			return targets;
		},
		get nameOf() {
			return targetName;
		},
		choices: () => choices,
		options: replacements,
		replace(reference, target) {
			if (editor && session.token)
				editor.view.dispatch(replaceTarget(editor.state, reference, target));
		}
	};
	const scale = $derived(findTemplate(session.template).scale);
	const bibSources = new BibSources(path, () => onbibchange());
	$effect(() => {
		void bibVersion;
		untrack(() => void bibSources.recheck());
	});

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
	const resolveImage = (src: string) => beside(path, src);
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
	// References from the sidebars go into the caption that was used last, if the author did not
	// return to the text since then.
	export function insert(name: string, value?: string) {
		if (!insertInField(lastField, name, value)) insertOnPage(name, value);
	}
	function insertInField(field: Element | null, name: string, value?: string) {
		if (!value || !Object.hasOwn(referenceTargets, name)) return false;
		if (!field?.isConnected || !field.matches('[data-takes-references]')) return false;
		if (!session.token || publishing.preview) return false;
		field.dispatchEvent(new CustomEvent('insertreference', { detail: { name, value } }));
		return true;
	}
	function insertOnPage(name: string, value?: string) {
		if (!editor || !session.token || publishing.preview) return;
		insertElement(editor, name, value);
		if (name === 'equation' || name === 'inlineEquation') void editEquation();
		if (name === 'footnote') void editFootnote();
	}
	async function editEquation() {
		await tick();
		const field = host.closest('.page')?.querySelector('textarea[aria-label="Typst math"]');
		if (field instanceof HTMLTextAreaElement) field.select();
	}

	async function editFootnote() {
		await tick();
		const field = host.closest('.page')?.querySelector('[aria-label="Footnote text"]');
		if (field instanceof HTMLElement) field.focus();
	}

	// The caption, footnote or list of authors that was used last on the page. The toolbar takes
	// the focus from it.
	let lastField: Element | null = null;
	// The field that was used last before the current click on the page.
	let pressedAfter: Element | null = null;
	$effect(() => {
		const page = host.closest('.page');
		const remember = ({ target }: Event) =>
			(lastField = target instanceof Element ? target.closest('.text-field') : null);
		const press = () => (pressedAfter = lastField);
		const forget = () => (pressedAfter = null);
		page?.addEventListener('focusin', remember);
		page?.addEventListener('pointerdown', press, true);
		page?.addEventListener('keydown', forget, true);
		return () => {
			page?.removeEventListener('focusin', remember);
			page?.removeEventListener('pointerdown', press, true);
			page?.removeEventListener('keydown', forget, true);
		};
	});
	async function insertLink() {
		if (lastField?.isConnected && !publishing.preview) {
			lastField.dispatchEvent(new CustomEvent('addlink'));
			return;
		}
		if (!editor || !session.token || publishing.preview || !canLink(editor.state)) return;
		linking = true;
		await tick();
		const field = host.closest('.page')?.querySelector('input[aria-label="Link address"]');
		if (field instanceof HTMLInputElement) field.select();
	}
	function changeLink(href?: string, text?: string) {
		if (!editor || !session.token) return;
		linking = false;
		editor.view.dispatch(href ? setLink(editor.state, href, text) : removeLink(editor.state));
	}
	function renameLink(text: string) {
		if (editor && session.token) editor.view.dispatch(setLinkText(editor.state, text));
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
		if (dropElement(editor, event, insertOnPage, relative)) return true;
		if (!editor.view.dragging && receiveImages(event.dataTransfer, event)) return true;
		return dropPanel(editor, event, moved) || dropBlock(editor, event, slice, moved);
	}
	// Takes images from another program. Returns whether there were any.
	function receiveImages(data: DataTransfer | null, dropped?: DragEvent) {
		const images = carriedImages(data);
		if (!images.length || !editor || !session.token) return false;
		dropped?.preventDefault();
		void addImages(editor, images, imagePlace(editor, dropped), !dropped);
		return true;
	}
	async function addImages(target: Editor, files: File[], place: ImagePlace, pasted: boolean) {
		const stored: string[] = [];
		imageProblem = '';
		// The author can keep typing while the images are saved.
		const follow = ({ transaction }: { transaction: Transaction }) =>
			(place = { ...place, position: transaction.mapping.map(place.position) });
		target.on('transaction', follow);
		try {
			for (const file of files) stored.push(await storeImage(file, path, pasted));
		} catch (error) {
			imageProblem =
				'Could not add the image. ' + (error instanceof Error ? error.message : String(error));
		} finally {
			target.off('transaction', follow);
		}
		if (!stored.length) return;
		onfileschange();
		if (editor === target && session.token)
			placeImages(target, stored.map(relative), place, pasted);
		else imageProblem = 'Saved ' + stored.join(', ') + '. Drag it from Files into the manuscript.';
	}
	$effect(() => {
		const article = host.closest('article');
		if (article) return scrollDuringDrag(article, () => article.querySelector('.top'));
	});
	$effect(() => {
		const aside = figureView.aside || footnoteView.aside;
		if (editor && currentDocument && aside) return stackMargin(editor.view.dom);
	});
	function selection(e: Editor) {
		if (!range?.eq(e.state.selection)) linking = false;
		range = e.state.selection;
		suggestion = suggestedEquation(e.state);
		selectedCounts = countSelection(e.state.doc, range);
		selectBlock(e);
		format = String(e.getAttributes('heading').level ?? 0);
		marks = activeStyles(e);
		inTable = e.isActive('table');
	}
	function describe(e: Editor) {
		const groups: string[] = [];
		const places: number[] = [];
		let footnotes = false;
		e.state.doc.descendants((node, position) => {
			if (node.type.name === 'footnote') footnotes = true;
			if (node.type.name !== 'bibliography') return;
			const files = node.attrs.files as string[];
			groups.push(files.join('\n'));
			if (files.length) places.push(position);
		});
		// The keys cited before each references block, and after the last one.
		const cited = [...places, Infinity].map((): string[] => []);
		for (const { node, position } of listReferences(e.state.doc)) {
			if (node.type.name !== 'citation') continue;
			const keys = cited[places.filter((place) => place < position).length];
			if (!keys.includes(String(node.attrs.key))) keys.push(String(node.attrs.key));
		}
		hasFootnotes = footnotes;
		sections = listSections(e.state.doc);
		uses = listUses(e.state.doc);
		comments = listComments(e.state.doc);
		const blocks = groups.map((files) => files.split('\n').filter(Boolean));
		citations = JSON.stringify({ blocks, cited });
		bibs = [...new Set(groups.filter(Boolean))];
		currentDocument = e.state.doc;
		counts = countDocument(e.state.doc);
	}
	$effect(() => {
		if (active) onoutline(outlined, uses);
		if (active) onsettings({ session, publishing });
		if (active) onrefs(bibs, brokenUses);
		if (active) oncomments({ comments, current, ...commenting, writable: !!session.token, jump });
		if (active) oncounts(selectedCounts ?? counts);
		if (active)
			onpreview(publishing.preview ? { session, publishing, exit: togglePreview } : undefined);
	});
	const section = new CurrentSection();
	$effect(() => {
		const article = host.closest('article');
		if (article && editor && !publishing.preview)
			return section.follow(article, editor.view, outlined);
	});
	$effect(() => {
		if (active) onsection(publishing.preview ? undefined : section.position);
	});
	export async function jump(pos: number) {
		if (publishing.preview) {
			publishing.exit();
			await tick();
		}
		const node = editor?.state.doc.nodeAt(pos);
		// A heading can start with an equation, which is not what the author looks for.
		const heading = editor?.state.doc.resolve(pos);
		const atHeading = heading?.parent.type.name === 'heading' && !heading.parentOffset;
		if (editor && node?.isAtom && !node.isText && !atHeading) {
			editor.chain().focus().setNodeSelection(pos).scrollIntoView().run();
			return;
		}
		if (!editor) return;
		// A table's position lies outside its text.
		const text = Selection.near(editor.state.doc.resolve(pos)).from;
		const start = sections.find((item) => item.position === pos && isSection(item));
		const article = host.closest('article');
		if (start && article) {
			editor.chain().focus(null, { scrollIntoView: false }).setTextSelection(text).run();
			section.show(article, editor.view, start);
			return;
		}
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

	// The content with new paths for files that move, unless it uses none of them.
	function relocated(moved: (path: string) => string) {
		if (!editor) return;
		const document = structuredClone(session.contents());
		return relocateDocument(document, path, path, moved) ? document.content.content : undefined;
	}

	export function writable() {
		return !!session.token;
	}

	export function usesMoved(moved: (path: string) => string) {
		return !!relocated(moved);
	}

	// What moved while the manuscript was open. An undo can bring back the old paths of figures and
	// references blocks that it restores.
	const moves: ((path: string) => string)[] = [];
	function followMoves(before: ProseMirrorNode) {
		if (!moves.length) return;
		const present: string[] = [];
		before.forEach(({ attrs }) => {
			for (const { src } of (attrs.panels ?? []) as Panel[]) present.push(beside(path, src));
			for (const file of (attrs.files ?? []) as string[]) present.push(beside(path, file));
		});
		const current = (file: string) => moves.reduce((place, moved) => moved(place), file);
		// The undo has to finish first.
		queueMicrotask(() => applyMoves((file) => (present.includes(file) ? file : current(file))));
	}

	export function relocate(moved: (path: string) => string) {
		moves.push(moved);
		applyMoves(moved);
	}

	function applyMoves(moved: (path: string) => string) {
		const blocks = relocated(moved);
		if (!editor || !blocks) return;
		// Undoing an earlier edit must not bring the old paths back.
		const tr = editor.state.tr.setMeta('addToHistory', false);
		editor.state.doc.forEach((node, position, i) => {
			const block = blocks[i];
			if (block.type === 'figure') tr.setNodeAttribute(position, 'panels', block.attrs.panels);
			if (block.type === 'bibliography') tr.setNodeAttribute(position, 'files', block.attrs.files);
		});
		// A read-only pane shows the new paths, but the other editor saves them.
		if (!session.token) tr.setMeta('preventUpdate', true);
		editor.view.dispatch(tr);
		if (session.token) void session.save();
		else describe(editor);
	}

	export async function prepareMove() {
		return !bibSources.dirty && (await session.close(false));
	}

	onMount(() => {
		figureView.load();
		footnoteView.load();
		zoom.load();
		pagePosition.load();
		commentView.load();
		headingNumbers.load();
		outlineDepth.load();
		pageOutline.load();
		const stop = session.start();
		return () => {
			stop();
			publishing.exit();
			editor?.destroy();
		};
	});
	// Another program may have changed the files in the meantime.
	function recheck() {
		void citationKeys.recheck();
		void bibSources.recheck();
		void session.recheck();
	}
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
		if (key === 'k' && !event.altKey && !event.shiftKey && editor && !publishing.preview) {
			event.preventDefault();
			void insertLink();
		}
		if (key === 'f' && editor && !publishing.preview) {
			event.preventDefault();
			findOpen = true;
			host.closest('article')?.querySelector<HTMLInputElement>('[aria-label="Find text"]')?.focus();
		}
	}
</script>

<svelte:window
	onfocus={recheck}
	onkeydown={shortcut}
	onbeforeunload={(event: BeforeUnloadEvent) => {
		if (session.dirty || bibSources.dirty) event.preventDefault();
	}}
	onpagehide={() => session.pageHide()}
	onpageshow={(event: PageTransitionEvent) => session.pageShow(event)}
/>
<!-- Phones can end an app in the background without telling it, and do not always report the focus. -->
<svelte:document
	onvisibilitychange={() => {
		if (document.visibilityState === 'visible') recheck();
		else if (session.dirty) void session.save();
	}}
/>
{#snippet repair()}
	{#if chosenBroken}
		<BrokenReference
			node={chosenBroken}
			options={replacements(chosen)}
			writable={!!session.token}
			replace={(target: string) => {
				if (editor && session.token && chosenBroken)
					editor.view.dispatch(replaceTarget(editor.state, chosenBroken, target));
			}}
		/>
	{/if}
{/snippet}
<EditorStatus {session} />
<!-- Narrow panes need the room for the text. The Outline tab lists the sections there. -->
{#if pageOutline.shown && editor && !publishing.preview && section.width >= 640}
	<PageOutline
		sections={outlined}
		current={section.position}
		height={section.height}
		jump={(position: number) => void jump(position)}
	/>
{/if}
<div class="top">
	<EditorToolbar
		{editor}
		{session}
		{publishing}
		{format}
		{marks}
		{inTable}
		linked={!!link}
		insertMath={() => insert('inlineEquation')}
		insertFootnote={() => insert('footnote')}
		insertLink={() => void insertLink()}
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
{#if imageProblem}
	<p role="alert">
		{imageProblem}
		<button type="button" onclick={() => (imageProblem = '')}>Dismiss</button>
	</p>
{/if}
{#if publishing.preview}
	<Preview {publishing} />
{/if}
<Sheet
	bind:host
	{scale}
	fontSize={session.fontSize}
	commented={!!comments.length}
	footnotes={hasFootnotes}
	hidden={!editor || publishing.preview}
>
	{#if editor && range && commentView.shown}
		<MarginComments
			{editor}
			selection={range}
			{comments}
			{current}
			writing={!!focused || !!link}
			writable={!!session.token}
			add={() => void comment()}
			{...commenting}
		/>
	{/if}
	{#if menu.shown.length && session.token}<ReferenceMenuList {menu} />{/if}
	{#if editor && suggestion && session.token}
		<EquationSuggestion
			{editor}
			position={suggestion.to}
			block={suggestion.block}
			accept={() => {
				if (editor && session.token) convertEquation(editor.view);
			}}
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
	{:else if editor && currentDocument && chosen === 'footnote'}
		{#key chosenAt}
			<FootnoteEditor
				{editor}
				document={currentDocument}
				position={chosenAt}
				note={chosenAttrs.note as LinkedText}
				writable={!!session.token}
				{update}
			/>
		{/key}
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
	{:else if editor && currentDocument && link}
		{#key link.from}
			<LinkEditor
				{editor}
				document={currentDocument}
				position={link.from}
				href={link.href}
				text={link.text}
				writable={!!session.token}
				save={changeLink}
				rename={renameLink}
				remove={() => changeLink()}
				leave={() => {
					linking = false;
					editor?.view.focus();
				}}
			/>
		{/key}
	{/if}
</Sheet>

<style>
	.top {
		position: sticky;
		top: 0;
		z-index: 1;
		margin: 0 -18px 18px;
	}
	[role='alert'] {
		padding: 12px;
		background: var(--warning-soft);
	}
	[role='alert'] button {
		padding: 5px 9px;
		border-radius: 4px;
	}
	[role='alert'] button:hover {
		background: var(--hover);
		color: var(--accent);
	}
</style>
