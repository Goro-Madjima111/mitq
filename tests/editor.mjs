import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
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
assert.equal(atEnd('ops = [fn(x, '), undefined);
assert.deepEqual(atEnd('apply(fn(x,y){return x+y}, '), {module:undefined,name:'apply',index:1});
const callbacks = [
  'double = fn(x) { return x * 2 }',
  'fn apply(cb = fn(a,b=1){return a+b}) {',
  '  if true { double = fn(v, n = 3){return v * n} }',
  '  return double(4)',
  '}',
  'print double(5) // ghost = fn(x){}',
  'print "fake = fn(x){}"'
].join('\n');
const local = callbacks.indexOf('double(4)');
assert.deepEqual(moduleFunctions(callbacks), [{name:'apply',params:['cb = fn(a,b=1){return a+b}']}]);
assert.deepEqual(editor.declarationsAt(callbacks,local)[0].params,['v','n = 3']);
assert.deepEqual(editor.definitionPosition(callbacks,'double',local),{line:2,character:12});
assert.deepEqual(editor.definitionPosition(callbacks,'double',callbacks.length),{line:0,character:0});
assert.deepEqual(editor.declarationsAt(callbacks,callbacks.length).map(f=>f.name),['double','apply']);
assert.equal(editor.definitionPosition(callbacks,'double'), null);
assert.equal(atEnd('print "foo(" // bar('), undefined);

const snippets = JSON.parse(read('editor/mitq/snippets.json'));
const variants = read('examples/variants.mtq');
const [resultType] = editor.variantDeclarations(variants);
assert.equal(resultType.name,'Result');
assert.deepEqual(resultType.cases.map(editor.signatureLabel),
  ['Ok(value: number): Result','Err(message: string): Result','Pending(): Result']);
assert.equal(variants.slice(resultType.cases[1].at).startsWith('Err('),true);
assert.deepEqual(editor.definitionPosition(variants,'Result'),{line:0,character:8});
assert.deepEqual(editor.variantDeclarations('// variant A { X }\nprint "variant B { Y }"'),[]);
const choices = editor.variantDeclarations('variant Choice {Some(x: User?, number), None}');
const loadChoices = name=>name==='remote'?{variants:choices}:undefined;
const some = editor.variantMembers('',['remote','Choice'],loadChoices).variant.cases[0];
assert.deepEqual(some.params,['x: User?','value2: number']);
assert.equal(snippet(some.name,some.params),'Some(${1:x}, ${2:value2})$0');
assert.equal(editor.variantMembers(variants,['Result']).variant.cases.length,3);
assert.deepEqual(atEnd('remote.Choice.Some(x, '),{module:'remote.Choice',name:'Some',index:1});
assert.deepEqual(atEnd('Result.Ok('),{module:'Result',name:'Ok',index:0});
const typeStart='variant V{Item(data: ';
assert.equal(editor.typePosition(typeStart,typeStart.length),true);
for(const prefix of ['variant','match','matchexpr']) assert.ok(Object.values(snippets).some(s=>s.prefix===prefix));
const records = read('examples/records.mtq');
const [user,team] = editor.recordDeclarations(records);
assert.deepEqual(user.fields.map(f=>[f.name,f.type]),[['name','string'],['age','number'],['email','string?']]);
assert.equal(team.fields[1].type,'User');
assert.deepEqual(editor.recordDeclarations('// record Ghost {id:number}\nprint "record Test {}"'),[]);
assert.equal(editor.recordMembers(records,records.indexOf('user.age'),['user']).record.name,'User');
assert.equal(editor.recordMembers(records,records.length,['team','owner']).record.name,'User');
assert.equal(editor.recordMembers(records,records.length,['team','missing']),undefined);
assert.deepEqual(editor.memberPath('print team.owner.ag'),['team','owner']);
assert.deepEqual(editor.definitionPosition(records,'User'),{line:0,character:7});
assert.equal(editor.typePosition('record User {name: str',22),true);
const remote = 'record User{name:string} record Team{owner:User} fn make():Team{}';
const loader = name=>name==='models'?{records:editor.recordDeclarations(remote),functions:moduleFunctions(remote)}:undefined;
const imported = 'import models fn copy(u:models.User?):models.User?{return u} t=models.make()';
assert.equal(editor.signatureLabel(moduleFunctions(imported)[0]),'copy(u: models.User?): models.User?');
assert.equal(editor.recordMembers(imported,imported.length,['t','owner'],loader).record.name,'User');
assert.ok(Object.values(snippets).some(s=>s.prefix==='record'));
const typed = read('examples/annotations.mtq');
const [total,nullable,mixed] = moduleFunctions(typed);
assert.equal(editor.signatureLabel(total),'total(price: number, count: number = 1): number');
assert.equal(editor.signatureLabel(nullable),'label(name: string? = null): string');
assert.equal(editor.signatureLabel(mixed),'apply(value, transform: function)');
assert.equal(snippet(total.name,total.params),'total(${1:price})$0');
assert.equal(snippet(mixed.name,mixed.params),'apply(${1:value}, ${2:transform})$0');
const next = editor.declarationsAt(typed,typed.length).find(f=>f.name==='next');
assert.equal(editor.signatureLabel(next),'next(step: number = 1): number');
assert.deepEqual(editor.definitionPosition(typed,'start',typed.indexOf('start +=')),{line:13,character:11});
const [record] = moduleFunctions('fn read(data: dictionary = {"x": [1,2]}, cb: function = fn(x: number): string {return str(x)}): string? {}');
assert.deepEqual(record.params,['data: dictionary = {"x": [1,2]}','cb: function = fn(x: number): string {return str(x)}']);
assert.equal(record.returnType,'string?');
for(const s of ['fn f(x:','fn f(x = [1,2], y: nu','fn(x: number):','fn f(cb = fn(a,b){return b}): str'])
  assert.equal(editor.typePosition(s,s.length),true,s);
for(const s of ['{"key":','fn f(d={"key":','print "x:','// fn f(x:','call(x:','print f():'])
  assert.equal(editor.typePosition(s,s.length),false,s);
assert.ok(Object.values(snippets).some(s=>s.prefix==='fntyped'));
const counter = read('examples/closures.mtq');
const signatureAt = (source,name,offset) => editor.declarationsAt(source,offset).find(f => f.name === name)?.params;
assert.deepEqual(signatureAt(counter,'first',counter.indexOf('first()')),['step = 1']);
assert.deepEqual(editor.definitionPosition(counter,'count',counter.indexOf('count +=')),{line:1,character:4});
assert.equal(editor.definitionPosition(counter,'count',counter.length),null);
assert.deepEqual(moduleFunctions(counter).map(f=>f.name),['counter','wallet']);
const lexical = [
  'fn make(n) {',
  '  scale = fn(x, factor = 2){return x * factor}',
  '  return fn(){return fn(){return scale(n)}}',
  '}',
  'fn shadow(n){return fn(n){return n}}'
].join('\n');
const inner = lexical.indexOf('scale(n)');
assert.deepEqual(signatureAt(lexical,'scale',inner),['x','factor = 2']);
assert.deepEqual(editor.definitionPosition(lexical,'n',inner),{line:0,character:8});
assert.deepEqual(editor.definitionPosition(lexical,'n',lexical.lastIndexOf('n')),{line:4,character:23});
assert.equal(signatureAt(lexical,'scale',lexical.length),undefined);
assert.ok(Object.values(snippets).find(s=>s.prefix==='fnclosure').body.join('\n').includes('return fn('));
assert.equal(Object.values(snippets).filter(s => s.prefix === 'fndef').length, 1);
assert.ok(Object.values(snippets).find(s => s.prefix === 'fnanon').body[0].startsWith('fn('));
const grammar = JSON.parse(read('editor/mitq/mitq.tmLanguage.json'));
const variantHead = grammar.patterns.find(p=>p.captures?.[1]?.name==='storage.type.variant.mitq');
assert.equal(new RegExp(variantHead.match,'u').exec('variant Result {')[2],'Result');
assert.equal(new RegExp(variantHead.match,'u').test('variant = 2'),false);
for(const p of grammar.patterns) if(p.match) new RegExp(p.match,'u');
const recordHead = grammar.patterns.find(p=>p.captures?.[1]?.name==='storage.type.record.mitq');
assert.equal(new RegExp(recordHead.match,'u').exec('record User {')[2],'User');
assert.equal(new RegExp(recordHead.match,'u').test('record = 123'),false);
const annotation = grammar.patterns.find(p => p.captures?.[3]?.name === 'storage.type.mitq');
const types = new RegExp(annotation.match,'gu');
assert.deepEqual([...('fn f(name: string?, x: number = 1): boolean {').matchAll(types)].map(m=>m[3]+(m[4]||'')), ['string?','number','boolean']);
assert.equal(types.test('{"flag": null, "value": number}'),false);
const anonymous = grammar.patterns.find(p => p.name === 'entity.name.function.mitq' && p.match.includes('fn'));
assert.deepEqual('double = fn(x){} other == fn(){}'.match(new RegExp(anonymous.match,'gu')), ['double']);
const optional = grammar.patterns.find(p => p.captures?.[1]?.name === 'variable.parameter.optional.mitq');
const pattern = new RegExp(optional.match,'gu');
assert.deepEqual([...('fn f(x, count=1, limit = 2)').matchAll(pattern)].map(m=>m[1]), ['count','limit']);
assert.equal(pattern.test('if (x == 1)'), false);
console.log('Editor annotations, completions, signatures, definitions, snippets and call positions passed');

const manifest = JSON.parse(read('editor/mitq/package.json'));
assert.equal(manifest.contributes.commands[0].command,'mitq.check');
assert.ok(Object.values(snippets).some(s=>s.prefix==='strict' && s.body[0]==='// @mitq-strict'));
assert.ok(grammar.patterns.some(p=>p.name==='keyword.control.directive.mitq'));
assert.equal(editor.checkOnSave('strict','\uFEFF// @mitq-strict'),true);
assert.equal(editor.checkOnSave('strict','// @mitq-strict-other'),false);
assert.equal(editor.checkOnSave('always','print 42'),true);
assert.equal(editor.checkOnSave('never','// @mitq-strict'),false);
assert.deepEqual(editor.compilerDiagnostic('Строка 2. [strict] bad.mtq: Ошибка\n'),
  {line:1,message:'Ошибка',module:'bad'});
assert.deepEqual(editor.compilerDiagnostic('Строка 1. [strict] Ожидался тип string, получен number\r\n'),
  {line:0,message:'Ожидался тип string, получен number',module:undefined});
assert.equal(editor.compilerDiagnostic('Missing source'),null);

// The compiler reports code, file, line, column, width and a call stack.
const diagnosticText = [
  'Строка 3. Деление на ноль',
  '  --> MTQ3002 notes.mtq:3:32:1',
  '  |     մաս = "Բարև 🙂" + str(total / count)',
  '  |                                 ^',
  '  at notes.share (main.mtq:4:13)',
  ''
].join('\n');
const parsed = editor.compilerDiagnostic(diagnosticText);
assert.equal(parsed.code,'MTQ3002');
assert.equal(parsed.file,'notes.mtq');
assert.equal(parsed.message,'Деление на ноль');
assert.equal(parsed.line,2);
assert.equal(parsed.column,31);
assert.equal(parsed.width,1);
assert.deepEqual(parsed.frames,[{name:'notes.share',file:'main.mtq',line:3,column:12}]);
assert.deepEqual(editor.compilerDiagnostic('Строка 2. Ошибка\n'),{line:1,message:'Ошибка',module:undefined});
const wide = 'print "Բարև 🙂" + 1/0';
assert.deepEqual(editor.sourceRange(wide,18,1),[19,20]);
assert.equal(wide.slice(19,20),'/');
assert.deepEqual(editor.sourceRange('a🙂b',1,1),[1,3]);
assert.deepEqual(editor.sourceRange('漢字 x',2,1),[2,3]);
assert.deepEqual(editor.sourceRange('x',9),[1,1]);

// A module diagnostic opens the module file and marks the same expression.
const folder = mkdtempSync(join(tmpdir(),'MITQ editor '));
writeFileSync(join(folder,'main.mtq'),'import notes\n\nprint notes.label()\nprint notes.share(10, 0)\n');
writeFileSync(join(folder,'notes.mtq'),
  '// Աղյուսակ 🙂\nfn share(total, count) {\n    մաս = "Բարև 🙂" + str(total / count)\n    return մաս\n}\n');
const vscode = {
  Uri:{file:target=>({scheme:'file',fsPath:target})},
  Range:class{constructor(line,character,endLine,endCharacter){
    this.start={line,character}; this.end={line:endLine,character:endCharacter};
  }}
};
const mainLines = readFileSync(join(folder,'main.mtq'),'utf8').split('\n');
const moduleDoc = {
  uri:{scheme:'file',fsPath:join(folder,'main.mtq')},
  lineCount:mainLines.length,
  lineAt:i=>({text:mainLines[i],range:{line:i}})
};
const marked = editor.diagnosticLocation(vscode,moduleDoc,parsed);
assert.equal(marked.uri.fsPath,join(folder,'notes.mtq'));
assert.deepEqual(marked.range.start,{line:2,character:32});
assert.deepEqual(marked.range.end,{line:2,character:33});
const notesLines = readFileSync(join(folder,'notes.mtq'),'utf8').split('\n');
assert.equal(notesLines[2].slice(32,33),'/');
const caller = editor.diagnosticLocation(vscode,moduleDoc,parsed.frames[0]);
assert.equal(caller.uri.fsPath,join(folder,'main.mtq'));
assert.equal(mainLines[3].slice(caller.range.start.character,caller.range.end.character),'s');
const legacy = editor.diagnosticLocation(vscode,moduleDoc,{line:1,message:'Ошибка'});
assert.deepEqual(legacy.range,{line:1});
rmSync(folder,{recursive:true,force:true,maxRetries:10});

// Exercise the command and lifecycle without launching a VS Code window.
const jobs = [], issues = new Map(), handlers = {};
const doc = {
  languageId:'mitq', isDirty:false, lineCount:2,
  uri:{scheme:'file', fsPath:'MITQ & test.mtq'},
  lineAt:i=>({text:i===0?'// @mitq-strict':'print 1 + null',range:{line:i}})
};
const api = {
  workspace:{
    isTrusted:true,
    getConfiguration:()=>({get:(key,def)=>key==='executablePath'?'mitq-test':def}),
    onDidSaveTextDocument:f=>handlers.save=f,
    onDidChangeTextDocument:f=>handlers.change=f,
    onDidCloseTextDocument:f=>handlers.close=f
  },
  window:{activeTextEditor:{document:doc},showErrorMessage(){},showWarningMessage(){},showInformationMessage(){}},
  Diagnostic:class {constructor(range,message){Object.assign(this,{range,message});}},
  DiagnosticRelatedInformation:class {constructor(location,message){Object.assign(this,{location,message});}},
  Location:class {constructor(uri,range){Object.assign(this,{uri,range});}},
  Uri:{file:target=>({scheme:'file',fsPath:target})},
  Range:class {constructor(line,character,endLine,endCharacter){
    this.start={line,character}; this.end={line:endLine,character:endCharacter};
  }},
  DiagnosticSeverity:{Error:0},
  commands:{registerCommand:(name,f)=>handlers[name]=f},
  languages:{createDiagnosticCollection:()=>issues}
};
editor.registerChecks(api,{subscriptions:[]},(exe,args,options,cb)=>{
  assert.equal(exe,'mitq-test');
  assert.deepEqual(args,['check',doc.uri.fsPath]);
  assert.ok(!options.shell);
  jobs.push(cb);
  return {kill(){}};
});
handlers.save(doc);
handlers.change({document:doc});
jobs[0](new Error(),'','Строка 2. [strict] stale');
assert.equal(issues.size,0);
handlers['mitq.check']();
jobs[1](new Error(),'','Строка 2. [strict] Ошибка');
assert.equal(issues.get(doc.uri)[0].range.line,1);
assert.equal(issues.get(doc.uri)[0].message,'Ошибка');
handlers['mitq.check']();
jobs[2](new Error(),'',
  'Строка 2. Деление на ноль\n  --> MTQ3002 MITQ & test.mtq:2:7:1\n  | print 1 + null\n  |       ^\n  at f (MITQ & test.mtq:1:1)\n');
const rich = issues.get(doc.uri)[0];
assert.equal(rich.code,'MTQ3002');
assert.equal(rich.message,'Деление на ноль');
assert.equal(rich.range.start.character,6);
assert.equal(rich.relatedInformation.length,1);
assert.equal(rich.relatedInformation[0].message,'f');
handlers.close(doc);
assert.equal(issues.size,0);
api.workspace.isTrusted=false;
handlers.save(doc);
assert.equal(jobs.length,3);
console.log('Editor strict mode, check command and diagnostic lifecycle passed');
