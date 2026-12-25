<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import favicon from '#lib/assets/favicon.svg';
	import { installation } from '#lib/browser/install.svelte.js';
	import { browserOnly } from '#lib/request.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	onMount(() => {
		if (browserOnly && import.meta.env.PROD) installation.listen();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	{#if browserOnly}<link rel="manifest" href="manifest.webmanifest" />{/if}
</svelte:head>

{@render children()}
