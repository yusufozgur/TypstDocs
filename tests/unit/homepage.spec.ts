import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Page from '../../src/routes/+page.svelte';

test('renders the document title on the server', () => {
	const { head } = render(Page, {
		props: { data: { workspaceId: 'test', workspace: 'Research', document: null } }
	});
	expect(head).toContain('<title>TypstDocs</title>');
});
