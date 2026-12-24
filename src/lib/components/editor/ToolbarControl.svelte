<script module lang="ts">
	const paths = {
		chevron: 'm6 9 6 6 6-6',
		bulletList: 'M9 5h11M9 12h11M9 19h11M4 5h.01M4 12h.01M4 19h.01',
		orderedList:
			'M11 6h10M11 12h10M11 18h10M3.5 4.5l2-1.5v7M3 16c0-2.7 4.5-2.7 4.5 0 0 1.7-4.5 3-4.5 5h4.5',
		quote: 'M4 6v12M9 8h4v4c0 2-1 3-3 4m6-8h4v4c0 2-1 3-3 4',
		code: 'm8 6-6 6 6 6m8-12 6 6-6 6',
		table: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16m6-16v16',
		tableActions: 'M3 5h12v14H3zm0 5h12m-7-5v14m11-10 2 2-2 2',
		undo: 'm8 5-5 5 5 5m-5-5h12a5 5 0 0 1 0 10h-3',
		redo: 'm16 5 5 5-5 5m5-5H9a5 5 0 0 0 0 10h3',
		settings:
			'm10 3-.6 2.5-1.6.9-2.5-.7-2 3.5 1.9 1.8v2l-1.9 1.8 2 3.5 2.5-.7 1.6.9.6 2.5h4l.6-2.5 1.6-.9 2.5.7 2-3.5-1.9-1.8v-2l1.9-1.8-2-3.5-2.5.7-1.6-.9L14 3zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
		find: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1.8 4.2L21 21',
		preview: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
		edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
		save: 'M4 3h14l3 3v15H3V3zm3 0v6h10V3M7 21v-7h10v7',
		takeControl: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0m-4 7v3'
	} as const;
</script>

<script lang="ts">
	type Option = { value: string; label: string };
	let {
		label,
		icon,
		modes,
		symbol,
		disabled,
		pressed,
		expanded,
		onclick,
		options,
		value,
		onchange
	}: {
		label: string;
		icon?: keyof typeof paths;
		modes?: { icon: keyof typeof paths; current: boolean }[];
		symbol?: string;
		disabled?: boolean;
		pressed?: boolean;
		expanded?: boolean;
		onclick?: () => void;
		options?: Option[];
		value?: string;
		onchange?: (event: Event & { currentTarget: HTMLSelectElement }) => void;
	} = $props();
	let x = $state(0);
	let y = $state(0);
	function positionTooltip(event: PointerEvent | FocusEvent) {
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		x = Math.max(80, Math.min(innerWidth - 80, rect.left + rect.width / 2));
		y = rect.bottom + 5;
	}
</script>

{#snippet drawing(name: keyof typeof paths)}
	<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
		<path d={paths[name]} />
	</svg>
{/snippet}
{#snippet art()}
	{#if modes}
		{#each modes as mode (mode.icon)}
			<span class:current={mode.current}>{@render drawing(mode.icon)}</span>
		{/each}
	{:else if icon}
		{@render drawing(icon)}
	{:else}
		<span class="symbol" class:italic={symbol === 'I'} aria-hidden="true">{symbol}</span>
	{/if}
{/snippet}

<span
	class="control"
	role="presentation"
	onpointerenter={positionTooltip}
	onfocusin={positionTooltip}
>
	{#if options}
		<span class="select-icon" aria-hidden="true">
			{@render art()}
			<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
				<path d={paths.chevron} />
			</svg>
		</span>
		<select aria-label={label} {disabled} {value} {onchange}>
			{#each options as option (option.value)}
				<option value={option.value}>{option.label}</option>
			{/each}
		</select>
	{:else}
		<button
			type="button"
			aria-label={label}
			aria-pressed={pressed}
			aria-expanded={expanded}
			class:modes
			{disabled}
			{onclick}
		>
			{@render art()}
		</button>
	{/if}
	<span class="tooltip" aria-hidden="true" style:left={x + 'px'} style:top={y + 'px'}>{label}</span>
</span>

<style>
	.control {
		position: relative;
		display: inline-flex;
		flex: none;
	}
	button,
	.select-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 2px;
		min-width: 31px;
		height: 30px;
		padding: 0 6px;
		border-radius: 5px;
	}
	button:hover:not(:disabled),
	button[aria-pressed='true'],
	button[aria-expanded='true'],
	.control:has(select:hover:not(:disabled)) .select-icon {
		background: var(--selected);
	}
	button:disabled,
	.control:has(select:disabled) .select-icon {
		opacity: 0.55;
	}
	.modes {
		padding: 2px;
		border: 1px solid var(--line);
	}
	.modes span {
		display: flex;
		padding: 3px 6px;
		border-radius: 3px;
		color: var(--muted);
	}
	.modes .current {
		background: var(--accent);
		color: white;
	}
	.symbol {
		font-size: 15px;
		font-weight: 650;
		line-height: 1;
	}
	.italic {
		font-family: Georgia, serif;
		font-style: italic;
	}
	svg {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.65;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	select {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		cursor: pointer;
	}
	.control:has(select:focus-visible) .select-icon {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.tooltip {
		display: none;
		position: fixed;
		z-index: 2;
		transform: translateX(-50%);
		max-width: 156px;
		width: max-content;
		padding: 3px 7px;
		border-radius: 4px;
		background: var(--accent);
		color: white;
		font-size: 12px;
		text-align: center;
		pointer-events: none;
	}
	.control:hover .tooltip,
	.control:has(:focus-visible) .tooltip {
		display: block;
	}
</style>
