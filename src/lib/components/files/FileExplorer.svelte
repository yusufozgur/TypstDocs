<script lang="ts">
	import { onMount } from 'svelte';
	import type { WorkspaceEntry } from '#lib/server/workspace.js';
	import type { Explorer } from './explorer.svelte.js';

	let {
		workspace,
		explorer,
		onfile,
		extension
	}: { workspace: string; explorer: Explorer; onfile: (path: string) => void; extension?: string } =
		$props();
	let tree: HTMLDivElement;
	onMount(() => {
		if (!explorer.folders.size) void explorer.expand('.');
	});

	function navigate(event: KeyboardEvent, item: WorkspaceEntry, parent: string | null) {
		const button = event.currentTarget as HTMLButtonElement;
		const rows = Array.from(tree.querySelectorAll<HTMLButtonElement>('button[data-path]'));
		const i = rows.indexOf(button);
		const expanded = explorer.folders.has(item.path);
		switch (event.key) {
			case 'ArrowDown':
				rows[i + 1]?.focus();
				break;
			case 'ArrowUp':
				rows[i - 1]?.focus();
				break;
			case 'Home':
				rows[0]?.focus();
				break;
			case 'End':
				rows.at(-1)?.focus();
				break;
			case 'ArrowRight':
				if (item.kind === 'directory') {
					if (!expanded) void explorer.expand(item.path);
					else if (rows[i + 1]?.dataset.parent === item.path) rows[i + 1].focus();
				}
				break;
			case 'ArrowLeft':
				if (expanded) explorer.folders.delete(item.path);
				else rows.find((row) => row.dataset.path === parent)?.focus();
				break;
			default:
				return;
		}
		event.preventDefault();
	}
</script>

{#snippet row(item: WorkspaceEntry, parent: string | null)}
	{@const folder = item.kind === 'directory'}
	{@const info = explorer.folders.get(item.path)}
	{@const image = /\.(png|jpe?g|webp|svg|gif)$/i.test(item.name)}
	<button
		type="button"
		class={['row', { root: !parent, manuscript: item.name.endsWith('.typdoc') }]}
		data-path={item.path}
		draggable={image || item.name.toLowerCase().endsWith('.bib')}
		ondragstart={(event) => event.dataTransfer?.setData('application/x-typstdocs-file', item.path)}
		data-parent={parent}
		aria-expanded={folder ? !!info : undefined}
		aria-pressed={folder ? undefined : explorer.selected === item.path}
		title={item.path}
		onkeydown={(e) => navigate(e, item, parent)}
		onclick={() => {
			if (!folder) {
				explorer.selected = item.path;
				onfile(item.path);
			} else if (info) explorer.folders.delete(item.path);
			else void explorer.expand(item.path);
		}}
	>
		{#if folder}
			<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
				<path d={info ? 'M2 4l4 4 4-4' : 'M4 2l4 4-4 4'} />
			</svg>
		{/if}
		<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
			{#if folder}
				<path
					stroke="var(--accent)"
					fill="#fff"
					d="M2 7V5a1 1 0 011-1h6l3 3h9a1 1 0 011 1v11a1 1 0 01-1 1H3a1 1 0 01-1-1ZM2 9h20"
				/>
			{:else if image}
				<rect x="2" y="4" width="20" height="16" rx="2" /><circle cx="8" cy="9" r="1.5" /><path
					d="m3 18 6-5 3 3 5-6 5 6"
				/>
			{:else}
				<path d="M5 2h9l5 5v15H5ZM14 2v6h5" />
				<path d={item.name.endsWith('.typdoc') ? 'M9 12h6m-3 0v6m-2 0h4' : 'M9 12h6m-6 4h5'} />
			{/if}
		</svg>
		<span>{item.name}</span>
	</button>
	{#if folder && info}
		<div class="branch">
			{#if info.state === 'loading'}<p role="status">Loading…</p>
			{:else if info.state === 'error'}<p role="alert">
					Folder unavailable. <button type="button" onclick={() => void explorer.expand(item.path)}>
						Retry
					</button>
				</p>
			{:else if !info.entries.length}<p>Empty folder</p>
			{:else}
				{#each info.entries.filter((entry) => !extension || entry.kind === 'directory' || entry.name
							.toLowerCase()
							.endsWith(extension)) as child (child.path)}
					{@render row(child, item.path)}
				{/each}
			{/if}
		</div>
	{/if}
{/snippet}

<div bind:this={tree} class="tree">
	<button
		class="refresh"
		type="button"
		aria-label="Refresh files"
		title="Refresh files"
		onclick={() => explorer.refresh()}
	>
		<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
			<path d="M20 10a8 8 0 1 0 0 5M20 4v6h-6" />
		</svg>
	</button>
	{@render row({ name: workspace, kind: 'directory', path: '.' }, null)}
</div>

<style>
	.tree {
		position: relative;
		margin: -9px -8px;
		font-size: 13px;
	}
	svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linejoin: round;
		stroke-linecap: round;
		flex: none;
	}
	.row,
	.refresh {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 6px;
		border-radius: 5px;
		width: 100%;
		text-align: left;
	}
	.row[aria-pressed] {
		padding-left: 23px;
	}
	.root {
		font-weight: 600;
		width: calc(100% - 30px);
	}
	.refresh {
		position: absolute;
		right: 0;
		top: 2px;
		width: auto;
		color: var(--muted);
	}
	button:hover {
		background: var(--hover);
	}
	button[aria-pressed='true'] {
		background: var(--selected);
	}
	span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.manuscript svg {
		color: var(--accent);
	}
	.branch {
		margin-left: 11px;
		padding-left: 3px;
		border-left: 1px solid var(--line);
	}
	p {
		padding: 6px 10px;
		color: var(--muted);
	}
	p button {
		color: var(--accent);
		text-decoration: underline;
	}
</style>
