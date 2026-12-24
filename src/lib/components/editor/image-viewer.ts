import { mount, unmount } from 'svelte';
import ImageViewer from './ImageViewer.svelte';

// Lives outside the manuscript so that the editor does not handle its events.
export function viewImage(src: string, alt: string) {
	const viewer = mount(ImageViewer, {
		target: document.body,
		props: { src, alt, onclose: () => void unmount(viewer) }
	});
}
