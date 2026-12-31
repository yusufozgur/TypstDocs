<script lang="ts">
	import { templates } from '#lib/typst/templates/index.js';
	import type { ManuscriptSession } from './session.svelte.js';
	import type { Format, Publishing } from './publishing.svelte.js';

	// The preview and the Document tab show the same choices.
	let { session, publishing }: { session: ManuscriptSession; publishing: Publishing } = $props();
</script>

<label>
	Export format
	<select
		value={publishing.format}
		onchange={(event) => {
			const format = event.currentTarget.value as Format;
			if (publishing.preview) publishing.show(format, session.contents());
			else publishing.format = format;
		}}
	>
		<option value="pdf">PDF</option>
		<option value="html">HTML</option>
		<option value="typ">Typst source (.typ)</option>
		<option value="zip">Typst project (.zip)</option>
	</select>
</label>
<label>
	Template
	<select
		disabled={!session.token}
		value={session.template}
		onchange={(event) => {
			session.template = event.currentTarget.value;
			session.changed();
			if (publishing.preview) void publishing.publish(session.contents());
		}}
	>
		{#each Object.entries(templates) as [name, { label }] (name)}
			<option value={name}>{label}</option>
		{/each}
	</select>
</label>

<style>
	label {
		display: grid;
		gap: 6px;
		margin-bottom: 14px;
		font-size: 13px;
		color: var(--muted);
	}
	select {
		width: 100%;
		padding: 7px 9px;
		border: 1px solid var(--line);
		border-radius: 5px;
		background: var(--panel);
		color: var(--accent);
	}
	:disabled {
		opacity: 0.55;
	}
</style>
