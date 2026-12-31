<script lang="ts">
	import type { ReferenceMenu } from './reference-menu.svelte.js';

	let { menu }: { menu: ReferenceMenu } = $props();
	let popup: HTMLDivElement;
	let place = $state({ left: 0, top: 0 });
	const chosen = $derived(menu.shown[menu.index]);

	// Below the @, or above it where there is more room.
	$effect(() => {
		const { view, position, shown } = menu;
		const frame = popup.offsetParent;
		const area = popup.closest('article')?.getBoundingClientRect();
		if (!frame || !area || !view || !shown.length) return;
		const page = frame.getBoundingClientRect();
		const cursor = view.coordsAtPos(position);
		const { offsetWidth: width, offsetHeight: height } = popup;
		const left = Math.max(area.left + 8, Math.min(cursor.left, area.right - width - 8));
		const below = area.bottom - cursor.bottom;
		const above = below < height + 12 && cursor.top - area.top > below;
		place = {
			left: left - page.left,
			top: (above ? cursor.top - height - 4 : cursor.bottom + 4) - page.top
		};
	});
</script>

<!-- The focus stays in the text, where the keys choose an entry. -->
<div
	class="menu"
	role="listbox"
	aria-label="References"
	tabindex="-1"
	bind:this={popup}
	style:left={place.left + 'px'}
	style:top={place.top + 'px'}
	onmousedown={(event) => event.preventDefault()}
>
	{#each menu.shown as choice, i (choice.name + ' ' + choice.value)}
		<button
			type="button"
			role="option"
			tabindex="-1"
			aria-selected={i === menu.index}
			title={choice.label + (choice.detail && ': ' + choice.detail)}
			{@attach (entry: HTMLElement) => {
				if (i !== menu.index) return;
				// The page must not scroll with the list.
				const list = entry.parentElement!;
				const { offsetTop: top, offsetHeight: height } = entry;
				if (top < list.scrollTop) list.scrollTop = top;
				else if (top + height > list.scrollTop + list.clientHeight)
					list.scrollTop = top + height - list.clientHeight;
			}}
			onclick={() => menu.accept(i)}
		>
			<span class="label">{choice.label}</span>
			<span class="detail">{choice.detail}</span>
		</button>
	{/each}
</div>
<span class="sr-only" role="status">
	{#if chosen}
		{chosen.label}, {menu.index + 1} of {menu.shown.length}. Enter inserts it, Escape keeps the
		text.
	{/if}
</span>

<style>
	.menu {
		position: absolute;
		z-index: 3;
		width: 340px;
		max-width: calc(100vw - 16px);
		max-height: 232px;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 4px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 5px;
		box-shadow: 0 2px 8px #0002;
		text-align: start;
	}
	button {
		display: flex;
		align-items: baseline;
		gap: 8px;
		width: 100%;
		padding: 4px 8px;
		border-radius: 3px;
		font: 13px/1.5 system-ui;
		text-align: start;
	}
	button:hover {
		background: var(--hover);
	}
	button[aria-selected='true'] {
		background: var(--selected);
	}
	span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.label {
		flex: none;
		max-width: 60%;
		color: var(--accent);
	}
	.detail {
		min-width: 0;
		color: var(--muted);
		font-size: 12px;
	}
</style>
