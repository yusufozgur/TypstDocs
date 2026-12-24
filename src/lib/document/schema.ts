import v1 from '../../../schemas/typdoc-v1.schema.json';
import v2 from '../../../schemas/typdoc-v2.schema.json';
import { Ajv } from 'ajv';
import v3 from '../../../schemas/typdoc-v3.schema.json';
import v4 from '../../../schemas/typdoc-v4.schema.json';
import schema from '../../../schemas/typdoc-v5.schema.json';
import { validateContent } from './content.js';
import type { TypDoc } from './typdoc.generated.js';

export type { TypDoc };
export const schemaVersion = schema.properties.schemaVersion.const as TypDoc['schemaVersion'];
const ajv = new Ajv({ strict: true, ownProperties: true });
type Block = TypDoc['content']['content'][number];
type LegacyDocument = Omit<TypDoc, 'schemaVersion' | 'metadata' | 'content'> & {
	schemaVersion: 1 | 2 | 3 | 4;
	metadata: TypDoc['metadata'] & { title?: string };
	bibliographies: string[];
	content: {
		type: 'doc';
		content: (Exclude<Block, { type: 'bibliography' }> | { type: 'bibliography' })[];
	};
};
const isV1 = ajv.compile<LegacyDocument>(v1);
const isV2 = ajv.compile<LegacyDocument>(v2);
const isV3 = ajv.compile<LegacyDocument>(v3);
const isV4 = ajv.compile<LegacyDocument>(v4);
const isDocument = ajv.compile<TypDoc>(schema);

export function validateDocument(value: unknown): TypDoc {
	if (value && typeof value === 'object' && 'schemaVersion' in value) {
		const version = value.schemaVersion;
		if (typeof version === 'number' && version !== schemaVersion)
			throw new Error(`Unsupported document schema version ${version}. Expected ${schemaVersion}.`);
	}
	if (!isDocument(value))
		throw new Error(ajv.errorsText(isDocument.errors, { dataVar: 'document' }));
	validateContent(value.content);
	return value;
}

// Titles, authors and BibTeX files used to be exported without a block in the manuscript.
function migrate({ bibliographies: files, ...raw }: LegacyDocument) {
	const { title, ...metadata } = raw.metadata;
	const content = raw.content.content.map((block): Block =>
		block.type === 'bibliography' ? { ...block, attrs: { files } } : block
	);
	if (title) content.unshift({ type: 'title', content: [{ type: 'text', text: title }] });
	if (metadata.authors.length && !content.some((block) => block.type === 'authors'))
		content.splice(content.findIndex((block) => block.type === 'title') + 1, 0, {
			type: 'authors'
		});
	if (files.length && !content.some((block) => block.type === 'bibliography'))
		content.push({ type: 'bibliography', attrs: { files } });
	return { ...raw, schemaVersion, metadata, content: { ...raw.content, content } };
}

export function parseDocument(json: string): TypDoc {
	const raw: unknown = JSON.parse(json);
	return validateDocument(isV1(raw) || isV2(raw) || isV3(raw) || isV4(raw) ? migrate(raw) : raw);
}

export function serializeDocument(doc: TypDoc): string {
	return JSON.stringify(validateDocument(doc), null, 2) + '\n';
}
