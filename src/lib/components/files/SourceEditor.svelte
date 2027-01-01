<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { requestFile } from './api.js';
	import { forFile, forTextField } from './line-endings.js';

	let { path, version, onchange }: { path: string; version: number; onchange: () => void } =
		$props();
	const file = untrack(() => path);
	let source = $state('');
	let saved = $state('');
	let revision = $state('');
	let eol = '\n';
	let issue = $state('');
	let busy = $state(false);
	let gutter = $state<HTMLDivElement>();
	let dirty = $derived(source !== saved);
	let lineNumbers = $derived(
		source
			.split('\n')
			.map((_, index) => index + 1)
			.join('\n')
	);

	async function load() {
		if (busy || (dirty && !confirm('Reload the file and discard your unsaved edits?'))) return;
		busy = true;
		issue = '';
		try {
			const snapshot = await requestFile<{ text: string; revision: string }>('read', file);
			const opened = forTextField(snapshot.text);
			eol = opened.eol;
			source = saved = opened.text;
			revision = snapshot.revision;
		} catch (error) {
			issue = (error as Error).message;
		} finally {
			busy = false;
		}
	}

	// Shows what another program or tab wrote. Unsaved edits stay, and saving them reports the conflict.
	async function recheck() {
		if (!revision || dirty || busy) return;
		const before = revision;
		const snapshot = await requestFile<{ text: string; revision: string }>('read', file).catch(
			() => undefined
		);
		if (!snapshot || dirty || busy || revision !== before || snapshot.revision === before) return;
		const opened = forTextField(snapshot.text);
		eol = opened.eol;
		source = saved = opened.text;
		revision = snapshot.revision;
	}
	$effect(() => {
		void version;
		untrack(() => void recheck());
	});

	export async function save() {
		if (busy) return false;
		if (!dirty) return true;
		busy = true;
		issue = '';
		try {
			const result = await requestFile<{ revision: string }>('save', file, {
				text: forFile(source, eol),
				revision
			});
			saved = source;
			revision = result.revision;
			onchange();
			return true;
		} catch (error) {
			issue = (error as Error).message;
			return false;
		} finally {
			busy = false;
		}
	}

	export function close() {
		return !busy && (!dirty || confirm('Close this file and discard your unsaved edits?'));
	}

	onMount(() => void load());
</script>

<svelte:window
	onfocus={() => void recheck()}
	onbeforeunload={(event: BeforeUnloadEvent) => {
		if (dirty || busy) event.preventDefault();
	}}
/>
<svelte:document
	onvisibilitychange={() => {
		if (document.visibilityState === 'visible') void recheck();
	}}
/>

<div class="source-editor">
	<div class="actions">
		<button type="button" onclick={() => void save()} disabled={!dirty || busy}>Save file</button>
		<button type="button" onclick={() => void load()} disabled={busy}>Reload file</button>
		{#if revision}<span aria-live="polite">
				{busy ? 'Working…' : dirty ? 'Unsaved edits' : 'Saved'}
			</span>{/if}
	</div>
	{#if issue}<p role="alert">{issue}</p>{/if}
	{#if revision}
		<div class="code">
			<div class="line-numbers" aria-hidden="true" bind:this={gutter}>{lineNumbers}</div>
			<textarea
				aria-label="File source"
				spellcheck="false"
				autocapitalize="off"
				readonly={busy}
				bind:value={source}
				onscroll={(event) => {
					if (gutter) gutter.scrollTop = event.currentTarget.scrollTop;
				}}
				onkeydown={(event) => {
					if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
					event.preventDefault();
					event.stopPropagation();
					void save();
				}}></textarea>
		</div>
	{/if}
</div>

<style>
	.source-editor {
		display: flex;
		flex-direction: column;
		height: 100%;
		padding-top: 10px;
		gap: 8px;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		color: var(--muted);
	}
	button {
		border: 1px solid var(--line);
		border-radius: 4px;
		padding: 4px 8px;
	}
	button:disabled {
		opacity: 0.55;
	}
	.code {
		display: flex;
		flex: 1;
		min-height: 0;
		border: 1px solid var(--line);
		font: 14px/1.55 monospace;
	}
	.line-numbers {
		padding: 10px 8px;
		text-align: right;
		color: var(--muted);
		background: var(--hover);
		white-space: pre;
		overflow: hidden;
	}
	textarea {
		flex: 1;
		min-width: 0;
		resize: none;
		padding: 10px;
		white-space: pre;
		overflow: auto;
		tab-size: 4;
	}
	[role='alert'] {
		background: var(--warning-soft);
		padding: 8px;
	}
</style>
