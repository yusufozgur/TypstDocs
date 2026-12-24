<script lang="ts">
	import { pagePosition } from './page-position.svelte.js';

	let dragging = $state(false);

	function drag(event: PointerEvent) {
		const handle = event.currentTarget as HTMLElement;
		const sheet = handle.parentElement;
		if (event.button !== 0 || !sheet) return;
		event.preventDefault();
		// At the right end, the margin equals all the free space.
		const initial = parseFloat(getComputedStyle(sheet).marginLeft);
		sheet.style.setProperty('--shift', '1');
		const free = parseFloat(getComputedStyle(sheet).marginLeft);
		sheet.style.setProperty('--shift', String(pagePosition.shift));
		if (free < 1) return;

		const origin = event.clientX;
		const stop = new AbortController();
		const options = { signal: stop.signal };
		dragging = true;
		handle.setPointerCapture(event.pointerId);
		handle.addEventListener(
			'pointermove',
			(moved) => {
				const margin = initial + moved.clientX - origin;
				// Snap to the center.
				const centered = Math.abs(margin - free / 2) < 8;
				pagePosition.set(centered ? 0 : (2 * margin) / free - 1);
			},
			options
		);
		const finish = () => {
			stop.abort();
			dragging = false;
		};
		handle.addEventListener('pointerup', finish, options);
		handle.addEventListener('pointercancel', finish, options);
	}
</script>

{#each ['left', 'right'] as side (side)}
	<div
		class={['edge', side, { dragging }]}
		role="slider"
		tabindex={side === 'left' ? 0 : -1}
		aria-label={side === 'left' ? 'Page position' : 'Page position, right edge'}
		aria-valuemin={-100}
		aria-valuemax={100}
		aria-valuenow={Math.round(pagePosition.shift * 100)}
		title="Drag to move the page. Double-click to center it."
		onpointerdown={drag}
		ondblclick={() => pagePosition.set(0)}
		onkeydown={(event) => {
			const step = { ArrowLeft: -0.1, ArrowRight: 0.1 }[event.key];
			if (!step) return;
			event.preventDefault();
			pagePosition.set(pagePosition.shift + step);
		}}
	></div>
{/each}

<style>
	.edge {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 11px;
		cursor: grab;
		touch-action: none;
	}
	.left {
		left: -6px;
	}
	.right {
		right: -6px;
	}
	.edge::after {
		content: '';
		position: absolute;
		inset: 0 4px;
	}
	.edge:is(:hover, :focus-visible, .dragging)::after {
		background: var(--accent);
		opacity: 0.4;
	}
	.edge:focus-visible {
		outline: none;
	}
	.dragging {
		cursor: grabbing;
	}
</style>
