<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { baseKeymap } from '@tiptap/pm/commands';
	import { keydownHandler } from '@tiptap/pm/keymap';
	import { EditorState, Selection, TextSelection } from '@tiptap/pm/state';
	import { EditorView } from '@tiptap/pm/view';
	import type { LinkedText } from '#lib/document/typdoc.generated.js';
	import { enclosing } from './enclose.js';
	import { answerPhoneKey } from './phone-keys.js';
	import LinkEditor from './LinkEditor.svelte';
	import { linkAt, newLink, removeLink, setLink, setLinkText } from './links.js';
	import { documentOf, joinLines, linesOf } from './text-field.js';

	// A small field for text with links that is stored outside the page's own text.
	let {
		label,
		lines,
		multiple = false,
		placeholder,
		writable,
		update,
		leave,
		undo
	}: {
		label: string;
		lines: LinkedText[];
		multiple?: boolean;
		placeholder: string;
		writable: boolean;
		update: (lines: LinkedText[]) => void;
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
	const link = $derived.by(() => {
		if (!active || !current) return;
		const { selection } = current;
		return linkAt(selection) ?? (linking ? newLink(selection) : undefined);
	});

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

	// Tab, and an arrow key that has nowhere left to go, continue below a field with several lines.
	function leaves(view: EditorView, event: KeyboardEvent) {
		if (event.key === 'Escape') return true;
		if (!multiple) return event.key === 'Enter';
		if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
		if (event.key === 'Tab') return view.editable;
		const { doc, selection } = view.state;
		if (!selection.empty) return false;
		if (event.key === 'ArrowRight') return selection.to === doc.content.size - 1;
		return event.key === 'ArrowDown' && selection.$to.index(0) === doc.childCount - 1;
	}

	const editKey = keydownHandler(baseKeymap);
	function keydown(view: EditorView, event: KeyboardEvent) {
		if (event.isComposing) return false;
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
		return editKey(view, event);
	}

	onMount(() => {
		const created = new EditorView(host, {
			state: EditorState.create({ doc: documentOf(lines, multiple) }),
			editable: () => writable,
			attributes: () => ({
				role: 'textbox',
				'aria-label': label,
				'aria-multiline': String(multiple),
				'aria-readonly': String(!writable),
				// Read-only text can still be selected and copied.
				tabindex: '0'
			}),
			handleKeyDown: keydown,
			handleDOMEvents: {
				keypress: enclosing.keypress,
				beforeinput: (view, event) =>
					enclosing.beforeinput(view, event) || answerPhoneKey(view, event),
				// What is dropped here goes to the page, which moves blocks and inserts references.
				drop: () => true,
				dragover: () => true,
				dragenter: () => true
			},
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
		return () => {
			root.removeEventListener('addlink', add);
			created.destroy();
		};
	});

	// Shows changes from elsewhere, such as undo.
	$effect(() => {
		const document = documentOf(lines, multiple);
		if (!view || view.state.doc.eq(document)) return;
		const { tr, doc } = view.state;
		view.dispatch(tr.replaceWith(0, doc.content.size, document.content).setMeta('outside', true));
	});
	$effect(() => {
		void writable;
		view?.setProps({});
	});
	const empty = $derived(!current?.doc.textContent && (current?.doc.childCount ?? 1) === 1);
</script>

<div
	class="text-field"
	class:writable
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
	{#if view && current && link}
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
