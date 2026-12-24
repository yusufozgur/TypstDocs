<script lang="ts">
	import type { Publishing } from './publishing.svelte.js';
	let { publishing }: { publishing: Publishing } = $props();
</script>

{#if publishing.busy}<p>Typesetting…</p>{/if}
{#if publishing.error}
	<p role="alert">{publishing.error} {publishing.artifact ? 'Showing previous build.' : ''}</p>
{/if}
{#if publishing.pdfUrl}
	<iframe title="PDF preview" src={publishing.pdfUrl}></iframe>
{:else if publishing.artifact && publishing.format === 'html'}
	<iframe title="HTML preview" sandbox="" srcdoc={publishing.text}></iframe>
{:else if publishing.artifact}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard scrolling) -->
	<pre tabindex="0" role="region" aria-label="Typst source">{publishing.text}</pre>
{/if}

<style>
	iframe {
		width: 100%;
		height: calc(100% - 80px);
		border: 0;
		background: white;
	}
	pre {
		padding: 20px;
		background: white;
		border: 1px solid var(--line);
		font: 13px/1.6 monospace;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	[role='alert'] {
		padding: 12px;
		background: #fff2e1;
	}
</style>
