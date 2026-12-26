<script lang="ts">
	import type { Node } from '@tiptap/pm/model';
	import { explainBroken } from './broken-references.js';

	let {
		node,
		options,
		writable,
		replace
	}: {
		node: Node;
		options: [value: string, label: string][];
		writable: boolean;
		replace: (target: string) => void;
	} = $props();
</script>

<p class="problem" role="status">{explainBroken(node)}</p>
{#if writable && options.length}
	<label>
		Replace everywhere with
		<select value="" onchange={(event) => replace(event.currentTarget.value)}>
			<option value="" disabled>Choose…</option>
			{#each options as [value, label] (value)}
				<option {value}>{label}</option>
			{/each}
		</select>
	</label>
{/if}

<style>
	.problem {
		color: var(--danger);
		overflow-wrap: anywhere;
	}
	label {
		color: var(--muted);
	}
	select {
		width: 100%;
		margin-top: 4px;
		padding: 6px;
		color: var(--ink);
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 4px;
	}
</style>
