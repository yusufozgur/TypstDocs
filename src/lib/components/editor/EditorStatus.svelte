<script lang="ts">
	import type { ManuscriptSession } from './session.svelte.js';
	let { session }: { session: ManuscriptSession } = $props();
</script>

{#if session.storageError}
	<p role="alert">Browser draft storage unavailable. Save before leaving.</p>
{/if}
{#each session.available as draft (draft.id)}
	<p role="alert">
		Local draft · {new Date(draft.time).toLocaleString()}
		<button type="button" onclick={() => session.downloadCopy(draft.document)}>
			Download draft
		</button>
		{#if session.canRestore(draft)}
			<button type="button" onclick={() => void session.restore(draft)}>Restore draft</button>
		{/if}
		<button type="button" onclick={() => void session.discard(draft)}>Discard draft</button>
	</p>
{/each}
{#if session.dirty && !(session.conflict && session.token) && (session.problem || !session.token)}
	<button type="button" onclick={() => session.downloadCopy(session.contents())}>
		Download unsaved copy
	</button>
{/if}

<style>
	button {
		padding: 5px 9px;
		border-radius: 4px;
	}
	button:hover {
		background: var(--hover);
		color: var(--accent);
	}
	[role='alert'] {
		padding: 12px;
		background: var(--warning-soft);
	}
</style>
