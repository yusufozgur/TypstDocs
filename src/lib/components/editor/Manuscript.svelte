<script lang="ts">
	import { onMount } from 'svelte';
	import { Editor } from '@tiptap/core';
	import type { Level } from '@tiptap/extension-heading';
	import { undo, redo } from '@tiptap/pm/history';
	import { documentExtensions } from '#lib/document/content.js';
	import type { TypDoc } from '#lib/document/schema.js';
	import { requestDocument, type Snapshot } from './api.js';
	import { editing, type Section } from './extensions.js';

	let {
		workspaceId,
		path,
		active,
		onoutline
	}: {
		workspaceId: string;
		path: string;
		active: boolean;
		onoutline: (sections: Section[]) => void;
	} = $props();
	let host: HTMLDivElement;
	let preview = $state(false);
	let pdf = $state.raw<Blob>();
	let pdfUrl = $state('');
	let buildError = $state('');
	let busy = $state(false);
	let generation = 0;
	let scroll = 0;
	async function publish(format: 'pdf' | 'typ' | 'html') {
		const id = ++generation;
		busy = true;
		buildError = '';
		try {
			const response = await fetch('/api/publish?format=' + format, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(contents())
			});
			if (!response.ok) throw new Error(await response.text());
			const blob = await response.blob();
			if (id !== generation || disposed) return;
			if (format === 'pdf') {
				URL.revokeObjectURL(pdfUrl);
				pdf = blob;
				pdfUrl = URL.createObjectURL(blob);
			} else
				download(
					path
						.split('/')
						.at(-1)!
						.replace(/typdoc$/, format),
					blob
				);
		} catch (error) {
			if (id === generation) buildError = String(error);
		} finally {
			if (id === generation) busy = false;
		}
	}
	function togglePreview() {
		const article = host.closest('article');
		if (preview) {
			generation++;
			busy = false;
			preview = false;
			requestAnimationFrame(() => {
				if (article) article.scrollTop = scroll;
			});
		} else {
			scroll = article?.scrollTop ?? 0;
			if (article) article.scrollTop = 0;
			preview = true;
			pdf = undefined;
			URL.revokeObjectURL(pdfUrl);
			pdfUrl = '';
			void publish('pdf');
		}
	}
	import { changeDraft, drafts, download, type Draft } from './drafts.js';
	let draftId = '';
	let available = $state.raw<Draft[]>([]);
	let storageError = $state(false);
	let debounce: ReturnType<typeof setTimeout>;
	let periodic: ReturnType<typeof setTimeout> | undefined;
	let draftTimer: ReturnType<typeof setTimeout>;
	function storageFailed() {
		storageError = true;
	}
	function backup() {
		if (!dirty || !editor) return;
		void changeDraft(draftId, {
			id: draftId,
			file: workspaceId + '/' + path,
			document: contents(),
			revision: snapshot.revision,
			time: Date.now()
		}).catch(storageFailed);
	}
	function timersOff() {
		clearTimeout(debounce);
		clearTimeout(periodic);
		clearTimeout(draftTimer);
		periodic = undefined;
	}
	function schedule() {
		clearTimeout(debounce);
		clearTimeout(draftTimer);
		draftTimer = setTimeout(backup, 100);
		debounce = setTimeout(() => void save(), 600);
		periodic ??= setTimeout(() => void save(), 3000);
	}
	function downloadCopy(doc: TypDoc) {
		download(
			'recovered-' + path.split('/').at(-1),
			new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' })
		);
	}
	function restore(draft: Draft) {
		if (!editor || !token || dirty || snapshot.revision !== draft.revision) return;
		title = draft.document.metadata.title;
		editor.commands.setContent(draft.document.content);
		changed();
		available = available.filter((d) => d.id !== draft.id);
		draftId = draft.id;
	}
	let editor = $state.raw<Editor>();
	let token = $state('');
	let title = $state('');
	let status = $state('Opening…');
	let problem = $state('');
	let sections = $state<Section[]>([]);
	let words = $state(0);
	let format = $state('0');
	let marks = $state<string[]>([]);
	let dirty = $state(false);
	let version = 0;
	let snapshot = $state.raw<Snapshot>()!;
	let disposed = false;
	let saving: Promise<void> | undefined;
	let loading = $state(false);
	const styles = [
		['bold', 'B'],
		['italic', 'I'],
		['superscript', 'x²'],
		['subscript', 'x₂']
	] as const;
	function selection(e: Editor) {
		format = String(e.getAttributes('heading').level ?? 0);
		marks = styles.map(([mark]) => mark).filter((mark) => e.isActive(mark));
	}
	function describe(e: Editor) {
		const next: Section[] = [];
		e.state.doc.descendants((node, pos) => {
			if (node.type.name === 'heading')
				next.push({
					id: node.attrs.id as string,
					level: node.attrs.level as number,
					title: node.textContent || 'Untitled section',
					position: pos + 1
				});
		});
		sections = next;
		words = e.getText().match(/\S+/gu)?.length ?? 0;
	}
	$effect(() => {
		if (active) onoutline(sections);
	});
	export function jump(pos: number) {
		editor?.chain().focus().setTextSelection(pos).scrollIntoView().run();
	}
	function changed() {
		version++;
		schedule();
		dirty = true;
		status = 'Unsaved';
	}
	function contents(): TypDoc {
		return {
			...snapshot.document,
			metadata: { ...snapshot.document.metadata, title },
			content: editor!.getJSON() as TypDoc['content']
		};
	}
	function lost() {
		token = '';
		editor?.setEditable(false, false);
		status = 'Read-only';
	}
	async function begin(takeover = false) {
		if (loading || dirty) return;
		loading = true;
		try {
			const result = await requestDocument(takeover ? 'takeover' : 'edit', path);
			if (disposed) {
				if (result.token) await requestDocument('close', path, { token: result.token });
				return;
			}
			if (takeover && !result.token) {
				problem = 'Another server is editing this manuscript.';
				return;
			}
			snapshot = result;
			token = result.token ?? '';
			title = result.document.metadata.title;
			editor?.destroy();
			editor = new Editor({
				element: host,
				extensions: [...documentExtensions, editing],
				content: result.document.content,
				editable: !!token,
				editorProps: {
					attributes: { role: 'textbox', 'aria-label': 'Manuscript body', 'aria-multiline': 'true' }
				},
				onTransaction: ({ editor: e }) => selection(e),
				onUpdate: ({ editor: e }) => {
					describe(e);
					changed();
				}
			});
			describe(editor);
			status = token ? 'Saved' : 'Read-only';
			problem = '';
		} catch (error) {
			problem = String(error);
			status = 'Unavailable';
		} finally {
			loading = false;
		}
	}
	async function write() {
		while (dirty && token) {
			const submitted = version;
			status = 'Saving…';
			try {
				const result = await requestDocument<{ revision: string }>('save', path, {
					token,
					revision: snapshot.revision,
					document: contents()
				});
				snapshot = { ...snapshot, revision: result.revision };
				dirty = version !== submitted;
				if (!dirty) void changeDraft(draftId).catch(storageFailed);
				status = 'Saved';
				problem = '';
			} catch (error) {
				problem = String(error);
				status = 'Save failed';
				if (problem.includes('permission expired')) lost();
				break;
			}
		}
	}
	async function save() {
		timersOff();
		backup();
		saving ??= write().finally(() => {
			saving = undefined;
		});
		await saving;
	}
	async function release() {
		const current = token;
		if (!current) return;
		lost();
		await requestDocument('close', path, { token: current }).catch(() => {});
	}
	export async function close() {
		if (loading) return false;
		await save();
		if (
			dirty &&
			!confirm('Close without saving to disk? Download a copy first to keep your edits.')
		)
			return false;
		disposed = true;
		await release();
		return true;
	}
	async function heartbeat() {
		if (!token) return;
		const current = token;
		try {
			await requestDocument('renew', path, { token: current });
		} catch (error) {
			if (current === token && String(error).includes('expired')) lost();
		}
	}
	onMount(() => {
		void begin();
		draftId = crypto.randomUUID();
		void drafts(workspaceId + '/' + path)
			.then((items) => (available = items))
			.catch(storageFailed);
		const timer = setInterval(() => void heartbeat(), 10000);
		return () => {
			disposed = true;
			clearInterval(timer);
			URL.revokeObjectURL(pdfUrl);
			timersOff();
			editor?.destroy();
			void release();
		};
	});
	function shortcut(event: KeyboardEvent) {
		if (active && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
			event.preventDefault();
			void save();
		}
	}
</script>

<svelte:window
	onkeydown={shortcut}
	onbeforeunload={(event: BeforeUnloadEvent) => {
		if (dirty) event.preventDefault();
	}}
	onpagehide={() => {
		backup();
		void release();
	}}
/>
{#if storageError}<p role="alert">Browser draft storage unavailable. Save before leaving.</p>{/if}
{#each available as draft (draft.id)}<p role="alert">
		Local draft · {new Date(draft.time).toLocaleString()}
		<button type="button" onclick={() => downloadCopy(draft.document)}>
			Download draft
		</button>{#if token && !dirty && draft.revision === snapshot.revision}<button
				type="button"
				onclick={() => restore(draft)}
			>
				Restore draft
			</button>{/if}
	</p>{/each}
{#if dirty && (problem || !token)}<button type="button" onclick={() => downloadCopy(contents())}>
		Download unsaved copy
	</button>{/if}
<div class="tools">
	{#if editor && !preview}
		<fieldset disabled={!token}>
			<select
				aria-label="Block style"
				value={format}
				onchange={(event) => {
					const level = Number(event.currentTarget.value);
					if (level)
						editor
							?.chain()
							.focus()
							.setHeading({ level: level as Level })
							.run();
					else editor?.chain().focus().setParagraph().run();
				}}
			>
				<option value="0">Paragraph</option>
				{#each [1, 2, 3, 4, 5, 6] as n (n)}<option value={String(n)}>Heading {n}</option>{/each}
			</select>
			{#each styles as [mark, label] (mark)}
				<button
					type="button"
					aria-label={mark}
					title={mark}
					aria-pressed={marks.includes(mark)}
					onclick={() => editor?.chain().focus().toggleMark(mark).run()}
				>
					{label}
				</button>
			{/each}
			<button
				type="button"
				title="Undo"
				aria-label="Undo"
				onclick={() => {
					if (editor) undo(editor.state, editor.view.dispatch);
				}}
			>
				↶
			</button>
			<button
				type="button"
				title="Redo"
				aria-label="Redo"
				onclick={() => {
					if (editor) redo(editor.state, editor.view.dispatch);
				}}
			>
				↷
			</button>
		</fieldset>
	{/if}
	<span role="status">{status}</span>
	{#if editor}
		<button type="button" onclick={togglePreview}>{preview ? 'Write' : 'Preview'}</button>
		{#if preview}
			<select
				aria-label="Template"
				disabled={!token}
				value={snapshot.document.publication.template}
				onchange={(event) => {
					snapshot.document.publication.template = event.currentTarget.value;
					changed();
					void publish('pdf');
				}}
			>
				<option value="default">Default</option><option value="preprint">Preprint</option>
			</select>
			<button
				type="button"
				disabled={!pdf || busy || !!buildError}
				onclick={() => {
					if (pdf)
						download(
							path
								.split('/')
								.at(-1)!
								.replace(/typdoc$/, 'pdf'),
							pdf
						);
				}}
			>
				Download PDF
			</button>
			<button type="button" disabled={busy} onclick={() => void publish('typ')}>Typst</button>
			<button type="button" disabled={busy} onclick={() => void publish('html')}>HTML</button>
		{/if}
	{/if}
	{#if token}<button type="button" onclick={() => void save()}>Save</button>
	{:else if editor && !dirty}<button type="button" onclick={() => void begin(true)}>
			Take control
		</button>{/if}
</div>
{#if problem}<p role="alert">{problem}</p>{/if}
{#if preview}
	{#if busy}<p>Typesetting…</p>{/if}
	{#if buildError}<p role="alert">{buildError} {pdfUrl ? 'Showing previous build.' : ''}</p>{/if}
	{#if pdfUrl}<iframe
			title="PDF preview"
			src={pdfUrl}
			style="width:100%;height:calc(100% - 80px);border:0"
		></iframe>{/if}
{/if}
<div class="sheet" hidden={!editor || preview}>
	<input
		aria-label="Manuscript title"
		placeholder="Untitled manuscript"
		bind:value={title}
		oninput={changed}
		readonly={!token}
	/>
	<div bind:this={host}></div>
	<small>{words} {words === 1 ? 'word' : 'words'}</small>
</div>

<style>
	.tools,
	fieldset {
		display: flex;
		align-items: center;
		gap: 3px;
		flex-wrap: wrap;
	}
	.tools {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: 6px 8px;
		background: #f8fbff;
		border: 1px solid var(--line);
		font-size: 13px;
		margin: 0 -18px 18px;
	}
	button,
	select {
		padding: 5px 9px;
		border-radius: 4px;
	}
	button:hover,
	button[aria-pressed='true'] {
		background: #d8edff;
		color: var(--accent);
	}
	button[aria-label='bold'] {
		font-weight: bold;
	}
	button[aria-label='italic'] {
		font-style: italic;
	}
	span,
	small {
		color: var(--muted);
		font-size: 12px;
		margin-left: auto;
	}
	.sheet {
		max-width: 740px;
		margin: auto;
		background: white;
		border: 1px solid var(--line);
		padding: clamp(20px, 5vw, 72px);
		min-height: calc(100% - 65px);
	}
	input {
		width: 100%;
		font:
			bold 30px Georgia,
			serif;
		margin-bottom: 24px;
	}
	input:focus {
		outline: none;
		border-bottom: 1px solid #8cc6fc;
	}
	.sheet :global(.tiptap) {
		outline: none;
		min-height: 47vh;
		font:
			18px/1.75 Georgia,
			serif;
		overflow-wrap: anywhere;
	}
	.sheet :global(.tiptap p) {
		margin-bottom: 1em;
	}
	.sheet :global(.tiptap :is(h1, h2, h3, h4, h5, h6)) {
		font-weight: bold;
		margin: 1em 0 0.45em;
		scroll-margin-top: 90px;
	}
	.sheet :global(.tiptap h1) {
		font-size: 1.55em;
	}
	.sheet :global(.tiptap h2) {
		font-size: 1.3em;
	}
	.sheet :global(.tiptap h3) {
		font-size: 1.15em;
	}
	[role='alert'] {
		padding: 12px;
		background: #fff2e1;
	}
</style>
