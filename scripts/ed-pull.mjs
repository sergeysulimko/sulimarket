import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const [version, source = join(homedir(), 'Dev', 'sulimko-com')] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version ?? '') || process.argv.length > 4) {
    throw new Error('Usage: npm run ed:pull -- <version> [sulimko-com checkout]');
}

const tag = `design-language-v${version}`;
const git = (...args) => execFileSync('git', ['-C', source, ...args]);
const commit = git('rev-parse', '--verify', `refs/tags/${tag}^{commit}`).toString().trim();
const read = file => git('show', `${commit}:design-language/${file}`).toString('utf8');
const files = ['energy-dots.css', 'primitives.css', 'focus.js', 'button.js'];
const generated = files.map(file => [file, read(`generated/${file}`)]);
const themeSource = 'design-language/brands/sulimarket/tokens.css';
const themePath = 'src/brand.css';
// Older releases predate portable SuliMarket themes and leave the consumer's palette in place.
const theme = git('ls-tree', '--name-only', commit, '--', themeSource).length
    ? git('show', `${commit}:${themeSource}`)
    : null;
const sourceHash = generated[0][1].match(/Source SHA256 ([0-9a-f]{64})\./)?.[1];
const manifest = read('rules/package.json');
const rules = JSON.parse(manifest);
const pinHeader = `Version ${version}. Source SHA256 ${sourceHash}.`;
if (!sourceHash || rules.version !== version ||
    generated.some(([, contents]) => !contents.split('\n', 1)[0].includes(pinHeader))) {
    throw new Error(`The generated files and rules package must carry the same ${tag} pin.`);
}

const rulesFiles = rules.files.map(file => [file, read(`rules/${file}`)]);
const markup = rulesFiles.find(([file]) => file === 'markup.mjs');
// The published package omits the private reference in an upstream comment.
markup[1] = markup[1].replace(/ \(record: [^)]+\)/, '');

function install(dir, entries, pin) {
    for (const [file, source] of entries) {
        const path = join(dir, file);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, source);
    }
    writeFileSync(join(dir, 'pin.json'), `${JSON.stringify(pin, null, 2)}\n`);
}

const pin = { tag, commit, version, sourceHash };
const themePin = theme === null ? {} : {
    theme: { path: themePath, source: themeSource, sha256: createHash('sha256').update(theme).digest('hex') },
};
if (theme !== null) writeFileSync(themePath, theme);
install('vendor/energy-dots', generated, { source: 'sulimko-com/design-language', ...pin, files, ...themePin });
install('vendor/energy-dots-rules', [...rulesFiles, ['package.json', manifest]], {
    source: 'sulimko-com/design-language/rules', ...pin,
});
console.log(`Installed ${tag} (${commit.slice(0, 12)}): ${files.length} browser assets, the rules package${theme !== null ? ' and the SuliMarket theme' : ''}.`);
