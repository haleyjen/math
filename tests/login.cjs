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
 const rows=Array.from({length:9915},(_,i)=>({id:'p'+i,stamp:'a'+i,title:'例题 '+i,topic:'A1',year:2017+i%10,type:'解答题',diff:1+i%5,value:3,text:'单元测试',part:Math.floor(i/120),source:'样本中考'}));
 const files={'manifest.json':{format:'zk-math-1',count:rows.length,pages:[{path:'catalog/00.json',count:rows.length}],parts:{}},'catalog/00.json':rows};
 for(const n of [0,1,2]){
  const path='data/00'+n+'.json';files['manifest.json'].parts[n]={path};
  files[path]={part:n,images:{},questions:Object.fromEntries(rows.filter(r=>r.part===n).map(r=>[r.id,{html:'<p>样例</p>',answer:'说明',pictures:[],solutions:[]}]))}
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
  if(!['index.html','app.js','app.css','core.js','word.js'].includes(path))return route.fulfill({status:404});
  await route.fulfill({path:'dist/'+path})
 });
 await p.goto(origin);await p.waitForSelector('#library[open]');
 assert.equal(await p.innerText('#gateway'),'用 GitHub 登录');
 await p.click('#gateway');await p.waitForSelector('#paper h1');await p.waitForSelector('#library',{state:'hidden'});
 assert.equal(await p.evaluate(()=>bank.complete),360);assert.equal(parts,5);
 await p.click('#star');await p.reload();await p.waitForSelector('#paper h1');assert.equal(parts,5);assert.ok(finished>=1);
 await p.click('#db');fail=true;await p.click('#gateway');
 await p.waitForFunction(()=>document.getElementById('progress').textContent.includes('授权过期'));
 assert.equal(await p.evaluate(async()=>{let x=await dbOp(db,'active');return x.version===bank.version&&x.complete===360}),true);
 assert.deepEqual(errors,[]);console.log('Login client automatic import, remembered offline copy and interruption recovery passed')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
