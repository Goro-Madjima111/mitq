// Verify Linux and macOS images, including on Windows.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

// File offsets have the same low 12 bits as virtual addresses on both
// platforms. Decode the actual ADRP+ADD pairs, including the ELF CLI's
// 120-byte header and negative page displacements for function addresses.
function checkArmReferences(image,entry,end){
  let count=0,objects=0,furthest=0;
  for(let pc=entry;pc+8<=end;pc+=4){
    const ins=image.readUInt32LE(pc),reg=ins&31;
    if(reg>1 || ((ins&0x9f000000)>>>0)!==0x90000000)continue;
    const add=image.readUInt32LE(pc+4);
    if(((add&0xffc003ff)>>>0)!==0x91000000+33*reg)continue;
    const immediate=(((ins>>>5)&0x7ffff)<<2)|((ins>>>29)&3);
    const pages=(immediate<<11)>>11;
    const target=(pc&~4095)+pages*4096+((add>>>10)&4095);
    assert.ok(target>=entry && target<end,'ARM64 reference outside text at '+pc);
    if(reg===1){
      assert.equal(image.readBigUInt64LE(target),6n,'Invalid function object at '+target);
      objects++;
    }
    furthest=Math.max(furthest,Math.abs(target-pc));
    count++;
  }
  assert.ok(count>0,'Missing ARM64 references');
  return {objects,furthest};
}

function checkArmAssets(image,end) {
  // The accessor follows variable-length UTF-8 names. Jumping to a
  // non-aligned ADR raises SIGBUS when opening a window on ARM64.
  const thunk=Buffer.from('40000010c0035fd6','hex');
  const at=image.lastIndexOf(thunk,end-8);
  assert.ok(at>=0,'Missing ARM64 asset accessor');
  assert.equal(at%4,0,'Unaligned ARM64 asset accessor');
}

// Console programs have one static PT_LOAD. The compiler has an optional
// dynamic table but no PT_INTERP. GUI, auth and db apps request a loader.
export function checkLinux(image,arch,mode) {
  const u16=i=>image.readUInt16LE(i),u32=i=>image.readUInt32LE(i);
  const u64=i=>Number(image.readBigUInt64LE(i));
  assert.equal(image.toString('ascii',1,4),'ELF');
  assert.equal(u16(18),arch==='arm64'?183:62);
  assert.equal(u16(54),56);
  const ph=Array.from({length:u16(56)},(_,i)=>{
    const pos=u64(32)+i*56;
    return {type:u32(pos),flags:u32(pos+4),off:u64(pos+8),address:u64(pos+16),length:u64(pos+32)};
  });
  const loads=ph.filter(h=>h.type===1);
  assert.ok(loads.every(h=>h.off+h.length<=image.length&&(h.flags&3)!==3));
  assert.ok(loads.some(h=>h.flags===5&&h.address<=u64(24)&&u64(24)<h.address+h.length));
  if(arch==='arm64'){
    const rx=loads.find(h=>h.flags===5);
    checkArmReferences(image,rx.off+u64(24)-rx.address,rx.off+rx.length);
  }
  if(mode==='console'){
    assert.deepEqual(ph.map(h=>h.type),[1]);
    return;
  }
  if(arch==='arm64'&&mode!=='auth'&&mode!=='db')checkArmAssets(image,loads.find(h=>h.flags===5).length);
  const interpreter=ph.find(h=>h.type===3);
  if(mode==='compiler')assert.equal(interpreter,undefined);
  else assert.equal(image.toString('ascii',interpreter.off,interpreter.off+interpreter.length-1),
    arch==='arm64'?'/lib/ld-linux-aarch64.so.1':'/lib64/ld-linux-x86-64.so.2');
  const dynamic=ph.find(h=>h.type===2);
  const relro=ph.find(h=>h.type===0x6474e552);
  assert.ok(dynamic&&relro);
  const offset=address=>{
    const seg=loads.find(h=>h.address<=address&&address<h.address+h.length);
    return address-seg.address+seg.off;
  };
  const entries=new Map(),needed=[];
  for(let i=dynamic.off;i<dynamic.off+dynamic.length;i+=16){
    if(u64(i)===1)needed.push(u64(i+8));
    entries.set(u64(i),u64(i+8));
  }
  const name=index=>{
    const at=offset(entries.get(5))+index;
    return image.toString('ascii',at,image.indexOf(0,at));
  };
  assert.deepEqual(needed.map(name),['libdl.so.2','libc.so.6']);
  assert.equal(entries.get(8),48);
  for(let i=0;i<2;i++){
    const r=offset(entries.get(7))+24*i;
    assert.ok(u64(r)>=relro.address&&u64(r)+8<=relro.address+relro.length);
    assert.equal(u32(r+8),arch==='arm64'?1025:6);
    assert.equal(name(u32(offset(entries.get(6))+24*u32(r+12))),['dlopen','dlsym'][i]);
  }
  assert.ok(!image.includes(Buffer.from('/usr/bin/gjs')));
  if(mode==='db'){
    for(const symbol of ['libsqlite3.so.0','libpq.so.5','sqlite3_prepare_v2','PQexecParams'])
      assert.ok(image.includes(Buffer.from(symbol)),symbol);
    return;
  }
  if(mode==='auth'){
    for(const symbol of ['libcrypto.so.3','PKCS5_PBKDF2_HMAC'])
      assert.ok(image.includes(Buffer.from(symbol)),symbol);
    return;
  }
  for(const symbol of ['libwebkit2gtk-4.1.so.0','libwebkit2gtk-4.0.so.37','webkit_web_view_new','gtk_main'])
    assert.ok(image.includes(Buffer.from(symbol)),symbol);
}

export function checkMach(image,arch,mode='app') {
  const le=at=>image.readUInt32LE(at);
  const be=at=>image.readUInt32BE(at);
  assert.equal(le(0),0xfeedfacf);
  assert.equal(le(4),arch==='arm64'?0x100000c:0x1000007);
  assert.equal(le(12),2);
  let p=32,signature,entry,link,data,info;
  for(let i=0;i<le(16);i++){
    const op=le(p),length=le(p+4);
    assert.ok(length>=8&&length%8===0&&p+length<=image.length);
    if(op===25&&image.toString('ascii',p+8,p+18)==='__LINKEDIT')link=p;
    if(op===25&&image.toString('ascii',p+8,p+14)==='__DATA')data=p;
    if(op===0x80000022)info=p;
    if(op===0x80000028)entry=le(p+8);
    if(op===29){
      signature=le(p+8);
      assert.equal(signature+le(p+12),image.length);
    }
    p+=length;
  }
  assert.equal(p,32+le(20));
  assert.ok(entry>=p&&entry<le(link+40));
  assert.equal(le(link+40)+le(link+48),image.length);
  if(arch==='arm64'){
    const refs=checkArmReferences(image,entry,le((data||link)+40));
    if(mode==='compiler'){
      assert.ok(refs.objects>0);
      assert.ok(refs.furthest>=1048576,'Expected a reference beyond the ADR limit');
    }
  }
  assert.ok(!image.includes(Buffer.from('/usr/bin/osascript')));
  const hasWebView=image.includes(Buffer.from('webview.file'));
  const hasAuth=image.includes(Buffer.from('CCKeyDerivationPBKDF'));
  if(hasAuth)assert.ok(image.includes(Buffer.from('CCHmac')));
  const hasDb=image.includes(Buffer.from('sqlite3_prepare_v2'));
  if(mode==='db')assert.ok(hasDb&&image.includes(Buffer.from('PQexecParams')));
  if(hasWebView||hasAuth||hasDb){
    assert.ok(data && info);
    assert.equal(le(data+60),3); // writable data, no execute
    const slots=le(data+40);
    assert.equal(slots+le(data+48),le(link+40));
    const bind=le(info+16);
    assert.equal(bind,le(link+40));
    assert.equal(image.subarray(bind,bind+le(info+20)).toString('latin1'),
      '\x11\x51\x72\x00\x40_dlopen\x00\x90\x40_dlsym\x00\x90\x00');
    if(hasWebView)for(const name of ['AppKit.framework/AppKit','WebKit.framework/WebKit','objc_msgSend',
      'WKWebViewConfiguration','userContentController:didReceiveScriptMessage:','windowWillClose:'])
      assert.ok(image.includes(Buffer.from(name)),name);
    // Verify that the emitted PC-relative accessor points to the dyld slots.
    const arm=arch==='arm64';
    const op=Buffer.from(arm?'a0000010610000980000018bc0035fd6':'488d05','hex');
    let found=false;
    for(let at=entry;(at=image.indexOf(op,at))>=0 && at<slots;at+=op.length){
      const off=at+op.length;
      if(off+4+image.readInt32LE(off)===slots){found=true;break;}
    }
    assert.ok(found,'dyld slot address');
  }
  if(arch==='arm64' && image.includes(Buffer.from('webview.file')))checkArmAssets(image,le(link+40));
  assert.equal(be(signature),0xfade0cc0);
  assert.equal(be(signature+4),image.length-signature);
  const cd=signature+be(signature+16);
  assert.equal(be(cd),0xfade0c02);
  assert.equal(be(cd+32),signature);
  assert.equal(image[cd+37],2);
  const start=cd+be(cd+16),size=2**image[cd+39],slots=be(cd+28);
  assert.equal(slots,Math.ceil(signature/size));
  assert.equal(start+32*slots,cd+be(cd+4));
  for(let i=0;i<slots;i++){
    const actual=createHash('sha256').update(image.subarray(i*size,Math.min(signature,(i+1)*size))).digest();
    assert.deepEqual(image.subarray(start+i*32,start+(i+1)*32),actual,'Code slot '+i);
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  for(const arch of ['amd64','arm64']){
    checkLinux(readFileSync(new URL('../dist/mitq-linux-'+arch,import.meta.url)),arch,'compiler');
    console.log('Verified ELF loader and symbol tables for '+arch);
    const file=new URL('../dist/mitq-darwin-'+arch,import.meta.url);
    checkMach(readFileSync(file),arch,'compiler');
    console.log('Verified Mach-O headers and code slots for '+arch);
  }
}
