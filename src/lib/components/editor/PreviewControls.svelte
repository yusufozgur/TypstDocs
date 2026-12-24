<script lang="ts">
	import { templates } from '#lib/typst/templates/index.js';
	import type { ManuscriptSession } from './session.svelte.js';
	import type { Format, Publishing } from './publishing.svelte.js';

	let {
		session,
		publishing,
		exit
	}: { session: ManuscriptSession; publishing: Publishing; exit: () => void } = $props();
	const unavailable = $derived(publishing.busy || !publishing.artifact || !!publishing.error);
</script>

<div class="controls">
	<button type="button" onclick={exit}><span aria-hidden="true">←</span> Back to editor</button>
	<label>
		Export format
		<select
			value={publishing.format}
			onchange={(event) => publishing.show(event.currentTarget.value as Format, session.contents())}
		>
			<option value="pdf">PDF</option>
			<option value="html">HTML</option>
			<option value="typ">Typst source (.typ)</option>
			<option value="zip">Typst project (.zip)</option>
		</select>
	</label>
	<!-- HTML exports leave the layout to the browser. -->
	{#if publishing.format !== 'html'}
		<label>
			Template
			<select
				disabled={!session.token}
				value={session.template}
				onchange={(event) => {
					session.template = event.currentTarget.value;
					session.changed();
					void publishing.publish(session.contents());
				}}
			>
				{#each Object.entries(templates) as [name, { label }] (name)}
					<option value={name}>{label}</option>
				{/each}
			</select>
		</label>
	{/if}
	{#if publishing.format === 'zip'}
		<p>Contains main.typ with its images and BibTeX files, ready to compile with Typst.</p>
	{/if}
	<button type="button" disabled={unavailable} onclick={() => publishing.download()}>
		Download
	</button>
</div>

<style>
	.controls {
		display: grid;
		gap: 20px;
		font-size: 13px;
	}
	label {
		display: grid;
		gap: 6px;
		color: var(--muted);
	}
	p {
		color: var(--muted);
	}
	select,
	button {
		width: 100%;
		padding: 7px 9px;
		border: 1px solid var(--line);
		border-radius: 5px;
		background: var(--panel);
		color: var(--accent);
	}
	button {
		font-weight: 600;
	}
	button:hover:not(:disabled) {
		background: var(--selected);
	}
	:disabled {
		opacity: 0.55;
		cursor: default;
	}
</style>
