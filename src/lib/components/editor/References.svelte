<script lang="ts">
	import { request } from '#lib/request.js';
	import type { Entry } from '#lib/typst/bibtex.js';
	import UsedIn from './UsedIn.svelte';
	import type { Use } from './extensions.js';

	let {
		path,
		bibs,
		bibVersion,
		uses,
		broken,
		jump,
		insert
	}: {
		path: string;
		bibs: string[];
		bibVersion: number;
		uses: Record<string, Use[]>;
		// The citations and cross-references that point to nothing.
		broken: Use[];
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
				keys = ((await response.json()) as Entry[]).map(({ key }) => key);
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

{#if broken.length}
	<section aria-label="Broken references">
		<strong>
			{broken.length}
			{broken.length === 1 ? 'broken reference' : 'broken references'}
		</strong>
		{#each broken as use (use.place)}
			<button type="button" onclick={() => jump(use.position)}>
				{use.before}<mark>{use.mark}</mark>{use.after}
			</button>
		{/each}
	</section>
{/if}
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
	<input
		autocapitalize="off"
		placeholder="Search citation keys"
		aria-label="Search citation keys"
		bind:value={query}
	/>
	{#each keys.filter((k) => ('@' + k)
			.toLowerCase()
			.includes(query.trim().toLowerCase())) as key (key)}
		<UsedIn name={'@' + key} uses={uses[key]} {jump}>
			<button
				type="button"
				class="key"
				draggable="true"
				ondragstart={(e) => e.dataTransfer?.setData('application/x-typstdocs-cite', key)}
				onclick={() => insert(key)}
			>
				@{key}
			</button>
		</UsedIn>
	{:else}<p>No matching citation keys</p>{/each}
{/if}

<style>
	section {
		margin-bottom: 12px;
		padding-left: 8px;
		border-left: 2px solid var(--danger);
	}
	strong,
	mark {
		color: var(--danger);
	}
	strong {
		font-size: 13px;
	}
	mark {
		background: var(--danger-soft);
	}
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
		background: var(--panel);
		border-radius: 4px;
		margin-bottom: 6px;
	}
	button:hover {
		background: var(--hover);
	}
</style>
