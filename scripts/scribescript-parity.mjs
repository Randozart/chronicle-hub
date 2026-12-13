import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { evaluateCorpus } from './scribescript-corpus.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const baseline = '1548d46f10c82724c86431eef15b3e802c3b16bf';
const require = createRequire(import.meta.url);

/** Build independent copies so the legacy engine cannot import candidate code. */
function bundleEngine(source, output) {
    buildSync({
        entryPoints: [join(source, 'src/engine/gameEngine.ts')],
        tsconfig: join(source, 'tsconfig.json'),
        bundle: true,
        platform: 'node',
        format: 'cjs',
        outfile: output,
        logLevel: 'error',
    });
    return require(output).GameEngine;
}

/** Include deterministic positive and negative examples even when no exports are supplied. */
function syntheticWorld() {
    const ops = ['&&', '||'];
    const forms = ['0', '1', '!', '($score > 0)', '{ $score == 1 : 0 | 1 }', '"a || b"', '[broken', '((1))'];
    const generated = forms.flatMap((left, i) => forms.flatMap((right, j) => ops.map((op, k) => ({
        id: `condition-${i}-${j}-${k}`,
        visible_if: `${left} ${op} !(${right})`,
        unlock_if: `(${left} ${op}${op[0]} ${right})`,
    }))));
    return {
        world: { worldId: 'synthetic', content: { qualities: {
            score: { id: 'score', type: 'C', name: 'Score' },
        } } },
        storylets: [{ id: 'probe', text: '{ $score == 0 : Missing | Found }', options: [
            {
                id: 'update',
                visible_if: '$score == 0 || ($score >= 3 && !($score == 9))',
                unlock_if: '$score == "literal && || , text" || $score == 0',
                tags: ['post_effects_eval'],
                pass_long: 'Score {$score}.',
                pass_quality_change: '$score = 1, { $score == 1 : $score += 2 }, %schedule[$score += 1:5m]',
            },
        ] }, ...generated],
    };
}

/** Fail on the first semantic difference and identify input without exposing private prose. */
function compare(legacy, candidate, label, world, mutate) {
    const expected = evaluateCorpus(legacy, world);
    const actual = evaluateCorpus(candidate, world);
    if (mutate) actual.cases[0].result.output = 'Planted regression';
    if (actual.cases.length !== expected.cases.length) throw new Error(`${label}: case count changed`);

    for (const [index, a] of expected.cases.entries()) {
        const b = actual.cases[index];
        if (!isDeepStrictEqual(a, b)) {
            const keys = [...new Set([...Object.keys(a.result), ...Object.keys(b.result)])];
            const changed = keys.filter(key => !isDeepStrictEqual(a.result[key], b.result[key]));
            throw new ParityMismatch(`${label}: ${a.path} [${a.state}, seed ${a.seed}] differs in ${changed.join(', ')}`);
        }
    }
    console.log(JSON.stringify({ export: label, ...expected.summary }));
}

class ParityMismatch extends Error {}

const selfTest = process.argv[2] === '--self-test';
const exports = process.argv.slice(selfTest ? 3 : 2);
const work = mkdtempSync(join(tmpdir(), 'scribescript-parity-'));
try {
    const archive = join(work, 'legacy.tar');
    execFileSync('git', ['archive', '-o', archive, baseline, 'src', 'tsconfig.json'], { cwd: root });
    execFileSync('tar', ['-xf', archive, '-C', work]);
    const oldEngine = bundleEngine(work, join(work, 'legacy.cjs'));
    const newEngine = bundleEngine(root, join(work, 'candidate.cjs'));

    if (selfTest) {
        try {
            compare(oldEngine, newEngine, 'synthetic', syntheticWorld(), true);
            throw new Error('The comparator accepted a planted regression');
        } catch (error) {
            if (!(error instanceof ParityMismatch) || !error.message.includes('differs in output')) throw error;
            console.log('Planted regression correctly rejected');
        }
    }
    compare(oldEngine, newEngine, 'synthetic', syntheticWorld(), false);
    for (const file of exports) {
        const bytes = readFileSync(file);
        const digest = createHash('sha256').update(bytes).digest('hex');
        compare(oldEngine, newEngine, `${file}#${digest.slice(0, 12)}`, JSON.parse(bytes), false);
    }
} finally {
    rmSync(work, { recursive: true, force: true });
}
