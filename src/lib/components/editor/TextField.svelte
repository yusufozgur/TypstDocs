<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { baseKeymap } from '@tiptap/pm/commands';
	import { dropCursor } from '@tiptap/pm/dropcursor';
	import { keydownHandler } from '@tiptap/pm/keymap';
	import { EditorState, NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
	import { DecorationSet, EditorView } from '@tiptap/pm/view';
	import { withoutControls, type Citation } from '#lib/document/linked-text.js';
	import type { CaptionText } from '#lib/document/typdoc.generated.js';
	import { brokenDecorations, findBroken } from './broken-references.js';
	import BrokenReference from './BrokenReference.svelte';
	import { referenceTargets, type References } from './caption-items.js';
	import CitationEditor from './CitationEditor.svelte';
	import { nameDecorations } from './citation-names.js';
	import { copiedText, copySerializer } from './copied-text.js';
	import { draggedReference, isReferenceDrag } from './drop-cursor.js';
	import { itemEvents, placeCursors, targetDecorations } from './inline-items.js';
	import { ReferenceMenu } from './reference-menu.svelte.js';
	import ReferenceMenuList from './ReferenceMenu.svelte';
	import SideCard from './SideCard.svelte';
	import LinkEditor from './LinkEditor.svelte';
	import { linkAt, newLink, removeLink, setLink, setLinkText } from './links.js';
	import { documentOf, joinLines, linesOf } from './text-field.js';

	// A small field for text with links that is stored outside the page's own text. It can also hold
	// citations and cross-references if it knows those of the manuscript.
	let {
		label,
		lines,
		multiple = false,
		placeholder,
		references,
		writable,
		update,
		leave,
		undo
	}: {
		label: string;
		lines: CaptionText[];
		multiple?: boolean;
		placeholder: string;
		references?: References;
		writable: boolean;
		update: (lines: CaptionText[]) => void;
		// Continues writing after the field.
		leave: () => void;
		undo: (redo: boolean) => void;
	} = $props();
	let root: HTMLDivElement;
	let host: HTMLDivElement;
	let view = $state.raw<EditorView>();
	let current = $state.raw<EditorState>();
	let active = $state(false);
	let linking = $state(false);
	const menu = new ReferenceMenu(() => references?.choices() ?? []);
	// Whether a reference is dragged over the field.
	let over = $state(false);
	const kind = $derived(references ? 'caption' : multiple ? 'lines' : 'line');
	const link = $derived.by(() => {
		if (!active || !current) return;
		const { selection } = current;
		return linkAt(selection) ?? (linking ? newLink(selection) : undefined);
	});

	const chosen = $derived.by(() => {
		const selection = active && current?.selection;
		if (!(selection instanceof NodeSelection)) return;
		return { node: selection.node, position: selection.from };
	});
	const broken = $derived(
		references && current && chosen
			? findBroken(current.doc, references.keys, references.targets).find(
					({ position }) => position === chosen.position
				)?.node
			: undefined
	);

	function changeItem(attrs: Partial<Citation>) {
		if (!view?.editable || !chosen) return;
		const { node, position } = chosen;
		const { tr } = view.state;
		tr.setNodeMarkup(position, undefined, { ...node.attrs, ...attrs });
		view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, position)));
	}

	// Inserts a citation or cross-reference after the selection or at another position.
	function insertReference(name: string, value: string, position?: number) {
		if (!view?.editable || !references) return;
		if (name === 'crossReference' && !references.targets.has(value)) return;
		const { tr, schema, selection } = view.state;
		// Ctrl+A also selects the end of the field, where no reference fits.
		const at = position ?? Selection.near(selection.$to, -1).to;
		tr.insert(at, schema.nodes[name].create({ [referenceTargets[name]]: value }));
		view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)));
		view.focus();
	}

	// Takes references that are dragged here. Everything else goes to the page, which moves blocks.
	function dragOver(event: DragEvent) {
		if (!references || !writable || !isReferenceDrag(event)) return true;
		event.preventDefault();
		event.stopPropagation();
		over = true;
		return true;
	}

	function drop(view: EditorView, event: DragEvent) {
		over = false;
		const dragged = references && writable && draggedReference(event);
		if (!dragged) return true;
		event.preventDefault();
		event.stopPropagation();
		const place = view.posAtCoords({ left: event.clientX, top: event.clientY });
		insertReference(dragged.name, dragged.value, place?.pos);
		return true;
	}

	async function addLink() {
		if (!view?.editable) return;
		view.focus();
		linking = true;
		await tick();
		root.querySelector<HTMLInputElement>('input[aria-label="Link address"]')?.select();
	}

	function changeLink(href?: string, text?: string) {
		if (!view?.editable) return;
		linking = false;
		view.dispatch(href ? setLink(view.state, href, text) : removeLink(view.state));
	}

	function renameLink(text: string) {
		if (view?.editable) view.dispatch(setLinkText(view.state, text));
	}

	// Tab leaves the field, where the browser would move to the next one on the page. An arrow key that
	// has nowhere left to go continues below a field with several lines.
	function leaves(view: EditorView, event: KeyboardEvent) {
		if (event.key === 'Escape') return true;
		if (event.key === 'Tab' && !event.shiftKey) return view.editable;
		if (!multiple) return event.key === 'Enter';
		if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
		const { doc, selection } = view.state;
		if (!selection.empty) return false;
		if (event.key === 'ArrowRight') return selection.to === doc.content.size - 1;
		return event.key === 'ArrowDown' && selection.$to.index(0) === doc.childCount - 1;
	}

	const editKey = keydownHandler(baseKeymap);
	function keydown(view: EditorView, event: KeyboardEvent) {
		if (event.isComposing) return false;
		if (menu.answer(event)) return true;
		const key = event.key.toLowerCase();
		const command = (event.ctrlKey || event.metaKey) && !event.altKey;
		if (command && key === 'k' && !event.shiftKey) {
			// The page has the same shortcut for its own text.
			event.stopPropagation();
			void addLink();
			return true;
		}
		if (command && (key === 'z' || key === 'y')) {
			undo(key === 'y' || event.shiftKey);
			return true;
		}
		// Browsers look for the start and end outside the block, which is not editable.
		if (command && (key === 'home' || key === 'end')) {
			const { doc, selection, tr } = view.state;
			const edge = key === 'home' ? Selection.atStart(doc).from : Selection.atEnd(doc).to;
			const anchor = event.shiftKey ? selection.anchor : edge;
			view.dispatch(tr.setSelection(TextSelection.between(doc.resolve(anchor), doc.resolve(edge))));
			return true;
		}
		if (leaves(view, event)) {
			leave();
			return true;
		}
		if (event.key === 'Tab') return view.editable;
		return editKey(view, event);
	}

	onMount(() => {
		const doc = documentOf(lines, kind);
		const nameOf = (id: string) => references?.nameOf(id) ?? id;
		const created = new EditorView(host, {
			state: EditorState.create({
				doc,
				// Offers references after @, and shows where a dragged one will land.
				plugins: references
					? [menu.plugin(), dropCursor({ width: 2, color: false, class: 'drop-cursor in-field' })]
					: []
			}),
			editable: () => writable,
			attributes: () => ({
				role: 'textbox',
				'aria-label': label,
				'aria-multiline': String(multiple),
				'aria-readonly': String(!writable),
				// Read-only text can still be selected and copied.
				tabindex: '0'
			}),
			decorations: ({ doc }) =>
				references &&
				DecorationSet.create(doc, [
					...nameDecorations(doc, references.names),
					...brokenDecorations(doc, references.keys, references.targets),
					...targetDecorations(doc, references.nameOf),
					...placeCursors(doc)
				]),
			clipboardTextSerializer: (_slice, { state }) =>
				copiedText(state.doc, state.selection, nameOf),
			clipboardSerializer: copySerializer(doc.type.schema, nameOf),
			handleKeyDown: keydown,
			handleDOMEvents: {
				...itemEvents,
				drop,
				dragover: (_view, event) => dragOver(event),
				dragenter: (_view, event) => dragOver(event),
				dragleave(view, { relatedTarget }) {
					if (!(relatedTarget instanceof Node) || !view.dom.contains(relatedTarget)) over = false;
				}
			},
			transformPastedHTML: withoutControls,
			transformPastedText: withoutControls,
			transformPasted: (slice) => (multiple ? slice : joinLines(slice)),
			dispatchTransaction(transaction) {
				const next = created.state.apply(transaction);
				if (!next.selection.eq(created.state.selection)) linking = false;
				created.updateState(next);
				current = next;
				if (transaction.docChanged && !transaction.getMeta('outside')) update(linesOf(next.doc));
			}
		});
		view = created;
		current = created.state;
		// The toolbar asks for a link in the field that was used last.
		const add = () => void addLink();
		root.addEventListener('addlink', add);
		// The sidebars and the page insert references into the field that was used last.
		const insert = (event: CustomEvent<{ name: string; value: string }>) =>
			insertReference(event.detail.name, event.detail.value);
		root.addEventListener('insertreference', insert as EventListener);
		return () => {
			root.removeEventListener('insertreference', insert as EventListener);
			root.removeEventListener('addlink', add);
			created.destroy();
		};
	});

	// Shows changes from elsewhere, such as undo.
	$effect(() => {
		const document = documentOf(lines, kind);
		if (!view || view.state.doc.eq(document)) return;
		const { tr, doc } = view.state;
		view.dispatch(tr.replaceWith(0, doc.content.size, document.content).setMeta('outside', true));
	});
	$effect(() => {
		void writable;
		// The names and problems of references change with the manuscript.
		if (references) void [references.keys, references.names, references.targets];
		view?.setProps({});
	});
	const empty = $derived(
		(current?.doc.childCount ?? 1) === 1 && !current?.doc.firstChild?.childCount
	);
</script>

<svelte:window ondragend={() => (over = false)} />
{#snippet repair()}
	{#if broken && references}
		<BrokenReference
			node={broken}
			options={references.options(broken.type.name)}
			{writable}
			replace={(target: string) => {
				if (broken && writable) references.replace(broken, target);
			}}
		/>
	{/if}
{/snippet}
<div
	class="text-field"
	class:writable
	class:takes-drop={over}
	data-takes-references={references ? '' : undefined}
	bind:this={root}
	ondragstart={(event) => {
		// Dragging selected text must not drag the block around the field.
		event.preventDefault();
		event.stopPropagation();
	}}
	role="presentation"
	onfocusin={() => (active = true)}
	onfocusout={(event) => {
		if (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) return;
		// The author may have gone to another window to copy an address.
		if (!document.hasFocus()) return;
		active = false;
		linking = false;
	}}
>
	<div class="host" data-placeholder={empty && writable ? placeholder : ''} bind:this={host}></div>
	{#if menu.shown.length && writable}<ReferenceMenuList {menu} />{/if}
	{#if view && current && chosen?.node.type.name === 'citation'}
		<CitationEditor
			editor={{ view }}
			document={current.doc}
			position={chosen.position}
			citation={chosen.node.attrs as Citation}
			{writable}
			update={changeItem}
		>
			{@render repair()}
		</CitationEditor>
	{:else if view && current && chosen && broken}
		<SideCard
			label="Cross-reference"
			editor={{ view }}
			document={current.doc}
			position={chosen.position}
		>
			{@render repair()}
		</SideCard>
	{:else if view && current && link}
		{#key link.from}
			<LinkEditor
				editor={{ view }}
				document={current.doc}
				position={link.from}
				href={link.href}
				text={link.text}
				{writable}
				save={changeLink}
				rename={renameLink}
				remove={() => changeLink()}
				leave={() => {
					linking = false;
					view?.focus();
				}}
			/>
		{/key}
	{/if}
</div>

<style>
	.text-field {
		flex: 1;
		min-width: 0;
		cursor: text;
	}
	.host {
		/* Holds the line that shows where a reference will land. The page would remove it. */
		position: relative;
		display: grid;
	}
	/* The field shares its place with the hint. */
	.host::before {
		content: attr(data-placeholder);
		padding: 0 4px;
		color: var(--muted);
		pointer-events: none;
	}
	.host::before,
	.host > :global(.ProseMirror) {
		grid-area: 1 / 1;
		min-width: 0;
	}
	.host > :global(.ProseMirror) {
		/* Keeps the first letter off the outline of the field. */
		padding: 0 4px;
		overflow-wrap: anywhere;
	}
	.writable .host:hover {
		background: var(--hover);
	}
</style>
