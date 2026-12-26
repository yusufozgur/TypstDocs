<script lang="ts">
	import type { Comment } from './comments.js';

	let {
		comment,
		writable,
		focus,
		change,
		remove,
		leave
	}: {
		comment: Comment;
		writable: boolean;
		focus: (id: string) => void;
		change: (id: string, text: string) => void;
		remove: (id: string) => void;
		leave: () => void;
	} = $props();
	const name = $derived('“' + comment.quote.slice(0, 40) + '”');
</script>

<div
	class="comment"
	role="group"
	aria-label={'Comment on ' + name}
	onfocusin={() => focus(comment.id)}
	onfocusout={(event) => {
		if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))
			return;
		focus('');
		// The author started a comment and left without writing one.
		if (writable && !comment.text.trim() && document.hasFocus()) remove(comment.id);
	}}
>
	<textarea
		aria-label="Comment"
		placeholder="Write a comment"
		rows="1"
		readonly={!writable}
		value={comment.text}
		oninput={(event) => change(comment.id, event.currentTarget.value)}
		onkeydown={(event) => {
			if (event.key !== 'Escape' && !(event.key === 'Enter' && (event.ctrlKey || event.metaKey)))
				return;
			event.preventDefault();
			leave();
		}}></textarea>
	{#if writable}
		<button
			type="button"
			title="Delete comment"
			aria-label={'Delete comment on ' + name}
			onclick={() => remove(comment.id)}
		>
			×
		</button>
	{/if}
</div>

<style>
	.comment {
		display: flex;
		align-items: start;
		gap: 2px;
		padding: 4px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 5px;
		font-size: 12px;
	}
	textarea {
		flex: 1;
		min-width: 0;
		max-height: 16em;
		padding: 3px 4px;
		font: 12px/1.5 system-ui;
		field-sizing: content;
		resize: none;
		border-radius: 3px;
	}
	textarea:focus {
		outline: none;
	}
	.comment:focus-within {
		border-color: var(--accent);
	}
	button {
		flex: none;
		width: 22px;
		height: 22px;
		border-radius: 4px;
		color: var(--muted);
		font-size: 15px;
		line-height: 1;
	}
	button:hover {
		background: var(--hover);
		color: var(--accent);
	}
</style>
