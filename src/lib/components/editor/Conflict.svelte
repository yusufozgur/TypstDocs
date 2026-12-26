<script lang="ts">
	import type { ManuscriptSession } from './session.svelte.js';

	let { session, onkept }: { session: ManuscriptSession; onkept: () => void } = $props();
	let busy = $state(false);

	async function choose(action: () => Promise<unknown>) {
		busy = true;
		await action();
		busy = false;
	}
</script>

<div role="alert">
	<p>
		<strong>This file was also changed somewhere else.</strong> Your version is not saved yet. Either
		choice keeps the version that you do not use: the other one as a separate file, yours as a draft.
	</p>
	<div class="actions">
		<button
			type="button"
			disabled={busy}
			onclick={() => void choose(() => session.keepMine().then(onkept))}
		>
			Keep mine
		</button>
		<button type="button" disabled={busy} onclick={() => void choose(() => session.useOther())}>
			Use the other version
		</button>
		<button type="button" onclick={() => session.downloadCopy(session.contents())}>
			Download mine
		</button>
	</div>
</div>

<style>
	[role='alert'] {
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-top: 0;
		background: var(--warning-soft);
		font-size: 13px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 8px;
	}
	button {
		padding: 5px 10px;
		border: 1px solid var(--line);
		border-radius: 5px;
		background: var(--panel);
	}
	button:hover:not(:disabled) {
		background: var(--selected);
	}
	button:disabled {
		opacity: 0.55;
	}
</style>
