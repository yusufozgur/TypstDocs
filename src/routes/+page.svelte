<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, tick, type ComponentProps } from 'svelte';
	import References from '#lib/components/editor/References.svelte';
	import FileExplorer from '#lib/components/files/FileExplorer.svelte';
	import { isManuscript, OpenFiles } from '#lib/components/files/open-files.svelte.js';
	import Outline from '#lib/components/editor/Outline.svelte';
	import { outlineDepth } from '#lib/components/editor/outline-depth.svelte.js';
	import Elements from '#lib/components/editor/Elements.svelte';
	import Welcome from '#lib/components/shell/Welcome.svelte';
	import { Explorer } from '#lib/components/files/explorer.svelte.js';
	import AppShell from '#lib/components/shell/AppShell.svelte';
	import type { PageProps } from './$types';
	import Comments from '#lib/components/editor/Comments.svelte';
	import type { Counts } from '#lib/components/editor/counts.js';
	import type { Use, Section } from '#lib/components/editor/extensions.js';
	import DocumentSettings from '#lib/components/editor/DocumentSettings.svelte';
	import PreviewControls from '#lib/components/editor/PreviewControls.svelte';
	import Manuscript from '#lib/components/editor/Manuscript.svelte';
	import ImagePreview from '#lib/components/files/ImagePreview.svelte';
	import SourceEditor from '#lib/components/files/SourceEditor.svelte';
	import BrowserStorage from '#lib/components/files/BrowserStorage.svelte';
	import { deviceFolder } from '#lib/browser/folder.svelte.js';
	import { browserOnly, request } from '#lib/request.js';
	import type { WorkspaceEntry } from '#lib/files.js';
	import { download } from '#lib/components/editor/download.js';
	import { dirname } from '#lib/paths.js';

	let { data }: Pick<PageProps, 'data'> = $props();
	const explorer = new Explorer();
	const open = new OpenFiles(explorer, () => workspaceId);
	const manuscriptShown = $derived(isManuscript(open.current));
	let sections = $state<Section[]>([]);
	let section = $state<number>();
	let uses = $state.raw<Record<string, Use[]>>({});
	let counts = $state.raw<Counts>({ words: 0, characters: 0, selected: false });
	let commentary = $state.raw<ComponentProps<typeof Comments>>();
	let settings = $state.raw<ComponentProps<typeof DocumentSettings>>();
	let previewing = $state.raw<ComponentProps<typeof PreviewControls>>();
	let width = $state(0);
	// Two panes need this much room beside each other, which a phone has only when held sideways.
	const stacked = $derived(width < 560);
	let bibs = $state.raw<string[]>([]);
	let broken = $state.raw<Use[]>([]);
	let splitMenu = $state<{ path: string; x: number; y: number; trigger: HTMLButtonElement }>();
	let splitAction = $state<HTMLButtonElement>();
	async function downloadEntry(path: string) {
		await open.save(path);
		const response = await request('/api/download?path=' + encodeURIComponent(path));
		if (!response.ok) throw new Error(await response.text());
		const archive = response.headers.get('Content-Type') === 'application/zip';
		download(path.split('/').at(-1)! + (archive ? '.zip' : ''), await response.blob());
	}
	const saveAll = () => open.save();
	const mutate = (path: string, name?: string, folder?: string) => open.mutate(path, name, folder);
	// What the manuscript of the focused pane reports to the sidebars and the status bar.
	const reports = {
		onoutline: (items: Section[], cited: Record<string, Use[]>) =>
			([sections, uses] = [items, cited]),
		onsection: (position?: number) => (section = position),
		oncounts: (value: Counts) => (counts = value),
		onpreview: (value?: typeof previewing) => (previewing = value),
		onsettings: (value: typeof settings) => (settings = value),
		oncomments: (value: typeof commentary) => (commentary = value),
		onrefs: (value: string[], invalid: Use[]) => ([bibs, broken] = [value, invalid]),
		onbibchange: () => (open.bibVersion += 1),
		onfileschange: () => explorer.refresh()
	};
	let shell = $state.raw<{ reveal: () => void; showReferences: () => void }>();
	function jump(position: number) {
		open.editor?.jump(position);
		shell?.reveal();
	}
	async function openSplitMenu(event: MouseEvent | KeyboardEvent, path: string) {
		if (!open.canSplit(path)) return;
		event.preventDefault();
		const trigger = event.currentTarget as HTMLButtonElement;
		const rect = trigger.getBoundingClientRect();
		splitMenu = {
			path,
			x: Math.max(0, Math.min(rect.left, innerWidth - 144)),
			y: rect.bottom,
			trigger
		};
		await tick();
		splitAction?.focus();
	}
	function middleClick(action: () => void) {
		return {
			// Prevent the browser's middle-click scrolling.
			onmousedown: (event: MouseEvent) => {
				if (event.button === 1) event.preventDefault();
			},
			onauxclick: (event: MouseEvent) => {
				if (event.button !== 1) return;
				event.preventDefault();
				action();
			}
		};
	}
	type LastOpen = { paths: string[]; active: string };
	const workspaceId = $derived(deviceFolder.open?.id ?? data.workspaceId);
	const workspace = $derived(
		(deviceFolder.open ?? deviceFolder.locked)?.handle.name ?? data.workspace
	);
	const openKey = $derived('typstdocs.open.' + workspaceId);
	let restored = $state(false);
	function lastOpen(): LastOpen | undefined {
		try {
			const saved = JSON.parse(localStorage.getItem(openKey) ?? 'null') as LastOpen | null;
			if (saved && Array.isArray(saved.paths)) return saved;
		} catch {
			/* Storage can be disabled. */
		}
	}
	async function exists(path: string) {
		const response = await request('/api/files?path=' + encodeURIComponent(dirname(path)));
		const entries = response.ok ? ((await response.json()) as WorkspaceEntry[]) : [];
		return entries.some((entry) => entry.path === path);
	}
	// Opens the files that were open last time, except those deleted since then.
	async function reopen(last: LastOpen) {
		const found = await Promise.all(last.paths.map((path) => exists(path).catch(() => false)));
		if (open.paths.length) return;
		const files = last.paths.filter((_, i) => found[i]);
		for (const file of files) open.open(file);
		if (files.includes(last.active)) open.open(last.active);
	}
	onMount(() => {
		const query = new URLSearchParams(location.search);
		const files = query.getAll('open');
		const current = query.get('active') ?? files.at(-1) ?? '';
		const { document } = data;
		const start = async () => {
			if (browserOnly) {
				await deviceFolder.restore();
				await deviceFolder.ready;
				if (files.length) return reopen({ paths: files, active: current });
			} else {
				for (const file of files.length || !document ? files : [document]) open.open(file);
				if (files.includes(current)) open.open(current);
				if (open.paths.length) return;
			}
			// In the browser version, the document is only the example for the first visit.
			const example = browserOnly && document && !deviceFolder.open ? [document] : [];
			await reopen(lastOpen() ?? { paths: example, active: '' });
		};
		void start().finally(() => (restored = true));
	});
	$effect(() => {
		if (!restored) return;
		const value = JSON.stringify({ paths: open.paths, active: open.active });
		try {
			localStorage.setItem(openKey, value);
		} catch {
			/* The address still keeps them during a reload. */
		}
	});
	// Keep open files in the address so a reload restores them.
	$effect(() => {
		if (!restored) return;
		const query = open.paths.map((path) => ['open', path]);
		if (open.paths.length > 1) query.push(['active', open.active]);
		const search = new URLSearchParams(query).toString().replaceAll('%2F', '/');
		if (location.search !== (search && '?' + search))
			void goto(resolve(search ? `/?${search}` : '/'), { replace: true, shallow: true });
	});
</script>

<svelte:head><title>TypstDocs</title></svelte:head>
{#snippet settingsPane()}
	{#if settings && manuscriptShown}
		<DocumentSettings {...settings} />
	{:else}<p>Open a manuscript to change its settings.</p>{/if}
{/snippet}
{#snippet previewPane(tab: number)}
	{#if tab === 1}{@render settingsPane()}{:else if previewing}<PreviewControls
			{...previewing}
		/>{/if}
{/snippet}
{#snippet files()}
	<FileExplorer
		{workspace}
		{explorer}
		onfile={(path: string) => open.open(path)}
		oncreate={(path: string, manuscript: boolean) => open.create(path, manuscript)}
		onmutate={mutate}
		ondownload={browserOnly ? downloadEntry : undefined}
	/>
	{#if browserOnly}
		<BrowserStorage
			onremove={mutate}
			onsave={saveAll}
			onupload={() => {
				void explorer.refresh();
				open.bibVersion += 1;
			}}
		/>
	{/if}
{/snippet}
{#snippet outline()}
	{#if manuscriptShown && sections.length}
		<Outline
			{sections}
			{uses}
			current={section}
			{jump}
			insert={(id: string) => open.editor?.insert('crossReference', id)}
		/>
	{:else if manuscriptShown && outlineDepth.depth !== 'all'}
		<p>Headings of the levels chosen in the Document tab will appear here.</p>
	{:else}
		<p>Section headings will appear here.</p>
	{/if}
{/snippet}
{#snippet fileTabs()}
	<nav
		aria-label="Open files"
		onscroll={() => (splitMenu = undefined)}
		onwheel={(event) => (event.currentTarget.scrollLeft += event.deltaY)}
	>
		{#each open.paths as path (path)}
			<div
				role="presentation"
				class={open.active === path ? 'current' : ''}
				{@attach (tab: HTMLElement) => {
					if (open.active === path) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
				}}
				{...middleClick(() => void open.close(path))}
			>
				<button
					type="button"
					title={path}
					aria-expanded={open.canSplit(path) ? splitMenu?.path === path : undefined}
					onclick={() => open.open(path)}
					oncontextmenu={(event) => void openSplitMenu(event, path)}
					onkeydown={(event) => {
						if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
							void openSplitMenu(event, path);
					}}
				>
					{path.split('/').at(-1)}
				</button>
				<button type="button" aria-label={'Close ' + path} onclick={() => void open.close(path)}>
					×
				</button>
			</div>
		{/each}
	</nav>
{/snippet}
<AppShell
	bind:this={shell}
	{workspace}
	broken={manuscriptShown ? broken.length : 0}
	tabs={open.paths.length ? fileTabs : undefined}
	preview={previewing && manuscriptShown ? previewPane : undefined}
>
	{#snippet metrics()}
		<!-- Screen readers announce new problems. -->
		<span class="problems" aria-live="polite">
			{#if manuscriptShown && broken.length && !previewing}
				<button
					type="button"
					title="Show the broken references"
					onclick={() => shell?.showReferences()}
				>
					{broken.length}
					{broken.length === 1 ? 'broken reference' : 'broken references'}
				</button>
			{/if}
		</span>
		{#if manuscriptShown}
			<span aria-label="Manuscript counts">
				{counts.words}
				{counts.words === 1 ? 'word' : 'words'} ·
				{counts.characters}
				{counts.characters === 1 ? 'character' : 'characters'}{counts.selected ? ' selected' : ''}
			</span>
		{/if}
	{/snippet}
	{#snippet left(tab)}
		{#if tab === 1}{@render outline()}{:else}{@render files()}{/if}
	{/snippet}
	{#snippet right(tab)}
		{#if tab === 2}
			{#if commentary && manuscriptShown}
				<Comments {...commentary} />
			{:else}<p>Open a manuscript to see its comments.</p>{/if}
		{:else if tab === 3}
			{@render settingsPane()}
		{:else if tab === 0}
			<Elements insert={(kind: string) => open.editor?.insert(kind)} />
			{#if !open.active}<p>Element preview</p>{/if}
		{:else if tab === 1 && manuscriptShown}<References
				path={open.current}
				{bibs}
				{broken}
				bibVersion={open.bibVersion}
				{uses}
				{jump}
				insert={(key: string) => open.editor?.insert('citation', key)}
			/>
		{:else}
			<p>Cited works will appear here.</p>
		{/if}
	{/snippet}
	{#if splitMenu}
		<button
			type="button"
			class="split-action"
			bind:this={splitAction}
			style:left={splitMenu.x + 'px'}
			style:top={splitMenu.y + 'px'}
			onclick={() => {
				if (splitMenu && open.paths.includes(splitMenu.path)) {
					open.split = splitMenu.path;
					splitMenu.trigger.focus();
				}
				splitMenu = undefined;
			}}
			onkeydown={(event) => {
				if (event.key !== 'Escape') return;
				event.stopPropagation();
				splitMenu?.trigger.focus();
				splitMenu = undefined;
			}}
			onblur={() => (splitMenu = undefined)}
		>
			{stacked ? 'Split below' : 'Split right'}
		</button>
	{/if}
	<div
		class={['panes', { split: !!open.split, empty: !open.active, stacked }]}
		bind:clientWidth={width}
	>
		{#each open.paths as path (path)}
			<article
				hidden={open.active !== path}
				onfocusin={() => (open.secondary = false)}
				onpointerdown={() => (open.secondary = false)}
			>
				{#if isManuscript(path)}<Manuscript
						{...reports}
						{workspaceId}
						{path}
						active={open.active === path && !open.secondary}
						bibVersion={open.bibVersion}
						bind:this={open.editors[path]}
					/>
				{:else if open.showsImage(path)}<ImagePreview {path} />
				{:else}<SourceEditor
						{path}
						version={open.bibVersion}
						onchange={() => (open.bibVersion += 1)}
						bind:this={open.sources[path]}
					/>{/if}
			</article>
		{/each}
		{#if open.split}<section
				class="second"
				aria-label="Second pane"
				onfocusin={() => (open.secondary = true)}
				onpointerdown={() => (open.secondary = true)}
			>
				<header role="presentation" {...middleClick(() => void open.unsplit())}>
					<span title={open.split}>{open.split}</span>
					<button
						type="button"
						aria-label="Close split"
						title="Close split"
						onclick={() => void open.unsplit()}
					>
						×
					</button>
				</header>
				<article>
					{#if isManuscript(open.split)}<Manuscript
							{...reports}
							{workspaceId}
							path={open.split}
							active={open.secondary}
							bibVersion={open.bibVersion}
							bind:this={open.second}
						/>{:else if open.showsImage(open.split)}<ImagePreview path={open.split} />{/if}
				</article>
			</section>{/if}
	</div>
	{#if deviceFolder.locked || !(open.active || open.split)}<Welcome {saveAll} />{/if}
</AppShell>

<svelte:window
	onclick={() => (splitMenu = undefined)}
	onresize={() => (splitMenu = undefined)}
	ondragover={(event: DragEvent) => {
		// A file dropped beside the page would replace TypstDocs in this tab.
		if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'none';
	}}
/>

<style>
	.panes {
		display: flex;
		flex: 1;
		width: 100%;
		min-height: 0;
	}
	/* Keeps its width, which decides where a split goes. */
	.panes.empty:not(.split) {
		flex: none;
		height: 0;
	}
	.panes article {
		min-width: 0;
	}
	.second {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		border-left: 1px solid var(--line);
	}
	.second header {
		display: flex;
		flex: none;
		align-items: center;
		gap: 8px;
		padding-left: 18px;
		border-bottom: 1px solid var(--line);
		font-size: 12px;
	}
	.second header span {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.second header button {
		flex: none;
		min-width: 40px;
		padding: 5px;
		font-size: 16px;
	}
	.second header button:hover {
		background: var(--hover);
	}
	.stacked {
		flex-direction: column;
	}
	.stacked .second {
		border-top: 2px solid var(--line);
		border-left: 0;
	}
	p {
		color: var(--muted);
		font-size: 13px;
		line-height: 1.65;
		overflow-wrap: anywhere;
	}
	nav,
	nav div {
		display: flex;
		align-items: stretch;
	}
	nav {
		flex: 1;
		min-width: 0;
		align-self: stretch;
		overflow: auto hidden;
		/* A scrollbar would cover the names. The mouse wheel scrolls too. */
		scrollbar-width: none;
		border-left: 1px solid var(--line);
	}
	nav div {
		flex: none;
		border-right: 1px solid var(--line);
		border-bottom: 2px solid transparent;
	}
	nav .current {
		border-bottom-color: var(--accent);
	}
	nav button {
		padding: 0 10px;
		font-size: 13px;
		white-space: nowrap;
		max-width: 220px;
		text-overflow: ellipsis;
		overflow: hidden;
	}
	nav button:hover {
		background: var(--hover);
	}
	.problems {
		margin-left: auto;
	}
	.problems button {
		padding: 3px 6px;
		border-radius: 4px;
		color: var(--danger);
		font-weight: 600;
	}
	.problems button:hover {
		background: var(--danger-soft);
	}
	.split-action {
		position: fixed;
		z-index: 3;
		width: 136px;
		padding: 6px 10px;
		text-align: left;
		font-size: 13px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 5px;
		box-shadow: 0 2px 8px #0002;
	}
	.split-action:hover {
		background: var(--hover);
	}
	article {
		width: 100%;
		flex: 1;
		min-height: 0;
		overflow: auto;
		padding: 0 18px 18px;
	}
</style>
