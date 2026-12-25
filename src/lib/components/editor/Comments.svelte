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
					<span class="quote">{comment.quote}</span>
					{#if commentView.shown}<span class="text">{comment.text}</span>{/if}
				</button>
				<!-- The page offers no place to edit hidden comments. -->
				{#if !commentView.shown}
					<CommentCard {comment} {writable} {focus} {change} {remove} {leave} />
				{/if}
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
		grid-template-columns: minmax(0, 1fr);
		gap: 4px;
		margin-top: 12px;
	}
	li {
		border-left: 2px solid var(--line);
	}
	.current {
		border-color: var(--accent);
	}
	li > button {
		display: block;
		width: 100%;
		padding: 4px 8px;
		font-size: 13px;
		line-height: 1.5;
		text-align: left;
	}
	li > button:hover {
		background: var(--hover);
	}
	.quote {
		display: block;
		overflow: hidden;
		color: var(--muted);
		font-size: 12px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.text {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow-wrap: anywhere;
	}
	p {
		margin-top: 16px;
		font-size: 12px;
		line-height: 1.5;
		color: var(--muted);
	}
</style>
