<script lang="ts">
	import CommentCard from './CommentCard.svelte';
	import { commentView } from './comment-view.svelte.js';
	import type { Comment } from './comments.js';

	let {
		comments,
		current,
		writable,
		jump,
		focus,
		change,
		remove,
		leave
	}: {
		comments: Comment[];
		current: string;
		writable: boolean;
		jump: (position: number) => void;
		focus: (id: string) => void;
		change: (id: string, text: string) => void;
		remove: (id: string) => void;
		leave: () => void;
	} = $props();
</script>

<label>
	<input type="checkbox" checked={commentView.shown} onchange={() => commentView.toggle()} />
	Show comments on the page
</label>
{#if comments.length}
	<ul>
		{#each comments as comment (comment.id)}
			<li class={{ current: comment.id === current }}>
				<button type="button" title="Show in the text" onclick={() => jump(comment.from)}>
					{comment.quote}
				</button>
				<CommentCard {comment} {writable} {focus} {change} {remove} {leave} />
			</li>
		{/each}
	</ul>
{:else}
	<p>Select text on the page, then press the button beside it or Ctrl+Alt+M to comment on it.</p>
{/if}
<p>Comments are saved in the manuscript and left out of exports.</p>

<style>
	label {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		color: var(--muted);
	}
	ul {
		display: grid;
		gap: 14px;
		margin-top: 16px;
	}
	li {
		padding-left: 8px;
		border-left: 2px solid var(--line);
	}
	.current {
		border-color: var(--accent);
	}
	li > button {
		display: -webkit-box;
		width: 100%;
		margin-bottom: 4px;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		color: var(--muted);
		font-size: 12px;
		line-height: 1.5;
		text-align: left;
		overflow-wrap: anywhere;
	}
	li > button:hover {
		text-decoration: underline;
	}
	p {
		margin-top: 16px;
		font-size: 12px;
		line-height: 1.5;
		color: var(--muted);
	}
</style>
