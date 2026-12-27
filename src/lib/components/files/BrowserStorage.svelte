<script lang="ts">
	import { onMount } from 'svelte';
	import { download } from '#lib/components/editor/download.js';
	import { deviceFolder } from '#lib/browser/folder.svelte.js';
	import { installation } from '#lib/browser/install.svelte.js';
	import { uploadPath } from '#lib/browser/upload.js';
	import { request } from '#lib/request.js';

	let {
		onupload,
		onremove,
		onsave
	}: {
		onupload: () => void;
		onremove: (path: string) => Promise<void>;
		onsave: () => Promise<void>;
	} = $props();
	const versionDate = import.meta.env.VITE_VERSION_DATE as string | undefined;
	let updateProblem = $state('');

	async function update() {
		updateProblem = '';
		try {
			await onsave();
			await installation.update();
		} catch (error) {
			updateProblem = error instanceof Error ? error.message : String(error);
		}
	}
	let files = $state<HTMLInputElement>();
	let folder = $state<HTMLInputElement>();
	let busy = $state(false);
	let problems = $state.raw<string[]>([]);
	let examples = $state.raw<string[]>([]);

	async function change(action: 'choose' | 'leave') {
		busy = true;
		problems = [];
		try {
			await deviceFolder[action](onsave);
		} catch (error) {
			problems = [error instanceof Error ? error.message : String(error)];
		}
		busy = false;
	}

	async function findExamples() {
		const response = await request('/api/examples');
		examples = response.ok ? ((await response.json()) as string[]) : [];
	}
	onMount(() => void findExamples());

	async function removeExamples() {
		busy = true;
		problems = [];
		// The author may have edited them since the button appeared.
		await findExamples();
		if (examples.length && confirm('Move ' + examples.join(', ') + ' to the workspace trash?'))
			for (const path of examples) {
				try {
					await onremove(path);
				} catch (error) {
					problems = [path + ': ' + (error instanceof Error ? error.message : String(error))];
					// The files after the manuscript belong to it.
					break;
				}
			}
		await findExamples();
		busy = false;
		onupload();
	}

	async function upload(input: HTMLInputElement) {
		busy = true;
		problems = [];
		for (const file of [...(input.files ?? [])]) {
			const path = uploadPath(file);
			if (!path) continue;
			const response = await request('/api/upload?path=' + encodeURIComponent(path), {
				method: 'POST',
				body: file
			}).catch((error: unknown) => new Response(String(error), { status: 500 }));
			if (!response.ok) problems = [...problems, path + ': ' + (await response.text())];
		}
		// Lets the author choose the same files again.
		input.value = '';
		busy = false;
		onupload();
	}

	async function backUp() {
		busy = true;
		problems = [];
		const response = await request('/api/backup');
		if (response.ok) download('typstdocs-files.zip', await response.blob());
		else problems = [await response.text()];
		busy = false;
	}
</script>

<section aria-labelledby="stored-files">
	<h3 id="stored-files">Your files</h3>
	{#if deviceFolder.open}
		<p>
			You are editing the files in <strong>{deviceFolder.open.handle.name}</strong> on this device. Other
			apps see your changes.
		</p>
		<button type="button" disabled={busy} onclick={() => void change('choose')}>
			Open another folder
		</button>
		<button type="button" disabled={busy} onclick={() => void change('leave')}>
			Use browser storage
		</button>
	{:else}
		<p>
			<strong>Your files are stored only in this browser.</strong> Clearing its site data deletes
			them, so download a copy of your work. For long-term work, {deviceFolder.supported
				? 'open a folder on this device or '
				: ''}use the
			<a href="https://github.com/yusufozgur/TypstDocs#building" target="_blank" rel="noreferrer">
				local build
			</a>, which keeps your files on your computer.
		</p>
		<button
			type="button"
			disabled={busy || !deviceFolder.supported}
			title={deviceFolder.supported ? undefined : 'Not available in this browser'}
			onclick={() => void change('choose')}
		>
			Open a folder
		</button>
	{/if}
	<button type="button" disabled={busy} onclick={() => files?.click()}>Upload files</button>
	<button type="button" disabled={busy} onclick={() => folder?.click()}>Upload a folder</button>
	{#if !deviceFolder.open}
		<button type="button" disabled={busy} onclick={() => void backUp()}>Download everything</button>
	{/if}
	{#if examples.length && !deviceFolder.open}
		<button type="button" disabled={busy} onclick={() => void removeExamples()}>
			Remove example files
		</button>
	{/if}
	<input
		type="file"
		multiple
		hidden
		aria-label="Files to upload"
		bind:this={files}
		onchange={(event) => void upload(event.currentTarget)}
	/>
	<input
		type="file"
		webkitdirectory
		hidden
		aria-label="Folder to upload"
		bind:this={folder}
		onchange={(event) => void upload(event.currentTarget)}
	/>
	{#each problems as problem (problem)}<p role="alert">{problem}</p>{/each}
</section>

{#if installation.available || installation.offline || installation.progress !== undefined || versionDate}
	<section aria-labelledby="install-app">
		<h3 id="install-app">Install and updates</h3>
		{#if installation.available}
			<p>Install TypstDocs to open it from your home screen or desktop, like other apps.</p>
			<button type="button" onclick={() => void installation.install()}>Install app</button>
		{/if}
		{#if installation.updateReady}
			<p>
				<strong>An update is ready.</strong> It starts when you close every TypstDocs window, or now.
			</p>
			<button type="button" onclick={() => void update()}>Update now</button>
			{#if updateProblem}<p role="alert">{updateProblem}</p>{/if}
		{:else if installation.progress !== undefined}
			<p>
				{installation.updating ? 'Downloading update…' : 'Downloading for offline use…'}
				{installation.progress}%
			</p>
			<progress max="100" value={installation.progress} aria-label="Download"></progress>
		{/if}
		{#if installation.offline}<p>TypstDocs is ready to use offline.</p>{/if}
		{#if versionDate}
			<p>
				Version of {new Date(versionDate).toLocaleString(undefined, {
					dateStyle: 'medium',
					timeStyle: 'short'
				})}
			</p>
		{/if}
	</section>
{/if}

<style>
	section {
		display: grid;
		gap: 6px;
		margin-top: 28px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
		font-size: 12px;
	}
	h3 {
		font-size: 13px;
		font-weight: 600;
	}
	p {
		margin-bottom: 4px;
		line-height: 1.5;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	strong {
		font-weight: 600;
		color: var(--accent);
	}
	progress {
		width: 100%;
		height: 5px;
		appearance: none;
		border: 0;
		border-radius: 3px;
		overflow: hidden;
		background: var(--selected);
	}
	progress::-webkit-progress-bar {
		background: var(--selected);
	}
	progress::-webkit-progress-value {
		background: var(--accent);
	}
	progress::-moz-progress-bar {
		background: var(--accent);
	}
	a {
		color: var(--accent);
		text-decoration: underline;
	}
	button {
		padding: 6px 9px;
		border: 1px solid var(--line);
		border-radius: 5px;
		background: var(--panel);
		color: var(--accent);
	}
	button:hover:not(:disabled) {
		background: var(--selected);
	}
	button:disabled {
		opacity: 0.55;
	}
</style>
