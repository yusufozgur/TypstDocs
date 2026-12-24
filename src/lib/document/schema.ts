import v1 from '../../../schemas/typdoc-v1.schema.json';
import v2 from '../../../schemas/typdoc-v2.schema.json';
import { Ajv } from 'ajv';
import v3 from '../../../schemas/typdoc-v3.schema.json';
import schema from '../../../schemas/typdoc-v4.schema.json';
import { validateContent } from './content.js';
import type { TypDoc } from './typdoc.generated.js';

export type { TypDoc };
export const schemaVersion = schema.properties.schemaVersion.const as TypDoc['schemaVersion'];
const ajv = new Ajv({ strict: true, ownProperties: true });
type LegacyDocument = Omit<TypDoc, 'schemaVersion' | 'metadata'> & {
	schemaVersion: 1 | 2 | 3;
	metadata: TypDoc['metadata'] & { title: string };
};
const isV1 = ajv.compile<LegacyDocument>(v1);
const isV2 = ajv.compile<LegacyDocument>(v2);
const isV3 = ajv.compile<LegacyDocument>(v3);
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

export function parseDocument(json: string): TypDoc {
	const raw: unknown = JSON.parse(json);
	if (isV1(raw) || isV2(raw) || isV3(raw)) {
		const { title, ...metadata } = raw.metadata;
		const content: TypDoc['content'] = title
			? {
					type: 'doc',
					content: [
						{ type: 'title', content: [{ type: 'text', text: title }] },
						...raw.content.content
					]
				}
			: raw.content;
		return validateDocument({ ...raw, schemaVersion, metadata, content });
	}
	return validateDocument(raw);
}

export function serializeDocument(doc: TypDoc): string {
	return JSON.stringify(validateDocument(doc), null, 2) + '\n';
}
