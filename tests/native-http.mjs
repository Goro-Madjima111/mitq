import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {createServer, connect} from 'node:net';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';

const compiler=resolve(process.argv[2] || 'dist/mitq.exe');
const dir=mkdtempSync(join(tmpdir(),'mitq-http-'));
const options={cwd:dir,windowsHide:true,env:{...process.env,MITQ_HOME:join(dir,'home')}};
const src=join(dir,'backend.mtq');
const app=join(dir,process.platform==='win32'?'tasks.exe':'tasks');
const probe=createServer().listen(0,'127.0.0.1');
await once(probe,'listening');
const port=probe.address().port;
await new Promise(done=>probe.close(done));
const base='http://127.0.0.1:'+port;
const token=randomBytes(32).toString('hex');
const auth='Bearer '+token;
options.env.MITQ_PORT=String(port);
options.env.MITQ_API_TOKEN=token;
function run(...args) {
  const r=spawnSync(compiler,args,{...options,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr+r.stdout);
  return r.stdout;
}
async function withServer(exe,args,check) {
  const child=spawn(exe,args,options);
  let log='';
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>log+=chunk);
  try {
    for(let n=0;n<200 && !log.includes(base+'/tasks') && child.exitCode===null;n++)await delay(30);
    assert.ok(log.includes(base+'/tasks'),log+' exit '+child.exitCode);
    await check();
  } catch(e) {
    console.error(log,child.exitCode);
    throw e;
  } finally {
    if(child.exitCode===null){
      const stopped=once(child,'exit');
      child.kill();
      await stopped;
    }
  }
}
async function request(method,path,status,body) {
  const res=await fetch(base+path,{method,body,headers:{'Content-Type':'application/json',Authorization:auth},signal:AbortSignal.timeout(8000)});
  const data=await res.text();
  assert.equal(res.status,status,method+' '+path+' '+data);
  if(status===204)return assert.equal(data,'');
  assert.match(res.headers.get('Content-Type'),/application\/json/);
  return JSON.parse(data);
}
async function checkAuth() {
  const wrong=auth.slice(0,-1)+(auth.endsWith('1')?'2':'1');
  for(const header of [null,wrong,'Basic '+token,auth+'a',auth.slice(0,-1)]) {
    const res=await fetch(base+'/tasks',{method:'POST',headers:header ? {Authorization:header} : {},
      body:JSON.stringify({title:'No permission'}),signal:AbortSignal.timeout(4000)});
    assert.equal(res.status,401);
    assert.equal(res.headers.get('www-authenticate'),'Bearer realm="MITQ"');
    assert.deepEqual(await res.json(),{error:'unauthorized'});
  }
  const head='GET /health HTTP/1.1\r\nHost: localhost\r\n';
  await wire([head+'Authorization: '+auth+'\r\nauthorization: '+auth+'\r\n\r\n'],400);
  await wire([head+'aUtHoRiZaTiOn: bEaReR  '+token+'\r\n\r\n'],200);
  await wire(['GET /tasks?token='+token+' HTTP/1.1\r\nHost: localhost\r\n\r\n'],401);
}
function rejectConfig(exe,args,env,name) {
  const r=spawnSync(exe,args,{...options,env:{...options.env,...env},timeout:4000,encoding:'utf8'});
  assert.ifError(r.error);
  assert.equal(r.status,1);
  assert.ok(r.stderr.includes(name));
  assert.ok(!r.stderr.includes(token));
}
async function wire(lines,expected) {
  const socket=connect(port,'127.0.0.1');
  socket.setTimeout(5000,()=>socket.destroy(Error('socket timeout')));
  let response='';
  socket.on('data',s=>response+=s);
  const done=once(socket,'end');
  for(const line of lines) { socket.write(line); await delay(8); }
  await done;
  assert.ok(response.startsWith('HTTP/1.1 '+expected+' '),response);
}
try {
  run('install','http');
  assert.match(run('list'),/http 1.0.0/);
  const source=readFileSync(new URL('../examples/backend/main.mtq',import.meta.url),'utf8');
  writeFileSync(src,source);
  run('build',src,'-o',app);
  assert.ok(!readFileSync(app).includes(Buffer.from(token)));
  for(const [file,args] of [[compiler,[src]],[app,[]]]){
    for(const secret of [undefined,'','bad',token+'0','z'.repeat(64)])
      rejectConfig(file,args,{MITQ_API_TOKEN:secret},'MITQ_API_TOKEN');
    for(const invalid of ['0','65536','abc'])
      rejectConfig(file,args,{MITQ_PORT:invalid},'MITQ_PORT');
  }
  const item={id:1,title:'Հայերեն "тест"\n😃',done:false};
  await withServer(compiler,[src],async()=>{
    await checkAuth();
    assert.deepEqual(await request('GET','/health',200),{status:'ok'});
    assert.deepEqual(await request('GET','/tasks?sort=id',200),[]);
    for(const bad of ['{}','{"title":', '{"title":12}','{"title":"x","title":"y"}',
      '{"title":"\\ud800"}','{"title":"bad\\a"}',JSON.stringify({title:'x'.repeat(513)})])
      await request('POST','/tasks',400,bad);
    const created=await request('POST','/tasks',201,JSON.stringify({title:item.title}).replace('😃','\\ud83d\\ude03'));
    assert.deepEqual(created,item);
    assert.deepEqual(await request('GET','/tasks/1',200),item);
    await request('PATCH','/tasks/1',400,'{"done":"yes"}');
    item.done=true;
    assert.deepEqual(await request('PATCH','/tasks/1',200,'{"done":true}'),item);
    await request('DELETE','/tasks/42',404);
    await request('PUT','/tasks',405);
  });
  run('remove','http');
  rmSync(src);
  await withServer(app,[],async()=>{
    await checkAuth();
    assert.deepEqual(await request('GET','/tasks',200),[item]);
    const pending=join(dir,'mitq-data.json.tmp');
    writeFileSync(pending,'busy');
    await request('DELETE','/tasks/1',500);
    assert.equal(readFileSync(pending,'utf8'),'busy');
    assert.deepEqual(await request('GET','/tasks',200),[item]);
    rmSync(pending);
    const head='POST /tasks HTTP/1.1\r\nHost: localhost\r\nAuthorization: '+auth+'\r\n';
    await wire([head+'Content-Length: 0\r\nContent-Length: 9\r\n\r\n'],400);
    await wire([head+'Transfer-Encoding: chunked\r\n\r\n'],400);
    await wire([head+'Origin: https://example.org\r\n\r\n'],403);
    await wire([head+'Content-Length: 65537\r\n\r\n'],413);
    await wire([head+'Content-Length: 13\r\n\r','\n{"title":','"x"}'],201);
    await request('DELETE','/tasks/1',204);
    assert.deepEqual(await request('GET','/tasks',200),[{id:2,title:'x',done:false}]);
    await request('DELETE','/tasks/2',204);
    for(let i=0;i<120;i++)assert.deepEqual(await request('GET','/tasks',200),[]);
  });
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'mitq-data.json'),'utf8')),[3,[]]);
  // A local module from an older project should not be shadowed by a builtin.
  writeFileSync(join(dir,'http.mtq'),'fn json(v){return v + 1}');
  writeFileSync(src,'import http print http.json(41)');
  assert.equal(run(src).trim(),'42');
  const local=join(dir,process.platform==='win32'?'local.exe':'local');
  run('build',src,'-o',local);
  assert.equal(spawnSync(local,[],{...options,encoding:'utf8'}).stdout.trim(),'42');
  console.log('HTTP API OK: interpreter, native, bearer, port, JSON, storage, malformed input, restart');
} finally {
  rmSync(dir,{recursive:true,force:true,maxRetries:4});
}
