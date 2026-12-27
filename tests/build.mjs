import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const exe=resolve(process.argv[2] || 'dist/mitq.exe');
const cwd=mkdtempSync(join(tmpdir(),'mitq-build-'));
const home=join(cwd,'packages');
function run(path,args,success=true){
  const result=spawnSync(path,args,{cwd,env:{...process.env,MITQ_HOME:home},encoding:'utf8',timeout:180000});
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
  assert.ok(!run(exe,['build',src]).includes('49'));
  const bytes=readFileSync(app);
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
