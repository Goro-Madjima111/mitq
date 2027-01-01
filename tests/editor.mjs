import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import editor from '../editor/mitq/extension.js';

const {moduleFunctions, snippet, callAt} = editor;
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const [receipt, label] = moduleFunctions(read('examples/defaults.mtq'));
assert.deepEqual(receipt.params, ['price', 'count = 1', 'total = price * count', 'currency = "AMD"']);
assert.equal(snippet(receipt.name, receipt.params), 'receipt(${1:price})$0');
assert.equal(snippet(label.name, label.params), 'label()$0');

const source = [
  '// fn example(x = 0) {}',
  'fn test(a, /* ignored , ) */ b, c = join(["a,b", ")"], ","),',
  '        d={"key": [1, 2]}, ok = a == b) {}',
  'fn empty() {}'
].join('\n');
const functions = moduleFunctions(source);
assert.deepEqual(functions, [
  {name:'test', params:['a','b','c = join(["a,b", ")"], ",")','d = {"key": [1, 2]}','ok = a == b']},
  {name:'empty', params:[]}
]);
assert.equal(snippet('test',functions[0].params), 'test(${1:a}, ${2:b})$0');
const atEnd = code => callAt(code, code.length);
assert.deepEqual(atEnd('prices.total([1,2], fn2(1, 2), '), {module:'prices',name:'total',index:2});
assert.deepEqual(atEnd('test("a,)", /* ) */ nested({"x": [1,2]}, '), {module:undefined,name:'nested',index:1});
assert.equal(atEnd('fn test(a, '), undefined);
assert.equal(atEnd('print "foo(" // bar('), undefined);

const snippets = JSON.parse(read('editor/mitq/snippets.json'));
assert.equal(Object.values(snippets).filter(s => s.prefix === 'fndef').length, 1);
const grammar = JSON.parse(read('editor/mitq/mitq.tmLanguage.json'));
const optional = grammar.patterns.find(p => p.captures?.[1]?.name === 'variable.parameter.optional.mitq');
const pattern = new RegExp(optional.match,'gu');
assert.deepEqual([...('fn f(x, count=1, limit = 2)').matchAll(pattern)].map(m=>m[1]), ['count','limit']);
assert.equal(pattern.test('if (x == 1)'), false);
console.log('Editor signatures, default parameters, snippets and call positions passed');
