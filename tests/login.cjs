// This synthetic test intercepts all requests. Nothing connects to a private repository.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:cp.execSync('which google-chrome').toString().trim(),headless:true});
 try{
 const p=await browser.newPage();
 p.setDefaultTimeout(18000);
 const origin='https://math.example.test';
 const errors=[];let parts=0,finished=0,fail=false;
 p.on('pageerror',err=>errors.push(err.message));
 const rows=Array.from({length:9915},(_,i)=>({id:'p'+i,stamp:'a'+i,title:'例题 '+i,topic:i%8===0?'A13':['A1','A10','F14','I4.2'][i%4],year:2017+i%10,type:'解答题',diff:1+i%5,value:3,text:'单元测试',part:Math.floor(i/120),source:'样本中考'}));
 const files={'manifest.json':{format:'zk-math-1',count:rows.length,pages:[{path:'catalog/00.json',count:rows.length}],parts:{}},'catalog/00.json':rows};
 for(const n of [0,1,2]){
  const path='data/00'+n+'.json';files['manifest.json'].parts[n]={path};
  files[path]={part:n,images:{},questions:Object.fromEntries(rows.filter(r=>r.part===n).map(r=>[r.id,{html:'<p>样例</p>',answer:'主要思路　说明\n① 示例\n应用考点　测试',pictures:[],solutions:[]}]))}
 }
 await p.route('**/*',async route=>{
  let req=route.request(),url=new URL(req.url());
  assert.equal(url.origin,origin);
  if(url.pathname==='/access/login')return route.fulfill({contentType:'text/html',body:"<script>location.replace('/#github-import')</script>"});
  if(url.pathname==='/access/finish'){finished++;return route.fulfill({status:204})}
  if(url.pathname==='/access/part'){
   assert.equal(req.method(),'POST');assert.equal(req.headers()['x-exam'],'import');
   parts++;const path=url.searchParams.get('file');
   if(fail&&path==='data/001.json')return route.fulfill({status:403});
   return route.fulfill({json:files[path]})
  }
  const path=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(!['index.html','app.js','app.css','core.js','word.js','zuoyebang.png'].includes(path))return route.fulfill({status:404});
  await route.fulfill({path:'dist/'+path})
 });
 // Exercise platform detection on a synthetic page before entering the normal login flow.
 await p.addInitScript(()=>{
  const os=new URL(location.href).searchParams.get('testOS');
  if(!os)return;
  const name=os==='mac'?'MacIntel':'Win32';
  Object.defineProperty(navigator,'platform',{value:name});
  Object.defineProperty(navigator,'userAgentData',{value:os==='legacy'?undefined:{platform:os==='mac'?'macOS':'Windows'}});
 });
 for(const os of ['mac','windows','legacy']){
  await p.goto(origin+'/?testOS='+os);await p.waitForSelector('#library[open]');
  const scale=os==='mac'?1:.97;
  for(const width of [1280,1536,1920,2048]){
   await p.setViewportSize({width,height:900});
   const sizes=await p.evaluate(()=>[document.documentElement,document.body].map(el=>parseFloat(getComputedStyle(el).fontSize)));
   const base=Math.min(24,Math.max(16,width*0.01171875))*scale;
   assert.ok(Math.abs(sizes[0]-base)<.01&&Math.abs(sizes[1]-base*.875)<.01,os+' at '+width+'px '+sizes);
  }
 }
 console.log('Platform UI sizes passed: Mac 100%, Windows 97% including platform fallback');
 await p.setViewportSize({width:1280,height:810});
 await p.goto(origin);await p.waitForSelector('#library[open]');
 assert.equal(await p.innerText('#gateway'),'用 GitHub 登录');
 await p.click('#gateway');await p.waitForSelector('#detail .ratings');await p.waitForSelector('#library',{state:'hidden'});
 assert.equal(await p.evaluate(()=>bank.complete),360);assert.equal(parts,5);
 await p.click('#star');await p.reload();await p.waitForSelector('#paper h1');assert.equal(parts,5);assert.ok(finished>=1);
 assert.equal(await p.locator('#chapters .group').count(),11);
 assert.equal(await p.locator('#chapters [data-topic="A1"] small').innerText(),'2479');
 assert.equal(await p.locator('#chapters .leaf').count(),10);
 assert.equal(await p.innerText('#allCount'),'9915');
 assert.equal(await p.inputValue('#sourceFilter'),'exam');
 assert.equal(await p.locator('.brand img').evaluate(i=>i.naturalWidth),256);
 assert.equal(await p.locator('.ratings .difficulty i').count(),5);
 assert.equal(await p.locator('.ratings .worth i.lit').count(),3);
 assert.equal(await p.locator('.result.here .stamps .difficulty i').count(),5);
 assert.ok(await p.isChecked('#verified'));
 assert.equal(await p.evaluate(()=>items.length),360);
 await p.click('#filters');await p.uncheck('#verified');
 assert.equal(await p.evaluate(()=>items.length),9915);
 await p.check('#verified');await p.keyboard.press('Escape');
 await p.click('[data-topic="A1"]');
 assert.equal(await p.evaluate(()=>items.length===90&&items.every(r=>['A1','A13'].includes(r.topic))&&items.some(r=>r.topic==='A13')),true);
 await p.click('[data-topic="F"]');await p.click('[data-topic="F14"]');
 await p.waitForSelector('#answer .points');
 assert.match(await p.innerText('#where'),/三角形中位线/);
 assert.equal(await p.locator('#answer .step').count(),1);
 await p.selectOption('#level','2');await p.selectOption('#value','3');
 assert.equal(await p.evaluate(()=>items.length),18);
 await p.click('#checkAll');assert.equal(await p.innerText('#total'),'18');
 await p.click('#checkAll');await p.click('#multi');
 await p.locator('#results .result button').first().click();
 await p.locator('#results .result button').nth(2).click({modifiers:['Shift']});
 await p.click('#multi');assert.equal(await p.innerText('#total'),'3');
 await p.click('#handout');assert.equal(await p.inputValue('#range'),'chosen');
 await p.click('#exportPanel .close');
 await p.click('#edit');await p.fill('#detail form input','新标题');
 await p.click('#detail form .blue');await p.waitForSelector('#detail .ratings');assert.equal(await p.innerText('#detail h1'),'新标题');

 // The synthetic bank has no external data. Verify editing on an existing exam item.
 const pastePicture=async selector=>{
  await p.locator(selector).evaluate(async node=>{
   const canvas=document.createElement('canvas');canvas.width=120;canvas.height=45;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#246';ctx.fillRect(0,0,120,45);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve));
   const transfer=new DataTransfer();transfer.items.add(new File([blob],'clipboard.png',{type:'image/png'}));
   const event=new ClipboardEvent('paste',{clipboardData:transfer,cancelable:true,bubbles:true});
   node.dispatchEvent(event);if(!event.defaultPrevented)throw Error('Paste was not handled')
  })
 };
 await p.selectOption('#level','');await p.selectOption('#value','');
 const editedId=await p.evaluate(()=>cur);
 await p.click('#edit');
 await p.fill('input[name=year]','2016');await p.fill('input[name=source]','测试地区');
 await p.fill('input[name=number]','17');await p.click('[aria-label="难度 4"].plain');await p.click('[aria-label="价值 5"].plain');
 await pastePicture('input[name=title]');
 await p.waitForSelector('[data-area=answerImages] .editPic');
 await pastePicture('#editStem');
 await p.keyboard.press('Control+s');
 await p.waitForSelector('#detail .ratings');
 assert.equal(await p.innerText('#source'),'2016年 · 测试地区 第17题');
 assert.equal(await p.locator('#detail .body img').count(),1);
 assert.equal(await p.locator('#detail img').count(),2);
 assert.equal(await p.locator('#detail .worth i.lit').count(),5);
 assert.equal(await p.locator('#detail .difficulty i.lit').count(),4);
 assert.equal(await p.evaluate(()=>bank.rows.find(r=>r.id===cur).value),3);
 for(const [selector,expected] of [['#expStudent',1],['#expTeacher',2]]){
  await p.click('#single');
  const [doc]=await Promise.all([p.waitForEvent('download'),p.click(selector)]);
  const paths=cp.execFileSync('unzip',['-Z1',await doc.path()]).toString().split('\n');
  assert.equal(paths.filter(n=>n.startsWith('word/media/')).length,expected)
 }
 await p.reload();await p.waitForSelector('#detail .ratings');
 assert.equal(await p.evaluate(()=>cur),editedId);
 assert.equal(await p.locator('#detail img').count(),2);
 await p.click('#filters');await p.selectOption('#yr','2016');await p.keyboard.press('Escape');
 await p.selectOption('#value','5');await p.selectOption('#level','4');
 assert.deepEqual(await p.evaluate(()=>items.map(r=>r.id)),[editedId]);
 await p.click('#edit');await p.fill('input[name=year]','2021');
 await p.locator('.editPic button').first().click();
 await p.click('.entry-actions button:not(.blue)');await p.waitForSelector('#detail .ratings');
 assert.equal(await p.locator('#detail img').count(),2);
 assert.equal(await p.innerText('#source'),'2016年 · 测试地区 第17题');
 console.log('Exam metadata, rating, image paste, filtered search, cancel, reload and student/teacher Word images passed');
 await p.click('#gear');await p.click('#db');
 const [backup]=await Promise.all([p.waitForEvent('download'),p.click('#backup')]);
 const copy=fs.readFileSync(await backup.path());
 assert.equal(Object.keys(JSON.parse(copy.toString()).imageFiles).length,2);
 await p.click('#closeDb');await p.click('#edit');
 await p.locator('.editPic button').first().click();await p.click('.entry-actions .blue');await p.waitForSelector('#detail .ratings');
 assert.equal(await p.locator('#detail img').count(),1);
 await p.click('#gear');await p.click('#db');
 p.once('dialog',d=>d.accept());
 await p.setInputFiles('#load',{name:'test.json',mimeType:'application/json',buffer:copy});
 await p.waitForSelector('#library',{state:'hidden'});await p.waitForSelector('#detail .body img');
 assert.equal(await p.locator('#detail img').count(),2);
 console.log('Personal backup and restore with pasted pictures passed');

 await p.click('#newItem');await p.locator('#detail textarea').first().fill('测试自录题');
 await p.click('#detail form .blue');await p.waitForSelector('#detail .ratings');
 assert.equal(await p.innerText('#detail h1'),'测试自录题');
 assert.equal(await p.inputValue('#sourceFilter'),'both');
 assert.equal(await p.innerText('#allCount'),'9916');
 await p.selectOption('#sourceFilter','exam');assert.equal(await p.innerText('#allCount'),'9915');
 await p.selectOption('#sourceFilter','own');await p.waitForSelector('#detail .ratings');
 await p.click('#single');
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#expStudent')]);
 cp.execFileSync('unzip',['-t',await dl.path()]);
 await p.reload();await p.waitForSelector('#paper h1');
 assert.equal(await p.innerText('#detail h1'),'测试自录题');
 assert.equal(await p.innerText('#total'),'3');
 await p.click('#gear');await p.click('#upgrade');await p.click('#upgradePanel .close');
 await p.click('#collapse');await p.click('#reveal');
 await p.setViewportSize({width:390,height:844});await p.click('#reveal');await p.click('#all');
 await p.locator('#results .result button').first().click();await p.waitForSelector('#right .ratings');await p.click('#back');
 await p.setViewportSize({width:1366,height:798});
 assert.equal(await p.evaluate(()=>document.querySelector('.logo img').naturalWidth),256);
 console.log('Directory, exact categories, selection, editing, local data, export, mobile drawer and favicon passed');
 await p.click('#newItem');await pastePicture('#editStem');await pastePicture('#editAnswer');
 await p.click('.entry-actions .blue');await p.waitForSelector('#detail .ratings');
 assert.equal(await p.locator('#detail img').count(),2);
 assert.equal(await p.innerText('#detail h1'),'图片题');
 console.log('Image-only local entry with pasted solution passed');
 await p.click('#gear');await p.click('#db');fail=true;await p.click('#gateway');
 await p.getByText('授权过期',{exact:false}).waitFor({state:'visible'});
 assert.equal(await p.evaluate(async()=>{let x=await dbOp(db,'active');return x.version===bank.version&&x.complete===360}),true);
 assert.deepEqual(errors,[]);console.log('Login client automatic import, remembered offline copy and interruption recovery passed')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
