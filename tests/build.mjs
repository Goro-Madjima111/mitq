import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const exe=resolve(process.argv[2] || 'dist/legacy/mitq.exe');
const cwd=mkdtempSync(join(tmpdir(),'mitq-build-'));
const home=join(cwd,'packages');
function run(path,args,success=true){
  if(args[0]==='build'&&process.env.MITQ_TEST_COMPILER)path=process.env.MITQ_TEST_COMPILER;
  const result=spawnSync(path,args,{cwd,env:{...process.env,MITQ_HOME:home,
    PATH:'',MITQ_CC:'compiler-must-not-run',MITQ_SDK:'no-sdk'},encoding:'utf8',timeout:30000});
  assert.ifError(result.error);
  assert.equal(result.status===0,success,result.stderr+result.stdout);
  return result.stdout;
}
try {
  writeFileSync(join(cwd,'maths.mtq'),'// PRIVATE_PACKAGE_COMMENT\nfn square(x){return x*x}');
  run(exe,['install','maths.mtq']);
  const src=join(cwd,'тест файл.mtq');
  writeFileSync(src,'// PRIVATE_MAIN_COMMENT\nimport maths print "Միտք", maths.square(7)');
  const app=join(cwd,'тест файл'+(process.platform==='win32'?'.exe':''));
  assert.equal(run(exe,['build',src]).trim(),'Built '+app);
  const bytes=readFileSync(app);
  if(process.platform==='win32'||process.platform==='linux'){
    const tiny=join(cwd,process.platform==='win32'?'tiny.exe':'tiny');
    writeFileSync(join(cwd,'tiny.mtq'),'price=120 total=0 repeat 3 {total=total+price} if total>=300 {print "Միտք",total*0.9} else {print false}');
    run(exe,['build','tiny.mtq','-o',tiny]);
    assert.equal(run(tiny,[]),'Միտք 324\n');
    const image=readFileSync(tiny);
    assert.ok(image.length<=2048 && !image.includes(Buffer.from('MITQ-AOT')));
    if(process.platform==='win32'){
      const opt=image.readUInt32LE(60)+24;
      const sections=opt+240;
      const offset=rva=>{
        for(let i=sections;i<sections+120;i+=40){
          const n=rva-image.readUInt32LE(i+12);
          if(n>=0&&n<image.readUInt32LE(i+16))return n+image.readUInt32LE(i+20);
        }
        assert.fail('unmapped import');
      };
      const imp=offset(image.readUInt32LE(opt+120));
      const dll=offset(image.readUInt32LE(imp+12));
      assert.equal(image.toString('ascii',dll,image.indexOf(0,dll)),'KERNEL32.dll');
      assert.deepEqual(image.subarray(imp+20,imp+40),Buffer.alloc(20));
    }else{
      assert.equal(image.readUInt16LE(56),1);
      assert.equal(image.readUInt32LE(64),1);
    }
  }
  const strict='// @mitq-standalone\n';
  const rejected=join(cwd,process.platform==='win32'?'rejected.exe':'rejected');
  writeFileSync(join(cwd,'strict.mtq'),strict+'print num(input())');
  run(exe,['build','strict.mtq','-o',rejected],false);
  assert.ok(!existsSync(rejected));
  if(['linux','win32'].includes(process.platform)){
    const contacts=join(cwd,process.platform==='win32'?'contacts.exe':'contacts');
    const sample=readFileSync(new URL('../examples/contacts.mtq',import.meta.url),'utf8');
    writeFileSync(join(cwd,'contacts.mtq'),strict+sample);
    run(exe,['build','contacts.mtq','-o',contacts]);
    const binary=readFileSync(contacts);
    assert.ok(!binary.includes(Buffer.from('MITQ-AOT')));
    for(const name of ['Anna','Արամ','x'.repeat(65536)]){
      const input=name+'\r\nParis\nAnn\nLondon';
      const r=spawnSync(contacts,[],{input,encoding:'utf8',timeout:10000});
      assert.ifError(r.error);
      assert.equal(r.status,0,r.stderr);
      assert.equal(r.stdout,'Name: City: Name: City: 2 '+name+' / Yerevan\n[['+name+', Paris], [Ann, London]]\n');
    }
    const funcs=join(cwd,process.platform==='win32'?'functions.exe':'functions');
    writeFileSync(join(cwd,'functions.mtq'),strict+readFileSync(new URL('../examples/functions.mtq',import.meta.url),'utf8'));
    run(exe,['build','functions.mtq','-o',funcs]);
    assert.equal(run(funcs,[]),'25\n36\n14\n64\n18\n');
    console.log('Strict standalone builds, higher-order calls and nested array copies passed');
    const lines=join(cwd,process.platform==='win32'?'lines.exe':'lines');
    writeFileSync(join(cwd,'lines.mtq'),'a=input("Name: ") alias=a a=input() print alias+"!",a,alias');
    run(exe,['build','lines.mtq','-o',lines]);
    const image=readFileSync(lines);
    assert.ok(!image.includes(Buffer.from('MITQ-AOT')));
    if(process.platform==='win32'){
      for(const name of ['VirtualAlloc','VirtualFree','ReadFile','WriteFile'])
        assert.ok(image.includes(Buffer.from(name)));
      assert.ok(!/msvcrt|ucrtbase/i.test(image.toString('latin1')));
    } else {
      assert.equal(image.readUInt16LE(56),1);
      assert.equal(image.readUInt32LE(64),1);
    }
    function verify(input,a,b){
      const r=spawnSync(lines,[],{cwd,input,encoding:'utf8',env:{...process.env,PATH:''},timeout:10000});
      assert.ifError(r.error);
      assert.equal(r.status,0,r.stderr);
      assert.equal(r.stdout,'Name: '+a+'! '+b+' '+a+'\n');
    }
    verify('','','');
    verify('\n\n','','');
    verify('Միտք\r\nмир','Միտք','мир');
    for(const n of [1023,1024,4095,4096,4097,65536,256000]){
      const a='x'.repeat(n), b='յ'.repeat(4097);
      verify(a+'\r\n'+b+'\n',a,b);
    }
    console.log('Native line allocation, growth, aliases, UTF-8 and EOF passed');
  }
  for(const token of ['PRIVATE_MAIN_COMMENT','PRIVATE_PACKAGE_COMMENT','main.mtq','mitq install','maths.mtq'])
    assert.ok(!bytes.includes(Buffer.from(token)),token);
  run(exe,['build',src],false);
  assert.deepEqual(readFileSync(app),bytes);
  writeFileSync(join(cwd,'local.mtq'),'// PRIVATE_LOCAL_COMMENT\nfn twice(x){return x*2}');
  writeFileSync(src,'import local print local.twice(21)');
  const localApp=join(cwd,'local-app'+(process.platform==='win32'?'.exe':''));
  run(exe,['build',src,'-o',localApp]);
  assert.ok(!readFileSync(localApp).includes(Buffer.from('PRIVATE_LOCAL_COMMENT')));
  assert.equal(run(localApp,[]).trim(),'42');
  writeFileSync(src,'n=0\n'+'n=n+1\n'.repeat(1200)+'print n');
  const large=join(cwd,'large'+(process.platform==='win32'?'.exe':''));
  run(exe,['build',src,'-o',large]);
  assert.equal(run(large,[]).trim(),'1200');
  writeFileSync(src,'print (');
  run(exe,['build',src,'-o','invalid'],false);
  assert.ok(!existsSync(join(cwd,'invalid'))&&!existsSync(join(cwd,'invalid.exe')));
  writeFileSync(src,'print 1/0');
  run(exe,['build',src,'-o','other']);
  assert.ok(existsSync(join(cwd,process.platform==='win32'?'other.exe':'other')));
  rmSync(src);
  rmSync(home,{recursive:true});
  rmSync(join(cwd,'maths.mtq'));
  assert.equal(run(app,[]).trim(),'Միտք 49');
  assert.ok(!existsSync(home));
  console.log('Standalone CLI, embedded package, Unicode, syntax and overwrite checks passed');
} finally {rmSync(cwd,{recursive:true,force:true,maxRetries:10});}
