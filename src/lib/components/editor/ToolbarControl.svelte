<script lang="ts">
	import Icon from './Icon.svelte';
	import type { IconName } from './icons.js';

	const mac = /Mac|iP(hone|ad|od)/.test(globalThis.navigator?.platform);

	type Option = { value: string; label: string };
	let {
		label,
		shortcut,
		icon,
		modes,
		symbol,
		detail,
		disabled,
		pressed,
		expanded,
		onclick,
		options,
		value,
		onchange
	}: {
		label: string;
		// Such as Mod+B, where Mod is Command on a Mac and Ctrl elsewhere, or text to type.
		shortcut?: string;
		icon?: IconName;
		modes?: { icon: IconName; current: boolean }[];
		symbol?: string;
		detail?: string;
		expanded?: boolean;
		disabled?: boolean;
		pressed?: boolean;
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

{#snippet art()}
	{#if modes}
		{#each modes as mode (mode.icon)}
			<span class:current={mode.current}><Icon name={mode.icon} /></span>
		{/each}
	{:else if icon}
		<Icon name={icon} />
		{#if detail}<span class="detail">{detail}</span>{/if}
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
			<Icon name="chevron" size={12} />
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
	<span class="tooltip" aria-hidden="true" style:left={x + 'px'} style:top={y + 'px'}>
		{label}
		{#if shortcut}<kbd>{shortcut.replace('Mod', mac ? '⌘' : 'Ctrl')}</kbd>{/if}
	</span>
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
	button[aria-pressed='true'],
	button[aria-expanded='true'] {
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
		color: var(--panel);
	}
	.symbol {
		font-size: 15px;
		font-weight: 650;
		line-height: 1;
	}
	.italic {
		font-family: var(--serif);
		font-style: italic;
	}
	.detail {
		color: var(--muted);
		font-size: 12px;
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
		color: var(--panel);
		font-size: 12px;
		text-align: center;
		pointer-events: none;
	}
	kbd {
		display: block;
		font: inherit;
		opacity: 0.8;
	}
	.control:has(:focus-visible) .tooltip {
		display: block;
	}
	/* On touch screens, a tap would leave the tooltip open and the button looking pressed. */
	@media (hover: hover) {
		button:hover:not(:disabled),
		.control:has(select:hover:not(:disabled)) .select-icon {
			background: var(--selected);
		}
		.control:hover .tooltip {
			display: block;
		}
	}
	@media (pointer: coarse) {
		button,
		.select-icon {
			min-width: 40px;
			height: 40px;
		}
		.modes span {
			padding: 8px 10px;
		}
	}
</style>
