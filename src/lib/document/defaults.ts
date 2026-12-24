import { schemaVersion, type TypDoc } from './schema.js';

export function createDocument(): TypDoc {
	return {
		schemaVersion,
		metadata: { authors: [], language: 'en' },
		publication: { template: 'preprint', options: {} },
		content: { type: 'doc', content: [{ type: 'paragraph' }] }
	};
}
