import schema from '../../../schemas/typdoc-v8.schema.json';

const { minimum, maximum } = schema.properties.publication.properties.options.properties.fontSize;

export const fontSizes = { default: 12, minimum, maximum };
