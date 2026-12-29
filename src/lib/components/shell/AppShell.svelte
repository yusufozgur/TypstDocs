<script lang="ts">
	import { deviceFolder } from '#lib/browser/folder.svelte.js';
	import { installation } from '#lib/browser/install.svelte.js';
	import { browserOnly } from '#lib/request.js';
	import { onMount, type Snippet } from 'svelte';
	import Icon from '#lib/components/editor/Icon.svelte';
	import { theme } from './theme.svelte.js';
	import logo from '#lib/assets/favicon.svg';
	import Sidebar, { type Tab } from './Sidebar.svelte';
	let {
		workspace,
		broken,
		tabs: fileTabs,
		children,
		left,
		right,
		preview,
		metrics
	}: {
		workspace: string;
		// How many references in the manuscript are broken.
		broken: number;
		// Without open files, the header shows the name of the workspace instead.
		tabs?: Snippet;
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
	const tabs: Record<Side, Tab[]> = $derived({
		left: [
			{ name: 'Files', icon: 'files' },
			{ name: 'Outline', icon: 'outline' }
		],
		right: [
			{ name: 'Elements', icon: 'elements' },
			{ name: 'References', icon: 'bibliography', problems: broken },
			{ name: 'Comments', icon: 'comment' },
			document
		]
	});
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
	export function showReferences() {
		layout.right.tab = tabs.right.findIndex(({ name }) => name === 'References');
		if (narrow) overlay = 'right';
		else layout.right.open = true;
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
	let swipe: { x: number; y: number; time: number } | undefined;
	// Whether a sideways movement of the finger already has a meaning there.
	function movesSideways(target: EventTarget | null) {
		let element = target instanceof Element ? target : null;
		if (element?.closest('input, textarea, select, [role="toolbar"]')) return true;
		for (; element; element = element.parentElement) {
			const { overflowX, touchAction } = getComputedStyle(element);
			if (touchAction === 'none') return true;
			if (/auto|scroll/.test(overflowX) && element.scrollWidth > element.clientWidth) return true;
		}
		return false;
	}
	function startSwipe(event: TouchEvent) {
		const [touch] = event.touches;
		// A page that is zoomed in moves under the finger.
		const zoomed = (visualViewport?.scale ?? 1) > 1.01;
		swipe =
			narrow && event.touches.length === 1 && !zoomed && !movesSideways(event.target)
				? { x: touch.clientX, y: touch.clientY, time: event.timeStamp }
				: undefined;
	}
	// Swiping moves the sidebars with the finger: the left one comes in from the left.
	function endSwipe(event: TouchEvent) {
		if (!swipe) return;
		const [touch] = event.changedTouches;
		const x = touch.clientX - swipe.x;
		const y = touch.clientY - swipe.y;
		// Slower movements select text.
		const quick = event.timeStamp - swipe.time < 500;
		swipe = undefined;
		if (!quick || Math.abs(x) < 60 || Math.abs(x) < 2 * Math.abs(y)) return;
		const side = x > 0 ? 'left' : 'right';
		if (!overlay) overlay = side;
		else if (overlay !== side) overlay = null;
	}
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
		{#if side === 'right' && broken && !preview && !visible('right')}
			<span class="problems" aria-hidden="true">{broken}</span>
		{/if}
	</button>
{/snippet}
<div class="shell">
	<header>
		<a
			href="https://github.com/yusufozgur/TypstDocs"
			target="_blank"
			rel="noreferrer"
			title="TypstDocs on GitHub"
		>
			<img src={logo} width="26" height="26" alt="TypstDocs on GitHub" />
		</a>
		<div class="controls">{@render control('left')}</div>
		<h1 class={{ 'sr-only': fileTabs }}>TypstDocs</h1>
		{#if fileTabs}{@render fileTabs()}
		{:else}<span class="slash">/</span><span class="workspace">{workspace}</span>{/if}
		<div class="controls end">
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
	<div
		class="body"
		role="presentation"
		ontouchstart={startSwipe}
		ontouchend={endSwipe}
		ontouchcancel={() => (swipe = undefined)}
	>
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
		<span>
			<i></i>{installation.updateReady
				? 'Update ready in Files'
				: browserOnly
					? (deviceFolder.open ?? deviceFolder.locked)
						? 'Stored in a folder on this device'
						: 'Stored in this browser'
					: 'Local workspace'}
		</span>
		{@render metrics?.()}
	</footer>
</div>

<style>
	.shell {
		height: 100dvh;
		display: grid;
		grid-template-rows: 40px minmax(0, 1fr) 30px;
		/* Many file tabs must scroll instead of widening the page. */
		grid-template-columns: minmax(0, 1fr);
	}
	@media (pointer: coarse) {
		.shell {
			grid-template-rows: 44px minmax(0, 1fr) 30px;
		}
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
	a {
		flex: none;
		border-radius: 5px;
	}
	a:hover {
		background: var(--hover);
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
		flex: none;
		gap: 6px;
	}
	.end {
		margin-left: auto;
	}
	.problems {
		position: absolute;
		top: -1px;
		right: -3px;
		min-width: 15px;
		padding: 0 4px;
		border-radius: 8px;
		background: var(--danger);
		color: var(--panel);
		font-size: 10px;
		line-height: 15px;
	}
	.controls button {
		position: relative;
		padding: 6px;
		border-radius: 5px;
		color: var(--muted);
	}
	@media (pointer: coarse) {
		.controls button {
			padding: 10px;
		}
	}
	/* On touch screens, a tap would leave the button looking pressed. */
	@media (hover: hover) {
		.controls button:hover {
			background: var(--hover);
		}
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
	footer {
		gap: 14px;
		white-space: nowrap;
	}
	footer span {
		gap: 7px;
	}
	/* Gives way to the warnings and counts on a narrow screen. */
	footer > span:first-child {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
	}
	i {
		flex: none;
		width: 6px;
		height: 6px;
		background: var(--accent);
		border-radius: 50%;
	}
</style>
