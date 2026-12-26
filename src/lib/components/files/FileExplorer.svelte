<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { WorkspaceEntry } from '#lib/server/workspace.js';
	import { dragFile } from '#lib/components/editor/drop-cursor.js';
	import { imageFile } from '#lib/document/panels.js';
	import type { Explorer } from './explorer.svelte.js';

	let {
		workspace,
		explorer,
		onfile,
		oncreate,
		onmutate,
		ondownload,
		accept
	}: {
		workspace: string;
		explorer: Explorer;
		onfile: (path: string) => void;
		oncreate?: (path: string, manuscript: boolean) => Promise<void>;
		// Without a name, the entry goes to the trash. The folder receives a moved entry.
		onmutate?: (path: string, name?: string, folder?: string) => Promise<void>;
		ondownload?: (path: string) => Promise<void>;
		accept?: RegExp;
	} = $props();
	let tree: HTMLDivElement;
	type Action = 'manuscript' | 'file' | 'folder' | 'rename';
	let draft = $state<{ anchor: string; action: Action; name: string; error: string }>();
	let operationError = $state<{ path: string; message: string }>();
	let creating = $state(false);
	let menu = $state<string>();
	let menuPanel = $state<HTMLDivElement>();
	let filename = $state<HTMLInputElement>();
	// The entry that the author is moving, by choosing a folder or by dragging it onto one.
	let moving = $state<WorkspaceEntry>();
	let dragged = $state.raw<WorkspaceEntry>();
	let dropFolder = $state<string>();
	// On touch screens, holding an entry opens its menu instead of dragging it.
	let mouse = $state(false);

	function entryButton(path: string) {
		return tree.querySelector<HTMLButtonElement>('button[data-path="' + CSS.escape(path) + '"]');
	}

	async function showMenu(event: Event, path: string) {
		event.preventDefault();
		if (creating) return;
		menu = path;
		await tick();
		menuPanel?.querySelector('button')?.focus();
	}

	function menuEscape(event: KeyboardEvent, path: string) {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		menu = undefined;
		entryButton(path)?.focus();
	}

	async function begin(item: WorkspaceEntry, action: Action) {
		if (creating) return;
		menu = undefined;
		operationError = undefined;
		if (draft?.anchor !== item.path || draft.action !== action)
			draft = { anchor: item.path, action, name: action === 'rename' ? item.name : '', error: '' };
		if (action !== 'rename' && !explorer.folders.has(item.path)) void explorer.expand(item.path);
		await tick();
		filename?.focus();
		if (action === 'rename') filename?.select();
	}

	function cancel() {
		if (!draft || creating) return;
		const anchor = draft.anchor;
		draft = undefined;
		entryButton(anchor)?.focus();
	}

	function parentOf(path: string) {
		return path.slice(0, Math.max(0, path.lastIndexOf('/'))) || '.';
	}

	function childOf(folder: string, name: string) {
		return folder === '.' ? name : folder + '/' + name;
	}

	function canMove(item: WorkspaceEntry | undefined, folder: string) {
		return !!item && folder !== parentOf(item.path) && !(folder + '/').startsWith(item.path + '/');
	}

	async function moveInto(item: WorkspaceEntry, folder: string) {
		await onmutate?.(item.path, item.name, folder);
		explorer.forget(item.path);
		moving = undefined;
		// A folder that this emptied may no longer exist.
		await Promise.all([explorer.expand(folder), explorer.refresh()]);
		await tick();
		entryButton(childOf(folder, item.name))?.focus();
	}

	async function choose(item: WorkspaceEntry, folder: string) {
		if (creating) return;
		creating = true;
		operationError = undefined;
		try {
			await moveInto(item, folder);
		} catch (error) {
			operationError = {
				path: folder,
				message: error instanceof Error ? error.message : 'Cannot move this entry.'
			};
			void explorer.refresh();
		} finally {
			creating = false;
		}
	}

	async function submitName() {
		const current = draft;
		if (!current || creating) return;
		const name = current.name.trim();
		if (
			!name ||
			name === '.' ||
			name === '..' ||
			name === '.typdoc' ||
			/[\\/]/u.test(name) ||
			name.includes('\0')
		) {
			current.error = 'Enter a filename without folders.';
			return;
		}
		const { action, anchor } = current;
		const manuscript = action === 'manuscript';
		const folder = action === 'rename' ? parentOf(anchor) : anchor;
		const file = manuscript && !name.endsWith('.typdoc') ? name + '.typdoc' : name;
		const path = childOf(folder, file);
		const wasExpanded = action === 'rename' && explorer.folders.has(anchor);
		creating = true;
		current.error = '';
		try {
			if (action === 'folder') {
				if (moving) await moveInto(moving, path);
				draft = undefined;
				return;
			}
			if (action === 'rename' && path !== anchor) {
				await onmutate?.(anchor, name);
				explorer.forget(anchor);
			} else if (action !== 'rename') await oncreate?.(path, manuscript);
			draft = undefined;
			await explorer.expand(folder);
			if (wasExpanded && path !== anchor) await explorer.expand(path);
		} catch (error) {
			current.error = error instanceof Error ? error.message : 'Cannot change workspace entry.';
		} finally {
			creating = false;
		}
		await tick();
		if (draft) filename?.focus();
		else entryButton(path)?.focus();
	}

	async function remove(item: WorkspaceEntry) {
		if (!onmutate || creating) return;
		menu = undefined;
		if (!confirm('Move “' + item.name + '” to the workspace trash?')) return;
		creating = true;
		operationError = undefined;
		try {
			await onmutate(item.path);
			if (draft && (draft.anchor === item.path || draft.anchor.startsWith(item.path + '/')))
				draft = undefined;
			explorer.forget(item.path);
			await explorer.expand(parentOf(item.path));
			await tick();
			entryButton(parentOf(item.path))?.focus();
		} catch (error) {
			operationError = {
				path: item.path,
				message: error instanceof Error ? error.message : 'Cannot delete workspace entry.'
			};
			entryButton(item.path)?.focus();
		} finally {
			creating = false;
		}
	}

	async function save(item: WorkspaceEntry) {
		menu = operationError = undefined;
		entryButton(item.path)?.focus();
		try {
			await ondownload?.(item.path);
		} catch (error) {
			operationError = {
				path: item.path,
				message: error instanceof Error ? error.message : 'Cannot download this entry.'
			};
		}
	}

	onMount(() => {
		mouse = matchMedia('(pointer: fine)').matches;
		if (!explorer.folders.size) void explorer.expand('.');
	});

	function navigate(event: KeyboardEvent, item: WorkspaceEntry, parent: string | null) {
		const button = event.currentTarget as HTMLButtonElement;
		const rows = Array.from(tree.querySelectorAll<HTMLButtonElement>('button[data-path]'));
		const i = rows.indexOf(button);
		const expanded = explorer.folders.has(item.path);
		if (
			((oncreate && item.kind === 'directory') || (onmutate && parent !== null)) &&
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
	{@const image = imageFile.test(item.name)}
	{@const insertable = image || item.name.toLowerCase().endsWith('.bib')}
	<div
		role="presentation"
		class={['entry', { folder, root: !parent, target: dropFolder === item.path }]}
		ondragover={(event) => {
			if (!folder || !canMove(dragged, item.path)) return;
			event.preventDefault();
			dropFolder = item.path;
		}}
		ondragleave={(event) => {
			if (!event.currentTarget.contains(event.relatedTarget as Node | null)) dropFolder = undefined;
		}}
		ondrop={(event) => {
			if (!folder || !dragged || !canMove(dragged, item.path)) return;
			event.preventDefault();
			dropFolder = undefined;
			void choose(dragged, item.path);
		}}
	>
		<button
			type="button"
			class={['row', { manuscript: item.name.endsWith('.typdoc') }]}
			data-path={item.path}
			draggable={mouse && (insertable || (!!onmutate && parent !== null))}
			ondragstart={(event) => {
				if (insertable) dragFile(event, item.path);
				if (onmutate) dragged = item;
			}}
			ondragend={() => (dragged = dropFolder = undefined)}
			data-parent={parent}
			aria-expanded={folder ? !!info : undefined}
			aria-pressed={folder ? undefined : explorer.selected === item.path}
			title={item.path}
			onkeydown={(e) => navigate(e, item, parent)}
			oncontextmenu={(folder && oncreate) || (onmutate && parent !== null)
				? (event) => void showMenu(event, item.path)
				: undefined}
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
						fill="var(--panel)"
						d="M2 7V5a1 1 0 011-1h6l3 3h9a1 1 0 011 1v11a1 1 0 01-1 1H3a1 1 0 01-1-1ZM2 9h20"
					/>
				{:else if image}
					<rect x="2" y="4" width="20" height="16" rx="2" /><circle cx="8" cy="9" r="1.5" /><path
						d="m3 18 6-5 3 3 5-6 5 6"
					/>
				{:else}
					<path d="M5 2h9l5 5v15H5ZM14 2v6h5" />
					<!-- Only manuscripts have a letter on the page, so that they stand out. -->
					{#if item.name.endsWith('.typdoc')}<path d="M9 12h6m-3 0v6m-2 0h4" />{/if}
				{/if}
			</svg>
			<span>{item.name}</span>
		</button>
		{#if folder && moving}
			{#if canMove(moving, item.path)}
				<button
					class="move"
					type="button"
					aria-label={'Move to ' + item.name}
					disabled={creating}
					onclick={() => moving && void choose(moving, item.path)}
				>
					Move here
				</button>
			{/if}
			{#if !(item.path + '/').startsWith(moving.path + '/')}
				<button
					class="move"
					type="button"
					aria-label={'Move to a new folder in ' + item.name}
					title="Move to a new folder"
					disabled={creating}
					onclick={() => void begin(item, 'folder')}
				>
					{#if canMove(moving, item.path)}
						<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
							<path d="M3 5h6l2 3h10v11H3zM12 10.5v6m-3-3h6" />
						</svg>
					{:else}
						New folder
					{/if}
				</button>
			{/if}
		{:else if folder && oncreate}
			<button
				class="add"
				type="button"
				aria-label={'New manuscript in ' + item.name}
				title="New manuscript"
				disabled={creating}
				onclick={() => void begin(item, 'manuscript')}
			>
				<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
					<path d="M5 2h9l5 5v15H5ZM14 2v6h5M9 15h6m-3-3v6" />
				</svg>
			</button>
			<button
				class="add"
				type="button"
				aria-label={'New file in ' + item.name}
				title="New file"
				disabled={creating}
				onclick={() => void begin(item, 'file')}
			>
				<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
					<path d="M5 2h9l5 5v15H5ZM14 2v6h5M11 12l-3 3 3 3m2-6 3 3-3 3" />
				</svg>
			</button>
		{/if}
		{#if !moving && ((folder && oncreate) || (onmutate && parent !== null))}
			<button
				class="more"
				type="button"
				aria-label={'Actions for ' + item.name}
				aria-expanded={menu === item.path}
				disabled={creating}
				onclick={(event) => {
					// The window closes the menu on every click that reaches it.
					event.stopPropagation();
					if (menu === item.path) menu = undefined;
					else void showMenu(event, item.path);
				}}
			>
				⋮
			</button>
		{/if}
		{#if menu === item.path}
			<div class="folder-menu" bind:this={menuPanel}>
				{#if folder && oncreate}
					<button
						type="button"
						onclick={() => void begin(item, 'manuscript')}
						onkeydown={(event) => menuEscape(event, item.path)}
					>
						New manuscript
					</button>
					<button
						type="button"
						onclick={() => void begin(item, 'file')}
						onkeydown={(event) => menuEscape(event, item.path)}
					>
						New file
					</button>
				{/if}
				{#if parent !== null && ondownload}
					<button
						type="button"
						onclick={() => void save(item)}
						onkeydown={(event) => menuEscape(event, item.path)}
					>
						Download
					</button>
				{/if}
				{#if parent !== null && onmutate}
					<button
						type="button"
						onclick={() => void begin(item, 'rename')}
						onkeydown={(event) => menuEscape(event, item.path)}
					>
						Rename
					</button>
					<button
						type="button"
						onclick={() => {
							menu = operationError = draft = undefined;
							moving = item;
						}}
						onkeydown={(event) => menuEscape(event, item.path)}
					>
						Move
					</button>
					<button
						type="button"
						onclick={() => void remove(item)}
						onkeydown={(event) => menuEscape(event, item.path)}
					>
						Delete
					</button>
				{/if}
			</div>
		{/if}
	</div>
	{#if draft?.anchor === item.path && draft.action === 'rename'}
		{@render nameEditor(draft)}
	{/if}
	{#if operationError?.path === item.path}<p role="alert">{operationError.message}</p>{/if}
	{#if folder && (info || draft?.anchor === item.path)}
		<div class="branch">
			{#if draft?.anchor === item.path && draft.action !== 'rename'}
				{@render nameEditor(draft)}
			{/if}
			{#if !info || info.state === 'loading'}<p role="status">Loading…</p>
			{:else if info.state === 'error'}<p role="alert">
					Folder unavailable. <button type="button" onclick={() => void explorer.expand(item.path)}>
						Retry
					</button>
				</p>
			{:else if !info.entries.length}
				{#if draft?.anchor !== item.path}<p>Empty folder</p>{/if}
			{:else}
				{#each info.entries.filter((entry) => !accept || entry.kind === 'directory' || accept.test(entry.name)) as child (child.path)}
					{@render row(child, item.path)}
				{/each}
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet nameEditor(current: NonNullable<typeof draft>)}
	<form
		onsubmit={(event) => {
			event.preventDefault();
			void submitName();
		}}
	>
		<input
			aria-label={current.action === 'rename'
				? 'New name'
				: current.action === 'file'
					? 'Filename'
					: current.action === 'folder'
						? 'Folder name'
						: 'Manuscript filename'}
			placeholder={{ file: 'notes.txt', folder: 'figures', rename: '', manuscript: 'paper.typdoc' }[
				current.action
			]}
			bind:this={filename}
			bind:value={current.name}
			onkeydown={(event) => {
				if (event.key !== 'Escape') return;
				event.stopPropagation();
				cancel();
			}}
			readonly={creating}
		/>
		<button
			type="submit"
			aria-label={current.action === 'rename'
				? 'Confirm rename'
				: current.action === 'file'
					? 'Create file'
					: current.action === 'folder'
						? 'Create folder and move'
						: 'Create manuscript'}
			disabled={creating}
		>
			✓
		</button>
		<button type="button" aria-label="Cancel" title="Cancel" disabled={creating} onclick={cancel}>
			×
		</button>
	</form>
	{#if current.error}<p role="alert">{current.error}</p>{/if}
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
	{#if moving}
		<div class="moving" role="status">
			<span>Choose a folder for “{moving.name}”.</span>
			<button type="button" disabled={creating} onclick={() => (moving = draft = undefined)}>
				Cancel
			</button>
			{#if !moving.name.endsWith('.typdoc')}
				<small>Manuscripts that use it will need it chosen again.</small>
			{/if}
		</div>
	{/if}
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
	.more {
		display: none;
		flex: none;
		border-radius: 5px;
		font-size: 18px;
		line-height: 1;
	}
	/* Without a mouse, one button opens the menu, which also creates files. */
	@media (hover: none) {
		.root {
			width: calc(100% - 42px);
		}
		.add {
			display: none;
		}
		.more {
			display: block;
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
		display: block;
		width: 100%;
		text-align: left;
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
	.row:not(.manuscript) svg {
		color: var(--muted);
	}
	.manuscript svg {
		stroke-width: 2;
	}
	.target {
		outline: 2px dashed var(--accent);
		outline-offset: -2px;
	}
	.move {
		flex: none;
		padding: 4px 6px;
		border-radius: 5px;
		font-size: 12px;
		font-weight: 400;
	}
	.move:not(:has(svg)) {
		text-decoration: underline;
	}
	.move:hover:not(:disabled) {
		background: var(--selected);
	}
	.moving {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin: 4px 34px 6px 6px;
		padding: 6px 8px;
		border: 1px solid var(--line);
		border-radius: 5px;
	}
	.moving span {
		flex: 1;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.moving button {
		text-decoration: underline;
	}
	.moving small {
		width: 100%;
		color: var(--muted);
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
