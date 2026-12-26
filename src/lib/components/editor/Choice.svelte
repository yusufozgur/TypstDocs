<script lang="ts">
	let {
		label,
		options,
		value,
		disabled,
		choose
	}: {
		label: string;
		options: [value: string, label: string][];
		value: string;
		// Whether the options other than the current one are unavailable.
		disabled: boolean;
		choose: (value: string) => void;
	} = $props();
</script>

<div role="group" aria-label={label}>
	{#each options as [option, name] (option)}
		<button
			type="button"
			aria-pressed={option === value}
			disabled={disabled && option !== value}
			onclick={() => option !== value && choose(option)}
		>
			{name}
		</button>
	{/each}
</div>

<style>
	div {
		display: flex;
		border: 1px solid var(--line);
		border-radius: 5px;
		overflow: hidden;
	}
	button {
		flex: 1;
		padding: 4px 8px;
		color: var(--muted);
	}
	button[aria-pressed='false']:hover:not(:disabled) {
		background: var(--hover);
	}
	button[aria-pressed='true'] {
		background: var(--accent);
		color: var(--panel);
	}
	button:disabled {
		opacity: 0.5;
	}
</style>
