import v1 from '../../../schemas/typdoc-v1.schema.json';
import v2 from '../../../schemas/typdoc-v2.schema.json';
import { Ajv } from 'ajv';
import v3 from '../../../schemas/typdoc-v3.schema.json';
import v4 from '../../../schemas/typdoc-v4.schema.json';
import v5 from '../../../schemas/typdoc-v5.schema.json';
import v6 from '../../../schemas/typdoc-v6.schema.json';
import v7 from '../../../schemas/typdoc-v7.schema.json';
import schema from '../../../schemas/typdoc-v8.schema.json';
import { validateContent } from './content.js';
import type { TypDoc } from './typdoc.generated.js';

export type { TypDoc };
export const schemaVersion = schema.properties.schemaVersion.const as TypDoc['schemaVersion'];
const ajv = new Ajv({ strict: true, ownProperties: true });
type Block = TypDoc['content']['content'][number];
// Documents before version 5 kept their BibTeX files outside the content.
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
const isV5 = ajv.compile<Omit<TypDoc, 'schemaVersion'>>(v5);
// Version 7 added comments.
const isV6 = ajv.compile<Omit<TypDoc, 'schemaVersion'>>(v6);
// Version 8 added links.
const isV7 = ajv.compile<Omit<TypDoc, 'schemaVersion'>>(v7);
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
function moveIntoBlocks({ bibliographies: files, ...raw }: LegacyDocument) {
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
	return { ...raw, metadata, content: { ...raw.content, content } };
}

type ContentNode = { type: string; attrs?: object; content?: ContentNode[] };

// Tables had no identifiers or captions before version 6, and citations stored only a key.
function addAttributes(node: ContentNode): ContentNode {
	const content = node.content && { content: node.content.map(addAttributes) };
	if (node.type === 'table')
		return { ...node, attrs: { id: crypto.randomUUID(), caption: '' }, ...content };
	if (node.type === 'citation')
		return { ...node, attrs: { ...node.attrs, form: 'parenthetical', supplement: '' } };
	return { ...node, ...content };
}

export function parseDocument(json: string): TypDoc {
	const raw: unknown = JSON.parse(json);
	if (isV6(raw) || isV7(raw)) return validateDocument({ ...raw, schemaVersion });
	const legacy = isV1(raw) || isV2(raw) || isV3(raw) || isV4(raw);
	if (!legacy && !isV5(raw)) return validateDocument(raw);
	const document = legacy ? moveIntoBlocks(raw) : raw;
	return validateDocument({ ...document, schemaVersion, content: addAttributes(document.content) });
}

export function serializeDocument(doc: TypDoc): string {
	return JSON.stringify(validateDocument(doc), null, 2) + '\n';
}
