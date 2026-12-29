<script lang="ts" module>
	import type { IconName } from '#lib/components/editor/icons.js';

	// The count shows how many problems the tool lists.
	export type Tab = { name: string; icon: IconName; problems?: number };
</script>

<script lang="ts">
	import Icon from '#lib/components/editor/Icon.svelte';
	import type { Snippet } from 'svelte';
	let {
		side,
		tabs,
		minimum = 196,
		width = $bindable(),
		selected = $bindable(),
		children
	}: {
		side: 'left' | 'right';
		tabs: Tab[];
		minimum?: number;
		width: number;
		selected: number;
		children: Snippet<[number]>;
	} = $props();
	const direction = $derived(side === 'left' ? 1 : -1);
	const label = $derived(side === 'left' ? 'Left' : 'Right');
	let drag = $state<{ start: number; width: number } | null>(null);
	function resize(value: number) {
		width = Math.min(420, Math.max(minimum, Math.round(value)));
	}
	function keys(e: KeyboardEvent) {
		if (e.key === 'Home') resize(minimum);
		else if (e.key === 'End') resize(420);
		else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
			resize(width + direction * (e.key === 'ArrowLeft' ? -12 : 12));
		else return;
		e.preventDefault();
	}
</script>

<aside aria-label={label + ' sidebar'} class={side} style:--width={width + 'px'}>
	<div class="tabs" role="tablist" aria-label={label + ' tools'}>
		{#each tabs as { name, icon, problems }, i (name)}
			<button
				type="button"
				role="tab"
				id={side + i}
				aria-controls={side + '-panel'}
				aria-selected={selected === i}
				tabindex={selected === i ? 0 : -1}
				onclick={() => (selected = i)}
				onkeydown={(event) => {
					if (
						event.key === 'ArrowRight' ||
						event.key === 'ArrowLeft' ||
						event.key === 'Home' ||
						event.key === 'End'
					) {
						event.preventDefault();
						selected =
							event.key === 'Home'
								? 0
								: event.key === 'End'
									? tabs.length - 1
									: (i + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
						document.getElementById(side + selected)?.focus();
					}
				}}
			>
				<Icon name={icon} size={18} />
				{name}
				{#if problems}<span class="problems" aria-hidden="true">{problems}</span>{/if}
			</button>
		{/each}
	</div>
	<h2>{tabs[selected]?.name}</h2>
	<div role="tabpanel" tabindex="0" id={side + '-panel'} aria-labelledby={side + selected}>
		{@render children(selected)}
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (WAI-ARIA focusable window splitter) -->
	<div
		class={['splitter', { dragging: drag !== null }]}
		role="separator"
		aria-label={'Resize ' + side + ' sidebar'}
		aria-orientation="vertical"
		aria-valuemin={minimum}
		aria-valuemax="420"
		aria-valuenow={width}
		tabindex="0"
		onkeydown={keys}
		onpointerdown={(e) => {
			if (e.button !== 0) return;
			e.currentTarget.setPointerCapture(e.pointerId);
			drag = { start: e.clientX, width };
		}}
		onpointermove={(e) => {
			if (drag) resize(drag.width + direction * (e.clientX - drag.start));
		}}
		onlostpointercapture={() => (drag = null)}
	></div>
</aside>

<style>
	aside {
		position: relative;
		background: var(--panel);
		width: min(var(--width), 28vw);
		display: flex;
		flex-direction: column;
		min-height: 0;
	}
	.left {
		border-right: 1px solid var(--line);
	}
	.right {
		border-left: 1px solid var(--line);
	}
	.tabs {
		display: flex;
		justify-content: center;
		padding: 0 6px;
		border-bottom: 1px solid var(--line);
		min-height: 45px;
		flex: none;
	}
	h2 {
		flex: none;
		padding: 16px 16px 0;
		font-size: 14px;
		font-weight: 700;
	}
	button {
		position: relative;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 2px;
		/* Equal widths keep the tabs in place. Narrow windows shrink them. */
		flex: 0 1 68px;
		min-width: 0;
		font-size: 11px;
		line-height: 1.2;
		color: var(--muted);
		border-bottom: 2px solid transparent;
		padding-top: 2px;
	}
	.problems {
		position: absolute;
		top: 3px;
		left: calc(50% + 5px);
		min-width: 15px;
		padding: 0 4px;
		border-radius: 8px;
		background: var(--danger);
		color: var(--panel);
		font-size: 10px;
		line-height: 15px;
	}
	button[aria-selected='true'],
	button:hover {
		color: var(--accent);
	}
	button[aria-selected='true'] {
		border-color: currentColor;
	}
	[role='tabpanel'] {
		overflow: auto;
		flex: 1;
		padding: 12px 16px 20px;
	}
	.splitter {
		position: absolute;
		inset-block: 0;
		width: 9px;
		cursor: col-resize;
		touch-action: none;
		user-select: none;
		z-index: 1;
	}
	.left .splitter {
		right: -5px;
	}
	.right .splitter {
		left: -5px;
	}
	.splitter:hover,
	.dragging {
		background: linear-gradient(to right, transparent 3px, var(--accent) 3px 6px, transparent 6px);
	}
	@media (max-width: 760px), (max-width: 1024px) and (pointer: coarse) {
		aside {
			position: absolute;
			inset-block: 0;
			width: min(var(--width), 90vw);
			z-index: 2;
			box-shadow: 0 4px 16px #0002;
		}
		.left {
			left: 0;
		}
		.right {
			right: 0;
		}
	}
</style>
