<script lang="ts">
	import type { ManuscriptSession } from './session.svelte.js';
	let {
		session,
		update,
		undo
	}: {
		session: ManuscriptSession;
		update: (authors: string) => void;
		undo: (redo: boolean) => void;
	} = $props();

	function shortcut(event: KeyboardEvent) {
		const key = event.key.toLowerCase();
		if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y')) return;
		event.preventDefault();
		undo(key === 'y' || event.shiftKey);
	}
</script>

<label>
	<span>Authors</span>
	<textarea
		placeholder="One author per line"
		rows={session.authors.split('\n').length}
		readonly={!session.token}
		value={session.authors}
		onkeydown={shortcut}
		oninput={(event) => update(event.currentTarget.value)}></textarea>
</label>

<style>
	label {
		display: block;
	}
	span {
		display: block;
		font: 12px system-ui;
		color: var(--muted);
	}
	textarea {
		display: block;
		width: 100%;
		margin-top: 4px;
		padding: 4px 0;
		border-radius: 4px;
		font: inherit;
		line-height: 1.6;
		resize: none;
	}
	textarea:hover:not(:read-only) {
		background: var(--hover);
	}
</style>
