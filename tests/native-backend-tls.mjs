// End-to-end test of the same api.caddy include used in production.
// Caddy's CA lives in a fresh profile and is trusted only by this test client.
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {createSocket} from 'node:dgram';
import {request} from 'node:https';
import {tmpdir} from 'node:os';
import {mkdtempSync,readFileSync,rmSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';

const compiler=resolve(process.argv[2]||'dist/mitq.exe');
const caddy=process.argv[3]?resolve(process.argv[3]):'caddy';
const folder=resolve('examples/backend');
const dir=mkdtempSync(join(tmpdir(),'mitq-api-tls-'));
const app=process.argv[4]?resolve(process.argv[4]):join(dir,process.platform==='win32'?'backend.exe':'backend');
const secret=randomBytes(32).toString('hex');
const env={...process.env,MITQ_HOME:join(dir,'modules'),HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,
  XDG_DATA_HOME:dir,XDG_CONFIG_HOME:dir,MITQ_DOMAIN:'api.example.org'};
delete env.MITQ_API_TOKEN;
delete env.MITQ_JWT_SECRET;
delete env.MITQ_ADMIN_PASSWORD;
delete env.MITQ_DATABASE_URL;
const options={cwd:dir,windowsHide:true,env};
const children=[];
const config=name=>['--config',join(folder,name),'--adapter','caddyfile'];
const run=(exe,args)=>{
  const result=spawnSync(exe,args,{...options,timeout:40000,encoding:'utf8'});
  assert.ifError(result.error);
  assert.equal(result.status,0,result.stderr+result.stdout);
};
function launch(exe,args,vars){
  const child=spawn(exe,args,{...options,env:{...env,...vars}});
  children.push(child);
  child.log='';
  child.stdout.on('data',b=>child.log+=b);
  child.stderr.on('data',b=>child.log+=b);
  child.on('error',e=>child.log+=e.message);
  return child;
}
async function reserve(){
  const socket=createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  return socket;
}
// Caddy also binds UDP for HTTP/3. Windows can reserve a different
// range of ports for TCP, so let UDP choose first and check both.
async function reserveTLS(){
  for(let i=0;i<20;i++){
    const udp=createSocket('udp4');
    udp.bind(0,'127.0.0.1');
    await once(udp,'listening');
    const tcp=createServer().listen(udp.address().port,'127.0.0.1');
    try{
      await once(tcp,'listening');
      return tcp;
    } catch(e){
      if(!['EADDRINUSE','EACCES'].includes(e.code))throw e;
    } finally {udp.close();}
  }
  throw Error('No shared TCP and UDP port for TLS');
}
async function waitFor(child,check){
  for(let i=0;i<150 && child.exitCode===null;i++){
    if(check())return;
    await sleep(80);
  }
  throw Error('Server startup failed: '+child.log.replaceAll(secret,'[redacted]'));
}
let ca;
const auth={};
function send(path,headers=auth,body,servername='localhost'){
  return new Promise((ok,no)=>{
    const req=request({host:'127.0.0.1',port:env.MITQ_TLS_PORT,servername,ca,agent:false,
      method:body?'POST':'GET',path,headers:{Host:'localhost:'+env.MITQ_TLS_PORT,...headers,
        ...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{})}},res=>{
      let text='';
      res.setEncoding('utf8');
      res.on('data',s=>text+=s);
      res.on('end',()=>ok({status:res.statusCode,headers:res.headers,text,secure:res.socket.authorized}));
    });
    req.on('error',error=>{
      error.message+=' on '+path+' ('+(body?.length||0)+' bytes)';
      no(error);
    });
    req.setTimeout(6000,()=>req.destroy(Error('HTTPS timeout')));
    if(headers.Expect){
      // The proxy may reject Content-Length before reading a single byte.
      req.once('continue',()=>req.end(body));
      req.flushHeaders();
    } else req.end(body);
  });
}
try {
  const a=await reserve(),b=await reserveTLS();
  env.MITQ_PORT=String(a.address().port);
  env.MITQ_TLS_PORT=String(b.address().port);
  a.close();b.close();
  if(!process.argv[4]){
    run(compiler,['install','http']);
    run(compiler,['install','auth']);
    run(compiler,['install','db']);
    run(compiler,['build',join(folder,'main.mtq'),'-o',app]);
  }
  run(caddy,['validate',...config('Caddyfile')]);
  const api=launch(app,[],{MITQ_JWT_SECRET:secret});
  await waitFor(api,()=>api.log.includes(':'+env.MITQ_PORT+'/tasks'));
  const proxy=launch(caddy,['run',...config('Caddyfile.local')]);
  await waitFor(proxy,()=>proxy.log.includes('certificate obtained successfully'));
  const cert=readdirSync(dir,{recursive:true}).find(name=>name.endsWith('root.crt'));
  assert.ok(cert,'Missing test CA');
  ca=readFileSync(join(dir,cert));
  const denied=await send('/tasks',{});
  assert.ok(denied.secure);
  assert.equal(denied.status,401);
  assert.match(denied.headers['www-authenticate'],/^Bearer/);
  assert.equal((await send('/health',{Authorization:'Bearer bad'})).status,401);
  const password='TestEnglish!'+randomBytes(16).toString('hex');
  const credentials=JSON.stringify({login:'alice',password});
  assert.equal((await send('/auth/register',{},credentials)).status,201);
  const login=await send('/auth/login',{},credentials);
  assert.equal(login.status,200);
  const jwt=JSON.parse(login.text).access_token;
  auth.Authorization='Bearer '+jwt;
  assert.equal((await send('/health')).status,200);
  const task=JSON.stringify({title:'MITQ • HTTPS'});
  assert.equal((await send('/tasks',{...auth,Origin:'https://example.org'},task)).status,403);
  const created=await send('/tasks',{...auth,Origin:'https://localhost:'+env.MITQ_TLS_PORT},task);
  assert.equal(created.status,201,created.text);
  assert.deepEqual(JSON.parse((await send('/tasks')).text),[{id:1,title:'MITQ • HTTPS',done:false,owner:'alice'}]);
  assert.equal((await send('/tasks',{...auth,Expect:'100-continue'},'x'.repeat(65537))).status,413);
  await assert.rejects(send('/health',auth,undefined,'wrong.invalid'));
  assert.equal((await send('/auth/logout',auth,'{}')).status,204);
  assert.equal((await send('/tasks')).status,401);
  for(const sensitive of [secret,password,jwt])assert.ok(!api.log.includes(sensitive)&&!proxy.log.includes(sensitive));
  console.log('Verified Caddy TLS, CA and hostname, registration, JWT, logout, origin, body limit, read/write');
} finally {
  for(const child of children.reverse()){
    if(child.pid && child.exitCode===null && !child.signalCode){
      const stopped=once(child,'exit');
      child.kill();
      await stopped;
    }
  }
  rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:250});
}
