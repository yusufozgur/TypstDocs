import schema from '../../../schemas/typdoc-v5.schema.json';

const { minimum, maximum } = schema.properties.publication.properties.options.properties.fontSize;

export const fontSizes = { default: 12, minimum, maximum };

// Sizes relative to the document's font size, shared by the templates and the editor.
const templates = {
	default: { title: 1.7, h1: 1.4, h2: 1.2, small: 1 },
	preprint: { title: 1.7, h1: 1.2, h2: 1, small: 0.9 }
};

export function textScale(template: string) {
	return template === 'preprint' ? templates.preprint : templates.default;
}
