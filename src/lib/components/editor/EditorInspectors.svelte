<script lang="ts">
	import type { Panel } from '#lib/document/typdoc.generated.js';
	import type { ManuscriptSession } from './session.svelte.js';

	let {
		session,
		metadata,
		chosen,
		source,
		caption,
		panels,
		update
	}: {
		session: ManuscriptSession;
		metadata: boolean;
		chosen: string;
		source: string;
		caption: string;
		panels: Panel[];
		update: (attrs: Record<string, unknown>) => void;
	} = $props();
</script>

{#if metadata}
	<div class="properties">
		<label>
			Authors · one per line<textarea
				readonly={!session.token}
				bind:value={session.authors}
				oninput={() => session.changed()}></textarea>
		</label>
		<label>
			Bibliographies · relative paths<textarea
				readonly={!session.token}
				bind:value={session.bibs}
				oninput={() => session.changed()}></textarea>
		</label>
	</div>
{/if}
{#if chosen === 'equation' || chosen === 'inlineEquation'}
	<div class="properties">
		<label>
			Typst math<input
				readonly={!session.token}
				aria-label="Typst math"
				value={source}
				oninput={(event) => update({ source: event.currentTarget.value })}
			/>
		</label>
	</div>
{:else if chosen === 'figure'}
	<div class="properties">
		<label>
			Figure caption<input
				readonly={!session.token}
				value={caption}
				oninput={(event) => update({ caption: event.currentTarget.value })}
			/>
		</label>
		{#each panels as panel, i (i)}
			<div>
				{panel.src}
				<input
					type="range"
					min="10"
					max="100"
					aria-label={'Panel ' + (i + 1) + ' width'}
					disabled={!session.token}
					value={panel.width}
					oninput={(event) =>
						update({
							panels: panels.with(i, { ...panel, width: event.currentTarget.valueAsNumber })
						})}
				/>
				{#if i > 0}<button
						disabled={!session.token}
						type="button"
						onclick={() =>
							update({ panels: panels.with(i, { ...panel, breakBefore: !panel.breakBefore }) })}
					>
						{panel.breakBefore ? 'Join row' : '↵ New row'}
					</button>{/if}
				<button
					type="button"
					disabled={!session.token}
					onclick={() => update({ panels: panels.filter((_, index) => index !== i) })}
				>
					Remove
				</button>
			</div>
		{/each}
	</div>
{/if}

<style>
	.properties {
		background: white;
		padding: 12px;
		display: grid;
		gap: 8px;
		font-size: 13px;
		max-width: 740px;
		margin: 0 auto 12px;
	}
	.properties :is(input, textarea) {
		display: block;
		width: 100%;
		font: 14px monospace;
		padding: 6px;
		border: 1px solid var(--line);
		margin: 4px 0;
	}
	.properties button {
		color: var(--accent);
	}
</style>
