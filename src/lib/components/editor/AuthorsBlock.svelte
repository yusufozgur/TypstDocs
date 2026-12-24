<script lang="ts">
	import type { ManuscriptSession } from './session.svelte.js';
	let { session }: { session: ManuscriptSession } = $props();
</script>

<label>
	Authors
	<textarea
		placeholder="One author per line"
		rows={session.authors.split('\n').length}
		readonly={!session.token}
		bind:value={session.authors}
		oninput={() => session.changed()}></textarea>
</label>

<style>
	label {
		display: block;
		font: 12px system-ui;
		color: var(--muted);
	}
	textarea {
		display: block;
		width: 100%;
		margin-top: 4px;
		padding: 4px 6px;
		border-radius: 4px;
		font:
			16px/1.6 Georgia,
			serif;
		text-align: center;
		color: #262626;
		resize: none;
	}
	textarea:hover:not(:read-only) {
		background: var(--hover);
	}
</style>
