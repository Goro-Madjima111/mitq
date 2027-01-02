import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {once} from 'node:events';
import {randomBytes,createHmac,pbkdf2Sync} from 'node:crypto';
import {createServer, connect} from 'node:net';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';

const compiler=resolve(process.argv[2] || 'dist/mitq.exe');
const dir=mkdtempSync(join(tmpdir(),'mitq-http-'));
const options={cwd:dir,windowsHide:true,env:{...process.env,MITQ_HOME:join(dir,'home')}};
const src=join(dir,'backend.mtq');
const app=process.argv[3]?resolve(process.argv[3]):join(dir,process.platform==='win32'?'tasks.exe':'tasks');
const probe=createServer().listen(0,'127.0.0.1');
await once(probe,'listening');
const port=probe.address().port;
await new Promise(done=>probe.close(done));
const base='http://127.0.0.1:'+port;
const token=randomBytes(32).toString('hex');
let auth='Bearer '+token;
options.env.MITQ_PORT=String(port);
options.env.MITQ_API_TOKEN=token;
// Never inherit a developer's database. PostgreSQL tests run in fresh
// randomly named schemas in an explicitly selected test database.
const pg=process.env.MITQ_TEST_POSTGRES==='1';
const schemas=[];
const inspector=join(dir,process.platform==='win32'?'inspect.exe':'inspect');
delete options.env.MITQ_DATABASE_URL;
if(pg)options.env.MITQ_DATABASE_URL='postgresql:';
function sql(statement,query=false){
  const r=spawnSync(inspector,[],{...options,input:(query?'query':'exec')+'\n'+statement+'\n',encoding:'utf8',timeout:8000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr);
  const result=JSON.parse(r.stdout);
  assert.notEqual(result,false,statement);
  return result;
}
function freshDB(name){
  if(!pg){
    if(name!=='default')options.env.MITQ_DATABASE_URL='sqlite:'+name+'.sqlite3';
    return;
  }
  const schema='mitq_test_'+randomBytes(10).toString('hex');
  sql('CREATE SCHEMA '+schema);
  schemas.push(schema);
  options.env.PGOPTIONS='-csearch_path='+schema;
  assert.deepEqual(sql('SELECT current_schema()',true),[[schema]]);
}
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
  const simple=join(dir,'service.mtq');
  const service=join(dir,process.platform==='win32'?'service.exe':'service');
  writeFileSync(simple,'import http http.requireBearer() port=http.port(8080) http.listen(port) print "http://127.0.0.1:"+http.json(port)+"/tasks" repeat 100 { r=http.accept() http.respond(200,"[]") }');
  run('build',simple,'-o',service);
  for(const [file,args] of [[compiler,[simple]],[service,[]]]){
    rejectConfig(file,args,{MITQ_API_TOKEN:'invalid'},'MITQ_API_TOKEN');
    await withServer(file,args,checkAuth);
  }
  run('install','db');
  const inspectSource=join(dir,'inspect.mtq');
  writeFileSync(inspectSource,'import db import http c=db.connect("sqlite:mitq-data.sqlite3") mode=input() sql=input() if mode=="query" { print http.json(db.query(c,sql)) } else { print http.json(db.exec(c,sql)) } db.close(c)');
  run('build',inspectSource,'-o',inspector);
  freshDB('default');
  run('install','auth');
  assert.match(run('list'),/auth 1.0.0/);
  const secret=randomBytes(32);
  const password='English-Test!09_'+randomBytes(8).toString('hex');
  const adminPassword='Admin!'+randomBytes(18).toString('hex');
  options.env.MITQ_JWT_SECRET=secret.toString('hex');
  options.env.MITQ_ADMIN_PASSWORD=adminPassword;
  const account=(login,pass=password)=>JSON.stringify({login,password:pass,role:'admin'});
  async function login(name,pass=password){
    const session=await request('POST','/auth/login',200,account(name,pass));
    assert.equal(session.token_type,'Bearer');
    assert.equal(session.expires_in,900);
    const [header,payload,sig]=session.access_token.split('.');
    const decode=part=>JSON.parse(Buffer.from(part,'base64url'));
    assert.deepEqual(decode(header),{alg:'HS256',typ:'JWT'});
    assert.equal(sig,createHmac('sha256',secret).update(header+'.'+payload).digest('base64url'));
    const claims=decode(payload);
    assert.equal(claims.sub,name);
    assert.equal(claims.role,session.user.role);
    assert.equal(claims.exp-claims.iat,900);
    assert.ok(Math.abs(Date.now()/1000-claims.iat)<15);
    return 'Bearer '+session.access_token;
  }
  const source=readFileSync(new URL('../examples/backend/main.mtq',import.meta.url),'utf8');
  writeFileSync(src,source);
  if(!process.argv[3])run('build',src,'-o',app);
  const invalidURL=spawnSync(app,[],{...options,env:{...options.env,MITQ_DATABASE_URL:'invalid:unconfigured'},timeout:4000,encoding:'utf8'});
  assert.ifError(invalidURL.error);
  assert.match(invalidURL.stdout+invalidURL.stderr,/Cannot open MITQ_DATABASE_URL/);
  assert.ok(!existsSync(join(dir,'mitq-data.sqlite3')));
  assert.ok(!readFileSync(app).includes(Buffer.from(token)));
  for(const [file,args] of [[compiler,[src]],[app,[]]]){
    for(const secret of [undefined,'','bad',token+'0','z'.repeat(64)])
      rejectConfig(file,args,{MITQ_JWT_SECRET:secret},'MITQ_JWT_SECRET');
    for(const invalid of ['0','65536','abc'])
      rejectConfig(file,args,{MITQ_PORT:invalid},'MITQ_PORT');
  }
  rejectConfig(app,[],{MITQ_ADMIN_PASSWORD:'weak'},'MITQ_ADMIN_PASSWORD');
  rejectConfig(app,[],{MITQ_ADMIN_PASSWORD:password+'Я'},'MITQ_ADMIN_PASSWORD');
  assert.ok(!readFileSync(app).includes(Buffer.from(options.env.MITQ_JWT_SECRET)));
  let beforeUpgrade;
  const item={id:1,owner:'alice',title:'Հայերեն "тест"\n😃',done:false};
  await withServer(compiler,[src],async()=>{
    await request('GET','/tasks',401);
    await request('POST','/auth/register',409,account('admin'));
    await request('POST','/auth/register',400,account('Bad login'));
    await request('POST','/auth/register',400,account('alice','short'));
    for(const bad of [password+'Я',password+'ա',password+'😃',password+'\t','123456789012345!', 'a'.repeat(129)])
      await request('POST','/auth/register',400,account('invalid',bad));
    const alice=await request('POST','/auth/register',201,account('alice'));
    assert.deepEqual(alice,{login:'alice',role:'user'});
    await request('POST','/auth/register',409,account('alice'));
    await request('POST','/auth/register',201,account('bob'));
    const bad=await request('POST','/auth/login',401,account('alice',password+'!'));
    assert.deepEqual(await request('POST','/auth/login',401,account('unknown')),bad);
    auth=await login('alice');
    assert.deepEqual(await request('GET','/auth/me',200),alice);
    await request('GET','/admin/users',403);
    await request('PATCH','/admin/users',403,JSON.stringify({login:'alice',role:'admin'}));
    beforeUpgrade=auth;
    const original=auth;
    auth=auth.slice(0,-1)+(auth.endsWith('X')?'Y':'X');
    await request('GET','/auth/me',401);
    const [header,payload]=original.slice(7).split('.');
    const data=JSON.parse(Buffer.from(payload,'base64url'));
    for(const invalid of [{exp:1,iat:-899},{iss:'other'},{aud:'other'},{ver:0},{role:'admin'}]){
      const bytes=header+'.'+Buffer.from(JSON.stringify({...data,...invalid})).toString('base64url');
      auth='Bearer '+bytes+'.'+createHmac('sha256',secret).update(bytes).digest('base64url');
      await request('GET','/auth/me',401);
    }
    auth=original;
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
  const file=join(dir,'mitq-data.json');
  assert.equal(existsSync(file),false);
  if(!pg)assert.ok(existsSync(join(dir,'mitq-data.sqlite3')));
  const users=sql('SELECT login,password_hash,role,session_version FROM mitq_users ORDER BY signup_order',true);
  const saved=JSON.stringify(users);
  assert.ok(!saved.includes(password)&&!saved.includes(adminPassword)&&!saved.includes(auth.slice(7)));
  assert.notEqual(users[1][1],users[2][1]);
  const [kind,rounds,salt,hash]=users[1][1].split('$');
  assert.equal(kind,'pbkdf2-sha256');
  assert.equal(rounds,'600000');
  assert.equal(salt.length,32);
  assert.equal(pbkdf2Sync(password,Buffer.from(salt,'hex'),600000,32,'sha256').toString('hex'),hash);
  delete options.env.MITQ_ADMIN_PASSWORD;
  run('remove','db');
  run('remove','auth');
  run('remove','http');
  rmSync(src);
  await withServer(app,[],async()=>{
    const aliceSession=auth;
    auth=await login('bob');
    const bobSession=auth;
    assert.deepEqual(await request('GET','/tasks',200),[]);
    for(const method of ['GET','PATCH','DELETE'])await request(method,'/tasks/1',404);
    auth=await login('admin',adminPassword);
    const administrator=auth;
    const list=await request('GET','/admin/users',200);
    assert.equal(list.length,3);
    assert.deepEqual(list[1],{login:'alice',role:'user'});
    await request('PATCH','/admin/users',403,JSON.stringify({login:'admin',role:'user'}));
    await request('PATCH','/admin/users',400,JSON.stringify({login:'bob',role:'bad'}));
    await request('PATCH','/admin/users',200,JSON.stringify({login:'bob',role:'admin'}));
    auth=bobSession;
    await request('GET','/tasks',401);
    auth=await login('bob');
    await request('GET','/admin/users',200);
    assert.deepEqual(await request('GET','/tasks',200),[item]);
    const upgraded=auth;
    auth=administrator;
    await request('PATCH','/admin/users',200,JSON.stringify({login:'bob',role:'user'}));
    auth=upgraded;
    await request('GET','/admin/users',401);
    auth=aliceSession;
    assert.deepEqual(await request('GET','/tasks',200),[item]);
    sql('CREATE TABLE delete_guard (task_id BIGINT REFERENCES mitq_tasks(id))');
    sql('INSERT INTO delete_guard VALUES (1)');
    await request('DELETE','/tasks/1',500);
    assert.deepEqual(await request('GET','/tasks',200),[item]);
    sql('DROP TABLE delete_guard');
    // Reject the second write of task creation, after the INSERT.
    sql(pg?'ALTER TABLE mitq_meta ADD CONSTRAINT stop_id CHECK (next_id<=2)':
      "CREATE TRIGGER stop_id BEFORE UPDATE ON mitq_meta WHEN NEW.next_id>2 BEGIN SELECT RAISE(ABORT,'blocked'); END");
    await request('POST','/tasks',500,'{"title":"must roll back"}');
    assert.deepEqual(await request('GET','/tasks',200),[item]);
    sql(pg?'ALTER TABLE mitq_meta DROP CONSTRAINT stop_id':'DROP TRIGGER stop_id');
    const head='POST /tasks HTTP/1.1\r\nHost: localhost\r\nAuthorization: '+auth+'\r\n';
    await wire([head+'Content-Length: 0\r\nContent-Length: 9\r\n\r\n'],400);
    await wire([head+'Transfer-Encoding: chunked\r\n\r\n'],400);
    await wire([head+'Origin: https://example.org\r\n\r\n'],403);
    await wire([head+'Content-Length: 65537\r\n\r\n'],413);
    await wire([head+'Content-Length: 13\r\n\r','\n{"title":','"x"}'],201);
    await request('DELETE','/tasks/1',204);
    assert.deepEqual(await request('GET','/tasks',200),[{id:2,title:'x',done:false,owner:'alice'}]);
    await request('DELETE','/tasks/2',204);
    for(let i=0;i<120;i++)assert.deepEqual(await request('GET','/tasks',200),[]);
    await request('POST','/auth/logout',204);
    await request('GET','/tasks',401);
    for(const [name,pass] of [['minimum','A'+'0'.repeat(14)],['maximum','x'+'! '.repeat(63)+'~']]){
      await request('POST','/auth/register',201,account(name,pass));
      await login(name,pass);
    }
    for(const bad of ['a'.repeat(14),password+'Я','0'.repeat(15)])
      await request('POST','/auth/register',400,account('invalid',bad));
    for(let i=0;i<10;i++)await request('POST','/auth/login',401,account('guest','short'));
    await request('POST','/auth/login',429,account('guest','short'));
  });
  assert.deepEqual(sql('SELECT next_id FROM mitq_meta',true),[['3']]);
  await withServer(app,[],async()=>await request('GET','/auth/me',401));
  assert.equal(existsSync(file),false);

  // Two-field snapshots predate accounts. An absent admin is reserved
  // until its first bootstrap. The old file stays byte-for-byte intact.
  freshDB('legacy');
  const previous=JSON.stringify([8,[[7,'previous',true]]]);
  writeFileSync(file,previous);
  await withServer(app,[],async()=>{
    await request('POST','/auth/register',409,account('admin'));
    await request('POST','/auth/login',401,account('admin',adminPassword));
  });
  options.env.MITQ_ADMIN_PASSWORD=adminPassword;
  await withServer(app,[],async()=>{
    auth=await login('admin',adminPassword);
    assert.deepEqual(await request('GET','/tasks',200),[{id:7,title:'previous',done:true,owner:'admin'}]);
    await request('DELETE','/tasks/7',204);
  });
  assert.equal(readFileSync(file,'utf8'),previous);
  await withServer(app,[],async()=>assert.deepEqual(await request('GET','/tasks',200),[]));

  // A real hash and a still-live signed JWT must survive a JSON upgrade.
  freshDB('upgrade');
  const snapshot=[42,[[12,"Alice's task",false,'alice']],[['alice',users[1][1],'user',1],['bob',users[2][1],'admin',4],['admin',users[0][1],'admin',1]]];
  const broken=structuredClone(snapshot);
  broken[1].push([13,'orphan',true,'nobody']);
  writeFileSync(file,JSON.stringify(broken));
  const failed=spawnSync(app,[],{...options,timeout:5000,encoding:'utf8'});
  assert.ifError(failed.error);
  assert.match(failed.stdout+failed.stderr,/Cannot initialize/);
  assert.equal(readFileSync(file,'utf8'),JSON.stringify(broken));
  writeFileSync(file,JSON.stringify(snapshot));
  options.env.MITQ_ADMIN_PASSWORD='Ignored-'+randomBytes(18).toString('hex');
  await withServer(app,[],async()=>{
    auth=await login('admin',adminPassword);
    auth=beforeUpgrade;
    assert.deepEqual(await request('GET','/auth/me',200),{login:'alice',role:'user'});
    assert.deepEqual(await request('GET','/tasks',200),[{id:12,title:"Alice's task",done:false,owner:'alice'}]);
    auth=await login('alice');
    assert.equal((await request('POST','/tasks',201,'{"title":"next"}')).id,42);
    auth=await login('bob');
    assert.equal(JSON.parse(Buffer.from(auth.split('.')[1],'base64url')).ver,4);
    assert.equal((await request('GET','/admin/users',200))[1].role,'admin');
    await request('POST','/auth/logout',204);
  });
  assert.equal(readFileSync(file,'utf8'),JSON.stringify(snapshot));
  writeFileSync(file,'invalid old file');
  await withServer(app,[],async()=>{
    await request('GET','/auth/me',401);
    auth=await login('alice');
    assert.equal((await request('GET','/tasks',200)).length,2);
  });
  // Nested dictionaries survive JSON escaping, HTTP field lookup and snapshots.
  run('install','http');
  const dictApp=join(dir,process.platform==='win32'?'objects.exe':'objects');
  writeFileSync(src,[
    'import http',
    'record Profile{name:string,bio:string?}',
    'record Person{id:number,profile:Profile}',
    'p=Person{id:1,profile:Profile{name:"Ani",bio:null}} p.id+=1 print http.json([p])',
    'value={"name":"Անի","extra":{"a\\"b":[true,{},{"x":1},null]},"a":1,"b":2,"c":3,"d":4}',
    'body=http.json({"data":value})',
    'print http.save(http.field(body,"data",{}))',
    'print http.json(http.load({}))',
    'print type(http.load({})["extra"]["a\\"b"][3]), http.json(null), http.field(body,"missing",null)==null',
    'print http.field("{\\"data\\":{\\"x\\":1,\\"x\\":2}}","data",{"fallback":true})["fallback"]',
    'print http.field("{\\"data\\":{\\"x\\":1,}}","data",{})'
  ].join('\n'));
  const expectedObject={name:'Անի',extra:{'a"b':[true,{},{x:1},null]},a:1,b:2,c:3,d:4};
  const expectedLines=[JSON.stringify([{id:2,profile:{name:'Ani',bio:null}}]),'true',JSON.stringify(expectedObject),'null null true','true','{}'];
  assert.deepEqual(run(src).trim().split(/\r?\n/),expectedLines);
  run('build',src,'-o',dictApp);
  const objects=spawnSync(dictApp,[],{...options,encoding:'utf8',timeout:8000});
  assert.equal(objects.status,0,objects.stderr);
  assert.deepEqual(objects.stdout.trim().split(/\r?\n/),expectedLines);
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),expectedObject);
  run('remove','http');
  // A local module from an older project should not be shadowed by a builtin.
  writeFileSync(join(dir,'http.mtq'),'fn json(v){return v + 1}');
  writeFileSync(src,'import http print http.json(41)');
  assert.equal(run(src).trim(),'42');
  const local=join(dir,process.platform==='win32'?'local.exe':'local');
  run('build',src,'-o',local);
  assert.equal(spawnSync(local,[],{...options,encoding:'utf8'}).stdout.trim(),'42');
  console.log((pg?'PostgreSQL':'SQLite')+' HTTP API OK: rollback, interpreter, native, JWT, PBKDF2, roles, revocation, migration, bearer, port, JSON, storage, malformed input, restart');
} finally {
  for(const schema of schemas)sql('DROP SCHEMA '+schema+' CASCADE');
  rmSync(dir,{recursive:true,force:true,maxRetries:4});
}
