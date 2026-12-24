import { expect, test } from 'vitest';
import { explainMath } from '../../src/lib/typst/diagnostics.js';

const report = (column: number) => `error: unknown variable: foo
  ┌─ main.typ:2:${column}
  │
2 │ $ x + foo $
  │       ^^^
  │
  = hint: try quotes: \`"foo"\`

error: expected expression
  ┌─ main.typ:2:9
`;

test('explains the first error with its position in the equation and its hints', () => {
	const message = 'Unknown variable: foo (character 5)\nHint: try quotes: `"foo"`';
	expect(explainMath(report(6), 'x + foo', true)).toBe(message);
	expect(explainMath(report(5), 'x + foo', false)).toBe(message);
	expect(explainMath(report(4), ' x + foo', false)).toBe(message);
	expect(explainMath('', 'x', true)).toBeUndefined();
});

test('names the line of an error in an equation with several lines', () => {
	const at = (line: number, column: number) => `error: unknown variable: foo
  ┌─ main.typ:${line}:${column}
`;
	const place = (line: number, column: number, source: string, block: boolean) =>
		/\(.*\)/u.exec(explainMath(at(line, column), source, block)!)?.[0];
	expect(place(2, 2, 'foo \\\n b', true)).toBe('(line 1, character 1)');
	expect(place(3, 1, 'a \\\n foo', true)).toBe('(line 2, character 2)');
	expect(place(2, 1, '\n foo', false)).toBe('(line 2, character 2)');
});
