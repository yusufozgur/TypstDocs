<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import type { Node } from '@tiptap/pm/model';
	import { pagePosition } from './page-position.svelte.js';

	let {
		label,
		editor,
		document,
		position,
		children
	}: {
		label: string;
		editor: Pick<Editor, 'view'>;
		document: Node;
		position: number;
		children: Snippet;
	} = $props();
	const gap = 16;
	let card: HTMLDivElement;
	let place = $state({ left: 0, top: 0, width: 0 });

	// Use the space beside the text. Narrow panes show the card below the selected element or
	// the line of text at the position.
	$effect(() => {
		// Moving the page changes the space beside it without resizing anything.
		void pagePosition.shift;
		if (position > document.content.size) return;
		const node = editor.view.nodeDOM(position);
		const element = node instanceof HTMLElement ? node : undefined;
		const frame = card.offsetParent;
		if (!frame) return;
		const observer = new ResizeObserver(() => {
			const page = frame.getBoundingClientRect();
			const text = editor.view.dom.getBoundingClientRect();
			const box = element?.getBoundingClientRect() ?? editor.view.coordsAtPos(position);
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
		for (const observed of [frame, editor.view.dom, element])
			if (observed) observer.observe(observed);
		return () => observer.disconnect();
	});
</script>

<div
	class="card"
	role="group"
	aria-label={label}
	bind:this={card}
	style:left={place.left + 'px'}
	style:top={place.top + 'px'}
	style:width={place.width + 'px'}
>
	{@render children()}
</div>

<style>
	.card {
		position: absolute;
		z-index: 1;
		display: grid;
		gap: 8px;
		padding: 8px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 5px;
		box-shadow: 0 2px 8px #0002;
		font: 12px/1.5 system-ui;
		text-align: start;
	}
</style>
