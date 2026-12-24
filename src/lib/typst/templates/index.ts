import defaultStyle from './default.typ?raw';
import htmlStyle from './html.typ?raw';
import preprintStyle from './preprint.typ?raw';

// Sizes relative to the document's font size. The editor uses them too.
export type TextScale = { title: number; h1: number; h2: number; small: number };

type Template = {
	label: string;
	style: string;
	scale: TextScale;
	// Templates that leave headings unnumbered get numbers when a cross-reference needs them.
	numbersHeadings: boolean;
};

// Keyed by the name that manuscripts store. A style can use the variables that the serializer
// defines above it: manuscript-title, authors, font-size, title-size, heading-size,
// subheading-size and small-size. It must define author-list and abstract.
export const templates: Record<string, Template> = {
	default: {
		label: 'Default',
		style: defaultStyle,
		scale: { title: 1.7, h1: 1.4, h2: 1.2, small: 1 },
		numbersHeadings: false
	},
	preprint: {
		label: 'Preprint',
		style: preprintStyle,
		scale: { title: 1.7, h1: 1.2, h2: 1, small: 0.9 },
		numbersHeadings: true
	}
};

export function findTemplate(name: string) {
	return Object.hasOwn(templates, name) ? templates[name] : templates.default;
}

export { htmlStyle };
