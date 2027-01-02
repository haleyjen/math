const {chromium}=require('playwright-core')
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const root='https://haleyjen.github.io/math/',api='https://api.github.com'
const exam=new Map,profileFiles=new Map,objects=new Map,issues=[]
let privacy=false,reads=0,writes=0
const hash=b=>crypto.createHash('sha1').update(b).digest('hex')
function add(tree,path,bytes){
 const data=Buffer.isBuffer(bytes)?bytes:Buffer.from(JSON.stringify(bytes))
 const sha=hash(data)
 objects.set(sha,data)
 tree.set(path,{type:'blob',mode:'100644',size:data.length,sha,path})
 return sha
}
if(process.env.FIXTURE_DIR){
 const base=process.env.FIXTURE_DIR
 const manifest=JSON.parse(fs.readFileSync(base+'/manifest.json'))
 for(const p of [...manifest.pages,...Object.values(manifest.parts)])add(exam,p.path,fs.readFileSync(base+'/'+p.path))
 add(exam,'manifest.json',manifest)
}else{
 const rows=Array.from({length:9915},(_,i)=>({id:'p'+i,topic:i%2?'A1':'I1',title:'样例 '+i,text:'题目 '+i,source:'测试中考',year:2017+i%10,type:'填空题',diff:1+i%5,value:1+i%5,part:Math.floor(i/120),stamp:'test'}))
 const meta={format:'zk-math-1',count:9915,pages:[{path:'catalog/00.json',count:9915}],parts:{}}
 add(exam,'catalog/00.json',rows)
 for(let i=0;i<=82;i++){
  const path='data/'+String(i).padStart(3,'0')+'.json',batch=rows.filter(r=>r.part===i)
  meta.parts[i]={path,count:batch.length}
  add(exam,path,{part:i,questions:Object.fromEntries(batch.map(r=>[r.id,{html:'<p>例题</p>',pictures:[],solutions:[],answer:'解析测试'}])),images:{}})
 }
 add(exam,'manifest.json',meta)
}
const token='github_'+'pat_'+'z'.repeat(50)
async function intercept(route,expected=token){
 const req=route.request(),url=new URL(req.url()),u=url.pathname,method=req.method()
 const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, PUT, OPTIONS','access-control-allow-headers':'authorization,content-type'}
 const reply=(json,status=200)=>route.fulfill({json,status,headers})
 if(url.origin===new URL(root).origin){
  const path=u.slice('/math/'.length)||'index.html'
  assert.ok(['index.html','app.js','app.css','core.js','cloud.js','word.js','zuoyebang.png'].includes(path))
  return route.fulfill({path:'dist/'+path})
 }
 if(url.origin!==api){issues.push(url.origin);return route.abort()}
 if(method==='OPTIONS')return reply({})
 reads++
 assert.equal(req.headers().authorization,'Bearer '+expected)
 if(u==='/user')return reply({id:365438169,login:'haleyjen'})
 const repo='/repos/haleyjen/math-data'
 assert.ok(u.startsWith(repo))
 if(u===repo)return reply({id:1520661552,owner:{id:365438169},full_name:'haleyjen/math-data',private:privacy,visibility:privacy?'private':'public',permissions:{push:true}})
 assert.equal(privacy,true)
 const path=u.slice(repo.length)
 if(path.startsWith('/git/trees/')){
  const tree=[...(path.endsWith('/main')?exam:profileFiles).values()]
  return reply({sha:hash(JSON.stringify(tree)),tree})
 }
 if(path.startsWith('/git/blobs/')){
  const body=objects.get(path.split('/').pop())
  return route.fulfill({body,contentType:'application/octet-stream',headers})
 }
 if(path.startsWith('/contents/')&&method==='PUT'){
  const key=path.slice('/contents/'.length),v=req.postDataJSON()
  assert.equal(v.branch,'personal')
  assert.ok(key==='profile.json'||/^pictures\/clip[a-f0-9]+\.png$/.test(key))
  if(v.sha!==profileFiles.get(key)?.sha)return reply({},409)
  const data=Buffer.from(v.content,'base64')
  assert.equal(data.includes(expected),false);writes++
  return reply({content:{sha:add(profileFiles,key,data)}})
 }
 issues.push(path);return reply({},404)
}
async function start(b){
 const p=await b.newPage({viewport:{width:1320,height:855}})
 p.setDefaultTimeout(17000)
 p.on('pageerror',e=>issues.push(e.message))
 await p.route('**/*',route=>intercept(route).catch(e=>{issues.push(e.message);return route.abort()}))
 await p.goto(root);await p.waitForSelector('#library[open]')
 await p.click('#linkOptions summary');await p.fill('#cloudKey',token);await p.check('#trust')
 return p
}
async function sync(p){
 await p.locator('#library').waitFor({state:'hidden'})
 await p.locator('#syncState').filter({hasText:/^已同步$/}).waitFor({state:'attached'})
 await p.waitForSelector('#detail .ratings')
}
function saved(){return JSON.parse(objects.get(profileFiles.get('profile.json').sha))}
async function testAccount(b){
 const config={client:'clientForTests12345',slug:'math-for-test'}
 const access='ghu_'+'s'.repeat(30),refresh='ghr_'+'t'.repeat(40)
 let setup=true,exchanges=0,renewed=0,tamper=false,challenge=''
 const p=await b.newPage({viewport:{width:1280,height:820}})
 p.setDefaultTimeout(10000)
 p.on('pageerror',e=>issues.push(e.message))
 p.on('dialog',d=>d.accept())
 await p.route('**/*',async route=>{
  try{
   const req=route.request(),url=new URL(req.url()),u=url.pathname
   if(url.origin===new URL(root).origin&&u==='/math/'){
    const body=fs.readFileSync('dist/index.html','utf8')
     .replace(/<meta name="github-exchange"[^>]*>/,'')
     .replace('</head>','<meta name="github-exchange" content="https://login.example.invalid"></head>')
     .replace(/connect-src https:\/\/api\.github\.com[^;]*;/,'connect-src https://api.github.com https://login.example.invalid;')
    return route.fulfill({body,contentType:'text/html'})
   }
   if(url.origin==='https://github.com'){
    const state=url.searchParams.get('state')
    let next
    if(u==='/settings/apps/new'){
     const manifest=JSON.parse(new URLSearchParams(req.postData()).get('manifest'))
     assert.equal(manifest.public,false);assert.deepEqual(manifest.default_permissions,{contents:'write'})
     assert.equal(req.method(),'POST');assert.ok(state&&state.length>=32)
     assert.equal(manifest.url,root);assert.equal(manifest.redirect_url,root)
     assert.deepEqual(manifest.callback_urls,[root]);assert.equal(manifest.setup_url,root)
     assert.deepEqual(manifest.hook_attributes,{url:root,active:false})
     assert.deepEqual(manifest.default_events,[])
     next=root+'?code=testAppRegister&state='+state
    }else if(u==='/apps/'+config.slug+'/installations/new'){
     next=root+'?installation_id=23&setup_action=install'
    }else{
     assert.equal(u,'/login/oauth/authorize');assert.equal(url.searchParams.get('redirect_uri'),root)
     challenge=url.searchParams.get('code_challenge');assert.equal(challenge.length,43)
     next=root+'?code=testAuthorize&state='+(tamper?'invalid':state)
    }
    return route.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(next)+')</script>'})
   }
   if(url.origin==='https://login.example.invalid'){
    const headers={'access-control-allow-origin':new URL(root).origin,'access-control-allow-headers':'content-type','access-control-allow-methods':'POST,OPTIONS'}
    const ok=json=>route.fulfill({headers,json})
    if(req.method()==='OPTIONS')return ok({})
    const x=req.postDataJSON()
    if(u==='/config')return ok(setup?{setup:true}:config)
    if(u==='/register'){assert.equal(x.code,'testAppRegister');setup=false;return ok(config)}
    if(u==='/exchange'){
     assert.equal(x.code,'testAuthorize')
     assert.equal(crypto.createHash('sha256').update(x.verifier).digest('base64url'),challenge)
     exchanges++;return ok({access,refresh,seconds:3600})
    }
    if(u==='/renew'){assert.equal(x.refresh,refresh);renewed++;return ok({access,refresh,seconds:7200})}
    throw Error('unexpected route')
   }
   await intercept(route,access)
  }catch(e){issues.push(e.message);return route.abort()}
 })
 await p.goto(root);await p.waitForSelector('#library[open]')
 assert.equal(await p.isVisible('#cloudKey'),false)
 await p.click('#githubSignIn');await p.waitForSelector('#detail .ratings');await sync(p)
 assert.equal(exchanges,1);assert.equal(p.url(),root)
 assert.equal(await p.evaluate(()=>bank.complete),9915)
 assert.ok(!JSON.stringify(await p.evaluate(()=>[localStorage,sessionStorage])).includes(access))
 await p.addInitScript(()=>{const real=Date.now;Date.now=()=>real()+3700000})
 await p.reload();await sync(p);assert.equal(renewed,1);assert.equal(exchanges,1)
 await p.click('#syncState');await p.click('#disconnect');await p.waitForSelector('#githubSignIn')
 tamper=true;await p.click('#githubSignIn')
 await p.getByText('授权校验失败',{exact:false}).waitFor()
 assert.equal(exchanges,1)
 tamper=false;await p.click('#githubSignIn');await p.waitForSelector('#detail .ratings');await sync(p)
 assert.equal(exchanges,2);assert.deepEqual(issues,[])
 console.log('PASS owner setup, GitHub-only form, PKCE, cache renewal, disconnect, invalid callback rejection and repeat sign-in')
 await p.close()
}

async function run(){
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome'})
 try{
  const p=await start(b)
  assert.equal(reads,0);await p.click('#connect')
  await p.waitForSelector('#cloudMessage:not(:empty)');assert.equal(writes,0)
  assert.match(await p.innerText('#cloudMessage'),/私有状态/)
  // Recreate the upgrade path from a pre-existing local collection.
  await p.evaluate(async()=>{
   mine.title='旧版讲义夹'
   await save()
  })
  privacy=true
  await p.click('#connect');await sync(p)
  assert.equal(await p.evaluate(()=>bank.complete),9915)
  assert.equal(saved().title,'旧版讲义夹')
  console.log('PASS signed out, public repository blocked, catalog loaded, first profile initialized')
  await p.click('#star');await p.click('#add')
  const id=await p.evaluate(()=>cur)
  await p.click('#edit');await p.fill('input[name=title]','直角三角形新标题');await p.click('#detail form .blue')
  await p.waitForSelector('#detail .ratings')
  await p.click('#newItem');await p.fill('#editStem','设直角三角形两条直角边为 3、4，求斜边。')
  await p.fill('#editAnswer','5')
  await p.locator('#editStem').evaluate(async n=>{
   const c=document.createElement('canvas');c.width=90;c.height=60
   const pen=c.getContext('2d');pen.beginPath();pen.moveTo(8,8);pen.lineTo(8,50);pen.lineTo(64,50);pen.closePath();pen.stroke()
   const blob=await new Promise(r=>c.toBlob(r))
   const d=new DataTransfer();d.items.add(new File([blob],'triangle.png',{type:'image/png'}))
   n.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))
  })
  await p.waitForSelector('.editPic')
  await p.click('#detail form .blue');await p.waitForSelector('#detail .ratings');await sync(p)
  assert.ok(saved().stars.includes(id)&&saved().bag.includes(id))
  assert.equal(saved().edits[id].title,'直角三角形新标题')
  assert.equal(saved().local.length,1);assert.equal(profileFiles.size,2)
  console.log('PASS star, bag, edited exam, new question and clipboard image saved only on personal branch')
  await p.reload();await sync(p)
  const other=await start(b)
  await other.click('#connect');await sync(other)
  assert.equal(await other.evaluate(()=>mine.local[0].answer),'5')
  assert.equal(await other.evaluate(k=>mine.edits[k].title,id),'直角三角形新标题')
  await other.selectOption('#sourceFilter','own')
  await other.waitForSelector('#detail .body img')
  assert.ok(await other.locator('#detail .body img').evaluate(async im=>{await im.decode();return im.naturalWidth===90}))
  console.log('PASS remembered authorization and second device restoration')
  await other.click('#star');await sync(other)
  const n=writes;await p.click('#star')
  await p.locator('#syncState.warning').waitFor({state:'attached'})
  assert.equal(writes,n)
  await p.click('#syncState');await p.click('#syncNow');await sync(p)
  assert.deepEqual(issues,[])
  console.log('PASS stale writes blocked and manual resync succeeded')
  privacy=false;const m=writes;await p.click('#add')
  await p.locator('#syncState.warning').waitFor({state:'attached'})
  assert.equal(writes,m);assert.deepEqual(issues,[])
  console.log('PASS privacy change blocked writes')
  privacy=true;await testAccount(b)
 }catch(e){console.log(issues.slice(0,4));for(const c of b.contexts())for(const p of c.pages())console.log(await p.evaluate(()=>['syncState','cloudMessage','progress'].map(k=>document.getElementById(k)?.textContent)));throw e}
 finally{await b.close()}
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
