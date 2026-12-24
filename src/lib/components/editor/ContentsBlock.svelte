<script lang="ts">
	import type { Section } from './extensions.js';
	import { formatNumber, headingNumbers } from './heading-numbers.svelte.js';

	let { entries, jump }: { entries: Section[]; jump: (position: number) => void } = $props();
	let open = $state(true);
	const action = $derived(open ? 'Collapse table of contents' : 'Expand table of contents');
</script>

<nav aria-label="Table of contents">
	<button
		type="button"
		class="fold-arrow"
		title={action}
		aria-label={action}
		aria-expanded={open}
		onclick={() => (open = !open)}
	></button>
	<div class="label">Table of contents</div>
	{#if open}
		{#each entries as entry (entry.id || entry.position)}
			<button
				type="button"
				class="entry"
				style:padding-left={(entry.level - 1) * 1.5 + 'em'}
				onclick={() => jump(entry.position)}
			>
				{formatNumber(entry.counts ?? [], headingNumbers.style)}
				{entry.title}
			</button>
		{:else}
			<div class="empty">Headings will appear here.</div>
		{/each}
	{/if}
</nav>

<style>
	nav {
		position: relative;
	}
	.label,
	.empty {
		color: var(--muted);
	}
	.label {
		margin-bottom: 4px;
		font: 12px system-ui;
	}
	.entry {
		display: block;
		width: 100%;
		font: inherit;
		line-height: 1.6;
		text-align: left;
	}
	.entry:hover {
		text-decoration: underline;
	}
	/* Lines up with the arrows of the headings, outside the border and padding of the block. */
	.fold-arrow {
		right: calc(100% + 9px);
		height: 18px;
	}
</style>
