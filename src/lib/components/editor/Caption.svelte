<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type { CaptionText } from '#lib/document/typdoc.generated.js';
	import TextField from './TextField.svelte';

	let {
		caption,
		update,
		...rest
	}: Pick<
		ComponentProps<typeof TextField>,
		'label' | 'references' | 'writable' | 'leave' | 'undo'
	> & {
		caption: CaptionText;
		update: (attrs: { caption: CaptionText }) => void;
	} = $props();
</script>

<TextField
	{...rest}
	lines={[caption]}
	placeholder="Add a caption"
	update={(lines: CaptionText[]) => update({ caption: lines[0] })}
/>
