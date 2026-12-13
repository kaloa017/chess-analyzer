// Lints the app's script the way the browser sees it: all src/js files concatenated into one classic script (they share
// one global scope), so names used in one file and defined in another are checked too. Run: npm run lint
import { ESLint } from 'eslint';
import globals from 'globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), dir = join(root, 'src', 'js');
const files = readdirSync(dir).filter(f => f.endsWith('.js')).sort();
const parts = files.map(f => ({ f, text: readFileSync(join(dir, f), 'utf8') }));
const code = parts.map(p => p.text.endsWith('\n') ? p.text : p.text + '\n').join('');
const starts = []; let line = 1;
for (const p of parts) { starts.push([line, p.f]); line += (p.text.endsWith('\n') ? p.text : p.text + '\n').split('\n').length - 1; }
const where = l => { let s = starts[0]; for (const x of starts) if (x[0] <= l) s = x; return `src/js/${s[1]}:${l - s[0] + 1}`; };

// helpers kept for the tests and the calibration tools (not called by the app itself)
const KEEP = ['perft', 'gameAccuracy', 'referenceDump', 'crossValidate', 'ccRatingHistory', 'movingAverage', 'CC_LOSSES', 'evParse'];
const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [{
    languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: { ...globals.browser, Chart: 'readonly' } },
    rules: {
      'no-undef': 'error', 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: `^(_|${KEEP.join('|')})` }],
      'no-dupe-keys': 'error', 'no-unreachable': 'error', 'no-self-assign': 'error', 'no-self-compare': 'error', 'no-dupe-else-if': 'error',
      'no-cond-assign': ['error', 'except-parens'], 'use-isnan': 'error', 'valid-typeof': 'error', 'no-redeclare': 'error',
      'no-unsafe-finally': 'error', 'no-loss-of-precision': 'error', 'no-compare-neg-zero': 'error', 'no-sparse-arrays': 'error',
      'no-async-promise-executor': 'error', 'no-template-curly-in-string': 'error',
    },
  }],
});
const [res] = await eslint.lintText(code);
for (const m of res.messages) console.log(`${where(m.line)}:${m.column}  ${m.ruleId}  ${m.message}`);
console.log(`${files.length} files, ${res.messages.length} problem${res.messages.length === 1 ? '' : 's'}`);
process.exit(res.errorCount ? 1 : 0);
