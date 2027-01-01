// PostgreSQL is opt-in. Use libpq PG* settings for a dedicated test database.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {checkLinux,checkMach} from './native-images.mjs';

const compiler=resolve(process.argv[2]||'dist/mitq.exe');
const dir=mkdtempSync(join(tmpdir(),'mitq-db-'));
const env={...process.env,MITQ_HOME:join(dir,'modules'),MITQ_DATABASE_URL:'sqlite::memory:'};
const options={cwd:dir,windowsHide:true,env};
const exe=name=>join(dir,name+(process.platform==='win32'?'.exe':''));
const pg=env.MITQ_TEST_POSTGRES==='1';
function run(file,...args){
  const r=spawnSync(file,args,{...options,encoding:'utf8',timeout:30000});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stdout+r.stderr);
  return r.stdout.replaceAll('\r','').trim();
}
function both(name,source,expected){
  const script=join(dir,name+'.mtq');
  writeFileSync(script,source);
  assert.equal(run(compiler,script),expected,name+' (interpreted)');
  run(compiler,'build',script,'-o',exe(name));
  assert.equal(run(exe(name)),expected,name+' (native)');
  const arch=process.arch==='arm64'?'arm64':'amd64';
  if(process.platform==='linux')checkLinux(readFileSync(exe(name)),arch,'db');
  if(process.platform==='darwin')checkMach(readFileSync(exe(name)),arch,'db');
}
const common=`
if c == false { print db.error() }
print db.exec(c,"CREATE TEMP TABLE entries (id INTEGER PRIMARY KEY, title TEXT, note TEXT, x REAL, active BOOLEAN)")
print db.begin(c)
print db.exec(c,"INSERT INTO entries VALUES ($1,$2,$3,$4,$5)",[1,"O'Reilly — Հայերեն текст",null,1.25,true])
print db.commit(c)
print db.begin(c)
print db.exec(c,"DELETE FROM entries")
print db.rollback(c)
rows=db.query(c,"SELECT title, note, id, x FROM entries WHERE title=$2 AND id=$1 AND id=$1 AND active",[1,"O'Reilly — Հայերեն текст"])
print rows[0][0], rows[0][1]==db.null(), rows[0][2]=="1", rows[0][3]=="1.25"
print rows[0][1]==null,type(rows[0][1]),db.null()==null
print len(db.query(c,"SELECT title FROM entries WHERE title=$1",["absent"]))
print db.begin(c)
print db.exec(c,"INSERT INTO entries(id) VALUES ($1)",[1]), db.error()!=""
print db.rollback(c)
print db.query(c,"SELECT title FROM entries WHERE id=$1",[])==false, db.error()!=""
print db.query(c,"SELECT title FROM entries WHERE id=$1",[[]])==false
print db.exec(c,"DELETE FROM entries; DELETE FROM entries")==false
print db.query(c,"SELECT COUNT(*) FROM entries")[0][0]
print db.query(c,"SELECT ''")[0][0]==""
print db.close(c), db.close(c)
other=db.sqlite(":memory:")
print db.exec(c,"SELECT 1"),db.close(other)
`;
const expected=`true
true
true
true
true
true
true
O'Reilly — Հայերեն текст true true true
true null true
0
true
false true
true
true true
true
true
1
true
true false
false true`;
async function server(file,args,check) {
  const child=spawn(file,args,options);
  let log='';
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>log+=chunk);
  try{
    for(let i=0;i<200&&!log.includes('/notes')&&child.exitCode===null;i++)await wait(25);
    assert.ok(log.includes('/notes'),log);
    await check();
  }finally{
    if(child.exitCode===null){
      const stopped=once(child,'exit');
      child.kill();
      await stopped;
    }
  }
}
async function notes(){
  const script=resolve('examples/database/main.mtq');
  const probe=createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  env.MITQ_PORT=String(probe.address().port);
  await new Promise(done=>probe.close(done));
  env.MITQ_API_TOKEN=randomBytes(32).toString('hex');
  const url='http://127.0.0.1:'+env.MITQ_PORT+'/notes';
  const headers={Authorization:'Bearer '+env.MITQ_API_TOKEN,'Content-Type':'application/json'};
  const title="Casey's запись • Երևան";
  run(compiler,'build',script,'-o',exe('notes'));
  for(const db of pg?['sqlite:notes.sqlite3','postgresql:']:['sqlite:notes.sqlite3']){
    env.MITQ_DATABASE_URL=db;
    await server(compiler,[script],async()=>{
      assert.equal((await fetch(url)).status,401);
      const res=await fetch(url,{method:'POST',headers,body:JSON.stringify({title})});
      assert.equal(res.status,201);
      assert.deepEqual(await res.json(),{title});
    });
    await server(exe('notes'),[],async()=>{
      const res=await fetch(url,{headers});
      assert.equal(res.status,200);
      assert.ok((await res.json()).includes(title));
    });
  }
}
try {
  run(compiler,'install','db');
  assert.match(run(compiler,'list'),/db 1\.0\.0/);
  both('sqlite','import db c=db.connect() '+common,expected);
  both('types',`import db
c=db.sqlite(":memory:")
print db.query(c,"SELECT typeof(?), typeof(?), typeof(?), typeof(?)",[1,1.25,true,db.null()])
print db.query(c,"SELECT ?",[""]) [0][0]==""
print db.query(c,"SELECT 1; SELECT 2")==false
print db.query(c,"SELECT ?",["a\\u0000b"])==false
print db.query(c,"SELECT zeroblob(1)")==false
print db.query(c,"SELECT $2",["a"])==false
print db.query(c,"SELECT $1, $1",["a"])
print db.query(c,"PRAGMA foreign_keys")
print db.query(c,"WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<128) SELECT n FROM nums")[127][0]
repeat 50 {
    handle=db.sqlite(":memory:")
    db.close(handle)
}
print db.close(c)`,'[[integer, real, integer, null]]\ntrue\ntrue\ntrue\ntrue\ntrue\n[[a, a]]\n[[1]]\n128\ntrue');
  env.MITQ_DATABASE_URL='unsupported:';
  both('invalid','import db print db.connect()==false, db.error()!=""','true true');
  if(pg){
    env.MITQ_DATABASE_URL='postgresql:';
    both('postgres','import db c=db.postgres() '+common,expected);
    both('pgerrors',`import db
c=db.connect()
print db.begin(c),db.begin(c)
print db.exec(c,"SELECT 1/0"),db.error()
print db.commit(c),db.rollback(c),db.close(c)`,'true false\nfalse PostgreSQL SQLSTATE 22012\nfalse true true');
  }
  run(compiler,'install','http');
  await notes();
  run(compiler,'remove','db');
  assert.doesNotMatch(run(compiler,'list'),/db 1\.0\.0/);
  console.log('Verified SQLite'+(pg?' and PostgreSQL':' (PostgreSQL skipped)')+', parameters, NULL, transactions, HTTP persistence, interpreter and native');
}finally{
  rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
