<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import type { Selection } from '@tiptap/pm/state';
	import CommentCard from './CommentCard.svelte';
	import Icon from './Icon.svelte';
	import { canComment, type Comment } from './comments.js';
	import { figureView, footnoteView, marginItems } from './margin-figures.svelte.js';
	import { pagePosition } from './page-position.svelte.js';

	let {
		editor,
		selection,
		comments,
		current,
		writing,
		writable,
		add,
		focus,
		change,
		remove,
		leave
	}: {
		editor: Editor;
		selection: Selection;
		comments: Comment[];
		current: string;
		writing: boolean;
		writable: boolean;
		add: () => void;
		focus: (id: string) => void;
		change: (id: string, text: string) => void;
		remove: (id: string) => void;
		leave: () => void;
	} = $props();
	type Box = { left: number; top: number; width: number; height: number };
	type Place = { left: number; top: number; width: number; line: string; marked: Box[] };
	const gap = 8;
	let layer: HTMLDivElement;
	let places = $state.raw<Record<string, Place>>({});
	// Narrow panes have no margin, so they show only the current comment, below its text.
	let margin = $state(true);
	let button = $state.raw<{ left: number; top: number }>();
	const visible = $derived(margin ? comments : comments.filter(({ id }) => id === current));
	const selected = $derived(writable && !writing && !!selection && canComment(editor.state));

	function place() {
		const root = editor.view.dom;
		const sheet = root.closest('.sheet');
		if (!sheet || !layer.offsetParent) return;
		const page = layer.getBoundingClientRect();
		const text = root.getBoundingClientRect();
		const paper = sheet.getBoundingClientRect();
		const boxOf = ({ left, top, width, height }: DOMRect): Box => ({
			left: left - page.left,
			top: top - page.top,
			width,
			height
		});
		const right = text.right - page.left;
		const column = paper.right - page.left + 24;
		const width = Math.min(280, page.width - column);
		margin = width >= 150;
		// Figures and footnotes can share the margin.
		const taken = [...root.querySelectorAll(marginItems)]
			.filter((item) => getComputedStyle(item).position === 'absolute')
			.map((item) => item.getBoundingClientRect())
			// A collapsed section hides what belongs to it.
			.filter((box) => box.height)
			.map(boxOf);
		const next: Record<string, Place> = {};
		let end = 0;
		for (const { id } of visible) {
			const card = layer.querySelector<HTMLElement>('[data-card="' + CSS.escape(id) + '"]');
			const marked = [...root.querySelectorAll('[data-comment="' + CSS.escape(id) + '"]')]
				.flatMap((element) => [...element.getClientRects()])
				.filter((box) => box.width)
				.map(boxOf);
			// A collapsed section hides its comments.
			if (!card || !marked.length) continue;
			const [first] = marked;
			if (!margin) {
				const size = Math.min(320, text.width);
				const last = marked[marked.length - 1];
				next[id] = {
					left: Math.max(0, Math.min(first.left, right - size)),
					top: last.top + last.height + gap,
					width: size,
					line: '',
					marked
				};
				continue;
			}
			let top = Math.max(first.top, end);
			for (const box of taken)
				if (top < box.top + box.height + gap && top + card.offsetHeight + gap > box.top)
					top = box.top + box.height + gap;
			end = top + card.offsetHeight + gap;
			// The line runs in the space below the first marked line of text, then crosses the margin.
			const line = marked.filter(
				(box) => box.top < first.top + first.height && box.top + box.height > first.top
			);
			const x = Math.max(...line.map((box) => box.left + box.width));
			const y = Math.max(...line.map((box) => box.top + box.height)) + 1;
			next[id] = {
				left: column,
				top,
				width,
				line: `M${x} ${y}H${Math.max(x, right)}L${column} ${top + 14}`,
				marked
			};
		}
		places = next;
		if (selected)
			button = {
				left: Math.min(paper.right - page.left - 15, page.width - 30),
				top: editor.view.coordsAtPos(selection.head).top - page.top - 3
			};
	}

	$effect(() => {
		// Moving the page or a figure changes the margin without resizing anything.
		const aside = [figureView.aside, footnoteView.aside].includes(true);
		void [pagePosition.shift, selection];
		const observer = new ResizeObserver(place);
		observer.observe(layer);
		observer.observe(editor.view.dom);
		if (visible.length)
			for (const card of layer.querySelectorAll('[data-card]')) observer.observe(card);
		// Figures and footnotes in the margin find their own places first.
		const frame = aside ? requestAnimationFrame(place) : 0;
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	});
</script>

<div class="layer" bind:this={layer}>
	<svg aria-hidden="true">
		{#each visible as { id } (id)}
			{@const place = places[id]}
			{#if place}
				<g class={{ current: id === current }}>
					{#if id === current}
						{#each place.marked as box, i (i)}
							<rect x={box.left} y={box.top} width={box.width} height={box.height} />
						{/each}
					{/if}
					<path d={place.line} />
				</g>
			{/if}
		{/each}
	</svg>
	{#each visible as comment (comment.id)}
		{@const place = places[comment.id]}
		<div
			data-card={comment.id}
			class={['card', { current: comment.id === current, unplaced: !place }]}
			style:left={(place?.left ?? 0) + 'px'}
			style:top={(place?.top ?? 0) + 'px'}
			style:width={(place?.width ?? 200) + 'px'}
		>
			<CommentCard {comment} {writable} {focus} {change} {remove} {leave} />
		</div>
	{/each}
	{#if selected && button}
		<button
			type="button"
			class="add"
			title="Comment on the selected text (Ctrl+Alt+M)"
			aria-label="Comment on the selected text"
			style:left={button.left + 'px'}
			style:top={button.top + 'px'}
			onmousedown={(event) => event.preventDefault()}
			onclick={add}
		>
			<Icon name="comment" />
		</button>
	{/if}
</div>

<style>
	.layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	svg {
		position: absolute;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	path {
		fill: none;
		stroke: #d9b44a;
		stroke-width: 1;
		opacity: 0.55;
	}
	.current path {
		stroke: #b8860b;
		stroke-width: 1.5;
		opacity: 1;
	}
	rect {
		fill: #ffc83d;
		opacity: 0.35;
		mix-blend-mode: multiply;
	}
	:global([data-theme='dark']) rect {
		mix-blend-mode: normal;
	}
	.card,
	.add {
		position: absolute;
		pointer-events: auto;
	}
	.card.current {
		z-index: 1;
		border-radius: 5px;
		box-shadow: 0 2px 8px #0002;
	}
	/* Hidden cards still have a height to measure, and a new one can already take the focus. */
	.unplaced {
		opacity: 0;
		pointer-events: none;
	}
	.add {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 50%;
		box-shadow: 0 2px 8px #0002;
		color: var(--accent);
	}
	.add:hover {
		background: var(--hover);
	}
</style>
