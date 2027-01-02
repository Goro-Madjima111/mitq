import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import editor from '../editor/mitq/extension.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const ext = process.platform === 'win32' ? '.exe' : '';
const compiler = resolve(process.argv[2] || join(root, 'dist', 'mitq' + ext));
const dir = mkdtempSync(join(tmpdir(), 'MITQ diagnostics '));
const env = {...process.env, MITQ_HOME: join(dir, 'home'), PATH: ''};
const cells = text => Array.from(text);
// The caret row follows terminal cells: wide emoji and CJK glyphs take two.
const cellsOf = text => cells(text).reduce((sum, ch) => {
  const cp = ch.codePointAt(0);
  return sum + ((cp >= 0x1F000 && cp <= 0x1FFFF) || (cp >= 0x4000 && cp <= 0x9FFF) ? 2 : 1);
}, 0);

function run(bin, args, input = '') {
  const r = spawnSync(bin, args, {input, env, cwd: dir, encoding: 'utf8', timeout: 60000});
  assert.ifError(r.error);
  return r;
}

// Every diagnostic shares one shape: the legacy first line, a span line with
// code and file:line:column:width, the excerpt and the caret row.
function report(bin, args, input) {
  const r = run(bin, args, input);
  assert.equal(r.status, 1, r.stderr + r.stdout);
  const rows = r.stderr.split('\n');
  const head = /^Строка (\d+)\. (.+)$/u.exec(rows[0]);
  const span = /^ {2}--> (MTQ\d{4}) ([^:]+):(\d+):(\d+):(\d+)$/u.exec(rows[1] || '');
  assert.ok(head, r.stderr);
  assert.ok(span, r.stderr);
  assert.ok(rows[2].startsWith('  | ') && rows[3].startsWith('  | '), r.stderr);
  return {
    stdout: r.stdout,
    text: r.stderr,
    line: Number(head[1]),
    message: head[2],
    code: span[1],
    file: span[2],
    span: {line: Number(span[3]), column: Number(span[4]), width: Number(span[5])},
    excerpt: rows[2].slice(4),
    marker: rows[3].slice(4),
    frames: rows.slice(4).filter(Boolean)
  };
}

const lineOf = (source, d) => source.split('\n')[d.span.line - 1];
const tokenOf = (source, d) =>
  cells(lineOf(source, d)).slice(d.span.column - 1, d.span.column - 1 + d.span.width).join('');

function assertCaret(source, d) {
  const line = lineOf(source, d);
  assert.equal(d.excerpt, line, 'the excerpt repeats the source line');
  const token = tokenOf(source, d);
  const pad = cellsOf(cells(line).slice(0, d.span.column - 1).join(''));
  assert.equal(d.marker, ' '.repeat(pad) + '^'.repeat(Math.max(1, cellsOf(token))), 'the caret sits under the token');
  return token;
}

try {
  const example = join(root, 'examples', 'diagnostics');
  const moduleSource = readFileSync(join(example, 'notes.mtq'), 'utf8').replace(/\r/g, '');
  const mainSource = readFileSync(join(example, 'main.mtq'), 'utf8').replace(/\r/g, '');
  const notes = join(dir, 'notes.mtq');
  const main = join(dir, 'main.mtq');
  writeFileSync(notes, moduleSource);
  writeFileSync(main, mainSource);

  // A program without failures stays silent in both modes.
  const good = join(dir, 'good.mtq');
  writeFileSync(good, mainSource.replace('share(10, 0)', 'share(10, 2)'));
  const ok = run(compiler, [good]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, 'Բարև 🙂\nԲարև 🙂5\n');
  assert.equal(ok.stderr, '');
  assert.equal(run(compiler, ['check', good]).stdout, 'OK\n');
  const goodApp = join(dir, 'good' + ext);
  assert.equal(run(compiler, ['build', good, '-o', goodApp]).status, 0);
  assert.equal(run(goodApp, []).stdout, ok.stdout);

  // The imported module carries Armenian letters and emoji before the token.
  const d = report(compiler, [main]);
  assert.equal(d.stdout, 'Բարև 🙂\n');
  assert.equal(d.message, 'Деление на ноль');
  assert.equal(d.line, 3);
  assert.equal(d.code, 'MTQ3002');
  assert.equal(d.file, 'notes.mtq');
  assert.ok(!d.file.includes('/') && !d.file.includes('\\'), 'the table keeps file names only');
  assert.equal(assertCaret(moduleSource, d), '/');
  const line = lineOf(moduleSource, d);
  const prefix = cells(line).slice(0, d.span.column - 1).join('');
  assert.ok(Buffer.byteLength(prefix, 'utf8') + 1 > d.span.column, 'columns count scalars, not bytes');
  assert.equal(d.frames.length, 1);
  const frame = /^ {2}at (\S+) \(([^:]+):(\d+):(\d+)\)$/u.exec(d.frames[0]);
  assert.ok(frame, d.text);
  assert.equal(frame[1], 'notes.share');
  assert.equal(frame[2], 'main.mtq');
  const callLine = mainSource.split('\n')[Number(frame[3]) - 1];
  assert.equal(cells(callLine).slice(Number(frame[4]) - 1, Number(frame[4]) + 4).join(''), 'share');

  // The editor reads the same span and points at the same expression.
  const info = editor.compilerDiagnostic(d.text);
  assert.equal(info.code, 'MTQ3002');
  assert.equal(info.file, 'notes.mtq');
  assert.equal(info.message, 'Деление на ноль');
  assert.equal(info.line, d.span.line - 1);
  assert.equal(info.column, d.span.column - 1);
  assert.equal(info.width, d.span.width);
  assert.deepEqual(info.frames.map(f => [f.name, f.file, f.line, f.column]),
    [['notes.share', 'main.mtq', Number(frame[3]) - 1, Number(frame[4]) - 1]]);
  const [start, end] = editor.sourceRange(line, info.column, info.width);
  assert.equal(line.slice(start, end), '/');
  assert.equal(start, prefix.length, 'VS Code counts UTF-16 units');
  assert.notEqual(start, info.column, 'the emoji shifts the editor offset');

  // A built application reports the same failure after the sources are gone.
  const app = join(dir, 'app' + ext);
  const built = run(compiler, ['build', main, '-o', app]);
  assert.equal(built.status, 0, built.stderr);
  const native = report(app, []);
  assert.equal(native.text, d.text);
  assert.equal(native.stdout, d.stdout);
  const image = readFileSync(app);
  assert.ok(!image.includes(Buffer.from(dir)), 'no absolute paths inside the table');
  assert.ok(image.includes(Buffer.from('notes.mtq')));
  const moved = join(dir, 'moved');
  mkdirSync(moved);
  copyFileSync(app, join(moved, 'renamed' + ext));
  rmSync(notes);
  rmSync(main);
  assert.equal(report(join(moved, 'renamed' + ext), []).text, d.text);
  writeFileSync(notes, moduleSource);
  writeFileSync(main, mainSource);

  // One code per phase, and every span lands on the offending token.
  const probe = join(dir, 'p.mtq');
  const phases = [
    ['print "abc\n', 'MTQ1001', 1, 7, '"'],
    ['x = 1\nprint (1 +\n', 'MTQ1002', 3, 1, ''],
    ['import nosuch\n', 'MTQ1003', 1, 8, 'nosuch'],
    ['// @mitq-strict\nfn f():number { return "bad" }\n', 'MTQ2001', 2, 17, 'return'],
    ['a = [1]\nprint a[5]\n', 'MTQ3001', 2, 9, '5'],
    ['print 1/0\n', 'MTQ3002', 1, 8, '/'],
    ['fn f(x:number):number { return x }\nprint f("s")\n', 'MTQ3003', 1, 6, 'x'],
    ['print unknown\n', 'MTQ3004', 1, 7, 'unknown']
  ];
  for (const [code, expected, line, column, token] of phases) {
    writeFileSync(probe, code);
    const got = report(compiler, [probe]);
    assert.equal(got.code, expected, code);
    assert.equal(got.file, 'p.mtq', code);
    assert.equal(got.span.line, line, code);
    assert.equal(got.span.column, column, code);
    assert.equal(assertCaret(code, got), token, code);
  }

  // Failures inside an imported module name that module.
  const imported = [
    ['fn share(a, b) { return a + }', 'MTQ1002'],
    ['fn share(a, b) { return "abc }', 'MTQ1001'],
    ['fn share(a: number, b: number): number { return "bad" }', 'MTQ2001']
  ];
  writeFileSync(main, '// @mitq-strict\nimport notes\nprint notes.share(1, 2)\n');
  for (const [code, expected] of imported) {
    writeFileSync(notes, code);
    const got = report(compiler, ['check', main]);
    assert.equal(got.code, expected, code);
    assert.equal(got.file, 'notes.mtq', code);
  }
  writeFileSync(notes, moduleSource);
  writeFileSync(main, mainSource);

  // The call stack lists every active user call and stays bounded.
  const deep = join(dir, 'deep.mtq');
  const recursion = 'fn a(n) { if n == 0 { return 1 / 0 } return a(n - 1) }\n';
  writeFileSync(deep, recursion + 'print a(2)\n');
  const shallow = report(compiler, [deep]);
  assert.equal(assertCaret(recursion, shallow), '/');
  assert.equal(shallow.frames.length, 3);
  assert.ok(shallow.frames.every(row => /^ {2}at a \(deep\.mtq:\d+:\d+\)$/u.test(row)), shallow.text);
  writeFileSync(deep, recursion + 'print a(40)\n');
  const stack = report(compiler, [deep]);
  assert.equal(stack.frames.filter(row => row.startsWith('  at ')).length, 32);
  assert.equal(stack.frames.indexOf('  ...'), 31);
  assert.equal(stack.frames.at(-1), '  at a (deep.mtq:2:7)');

  // Long lines keep the token visible and the caret aligned.
  const long = join(dir, 'long.mtq');
  const head = 'q = "' + 'a'.repeat(300) + '" print 1/0';
  writeFileSync(long, head + '\n');
  const cut = report(compiler, [long]);
  assert.ok(cut.excerpt.startsWith('...') && cut.excerpt.length < head.length);
  const visible = cut.excerpt.slice(3);
  assert.equal(cut.marker, ' '.repeat(3 + cellsOf(visible.slice(0, visible.lastIndexOf('/')))) + '^');
  const tail = 'print 1/0, "' + 'b'.repeat(300) + '"';
  writeFileSync(long, tail + '\n');
  const rest = report(compiler, [long]);
  assert.ok(rest.excerpt.endsWith('...'));
  assert.equal(rest.marker, ' '.repeat(cellsOf(rest.excerpt.slice(0, rest.excerpt.lastIndexOf('/')))) + '^');

  console.log('Diagnostics passed:', phases.length, 'codes,', imported.length,
    'module failures, interpreter and built app, portable table and editor parity');
} finally {
  rmSync(dir, {recursive: true, force: true, maxRetries: 10});
}
