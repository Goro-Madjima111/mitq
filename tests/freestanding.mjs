import {checkMach,checkLinux} from './native-images.mjs';
import {spawnSync} from 'node:child_process';
import {chmodSync,copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const win=process.platform==='win32';
const ext=win?'.exe':'';
const name=win?'mitq-native.exe':'mitq-native-'+process.platform+'-'+(process.arch==='arm64'?'arm64':'amd64');
const dir=mkdtempSync(join(tmpdir(),'MITQ standalone '));
const seed=join(dir,'seed'+ext);
const home=join(dir,'пакеты');
const env={...process.env,MITQ_HOME:home,PATH:''};
function run(exe,args,input='',status=0){
  const r=spawnSync(exe,args,{cwd:dir,env,input,encoding:'utf8',timeout:60000});
  assert.ifError(r.error);
  assert.equal(r.status,status,r.stderr+r.stdout);
  return r.stdout;
}
function checkImage(path,mode='console'){
  const b=readFileSync(path);
  assert.ok(!b.includes(Buffer.from('MITQ-AOT-0001-RX')));
  if(win){
    const pe=b.readUInt32LE(60);
    assert.equal(b.readUInt32LE(pe),0x4550);
    const opt=pe+24;
    const address=rva=>{
      const table=opt+b.readUInt16LE(pe+20);
      for(let i=0;i<b.readUInt16LE(pe+6);i++){
        const row=table+i*40;
        const delta=rva-b.readUInt32LE(row+12);
        if(delta>=0&&delta<b.readUInt32LE(row+16))return b.readUInt32LE(row+20)+delta;
      }
      assert.fail('Bad import RVA');
    };
    const imp=address(b.readUInt32LE(opt+120));
    const dll=address(b.readUInt32LE(imp+12));
    assert.equal(b.toString('ascii',dll,b.indexOf(0,dll)),'KERNEL32.dll');
    assert.deepEqual(b.subarray(imp+20,imp+40),Buffer.alloc(20));
    assert.equal(b.readUInt32LE(opt+112+13*8),0);
  } else if(process.platform==='darwin'){
    checkMach(b,process.arch);
  } else {
    checkLinux(b,process.arch,mode);
  }
  return b;
}
try{
  mkdirSync(home);
  copyFileSync(join(root,'dist',name),seed);
  chmodSync(seed,0o755);
  copyFileSync(join(root,'dist',name+'.mtq'),join(dir,'compiler.mtq'));
  let compiler=seed;
  const baseline=checkImage(seed,'compiler');
  for(let i=1;i<=3;i++){
    const next=join(dir,'compiler'+i+ext);
    run(compiler,['build','compiler.mtq','-o',next]);
    assert.ok(checkImage(next,'compiler').equals(baseline),'Bootstrap mismatch '+i);
    compiler=next;
  }
  console.log('Three identical freestanding generations without templates or PATH');
  function compare(file,code,inputs){
    const src=join(dir,file+'.mtq'),app=join(dir,file+ext);
    writeFileSync(src,code);
    run(compiler,['build',src]);
    const image=checkImage(app);
    run(compiler,['build',src], '',1);
    assert.ok(readFileSync(app).equals(image));
    for(const [input,out] of inputs){
      assert.equal(run(compiler,[src],input),out);
      assert.equal(run(app,[],input),out);
    }
  }
  writeFileSync(join(home,'maths.mtq'),'fn twice(n){return n*2}');
  compare('динамика test',
    'import maths fn pick(items,i){return items[i]} a=[] repeat num(input()){ a=append(a,maths.twice(num(input()))) } print a,pick(a,num(input()))',
    [['1\n9\n0\n','[18] 18\n'],['3\n5\n7\n2\n1\n','[10, 14, 4] 14\n']]);
  writeFileSync(join(dir,'maths.mtq'),'fn twice(n){return n+n+1}');
  compare('local','import maths print maths.twice(20)',[['','41\n']]);
  compare('recursive','fn f(x){if x<=1{return 1} return x*f(x-1)} print f(num(input()))',[['6','720\n'],['2','2\n']]);
  writeFileSync(join(dir,'loops.mtq'),'fn total(n){s=0 for i in range(n){if i==1 {continue} s=s+i} return s}');
  compare('loop-module','import loops print loops.total(num(input()))',[['5','9\n'],['0','0\n']]);
  compare('loop-gc',
    'n=num(input()) for item in ["first"+"!", "last"+"!"] {i=0 while i<n {repeat 2 {break} for k in range(2){break} tmp=[i,[i+1]] i=i+1 continue} print item,i==n}',
    [['1000','first! true\nlast! true\n']]);
  assert.equal(run(join(dir,'loop-gc'+ext),[],'150000'),'first! true\nlast! true\n');
  compare('operators',readFileSync(join(root,'examples/operators.mtq'),'utf8'),[['','Grade B\nPoints 20\n']]);
  compare('defaults',readFileSync(join(root,'examples/defaults.mtq'),'utf8'),
    [['','250 AMD\n750 AMD\n700 USD\nGuest Anonymous Ani\n']]);
  writeFileSync(join(dir,'prices.mtq'),'fn twice(n){return n*2} fn total(price,count=2,cost=twice(price)*count){return cost}');
  compare('default-module','import prices f=prices.total print f(num(input())),prices.total(4,3),f(0,1,null)',[['5','20 24 null\n']]);
  compare('default-input','fn read(v=input()){return v} print read("given"),read(),read(null),read()',
    [['one\ntwo\n','given one null two\n']]);
  compare('default-gc',
    'fn work(n){repeat n {tmp=[n,["a"+"b"]]} return "!"} fn show(n,prefix=["a"+"b"],suffix=work(n)){return prefix[0]+suffix} print show(num(input()))',
    [['1000\n','ab!\n']]);
  assert.equal(run(join(dir,'default-gc'+ext),[],'150000\n'),'ab!\n');
  compare('anonymous',readFileSync(join(root,'examples/anonymous.mtq'),'utf8'),[['','12\n25\n13\n14\n']]);
  writeFileSync(join(dir,'transforms.mtq'),
    'fn apply(f,x){return f(x)} fn twice(n){return n*2} fn make(){return fn(n){return twice(n)+1}}');
  compare('anonymous-module',
    'import transforms f=transforms.make() print transforms.apply(fn(x){return x*x},num(input())),f(3)',
    [['6','36 7\n']]);
  compare('anonymous-gc',
    'fn make(){return [fn(x){return x+1},fn(x){return x*2}]} ops=make() repeat num(input()){tmp=[ops,["a"+"b"]]} print ops[num(input())](4)',
    [['1000\n0\n','5\n']]);
  assert.equal(run(join(dir,'anonymous-gc'+ext),[],'150000\n1\n'),'8\n');
  compare('closures',readFileSync(join(root,'examples/closures.mtq'),'utf8'),[['','1 2 11 5\n125\n']]);
  writeFileSync(join(dir,'stateful.mtq'),
    'fn scale(n){return n*2} fn make(start){return fn(delta=1){start+=delta return scale(start)}}');
  compare('closure-module',
    'import stateful a=stateful.make(num(input())) b=stateful.make(0) print a(),b(),a(3)',[['8','18 2 24\n']]);
  // Keep only a closure alive across collections. Discard cyclic graphs
  // while a sibling updates the captured dictionary through the same cell.
  compare('closure-gc',
    'fn cycle(){f=fn(){return f} return f} fn make(x){d={"s":x} return [fn(){d["s"]+="!"},fn(){return d["s"]}]} pair=make(input()) pair[0]() repeat num(input()){tmp=cycle()} pair[0]() print pair[1](),tmp()==tmp',
    [['hello\n500\n','hello!! true\n']]);
  assert.equal(run(join(dir,'closure-gc'+ext),[],'hello\n150000\n'),'hello!! true\n');
  compare('annotations',readFileSync(join(root,'examples/annotations.mtq'),'utf8'),
    [['','250 750\nGuest Ani\n25\n11 14\n']]);
  compare('records',readFileSync(join(root,'examples/records.mtq'),'utf8'),
    [['','User Ani\n24 25\nnull ani@example.com\n']]);
  writeFileSync(join(dir,'models.mtq'),'record User{name:string} fn make(name:string):User{return User{name:name}} fn label(u:User):string{return u.name}');
  compare('record-module',
    'import models record User{name:string} fn same(u:models.User):models.User{return u} a=models.User{name:input()} print type(a),models.label(same(a)),models.make("Bob").name,type(User{name:"Jen"})',
    [['Ani','models.User Ani Bob User\n']]);
  compare('record-gc',
    'record State{count:number,label:string} fn make(s:State){return fn(){s.count+=1 return s}} get=make(State{label:input()+"!",count:3}) repeat num(input()){tmp=State{count:1,label:"x"}} print get().label,get().count',
    [['Ani\n500\n','Ani! 5\n']]);
  assert.equal(run(join(dir,'record-gc'+ext),[],'Ani\n150000\n'),'Ani! 5\n');
  compare('variants',readFileSync(join(root,'examples/variants.mtq'),'utf8'),
    [['','Value: 4\nError: Division by zero\nWaiting\n10\n']]);
  writeFileSync(join(dir,'choices.mtq'),
    'variant Choice{Some(value:string),None} fn make(s:string):Choice{if s=="" {return Choice.None} return Choice.Some(s)} fn label(c:Choice):string{return match c{Choice.Some(x)=>x,Choice.None=>"empty"}}');
  compare('variant-module',
    'import choices fn show(c:choices.Choice){match c{choices.Choice.Some(s){print s} choices.Choice.None{print "none"}}} show(choices.make(input())) print choices.label(choices.Choice.Some("ok"))',
    [['Ani\n','Ani\nok\n'],['\n','none\nok\n']]);
  compare('variant-gc',
    'variant V{Data(array),None} fn churn(n){repeat n{t=V.Data([1,2,3])} return 5} item=V.Data([input()+"!"]) repeat num(input()){tmp=V.Data([1,2])} print match item{V.Data(a)=>a[0],V.None=>"lost"},match V.Data(["ok"+"!",churn(500)]){V.Data(v)=>v,_=>null}',
    [['Ani\n1000\n','Ani! [ok!, 5]\n']]);
  assert.equal(run(join(dir,'variant-gc'+ext),[],'Ani\n150000\n'),'Ani! [ok!, 5]\n');
  writeFileSync(join(dir,'typed.mtq'),
    'fn apply(x:number,f:function):number{return f(x)} fn wrong(x):boolean{return x}');
  compare('typed-module',
    'import typed call=typed.apply print call(num(input()),fn(x:number):number{return x*2})',
    [['21','42\n']]);
  for (const [src,diagnostic] of [
    ['import choices variant Choice{None} choices.label(Choice.None)',/choices\.Choice.*получен Choice/],
    ['import models record User{name:string} models.label(User{name:input()})',/models\.User.*получен User/],
    ['import typed typed.apply(input(),len)',/typed\.apply.*number.*string/],
    ['import typed typed.wrong(input())',/typed\.wrong.*boolean.*string/]
  ]) {
    const source=join(dir,'typed-error.mtq'), app=join(dir,'typed-error'+ext);
    writeFileSync(source,src);
    run(compiler,['build',source,'-o',app]);
    const options={cwd:dir,env,input:'42\n',encoding:'utf8',timeout:10000};
    const vm=spawnSync(compiler,[source],options), native=spawnSync(app,[],options);
    assert.equal(vm.status,1);
    assert.equal(native.status,1);
    assert.match(vm.stderr,diagnostic);
    assert.equal(native.stderr,vm.stderr);
    rmSync(app);
  }
  compare('dictionaries',readFileSync(join(root,'examples/dictionaries.mtq'),'utf8'),
    [['','Ani 3\nAram 2\nMariam 1\n[title, results]\nfalse\n2 3\n']]);
  writeFileSync(join(dir,'catalog.mtq'),'fn lookup(d,k){if has(d,k){return d[k]} return getOr(d,k,"missing")}');
  compare('dict-module','import catalog print catalog.lookup({"Ani":5},input())',[['Ani','5\n'],['Aram','missing\n']]);
  compare('dict-gc',
    'd={input()+"!":[{"value":"a"+"b"}]} original=d for k in d {repeat num(input()) {tmp={k:[1,2,3]}} d[k][0]["value"]+="!" print k,d[k][0]["value"],original[k][0]["value"]}',
    [['hi\n1000\n','hi! ab! ab\n']]);
  assert.equal(run(join(dir,'dict-gc'+ext),[],'hi\n150000\n'),'hi! ab! ab\n');
  compare('types',readFileSync(join(root,'examples/types.mtq'),'utf8'),
    [['','Price pending\nPrice: 0 USD\nPrice: 12.5 USD\nPrice: 30 USD\nInvalid price\ntrue null\nfalse 0\n']]);
  writeFileSync(join(dir,'convert.mtq'),'fn label(x){if x==null {return "none"} return type(x)+"="+str(num(x))}');
  compare('type-module','import convert print convert.label(null),convert.label(input())',[['12.50\n','none string=12.5\n']]);
  compare('str-gc','value=input() label=str([null,value,1.25]) repeat num(input()) {tmp=str([true,1])} print label=="[null, "+value+", 1.25]"',
    [['Ա'.repeat(60000)+'\n2000\n','true\n']]);
  assert.equal(run(join(dir,'str-gc'+ext),[],'Hello\n150000\n'),'true\n');
  compare('sequences',readFileSync(join(root,'examples/sequences.mtq'),'utf8'),
    [['','4 9 🙂\nя🙂 3\nweb / old / desktop\nweb / native / api\nMITQ: web + native\n']]);
  writeFileSync(join(dir,'tags.mtq'),'fn clean(s){return join(replace(split(s,","),"old","new"),"/")}');
  compare('sequence-module','import tags print tags.clean(input())',[['Ա,old,🙂','Ա/new/🙂\n']]);
  compare('sequence-gc',
    's=input() a=split(s,"") b=slice(a,1,-1) repeat num(input()) {tmp=replace(a,"x","y")} print join(a)==s,join(b),find(s,"🙂"),byteLen(s)',
    [['xԱ🙂яx\n2000\n','true Ա🙂я 2 10\n']]);
  assert.equal(run(join(dir,'sequence-gc'+ext),[],'xԱ🙂яx\n150000\n'),'true Ա🙂я 2 10\n');
  compare('update-gc',
    'fn work(n){repeat n {tmp=[n,[n+1]]} return "!"} a=[["a"+"b"]] a[num(input())][num(input())]+=work(num(input())) print a[0][0],input()',
    [['0\n0\n1000\nlast\n','ab! last\n']]);
  assert.equal(run(join(dir,'update-gc'+ext),[],'0\n0\n150000\nlast\n'),'ab! last\n');
  compare('callback','fn inc(x){return x+1} fn dec(x){return x-1} a=[inc,dec] print a[num(input())](10)',[['0','11\n'],['1','9\n']]);
  compare('long','print input()',[['յ'.repeat(50000)+'\r\n','յ'.repeat(50000)+'\n']]);
  console.log('Dynamic arrays, imports, recursion, runtime function selection, UTF-8 and exclusive output passed');
  compare('gc',
    'fn churn(a){local=[a,["still"+" here",4.125]] i=0 repeat num(input()){tmp=[i,[i+1,"hi"+"!"]] tmp[1][0]=i i=i+1} return [local,tmp]} keep=[[42.5,"Ա"+"Բ"]] print ["prefix"+"!",churn(keep)],keep',
    [['30000\n','[prefix!, [[[[42.5, ԱԲ]], [still here, 4.125]], [29999, [29999, hi!]]]] [[42.5, ԱԲ]]\n']]);
  assert.equal(run(join(dir,'gc'+ext),[],'750000\n'),'[prefix!, [[[[42.5, ԱԲ]], [still here, 4.125]], [749999, [749999, hi!]]]] [[42.5, ԱԲ]]\n');
  console.log('GC preserved active frames, nested arrays, aliases and expression temporaries');
  for(const flag of ['', '--native']){
    const r=spawnSync(process.execPath,[join(root,'tests/test.mjs'),...(flag?[flag]:[]),compiler],{cwd:dir,env,encoding:'utf8',timeout:180000});
    assert.ifError(r.error);
    assert.equal(r.status,0,r.stderr);
    console.log(r.stdout.trim());
  }
}finally{
  rmSync(dir,{recursive:true,force:true,maxRetries:10});
}
