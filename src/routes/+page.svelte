<script lang="ts">
	import References from '#lib/components/editor/References.svelte';
	import { blocks } from '#lib/document/academic.js';
	import FileExplorer from '#lib/components/files/FileExplorer.svelte';
	import { Explorer } from '#lib/components/files/explorer.svelte.js';
	import AppShell from '#lib/components/shell/AppShell.svelte';
	import type { PageProps } from './$types';
	let { data }: Pick<PageProps, 'data'> = $props();
	const explorer = new Explorer();
	import { imageFile } from '#lib/document/panels.js';
	import { dragElement } from '#lib/components/editor/drop-cursor.js';
	import { formatNumber, headingNumbers } from '#lib/components/editor/heading-numbers.svelte.js';
	import Icon from '#lib/components/editor/Icon.svelte';
	import type { IconName } from '#lib/components/editor/icons.js';
	import Comments from '#lib/components/editor/Comments.svelte';
	import type { Counts } from '#lib/components/editor/counts.js';
	import UsedIn from '#lib/components/editor/UsedIn.svelte';
	import type { Use, Section } from '#lib/components/editor/extensions.js';
	let sections = $state<Section[]>([]);
	let uses = $state.raw<Record<string, Use[]>>({});
	let counts = $state.raw<Counts>({ words: 0, characters: 0, selected: false });
	let commentary = $state.raw<ComponentProps<typeof Comments>>();
	let settings = $state.raw<ComponentProps<typeof DocumentSettings>>();
	let previewing = $state.raw<ComponentProps<typeof PreviewControls>>();
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, tick, type ComponentProps } from 'svelte';
	import DocumentSettings from '#lib/components/editor/DocumentSettings.svelte';
	import PreviewControls from '#lib/components/editor/PreviewControls.svelte';
	import Manuscript from '#lib/components/editor/Manuscript.svelte';
	import ImagePreview from '#lib/components/files/ImagePreview.svelte';
	import SourceEditor from '#lib/components/files/SourceEditor.svelte';
	import BrowserStorage from '#lib/components/files/BrowserStorage.svelte';
	import { deviceFolder } from '#lib/browser/folder.svelte.js';
	import { browserOnly, request } from '#lib/request.js';
	import type { WorkspaceEntry } from '#lib/server/workspace.js';
	import { download } from '#lib/components/editor/download.js';
	import { requestFile } from '#lib/components/files/api.js';
	import { requestDocument } from '#lib/components/editor/api.js';
	import { relocate } from '#lib/document/relocate.js';
	import { dirname } from '#lib/paths.js';
	let paths = $state<string[]>([]);
	let active = $state('');
	let split = $state('');
	let width = $state(0);
	// Two panes need this much room beside each other, which a phone has only when held sideways.
	const stacked = $derived(width < 560);
	let secondary = $state(false);
	let bibs = $state.raw<string[]>([]);
	let broken = $state.raw<Use[]>([]);
	let bibVersion = $state(0);
	let sourceImages = $state<string[]>([]);
	let moving = '';
	let splitMenu = $state<{ path: string; x: number; y: number; trigger: HTMLButtonElement }>();
	let splitAction = $state<HTMLButtonElement>();
	const elements = Object.entries({
		title: 'Title',
		h1: 'Heading 1',
		h2: 'Heading 2',
		h3: 'Heading 3',
		paragraph: 'Paragraph',
		...blocks,
		footnote: 'Footnote'
	}) as [IconName, string][];
	let second = $state.raw<EditorHandle>();
	function dragReference(event: DragEvent & { currentTarget: HTMLElement }, id: string) {
		event.dataTransfer?.setData('application/x-typstdocs-ref', id);
		// Dragging the arrow shows its entry under the pointer, as dragging the entry does.
		const entry = event.currentTarget.previousElementSibling;
		if (!entry) return;
		event.dataTransfer?.setDragImage(entry, 12, entry.clientHeight / 2);
	}
	let shell = $state.raw<{ reveal: () => void }>();
	function jump(position: number) {
		(secondary ? second : editors[active])?.jump(position);
		shell?.reveal();
	}
	async function unsplit(prepared = false) {
		if (!prepared && second && !(await second.close())) return false;
		split = '';
		secondary = false;
		return true;
	}
	type EditorHandle = {
		insert: (name: string, value?: string) => void;
		close: () => Promise<boolean>;
		save: () => Promise<boolean>;
		prepareMove: () => Promise<boolean>;
		jump: (position: number) => void;
	};
	let editors: Record<string, EditorHandle | undefined> = Object.create(null) as Record<
		string,
		EditorHandle | undefined
	>;
	type SourceHandle = { close: () => boolean; save: () => Promise<boolean> };
	let sources: Record<string, SourceHandle | undefined> = Object.create(null) as Record<
		string,
		SourceHandle | undefined
	>;
	function isImage(path: string) {
		return imageFile.test(path);
	}
	function canSplit(path: string) {
		return !split && (path.endsWith('.typdoc') || (isImage(path) && !sourceImages.includes(path)));
	}
	async function openSplitMenu(event: MouseEvent | KeyboardEvent, path: string) {
		if (!canSplit(path)) return;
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
	function openFile(path: string, asSource = false) {
		if (moving && (path === moving || path.startsWith(moving + '/'))) return;
		if (asSource && isImage(path) && !sourceImages.includes(path)) sourceImages.push(path);
		if (!paths.includes(path)) paths.push(path);
		active = path;
		secondary = false;
		explorer.selected = path;
	}
	async function close(path: string, prepared = false) {
		if (!prepared && editors[path] && !(await editors[path].close())) return;
		if (!prepared && sources[path] && !sources[path].close()) return;
		const index = paths.indexOf(path);
		paths = paths.filter((p) => p !== path);
		if (active === path) {
			active = paths[index] ?? paths.at(-1) ?? '';
			explorer.selected = active || null;
		}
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
	async function saveAll() {
		for (const path of paths) {
			const file = editors[path] ?? sources[path];
			if (file && !(await file.save())) throw new Error('Save or close ' + path + ' first.');
		}
		if (second && !(await second.save())) throw new Error('Save or close ' + split + ' first.');
	}
	async function downloadEntry(path: string) {
		for (const file of paths.filter((file) => file === path || file.startsWith(path + '/'))) {
			const editor = editors[file] ?? sources[file];
			if (editor && !(await editor.save())) throw new Error('Save or close ' + file + ' first.');
		}
		const response = await request('/api/download?path=' + encodeURIComponent(path));
		if (!response.ok) throw new Error(await response.text());
		const archive = response.headers.get('Content-Type') === 'application/zip';
		download(path.split('/').at(-1)! + (archive ? '.zip' : ''), await response.blob());
	}
	async function create(path: string, manuscript: boolean) {
		if (manuscript) await requestDocument('create', path);
		else await requestFile('create', path);
		openFile(path, !manuscript);
	}

	// Points a moved manuscript at the images and BibTeX files that it used before.
	async function relocateManuscript(from: string, to: string) {
		try {
			const { document, revision, token } = await requestDocument('edit', to);
			try {
				if (relocate(document, from, to))
					await requestDocument('save', to, { document, revision, token });
			} finally {
				await requestDocument('close', to, { token });
			}
		} catch (error) {
			throw new Error(
				'The manuscript moved, but its images and BibTeX files must be chosen again.',
				{
					cause: error
				}
			);
		}
	}

	async function mutate(path: string, name?: string, folder = dirname(path)) {
		const contains = (file: string) => file === path || file.startsWith(path + '/');
		const originalActive = active;
		const originalSplit = split;
		const closed: string[] = [];
		let closedSplit = false;
		let moved = false;
		const destination = name === undefined ? path : (folder === '.' ? '' : folder + '/') + name;
		moving = path;
		try {
			for (const file of paths.filter(contains)) {
				if (sources[file] && !(await sources[file].save()))
					throw new Error('Save or close the source editor before changing this entry.');
			}
			if (split && contains(split)) {
				if (second && !(await second.prepareMove()))
					throw new Error('Save pending manuscript and BibTeX edits before changing this entry.');
				await unsplit(true);
				closedSplit = true;
			}
			for (const file of paths.filter(contains)) {
				if (editors[file] && !(await editors[file].prepareMove()))
					throw new Error('Save pending manuscript and BibTeX edits before changing this entry.');
				await close(file, true);
				closed.push(file);
			}
			await requestFile(name === undefined ? 'delete' : 'rename', path, { name, folder });
			moved = true;
			if (path.endsWith('.typdoc') && folder !== dirname(path))
				await relocateManuscript(path, destination);
			bibVersion += 1;
		} finally {
			moving = '';
			await tick();
			if (!moved || name !== undefined) {
				const updated = (file: string) =>
					moved && contains(file) ? destination + file.slice(path.length) : file;
				for (const file of closed) openFile(updated(file), sourceImages.includes(file));
				if (closedSplit && !sourceImages.includes(updated(originalSplit)))
					split = updated(originalSplit);
				if (paths.includes(updated(originalActive))) openFile(updated(originalActive));
			}
			if (moved) sourceImages = sourceImages.filter((file) => !contains(file));
		}
	}
	type OpenFiles = { paths: string[]; active: string };
	const workspaceId = $derived(deviceFolder.open?.id ?? data.workspaceId);
	const workspace = $derived(
		(deviceFolder.open ?? deviceFolder.locked)?.handle.name ?? data.workspace
	);
	const openKey = $derived('typstdocs.open.' + workspaceId);
	let restored = $state(false);
	function lastOpen(): OpenFiles | undefined {
		try {
			const saved = JSON.parse(localStorage.getItem(openKey) ?? 'null') as OpenFiles | null;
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
	async function reopen(last: OpenFiles) {
		const found = await Promise.all(last.paths.map((path) => exists(path).catch(() => false)));
		if (paths.length) return;
		const files = last.paths.filter((_, i) => found[i]);
		for (const file of files) openFile(file);
		if (files.includes(last.active)) openFile(last.active);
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
				for (const file of files.length || !document ? files : [document]) openFile(file);
				if (files.includes(current)) openFile(current);
				if (paths.length) return;
			}
			// In the browser version, the document is only the example for the first visit.
			const example = browserOnly && document && !deviceFolder.open ? [document] : [];
			await reopen(lastOpen() ?? { paths: example, active: '' });
		};
		void start().finally(() => (restored = true));
	});
	$effect(() => {
		if (!restored) return;
		const value = JSON.stringify({ paths, active });
		try {
			localStorage.setItem(openKey, value);
		} catch {
			/* The address still keeps them during a reload. */
		}
	});
	// Keep open files in the address so a reload restores them.
	$effect(() => {
		if (!restored) return;
		const query = paths.map((path) => ['open', path]);
		if (paths.length > 1) query.push(['active', active]);
		const search = new URLSearchParams(query).toString().replaceAll('%2F', '/');
		if (location.search !== (search && '?' + search))
			void goto(resolve(search ? `/?${search}` : '/'), { replace: true, shallow: true });
	});
</script>

<svelte:head><title>TypstDocs</title></svelte:head>
{#snippet settingsPane()}
	{#if settings && (secondary ? split : active).endsWith('.typdoc')}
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
		onfile={openFile}
		oncreate={create}
		onmutate={mutate}
		ondownload={browserOnly ? downloadEntry : undefined}
	/>
	{#if browserOnly}
		<BrowserStorage
			onremove={mutate}
			onsave={saveAll}
			onupload={() => {
				void explorer.refresh();
				bibVersion += 1;
			}}
		/>
	{/if}
{/snippet}
{#snippet outline()}
	{#if (secondary ? split : active).endsWith('.typdoc') && sections.length}
		{#each sections as section (section.id || section.position)}
			<div style:padding-left={(section.level - 1) * 10 + 'px'}>
				<UsedIn name={section.title} uses={uses[section.id]} {jump}>
					<button
						type="button"
						class="outline-target py-2 text-left hover:underline"
						draggable={!!section.id}
						ondragstart={(event) => dragReference(event, section.id)}
						onclick={() => jump(section.position)}
					>
						{#if section.detail !== undefined}
							<span class="outline-label">{section.title}</span>
							{section.detail}
						{:else}
							{formatNumber(section.counts ?? [], headingNumbers.style)}
							{section.title}
						{/if}
					</button>
					{#if section.id}
						<button
							type="button"
							class="insert-reference"
							title={'Insert reference to ' + section.title + ' (click or drag)'}
							draggable="true"
							ondragstart={(event) => dragReference(event, section.id)}
							aria-label={'Insert reference to ' + section.title}
							onclick={() =>
								(secondary ? second : editors[active])?.insert('crossReference', section.id)}
						>
							↗
						</button>
					{/if}
				</UsedIn>
			</div>
		{/each}
	{:else}
		<p>Section headings will appear here.</p>
	{/if}
{/snippet}
<AppShell
	bind:this={shell}
	{workspace}
	preview={previewing && (secondary ? split : active).endsWith('.typdoc') ? previewPane : undefined}
>
	{#snippet metrics()}
		{#if (secondary ? split : active).endsWith('.typdoc')}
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
			{#if commentary && (secondary ? split : active).endsWith('.typdoc')}
				<Comments {...commentary} />
			{:else}<p>Open a manuscript to see its comments.</p>{/if}
		{:else if tab === 3}
			{@render settingsPane()}
		{:else if tab === 0}
			<div class="samples">
				{#each elements as [kind, label] (kind)}<button
						type="button"
						class="flex items-center gap-2.5 text-left hover:underline"
						draggable="true"
						ondragstart={(event) => dragElement(event, kind)}
						onclick={() => (secondary ? second : editors[active])?.insert(kind)}
					>
						<Icon name={kind} />
						{#if kind === 'title'}<strong class="title-sample">{label}</strong>
						{:else if kind === 'h1'}<strong>
								{label}
							</strong>{:else if kind === 'h2' || kind === 'h3'}<b>
								{label}
							</b>{:else}{label}{/if}
					</button>{/each}
			</div>
			{#if !active}<p>Element preview</p>{/if}
		{:else if tab === 1 && (secondary ? split : active).endsWith('.typdoc')}<References
				path={secondary ? split : active}
				{bibs}
				{broken}
				{bibVersion}
				{uses}
				{jump}
				insert={(key: string) => (secondary ? second : editors[active])?.insert('citation', key)}
			/>
		{:else}
			<p>Cited works will appear here.</p>
		{/if}
	{/snippet}
	{#if paths.length || split}
		<nav aria-label="Open files" onscroll={() => (splitMenu = undefined)}>
			{#each paths as path (path)}
				<div
					role="presentation"
					class={active === path ? 'current' : ''}
					{...middleClick(() => void close(path))}
				>
					<button
						type="button"
						title={path}
						aria-expanded={canSplit(path) ? splitMenu?.path === path : undefined}
						onclick={() => openFile(path)}
						oncontextmenu={(event) => void openSplitMenu(event, path)}
						onkeydown={(event) => {
							if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
								void openSplitMenu(event, path);
						}}
					>
						{path.split('/').at(-1)}
					</button>
					<button type="button" aria-label={'Close ' + path} onclick={() => void close(path)}>
						×
					</button>
				</div>
			{/each}
		</nav>
	{/if}
	{#if splitMenu}
		<button
			type="button"
			class="split-action"
			bind:this={splitAction}
			style:left={splitMenu.x + 'px'}
			style:top={splitMenu.y + 'px'}
			onclick={() => {
				if (splitMenu && paths.includes(splitMenu.path)) {
					split = splitMenu.path;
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
	<div class={['panes', { split: !!split, empty: !active, stacked }]} bind:clientWidth={width}>
		{#each paths as path (path)}
			<article
				hidden={active !== path}
				onfocusin={() => (secondary = false)}
				onpointerdown={() => (secondary = false)}
			>
				{#if path.endsWith('.typdoc')}<Manuscript
						{workspaceId}
						active={active === path && !secondary}
						{bibVersion}
						onrefs={(value: string[], invalid: Use[]) => ([bibs, broken] = [value, invalid])}
						onbibchange={() => (bibVersion += 1)}
						onfileschange={() => explorer.refresh()}
						onoutline={(items: Section[], cited: Record<string, Use[]>) =>
							([sections, uses] = [items, cited])}
						oncounts={(value: Counts) => (counts = value)}
						onpreview={(value?: typeof previewing) => (previewing = value)}
						onsettings={(value: typeof settings) => (settings = value)}
						oncomments={(value: typeof commentary) => (commentary = value)}
						{path}
						bind:this={editors[path]}
					/>
				{:else if isImage(path) && !sourceImages.includes(path)}<ImagePreview {path} />
				{:else}<SourceEditor
						{path}
						onchange={() => (bibVersion += 1)}
						bind:this={sources[path]}
					/>{/if}
			</article>
		{/each}
		{#if split}<section
				class="second"
				aria-label="Second pane"
				onfocusin={() => (secondary = true)}
				onpointerdown={() => (secondary = true)}
			>
				<header role="presentation" {...middleClick(() => void unsplit())}>
					<span title={split}>{split}</span>
					<button
						type="button"
						aria-label="Close split"
						title="Close split"
						onclick={() => void unsplit()}
					>
						×
					</button>
				</header>
				<article>
					{#if split.endsWith('.typdoc')}<Manuscript
							{workspaceId}
							path={split}
							active={secondary}
							onoutline={(items: Section[], cited: Record<string, Use[]>) =>
								([sections, uses] = [items, cited])}
							oncounts={(value: Counts) => (counts = value)}
							onpreview={(value?: typeof previewing) => (previewing = value)}
							onsettings={(value: typeof settings) => (settings = value)}
							oncomments={(value: typeof commentary) => (commentary = value)}
							{bibVersion}
							onrefs={(value: string[], invalid: Use[]) => ([bibs, broken] = [value, invalid])}
							onbibchange={() => (bibVersion += 1)}
							onfileschange={() => explorer.refresh()}
							bind:this={second}
						/>{:else if isImage(split)}<ImagePreview path={split} />{/if}
				</article>
			</section>{/if}
	</div>
	{#if deviceFolder.locked}
		<section class="welcome">
			<h2>Continue in “{deviceFolder.locked.handle.name}”</h2>
			<p>Your browser asks you to allow access to the folder again.</p>
			<div class="access">
				<button type="button" onclick={() => void deviceFolder.unlock()}>Open the folder</button>
				<button type="button" onclick={() => void deviceFolder.leave(saveAll)}>
					Use browser storage
				</button>
			</div>
		</section>
	{:else if !active && !split}
		<section class="welcome">
			<svg width="184" height="126" viewBox="0 0 184 126" fill="none" aria-hidden="true">
				<ellipse cx="92" cy="109" rx="79" ry="6" fill="var(--hover)" />
				<g stroke="#666" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
					<path
						fill="#e4e4e4"
						d="M20 57Q56 52 92 68Q126 52 164 57L172 104Q133 100 92 111Q55 100 12 104Z"
					/>
					<path
						fill="#fff"
						d="M26 49Q62 44 92 64Q120 45 158 49L165 98Q122 94 92 108Q59 94 19 98Z"
					/>
					<path
						d="M92 64V108M33 61Q56 59 80 71M32 69Q57 68 80 79M31 77Q57 76 69 83M104 71Q124 60 149 61M104 79Q126 68 150 69M104 87Q123 77 138 77"
						stroke="#aaa"
					/>
					<path fill="#929292" d="M125 58L128 106L134 100L140 105L136 55Z" />
					<path
						d="M90 49Q88 24 114 13Q113 33 91 39M90 45Q86 24 67 25Q70 43 90 45M91 39L105 23M90 45L78 33"
					/>
					<path d="M49 31v10m-5-5h10M135 27v8m-4-4h8" stroke="#b88a47" />
				</g>
			</svg>
			<h2>No manuscript open</h2>
			<p>In Files, hover over a folder, right-click it and choose New manuscript.</p>
		</section>
	{/if}
</AppShell>

<svelte:window onclick={() => (splitMenu = undefined)} onresize={() => (splitMenu = undefined)} />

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
	.welcome {
		width: min(100%, 740px);
		flex: 1;
		background: var(--panel);
		border: 1px solid var(--line);
		box-shadow: 0 2px 5px #00000007;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-direction: column;
		text-align: center;
		padding: 24px;
		overflow-wrap: anywhere;
	}
	.access {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
		margin-top: 14px;
	}
	.access button {
		padding: 7px 12px;
		border: 1px solid var(--line);
		border-radius: 5px;
	}
	.access button:hover {
		background: var(--hover);
	}
	h2,
	.samples {
		font-family: var(--serif);
	}
	h2 {
		font-size: clamp(23px, 2.3vw, 32px);
		margin: 18px 0 6px;
		letter-spacing: -0.65px;
	}
	p {
		color: var(--muted);
		font-size: 13px;
		line-height: 1.65;
		overflow-wrap: anywhere;
	}
	.outline-target {
		flex: 1;
		overflow-wrap: anywhere;
	}
	.outline-label {
		color: var(--muted);
		font-size: 12px;
		font-weight: 600;
	}
	.insert-reference {
		padding: 4px;
		border-radius: 4px;
		color: var(--muted);
	}
	/* The entry looks the same in the drag image as when it is dragged itself. */
	.outline-target:has(+ .insert-reference:active) {
		text-decoration: underline;
	}
	.insert-reference:hover {
		background: var(--hover);
	}
	.samples {
		display: grid;
		gap: 12px;
		margin-bottom: 16px;
		font-size: 16px;
	}
	strong {
		font-size: 24px;
	}
	.title-sample {
		font-size: 28px;
	}
	b {
		font-size: 20px;
	}
	nav,
	nav div {
		display: flex;
		align-items: center;
	}
	nav {
		background: var(--panel);
		width: 100%;
		border-bottom: 1px solid var(--line);
		overflow: auto;
		flex: none;
		/* Lines up with the tabs of the sidebars. */
		min-height: 45px;
		align-items: stretch;
	}
	nav div {
		border-right: 1px solid var(--line);
		border-bottom: 2px solid transparent;
	}
	nav .current {
		border-bottom-color: var(--accent);
	}
	nav button {
		padding: 10px;
		font-size: 13px;
		white-space: nowrap;
		max-width: 220px;
		text-overflow: ellipsis;
		overflow: hidden;
	}
	nav button:hover {
		background: var(--hover);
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
	.welcome {
		margin: 24px 0;
	}
</style>
