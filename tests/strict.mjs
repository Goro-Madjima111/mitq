import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'MITQ strict '));
const ext = process.platform === 'win32' ? '.exe' : '';
const compiler = resolve(process.argv[2] || join(root,'dist','mitq'+ext));
const src = join(dir,'проверка Ani.mtq');
const exe = join(dir,'app'+ext);
const env = {...process.env, MITQ_HOME:dir, PATH:''};
function run(args,input='',status=0,bin=compiler) {
  const r = spawnSync(bin,args,{input,env,cwd:dir,timeout:20000,encoding:'utf8'});
  assert.ifError(r.error);
  assert.equal(r.status,status,JSON.stringify({args,input,stdout:r.stdout,stderr:r.stderr}));
  return r;
}

try {
  const examples = join(root,'examples');
  for (const file of readdirSync(examples).filter(f=>f.endsWith('.mtq'))) {
    assert.equal(run(['check',join(examples,file)]).stdout,'OK\n',file);
  }
  const demo = readFileSync(join(examples,'strict.mtq'),'utf8').replace(/\r/g,'');
  const expected = 'ani@example.com\nAram\nGuest\n';
  assert.equal(run(['check','-'],'print 1/0 print input()').stdout,'OK\n');
  assert.deepEqual(readdirSync(dir),[]);
  writeFileSync(src,demo);
  assert.equal(run([src]).stdout,expected);
  run(['build',src,'-o',exe]);
  assert.equal(run([], '', 0, exe).stdout,expected);
  const original = readFileSync(exe);
  writeFileSync(src,demo.slice(demo.indexOf('\n')+1));
  assert.equal(run(['--strict',src]).stdout,expected);
  const explicit = join(dir,'explicit'+ext);
  run(['build','--strict',src,'-o',explicit]);
  assert.equal(run([], '', 0, explicit).stdout,expected);

  writeFileSync(join(dir,'people.mtq'),'record User {name:string} fn get():User {return User{name:"Ani"}}');
  const valid = [
    'import people print people.get().name',
    'fn f(x:number?,y:number?){ if x!=null and y!=null and x>1 {print x+y} }',
    'fn f(x:number?,y:number?){ if x==null or y==null or x<1 {return} print x+y }',
    'fn f(x:number?){if null==x {x=0} return x+1}',
    'fn f(x:number?):number {if not (x==null){return x} return 0}',
    'fn f(x:string?=null):string {if x==null{return ""} return x}',
    'fn f(x:number?) {while x!=null {print x+1 x=null}}',
    'variant V {N(number),Empty} fn f(v:V):number {match v { V.N(x){return x} V.Empty{return 0} }}',
    'record R{x:string?} fn f(r:R):string {r.x="ok" return r.x}',
    'fn minus(x:number,y:number=1):number{return x-y} f=minus print f(3)',
    'fn f(x:number):number {if x>0{y=1}else{y=2} return y}',
    'for i in range(1,4){if i==2{continue} print i+1}',
    'fn f(x:any):number{return x} print f("runtime")',
    'a=1 fn local(){a="local" print a} print a+1'
  ];
  for (const code of valid) assert.equal(run(['check','-'],code).stdout,'OK\n');

  const invalid = [
    ['fn f(u:string?):number{return len(u)}','string?'],
    ['fn f(x:number?):number{return x}','number?'],
    ['fn f(x:number?):number{if x!=null{return x}}','null'],
    ['fn f(x:number?):number{if x==null{return x}return 1}','null'],
    ['fn f(x:number?){if x!=null{x=null print x+1}}','null'],
    ['fn f(x:number?){if x!=null{repeat 2 {print x+1 x=null}}}','number?'],
    ['fn f(x:number?){if x!=null{g=fn(){x=null} g() print x+1}}','number?'],
    ['fn f(x:number?){if x==null or x>0{print x+1}}','null'],
    ['fn f(x:number):number{return "bad"}','string'],
    ['fn f(x:number="bad"){}','number'],
    ['print later(true) fn later(n:number){}','boolean'],
    ['f=fn(x:number):number{return x} print f("x")','string'],
    ['fn f(n:number){return fn(){print n+"x"}}','string'],
    ['fn f(n:number){} f()','аргументов'],
    ['n=1 n="s"','number'],
    ['record A{age:number} a=A{age:true}','A.age'],
    ['record A{age:number} a=A{age:3} print a.agge','A.agge'],
    ['record A{age:number} a=A{age:3} a["agge"]=4','A.agge'],
    ['record A{age:number} a=A{age:3} a.age="x"','number'],
    ['record A{age:number} fn f(a:A?){print a.age}','null'],
    ['record A{age:number?} fn f(a:A){if a.age!=null {a=A{age:null} print a.age+1}}','number?'],
    ['record A{x:string} record B{a:A} fn f(b:B){b.a.x=4}','string'],
    ['record A{x:string} record B{x:string} fn f(a:A){} f(B{x:"x"})','получен B'],
    ['import people print people.get().naem','people.User.naem'],
    ['variant V{N(number)} print V.N("bad")','V.N'],
    ['variant V{N(number)} fn f(v:V){match v {V.N(x){print x+"x"}}}','number'],
    ['variant V{N} fn f(v:V?){match v {V.N {print 0}}}','V?'],
    ['variant V{N,M} fn f(v:V){return match v {V.N=>1,V.M=>"bad"}}','ветвях'],
    ['print match 1 {_=>0}','вариант'],
    ['for i in range("3"){print i}','range'],
    ['for n in [1,2] {print n+"x"}','number'],
    ['if 1 { print 1 }','boolean'],
    ['print 1 + input()','string'],
    ['print [1]["x"]','Индекс'],
    ['print {1:2}','Ключ'],
    ['print unknown','unknown'],
    ['x=1 x()','Вызов'],
    ['print slice("hi",true)','number']
  ];
  const blocked = join(dir,'blocked'+ext);
  for (const [code,fragment] of invalid) {
    writeFileSync(src,'print "must not run"\n'+code);
    for (const args of [['check',src],['--strict',src],['build','--strict',src,'-o',blocked]]) {
      const r = run(args,'',1);
      assert.equal(r.stdout,'',code);
      assert.match(r.stderr,/Строка 2\. \[strict\]/,code+' '+r.stderr);
      assert.ok(r.stderr.includes(fragment),code+' '+r.stderr);
    }
    assert.ok(!existsSync(blocked));
  }
  const bad = 'print "dynamic"\nfn unused():number{return "bad"}';
  assert.equal(run(['-'],bad).stdout,'dynamic\n');
  writeFileSync(src,'\uFEFF// @mitq-strict\r\n'+bad);
  assert.match(run([src],'',1).stderr,/Строка 3\. \[strict\]/);
  assert.match(run(['build',src,'-o',exe],'',1).stderr,/\[strict\]/);
  assert.ok(readFileSync(exe).equals(original));
  writeFileSync(join(dir,'bad.mtq'),'fn f():number{\nreturn "bad"}');
  assert.match(run(['check','-'],'import bad',1).stderr,/Строка 2\. \[strict\] bad\.mtq:/);

  // A value read through a dynamic boundary still meets the runtime guard.
  writeFileSync(src,'// @mitq-strict\nfn read(x:any):number{return x} print read(input())');
  assert.equal(run(['check',src]).stdout,'OK\n');
  assert.match(run([src],'bad\n',1).stderr,/получен string/);
  run(['build',src,'-o',blocked]);
  assert.match(run([],'bad\n',1,blocked).stderr,/получен string/);
  for (const args of [['check'],['check',src,src],['--strict'],['build','--strict']]) run(args,'',1);
  console.log('Strict checks passed:',valid.length,'valid,',invalid.length,'errors in all three modes, examples, modules and runtime guards');
} finally {
  rmSync(dir,{recursive:true,force:true,maxRetries:10});
}
