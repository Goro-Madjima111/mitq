import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {once} from 'node:events';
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
  const res=await fetch(base+path,{method,body,headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000)});
  const data=await res.text();
  assert.equal(res.status,status,method+' '+path+' '+data);
  if(status===204)return assert.equal(data,'');
  assert.match(res.headers.get('Content-Type'),/application\/json/);
  return JSON.parse(data);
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
  writeFileSync(src,source.replaceAll('8080',String(port)));
  run('build',src,'-o',app);
  const item={id:1,title:'Հայերեն "тест"\n😃',done:false};
  await withServer(compiler,[src],async()=>{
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
    assert.deepEqual(await request('GET','/tasks',200),[item]);
    const pending=join(dir,'mitq-data.json.tmp');
    writeFileSync(pending,'busy');
    await request('DELETE','/tasks/1',500);
    assert.equal(readFileSync(pending,'utf8'),'busy');
    assert.deepEqual(await request('GET','/tasks',200),[item]);
    rmSync(pending);
    const head='POST /tasks HTTP/1.1\r\nHost: localhost\r\n';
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
  console.log('HTTP API OK: interpreter, native, JSON, storage, malformed input, restart');
} finally {
  rmSync(dir,{recursive:true,force:true,maxRetries:4});
}
