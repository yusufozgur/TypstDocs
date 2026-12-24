<script lang="ts">
	import { request } from '#lib/request.js';
	import UsedIn from './UsedIn.svelte';
	import type { Use } from './extensions.js';

	let {
		path,
		bibs,
		bibVersion,
		uses,
		jump,
		insert
	}: {
		path: string;
		bibs: string[];
		bibVersion: number;
		uses: Record<string, Use[]>;
		jump: (position: number) => void;
		insert: (key: string) => void;
	} = $props();
	let keys = $state<string[]>([]);
	let issue = $state('');
	let query = $state('');
	let chosen = $state('');
	// Follow the first block when the chosen file is no longer in the manuscript.
	const current = $derived(bibs.includes(chosen) ? chosen : (bibs[0] ?? ''));
	$effect(() => {
		void bibVersion;
		const abort = new AbortController();
		const files = current;
		const manuscript = path;
		keys = [];
		issue = '';
		if (!files) return;
		const load = async () => {
			try {
				const response = await request(
					'/api/references?' +
						'path=' +
						encodeURIComponent(manuscript) +
						'&bibs=' +
						encodeURIComponent(files),
					{ signal: abort.signal }
				);
				if (!response.ok) throw new Error();
				keys = (await response.json()) as string[];
			} catch {
				if (!abort.signal.aborted) issue = 'Cannot load bibliography.';
			}
		};
		const timer = setTimeout(() => void load(), 250);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	});
</script>

{#if bibs.length > 1}
	<label>
		References block
		<select value={current} onchange={(event) => (chosen = event.currentTarget.value)}>
			{#each bibs as files (files)}
				<option value={files}>{files.replaceAll('\n', ', ')}</option>
			{/each}
		</select>
	</label>
{/if}
{#if issue}<p role="alert">{issue}</p>
{:else if !current}<p>
		Add a References block from Elements and choose its BibTeX file, or drag a .bib file into the
		manuscript.
	</p>
{:else}
	<input placeholder="Search citation keys" aria-label="Search citation keys" bind:value={query} />
	{#each keys.filter((k) => k.toLowerCase().includes(query.toLowerCase())) as key (key)}
		<UsedIn name={key} uses={uses[key]} {jump}>
			<button
				type="button"
				class="key"
				draggable="true"
				ondragstart={(e) => e.dataTransfer?.setData('application/x-typstdocs-cite', key)}
				onclick={() => insert(key)}
			>
				{key}
			</button>
		</UsedIn>
	{:else}<p>No matching citation keys</p>{/each}
{/if}

<style>
	p,
	label,
	select,
	input,
	button {
		font-size: 13px;
		color: var(--muted);
	}
	select,
	input,
	button {
		width: 100%;
		padding: 7px;
		overflow-wrap: anywhere;
		text-align: left;
	}
	select,
	input {
		border: 1px solid var(--line);
		background: white;
		border-radius: 4px;
		margin-bottom: 6px;
	}
	button:hover {
		background: var(--hover);
	}
</style>
