// Only the OS web engine and a single MITQ Native seed are present.
import {setTimeout as delay} from 'node:timers/promises';
import {checkLinux,checkMach} from './native-images.mjs';
import {createServer} from 'node:http';
import {promisify} from 'node:util';
import {execFile,spawnSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const exe=resolve(process.argv[2]||'dist/mitq-native.exe');
const dir=mkdtempSync(join(tmpdir(),'mitq-native-ui-'));
const project=join(dir,'Проект');
const app=join(dir,process.platform==='win32'?'app.exe':'app');
const env={...process.env,MITQ_HOME:join(dir,'home')};
function run(file,args) {
  const r=spawnSync(file,args,{cwd:dir,env,encoding:'utf8',timeout:40000,windowsHide:true});
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr+r.stdout);
  return r.stdout;
}
try {
  mkdirSync(join(project,'assets'),{recursive:true});
  run(exe,['install','webview']);
  const src=join(project,'main.mtq');
  const html='<meta charset="utf-8"><link rel="stylesheet" href="assets/theme.css"><script src="assets/app.js"></script>';
  writeFileSync(join(project,'главная страница.html'),html);
  writeFileSync(join(project,'assets','theme.css'),'html {background-color:rgb(1, 2, 3)}');
  const script=`
    addEventListener("mitq-ready",async()=>{
      try {
        const x=["Միտք/Привет 😁 %'\\\\\\n\\0",0.125,true,[42,null,false]];
        let event;
        const off=mitq.on("data",v=>event=v);
        const [a,b]=await Promise.all([mitq.call("echo",x),mitq.call("sum",3,4)]);
        if(JSON.stringify(x)!==JSON.stringify(a)||JSON.stringify(event)!==JSON.stringify(x)||b!==7) throw Error("roundtrip");
        const info=await mitq.call("inspect",null);
        if(JSON.stringify(info)!=='["null",true,null,"42.5"]')throw Error("types");
        if(await mitq.call("double",21)!==42)throw Error("anonymous");
        if(await mitq.call("next")!==1 || await mitq.call("next",3)!==4)throw Error("closure");
        if(await mitq.call("greet")!=="Hi Ani" || await mitq.call("greet","Aram")!=="Hi Aram" ||
           await mitq.call("greet","Aram",null)!==null)throw Error("defaults");
        off();
        for(const [name,...args] of [["secret"],["bad"],["input"],["missing"],["sum",1],["sum",1,true],["result"],["double","2"],["double",null],["wrongType"],["next",true]]){
          let caught=false;
          try{await mitq.call(name,...args)}catch(e){caught=true}
          if(!caught)throw Error(name);
        }
        for(let i=0;i<25;i++)if(await mitq.call("echo",i)!==i)throw Error("GC");
        if(location.protocol==="file:"&&getComputedStyle(document.documentElement).backgroundColor!=="rgb(1, 2, 3)")throw Error("CSS");
        await mitq.call("report","OK");
      } catch(e){await mitq.call("report","FAIL "+e.message)}
      window.close();
    });
  `;
  writeFileSync(join(project,'assets','app.js'),script);
  const binds=['sum','echo','bad','report','missing','result','input','inspect','greet'].map(n=>'webview.bind("'+n+'",'+(n==='input'?'blocked':n)+')');
  binds.push('webview.bind("double",fn(x:number):number{return x*2})');
  binds.push('webview.bind("wrongType",fn():number{return "2"})');
  binds.push('webview.bind("next",counter(0))');
  writeFileSync(src,[
    'fn counter(n:number):function{return fn(step:number=1):number{n+=step return n}}',
    'import webview','fn sum(a,b){return a+b}','fn echo(x){webview.emit("data",x) return x}',
    'fn inspect(x){return [type(x),x==null,null,str(num("42.50"))]}',
    'fn greet(name="Ani",text="Hi "+name){return text}',
    'fn bad(){return 1/0}','fn report(x){print x}','fn secret(){return 42}','fn missing(){return unknown}',
    'fn result(){return sum}','fn blocked(){return input()}',...binds,
    'webview.file("Native file","главная страница.html",500,350)',...binds,
    'webview.html("Native HTML",'+JSON.stringify('<script>'+script+'</script>')+',500,350)'
  ].join('\n'));
  assert.equal(run(exe,[src]),'OK\nOK\n');
  if(process.platform==='linux'){
    // Compilation and console execution do not require a display.
    const headless={...env,DISPLAY:'',WAYLAND_DISPLAY:'',GDK_BACKEND:'x11'};
    const noDisplay=spawnSync(exe,[src],{env:headless,cwd:dir,encoding:'utf8',timeout:15000});
    assert.ifError(noDisplay.error);
    assert.equal(noDisplay.status,1,noDisplay.stderr);
    assert.match(noDisplay.stderr,/X11 or Wayland/);
  }
  run(exe,['build',src,'-o',app]);
  if(process.platform==='linux')checkLinux(readFileSync(app),process.arch,'gui');
  if(process.platform==='darwin')checkMach(readFileSync(app),process.arch);
  assert.ok(!readFileSync(app).includes(Buffer.from('fn report(x)')));
  rmSync(project,{recursive:true});
  rmSync(join(env.MITQ_HOME,'webview.mtq'));
  assert.equal(run(app,[]),'OK\nOK\n');
  // A remote page must never receive the bindings.
  run(exe,['install','webview']);
  let observed;
  const server=createServer((req,res)=>{
    if(req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html'});
      res.end('<script>onload=()=>setTimeout(async()=>{await fetch(window.mitq?"/exposed":"/isolated"); window.close()},200)</script>');
    }else{
      if(req.url==='/isolated'||req.url==='/exposed') observed=req.url;
      res.end('ok');
    }
  });
  try{
    await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
    const remote=join(dir,'remote.mtq');
    writeFileSync(remote,'import webview fn secret(){return 1} webview.bind("secret",secret) webview.url("Remote","http://127.0.0.1:'+server.address().port+'/")');
    await promisify(execFile)(exe,[remote],{cwd:dir,env,windowsHide:true,timeout:30000});
    assert.equal(observed,'/isolated');
  }finally{server.close();}
  console.log('Remote page isolation passed');
  console.log('WebView file, HTML, bundled CSS/JS, calls, errors, GC and events passed');
} finally {
  if(process.platform==='win32') await delay(1800); // WebView2 releases profile locks asynchronously.
  rmSync(dir,{recursive:true,force:true,maxRetries:12,retryDelay:250});
}
