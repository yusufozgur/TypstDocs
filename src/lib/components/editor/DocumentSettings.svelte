<script lang="ts">
	import FileExplorer from '#lib/components/files/FileExplorer.svelte';
	import { Explorer } from '#lib/components/files/explorer.svelte.js';
	import type { ManuscriptSession } from './session.svelte.js';

	let {
		session,
		path,
		relative,
		changed,
		filesChanged,
		dirty = $bindable(false)
	}: {
		session: ManuscriptSession;
		path: string;
		relative: (path: string) => string;
		changed: () => void;
		filesChanged: () => void;
		dirty: boolean;
	} = $props();

	const explorer = new Explorer();
	let browse = $state(false);
	let input = $state<string | null>(null);
	let files = $derived(session.bibs.split('\n').filter(Boolean));
	let file = $derived(input ?? files[0] ?? '');
	let source = $state<{ path: string; text: string; revision: string }>();
	let text = $state('');
	let busy = $state(false);
	let issue = $state('');
	let saved = $state(false);

	async function request<T>(action: string, bib: string, fields = {}) {
		const response = await fetch('/api/bibliography', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action, path, bib, ...fields })
		});
		if (!response.ok) throw new Error((await response.text()) || 'Cannot access the BibTeX file.');
		return (await response.json()) as T;
	}

	async function open(action: 'open' | 'select', bib: string) {
		if (busy || dirty || !session.token) return;
		busy = true;
		issue = '';
		saved = false;
		const token = session.token;
		try {
			const snapshot = await request<{ text: string; revision: string }>(action, bib);
			if (session.token !== token) throw new Error('Editing control changed. Open the file again.');
			if (action === 'select') {
				session.bibs = bib;
				session.changed();
				input = null;
				filesChanged();
			}
			source = { ...snapshot, path: bib };
			text = snapshot.text;
			browse = false;
		} catch (error) {
			issue = (error as Error).message;
		} finally {
			busy = false;
		}
	}

	async function save() {
		if (!source || !dirty || busy || !session.token) return;
		busy = true;
		issue = '';
		saved = false;
		try {
			const { revision } = await request<{ revision: string }>('save', source.path, {
				text,
				revision: source.revision
			});
			source = { ...source, text, revision };
			dirty = false;
			saved = true;
			changed();
		} catch (error) {
			issue = (error as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<section aria-label="Document settings">
	<label>
		Authors · one per line
		<textarea
			readonly={!session.token}
			bind:value={session.authors}
			oninput={() => session.changed()}></textarea>
	</label>
	{#if files.length > 1}
		<p>Current bibliography files: {files.join(', ')}</p>
		<p>Selecting a file below replaces the list for this manuscript.</p>
	{/if}
	<label>
		BibTeX file
		<input
			placeholder="references.bib"
			value={file}
			disabled={!session.token || busy || dirty}
			oninput={(event) => (input = event.currentTarget.value)}
		/>
	</label>
	<div class="actions">
		<button
			type="button"
			disabled={!session.token || busy || dirty || !file.trim()}
			onclick={() => void open('select', file.trim())}
		>
			Use or create file
		</button>
		<button
			type="button"
			aria-expanded={browse}
			disabled={!session.token || busy || dirty}
			onclick={() => (browse = !browse)}
		>
			Browse workspace
		</button>
		{#each files as bib (bib)}
			<button
				type="button"
				disabled={!session.token || busy || dirty}
				onclick={() => void open('open', bib)}
			>
				{files.length === 1 ? 'Edit BibTeX' : 'Edit ' + bib}
			</button>
		{/each}
	</div>
	{#if browse}
		<div class="picker">
			<FileExplorer
				workspace="Workspace"
				{explorer}
				extension=".bib"
				onfile={(bib: string) => void open('select', relative(bib))}
			/>
		</div>
	{/if}
	{#if source}
		<label>
			BibTeX source <span>{source.path}</span>
			<textarea
				class="code"
				aria-label="BibTeX source"
				spellcheck="false"
				autocapitalize="off"
				rows="12"
				readonly={!session.token || busy}
				bind:value={text}
				onkeydown={(event) => {
					if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
					event.preventDefault();
					event.stopPropagation();
					void save();
				}}
				oninput={(event) => {
					dirty = event.currentTarget.value !== source?.text;
					saved = false;
				}}></textarea>
		</label>
		<div class="actions">
			<button type="button" disabled={!session.token || !dirty || busy} onclick={() => void save()}>
				Save BibTeX
			</button>
			<button
				type="button"
				disabled={busy}
				onclick={() => {
					if (dirty && !confirm('Discard unsaved BibTeX edits?')) return;
					source = undefined;
					dirty = false;
					issue = '';
					saved = false;
				}}
			>
				Close BibTeX editor
			</button>
			{#if saved}<span aria-live="polite">BibTeX saved</span>{/if}
		</div>
	{/if}
	{#if issue}<p role="alert">{issue}</p>{/if}
</section>

<style>
	section {
		max-width: 740px;
		margin: 0 auto 12px;
		padding: 12px;
		display: grid;
		gap: 8px;
		font-size: 13px;
		border: 1px solid var(--line);
	}
	input,
	textarea {
		display: block;
		width: 100%;
		font: 14px monospace;
		padding: 6px;
		border: 1px solid var(--line);
		margin-top: 4px;
	}
	.code {
		white-space: pre;
		overflow: auto;
		resize: vertical;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	button {
		border: 1px solid var(--line);
		border-radius: 4px;
		padding: 4px 8px;
	}
	button:hover:not(:disabled) {
		background: var(--hover);
	}
	button:disabled {
		opacity: 0.55;
	}
	span,
	p {
		color: var(--muted);
	}
	.picker {
		max-height: 220px;
		overflow: auto;
		padding: 12px;
		border: 1px solid var(--line);
	}
</style>
