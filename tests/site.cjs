const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process');
(async()=>{
 const b=await chromium.launch({executablePath:cp.execSync('which google-chrome').toString().trim(),headless:true});
 try{
 const p=await b.newPage({viewport:{width:1380,height:860}});
 p.setDefaultTimeout(13000);
 let errors=[];p.on('pageerror',err=>{console.error(err.message);errors.push(err.message)});
 const url='https://haleyjen.github.io/math/';
 const res=await p.goto(url);assert.equal(res.status(),200);await p.waitForSelector('#library[open]');console.log('Public site opened');
 const anon=await p.request.get('https://api.github.com/repos/haleyjen/math-data/contents/manifest.json');
 assert.equal(anon.status(),404);console.log('Anonymous private-file request rejected');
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
 const dt=new DataTransfer();dt.items.add(new File([zip],'fixture.zip'));document.querySelector('#file').files=dt.files;document.querySelector('#file').dispatchEvent(new Event('change'));return zip.size
 });
 try{await p.waitForSelector('#library:not([open])',{state:'attached',timeout:30000})}catch(e){console.log(await p.innerText('#progress'));throw e}
 console.log('ZIP imported',archive);assert.equal(await p.evaluate(()=>bank.complete),9915);
 await p.click('#multi');await p.locator('#results button').nth(0).click();await p.locator('#results button').nth(2).click({modifiers:['Shift']});await p.click('#multi');assert.equal(await p.innerText('#total'),'3');
 await p.click('#star');await p.reload();await p.waitForSelector('#results button');assert.equal(await p.innerText('#total'),'3');console.log('Selection survived reload');
 await p.click('#basket');for(const id of ['student','teacher']){
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#'+id)]);
 const f=await dl.path();cp.execFileSync('unzip',['-t',f]);const doc=cp.execFileSync('unzip',['-p',f,'word/document.xml']).toString();assert.equal(doc.includes('测试解析'),id==='teacher');assert.equal(doc.match(/例 \d/g).length,3)
 }
 await p.click('#closeBag');await p.click('#auto');await p.click('#assemble');assert.equal(await p.textContent('#total'),'18');await p.click('#closeBag');
 await p.setViewportSize({width:390,height:844});await p.locator('#results button').first().click();await p.waitForSelector('#paper h1');assert.deepEqual(errors,[]);console.log('DOCX, quick selection and phone layout passed')
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
