<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Use } from './extensions.js';

	let {
		name,
		uses = [],
		jump,
		children
	}: {
		name: string;
		uses?: Use[];
		jump: (position: number) => void;
		children: Snippet;
	} = $props();
	let open = $state(false);
</script>

<div class="line">
	{@render children()}
	{#if uses.length}
		<button
			type="button"
			class="count"
			title="Show where this is cited"
			aria-label={'Show where ' + name + ' is cited'}
			aria-expanded={open}
			onclick={() => (open = !open)}
		>
			{uses.length}×
		</button>
	{/if}
</div>
{#if open && uses.length}
	<ul aria-label={'Places that cite ' + name}>
		{#each uses as use (use.place)}
			<li>
				<button type="button" onclick={() => jump(use.position)}>
					{use.before}<mark>{use.mark}</mark>{use.after}
				</button>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.line {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.count {
		flex: none;
		margin-left: auto;
		padding: 2px 5px;
		border-radius: 4px;
		color: var(--muted);
		font-size: 12px;
	}
	.count[aria-expanded='true'] {
		background: var(--hover);
	}
	/* On touch screens, a tap would leave the count looking open, and nothing would show a hidden one. */
	@media (hover: hover) {
		.line:not(:hover) .count:not(:focus-visible, [aria-expanded='true']) {
			opacity: 0;
		}
		button:hover {
			background: var(--hover);
		}
	}
	ul {
		margin: 0 0 8px;
		border-left: 2px solid var(--line);
	}
	li button {
		width: 100%;
		padding: 4px 8px;
		color: var(--muted);
		font-size: 12px;
		line-height: 1.5;
		text-align: left;
		overflow-wrap: anywhere;
	}
	mark {
		background: var(--selected);
		color: inherit;
	}
</style>
