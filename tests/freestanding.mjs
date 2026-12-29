import {spawnSync} from 'node:child_process';
import {chmodSync,copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const win=process.platform==='win32';
const ext=win?'.exe':'';
const name=win?'mitq-native.exe':(process.arch==='arm64'?'mitq-native-linux-arm64':'mitq-native-linux-amd64');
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
function checkImage(path){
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
  } else {
    assert.equal(b.toString('ascii',1,4),'ELF');
    assert.equal(b.readUInt16LE(56),1);
    assert.equal(b.readUInt32LE(64),1); // PT_LOAD only, no loader or shared libraries
  }
  return b;
}
try{
  mkdirSync(home);
  copyFileSync(join(root,'dist',name),seed);
  chmodSync(seed,0o755);
  copyFileSync(join(root,'dist',name+'.mtq'),join(dir,'compiler.mtq'));
  let compiler=seed;
  const baseline=checkImage(seed);
  for(let i=1;i<=3;i++){
    const next=join(dir,'compiler'+i+ext);
    run(compiler,['build','compiler.mtq','-o',next]);
    assert.ok(checkImage(next).equals(baseline),'Bootstrap mismatch '+i);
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
  compare('callback','fn inc(x){return x+1} fn dec(x){return x-1} a=[inc,dec] print a[num(input())](10)',[['0','11\n'],['1','9\n']]);
  compare('long','print input()',[['յ'.repeat(50000)+'\r\n','յ'.repeat(50000)+'\n']]);
  console.log('Dynamic arrays, imports, recursion, runtime function selection, UTF-8 and exclusive output passed');
  for(const flag of ['--console-only','--native']){
    const r=spawnSync(process.execPath,[join(root,'tests/test.mjs'),flag,compiler],{cwd:dir,env,encoding:'utf8',timeout:180000});
    assert.ifError(r.error);
    assert.equal(r.status,0,r.stderr);
    console.log(r.stdout.trim());
  }
}finally{
  rmSync(dir,{recursive:true,force:true,maxRetries:10});
}
