import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import type { NodeViewConstructor } from '@tiptap/pm/view';
import { mount, unmount } from 'svelte';
import AuthorsBlock from './AuthorsBlock.svelte';
import { equationView } from './equations.svelte.js';
import ReferencesBlock from './ReferencesBlock.svelte';
import type { BibSources } from './bib-sources.svelte.js';
import type { ManuscriptSession } from './session.svelte.js';

type Fields = { files: () => string[]; choose: (files: string[]) => void };

function onControl(target: EventTarget | null) {
	return target instanceof Element && !!target.closest('input, textarea, button, label, .picker');
}

function componentView(
	render: (target: HTMLElement, fields: Fields) => Record<string, unknown>
): NodeViewConstructor {
	return (initial, view, getPos) => {
		let node = $state.raw(initial);
		const dom = document.createElement('div');
		dom.dataset.kind = initial.type.name;
		// Selecting text inside a control must not drag the whole block.
		dom.addEventListener('pointerdown', (event) => (dom.draggable = !onControl(event.target)));
		const component = render(dom, {
			files: () => (node.attrs.files as string[] | undefined) ?? [],
			choose(files) {
				const position = getPos();
				if (position === undefined || !view.editable) return;
				view.dispatch(view.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, files }));
			}
		});
		return {
			dom,
			update(next) {
				if (next.type !== node.type) return false;
				node = next;
				return true;
			},
			stopEvent: (event) => !/^drag|^drop$/.test(event.type) && onControl(event.target),
			ignoreMutation: () => true,
			destroy: () => void unmount(component)
		};
	};
}

export function componentViews(
	session: ManuscriptSession,
	sources: BibSources,
	relative: (path: string) => string,
	filesChanged: () => void
) {
	const nodeViews = {
		equation: equationView,
		inlineEquation: equationView,
		authors: componentView((target) => mount(AuthorsBlock, { target, props: { session } })),
		bibliography: componentView((target, { files, choose }) =>
			mount(ReferencesBlock, {
				target,
				props: {
					session,
					sources,
					relative,
					filesChanged,
					choose,
					get files() {
						return files();
					}
				}
			})
		)
	};
	return Extension.create({
		name: 'componentViews',
		addProseMirrorPlugins: () => [new Plugin({ props: { nodeViews } })]
	});
}
