<script lang="ts">
	import { blocks } from '#lib/document/academic.js';
	import { dragElement } from './drop-cursor.js';
	import Icon from './Icon.svelte';
	import type { IconName } from './icons.js';

	let { insert }: { insert: (kind: string) => void } = $props();
	const elements = Object.entries({
		title: 'Title',
		h1: 'Heading 1',
		h2: 'Heading 2',
		h3: 'Heading 3',
		paragraph: 'Paragraph',
		...blocks,
		footnote: 'Footnote'
	}) as [IconName, string][];
</script>

<div class="samples">
	{#each elements as [kind, label] (kind)}<button
			type="button"
			class="flex items-center gap-2.5 text-left hover:underline"
			draggable="true"
			ondragstart={(event) => dragElement(event, kind)}
			onclick={() => insert(kind)}
		>
			<Icon name={kind} />
			{#if kind === 'title'}<strong class="title-sample">{label}</strong>
			{:else if kind === 'h1'}<strong>
					{label}
				</strong>{:else if kind === 'h2' || kind === 'h3'}<b>
					{label}
				</b>{:else}{label}{/if}
		</button>{/each}
</div>

<style>
	.samples {
		font-family: var(--serif);
		display: grid;
		gap: 12px;
		margin-bottom: 16px;
		font-size: 16px;
	}
	strong {
		font-size: 24px;
	}
	.title-sample {
		font-size: 28px;
	}
	b {
		font-size: 20px;
	}
</style>
