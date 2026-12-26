<script lang="ts">
	import { onMount } from 'svelte';

	let { src, alt, onclose }: { src: string; alt: string; onclose: () => void } = $props();
	let dialog: HTMLDialogElement;
	let stage: HTMLDivElement;
	// Relative to the size that fits the window.
	let zoom = $state(1);
	let x = $state(0);
	let y = $state(0);
	let panning = $state(false);

	// Keeps the given point in place. Without one, zooms around the center.
	function zoomTo(next: number, event?: MouseEvent) {
		const box = stage.getBoundingClientRect();
		const px = event ? event.clientX - box.left - box.width / 2 : 0;
		const py = event ? event.clientY - box.top - box.height / 2 : 0;
		next = Math.min(20, Math.max(1, next));
		x = next === 1 ? 0 : px - ((px - x) * next) / zoom;
		y = next === 1 ? 0 : py - ((py - y) * next) / zoom;
		zoom = next;
	}

	function pan(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		stage.setPointerCapture(event.pointerId);
		panning = true;
	}

	onMount(() => dialog.showModal());
</script>

<dialog
	bind:this={dialog}
	aria-label={'Image ' + alt}
	{onclose}
	onkeydown={(event) => {
		if (event.key === '+' || event.key === '=') zoomTo(zoom * 1.25);
		else if (event.key === '-') zoomTo(zoom / 1.25);
		else if (event.key === '0') zoomTo(1);
		else return;
		event.preventDefault();
	}}
>
	<div
		class={['stage', { panning }]}
		role="presentation"
		bind:this={stage}
		onwheel={(event) => {
			event.preventDefault();
			zoomTo(zoom * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)), event);
		}}
		ondblclick={(event) => zoomTo(zoom > 1 ? 1 : 3, event)}
		onpointerdown={pan}
		onpointermove={(event) => {
			if (!panning) return;
			x += event.movementX;
			y += event.movementY;
		}}
		onpointerup={() => (panning = false)}
		onpointercancel={() => (panning = false)}
	>
		<img
			{src}
			{alt}
			draggable="false"
			style:transform={'translate(' + x + 'px, ' + y + 'px) scale(' + zoom + ')'}
		/>
	</div>
	<div class="bar">
		<span>{alt}</span>
		<button
			type="button"
			aria-label="Zoom out"
			title="Zoom out"
			onclick={() => zoomTo(zoom / 1.25)}
		>
			−
		</button>
		<button type="button" title="Fit to window" onclick={() => zoomTo(1)}>
			{Math.round(zoom * 100)}%
		</button>
		<button type="button" aria-label="Zoom in" title="Zoom in" onclick={() => zoomTo(zoom * 1.25)}>
			+
		</button>
		<button type="button" aria-label="Close image" title="Close" onclick={() => dialog.close()}>
			×
		</button>
	</div>
</dialog>

<style>
	dialog {
		width: 92vw;
		height: 92vh;
		max-width: none;
		max-height: none;
		margin: auto;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--panel);
		overflow: hidden;
	}
	dialog[open] {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
	}
	dialog::backdrop {
		background: #0008;
	}
	.stage {
		display: grid;
		place-items: center;
		min-height: 0;
		padding: 16px;
		overflow: hidden;
		cursor: grab;
		touch-action: none;
		background: white;
	}
	.panning {
		cursor: grabbing;
	}
	img {
		width: 100%;
		height: 100%;
		min-height: 0;
		object-fit: contain;
	}
	.bar {
		z-index: 1;
		order: -1;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 6px 10px;
		border-bottom: 1px solid var(--line);
		background: var(--panel);
		font-size: 13px;
	}
	span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--muted);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	button {
		min-width: 30px;
		padding: 4px 8px;
		border-radius: 4px;
	}
	button:hover {
		background: var(--hover);
	}
</style>
