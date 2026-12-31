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
	// The card does not scroll by itself, so that the wheel scrolls the page behind it. It follows the
	// current section instead.
	function follow(entry: HTMLElement) {
		const card = entry.parentElement!;
		const { top, bottom } = entry.getBoundingClientRect();
		const box = card.getBoundingClientRect();
		if (top < box.top) card.scrollTop -= box.top - top + 6;
		else if (bottom > box.bottom) card.scrollTop += bottom - box.bottom + 6;
	}
	// Other sections can be listed after scrolling. A card that shrinks would leave the pointer outside
	// and close.
	function keepSize(card: HTMLElement) {
		const observer = new ResizeObserver(() => {
			card.style.minWidth = card.offsetWidth + 'px';
			card.style.setProperty('--seen', card.offsetHeight + 'px');
		});
		observer.observe(card);
		return () => observer.disconnect();
	}
	const leaves = (target: EventTarget | null) => !(target instanceof Node && nav?.contains(target));
</script>

<svelte:window
	onpointerdown={(event: PointerEvent) => {
		if (open && leaves(event.target)) open = false;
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
			<div class="card" style:--room={room + 'px'} {@attach keepSize}>
				{#each shown as section (section.position)}
					<button
						type="button"
						aria-current={section.position === current ? 'location' : undefined}
						style:padding-left={10 + (section.level - top) * 12 + 'px'}
						{@attach (entry: HTMLElement) => {
							if (section.position === current) follow(entry);
						}}
						onclick={() => {
							// The author may want to look at another section next.
							open = hovered;
							jump(section.position);
						}}
					>
						{formatNumber(section.counts ?? [], headingNumbers.style)}
						{section.title}
					</button>
				{/each}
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
	.card {
		position: absolute;
		left: 4px;
		transform: translateY(-50%);
		display: grid;
		align-content: start;
		width: max-content;
		max-width: 280px;
		min-height: min(var(--seen, 0px), var(--room));
		max-height: var(--room);
		padding: 6px;
		overflow: hidden;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 8px;
		box-shadow: 0 4px 16px #0002;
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
