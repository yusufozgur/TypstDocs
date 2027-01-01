<script lang="ts">
	import { fontSizes } from '#lib/document/typography.js';
	import { headingNumbers, numberStyles, type NumberStyle } from './heading-numbers.svelte.js';
	import ExportSettings from './ExportSettings.svelte';
	import Icon from './Icon.svelte';
	import { figureView, footnoteView } from './margin-figures.svelte.js';
	import { outlineDepth, outlineDepths, type OutlineDepth } from './outline-depth.svelte.js';
	import { pageOutline } from './page-outline.svelte.js';
	import type { ManuscriptSession } from './session.svelte.js';
	import type { Publishing } from './publishing.svelte.js';

	let { session, publishing }: { session: ManuscriptSession; publishing: Publishing } = $props();

	function resize(input: HTMLInputElement) {
		if (!input.value || !input.checkValidity()) {
			input.value = String(session.fontSize);
			return;
		}
		session.fontSize = input.valueAsNumber;
		session.changed();
		if (publishing.preview) void publishing.publish(session.contents());
	}
</script>

<ExportSettings {session} {publishing} />
<label>
	Font size (pt)
	<input
		type="number"
		min={fontSizes.minimum}
		max={fontSizes.maximum}
		step="0.5"
		disabled={!session.token}
		value={session.fontSize}
		onchange={(event) => resize(event.currentTarget)}
	/>
</label>
<p>Applies to the editor, PDF and Typst source. Headings scale with it.</p>
{#if !publishing.preview}
	<h3>Editor view</h3>
	<label>
		Section numbers
		<select
			value={headingNumbers.style}
			onchange={(event) => headingNumbers.set(event.currentTarget.value as NumberStyle)}
		>
			{#each Object.entries(numberStyles) as [style, label] (style)}
				<option value={style}>{label}</option>
			{/each}
		</select>
	</label>
	<label>
		Show in the outline
		<select
			value={outlineDepth.depth}
			onchange={(event) => outlineDepth.set(event.currentTarget.value as OutlineDepth)}
		>
			{#each Object.entries(outlineDepths) as [depth, label] (depth)}
				<option value={depth}>{label}</option>
			{/each}
		</select>
	</label>
	<label class="toggle">
		<input type="checkbox" checked={figureView.aside} onchange={() => figureView.toggle()} />
		<Icon name="figures" />
		Show figures in the margin
	</label>
	<label class="toggle">
		<input type="checkbox" checked={footnoteView.aside} onchange={() => footnoteView.toggle()} />
		<Icon name="footnote" />
		Show footnotes in the margin
	</label>
	<p>Otherwise, click the number of a footnote to open it. Narrow pages always work this way.</p>
	<label class="toggle">
		<input type="checkbox" checked={pageOutline.shown} onchange={() => pageOutline.toggle()} />
		<Icon name="outline" />
		Show the outline beside the page
	</label>
	<p>Point at the lines to see the sections. Narrow pages have no room for it.</p>
	<p>
		These change the editor only, for all manuscripts in this browser. The template numbers the
		sections of exports.
	</p>
{/if}

<style>
	label {
		display: grid;
		gap: 6px;
		font-size: 13px;
		color: var(--muted);
	}
	label + label {
		margin-top: 14px;
	}
	.toggle {
		display: flex;
		align-items: center;
		margin-top: 14px;
	}
	h3 {
		margin: 20px 0 12px;
		padding-top: 16px;
		border-top: 1px solid var(--line);
		font-size: 13px;
		font-weight: 600;
	}
	[type='number'],
	select {
		width: 100%;
		padding: 7px 9px;
		border: 1px solid var(--line);
		border-radius: 5px;
		background: var(--panel);
		color: var(--accent);
	}
	input:disabled {
		opacity: 0.55;
	}
	p {
		margin-top: 8px;
		font-size: 12px;
		line-height: 1.5;
		color: var(--muted);
	}
</style>
