// Compile with -DMITQ_WEBVIEW_TEST. The native handlers close test windows after loading.
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {rm} from 'node:fs/promises';
import {mkdtempSync, mkdirSync, writeFileSync, renameSync, copyFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'mitq-view-'));
const exe=resolve(process.argv[2]);
const run=promisify(execFile);
const server=createServer((req,res)=>{
  res.writeHead(200,{'Content-Type':'text/html'});
  res.end('<title>Native URL</title>');
});
try {
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const options={env:{...process.env,MITQ_HOME:dir},timeout:45000};
  const tool=join(dir,process.platform==='win32'?'mitqc.exe':'mitqc');
  const compilerSource=fileURLToPath(new URL('../compiler/compiler.mtq',import.meta.url));
  await run(exe,['build',compilerSource,'-o',tool],options);
  if(process.platform==='win32'){
    for(const file of ['WebView2Loader.dll','WebView2-LICENSE.txt','WebView2-NOTICE.txt'])
      copyFileSync(join(dirname(exe),file),join(dir,file));
  }
  await run(exe,['install','webview'],options);
  const file=join(dir,'app.mtq');
  writeFileSync(join(dir,'тест page.html'),'<title>Native file</title>');
  writeFileSync(file,[
    'import webview',
    'webview.html("Inline","<title>Native HTML</title><h1>Hello</h1>",600,400)',
    'webview.file("File","тест page.html")',
    'webview.url("URL","http://127.0.0.1:'+server.address().port+'/")',
    'print "OK"'
  ].join('\n'));
  const {stdout,stderr}=await run(exe,[file],options);
  assert.equal(stdout.trim(),'OK');
  for(const title of ['Native HTML','Native file','Native URL'])
    assert.ok(stderr.includes('Loaded: '+title),stderr);
  console.log('HTML, local file and HTTP passed');
  const testPage = `<!doctype html><meta charset="utf-8"><title>Bridge test</title><script>
  addEventListener("mitq-ready",async()=>{
    try {
      const check=(v,what)=>{if(!v)throw Error(what)};
      const input=["Միտք / тест % & # 😄 ' \\"\\\\\\n\\0",true,null,[42,0.125,false]];
      const received=[];
      const off=mitq.on("data",v=>received.push(v));
      const [a,b]=await Promise.all([mitq.call("echo",input),mitq.call("sum",2,5)]);
      check(JSON.stringify(a)===JSON.stringify(input)&&b===7,"roundtrip");
      check(JSON.stringify(received)==="["+JSON.stringify(input)+"]","event");
      off();
      const nil=await mitq.call("empty");
      check(nil===null,"nil");
      const errors=[
        ["privateFn"],["sum",1],["sum",1,true],["bad",0],["echo",{}],
        ["echo",Infinity],["badResult"],["missingVar"],["blocked"]
      ];
      for(const args of errors){
        let caught=false;
        try{await mitq.call(...args)}catch(e){caught=e instanceof Error}
        check(caught,"missing rejection: "+args[0]);
      }
      for(let i=0;i<30;i++){
        check(await mitq.call("echo",i)===i,"repeat");
        check(await mitq.call("mutate")===2,"copy");
      }
      check(received.length===1,"unsubscribe");
      check(await mitq.call("sum",10,20)===30,"recovery");
      await mitq.call("testDone","BRIDGE_OK");
    } catch(e) {await mitq.call("testDone","FAIL "+e.message)}
  });
  </script>`;
  writeFileSync(join(dir,'страница ui.html'),testPage);
  const bindings=[
    'webview.bind("sum",sum)','webview.bind("echo",echo)','webview.bind("testDone",report)',
    'webview.bind("bad",bad)','webview.bind("empty",empty)','webview.bind("mutate",mutate)',
    'webview.bind("badResult",badResult)','webview.bind("missingVar",missingVar)','webview.bind("blocked",blocked)'
  ];
  writeFileSync(file,[
    'import webview','original=[1]','fn mutate(){original[0]=original[0]+1 return original[0]}',
    'fn sum(a,b){return a+b}','fn echo(x){webview.emit("data",x) return x}',
    'fn empty(){}','fn bad(x){return 1/x}','fn privateFn(){return 1}',
    'fn badResult(){return sum}','fn missingVar(){return absent}','fn blocked(){return input()}',
    'fn report(message){print message}',...bindings,
    'webview.file("File","страница ui.html")',...bindings,
    'webview.html("Inline",'+JSON.stringify(testPage)+')',
    'print original[0]'
  ].join('\n'));
  const response=await run(exe,[file],options);
  assert.equal(response.stdout.trim(),"BRIDGE_OK\nBRIDGE_OK\n1",response.stderr+response.stdout);
  console.log("Bridge: file, HTML, events, errors and data passed");
  const suite=join(dir,'native-suite');
  mkdirSync(suite);
  const suiteFile=join(suite,'suite.mtq');
  copyFileSync(file,suiteFile);
  copyFileSync(join(dir,'страница ui.html'),join(suite,'страница ui.html'));
  const suiteApp=join(dir,'suite'+(process.platform==='win32'?'.exe':''));
  await run(tool,['build',suiteFile,'-o',suiteApp],{...options,timeout:180000});
  await rm(suite,{recursive:true});
  const native=await run(suiteApp,[],options);
  assert.equal(native.stdout,response.stdout,native.stderr);
  assert.ok(!readFileSync(suiteApp).includes(Buffer.from('fn report(message)')));
  console.log('Compiled bridge matches interpreter');

  const project=join(dir,'проект');
  mkdirSync(join(project,'assets'),{recursive:true});
  writeFileSync(join(project,'main.mtq'),[
    'import webview','fn report(message){print message}',
    'webview.bind("testDone",report)','webview.file("Bundle","index.html")'
  ].join('\n'));
  writeFileSync(join(project,'index.html'),
    '<link rel="stylesheet" href="assets/app.css"><script src="assets/app.js"></script>');
  writeFileSync(join(project,'assets','app.css'),'html { background-color: rgb(1, 2, 3) }');
  writeFileSync(join(project,'assets','app.js'),`
    addEventListener("mitq-ready",()=>mitq.call("testDone",
      getComputedStyle(document.documentElement).backgroundColor==="rgb(1, 2, 3)"?"APP_OK":"CSS_ERROR"))
  `);
  await run(tool,['build','main.mtq'],{...options,cwd:project,timeout:180000});
  const ext=process.platform==='win32'?'.exe':'';
  const app=join(dir,'Приложение'+ext);
  renameSync(join(project,'main'+ext),app);
  await rm(project,{recursive:true});
  const bundled=await run(app,[],{...options,cwd:dir,env:{...options.env,MITQ_HOME:join(dir,'empty')}});
  assert.equal(bundled.stdout.trim(),"APP_OK",bundled.stderr);
  console.log("Standalone WebView app: HTML, nested CSS, JS and bridge passed");

} finally {
  server.close();
  await new Promise(ok=>setTimeout(ok,1500));
  await rm(dir,{recursive:true,force:true,maxRetries:15,retryDelay:200});
}

