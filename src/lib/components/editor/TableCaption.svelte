<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Caption from './Caption.svelte';

	const props: Omit<ComponentProps<typeof Caption>, 'label'> = $props();
</script>

<div class="line"><Caption label="Table caption" {...props} /></div>

<style>
	.line {
		display: flex;
		gap: 0.4em;
		margin-bottom: 0.4em;
		font-size: var(--small);
	}
	.line::before {
		content: 'Table ' counter(table) ':';
		flex: none;
		font-weight: bold;
	}
</style>
