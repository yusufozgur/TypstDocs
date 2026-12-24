<script lang="ts">
	import FileExplorer from '#lib/components/files/FileExplorer.svelte';
	import { Explorer } from '#lib/components/files/explorer.svelte.js';
	import { formatReferences, type Run } from './formatted-references.js';
	import type { BibSources } from './bib-sources.svelte.js';
	import type { ManuscriptSession } from './session.svelte.js';

	let {
		session,
		sources,
		files,
		citations,
		choose,
		relative,
		filesChanged
	}: {
		session: ManuscriptSession;
		sources: BibSources;
		files: string[];
		citations: { keys: string[]; version: number };
		choose: (files: string[]) => void;
		relative: (path: string) => string;
		filesChanged: () => void;
	} = $props();

	const explorer = new Explorer();
	let input = $state('');
	let changing = $state(false);
	let browse = $state(false);
	let busy = $state(false);
	let issue = $state('');
	const picking = $derived(changing || !files.length);
	const dirty = $derived(files.some((file) => sources.editors.get(file)?.dirty));

	let entries = $state.raw<Run[][]>([]);
	let problem = $state('');
	// A string stays equal while other parts of the manuscript change.
	const query = $derived(JSON.stringify({ files, ...citations }));

	$effect(() => {
		const { files, keys } = JSON.parse(query) as { files: string[]; keys: string[] };
		problem = '';
		if (!files.length || !keys.length) {
			entries = [];
			return;
		}
		// The previous list stays visible until the next one is ready.
		const abort = new AbortController();
		const load = async () => {
			try {
				entries = await formatReferences(session.path, files, keys, abort.signal);
			} catch (error) {
				if (!abort.signal.aborted) problem = (error as Error).message;
			}
		};
		const timer = setTimeout(() => void load(), 200);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	});

	async function attempt(action: () => Promise<void>) {
		if (busy || !session.token) return;
		busy = true;
		issue = '';
		const token = session.token;
		try {
			await action();
			if (session.token !== token) throw new Error('Editing control changed. Try again.');
			return true;
		} catch (error) {
			issue = (error as Error).message;
		} finally {
			busy = false;
		}
	}

	async function select(file: string) {
		if (!file || !(await attempt(() => sources.select(file)))) return;
		choose([file]);
		filesChanged();
		input = '';
		changing = browse = false;
	}
</script>

<section aria-label="References">
	<div class="row">
		<strong>References</strong>
		{#each files as file (file)}
			<span class="file">{file}</span>
			{#if !sources.editors.has(file)}
				<button
					type="button"
					aria-label={'Edit ' + file}
					disabled={!session.token || busy}
					onclick={() => void attempt(() => sources.open(file))}
				>
					Edit BibTeX
				</button>
			{/if}
		{/each}
		{#if files.length}
			<button
				type="button"
				aria-expanded={changing}
				disabled={!session.token || busy || dirty}
				onclick={() => {
					changing = !changing;
					browse = false;
				}}
			>
				{changing ? 'Cancel' : 'Change file'}
			</button>
		{/if}
	</div>
	{#if picking}
		{#if files.length > 1}<p>The new file replaces all files in this block.</p>{/if}
		<div class="row">
			<input
				aria-label="BibTeX file"
				placeholder="references.bib"
				disabled={!session.token || busy}
				bind:value={input}
				onkeydown={(event) => {
					if (event.key === 'Enter') void select(input.trim());
				}}
			/>
			<button
				type="button"
				disabled={!session.token || busy || !input.trim()}
				onclick={() => void select(input.trim())}
			>
				Use or create file
			</button>
			<button
				type="button"
				aria-expanded={browse}
				disabled={!session.token || busy}
				onclick={() => (browse = !browse)}
			>
				Browse workspace
			</button>
		</div>
		{#if browse}
			<div class="picker">
				<FileExplorer
					workspace="Workspace"
					{explorer}
					accept={/\.bib$/i}
					onfile={(file: string) => void select(relative(file))}
				/>
			</div>
		{/if}
	{/if}
	{#each files as file (file)}
		{@const source = sources.editors.get(file)}
		{#if source}
			<textarea
				aria-label={'BibTeX source of ' + file}
				spellcheck="false"
				autocapitalize="off"
				rows="10"
				readonly={!session.token || source.busy}
				bind:value={source.text}
				oninput={() => (source.justSaved = false)}
				onkeydown={(event) => {
					if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
					event.preventDefault();
					event.stopPropagation();
					void sources.save(file);
				}}></textarea>
			<div class="row">
				<button
					type="button"
					disabled={!session.token || !source.dirty || source.busy}
					onclick={() => void sources.save(file)}
				>
					Save BibTeX
				</button>
				<button
					type="button"
					disabled={source.busy}
					onclick={() => {
						if (!source.dirty || confirm('Discard unsaved BibTeX edits?'))
							sources.editors.delete(file);
					}}
				>
					Close BibTeX editor
				</button>
				{#if source.justSaved}<span aria-live="polite">BibTeX saved</span>{/if}
			</div>
			{#if source.issue}<p role="alert">{source.issue}</p>{/if}
		{/if}
	{/each}
	{#if issue}<p role="alert">{issue}</p>{/if}
	{#if problem}<p role="alert">{problem}</p>{/if}
	{#if entries.length}
		<div class="entries" role="list">
			{#each entries as runs, i (i)}
				<div role="listitem">
					{#each runs as run, j (j)}{#if run.italic}<em>{run.text}</em>{:else}{run.text}{/if}{/each}
				</div>
			{/each}
		</div>
	{:else if files.length && !problem}
		<p>Works you cite from this file appear here.</p>
	{/if}
</section>

<style>
	section {
		display: grid;
		gap: 8px;
		font: 13px/1.5 system-ui;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.file {
		font-family: monospace;
		overflow-wrap: anywhere;
	}
	input,
	textarea {
		font: 13px monospace;
		padding: 5px 8px;
		border: 1px solid var(--line);
		border-radius: 4px;
	}
	input {
		flex: 1;
		min-width: 140px;
	}
	textarea {
		width: 100%;
		white-space: pre;
		overflow: auto;
		resize: vertical;
	}
	.row button {
		border: 1px solid var(--line);
		border-radius: 4px;
		padding: 4px 8px;
	}
	.row button:hover:not(:disabled) {
		background: var(--hover);
	}
	button:disabled {
		opacity: 0.55;
	}
	section p {
		margin: 0;
		color: var(--muted);
	}
	.entries {
		font:
			calc(var(--font-size) * var(--zoom)) / 1.6 Georgia,
			serif;
	}
	[role='listitem'] {
		margin: 0 0 0.4em;
		padding-left: 2em;
		text-indent: -2em;
		overflow-wrap: anywhere;
	}
	em {
		font-style: italic;
	}
	.picker {
		max-height: 220px;
		overflow: auto;
		padding: 12px;
		border: 1px solid var(--line);
	}
</style>
