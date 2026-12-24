import { Ajv } from 'ajv';
import schema from '../../../schemas/typdoc-v1.schema.json';
import { validateContent } from './content.js';
import type { TypDoc } from './typdoc.generated.js';

export type { TypDoc };
export const schemaVersion = schema.properties.schemaVersion.const as TypDoc['schemaVersion'];
const ajv = new Ajv({ strict: true, ownProperties: true });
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
	return validateDocument(JSON.parse(json));
}

export function serializeDocument(doc: TypDoc): string {
	return JSON.stringify(validateDocument(doc), null, 2) + '\n';
}
