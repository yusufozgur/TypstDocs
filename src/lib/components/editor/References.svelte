<script lang="ts">
	let {
		path,
		bibs,
		bibVersion,
		insert,
		place
	}: {
		path: string;
		bibs: string;
		bibVersion: number;
		insert: (key: string) => void;
		place: () => void;
	} = $props();
	let keys = $state<string[]>([]);
	let issue = $state('');
	let query = $state('');
	$effect(() => {
		void bibVersion;
		const abort = new AbortController();
		const files = bibs.split('\n').filter(Boolean);
		const current = path;
		keys = [];
		issue = '';
		if (!files.length) return;
		const load = async () => {
			try {
				const response = await fetch(
					'/api/references?' +
						'path=' +
						encodeURIComponent(current) +
						'&bibs=' +
						encodeURIComponent(files.join('\n')),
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

{#if bibs}
	<button
		class="placement"
		type="button"
		title="Click to insert or drag to position the bibliography"
		draggable="true"
		ondragstart={(event) =>
			event.dataTransfer?.setData('application/x-typstdocs-kind', 'bibliography')}
		onclick={place}
	>
		Place bibliography
	</button>
{/if}
{#if issue}<p role="alert">{issue}</p>
{:else if !bibs}<p>Choose a .bib file in Document settings or drag one into the manuscript.</p>
{:else}
	<input placeholder="Search citation keys" aria-label="Search citation keys" bind:value={query} />
	{#each keys.filter((k) => k.toLowerCase().includes(query.toLowerCase())) as key (key)}
		<button
			type="button"
			draggable="true"
			ondragstart={(e) => e.dataTransfer?.setData('application/x-typstdocs-cite', key)}
			onclick={() => insert(key)}
		>
			{key}
		</button>
	{:else}<p>No matching citation keys</p>{/each}
{/if}

<style>
	p,
	input,
	button {
		font-size: 13px;
		color: var(--muted);
	}
	input,
	button {
		width: 100%;
		padding: 7px;
		overflow-wrap: anywhere;
		text-align: left;
	}
	input {
		border: 1px solid var(--line);
		background: white;
		border-radius: 4px;
		margin-bottom: 6px;
	}
	.placement {
		border: 1px solid var(--line);
		border-radius: 4px;
		margin-bottom: 8px;
	}
	button:hover {
		background: var(--hover);
	}
</style>
