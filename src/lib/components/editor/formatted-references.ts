export type Run = { text: string; italic: boolean };

// Keeps the text and italics of each entry. The page itself never enters the document.
export function parseReferences(page: string): Run[][] {
	const entries = new DOMParser()
		.parseFromString(page, 'text/html')
		.querySelectorAll('[role="doc-bibliography"] li');
	return [...entries].map((entry) => {
		const runs: Run[] = [];
		const walker = document.createTreeWalker(entry, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			const { textContent, parentElement } = walker.currentNode;
			runs.push({ text: textContent ?? '', italic: !!parentElement?.closest('em, i') });
		}
		return runs;
	});
}

export async function formatReferences(
	path: string,
	files: string[],
	cited: string[],
	signal: AbortSignal
) {
	const response = await fetch('/api/references', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ path, files, cited }),
		signal
	});
	const text = await response.text();
	if (!response.ok) throw new Error(text || 'Cannot format the references.');
	return parseReferences(text);
}
