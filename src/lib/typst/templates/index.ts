import defaultSheet from './default.css?raw';
import defaultStyle from './default.typ?raw';
import sharedSheet from './html.css?raw';
import htmlStyle from './html.typ?raw';
import preprintHtmlStyle from './preprint-html.typ?raw';
import preprintSheet from './preprint.css?raw';
import preprintStyle from './preprint.typ?raw';

// Sizes relative to the document's font size. The editor uses them too.
export type TextScale = { title: number; h1: number; h2: number; small: number };

type Template = {
	label: string;
	style: string;
	// HTML exports use these instead, since Typst leaves the look of a web page to CSS.
	html: { style: string; sheet: string };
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
		html: { style: htmlStyle, sheet: sharedSheet + defaultSheet },
		scale: { title: 1.7, h1: 1.4, h2: 1.2, small: 1 },
		numbersHeadings: false
	},
	preprint: {
		label: 'Preprint',
		style: preprintStyle,
		html: { style: htmlStyle + preprintHtmlStyle, sheet: sharedSheet + preprintSheet },
		scale: { title: 1.7, h1: 1.2, h2: 1, small: 0.9 },
		numbersHeadings: true
	}
};

export function findTemplate(name: string) {
	return Object.hasOwn(templates, name) ? templates[name] : templates.default;
}
