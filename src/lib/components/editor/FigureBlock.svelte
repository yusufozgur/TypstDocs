<script lang="ts">
	import type { Panel } from '#lib/document/typdoc.generated.js';
	import FileExplorer from '#lib/components/files/FileExplorer.svelte';
	import { Explorer } from '#lib/components/files/explorer.svelte.js';
	import {
		addPanel,
		imageFile,
		panelRows,
		removePanel,
		resizePanel,
		smallestPanel,
		toggleRow
	} from '#lib/document/panels.js';
	import { viewImage } from './image-viewer.js';
	import type { ManuscriptSession } from './session.svelte.js';

	let {
		session,
		panels,
		caption,
		update,
		leave,
		undo,
		relative,
		resolve
	}: {
		session: ManuscriptSession;
		panels: Panel[];
		caption: string;
		update: (attrs: { panels?: Panel[]; caption?: string }) => void;
		leave: () => void;
		undo: (redo: boolean) => void;
		relative: (path: string) => string;
		resolve: (src: string) => string;
	} = $props();
	const explorer = new Explorer();
	const writable = $derived(!!session.token);
	// The row that receives the picked image. The index after the last row adds a row.
	let picking = $state<number>();
	let drag = $state.raw<{ index: number; panels: Panel[]; from: Panel[] }>();
	const rows = $derived(panelRows(drag?.panels ?? panels));

	function pick(row: number) {
		picking = picking === row ? undefined : row;
	}

	// The whole drag is one undo step.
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
				drag = { index, from, panels: resizePanel(from, index, next) };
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

{#each rows as row, r (r)}
	{@const start = rows.slice(0, r).flat().length}
	<div class="panels">
		{#each row as panel, j (j)}
			{@const i = start + j}
			<div class="panel" style:--width={panel.width}>
				<div class={['image', { active: drag?.index === i }]}>
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
					<img
						src={resolve(panel.src)}
						alt={panel.src}
						title="Click to enlarge"
						onclick={() => viewImage(resolve(panel.src), panel.src)}
					/>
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
						<span class="edge resize" role="presentation" onpointerdown={(e) => resize(e, i)}
						></span>
						<span class="corner resize" role="presentation" onpointerdown={(e) => resize(e, i)}
						></span>
						{#if drag?.index === i}<output>{panel.width}%</output>{/if}
					{/if}
				</div>
				{#if panels.length > 1}{String.fromCharCode(97 + i)}.{/if}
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
	<div class="caption" data-value={caption || 'Add a caption'}>
		<textarea
			aria-label="Figure caption"
			placeholder={writable ? 'Add a caption' : ''}
			rows="1"
			readonly={!writable}
			value={caption}
			oninput={(event) =>
				update({ caption: event.currentTarget.value.replaceAll(/\s*[\r\n\t]+\s*/g, ' ') })}
			onkeydown={(event) => {
				const key = event.key.toLowerCase();
				const history = (event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y');
				if (!history && key !== 'enter' && key !== 'escape') return;
				event.preventDefault();
				if (history) undo(key === 'y' || event.shiftKey);
				else leave();
			}}></textarea>
	</div>
	{#if writable}
		<button
			type="button"
			class={['add', { empty: !panels.length }]}
			title={panels.length ? 'Add an image in a new row' : 'Add an image'}
			aria-label={panels.length ? 'Add an image in a new row' : 'Add an image'}
			aria-expanded={picking === rows.length}
			onclick={() => pick(rows.length)}
		>
			{panels.length ? '↵+' : '+ Image'}
		</button>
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
	.image {
		position: relative;
	}
	/* The PDF stretches images to their panel's width too. */
	img {
		width: 100%;
		cursor: zoom-in;
	}
	.controls {
		position: absolute;
		top: 4px;
		right: 4px;
		display: flex;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: white;
	}
	button {
		min-width: 20px;
		padding: 0 4px;
		border-radius: 3px;
		color: var(--accent);
		font: 13px/20px system-ui;
	}
	button:hover,
	button[aria-pressed='true'],
	button[aria-expanded='true'] {
		background: var(--selected);
	}
	.controls,
	.resize,
	.add:not(.empty) {
		opacity: 0;
	}
	.image:is(:hover, :focus-within, .active) :is(.controls, .resize),
	:global(figure:is(:hover, :focus-within, .ProseMirror-selectednode)) .add,
	:global(figure.ProseMirror-selectednode) :is(.controls, .resize) {
		opacity: 1;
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
		border: 2px solid white;
		border-radius: 3px;
		background: var(--accent);
		cursor: nwse-resize;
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
		content: 'Figure ' counter(figure) ':';
		flex: none;
		font-weight: bold;
	}
	/* A hidden copy of the caption gives the text area its height. */
	.caption {
		flex: 1;
		display: grid;
		min-width: 0;
	}
	.caption::after {
		content: attr(data-value) ' ';
		visibility: hidden;
		white-space: pre-wrap;
	}
	.caption::after,
	textarea {
		grid-area: 1 / 1;
		min-width: 0;
		padding: 0;
		font: inherit;
		overflow-wrap: anywhere;
	}
	textarea {
		overflow: hidden;
		resize: none;
	}
	textarea:hover:not(:read-only) {
		background: var(--hover);
	}
</style>
