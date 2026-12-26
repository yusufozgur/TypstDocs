<script lang="ts">
	import { browserOnly } from '#lib/request.js';
	import { onMount, type Snippet } from 'svelte';
	import Icon from '#lib/components/editor/Icon.svelte';
	import { theme } from './theme.svelte.js';
	import logo from '#lib/assets/favicon.svg';
	import Sidebar, { type Tab } from './Sidebar.svelte';
	let {
		workspace,
		children,
		left,
		right,
		preview,
		metrics
	}: {
		workspace: string;
		children: Snippet;
		left: Snippet<[number]>;
		right: Snippet<[number]>;
		preview?: Snippet<[number]>;
		metrics?: Snippet;
	} = $props();
	// Sidebar.svelte repeats this query in its styles.
	const overlayQuery = '(max-width: 760px), (max-width: 1024px) and (pointer: coarse)';
	const key = 'typstdocs.layout.v2';
	const document: Tab = { name: 'Document', icon: 'settings' };
	const tabs: Record<Side, Tab[]> = {
		left: [
			{ name: 'Files', icon: 'files' },
			{ name: 'Outline', icon: 'outline' }
		],
		right: [
			{ name: 'Elements', icon: 'elements' },
			{ name: 'References', icon: 'bibliography' },
			{ name: 'Comments', icon: 'comment' },
			document
		]
	};
	const minimum = { left: 196, right: 288 };
	const defaults = {
		left: { open: true, width: 244, tab: 0 },
		right: { open: true, width: 288, tab: 0 }
	};
	type Side = 'left' | 'right';
	let layout = $state(structuredClone(defaults));
	let previewTab = $state(0);
	let ready = $state(false);
	let narrow = $state(false);
	let overlay = $state<Side | null>(null);
	function visible(side: Side) {
		return narrow ? overlay === side : layout[side].open;
	}
	function toggle(side: Side) {
		if (narrow) overlay = overlay === side ? null : side;
		else layout[side].open = !layout[side].open;
	}
	// On touch screens, a sidebar that covers the page closes to show where a jump leads.
	export function reveal() {
		if (matchMedia('(pointer: coarse)').matches) overlay = null;
	}
	onMount(() => {
		const media = matchMedia(overlayQuery);
		function update() {
			narrow = media.matches;
			overlay = null;
		}
		update();
		media.addEventListener('change', update);
		try {
			const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as typeof defaults | null;
			for (const side of ['left', 'right'] as const) {
				const item = saved?.[side];
				if (
					item &&
					typeof item.open === 'boolean' &&
					Number.isInteger(item.width) &&
					item.width >= 196 &&
					item.width <= 420
				)
					layout[side] = {
						open: item.open,
						width: Math.max(minimum[side], item.width),
						tab: Number.isInteger(item.tab) && tabs[side][item.tab] ? item.tab : 0
					};
			}
		} catch {
			/* Storage can be disabled. */
		}
		ready = true;
		return () => media.removeEventListener('change', update);
	});
	$effect(() => {
		if (ready) {
			const value = JSON.stringify(layout);
			try {
				localStorage.setItem(key, value);
			} catch {
				/* Keep preferences in memory. */
			}
		}
	});
	onMount(() => theme.listen());
	function shortcut(e: KeyboardEvent) {
		if (e.key === 'Escape') overlay = null;
		if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
		if (e.key === '1' || e.key === '2') {
			e.preventDefault();
			toggle(e.key === '1' ? 'left' : 'right');
		}
	}
</script>

<svelte:window onkeydown={shortcut} />
{#snippet control(side: Side)}
	<button
		type="button"
		aria-label={'Toggle ' + side + ' sidebar'}
		aria-expanded={visible(side)}
		title={'Toggle ' + side + ' sidebar (Alt+' + (side === 'left' ? 1 : 2) + ')'}
		onclick={() => toggle(side)}
	>
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			width="20"
			height="20"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
		>
			<rect x="2.5" y="4" width="19" height="16" rx="2.5" /><path
				d={side === 'left' ? 'M9 4v16' : 'M15 4v16'}
			/>
			{#if visible(side)}<rect
					x={side === 'left' ? 4.5 : 17}
					y="6"
					width="2.5"
					height="12"
					fill="currentColor"
					stroke="none"
					rx=".7"
				/>{/if}
		</svg>
	</button>
{/snippet}
<div class="shell">
	<header>
		<img src={logo} width="26" height="26" alt="" />
		<h1>TypstDocs</h1>
		<span class="slash">/</span><span class="workspace">{workspace}</span>
		<div class="controls">
			{@render control('left')}
			<button
				type="button"
				aria-label="Dark mode"
				aria-pressed={theme.dark}
				title={theme.dark ? 'Switch to light mode' : 'Switch to dark mode'}
				onclick={() => theme.toggle()}
			>
				<Icon name={theme.dark ? 'sun' : 'moon'} size={20} />
			</button>
			{@render control('right')}
		</div>
	</header>
	<div class="body">
		{#if overlay}<button
				class="shade"
				type="button"
				aria-label="Close sidebar"
				onclick={() => (overlay = null)}
			></button>{/if}
		{#if visible('left')}<Sidebar
				side="left"
				tabs={tabs.left}
				bind:width={layout.left.width}
				bind:selected={layout.left.tab}
				children={left}
			/>{/if}
		<main>{@render children()}</main>
		{#if visible('right')}
			{#if preview}
				<Sidebar
					side="right"
					tabs={[{ name: 'Preview', icon: 'preview' }, document]}
					minimum={minimum.right}
					bind:width={layout.right.width}
					bind:selected={previewTab}
					children={preview}
				/>
			{:else}
				<Sidebar
					side="right"
					tabs={tabs.right}
					minimum={minimum.right}
					bind:width={layout.right.width}
					bind:selected={layout.right.tab}
					children={right}
				/>
			{/if}
		{/if}
	</div>
	<footer>
		<span><i></i>{browserOnly ? 'Stored in this browser' : 'Local workspace'}</span>
		{@render metrics?.()}
		<span class="hints">
			Left sidebar <kbd>Alt 1</kbd> Right sidebar <kbd>Alt 2</kbd>
		</span>
	</footer>
</div>

<style>
	.shell {
		height: 100dvh;
		display: grid;
		grid-template-rows: 54px minmax(0, 1fr) 30px;
	}
	header,
	footer,
	.controls,
	.body,
	footer span {
		display: flex;
		align-items: center;
	}
	header {
		padding: 0 16px;
		gap: 9px;
		border-bottom: 1px solid var(--line);
	}
	img {
		filter: var(--drawing);
	}
	h1 {
		font-size: 17px;
		font-weight: 650;
		letter-spacing: -0.6px;
	}
	.slash {
		color: var(--muted);
		margin: 0 4px;
	}
	.workspace {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
		font-size: 13px;
	}
	.controls {
		margin-left: auto;
		gap: 6px;
	}
	.controls button {
		padding: 6px;
		border-radius: 5px;
		color: var(--muted);
	}
	@media (pointer: coarse) {
		.controls button {
			padding: 10px;
		}
	}
	.controls button:hover {
		background: var(--hover);
	}
	.controls button[aria-expanded='true'] {
		color: var(--accent);
	}
	.body {
		align-items: stretch;
		position: relative;
		overflow: hidden;
	}
	.shade {
		position: absolute;
		inset: 0;
		background: #0003;
		z-index: 1;
	}
	main {
		flex: 1;
		min-width: 0;
		overflow: auto;
		display: flex;
		flex-direction: column;
		align-items: center;
		background: var(--panel);
		padding: 0;
	}
	footer {
		justify-content: space-between;
		padding: 0 18px;
		border-top: 1px solid var(--line);
		font-size: 11px;
		color: var(--muted);
	}
	footer span {
		gap: 7px;
	}
	i {
		width: 6px;
		height: 6px;
		background: var(--accent);
		border-radius: 50%;
	}
	kbd {
		border: 1px solid var(--line);
		border-radius: 4px;
		padding: 0 4px;
		font: inherit;
	}
	kbd:first-child {
		margin-right: 10px;
	}
	@media (max-width: 520px), (pointer: coarse) {
		.hints {
			display: none;
		}
	}
</style>
