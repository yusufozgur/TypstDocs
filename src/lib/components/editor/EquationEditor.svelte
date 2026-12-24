<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import type { Node } from '@tiptap/pm/model';
	import { pagePosition } from './page-position.svelte.js';
	import { problemOf } from './equations.svelte.js';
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
	const gap = 16;
	const problem = $derived(problemOf(source, block));
	let card: HTMLDivElement;
	let place = $state({ left: 0, top: 0, width: 0 });
	// The document and position identify the selection this answer belongs to.
	const switchable = $derived(document && position >= 0 && !!switchLayout(editor.state));

	// Use the space beside the text. Narrow panes show the source below the equation.
	$effect(() => {
		// Moving the page changes the space beside it without resizing anything.
		void pagePosition.shift;
		const equation = document.nodeAt(position) && editor.view.nodeDOM(position);
		const frame = card.offsetParent;
		if (!(equation instanceof HTMLElement) || !frame) return;
		const observer = new ResizeObserver(() => {
			const page = frame.getBoundingClientRect();
			const text = editor.view.dom.getBoundingClientRect();
			const box = equation.getBoundingClientRect();
			const room = page.right - text.right - gap;
			if (room >= 140)
				place = {
					left: text.right - page.left + gap,
					top: box.top - page.top,
					width: Math.min(280, room)
				};
			else {
				const width = Math.min(320, text.width);
				const left = Math.min(box.left, text.right - width) - page.left;
				place = { left, top: box.bottom - page.top + 8, width };
			}
		});
		for (const element of [frame, editor.view.dom, equation]) observer.observe(element);
		return () => observer.disconnect();
	});

	function setBlock(next: boolean) {
		const transaction = next !== block && switchLayout(editor.state);
		if (transaction && writable) editor.view.dispatch(transaction.scrollIntoView());
	}
</script>

<div
	class="card"
	role="group"
	aria-label="Equation"
	bind:this={card}
	style:left={place.left + 'px'}
	style:top={place.top + 'px'}
	style:width={place.width + 'px'}
>
	<textarea
		aria-label="Typst math"
		aria-invalid={!!problem}
		rows="3"
		spellcheck="false"
		readonly={!writable}
		value={source}
		oninput={(event) =>
			update({ source: event.currentTarget.value.replaceAll(/\s*[\r\n\t]+\s*/g, ' ') })}
		onkeydown={(event) => {
			if (event.key !== 'Enter' && event.key !== 'Escape') return;
			event.preventDefault();
			editor.commands.focus();
		}}></textarea>
	{#if problem}<p class="problem" role="status">{problem}</p>{/if}
	<div class="layout" role="group" aria-label="Equation layout">
		<button
			type="button"
			aria-pressed={!block}
			disabled={!writable || (block && !switchable)}
			onclick={() => setBlock(false)}
		>
			Inline
		</button>
		<button
			type="button"
			aria-pressed={block}
			disabled={!writable || (!block && !switchable)}
			onclick={() => setBlock(true)}
		>
			Block
		</button>
	</div>
	{#if writable && !switchable}<p>
			{block
				? 'A cross-reference needs this equation to stay a block.'
				: 'Only equations in top-level paragraphs can become blocks.'}
		</p>{/if}
</div>

<style>
	.card {
		position: absolute;
		display: grid;
		gap: 8px;
		padding: 8px;
		background: white;
		border: 1px solid var(--line);
		border-radius: 5px;
		box-shadow: 0 2px 8px #0002;
		font-size: 12px;
	}
	textarea {
		width: 100%;
		padding: 6px;
		border: 1px solid var(--line);
		border-radius: 4px;
		font: 13px/1.5 monospace;
		resize: vertical;
	}
	textarea[aria-invalid='true'] {
		border-color: #b3261e;
	}
	p {
		color: var(--muted);
	}
	.problem {
		color: #b3261e;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.layout {
		display: flex;
		border: 1px solid var(--line);
		border-radius: 5px;
		overflow: hidden;
	}
	button {
		flex: 1;
		padding: 4px 8px;
		color: var(--muted);
	}
	button:hover:not(:disabled) {
		background: var(--hover);
	}
	button[aria-pressed='true'] {
		background: var(--accent);
		color: white;
	}
	button:disabled:not([aria-pressed='true']) {
		opacity: 0.5;
	}
</style>
