// Does fuzz-gate.mjs have teeth? Each mutant is the engine with one part of the gate taken out; the fuzz run must fail on every one.
// A mutant that survives means that part is not proven needed, or that the fuzz cases do not reach it.
// The fixed rows of fuzz-gate.mjs hold one text for each part, so few random cases are enough here.
// usage: [CASES=2000] node fuzz-gate-mutants.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { SPIKE } from './_env.mjs';
const src = fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8');
const MUTANTS = [
  ['sure: an escape in the name before "(" is not noticed', 'if (esc >= 0) { let j = i; while (j > esc && inName(t.charCodeAt(j - 1))) j--; if (j === esc) return false; }', ''],
  ['sure: a hex escape does not take the space after it', 'i = w === 32 || w === 9 || w === 10 ? j : j - 1;', 'i = j - 1;'],
  ['sure: "url(" at the very start is not seen', 'if (i > 2 && (t.charCodeAt(i - 1) | 32) === 108', 'if (i > 3 && (t.charCodeAt(i - 1) | 32) === 108'],
  ['sure: anything but quotes and brackets may stand in an unquoted url', 'if (e > 127 || !PLAIN[e] || (e === 42 && t.charCodeAt(j - 1) === 47)) return false;', 'if (e === 34 || e === 39 || e === 40 || e === 92) return false;'],
  ['sure: a form feed inside a string is not a line end', 'const lineEnd = (c) => c === 10 || c === 13 || c === 12;', 'const lineEnd = (c) => c === 10 || c === 13;'],
  ['sure: closers are not matched to their openers', 'if (d === 0 || DEPTH[--d] !== (c === 41 ? 40 : 91)) return false;', 'if (d === 0) return false; d--;'],
  ['sure: the start of a comment is not noticed', 'else if (c !== 42 || (i > 0 && t.charCodeAt(i - 1) === 47)) return false;', 'else if (c !== 42) return false;'],
  ['sure: an escape inside a string is not skipped', 'if (e === 92) { const x = t.charCodeAt(++j); if (!(x >= 0) || lineEnd(x)) return false; } else if (lineEnd(e)) return false; }', 'if (lineEnd(e)) return false; }'],
  ['judge: the marks are a fixed word', "const MARK = 'k' + Array.from(crypto.getRandomValues(new Uint32Array(3)), (x) => x.toString(36)).join('');", "const MARK = 'k';"],
  ['judge: no mark before the text', 'return v.startsWith(`var(--${MARK}a)`) && v.endsWith(`var(--${MARK}b)`);', 'return v.endsWith(`var(--${MARK}b)`);'],
  ['judge: no mark after the text', 'return v.startsWith(`var(--${MARK}a)`) && v.endsWith(`var(--${MARK}b)`);', 'return v.startsWith(`var(--${MARK}a)`);'],
  ['judge: every text is asked as a custom property', 'const prop = strict ? \'color\' : `--${MARK}`;', 'const prop = `--${MARK}`;'],
  ['judge: a last backslash is let through', 'let k = 0; while (t.charCodeAt(t.length - 1 - k) === 92) k++; if (k & 1) return false;', 'let k = 0;'],
  ['fits: a selector may begin with "--"', '(head || !/^\\s*[-\\\\/@]/.test(text)) && ', ''],
  ['fits: a selector may hold an @', "((head || !text.includes('@')) && judge(text, true))", 'judge(text, true)'],
];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-mutants-'));
let alive = 0;
try {
  MUTANTS.forEach(([name, from, to], n) => {
    if (src.split(from).length !== 2) throw new Error(`mutant "${name}": its text is not in the engine exactly once`);
    const file = path.join(dir, `mutant-${n}.js`); fs.writeFileSync(file, src.replace(from, () => to));
    const run = spawnSync(process.execPath, [SPIKE + '/fuzz-gate.mjs'], { env: { ...process.env, DM_ENGINE: file, CASES: process.env.CASES || '2000' }, encoding: 'utf8' });
    const broke = (run.stdout.match(/^BROKE .*/gm) || []);
    if (run.status === 0 || !broke.length) alive++;
    console.log(run.status !== 0 && broke.length ? 'caught  ' : 'SURVIVED', name.padEnd(70), broke.length ? broke[0].slice(0, 70) : (run.stderr || '').slice(0, 70));
  });
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
console.log(`${MUTANTS.length - alive} of ${MUTANTS.length} mutants caught`);
process.exit(alive ? 1 : 0);
