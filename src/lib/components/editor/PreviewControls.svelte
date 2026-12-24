<script lang="ts">
	import type { ManuscriptSession } from './session.svelte.js';
	import type { Publishing } from './publishing.svelte.js';

	let {
		session,
		publishing,
		exit
	}: { session: ManuscriptSession; publishing: Publishing; exit: () => void } = $props();
	let format = $state<'pdf' | 'html' | 'typ'>('pdf');
	const unavailable = $derived(
		publishing.busy || (format === 'pdf' && (!publishing.pdfUrl || !!publishing.error))
	);

	function save() {
		if (format === 'pdf') publishing.downloadPdf();
		else void publishing.publish(format, session.contents());
	}
</script>

<div class="controls">
	<button type="button" onclick={exit}><span aria-hidden="true">←</span> Back to editor</button>
	<label>
		Template
		<select
			disabled={!session.token}
			value={session.template}
			onchange={(event) => {
				session.template = event.currentTarget.value;
				session.changed();
				void publishing.publish('pdf', session.contents());
			}}
		>
			<option value="default">Default</option>
			<option value="preprint">Preprint</option>
		</select>
	</label>
	<div class="export">
		<label>
			Export format
			<select bind:value={format}>
				<option value="pdf">PDF</option>
				<option value="html">HTML</option>
				<option value="typ">Typst source (.typ)</option>
			</select>
		</label>
		<button type="button" disabled={unavailable} onclick={save}>Download</button>
	</div>
</div>

<style>
	.controls,
	.export {
		display: grid;
		gap: 20px;
		font-size: 13px;
	}
	.export {
		gap: 8px;
		padding-top: 20px;
		border-top: 1px solid var(--line);
	}
	label {
		display: grid;
		gap: 6px;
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
