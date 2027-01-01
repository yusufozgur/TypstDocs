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
		attrs: { id: '00000000-0000-4000-8000-000000000001', panels: [], caption: [] }
	};
	const document = { ...createDocument(), content: { type: 'doc', content: [figure] } };
	expect(await answer(document)).toEqual([422, 'Add an image to the empty figure.']);
	const equation = { type: 'equation', attrs: { id: 'e', source: ' ' } };
	const unfinished = { ...document, content: { type: 'doc', content: [equation] } };
	expect(await answer(unfinished)).toEqual([422, 'An equation is empty.']);
	expect(await answer({ ...document, schemaVersion: 0 })).toEqual([400, 'Invalid manuscript.']);
});

test('points to the highlighted references when Typst cannot find one', async () => {
	const stderr = 'error: citation key `gone` is not present in the bibliography\n';
	const response = await publish(
		new Request('http://localhost/api/publish?format=pdf', {
			method: 'POST',
			body: JSON.stringify(createDocument())
		}),
		{ ...services, compile: () => Promise.reject(Object.assign(new Error(), { stderr })) }
	);
	expect(response.status).toBe(422);
	expect(await response.text()).toContain('Some references are broken.');
});
