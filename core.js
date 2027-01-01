'use strict';
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=i&1?(i>>>1)^0xedb88320:i>>>1;return i});
function crc32(bytes){let h=-1;for(let v of bytes)h=(h>>>8)^crcTable[(h^v)&255];return ~h>>>0}
async function expand(bytes,kind){
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream(kind)).getReader();
 let total=0,arrays=[];
 for(;;){let {done,value}=await stream.read();if(done)break;
 if((total+=value.length)>48000000){await stream.cancel();throw Error('单卷文件过大')}arrays.push(value)}
 return new Uint8Array(await new Blob(arrays).arrayBuffer())
}
async function zipReader(file){
 const bytes=async (pos,n)=>{if(pos<0||pos+n>file.size)throw Error('文件不完整');return new Uint8Array(await file.slice(pos,pos+n).arrayBuffer())};
 let len=Math.min(65557,file.size),tail=await bytes(file.size-len,len),v=new DataView(tail.buffer);
 let i=len-22;while(i>=0&&(v.getUint32(i,true)!==0x06054b50||v.getUint16(i+20,true)!==len-i-22))i--;
 if(i<0)throw Error('需要完整的 ZIP 压缩包');
 let count=v.getUint16(i+10,true),size=v.getUint32(i+12,true);if(count>3000||size>4000000)throw Error('目录过大');
 let dir=await bytes(v.getUint32(i+16,true),size),d=new DataView(dir.buffer),dec=new TextDecoder('utf-8',{fatal:true}),files=new Map();
 for(let j=0,k=0;j<count;j++){
 if(d.getUint32(k,true)!==0x02014b50)throw Error('目录损坏');
 const l=d.getUint16(k+28,true),name=dec.decode(dir.slice(k+46,k+46+l));
 const short=name.replace(/^[^/]+\//,'');
 if(!name.endsWith('/')){
 if(files.has(short))throw Error('压缩包里有同名文件');
 files.set(short,[d.getUint32(k+42,true),d.getUint32(k+20,true),d.getUint32(k+24,true),d.getUint16(k+10,true),d.getUint32(k+16,true)])}
 k+=46+l+d.getUint16(k+30,true)+d.getUint16(k+32,true)
 }
 async function read(path){
 if(!files.has(path))throw Error('没有找到 '+path+'，请检查压缩包版本');
 let [pos,packed,raw,method,expected]=files.get(path);
 if(packed>32000000||raw>32000000||![0,8].includes(method))throw Error('文件大小或格式异常');
 let h=new DataView((await bytes(pos,30)).buffer);
 if(h.getUint32(0,true)!==0x04034b50)throw Error('文件头错误');
 let a=await bytes(pos+30+h.getUint16(26,true)+h.getUint16(28,true),packed);
 if(method===8)a=await expand(a,'deflate-raw');
 if(a.length!==raw||crc32(a)!==expected)throw Error('校验失败，请重新下载');
 return dec.decode(a)
 }
 return {files,read}
}
function bySource(x){
 let [id,code,title,text,y,source,category,diff,value,review,type,part,stamp]=x;
 if(category!=='中考真题')return null;
 return {id,topic:code.slice(4),title,text,year:Number(y),source,diff,value,review,type,part,stamp}
}
function check(rows){
 if(rows.length!==9915||new Set(rows.map(r=>r.id)).size!==9915)throw Error('题目数量或题号与本版不符，请使用完整十年题库');
 const dates=new Set();
 for(const r of rows){
 if(!/^p\d+$/.test(r.id)||!Number.isInteger(r.year)||r.year<2017||r.year>2026||!r.source?.includes('中考')||/模拟|仿真|期中|期末|一模|二模|三模|月考|班课/.test(r.source))throw Error('有不属于近十年中考的题目');
 if(![r.text,r.title,r.topic,r.type,r.stamp].every(t=>typeof t==='string'&&t.length)||![r.diff,r.value].every(x=>Number.isInteger(x)&&x>0&&x<=5)||!Number.isInteger(r.part)||r.part<0||r.part>82)throw Error('题目字段缺失');
 dates.add(r.year)
 }
 if(dates.size!==10)throw Error('年份不全')
}
async function oldPart(read,n){
 let s=(await read('题库资源/'+n+'.js')).trim();
 let left='window.qpart('+n+',"',end=s.indexOf('",{',left.length);
 if(!s.startsWith(left)||end<0||!/\}\);?$/.test(s))throw Error('教师版分卷格式不符');
 let gzip=Uint8Array.from(atob(s.slice(left.length,end)),v=>v.charCodeAt(0));
 return [JSON.parse(new TextDecoder().decode(await expand(gzip,'gzip'))),JSON.parse(s.slice(end+2,s.lastIndexOf(')')))]
}
function imageRefs(q){return new Set(JSON.stringify(q).match(/\bi[a-f0-9]{12,48}\.(?:png|jpe?g|gif|webp|bmp|svg|emf|wmf)\b/gi)||[])}
function selectOld(part,rows,src,images){
 let out={part,questions:{},images:{}};
 for(let row of rows){
 let r=src[row.id];if(!r)throw Error('原始题号缺失');
 let q={html:r.o?.html||'',answer:r.a||'',pictures:r.images||[],solutions:[...new Set([...(r.solutions||[]),...(r.o?.art||[]).map(t=>t.src).filter(Boolean)])]};
 for(let key of imageRefs(q))out.images[key]=images[key];
 out.questions[row.id]=q
 }
 return out
}
function checkPart(part,rows,out){
 if(out.part!==part||!out.images||!out.questions||Object.keys(out.questions).length!==rows.length)throw Error('分卷数量不符');
 const used=new Set();
 for(let row of rows){
 let q=out.questions[row.id];
 if(!q||typeof q.answer!=='string'||typeof q.html!=='string'||!Array.isArray(q.solutions)||!Array.isArray(q.pictures)||(!q.answer&&!q.solutions.length))throw Error('解析或图形数据缺失');
 for(let key of imageRefs(q)){if(!Object.hasOwn(out.images,key)||typeof out.images[key]!=='string'||out.images[key].length<10)throw Error('题图不完整');used.add(key)}
 }
 if(used.size!==Object.keys(out.images).length)throw Error('存在未关联到真题的插图')
}
function openDB(){return new Promise((ok,bad)=>{
 let r=indexedDB.open('ten-year-exam-v1',1);
 r.onupgradeneeded=()=>r.result.createObjectStore('bank');r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)
})}
function dbOp(db,key,mode='get',data){return new Promise((ok,bad)=>{
 let t=db.transaction('bank',mode==='get'?'readonly':'readwrite'),s=t.objectStore('bank'),r=mode==='put'?s.put(data,key):s[mode](key);
 t.oncomplete=()=>ok(r.result);t.onabort=()=>bad(t.error);t.onerror=()=>bad(t.error)
})}
async function install(db,file,progress){
 const {files,read}=file===null?remoteBank():await zipReader(file),legacy=files.has('题库资源/7000.js'),rows=[];
 let meta=null,prev=await dbOp(db,'active');
 if(legacy){
 for(let n=7000;n<=7004;n++){let [a]=await oldPart(read,n);rows.push(...a.map(bySource).filter(Boolean))}
 }else{
 meta=JSON.parse(await read('manifest.json'));
 if(meta.format!=='zk-math-1'||!Array.isArray(meta.pages)||meta.pages.length>100||!meta.parts)throw Error('请选择本项目的私库 ZIP 或 4.0 教师版主包');
 for(let p of meta.pages){if(!/^catalog\/\d+\.json$/.test(p.path))throw Error('无效索引');let a=JSON.parse(await read(p.path));if(a.length!==p.count)throw Error('题单数量不一致');rows.push(...a)}
 }
 check(rows);const version=crypto.randomUUID(),written=[],oldInfo=new Map(prev?.rows?.map(r=>[r.id,r])||[]);
 let complete=0;
 try{
 for(let n=0;n<=82;n++){
 let batch=rows.filter(r=>r.part===n);let out=null;
 if(legacy)out=selectOld(n,batch,...await oldPart(read,n));
 else if(meta.parts[n]){
 let path=meta.parts[n].path;if(path!=='data/'+String(n).padStart(3,'0')+'.json')throw Error('分卷路径不一致');
 out=JSON.parse(await read(path))
 }else if(prev&&batch.every(r=>{let other=oldInfo.get(r.id);return other?.full&&other.part===n&&other.stamp===r.stamp}))out=await dbOp(db,prev.version+'/'+n);
 if(out){
 checkPart(n,batch,out);
 let key=version+'/'+n;
 await dbOp(db,key,'put',out);written.push(key);complete+=batch.length
 }
 for(let r of batch)r.full=!!out;
 progress(n+1,83)
 }
 if(!complete)throw Error('没有找到完整分卷');
 let head={version,complete,rows};
 await dbOp(db,'active','put',head);
 if(prev)for(let i=0;i<=82;i++)await dbOp(db,prev.version+'/'+i,'delete').catch(()=>{});
 return head
 }catch(e){for(let k of written)await dbOp(db,k,'delete').catch(()=>{});throw e}
}

function remoteBank(){
 if(document.documentElement.dataset.auth!=='github')throw Error('当前地址没有开通 GitHub 授权。');
 let seen=0;
 async function read(path){
  if(!/^(?:manifest\.json|catalog\/\d{2}\.json|data\/\d{3}\.json)$/.test(path))throw Error('题库路径异常');
  let resp;
  for(let i=0;i<3;i++){
   try{resp=await fetch('/access/part?file='+encodeURIComponent(path),{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{'X-Exam':'import'}});
    if(resp.status===403||resp.status===401)break;
    if(resp.ok){let s=await resp.text();JSON.parse(s);
     seen++;if(seen<=15)document.getElementById('progress').textContent='正在读取题库目录　'+seen+' / 15';
     return s}
   }catch{}
   await new Promise(resolve=>setTimeout(resolve,650*(i+1)))
  }
  throw Error(resp?.status===403||resp?.status===401?'授权过期，请重新登录 GitHub。':'私库读取中断，请稍后重新登录。');
 }
 return {read,files:new Set()}
}
