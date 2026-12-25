<script lang="ts">
	import type { ManuscriptSession } from './session.svelte.js';
	let {
		session,
		update,
		leave,
		undo
	}: {
		session: ManuscriptSession;
		update: (authors: string) => void;
		leave: () => void;
		undo: (redo: boolean) => void;
	} = $props();

	// Tab, and an arrow key that has nowhere left to go, continue below the names.
	function leaves(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing)
			return false;
		const { value, selectionStart, selectionEnd } = event.currentTarget as HTMLTextAreaElement;
		if (event.key === 'Tab') return !!session.token;
		if (selectionStart !== selectionEnd) return false;
		if (event.key === 'ArrowRight') return selectionEnd === value.length;
		return event.key === 'ArrowDown' && !value.includes('\n', selectionEnd);
	}

	function shortcut(event: KeyboardEvent) {
		if (leaves(event)) {
			event.preventDefault();
			leave();
			return;
		}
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
