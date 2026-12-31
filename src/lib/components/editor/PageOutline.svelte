<script lang="ts">
	import type { Section } from './extensions.js';
	import { formatNumber, headingNumbers } from './heading-numbers.svelte.js';
	import { nearbySections } from './page-outline.svelte.js';

	// Lines at the edge of the pane, one for each section. They open a card with the titles.
	let {
		sections,
		current,
		height,
		jump
	}: {
		sections: Section[];
		current?: number;
		// The height of the pane.
		height: number;
		jump: (position: number) => void;
	} = $props();
	const pitch = 10;
	// Leaves out the toolbar and some space around the lines.
	const room = $derived(Math.max(0, height - 130));
	const shown = $derived(nearbySections(sections, current, Math.floor(room / pitch)));
	const top = $derived(Math.min(...shown.map(({ level }) => level)));
	let open = $state(false);
	let hovered = false;
	let nav = $state<HTMLElement>();
	let trigger = $state<HTMLButtonElement>();
	let frame = $state<HTMLElement>();
	// The card does not scroll by itself, so that the wheel scrolls the page behind it. Instead, it keeps
	// the current section in the middle of the frame, and ends where the list does. The frame is
	// invisible and keeps its size, so that a card that shrinks does not leave the pointer outside, and
	// close.
	function center(frame: HTMLElement) {
		const card = frame.firstElementChild as HTMLElement;
		const list = card.firstElementChild as HTMLElement;
		const index = shown.findIndex(({ position }) => position === current);
		const entry = list.children[Math.max(0, index)];
		const limit = room;
		const place = () => {
			const length = list.offsetHeight;
			const size = Math.min(limit, length * 2);
			const { top, height } = entry.getBoundingClientRect();
			// From the start of the list to the middle of the entry.
			const before = top + height / 2 - list.getBoundingClientRect().top;
			const start = Math.max(0, size / 2 - before);
			frame.style.height = size + 'px';
			frame.style.minWidth = frame.offsetWidth + 'px';
			card.style.top = start + 'px';
			card.style.height = Math.min(size, size / 2 + length - before) - start + 'px';
			card.scrollTop = before - size / 2;
		};
		place();
		const observer = new ResizeObserver(place);
		observer.observe(list);
		return () => observer.disconnect();
	}
	const leaves = (target: EventTarget | null) => !(target instanceof Node && nav?.contains(target));
</script>

<svelte:window
	onpointerdown={(event: PointerEvent) => {
		if (open && (leaves(event.target) || event.target === frame)) open = false;
	}}
/>

{#if shown.length && room >= 80}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions (the button and its card open and close together) -->
	<nav
		bind:this={nav}
		aria-label="Page outline"
		onpointerenter={(event) => {
			if (event.pointerType === 'mouse') open = hovered = true;
		}}
		onpointerleave={(event) => {
			if (event.pointerType === 'mouse') open = hovered = false;
		}}
		onfocusout={(event) => {
			if (!hovered && event.relatedTarget && leaves(event.relatedTarget)) open = false;
		}}
		onkeydown={(event) => {
			if (event.key !== 'Escape' || !open) return;
			event.stopPropagation();
			trigger?.focus();
			open = false;
		}}
	>
		<button
			type="button"
			class="lines"
			bind:this={trigger}
			aria-label="Show page outline"
			aria-expanded={open}
			style:max-height={room + 'px'}
			onclick={() => (open = true)}
		>
			{#each shown as { position, level } (position)}
				<span
					class={{ current: position === current }}
					style:height={pitch + 'px'}
					style:width={Math.max(5, 13 - (level - top) * 3) + 'px'}
				></span>
			{/each}
		</button>
		{#if open}
			<div class="frame" bind:this={frame} {@attach center}>
				<div class="card">
					<div class="list">
						{#each shown as section (section.position)}
							{@const title =
								`${formatNumber(section.counts ?? [], headingNumbers.style)} ${section.title}`.trim()}
							<button
								type="button"
								aria-current={section.position === current ? 'location' : undefined}
								{title}
								style:padding-left={10 + (section.level - top) * 12 + 'px'}
								onclick={() => {
									// The author may want to look at another section next.
									open = hovered;
									jump(section.position);
								}}
							>
								<span class="title">{title}</span>
							</button>
						{/each}
					</div>
				</div>
			</div>
		{/if}
	</nav>
{/if}

<style>
	/* Stays in the padding of the pane, halfway down, while the page scrolls. */
	nav {
		position: sticky;
		top: calc(50% + 20px);
		z-index: 1;
		width: 18px;
		height: 0;
		margin-left: -18px;
	}
	.lines {
		position: absolute;
		left: 0;
		transform: translateY(-50%);
		display: grid;
		align-content: start;
		width: 18px;
		min-width: 0;
		min-height: 0;
		padding-left: 3px;
		overflow: hidden;
	}
	.lines span {
		display: grid;
		align-items: center;
	}
	.lines span::after {
		content: '';
		height: 2px;
		border-radius: 1px;
		background: var(--guide);
	}
	.lines .current::after {
		background: var(--ink);
	}
	.frame {
		position: absolute;
		left: 4px;
		transform: translateY(-50%);
		width: max-content;
		max-width: 280px;
	}
	.card {
		position: relative;
		overflow: hidden;
		background: var(--panel);
		border-radius: 8px;
		/* A border would take space from the list. */
		box-shadow:
			0 0 0 1px var(--line),
			0 4px 16px #0002;
	}
	.list {
		display: grid;
		padding: 6px;
	}
	.title {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.card button {
		padding: 6px 10px;
		border-radius: 4px;
		text-align: left;
		font-size: 13px;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.card button:hover {
		background: var(--hover);
	}
	.card [aria-current] {
		background: var(--selected);
		font-weight: 600;
	}
</style>
