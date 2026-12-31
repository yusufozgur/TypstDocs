<script lang="ts">
	import { showImage } from '#lib/request.js';
	import type { CaptionText, Panel } from '#lib/document/typdoc.generated.js';
	import FileExplorer from '#lib/components/files/FileExplorer.svelte';
	import { Explorer } from '#lib/components/files/explorer.svelte.js';
	import { requestFile } from '#lib/components/files/api.js';
	import {
		addPanel,
		imageFile,
		panelRows,
		removePanel,
		resizeAll,
		resizePanel,
		smallestPanel,
		toggleRow
	} from '#lib/document/panels.js';
	import Caption from './Caption.svelte';
	import type { References } from './caption-items.js';
	import { viewImage } from './image-viewer.js';
	import type { ManuscriptSession } from './session.svelte.js';

	let {
		session,
		panels,
		caption,
		references,
		update,
		leave,
		undo,
		relative,
		resolve,
		refer,
		dragReference
	}: {
		session: ManuscriptSession;
		panels: Panel[];
		caption: CaptionText;
		references: References;
		update: (attrs: { panels?: Panel[]; caption?: CaptionText }) => void;
		leave: () => void;
		undo: (redo: boolean) => void;
		relative: (path: string) => string;
		resolve: (src: string) => string;
		// Inserts a reference to this figure at the cursor.
		refer: () => void;
		dragReference: (event: DragEvent) => void;
	} = $props();
	const explorer = new Explorer();
	const writable = $derived(!!session.token);
	// The row that receives the picked image. The index after the last row adds a row.
	let picking = $state<number>();
	let drag = $state.raw<{ index: number; panels: Panel[]; from: Panel[] }>();
	const rows = $derived(panelRows(drag?.panels ?? panels));
	const equal = $derived(resizeAll(panels).every(({ width }, i) => width === panels[i].width));
	const resizeHint = 'Drag to resize, with Shift to give all images the same width';

	// The missing images, with the files of the same name elsewhere in the workspace.
	let missing = $state.raw<Record<string, string[] | undefined>>({});

	// Another program may have moved the image.
	async function search(src: string) {
		const ending = '/' + src.split('/').at(-1);
		const found = await requestFile<string[]>('find', '.', { ending }).catch((): string[] => []);
		// A file that is there but damaged is not missing.
		if (!found.includes(resolve(src))) missing = { ...missing, [src]: found };
	}

	function repair(src: string, file: string) {
		update({
			panels: panels.map((panel) => (panel.src === src ? { ...panel, src: relative(file) } : panel))
		});
	}

	function pick(row: number) {
		picking = picking === row ? undefined : row;
	}

	// The whole drag is one undo step. Shift resizes all images to the same width.
	function resize(event: PointerEvent, index: number) {
		const handle = event.currentTarget as HTMLElement;
		const panel = handle.closest<HTMLElement>('.panel')!;
		const row = panel.parentElement!;
		if (event.button !== 0 || !writable) return;
		event.preventDefault();
		const from = panels;
		const start = from[index].width;
		const origin = event.clientX;
		const initial = panel.getBoundingClientRect().width;
		// In the margin, sizes stay relative to the text rather than to the row.
		const basis = getComputedStyle(panel).flexBasis;
		const full = basis.endsWith('px')
			? (parseFloat(basis) / start) * 100
			: row.getBoundingClientRect().width;
		const largest = 100 - smallestPanel * (row.children.length - 1);
		const stop = new AbortController();
		const options = { signal: stop.signal };
		handle.setPointerCapture(event.pointerId);
		handle.addEventListener(
			'pointermove',
			(moved) => {
				const distance = moved.clientX - origin;
				if (!drag && Math.abs(distance) < 3) return;
				// An image that fills a narrow margin shrinks from its visible size.
				const base = distance < 0 ? (initial / full) * 100 : start;
				const width = Math.round(base + (distance / full) * 100);
				const next = Math.max(smallestPanel, Math.min(largest, width));
				const resized = moved.shiftKey ? resizeAll(from, width) : resizePanel(from, index, next);
				drag = { index, from, panels: resized };
			},
			options
		);
		const finish = (ended: PointerEvent) => {
			stop.abort();
			// An edit from elsewhere cancels the drag.
			if (drag && ended.type === 'pointerup' && writable && drag.from === panels)
				update({ panels: drag.panels });
			drag = undefined;
		};
		handle.addEventListener('pointerup', finish, options);
		handle.addEventListener('pointercancel', finish, options);
	}
</script>

{#snippet addRow(symbol: string)}
	{@const label = panels.length ? 'Add an image in a new row' : 'Add an image'}
	<button
		type="button"
		title={label}
		aria-label={label}
		aria-expanded={picking === rows.length}
		onclick={() => pick(rows.length)}
	>
		{symbol}
	</button>
{/snippet}
{#each rows as row, r (r)}
	{@const start = rows.slice(0, r).flat().length}
	<div class="panels">
		{#each row as panel, j (j)}
			{@const i = start + j}
			<div class={['panel', { active: drag?.index === i }]} style:--width={panel.width}>
				<div class="image">
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
					<img
						{@attach showImage(resolve(panel.src))}
						alt={panel.src}
						title={writable ? 'Click to enlarge, drag to move' : 'Click to enlarge'}
						onload={() => (missing = { ...missing, [panel.src]: undefined })}
						onerror={() => void search(panel.src)}
						onclick={(event) => viewImage(event.currentTarget.src, panel.src)}
					/>
					{#if writable}
						{#each ['edge', 'corner'] as part (part)}
							<span
								class={[part, 'resize']}
								role="presentation"
								title={panels.length > 1 ? resizeHint : undefined}
								onpointerdown={(e) => resize(e, i)}
							></span>
						{/each}
						{#if drag?.index === i}<output>{panel.width}%</output>{/if}
					{/if}
				</div>
				{#if missing[panel.src]}
					<p role="alert">
						{panel.src} is missing.
						{#if writable}
							{#each missing[panel.src]?.slice(0, 3) as file (file)}
								<button type="button" onclick={() => repair(panel.src, file)}>Use {file}</button>
							{/each}
						{/if}
					</p>
				{/if}
				{#if panels.length > 1}{String.fromCharCode(97 + i)}.{/if}
				{#if writable}
					<div class="controls">
						<button
							type="button"
							title="Add an image to this row"
							aria-label={'Add an image to row ' + (r + 1)}
							aria-expanded={picking === r}
							onclick={() => pick(r)}
						>
							+
						</button>
						{#if i > 0}
							<button
								type="button"
								title={panel.breakBefore ? 'Join the row above' : 'Start a new row here'}
								aria-label={(panel.breakBefore ? 'Join panel ' : 'Start a new row at panel ') +
									(i + 1)}
								aria-pressed={panel.breakBefore}
								onclick={() => update({ panels: toggleRow(panels, i) })}
							>
								↵
							</button>
						{/if}
						<button
							type="button"
							title="Remove this image"
							aria-label={'Remove panel ' + (i + 1)}
							onclick={() => update({ panels: removePanel(panels, i) })}
						>
							×
						</button>
					</div>
				{/if}
			</div>
		{/each}
	</div>
{/each}
{#if picking !== undefined && writable}
	<div class="picker">
		<FileExplorer
			workspace="Workspace"
			{explorer}
			accept={imageFile}
			onfile={(file: string) => {
				update({ panels: addPanel(panels, relative(file), picking) });
				picking = undefined;
			}}
		/>
	</div>
{/if}
<!-- The node view supplies the figure element. -->
<!-- svelte-ignore a11y_figcaption_parent -->
<figcaption>
	<Caption label="Figure caption" {caption} {references} {writable} {update} {leave} {undo} />
	{#if writable}
		{#if !panels.length}{@render addRow('+ Image')}{/if}
		<div class="actions">
			<button
				type="button"
				class="reference-mark"
				title="Insert a reference to this figure (click or drag into the text)"
				aria-label="Insert a reference to this figure"
				draggable="true"
				ondragstart={(event) => {
					// The figure itself must not move.
					event.stopPropagation();
					dragReference(event);
				}}
				onclick={refer}
			></button>
			{#if panels.length}{@render addRow('↵+')}{/if}
			{#if panels.length}
				{@const label =
					panels.length > 1 ? 'Make all images equally wide' : 'Fit the image to the text width'}
				<button
					type="button"
					title={panels.length > 1 ? label + ', to fill the text width' : label}
					aria-label={label}
					disabled={equal}
					onclick={() => update({ panels: resizeAll(panels) })}
				>
					↔
				</button>
			{/if}
		</div>
	{/if}
</figcaption>

<style>
	.panels {
		display: flex;
		gap: 6px;
	}
	/* --text is the width of the text. Rows that do not fit shrink in proportion. */
	.panel {
		flex: 0 1 calc(var(--width) * var(--text) / 100);
		min-width: 0;
		text-align: center;
	}
	.panel,
	.image {
		position: relative;
	}
	/* The PDF stretches images to their panel's width too. */
	img {
		width: 100%;
		cursor: zoom-in;
		/* Plots without a background need a light one in dark mode too. */
		background: white;
	}
	[role='alert'] {
		padding: 6px;
		background: var(--warning-soft);
		font: 13px/20px system-ui;
		overflow-wrap: anywhere;
	}
	.controls {
		position: absolute;
		top: 4px;
		right: 4px;
		display: flex;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: var(--panel);
	}
	button {
		min-width: 20px;
		padding: 0 4px;
		border-radius: 3px;
		color: var(--accent);
		font: 13px/20px system-ui;
	}
	button:disabled {
		opacity: 0.4;
	}
	button[aria-pressed='true'],
	button[aria-expanded='true'] {
		background: var(--selected);
	}
	/* On touch screens, a tap would leave the button looking pressed. */
	@media (hover: hover) {
		button:hover:enabled {
			background: var(--selected);
		}
	}
	.controls,
	.resize,
	.actions {
		opacity: 0;
	}
	.panel:is(:hover, :focus-within, .active) :is(.controls, .resize),
	:global(figure:is(:hover, :focus-within, .ProseMirror-selectednode)) .actions,
	:global(figure.ProseMirror-selectednode) :is(.controls, .resize) {
		opacity: 1;
	}
	/* In two lines beside the caption, to leave it the width. The margins reach into the padding of the
	   figure, so that the buttons are no taller than a line of the caption. */
	.actions {
		flex: none;
		display: grid;
		grid-template-rows: auto auto;
		grid-auto-flow: column;
		margin: -4px -4px -8px 0;
	}
	.actions button {
		padding: 0 2px;
	}
	.resize {
		position: absolute;
		right: -4px;
		touch-action: none;
	}
	.edge {
		top: 0;
		bottom: 0;
		width: 8px;
		cursor: ew-resize;
	}
	.corner {
		bottom: -4px;
		width: 12px;
		height: 12px;
		border: 2px solid var(--panel);
		border-radius: 3px;
		background: var(--accent);
		cursor: nwse-resize;
	}
	/* Touch screens cannot hover, so show the buttons below the image and keep them visible. */
	@media (pointer: coarse) {
		button {
			min-width: 40px;
		}
		.controls {
			position: static;
			flex-wrap: wrap;
			width: fit-content;
			margin: 8px auto 4px;
		}
		.panel:only-child .controls {
			flex-wrap: nowrap;
			margin-left: 0;
		}
		.controls,
		.resize,
		.actions {
			opacity: 1;
		}
		/* Larger buttons get a line below the caption. */
		figcaption {
			flex-wrap: wrap;
		}
		.actions {
			flex: 0 0 100%;
			display: flex;
			justify-content: end;
			margin: 0;
		}
		.corner::after {
			content: '';
			position: absolute;
			inset: -14px;
		}
	}
	output {
		position: absolute;
		left: 4px;
		bottom: 4px;
		padding: 1px 6px;
		border-radius: 4px;
		background: #000b;
		color: white;
		font: 12px/1.5 system-ui;
	}
	.picker {
		max-height: 200px;
		overflow: auto;
		margin: 6px 0;
		padding: 6px;
		border: 1px solid var(--line);
		font: 13px/1.5 system-ui;
	}
	figcaption {
		display: flex;
		align-items: start;
		gap: 0.4em;
		font-size: var(--small);
	}
	figcaption::before {
		content: var(--number) ':';
		flex: none;
		font-weight: bold;
	}
</style>
