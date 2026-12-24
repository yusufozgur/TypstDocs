// Describes the first error in Typst's report on an equation compiled from line 2 of main.typ.
export function explainMath(report: string, source: string, block: boolean) {
	const first = report.slice(report.search(/^error: /mu)).split(/\n(?=error: )/u)[0];
	const reason = /^error: (.*)/u.exec(first)?.[1];
	if (!reason) return undefined;
	let message = reason[0].toUpperCase() + reason.slice(1);
	const column = /main\.typ:2:(\d+)/u.exec(first)?.[1];
	if (column) {
		// Skip the delimiters that math() adds and restore the space it trims from inline math.
		const offset = block ? -2 : source.length - source.trimStart().length - 1;
		message += ' (character ' + Math.max(1, Number(column) + offset + 1) + ')';
	}
	const hints = [...first.matchAll(/= hint: (.*)/gu)].map(([, hint]) => 'Hint: ' + hint);
	return [message, ...hints].join('\n');
}
