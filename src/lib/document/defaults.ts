import { schemaVersion, type TypDoc } from './schema.js';

export function createDocument(): TypDoc {
	return {
		schemaVersion,
		metadata: { title: '', authors: [], language: 'en' },
		bibliographies: [],
		publication: { template: 'default', options: {} },
		content: { type: 'doc', content: [{ type: 'paragraph' }] }
	};
}
