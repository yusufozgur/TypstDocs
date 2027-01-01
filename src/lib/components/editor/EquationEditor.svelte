<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import type { Node } from '@tiptap/pm/model';
	import { TextSelection } from '@tiptap/pm/state';
	import Choice from './Choice.svelte';
	import SideCard from './SideCard.svelte';
	import { encloseInField, insertInField } from './enclose.js';
	import { problemOf } from './equations.svelte.js';
	import { continueAfter, run } from './structure-commands.js';
	import { switchLayout } from './equation-layout.js';

	let {
		editor,
		document,
		position,
		source,
		block,
		writable,
		update
	}: {
		editor: Editor;
		document: Node;
		position: number;
		source: string;
		block: boolean;
		writable: boolean;
		update: (attrs: Record<string, unknown>) => void;
	} = $props();
	const problem = $derived(problemOf(source, block));
	// The document and position identify the selection this answer belongs to.
	const switchable = $derived(document && position >= 0 && !!switchLayout(editor.state));

	function save(field: HTMLTextAreaElement) {
		update({ source: field.value.replaceAll(/\r\n?/g, '\n').replaceAll('\t', ' ') });
	}

	// Typst starts a new line of a block at a backslash. A new line alone only arranges the source.
	function breakLine(field: HTMLTextAreaElement) {
		const before = field.value.slice(0, field.selectionStart);
		const mark = /\\\s*$/.test(before) ? '' : /(^|\s)$/.test(before) ? '\\' : ' \\';
		insertInField(field, mark + '\n');
	}

	// Continues writing after the equation.
	function leave() {
		const { doc, selection, tr } = editor.state;
		if (block) run(editor, continueAfter(selection.to));
		else editor.view.dispatch(tr.setSelection(TextSelection.create(doc, selection.to)));
		editor.view.focus();
	}

	function setLayout() {
		const transaction = switchLayout(editor.state);
		if (transaction && writable) editor.view.dispatch(transaction.scrollIntoView());
	}
</script>

<SideCard label="Equation" {editor} {document} {position}>
	<div class="title">
		Typst math
		<a
			href="https://typst.app/docs/reference/math/"
			target="_blank"
			rel="noreferrer"
			aria-label="Help with equations"
			aria-describedby="math-help"
		>
			?
		</a>
		<div class="help" role="tooltip" id="math-help">
			<code>x^2</code>, <code>a_1</code>, <code>a/b</code>, <code>sqrt(x)</code>,
			<code>sum_(i=1)^n</code>, <code>alpha</code>, <code>"text"</code>. Click for the full
			reference.
		</div>
	</div>
	<textarea
		aria-label="Typst math"
		aria-invalid={!!problem}
		rows={Math.max(3, source.split('\n').length)}
		spellcheck="false"
		autocapitalize="off"
		readonly={!writable}
		value={source}
		onbeforeinput={(event) => {
			encloseInField(event);
		}}
		oninput={(event) => save(event.currentTarget)}
		onkeydown={(event) => {
			if (event.key === 'Enter' && event.shiftKey && block && writable && !event.isComposing) {
				event.preventDefault();
				breakLine(event.currentTarget);
			}
			if (event.key === 'Tab' && !event.shiftKey && !event.isComposing) {
				event.preventDefault();
				leave();
			}
			if (event.key !== 'Escape') return;
			event.preventDefault();
			editor.view.focus();
		}}></textarea>
	{#if problem}<p class="problem" role="status">{problem}</p>{/if}
	{#if writable && block}<p>
			Shift+Enter, or \ at the end of a line, starts a new line in the equation. Put &amp; where the
			lines should align.
		</p>{/if}
	{#if writable}<p class="keys">Tab continues after the equation. Escape returns to it.</p>{/if}
	<Choice
		label="Equation layout"
		options={[
			['inline', 'Inline'],
			['block', 'Block']
		]}
		value={block ? 'block' : 'inline'}
		disabled={!writable || !switchable}
		choose={setLayout}
	/>
	{#if writable && !switchable}<p>
			{block
				? 'A cross-reference needs this equation to stay a block.'
				: 'Only equations in top-level paragraphs can become blocks.'}
		</p>{/if}
</SideCard>

<style>
	textarea {
		width: 100%;
		padding: 6px;
		border: 1px solid var(--line);
		border-radius: 4px;
		font: 13px/1.5 monospace;
		resize: vertical;
		field-sizing: content;
		min-height: 5.5em;
	}
	textarea[aria-invalid='true'] {
		border-color: var(--danger);
	}
	p {
		color: var(--muted);
	}
	/* Phones have no Escape key. A tap on the text returns to it. */
	@media (pointer: coarse) {
		.keys {
			display: none;
		}
	}
	.title {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		color: var(--muted);
	}
	a {
		position: relative;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		border: 1px solid currentColor;
		border-radius: 50%;
		font-weight: 600;
		line-height: 1;
	}
	a:is(:hover, :focus-visible) {
		color: var(--panel);
		background: var(--accent);
	}
	/* Fingers need a larger target than the circle. */
	a::after {
		content: '';
		position: absolute;
		inset: -11px;
	}
	.help {
		display: none;
		position: absolute;
		z-index: 1;
		top: calc(100% + 4px);
		right: 0;
		width: max-content;
		max-width: 230px;
		padding: 6px 8px;
		border-radius: 4px;
		background: var(--accent);
		color: var(--panel);
		line-height: 1.6;
		pointer-events: none;
	}
	a:focus-visible + .help {
		display: block;
	}
	/* On touch screens, a tap opens the reference. */
	@media (hover: hover) {
		a:hover + .help {
			display: block;
		}
	}
	.problem {
		color: var(--danger);
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
</style>
