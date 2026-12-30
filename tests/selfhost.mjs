import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const ext=process.platform==='win32'?'.exe':'';
const seed=resolve(process.argv[2]||join(root,'dist','legacy','mitq'+ext));
const dir=mkdtempSync(join(tmpdir(),'mitq-self-'));
const source=readFileSync(join(root,'compiler/compiler.mtq'),'utf8');
const env={...process.env,PATH:'',MITQ_HOME:join(dir,'empty'),MITQ_CC:'invalid',MITQ_SDK:'missing'};
function run(tool,args,extra={}){
  const r=spawnSync(tool,args,{env:{...env,...extra},cwd:dir,encoding:'utf8',timeout:120000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr+r.stdout);
  return r.stdout;
}
try{
  writeFileSync(join(dir,'compiler.mtq'),source);
  let prev=seed;
  let reference;
  for(let n=1;n<=3;n++){
    const stage=join(dir,'stage'+n);
    mkdirSync(stage);
    const compiler=join(stage,'mitqc'+ext);
    run(prev,['build','compiler.mtq','-o',compiler]);
    const bytes=readFileSync(compiler);
    if(reference)assert.ok(bytes.equals(reference),'compiler output differs at stage '+n);
    assert.ok(!bytes.includes(Buffer.from('fn expression(minimum,depth)')));
    reference=bytes;
    prev=compiler;
  }
  console.log('Three identical compiler generations, no PATH, SDK or external templates');
  for(const file of ['test.mjs','build.mjs']){
    const args=[join(root,'tests',file)];
    if(file==='test.mjs')args.push('--native');
    console.log(run(process.execPath,[...args,seed],{MITQ_TEST_COMPILER:prev}).trim());
  }
  // Check that an edit to the MITQ backend actually changes the next compiler.
  // In this disposable copy only, emit subtraction for addition.
  const changed=source.replace('fn binaryOp(op) {','fn binaryOp(op) { if op=="+" { return 17 }');
  assert.notEqual(source,changed);
  writeFileSync(join(dir,'variant.mtq'),changed);
  const variant=join(dir,'variant'+ext), probe=join(dir,'probe'+ext);
  run(prev,['build','variant.mtq','-o',variant]);
  writeFileSync(join(dir,'probe.mtq'),'print 9+4');
  assert.equal(run(prev,['probe.mtq']).trim(),'13');
  assert.equal(run(variant,['probe.mtq']).trim(),'5');
  for(const abi of ['0','1','2']){
    const files=[abi+'.code',abi+'.data'];
    run(prev,['emit','probe.mtq',abi,...files]);
    const [text,data]=files.map(f=>readFileSync(join(dir,f)));
    assert.equal(data.readUInt32LE(0),0x3141544d);
    assert.equal(data.readUInt32LE(20),text.length);
    assert.equal(text.subarray(0,4).toString('hex')==='5f2403d5',abi==='2');
  }
  assert.ok(!readFileSync(join(dir,'0.code')).equals(readFileSync(join(dir,'1.code'))));
  console.log('Self-hosted interpreter and three target calling conventions passed');
  run(variant,['build','probe.mtq','-o',probe]);
  assert.equal(run(probe,[]).trim(),'5');
  console.log('Compiler source edit affected generated machine code');
  // Compare the MITQ backend with a separately assembled AAPCS64 fixture.
  // Run the emitter on the host, without executing foreign instructions.
  const fragment=source.split('source=__io("source")')[0].replace('target=__io("target")','target=2')
    +'\nprint prologue()+helper(21,71,196612,65538,1048577)+branchPrefix("zero")+displacement(68,80)+branchPrefix("nonzero")+displacement(76,24)+epilogue()\n';
  const emitter=join(dir,'emitter'+ext);
  writeFileSync(join(dir,'arm.mtq'),fragment);
  run(prev,['build','arm.mtq','-o',emitter]);
  const binary=spawnSync(emitter,['build','compiler.mtq'],{env,cwd:dir,timeout:30000});
  assert.equal(binary.status,0,binary.stderr.toString());
  assert.equal(binary.stdout.toString('hex'),
    '5f2403d5fd7bbea9fd030091f35301a9f30300aaf40301aae00313aae10880d2'+
    '820080d26200a0f24200c0f22200e0f2230080d20302a0f2905640f900023fd6'+
    '400000350300001440000034f3ffff17f35341a9fd7bc2a8c0035fd60a');
  console.log('MITQ AArch64 emitter matches the assembler fixture');
  // Exercise the Mach-O layout code even when the host is Windows or Linux.
  const layout=source.split('source=__io("source")')[0]+String.raw`
h=word(0xfeedfacfp0)+__io("zeros",12)+word(2)+word(88)+word(0)+word(0)
seg=word(25)+word(72)+"__LINKEDIT"+__io("zeros",22)+word(120)+__io("zeros",28)
sig=word(29)+word(16)+word(124)+word(4)
out=finishMach(h+seg+sig+"DATA"+"SIGN",145)
print readWord(out[0],64),readWord(out[0],80),readWord(out[0],112),size(out[1]),cut(out[1],15,19)
`;
  writeFileSync(join(dir,'layout.mtq'),layout);
  const check=join(dir,'layout'+ext);
  run(prev,['build','layout.mtq','-o',check]);
  assert.equal(run(check,['build','probe.mtq']).trim(),'16384 44 160 19 SIGN');
  console.log('Mach-O segment, alignment and signature fixture passed');
}finally{
  rmSync(dir,{recursive:true,force:true,maxRetries:12});
}
