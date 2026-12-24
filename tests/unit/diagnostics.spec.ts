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
