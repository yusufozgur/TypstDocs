export type Token = { kind: string; text: string };

const syntax = new RegExp(
	[
		String.raw`(?<string>"(?:\\.|[^"\\])*")`,
		String.raw`(?<math>\$[^$]*\$)`,
		String.raw`(?<keyword>#?(?<![\w-])(?:let|set|show|context|if|else)(?![\w-]))`,
		String.raw`(?<parameter>(?<![\w-])[a-z][\w-]*(?=:))`,
		String.raw`(?<function>#?(?<![\w-])[a-z][\w-]*(?=[(\[]))`,
		String.raw`(?<number>(?<![\w-])-?\d+(?:\.\d+)?(?:pt|em|in|cm|mm|fr|%)?(?![\w-]))`
	].join('|'),
	'gu'
);

// Colors the subset of Typst that serializeTypst writes. It is not a general parser.
export function highlightTypst(source: string): Token[] {
	const tokens: Token[] = [];
	let end = 0;
	for (const match of source.matchAll(syntax)) {
		if (match.index > end) tokens.push({ kind: '', text: source.slice(end, match.index) });
		const kind = Object.entries(match.groups!).find(([, text]) => text !== undefined)![0];
		tokens.push({ kind, text: match[0] });
		end = match.index + match[0].length;
	}
	if (end < source.length) tokens.push({ kind: '', text: source.slice(end) });
	return tokens;
}
