const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process');
async function checkShell(page){
 const tabIcon=await page.getAttribute('link[rel="icon"]','href');
 assert.equal(tabIcon,'zuoyebang.png');
 assert.equal(await page.evaluate(async()=>{const img=document.querySelector('.logo img');await img.decode();return img.naturalWidth}),256);
 assert.equal(await page.title(),'中考题库');
 assert.equal(await page.innerText('.brand strong'),'中考题库');
 assert.equal(await page.locator('.brand sup').count(),0);
 assert.equal((await page.innerText('#library .logo')).trim(),'中考题库');
 assert.equal(await page.locator('#upgradePanel .version b').textContent(),'中考题库');
 assert.equal(await page.locator('#sourceFilter').count(),1);
 assert.equal(await page.locator('#chapters').count(),1);
 assert.equal(await page.locator('#exportChosen').count(),1);
 console.log('Live three-pane shell and PNG icon loaded');
}
(async()=>{
 const b=await chromium.launch({executablePath:cp.execSync('which google-chrome').toString().trim(),headless:true});
 try{

 // Test the published login entry point in an empty browser context.
 // No GitHub account, real sign-in, form submission or personal data is needed.
 if(process.env.GITHUB_REPOSITORY==='haleyjen/math' && process.env.GITHUB_REF==='refs/heads/main'){
  const prod='https://math-l5f5.netlify.app';
  const page=await b.newPage();
  page.setDefaultTimeout(20000);
  const home=await page.goto(prod+'/');
  assert.equal(home.status(),200,'Production should open without a Netlify account');
  await page.waitForSelector('#library[open] #gateway');
  assert.equal(await page.getAttribute('#gateway','href'),'/access/login');
  assert.equal(await page.innerText('#gateway'),'用 GitHub 登录');
  await checkShell(page);
  console.log('Published login button available');
  const route=await page.request.get(prod+'/access/login',{maxRedirects:0});
  console.log('Sign-in response',route.status());
  assert.match(route.headers()['cache-control']||'',/no-store/);
  const flow=route.headersArray().some(h=>h.name.toLowerCase()==='set-cookie'&&h.value.startsWith('__Host-math-flow=')&&/HttpOnly/i.test(h.value));
  assert.ok(flow,'Secure sign-in flow cookie missing');
  if(route.status()===200){
   const body=await route.text();
   assert.ok(body.includes('在 GitHub 创建私人应用')&&body.includes('https://github.com/settings/apps/new?state='),'Initial setup not available');
   assert.ok(body.includes(prod+'/access/registered')&&body.includes(prod+'/access/callback'));
   console.log('First-use registration form ready');
  }else{
   assert.equal(route.status(),303);
   const redirect=new URL(route.headers().location);
   assert.equal(redirect.origin+redirect.pathname,'https://github.com/login/oauth/authorize');
   assert.equal(redirect.searchParams.get('redirect_uri'),prod+'/access/callback');
   console.log('GitHub authorization redirect ready');
  }
  const denied=await page.request.post(prod+'/access/part?file=manifest.json',{headers:{Origin:prod,'X-Exam':'import'},maxRedirects:0});
  assert.equal(denied.status(),403);
  console.log('Anonymous import denied on production');
  await page.close();
 }
 const p=await b.newPage({viewport:{width:1380,height:860}});
 p.setDefaultTimeout(13000);
 let errors=[];p.on('pageerror',err=>{console.error(err.message);errors.push(err.message)});
 const url='https://haleyjen.github.io/math/';
 const res=await p.goto(url);assert.equal(res.status(),200);await p.waitForSelector('#library[open]');console.log('Public site opened');await checkShell(p);
 const gate=await p.getAttribute('#gateway','href');
 assert.equal(gate,'https://math-l5f5.netlify.app/access/login');
 assert.equal(await p.innerText('#gateway'),'用 GitHub 登录');
 assert.equal(await p.getAttribute('#direct a','href'),'https://github.com/haleyjen/math-data/archive/refs/heads/main.zip');
 const response=await p.request.get(gate,{maxRedirects:0});
 assert.equal(response.status(),303);
 const auth=new URL(response.headers().location);
 assert.equal(auth.origin+auth.pathname,'https://github.com/login/oauth/authorize');
 assert.equal(auth.searchParams.get('redirect_uri'),'https://math-l5f5.netlify.app/access/callback');
 console.log('Public entry to GitHub login passed');
 await p.evaluate(()=>{const dt=new DataTransfer();dt.items.add(new File(['bad'],'bad.txt'));document.querySelector('#library').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))});
 assert.match(await p.innerText('#progress'),/ZIP/);
 const anon=await p.request.get('https://api.github.com/repos/haleyjen/math-data/contents/manifest.json');
 // A rate-limited GitHub API response cannot establish repository privacy.
 // Require a 404 on the actual file URL if the API refuses a runner's request.
 if([403,429].includes(anon.status())){
  console.log('GitHub API unavailable to anonymous runner; checking file visibility directly.');
  const raw=await p.request.head('https://raw.githubusercontent.com/haleyjen/math-data/main/manifest.json',{maxRedirects:0});
  assert.equal(raw.status(),404,'The raw data file must be hidden');
 }else assert.equal(anon.status(),404);
 console.log('Anonymous private-file request rejected');
 const archive=await p.evaluate(async()=>{
 const archiveName='example-main/';
 const count=9915,rows=Array.from({length:count},(_,i)=>({id:'p'+i,topic:i%2?'A1':'I1',title:'练习 '+i,text:'题目 '+i,source:'测试中考',year:2017+(i%10),type:'选择题',diff:1+i%5,value:1+i%5,part:Math.floor(i/120),stamp:'test'}));
 const meta={format:'zk-math-1',pages:[{path:'catalog/00.json',count}],parts:{}};
 const files=[[archiveName+'catalog/00.json',JSON.stringify(rows)]];
 for(let part=0;part<=82;part++){
 const path='data/'+String(part).padStart(3,'0')+'.json';meta.parts[part]={path};
 const questions=Object.fromEntries(rows.filter(r=>r.part===part).map(r=>[r.id,{html:'<p>'+r.text+'</p>',answer:'测试解析',pictures:[],solutions:[]}]));
 files.push([archiveName+path,JSON.stringify({part,questions,images:{}})])
 }
 files.push([archiveName+'manifest.json',JSON.stringify(meta)]);
 const zip=docZip(files);
 const dt=new DataTransfer();dt.items.add(new File([zip],'fixture.zip'));document.querySelector('#library').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));return zip.size
 });
 try{await p.waitForSelector('#library:not([open])',{state:'attached',timeout:30000})}catch(e){console.log(await p.innerText('#progress'));throw e}
 console.log('ZIP imported',archive);assert.equal(await p.evaluate(()=>bank.complete),9915);
 await p.waitForSelector('#detail .ratings');
 await p.setViewportSize({width:2048,height:1197});
 const dims=await p.evaluate(()=>['#sidebar','#center','#results','.result','.brand img','.ratings .difficulty','#paper .body'].map(s=>{
 const a=document.querySelector(s).getBoundingClientRect();return [a.x,a.y,a.width,a.height].map(Math.round)
 }));
 console.log('Desktop geometry at 2048 x 1197',JSON.stringify(dims));
 assert.ok(Math.abs(dims[0][2]-348)<4);
 assert.ok(Math.abs(dims[1][2]-570)<4);
 assert.ok(Math.abs(dims[2][1]-268)<4);
 assert.ok(Math.abs(dims[3][3]-174)<5);
 assert.equal(dims[4][2],48);
 assert.ok(Math.abs(dims[6][0]-986)<6);
 assert.equal(await p.locator('#chapters [data-topic="A1"] span').innerText(),'数的分类与大小比较');
 for(const width of [2048,1680,1440,1366,1280,1100,1024,820,768,390]){
  await p.setViewportSize({width,height:810});
  const leaks=await p.evaluate(()=>[...document.querySelectorAll('.brand, .sourceFilter, .tools, .filters .row, .crumb, .meta, .ratings, .result.here .stamps, section footer, #chapters')].filter(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className||e.parentElement.id));
  assert.deepEqual(leaks,[],'Clipping at '+width+': '+leaks.join(','));
 }
 await p.setViewportSize({width:1380,height:860});
 await p.evaluate(()=>{const results=document.querySelector('#results');results.scrollTop=results.scrollHeight});
 await p.locator('#results .result').nth(72).waitFor({state:'attached'});
 await p.evaluate(()=>document.querySelector('#results').scrollTop=0);
 console.log('Responsive columns and lazy scrolling passed');
 await p.click('#multi');await p.locator('#results button').nth(0).click();await p.locator('#results button').nth(2).click({modifiers:['Shift']});await p.click('#multi');assert.equal(await p.innerText('#total'),'3');
 await p.click('#star');await p.reload();await p.waitForSelector('#results button');assert.equal(await p.innerText('#total'),'3');assert.equal(await p.isVisible('#library'),false);console.log('ZIP drop and selection survived reload');
 await p.click('#basket');for(const id of ['student','teacher']){
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#'+id)]);
 const f=await dl.path();cp.execFileSync('unzip',['-t',f]);const doc=cp.execFileSync('unzip',['-p',f,'word/document.xml']).toString();assert.equal(doc.includes('测试解析'),id==='teacher');assert.equal(doc.match(/例 \d/g).length,3)
 }
 await p.click('#closeBag');if(await p.locator('#gear').count())await p.click('#gear');await p.click('#auto');await p.click('#assemble');assert.equal(await p.textContent('#total'),'18');await p.click('#closeBag');
 await p.setViewportSize({width:390,height:844});await p.locator('#results button').first().click();await p.waitForSelector('#paper .ratings');assert.deepEqual(errors,[]);console.log('DOCX, quick selection and phone layout passed')

 await p.setViewportSize({width:1320,height:840});
 if(await p.locator('#gear').count())await p.click('#gear');await p.click('#db');
 const installed=await p.evaluate(async()=>{
  const files=[],base='数学题库Plus/题库资源/';
  async function add(n,details,images={}){
   const bytes=new Uint8Array(await new Response(new Blob([JSON.stringify(details)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
   let s='';for(let j=0;j<bytes.length;j+=8192)s+=String.fromCharCode(...bytes.slice(j,j+8192));
   files.push([base+n+'.js','window.qpart('+n+',"'+btoa(s)+'",'+JSON.stringify(images)+')']);
  }
  const raw=bank.rows.map(r=>[r.id,'curr'+r.topic,r.title,r.text,String(r.year),r.source,'中考真题',r.diff,r.value,'',r.type,r.part,r.stamp]);
  raw.push(['extra','currI1','不应导入','',2025,'其他','班课']);
  for(let i=0;i<5;i++)await add(7000+i,raw.slice(2400*i,2400*(i+1)));
  let c=document.createElement('canvas');c.width=60;c.height=24;c.getContext('2d').fillRect(0,0,60,24);
  const png=c.toDataURL().split(',')[1],path='i1234567890abcdef.png';
  for(let i=0;i<=82;i++){
   const q={};for(let r of bank.rows.filter(x=>x.part===i)){
    q[r.id]={o:{html:'<p>示例</p><p><img src="@@'+path+'@@" style="width:60px"></p>',art:[{src:path}]},a:'测试解析'};
   }
   await add(i,q,{[path]:png})
  }
  const z=docZip(files);const f=new File([z],'模拟教师包.zip');
  const r=await install(db,f,()=>{});activate(r);
  let rejected=false;try{await install(db,new File(['bad'],'bad.zip'),()=>{})}catch{rejected=true}
  return [bank.complete,bank.rows.length,byId.has('extra'),rejected,(await dbOp(db,'active')).version===bank.version]
 });
 assert.deepEqual(installed,[9915,9915,false,true,true]);console.log('Old format, scope filter and corrupt import recovery passed');
 await p.click('#closeDb');await p.waitForSelector('#paper img');await p.click('#basket');const [download]=await Promise.all([p.waitForEvent('download'),p.click('#teacher')]);
 const file=await download.path();
 const names=cp.execFileSync('unzip',['-Z1',file]).toString().trim().split('\n');
 assert.equal(names.filter(n=>n.startsWith('word/media/')).length,36);
 cp.execFileSync('python3',['-c','import sys, zipfile, xml.etree.ElementTree as ET; z=zipfile.ZipFile(sys.argv[1]); [ET.fromstring(z.read(n)) for n in z.namelist() if n.endswith((".xml",".rels"))]',file]);console.log('Teacher export with 36 images passed');
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
