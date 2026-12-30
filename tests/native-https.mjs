import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:https';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';

const exe=resolve(process.argv[2]||'dist/mitq.exe');
const dir=mkdtempSync(join(tmpdir(),'mitq https '));
const cert=join(dir,'local ca.pem'),key=join(dir,'local key.pem');
const run=promisify(execFile);
const gitSSL='C:/Program Files/Git/usr/bin/openssl.exe';
let server;
try{
  execFileSync(existsSync(gitSSL)?gitSSL:'openssl',[
    'req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1',
    '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost'
  ],{stdio:'pipe'});
  const source='fn square(n){return n*n}';
  server=createServer({cert:readFileSync(cert),key:readFileSync(key)},(req,res)=>{
    if(req.url==='/redirect.mtq')res.writeHead(302,{location:'http://127.0.0.1/blocked.mtq'});
    else res.writeHead(200);
    res.end(source);
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  const env={...process.env,MITQ_HOME:join(dir,'home'),MITQ_CA_BUNDLE:cert,NO_PROXY:'127.0.0.1'};
  const url='https://127.0.0.1:'+server.address().port+'/';
  const install=name=>run(exe,['install',url+name],{env,cwd:dir,timeout:15000});
  await install('maths.mtq');
  assert.equal(readFileSync(join(env.MITQ_HOME,'maths.mtq'),'utf8'),source);
  await assert.rejects(install('redirect.mtq'),err=>err.code===1);
  assert.equal(existsSync(join(env.MITQ_HOME,'redirect.mtq')),false);
  console.log('HTTPS installation with a local CA and rejection of HTTP redirects passed');
}finally{
  server?.close();
  rmSync(dir,{recursive:true,force:true,maxRetries:5});
}
