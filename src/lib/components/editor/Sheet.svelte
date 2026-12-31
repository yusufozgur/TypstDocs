<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { findTemplate } from '#lib/typst/templates/index.js';
	import { commentView } from './comment-view.svelte.js';
	import { headingNumbers } from './heading-numbers.svelte.js';
	import { figureView, footnoteView } from './margin-figures.svelte.js';
	import { pagePosition } from './page-position.svelte.js';
	import PageEdges from './PageEdges.svelte';
	import { zoom } from './zoom.svelte.js';

	// The page with the text, and the cards beside it. The editor fills the host element.
	let {
		host = $bindable(),
		scale,
		fontSize,
		commented,
		footnotes,
		hidden,
		children
	}: {
		host?: HTMLDivElement;
		scale: ReturnType<typeof findTemplate>['scale'];
		fontSize: number;
		commented: boolean;
		footnotes: boolean;
		hidden: boolean;
		children: Snippet;
	} = $props();
</script>

<div
	class={[
		'page',
		headingNumbers.style,
		{
			aside: figureView.aside,
			comments: commentView.shown,
			commented: commentView.shown && commented,
			annotated: footnoteView.aside && footnotes
		}
	]}
	{hidden}
>
	<div
		class="sheet"
		style:--shift={pagePosition.shift}
		style:--zoom={zoom.percent / 100}
		style:--font-size={fontSize + 'pt'}
		style:--title={scale.title + 'em'}
		style:--h1={scale.h1 + 'em'}
		style:--h2={scale.h2 + 'em'}
		style:--small={scale.small + 'em'}
	>
		<div bind:this={host}></div>
		<PageEdges />
	</div>

	{@render children()}
</div>

<style>
	.sheet :global(.match) {
		background: #ffe9a8;
		color: black;
	}
	.sheet :global(.current-match) {
		background: #ffb84d;
		color: black;
		outline: 1px solid #b36b00;
	}
	.sheet :global([data-kind]:not([data-kind='title'])) {
		padding: 8px;
		border: 1px solid var(--line);
		margin: 10px 0;
	}
	.comments .sheet :global([data-comment]) {
		background: var(--commented);
	}
	.sheet :global(.ProseMirror-selectednode) {
		outline: 2px solid var(--accent);
	}
	/* Tints the item over its own background, and outlines it because images cover the tint. The text
	   inside would otherwise be tinted twice. */
	.sheet :global(.tiptap .in-selection.in-selection[data-kind]) {
		--tint: color-mix(in srgb, Highlight 40%, transparent);
		background-image: linear-gradient(var(--tint), var(--tint));
		outline: 2px solid Highlight;
	}
	.sheet :global(.tiptap .in-selection *::selection) {
		background: transparent;
	}
	.sheet :global([data-kind] img) {
		margin: auto;
		max-width: 100%;
	}
	.sheet :global(.tiptap span[data-kind]) {
		/* Leaves room for the cursor beside the border. */
		margin: 0 2px;
		padding: 1px 3px;
		font-size: 0.85em;
	}
	.sheet :global(.tiptap span[data-kind].broken-reference) {
		border-color: var(--danger);
		background: var(--danger-soft);
		color: var(--danger);
		text-decoration: underline wavy;
	}
	.sheet :global(.tiptap span[data-kind='inlineEquation']) {
		margin: 0;
		padding: 0;
		border: 0;
		font-size: 1em;
		cursor: pointer;
	}
	.sheet :global(.tiptap span[data-kind='inlineEquation']:hover) {
		outline: 1px solid var(--line);
	}
	/* Has no line height, to keep the lines of the paragraph evenly spaced. */
	.sheet :global(.tiptap span[data-kind='footnote']) {
		padding: 0 1px;
		border: 0;
		color: var(--accent);
		font-size: 0.75em;
		line-height: 0;
		vertical-align: super;
		cursor: pointer;
	}
	.sheet :global(.tiptap span[data-kind='footnote']::before) {
		content: var(--number);
	}
	.sheet :global(.margin-note) {
		display: none;
	}
	.page :global(.drop-cursor) {
		z-index: 1;
		background: var(--accent);
	}
	/* Only one of the page and a caption shows where a reference will land. */
	.page:has(:global(.takes-drop)) :global(.drop-cursor:not(.in-field)),
	.page:not(:has(:global(.takes-drop))) :global(.drop-cursor.in-field),
	.page:has(:global(.drop-target)) :global(.drop-cursor) {
		display: none;
	}
	.sheet :global(.drop-target) {
		outline: 2px dashed var(--accent);
	}
	.sheet :global(.tiptap .problem) {
		color: var(--danger);
		font: 12px system-ui;
	}
	/* The equation's card shows the problem during editing. */
	.sheet :global(.tiptap .ProseMirror-selectednode > img + .problem),
	.sheet :global(.tiptap :not(.ProseMirror-selectednode) > img:has(+ .problem)) {
		display: none;
	}
	.sheet :global(:is([data-reference-title], [data-authors]) > span) {
		display: none;
	}
	.sheet :global([data-reference-title]::after) {
		content: attr(data-reference-title);
	}
	.sheet :global([data-authors]::after) {
		content: attr(data-authors);
	}
	.sheet {
		--text: 100%;
		--sheet: min(740px * var(--zoom), 100cqi);
		position: relative;
		width: var(--sheet);
		margin: 8px 0 0 calc((100cqi - var(--sheet)) / 2 * (1 + var(--shift)));
		background: var(--panel);
		border: 1px solid var(--line);
		/* Less than at the sides, to leave more of the screen for the text. */
		--top: calc(clamp(20px, 2.5vw, 28px) * var(--zoom));
		padding: calc(clamp(20px, 5vw, 72px) * var(--zoom));
		padding-top: var(--top);
	}
	.page {
		position: relative;
		container-type: inline-size;
		display: grid;
		min-height: calc(100% - 65px);
	}
	/* Narrow panes keep figures inline, open footnotes on a click and show comments below their
	   text because the text would become unreadable. */
	@container (min-width: 640px) {
		:is(.aside, .commented, .annotated) .sheet {
			--side: clamp(160px, 26cqi, 280px);
			--gap: 24px;
			--pad: calc(clamp(20px, 5cqi, 64px) * var(--zoom));
			--sheet: min(740px * var(--zoom), 100cqi - var(--side) - var(--gap));
			width: var(--sheet);
			padding: var(--top) var(--pad) var(--pad);
			margin-left: calc(
				(100cqi - var(--sheet) - var(--side) - var(--gap)) / 2 * (1 + var(--shift))
			);
		}
		.aside .sheet {
			--side: clamp(190px, 30cqi, 480px);
			/* Figures keep the size they have inside the text, where borders and padding take 20px. */
			--text: calc(
				min(740px * var(--zoom), 100cqi) - 2 * clamp(20px, 5vw, 72px) * var(--zoom) - 20px
			);
		}
		.aside .sheet :global(figure[data-kind='figure']) {
			position: absolute;
			left: calc(100% + var(--pad) + var(--gap));
			width: var(--side);
			margin: var(--shift, 0px) 0 0;
			background: var(--panel);
		}
		/* Stays inline before it is positioned, which places it beside the line of its number. */
		.annotated .sheet :global(.margin-note) {
			display: inline;
			position: absolute;
			left: calc(100% + var(--pad) + var(--gap));
			width: var(--side);
			margin: var(--shift, 0px) 0 0;
			color: var(--muted);
			font: calc(var(--font-size) * var(--zoom) * 0.8) / 1.45 var(--serif);
			text-align: start;
			white-space: normal;
		}
		.annotated .sheet :global(.margin-note::before) {
			content: var(--number) '\2002';
			color: var(--accent);
		}
		/* A line across the text marks the figure's position. */
		.aside .sheet :global(figure[data-kind='figure']::before),
		.aside .sheet :global(figure[data-kind='figure']::after) {
			content: '';
			position: absolute;
			top: calc(-1px - var(--shift, 0px));
			right: 100%;
			pointer-events: none;
		}
		.aside .sheet :global(figure[data-kind='figure']::before) {
			width: calc(var(--sheet) - var(--pad) + var(--gap));
			border-top: 1px solid var(--guide);
		}
		.aside .sheet :global(figure[data-kind='figure']::after) {
			height: calc(var(--shift, 0px) + 1px);
			border-left: 1px solid var(--guide);
		}
	}
	.sheet :global(.tiptap) {
		outline: none;
		min-height: 47vh;
		font: calc(var(--font-size) * var(--zoom)) / 1.75 var(--serif);
		overflow-wrap: anywhere;
	}
	.sheet :global(.tiptap a) {
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}
	.sheet :global(.tiptap p) {
		margin-bottom: 1em;
	}
	.sheet :global(.tiptap :is(h1, h2, h3, h4, h5, h6)) {
		font-weight: bold;
		margin: 1em 0 0.45em;
		scroll-margin-top: 90px;
	}
	.decimal .sheet :global([data-decimal]::before) {
		content: attr(data-decimal) '\2002';
	}
	.letters .sheet :global([data-letters]::before) {
		content: attr(data-letters) '\2002';
	}
	/* Matches the label of the authors. */
	.sheet :global(.tiptap [data-kind='abstract']::before) {
		content: 'Abstract';
		display: block;
		margin-bottom: 4px;
		font: 12px system-ui;
		color: var(--muted);
	}
	.sheet :global(.tiptap h1) {
		font-size: var(--h1);
	}
	.sheet :global(.tiptap h1[data-kind='title']) {
		font-size: var(--title);
		line-height: 1.25;
		margin: 0.75em 0;
	}
	.sheet :global(.tiptap > :is(h1, h2, h3, h4, h5, h6):first-child) {
		margin-top: 0;
	}
	.sheet :global(.tiptap h1[data-kind='title']:has(> .ProseMirror-trailingBreak)::before) {
		content: attr(data-placeholder);
		color: var(--muted);
		pointer-events: none;
		float: left;
		height: 0;
	}
	.sheet
		:global(
			.tiptap :is(h1, h2, h3):not([data-kind]):has(> .ProseMirror-trailingBreak:only-child)::before
		) {
		content: var(--ghost);
		color: var(--muted);
		pointer-events: none;
		float: left;
		height: 0;
	}
	.sheet :global(.tiptap h1) {
		--ghost: 'Heading 1';
	}
	.sheet :global(.tiptap h3) {
		--ghost: 'Heading 3';
	}
	.sheet :global(.tiptap h2) {
		--ghost: 'Heading 2';
		font-size: var(--h2);
	}
	/* Tiptap hides the cursor and selected text while a block is selected, even in the block's own
	   text fields. */
	.sheet :global(.tiptap.ProseMirror-hideselection :is(input, textarea, .text-field *)) {
		caret-color: auto;
	}
	.sheet :global(.tiptap.ProseMirror-hideselection :is(input, textarea, .text-field *)::selection) {
		background: Highlight;
		color: HighlightText;
	}
	.sheet :global(.tiptap .folded) {
		display: none;
	}
	/* Takes no space and sits where the heading below it starts. */
	.sheet :global(.fold-mark) {
		position: relative;
		height: 0;
		margin-top: 1em;
		font-size: 1em;
	}
	.sheet :global(.fold-mark[data-level='1']) {
		font-size: var(--h1);
	}
	.sheet :global(.fold-mark[data-level='2']) {
		font-size: var(--h2);
	}
	.sheet :global(.fold-arrow) {
		position: absolute;
		top: 0;
		right: 100%;
		display: grid;
		place-items: center;
		width: 20px;
		height: 1.75em;
		opacity: 0;
	}
	.sheet :global(.fold-arrow::before) {
		content: '';
		width: 5px;
		height: 5px;
		border: solid var(--muted);
		border-width: 0 1.5px 1.5px 0;
		transform: rotate(45deg);
	}
	.sheet :global(.fold-arrow[aria-expanded='false']::before) {
		transform: rotate(-45deg);
	}
	/* A collapsed section keeps its arrow, since nothing else shows that text is hidden. */
	.sheet :global(.fold-mark:is(:hover, :has(+ :hover)) .fold-arrow),
	.sheet :global([data-kind='contents']:hover .fold-arrow),
	.sheet :global(.fold-arrow:is(:focus-visible, [aria-expanded='false'])) {
		opacity: 1;
	}
	@media (hover: none) {
		.sheet :global(.fold-arrow) {
			opacity: 0.5;
		}
	}
	/* The arrow keeps its place beside the heading, and only the area around it grows. */
	@media (pointer: coarse) {
		.sheet :global(.fold-arrow) {
			min-width: 0;
			min-height: 0;
		}
		.sheet :global(.fold-arrow::after) {
			content: '';
			position: absolute;
			inset: -8px -4px -8px -16px;
		}
	}
	/* Follows the last word without taking space in the line. */
	.sheet :global(.reference-button) {
		position: absolute;
		margin-left: 6px;
		padding: 0 6px;
		border-radius: 4px;
		color: var(--accent);
		font: 14px/1.75 system-ui;
		user-select: none;
		opacity: 0;
	}
	.sheet :global(.reference-button::before) {
		content: '↗';
	}
	.sheet :global(.reference-button:hover) {
		background: var(--selected);
	}
	/* The number is at the right, as in exports, followed by the button. The same space at the left
	   keeps the equation centered. */
	.sheet :global(.tiptap [data-kind='equation']) {
		position: relative;
		padding-inline: 56px;
	}
	.sheet :global(.tiptap [data-kind='equation']::after) {
		content: var(--number);
		position: absolute;
		top: 50%;
		right: 30px;
		transform: translateY(-50%);
	}
	.sheet :global([data-kind='equation'] > .reference-button) {
		top: 50%;
		right: 2px;
		min-width: 0;
		margin: 0;
		transform: translateY(-50%);
	}
	.sheet :global([data-kind='equation']:is(:hover, .ProseMirror-selectednode) > .reference-button),
	.sheet :global(:is(h1, h2, h3, h4, h5, h6):hover > .reference-button),
	.sheet :global(.reference-button:focus-visible) {
		opacity: 1;
	}
	.sheet :global(.tiptap[contenteditable='false'] .reference-button) {
		display: none;
	}
	@media (hover: none) {
		.sheet :global(.reference-button) {
			opacity: 0.5;
		}
	}
	.sheet :global(.tiptap ul) {
		list-style: disc;
		padding-inline-start: 1.5em;
	}
	.sheet :global(.tiptap ol) {
		list-style: decimal;
		padding-inline-start: 1.5em;
	}
	.sheet :global(.tiptap li p) {
		margin-bottom: 0.25em;
	}
	.sheet :global(.tiptap blockquote) {
		border-inline-start: 3px solid var(--line);
		padding-inline-start: 1em;
	}
	.sheet :global(.tiptap pre) {
		font-size: 0.8em;
		background: var(--hover);
		padding: 10px;
		overflow-x: auto;
	}
	.sheet :global(.tiptap .table) {
		margin-block: 1em;
		scroll-margin-top: 90px;
	}
	.sheet :global(.tiptap table) {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.sheet :global(.tiptap :is(td, th)) {
		border: 1px solid var(--line);
		padding: 4px 8px;
		vertical-align: top;
	}
	.sheet :global(.tiptap :is(td, th) p:last-child) {
		margin-bottom: 0;
	}
	.sheet :global(.tiptap .selectedCell) {
		background: var(--selected);
	}
	.sheet :global(.tiptap :is([data-kind='equation'], [data-kind='inlineEquation']) img) {
		filter: var(--drawing);
		mix-blend-mode: var(--drawing-blend);
	}
	/* Holding a finger on the image would open the menu of the phone for saving it, instead of selecting
	   the equation with the text around it. */
	@media (pointer: coarse) {
		.sheet :global(.tiptap :is([data-kind='equation'], [data-kind='inlineEquation']) img) {
			pointer-events: none;
		}
	}
	/* The editor puts this empty image where the cursor has no text to stand in. The cursor takes its
	   height from it. */
	.sheet :global(.tiptap img.ProseMirror-separator) {
		vertical-align: baseline;
	}
	.sheet :global(.tiptap [data-kind='inlineEquation'] img) {
		display: inline-block;
		vertical-align: middle;
		/* CSS centers on the x-height, but Typst measures up to the cap height. */
		position: relative;
		top: -0.1em;
	}
</style>
