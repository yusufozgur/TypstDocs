<script lang="ts">
	import ExportSettings from './ExportSettings.svelte';
	import type { ManuscriptSession } from './session.svelte.js';
	import type { Publishing } from './publishing.svelte.js';

	let {
		session,
		publishing,
		exit
	}: { session: ManuscriptSession; publishing: Publishing; exit: () => void } = $props();
	const unavailable = $derived(publishing.busy || !publishing.artifact || !!publishing.error);
</script>

<div class="controls">
	<button type="button" onclick={exit}><span aria-hidden="true">←</span> Back to editor</button>
	<div><ExportSettings {session} {publishing} /></div>
	{#if publishing.format === 'zip'}
		<p>Contains main.typ with its images and BibTeX files, ready to compile with Typst.</p>
	{/if}
	<button type="button" disabled={unavailable} onclick={() => publishing.download()}>
		Download
	</button>
</div>

<style>
	.controls {
		display: grid;
		gap: 20px;
		font-size: 13px;
	}
	p {
		color: var(--muted);
	}
	button {
		width: 100%;
		padding: 7px 9px;
		border: 1px solid var(--line);
		border-radius: 5px;
		background: var(--panel);
		color: var(--accent);
	}
	button {
		font-weight: 600;
	}
	button:hover:not(:disabled) {
		background: var(--selected);
	}
	:disabled {
		opacity: 0.55;
		cursor: default;
	}
</style>
