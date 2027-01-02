'use strict';
// Private data lives on GitHub. Never include credentials in exports or any request to Pages.
const privateBank=(()=>{
 const api='https://api.github.com',repo='/repos/haleyjen/math-data',branch='personal'
 const grantKey='math-data/auth-v1',baseKey='math-data/base-v1'
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 const encode=txt=>new TextEncoder().encode(txt)
 const to64=bytes=>{let out='';for(let i=0;i<bytes.length;i+=24576)out+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));return out}
 const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 const err=message=>Object.assign(new Error(message),{privateMessage:true})
 const display=e=>e?.privateMessage?e.message:'同步未完成。已保留原来的数据，请检查网络或浏览器存储空间。'
 const messages={401:'授权已过期，请重新连接私库。',403:'无法读写，请检查 Contents 权限和 GitHub 请求额度。',404:'无法读取 math-data 私库，请确认应用已安装到 math-data。',409:'另一台设备已修改资料，请点「同步」合并更改。',422:'私库内容有变化，请重新同步。',413:'数据过大，请先导出备份。'}
 let auth=null,renewing=null,revision=0,finished=0,waiting,job,issue='',syncing=false,head=null,known={}
 const dirty=()=>!!(auth&&(revision!==finished||job||syncing))
 const label=()=>issue?'待同步':syncing||job?'同步中':auth?(revision===finished?'已同步':'待同步'):'连接私库'
 function paint(){
  const b=$('syncState')
  b.textContent=label();b.title=issue||'GitHub 私库 · 题库与备份';b.classList.toggle('warning',!!issue)
  $('connectBox').hidden=!!auth&&!issue; $('installApp').hidden=!issue||issue!==messages[404]||!$('installApp').onclick
  $('syncNow').hidden=$('disconnect').hidden=!auth
  $('lead').textContent=auth?'真题来自 math-data 私库。收藏、题单、自录题、配图和修改会自动同步。':'登录后自动读取私库，同步收藏、题单和改题记录。'
  $('cloudMessage').textContent=issue
 }
 // OAuth is bound to this tab. Only one-time codes go to the restricted exchange service.
 const page='https://haleyjen.github.io/math/',relay=document.querySelector('meta[name="github-exchange"]')?.content||''
 const pendingKey='math/github/pending', lifetime=15*60*1000
 const b64url=b=>to64(b).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
 const nonce=()=>b64url(crypto.getRandomValues(new Uint8Array(32)))
 const expired=()=>err('登录已过期，请重新用 GitHub 登录。')
 const validConfig=x=>typeof x?.client==='string'&&/^[\w-]{10,128}$/.test(x.client)&&typeof x.slug==='string'&&/^[a-z0-9-]{2,100}$/.test(x.slug)
 const validAccess=x=>typeof x==='string'&&/^ghu_[a-zA-Z0-9_]{20,512}$/.test(x)
 const validRefresh=x=>typeof x==='string'&&/^ghr_[a-zA-Z0-9_]{20,512}$/.test(x)
 const validSession=g=>validConfig(g)&&validAccess(g.access)&&(!g.refresh||validRefresh(g.refresh))&&Number.isFinite(g.until)
 const savePending=x=>sessionStorage.setItem(pendingKey,JSON.stringify({...x,time:Date.now()}))
 async function send(path,payload={}){
  if(!relay||!/^https:\/\/[a-z0-9.-]+$/.test(relay))throw err('登录服务尚未启用。')
  let r
  try{
   r=await fetch(relay+path,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)})
   const value=await r.json()
   if(r.ok)return value
   if(value.reason==='owner')throw err('请用题库所有者 haleyjen 的 GitHub 账号授权。')
   if(value.reason==='manifest')throw err('未完成 GitHub 应用确认，请重试。')
   if(r.status===401)throw expired()
  }catch(e){if(e.privateMessage)throw e}
  throw err('暂时无法完成 GitHub 授权，请检查网络后再试。')
 }
 function asSession(config,res){
  const g={client:config.client,slug:config.slug,access:res.access,refresh:res.refresh||'',until:res.seconds?Date.now()+res.seconds*1000:0}
  if(!validSession(g)||!g.until||!g.refresh)throw expired()
  return g
 }
 async function authorize(config,remember){
  if(!validConfig(config))throw err('GitHub 应用尚未配置。')
  const verifier=nonce(),state=nonce()
  const challenge=b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',encode(verifier))))
  savePending({step:'login',verifier,state,remember,config})
  const url=new URL('https://github.com/login/oauth/authorize')
  url.search=new URLSearchParams({client_id:config.client,redirect_uri:page,state,code_challenge:challenge,code_challenge_method:'S256',scope:'offline_access',allow_signup:'false',login:'haleyjen'})
  location.assign(url)
 }
 function register(remember){
  const state=nonce()
  savePending({step:'register',state,remember})
  const manifest={
   name:'HaleyMath-'+crypto.randomUUID().slice(0,8),url:page,
   redirect_url:page,callback_urls:[page],setup_url:page,
   public:false,request_oauth_on_install:false,
   // GitHub requires a URL inside hook_attributes even with delivery disabled.
   hook_attributes:{url:page,active:false},default_events:[],
   default_permissions:{contents:'write'},
   description:'中考题库 · 仅选择 math-data，用于读取真题并同步个人修改、收藏和题单。'
  }
  const form=document.createElement('form'),field=document.createElement('input')
  form.method='post';form.action='https://github.com/settings/apps/new?state='+state
  field.type='hidden';field.name='manifest';field.value=JSON.stringify(manifest)
  form.append(field);document.body.append(form);form.submit();form.remove()
 }
 function installApp(config,remember){
  if(!validConfig(config))throw err('未能取得 GitHub 应用配置。')
  savePending({step:'install',config,remember})
  location.assign('https://github.com/apps/'+config.slug+'/installations/new')
 }
 async function begin(){
  if(ed||syncing||installing||job||committing||(dirty()&&!issue))return toast('请先完成编辑和同步')
  if(location.origin!==new URL(page).origin)return void ($('cloudMessage').textContent='请在正式的 GitHub Pages 网址登录。')
  const b=$('githubSignIn');b.disabled=true;sessionStorage.removeItem(pendingKey)
  $('cloudMessage').textContent='';$('progress').textContent='正在连接 GitHub…'
  try{
   await writing
   const config=await send('/config'),remember=$('rememberAccount').checked
   if(config.setup){
    if(!confirm('首次启用时，请确保已在这个浏览器登录 haleyjen。接下来点 Create GitHub App，再选 Only select repositories，只勾选 math-data。以后直接用账号登录。'))return
    register(remember)
   }else await authorize(config,remember)
  }catch(e){$('cloudMessage').textContent=display(e)}
  finally{b.disabled=false;$('progress').textContent=''}
 }
 async function callback(){
  const qs=new URLSearchParams(location.search)
  if(!['code','error','installation_id','setup_action'].some(k=>qs.has(k)))return null
  history.replaceState(null,'',location.pathname)
  const pending=JSON.parse(sessionStorage.getItem(pendingKey)||'null')
  sessionStorage.removeItem(pendingKey)
  if(!pending||Date.now()-pending.time>lifetime||Date.now()<pending.time)throw expired()
  if(qs.has('error'))throw err('已取消 GitHub 授权，原来的数据会保留。')
  if(pending.step==='install'){
   if(!/^\d+$/.test(qs.get('installation_id')))throw err('请在 GitHub 选择 math-data 并确认安装。')
   await authorize(pending.config,pending.remember)
   return {redirect:true}
  }
  if(!pending.state||pending.state!==qs.get('state')||!qs.get('code'))throw err('授权校验失败，请在这个页面重新登录。')
  if(pending.step==='register'){
   const config=await send('/register',{code:qs.get('code')})
   installApp(config,pending.remember);return {redirect:true}
  }
  if(pending.step!=='login'||!validConfig(pending.config))throw expired()
  const grant=await send('/exchange',{client:pending.config.client,code:qs.get('code'),verifier:pending.verifier})
  return {account:asSession(pending.config,grant),remember:pending.remember}
 }
 async function readGrant(){
  const row=await dbOp(db,grantKey)
  if(!row)return null
  const raw=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv},row.secret,row.ciphertext))
  if(raw.startsWith('github_pat_'))return raw
  const g=JSON.parse(raw)
  if(!validSession(g))throw expired()
  g.saved=true
  return g
 }
 async function bearer(key){
  if(typeof key==='string')return key
  if(!validSession(key))throw expired()
  if(!key.until||key.until>Date.now()+90000)return key.access
  if(!key.refresh)throw expired()
  const rotate=async()=>{
   if(key.until>Date.now()+90000)return key.access
   if(key.saved){
    const shared=await readGrant()
    if(shared?.client!==key.client)throw expired()
    if(shared.until>key.until)Object.assign(key,shared)
    if(key.until>Date.now()+90000)return key.access
   }
   const update=asSession(key,await send('/renew',{client:key.client,refresh:key.refresh}))
   Object.assign(key,update)
   if(key.saved&&(await readGrant())?.client===key.client)await store(key)
   return key.access
  }
  if(navigator.locks)return navigator.locks.request('math/github/renew',rotate)
  if(!renewing)renewing=rotate().finally(()=>{renewing=null})
  return renewing
 }
 async function request(key,path,{body,raw=false}={}){
  if(!path.startsWith(repo+'/')&&path!==repo&&path!=='/user')throw err('请求路径无效。')
  const url=new URL(api+path)
  if(url.origin!==api||url.pathname+url.search!==path)throw err('请求路径无效。')
  const headers={Authorization:'Bearer '+await bearer(key),Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json'}
  if(body)headers['Content-Type']='application/json'
  let r
  try{r=await fetch(url,{method:body?'PUT':'GET',headers,body:body?JSON.stringify(body):undefined,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(body||raw?85000:22000)})}
  catch{throw err('暂时连不上 GitHub，请稍后重试。')}
  if(!r.ok)throw err(messages[r.status]||'GitHub 请求失败，请稍后重试。')
  return raw?new Uint8Array(await r.arrayBuffer()):r.json()
 }
 async function verify(key,checkUser=false){
  if(checkUser&&(await request(key,'/user')).id!==365438169)throw err('请使用此题库所属的 GitHub 账号。')
  const r=await request(key,repo)
  if(r.id!==1520661552||r.owner?.id!==365438169||r.full_name?.toLowerCase()!=='haleyjen/math-data'||r.private!==true||r.visibility!=='private'||r.archived||r.disabled||r.permissions?.push===false)
   throw err('仓库身份、私有状态或权限不符合要求，已停止同步。')
 }
 async function tree(key,name){
  const t=await request(key,repo+'/git/trees/'+name+'?recursive=1')
  if(t.truncated||!Array.isArray(t.tree))throw err('私库目录不完整，已停止同步。')
  const files=Object.fromEntries(t.tree.filter(x=>x.type==='blob'&&x.mode==='100644').map(x=>[x.path,{sha:x.sha,size:x.size}]))
  return {sha:t.sha,files}
 }
 async function bytes(key,item){
  if(!item||!/^[a-f0-9]{40}$/.test(item.sha)||item.size>48000000)throw err('私库文件缺失或过大。')
  const buf=await request(key,repo+'/git/blobs/'+item.sha,{raw:true})
  if(buf.length!==item.size)throw err('下载不完整，请重新同步。')
  return buf
 }
 const json=async(key,item)=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(key,item)))
 async function batches(list,fn){
  const out=[]
  for(let i=0;i<list.length;i+=4)out.push(...await Promise.all(list.slice(i,i+4).map(fn)))
  return out
 }
 async function catalog(key){
  const main=await tree(key,'main')
  if(bank?.privateTree===main.sha&&bank?.cloudParts)return bank
  const manifest=await json(key,main.files['manifest.json'])
  if(manifest.format!=='zk-math-1'||manifest.count!==9915||!Array.isArray(manifest.pages)||manifest.pages.length>100)throw err('真题目录格式不符。')
  let n=0
  const rows=(await batches(manifest.pages,async page=>{
   if(!/^catalog\/\d+\.json$/.test(page.path))throw err('索引地址无效。')
   const list=await json(key,main.files[page.path])
   if(!Array.isArray(list)||list.length!==page.count)throw err('索引未完整载入。')
   $('progress').textContent='读取索引　'+(++n)+' / '+manifest.pages.length
   return list
  })).flat()
  check(rows)
  const cloudParts={}
  for(let n=0;n<=82;n++){
   const part=manifest.parts[n],path='data/'+String(n).padStart(3,'0')+'.json'
   if(part?.path!==path||!main.files[path]||part.count!==rows.filter(r=>r.part===n).length)throw err('私库分卷尚未齐全，请稍后重试。')
   cloudParts[n]=main.files[path]
  }
  for(const r of rows)r.full=true
  return {rows,complete:rows.length,version:'gh/'+main.sha,privateTree:main.sha,cloudParts}
 }
 async function part(source,n){
  const k=source.version+'/'+n,stored=await dbOp(db,k)
  if(stored||!source.cloudParts)return stored
  const key=auth
  if(!key)throw err('本卷尚未缓存，请在左下角连接私库。')
  await verify(key)
  const out=await json(key,source.cloudParts[n])
  checkPart(n,source.rows.filter(x=>x.part===n),out)
  if(key!==auth)throw err('私库连接已切换。')
  await dbOp(db,k,'put',out).catch(()=>{})
  return out
 }
 function profile(v,source){
  if(v?.format!=='math-teacher-1'||!Array.isArray(v.local)||!v.local.every(x=>isLocal(x)&&validateRecord(x))||typeof v.title!=='string'||!v.edits||typeof v.edits!=='object'||Array.isArray(v.edits))throw err('个人资料格式有误，原记录已保留。')
  const ids=new Set([...source.rows,...v.local].map(q=>q.id))
  if(ids.size!==source.rows.length+v.local.length||![v.stars,v.bag].every(a=>Array.isArray(a)&&a.every(id=>ids.has(id)))||Object.entries(v.edits).some(([k,r])=>!ids.has(k)||!validateRecord(r)))throw err('个人资料与题库不匹配，原记录已保留。')
  return {format:v.format,stars:v.stars,bag:v.bag,edits:v.edits,last:ids.has(v.last)?v.last:'',title:v.title,local:v.local}
 }
 function merge(base,local,remote){
  let conflict=false
  function pick(b,l,r){
   if(same(l,b))return r
   if(same(r,b)||same(l,r))return l
   conflict=true;return l
  }
  function records(b,l,r){
   let out={}
   for(const id of new Set([...Object.keys(l),...Object.keys(r)])){
    const q=pick(b[id],l[id],r[id])
    if(q!==undefined)out[id]=q
   }
   return out
  }
  function combine(b,l,r){
   if(same(l,b))return r
   if(same(r,b)||same(l,r))return l
   const old=new Set(b),here=new Set(l),there=new Set(r)
   return [...new Set([...l,...r])].filter(k=>!old.has(k)||here.has(k)&&there.has(k))
  }
  const dict=a=>Object.fromEntries(a.map(q=>[q.id,q]))
  const result={...local,title:pick(base.title,local.title,remote.title),last:local.last||remote.last}
  result.local=Object.values(records(dict(base.local),dict(local.local),dict(remote.local)))
  result.edits=records(base.edits,local.edits,remote.edits)
  for(const k of ['stars','bag'])result[k]=combine(base[k],local[k],remote[k])
  if(conflict){
   if(!confirm('两台设备修改了同一条记录。点「确定」保留本机冲突项并合并其余修改。点「取消」暂停同步，双方记录都保留。'))throw err('已暂停同步。可以先导出个人备份，再决定保留哪个版本。')
  }
  return result
 }
 async function put(key,path,content,sha){
  if(content.length>60000000)throw err('图片或个人资料过大，请导出备份。')
  await verify(key)
  if(key!==auth)throw err('私库连接已切换。')
  const result=await request(key,repo+'/contents/'+path,{body:{branch,content,sha,message:path==='profile.json'?'保存个人题库':'保存题目配图'}})
  if(!/^[0-9a-f]{40}$/.test(result.content?.sha))throw err('没有收到 GitHub 保存确认。')
  return result.content.sha
 }
 async function upload(){
  const key=auth
  await verify(key)
  const local=profile(structuredClone(mine),bank)
  const files=await tree(key,branch)
  if((files.files['profile.json']?.sha||null)!==head)throw err(messages[409])
  for(const name of mediaKeys(local)){
   const path='pictures/'+name
   const remote=files.files[path]
   if(remote&&known[name]===remote.sha)continue
   const data=(await readMedia([name]))[name]
   if(!remote)known[name]=await put(key,path,data)
   else if(known[name]!==remote.sha&&to64(await bytes(key,remote))!==data)throw err('两台设备有同名图片，已暂停同步并保留双方原件。')
   else known[name]=remote.sha
  }
  head=await put(key,'profile.json',to64(encode(JSON.stringify(local))),head||undefined)
  await dbOp(db,baseKey,'put',{head,data:local,pictures:known})
 }
 function flush(){
  clearTimeout(waiting)
  if(job)return job
  if(!auth||syncing||finished===revision||issue)return
  job=(async()=>{
   while(finished!==revision&&auth&&!issue){
    const target=revision
    await writing;await upload();finished=target
   }
  })().catch(e=>{issue=display(e);toast(issue)}).finally(()=>{job=null;paint()})
  paint()
  return job
 }
 function changed(){
  if(!auth||syncing)return
  revision++;paint();clearTimeout(waiting);waiting=setTimeout(flush,1200)
 }
 async function store(key){
  if(!key)return dbOp(db,grantKey,'delete')
  await dbOp(db,grantKey,'put',await seal(key))
 }
 async function seal(key){
  const secret=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},secret,encode(typeof key==='string'?key:JSON.stringify(key)))
  return {secret,iv,ciphertext}
 }
 async function connect(key,remember=null){
  if(syncing||installing||committing||ed)return
  if(typeof key==='string'?!/^github_pat_[a-zA-Z0-9_]{30,250}$/.test(key):!validSession(key)){$('cloudMessage').textContent='请使用 GitHub 细粒度访问令牌。';return}
  const main=document.querySelector('main')
  let push=false,accepted=false
  syncing=true;main.inert=true;installing=true
  $('library').setAttribute('aria-busy','true')
  for(const b of $('library').querySelectorAll('button,input'))b.disabled=true
  $('progress').textContent='正在验证 GitHub 私库…';$('cloudMessage').textContent=''
  try{
   clearTimeout(waiting);if(job)await job
   await writing
   await verify(key,true)
   const [source,privateTree,baseline]=await Promise.all([catalog(key),tree(key,branch),dbOp(db,baseKey)])
   const item=privateTree.files['profile.json']
   if(!item&&baseline?.head)throw err('私库中的个人资料已被移除，请检查历史版本。')
   const remote=item?profile(await json(key,item),source):fresh()
   const local=profile(mine,source)
   const clean=profile(baseline?.data||fresh(),source)
   const both=profile(merge(clean,local,remote),source)
   const media={},shas={},remoteKeys=mediaKeys(remote)
   $('progress').textContent='正在核对收藏、题单和图片…'
   await batches([...mediaKeys(both)],async name=>{
    const file=privateTree.files['pictures/'+name]
    const here=await dbOp(db,'picture/'+name)
    if(file){
     shas[name]=file.sha
     if(here&&baseline?.pictures?.[name]===file.sha)return
     const data=to64(await bytes(key,file))
     if(here&&here!==data)throw err('同名图片内容不一致。请先导出备份。')
     media[name]=data
     await image(name,media).decode().catch(()=>{throw err('图片无法打开，已保留原有记录。')})
    }else if(!here||remoteKeys.has(name))throw err('个人配图缺失，请恢复备份。')
   })
   if(remember!==null&&typeof key!=='string')key.saved=remember
   const nextGrant=remember===true?await seal(key):null
   const sha=item?.sha||null
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('bank','readwrite'),s=tx.objectStore('bank')
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error())
    try{
     if(remember===true)s.put(nextGrant,grantKey)
     else if(remember===false)s.delete(grantKey)
     s.put(source,'active');s.put(both,'personal');s.put({head:sha,data:remote,pictures:shas},baseKey)
     for(const [name,data] of Object.entries(media))s.put(data,'picture/'+name)
    }catch(e){tx.abort();reject(e)}
   })
   auth=key;mine=both;known=shas;head=sha;issue=''
   finished=revision
   push=!item||!same({...both,last:''},{...remote,last:''})
   activate(source)
   $('cloudKey').value='';$('linkOptions').open=false
   $('library').close();accepted=true
   if(!push&&remember!==null)toast('已同步 · '+num(source.complete)+' 道真题')
  }catch(e){issue=display(e)
   if(typeof key!=='string'&&issue===messages[404]){
    $('installApp').hidden=false
    $('installApp').onclick=()=>installApp({client:key.client,slug:key.slug},remember??!!key.saved)
   }
   if(bank&&!$('library').open)toast(issue)}
  finally{
   syncing=false;installing=false;main.inert=false;$('library').removeAttribute('aria-busy')
   for(const b of $('library').querySelectorAll('input,button'))b.disabled=false
   $('closeDb').disabled=$('remove').disabled=$('restore').disabled=$('backup').disabled=!bank
   $('progress').textContent=bank?'题库共 '+num(bank.rows.length)+' 道，资料齐全 '+num(bank.complete)+' 道。':''
   paint()
   if(!accepted&&!bank&&!$('library').open)setup()
  }
  if(push){changed();await flush();if(!issue)toast('个人资料已保存到 GitHub 私库')}
 }
 async function boot(){
  $('syncState').onclick=()=>{if(!ed&&!syncing)setup()}
  if(relay){
   $('accountActions').hidden=false
   $('linkOptions').querySelector('summary').textContent='其他连接方式'
   $('githubSignIn').onclick=begin
  }
  $('connect').onclick=()=>connect($('cloudKey').value.trim(),$('trust').checked)
  $('cloudKey').onkeydown=e=>{if(e.key==='Enter')$('connect').click()}
  $('library').addEventListener('close',()=>{$('cloudKey').value=''})
  $('syncNow').onclick=()=>connect(auth)
  $('disconnect').onclick=async()=>{
   if(syncing||job)return toast('正在同步，请稍候')
   if(revision!==finished&&!confirm('仍有未上传的内容。断开后会保留本机记录，确定断开？'))return
   clearTimeout(waiting);auth=null;issue='';finished=revision
   await store(null);paint();$('progress').textContent='已移除本机授权。私库数据和本机缓存已保留。'
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
  window.addEventListener('online',()=>{if(auth&&issue&&!syncing&&!ed&&!installing&&!job&&!document.querySelector('dialog[open]'))connect(auth)})
  paint()
  try{
   const back=relay?await callback():null
   if(back?.redirect)return true
   const key=back?.account||await readGrant()
   if(!key)return false
   if(!$('library').open)setup()
   await connect(key,back?back.remember:null)
   if(!back&&!auth&&bank&&$('library').open)$('library').close()
   return !!auth
  }catch(e){issue=display(e);if(!$('library').open)setup();paint();return false}
 }
 return {boot,part,paint,dirty,changed,connected:()=>!!auth}
})()
