<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { WorkspaceEntry } from '#lib/server/workspace.js';
	import type { Explorer } from './explorer.svelte.js';

	let {
		workspace,
		explorer,
		onfile,
		oncreate,
		extension
	}: {
		workspace: string;
		explorer: Explorer;
		onfile: (path: string) => void;
		oncreate?: (path: string) => Promise<void>;
		extension?: string;
	} = $props();
	let tree: HTMLDivElement;
	let draft = $state<{ folder: string; name: string; error: string }>();
	let creating = $state(false);
	let menu = $state<string>();
	let menuAction = $state<HTMLButtonElement>();
	let filename = $state<HTMLInputElement>();

	function entryButton(path: string) {
		return tree.querySelector<HTMLButtonElement>('button[data-path="' + CSS.escape(path) + '"]');
	}

	async function showMenu(event: Event, path: string) {
		event.preventDefault();
		if (creating) return;
		menu = path;
		await tick();
		menuAction?.focus();
	}

	async function begin(path: string) {
		if (creating) return;
		menu = undefined;
		draft = { folder: path, name: draft?.folder === path ? draft.name : '', error: '' };
		if (!explorer.folders.has(path)) void explorer.expand(path);
		await tick();
		filename?.focus();
	}

	function cancel() {
		if (!draft || creating) return;
		const folder = draft.folder;
		draft = undefined;
		entryButton(folder)?.focus();
	}

	async function create() {
		const current = draft;
		if (!current || !oncreate || creating) return;
		const name = current.name.trim();
		if (!name || name === '.typdoc' || /[\\/]/u.test(name) || name.includes('\0')) {
			current.error = 'Enter a filename without folders.';
			return;
		}
		const folder = current.folder;
		const file = name.endsWith('.typdoc') ? name : name + '.typdoc';
		const path = folder === '.' ? file : folder + '/' + file;
		creating = true;
		current.error = '';
		try {
			await oncreate(path);
			draft = undefined;
			await explorer.expand(folder);
		} catch (error) {
			current.error = error instanceof Error ? error.message : 'Cannot create manuscript.';
		} finally {
			creating = false;
		}
		await tick();
		if (draft) filename?.focus();
		else entryButton(path)?.focus();
	}

	onMount(() => {
		if (!explorer.folders.size) void explorer.expand('.');
	});

	function navigate(event: KeyboardEvent, item: WorkspaceEntry, parent: string | null) {
		const button = event.currentTarget as HTMLButtonElement;
		const rows = Array.from(tree.querySelectorAll<HTMLButtonElement>('button[data-path]'));
		const i = rows.indexOf(button);
		const expanded = explorer.folders.has(item.path);
		if (
			oncreate &&
			item.kind === 'directory' &&
			(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
		) {
			void showMenu(event, item.path);
			return;
		}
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
	<div class={['entry', { folder, root: !parent }]}>
		<button
			type="button"
			class={['row', { manuscript: item.name.endsWith('.typdoc') }]}
			data-path={item.path}
			draggable={image || item.name.toLowerCase().endsWith('.bib')}
			ondragstart={(event) =>
				event.dataTransfer?.setData('application/x-typstdocs-file', item.path)}
			data-parent={parent}
			aria-expanded={folder ? !!info : undefined}
			aria-pressed={folder ? undefined : explorer.selected === item.path}
			title={item.path}
			onkeydown={(e) => navigate(e, item, parent)}
			oncontextmenu={folder && oncreate ? (event) => void showMenu(event, item.path) : undefined}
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
		{#if folder && oncreate}
			<button
				class="add"
				type="button"
				aria-label={'New manuscript in ' + item.name}
				title="New manuscript"
				disabled={creating}
				onclick={() => void begin(item.path)}
			>
				<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
					<path d="M5 2h9l5 5v15H5ZM14 2v6h5M9 15h6m-3-3v6" />
				</svg>
			</button>
			{#if menu === item.path}
				<div class="folder-menu">
					<button
						type="button"
						bind:this={menuAction}
						onclick={() => void begin(item.path)}
						onkeydown={(event) => {
							if (event.key !== 'Escape') return;
							event.stopPropagation();
							menu = undefined;
							entryButton(item.path)?.focus();
						}}
					>
						New manuscript
					</button>
				</div>
			{/if}
		{/if}
	</div>
	{#if folder && (info || draft?.folder === item.path)}
		<div class="branch">
			{#if draft?.folder === item.path}
				<form
					onsubmit={(event) => {
						event.preventDefault();
						void create();
					}}
				>
					<input
						aria-label="Manuscript filename"
						placeholder="paper.typdoc"
						bind:this={filename}
						bind:value={draft.name}
						onkeydown={(event) => {
							if (event.key !== 'Escape') return;
							event.stopPropagation();
							cancel();
						}}
						readonly={creating}
					/>
					<button
						type="submit"
						aria-label="Create manuscript"
						title="Create manuscript"
						disabled={creating}
					>
						✓
					</button>
					<button
						type="button"
						aria-label="Cancel manuscript creation"
						title="Cancel"
						disabled={creating}
						onclick={cancel}
					>
						×
					</button>
				</form>
				{#if draft.error}<p role="alert">{draft.error}</p>{/if}
			{/if}
			{#if !info || info.state === 'loading'}<p role="status">Loading…</p>
			{:else if info.state === 'error'}<p role="alert">
					Folder unavailable. <button type="button" onclick={() => void explorer.expand(item.path)}>
						Retry
					</button>
				</p>
			{:else if !info.entries.length}
				{#if draft?.folder !== item.path}<p>Empty folder</p>{/if}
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

<svelte:window onclick={() => (menu = undefined)} />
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
	.entry {
		display: flex;
		align-items: center;
		position: relative;
		border-radius: 5px;
	}
	.entry .row {
		min-width: 0;
		flex: 1;
	}
	.row[aria-pressed] {
		padding-left: 23px;
	}
	.root {
		font-weight: 600;
		width: calc(100% - 30px);
	}
	.add {
		opacity: 0;
		flex: none;
		padding: 5px;
		border-radius: 5px;
	}
	.entry:hover .add,
	.entry:focus-within .add {
		opacity: 1;
	}
	.add:hover:not(:disabled) {
		background: var(--selected);
	}
	@media (hover: none) {
		.add {
			opacity: 1;
		}
	}
	.folder-menu {
		position: absolute;
		right: 0;
		top: 100%;
		z-index: 2;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 5px;
		box-shadow: 0 2px 8px #0002;
	}
	.folder-menu button {
		padding: 6px 8px;
		white-space: nowrap;
	}
	form {
		display: flex;
		gap: 2px;
		align-items: center;
	}
	form input {
		flex: 1;
		min-width: 0;
		border: 1px solid var(--line);
		border-radius: 4px;
		padding: 4px;
	}
	form button {
		padding: 3px;
		border-radius: 4px;
	}
	.refresh {
		position: absolute;
		right: 0;
		top: 2px;
		width: auto;
		color: var(--muted);
	}
	.folder:hover,
	.entry:not(.folder) .row:hover,
	.refresh:hover,
	.folder-menu button:hover,
	form button:hover,
	p button:hover {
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
