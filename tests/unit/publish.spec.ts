import { expect, test } from 'vitest';
import { createDocument } from '../../src/lib/document/defaults';
import { publish } from '../../src/lib/typst/publish';

const services = {
	read: () => Promise.reject(new Error('Unexpected read')),
	compile: () => Promise.reject(new Error('Unexpected compilation'))
};

async function answer(document: unknown) {
	const response = await publish(
		new Request('http://localhost/api/publish?format=pdf', {
			method: 'POST',
			body: JSON.stringify(document)
		}),
		services
	);
	return [response.status, await response.text()];
}

test('says why a manuscript cannot be exported', async () => {
	const figure = {
		type: 'figure',
		attrs: { id: '00000000-0000-4000-8000-000000000001', panels: [], caption: '' }
	};
	const document = { ...createDocument(), content: { type: 'doc', content: [figure] } };
	expect(await answer(document)).toEqual([422, 'Add an image to the empty figure.']);
	expect(await answer({ ...document, schemaVersion: 0 })).toEqual([400, 'Invalid manuscript.']);
});
