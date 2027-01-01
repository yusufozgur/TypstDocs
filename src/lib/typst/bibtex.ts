// What the editor shows of a BibTeX entry. Typst reads the files itself for exports.
export type Entry = { key: string; authors: string[]; title: string; year: string };

// An entry can also follow the end of another one on the same line.
const start = /(?<=^|[})])\s*@(?!comment\b|string\b|preamble\b)[\w-]+\s*[{(]\s*([^,\s{}]+)\s*,/gim;

const accents: Record<string, string> = {
	'"': '\u0308',
	"'": '\u0301',
	'`': '\u0300',
	'^': '\u0302',
	'~': '\u0303',
	'=': '\u0304',
	'.': '\u0307',
	c: '\u0327',
	v: '\u030c',
	u: '\u0306',
	H: '\u030b',
	k: '\u0328',
	r: '\u030a'
};
const letters: Record<string, string> = {
	ss: 'ß',
	o: 'ø',
	O: 'Ø',
	l: 'ł',
	L: 'Ł',
	ae: 'æ',
	AE: 'Æ',
	oe: 'œ',
	OE: 'Œ',
	aa: 'å',
	AA: 'Å',
	i: 'i',
	j: 'j'
};

// Turns common TeX notation into plain text.
function readable(value: string) {
	return (
		value
			.replace(
				/\\(ss|ae|AE|oe|OE|aa|AA|[oOlLij])(?![a-zA-Z])\s*/g,
				(_, name: string) => letters[name]
			)
			.replace(
				/\\(?:(["'`^~=.])\s*|([cvuHkr])(?:\s+|(?=\{)))\{?(\p{L})\}?/gu,
				(_, sign: string | undefined, name: string, letter: string) =>
					letter + accents[sign ?? name]
			)
			.replace(/\\([&%$#_])/g, '$1')
			// Other commands, such as \emph, only change how the text looks.
			.replace(/\\[a-zA-Z]+\s*/g, '')
			.replace(/[{}]/g, '')
			.replace(/[\s~]+/g, ' ')
			.trim()
			.normalize('NFC')
	);
}

// Reads a value in braces, in quotes or without either, from the start of the text.
function readValue(text: string) {
	const quoted = text[0] === '"';
	if (!quoted && text[0] !== '{') return /^[^,}\s]*/.exec(text)![0];
	let depth = 0;
	for (let i = quoted ? 1 : 0; i < text.length; i++) {
		if (text[i] === '\\') i++;
		else if (text[i] === '{') depth++;
		else if (text[i] === '}') depth--;
		if (depth === 0 && text[i] === (quoted ? '"' : '}')) return text.slice(1, i);
	}
	return '';
}

function familyName(author: string) {
	// Braces keep the name of an organization together.
	if (/^\{[^{}]*\}$/.test(author)) return readable(author);
	const [family, first] = author.split(',');
	return readable(first === undefined ? family.trim().split(/\s+/).at(-1)! : family);
}

// BibTeX skips comments in braces, including any entries in them.
function withoutComments(source: string) {
	let kept = '';
	let end = 0;
	for (const { index, 0: name } of source.matchAll(/^\s*@comment\s*(?=\{)/gim)) {
		if (index < end) continue;
		const text = readValue(source.slice(index + name.length));
		kept += source.slice(end, index) + '\n';
		end = index + name.length + (text ? text.length + 2 : 0);
	}
	return kept + source.slice(end);
}

export function listEntries(file: string): Entry[] {
	const source = withoutComments(file);
	const starts = [...source.matchAll(start)];
	return starts.map((match, i) => {
		const body = source.slice(match.index + match[0].length, starts[i + 1]?.index);
		const field = (names: string) => {
			const found = new RegExp('(?:^|,)\\s*(?:' + names + ')\\s*=\\s*', 'i').exec(body);
			return found ? readValue(body.slice(found.index + found[0].length)) : '';
		};
		const authors = (field('author') || field('editor')).trim();
		return {
			key: match[1],
			authors: authors ? authors.split(/\s+and\s+/i).map(familyName) : [],
			title: readable(field('title')),
			year: /\d{4}/.exec(field('year') || field('date'))?.[0] ?? ''
		};
	});
}
