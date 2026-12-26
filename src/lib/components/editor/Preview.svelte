<script lang="ts">
	import { highlightTypst } from '#lib/typst/highlight.js';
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
	<pre
		tabindex="0"
		role="region"
		aria-label="Typst source">{#each highlightTypst(publishing.text) as token, i (i)}<span
				class={token.kind}>{token.text}</span
			>{/each}</pre>
{/if}

<style>
	iframe {
		width: 100%;
		height: calc(100% - 80px);
		border: 0;
		/* The export looks the same in dark mode. */
		color-scheme: light;
		background: white;
	}
	pre {
		padding: 20px;
		background: white;
		color: #262626;
		filter: var(--drawing);
		border: 1px solid var(--line);
		font: 13px/1.6 monospace;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.keyword {
		color: #a0308a;
	}
	.function {
		color: #2458b3;
	}
	.parameter {
		color: #6b5a2e;
	}
	.number {
		color: #a84300;
	}
	.string {
		color: #2f6f3a;
	}
	.math {
		color: #0b7285;
	}
	[role='alert'] {
		padding: 12px;
		background: var(--warning-soft);
	}
</style>
