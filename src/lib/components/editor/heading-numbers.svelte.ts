const key = 'typstdocs.headingNumbers';

export const numberStyles = { none: 'None', decimal: '1.1', letters: '1.a' };
export type NumberStyle = keyof typeof numberStyles;

function letters(value: number): string {
	if (value < 1) return String(value);
	const rest = Math.floor((value - 1) / 26);
	return (rest ? letters(rest) : '') + String.fromCharCode(97 + ((value - 1) % 26));
}

// Counts per level, such as [2, 1], become 2.1 or 2.a. A top level alone
// becomes 2., which reads less like a part of the title.
export function formatNumber(counts: number[], style: NumberStyle) {
	if (style === 'none') return '';
	if (counts.length === 1) return counts[0] + '.';
	return counts
		.map((count, i) => (i && style === 'letters' ? letters(count) : String(count)))
		.join('.');
}

// A personal view setting shared by all panes. Templates choose the numbers in exports.
class HeadingNumbers {
	style = $state<NumberStyle>('none');

	load() {
		try {
			const stored = localStorage.getItem(key) ?? '';
			if (Object.hasOwn(numberStyles, stored)) this.style = stored as NumberStyle;
		} catch {
			/* Storage can be disabled. */
		}
	}

	set(style: NumberStyle) {
		this.style = style;
		try {
			localStorage.setItem(key, style);
		} catch {
			/* Keep the setting in memory. */
		}
	}
}

export const headingNumbers = new HeadingNumbers();
