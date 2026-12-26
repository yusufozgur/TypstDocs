<script lang="ts">
	import { showImage } from '#lib/request.js';

	let { path }: { path: string } = $props();
	let failed = $state(false);
	let actual = $state(false);
</script>

{#if failed}<p role="alert">Could not display this image.</p>
{:else}
	<button type="button" onclick={() => (actual = !actual)}>
		{actual ? 'Fit to window' : 'Actual size'}
	</button>
	<div>
		<img
			class={actual ? 'actual' : ''}
			alt={path}
			{@attach showImage(path)}
			onerror={() => (failed = true)}
		/>
	</div>
{/if}

<style>
	div {
		overflow: auto;
		display: flex;
		height: calc(100% - 36px);
	}
	img {
		margin: auto;
		max-height: 100%;
		object-fit: contain;
		background: white;
	}
	.actual {
		max-width: none;
		max-height: none;
	}
	button {
		color: var(--accent);
		font-size: 13px;
		padding: 6px 0;
	}
</style>
