<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type { LinkedText } from '#lib/document/typdoc.generated.js';
	import TextField from './TextField.svelte';

	let {
		caption,
		update,
		...rest
	}: Pick<ComponentProps<typeof TextField>, 'label' | 'writable' | 'leave' | 'undo'> & {
		caption: LinkedText;
		update: (attrs: { caption: LinkedText }) => void;
	} = $props();
</script>

<TextField
	{...rest}
	lines={[caption]}
	placeholder="Add a caption"
	update={(lines: LinkedText[]) => update({ caption: lines[0] })}
/>
