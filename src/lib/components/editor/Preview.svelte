<script lang="ts">
	import type { Publishing } from './publishing.svelte.js';
	let { publishing }: { publishing: Publishing } = $props();
</script>

{#if publishing.busy}<p>Typesetting…</p>{/if}
{#if publishing.error}
	<p role="alert">{publishing.error} {publishing.pdfUrl ? 'Showing previous build.' : ''}</p>
{/if}
{#if publishing.pdfUrl}
	<iframe title="PDF preview" src={publishing.pdfUrl}></iframe>
{/if}

<style>
	iframe {
		width: 100%;
		height: calc(100% - 80px);
		border: 0;
	}
	[role='alert'] {
		padding: 12px;
		background: #fff2e1;
	}
</style>
