<script lang="ts">
	let {
		label,
		caption,
		writable,
		update,
		leave,
		undo
	}: {
		label: string;
		caption: string;
		writable: boolean;
		update: (attrs: { caption: string }) => void;
		leave: () => void;
		undo: (redo: boolean) => void;
	} = $props();
</script>

<div class="caption" data-value={caption || 'Add a caption'}>
	<textarea
		aria-label={label}
		placeholder={writable ? 'Add a caption' : ''}
		rows="1"
		readonly={!writable}
		value={caption}
		oninput={(event) =>
			update({ caption: event.currentTarget.value.replaceAll(/\s*[\r\n\t]+\s*/g, ' ') })}
		onkeydown={(event) => {
			const key = event.key.toLowerCase();
			const history = (event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y');
			if (!history && key !== 'enter' && key !== 'escape') return;
			event.preventDefault();
			if (history) undo(key === 'y' || event.shiftKey);
			else leave();
		}}></textarea>
</div>

<style>
	/* A hidden copy of the caption gives the text area its height. */
	.caption {
		flex: 1;
		display: grid;
		min-width: 0;
	}
	.caption::after {
		content: attr(data-value) ' ';
		visibility: hidden;
		white-space: pre-wrap;
	}
	.caption::after,
	textarea {
		grid-area: 1 / 1;
		min-width: 0;
		/* Keeps the first letter off the outline of the field. */
		padding: 0 4px;
		font: inherit;
		overflow-wrap: anywhere;
	}
	textarea {
		overflow: hidden;
		resize: none;
	}
	textarea:hover:not(:read-only) {
		background: var(--hover);
	}
</style>
