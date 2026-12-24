<script lang="ts">
	import { requestDocument } from './api.js';
	let { path }: { path: string } = $props();
	export async function close() {
		return true;
	}
</script>

{#await requestDocument('load', path)}
	<p>Opening…</p>
{:then snapshot}
	<h2>{snapshot.document.metadata.title || path}</h2>
	{#each snapshot.document.content.content as block, i (i)}
		<p>{block.content?.map((item) => (item.type === 'text' ? item.text : '\n')).join('')}</p>
	{/each}
{:catch error}<p role="alert">{String(error)}</p>{/await}
