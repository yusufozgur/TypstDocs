// Describes the first error in Typst's report on an equation that starts on line 2 of main.typ.
export function explainMath(report: string, source: string, block: boolean) {
	const first = report.slice(report.search(/^error: /mu)).split(/\n(?=error: )/u)[0];
	const reason = /^error: (.*)/u.exec(first)?.[1];
	if (!reason) return undefined;
	let message = reason[0].toUpperCase() + reason.slice(1);
	const position = /main\.typ:(\d+):(\d+)/u.exec(first);
	if (position) {
		// Inline math loses its leading whitespace in math().
		const trimmed = block ? '' : source.slice(0, source.length - source.trimStart().length);
		const skipped = trimmed.split('\n');
		const row = Number(position[1]) - 2;
		const line = row + skipped.length;
		// The first line starts after the delimiter that math() adds.
		const offset = row ? 0 : skipped.at(-1)!.length - (block ? 2 : 1);
		const character = Math.max(1, Number(position[2]) + offset + 1);
		message +=
			' (' + (source.includes('\n') ? 'line ' + line + ', ' : '') + 'character ' + character + ')';
	}
	const hints = [...first.matchAll(/= hint: (.*)/gu)].map(([, hint]) => 'Hint: ' + hint);
	return [message, ...hints].join('\n');
}
