import { request as send } from '#lib/request.js';
export type Run = { text: string; italic: boolean };
type List = Run[][];

// Keeps the text and italics of each entry. The page itself never enters the document.
function parseLists(page: Document): List[] {
	const sections = page.querySelectorAll('[role="doc-bibliography"]');
	return [...sections].map((section) =>
		[...section.querySelectorAll('li')].map((entry) => {
			const runs: Run[] = [];
			const walker = document.createTreeWalker(entry, NodeFilter.SHOW_TEXT);
			while (walker.nextNode()) {
				const { textContent, parentElement } = walker.currentNode;
				runs.push({ text: textContent ?? '', italic: !!parentElement?.closest('em, i') });
			}
			return runs;
		})
	);
}

function parseNames(page: Document) {
	const names = [...page.querySelectorAll<HTMLElement>('span.authors')].map(
		(name) => [name.title, name.textContent.trim()] as const
	);
	return Object.fromEntries(names.filter(([, name]) => name));
}

// The entries of every references block. Formatting them together numbers them as exports do.
export class FormattedReferences {
	// One list per block, in document order.
	lists = $state.raw<List[]>([]);
	// The short names of the authors by citation key, such as "Smith et al."
	names = $state.raw<Record<string, string>>({});
	problem = $state('');

	constructor(private readonly path: string) {}

	// Takes the files of each block, and the keys cited before each block with files and after the last.
	// Returns a function that cancels the request.
	// The previous lists stay visible until the next ones are ready.
	load(blocks: string[][], cited: string[][]) {
		this.problem = '';
		if (!cited.flat().length || !blocks.some((files) => files.length)) {
			this.lists = [];
			this.names = {};
			return;
		}
		const abort = new AbortController();
		const timer = setTimeout(() => void this.request(blocks, cited, abort.signal), 200);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	}

	private async request(blocks: string[][], cited: string[][], signal: AbortSignal) {
		try {
			const response = await send('/api/references', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					path: this.path,
					blocks: blocks.filter((files) => files.length),
					cited
				}),
				signal
			});
			const text = await response.text();
			if (!response.ok) throw new Error(text || 'Cannot format the references.');
			const page = new DOMParser().parseFromString(text, 'text/html');
			const lists = parseLists(page);
			this.names = parseNames(page);
			this.lists = blocks.map((files) => (files.length ? (lists.shift() ?? []) : []));
		} catch (error) {
			if (!signal.aborted) this.problem = (error as Error).message;
		}
	}
}
