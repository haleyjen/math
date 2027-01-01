'use strict';
const $=id=>document.getElementById(id),num=x=>x.toLocaleString('zh-CN');
const groups=Object.fromEntries(['数','式','方程与不等式','函数','几何基础','三角形','三角形提高','四边形','圆','概率与统计','综合专题'].map((s,i)=>[String.fromCharCode(65+i),s]));
const fresh=()=>({format:'math-teacher-1',stars:[],bag:[],edits:{},last:'',title:'中考数学精选练习'});
let mine=fresh(),db,bank,byId=new Map(),cur='',page=0,limit=40,items=[],fav=false,multi=false,anchor=null,ed=false,token=0,cache=new Map(),timer,writing=Promise.resolve(),installing=false;
function el(name,s,cls){let e=document.createElement(name);if(s!==undefined)e.textContent=s;if(cls)e.className=cls;return e}
function button(s,f){let b=el('button',s);b.onclick=f;return b}
function toast(s){clearTimeout(timer);let t=$('toast');t.textContent=s;t.hidden=false;timer=setTimeout(()=>t.hidden=true,3200)}
function download(data,name){let url=URL.createObjectURL(data),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function save(){
 $('total').textContent=mine.bag.length;let copy=structuredClone(mine);
 writing=writing.catch(()=>{}).then(()=>dbOp(db,'personal','put',copy));
 writing.then(()=>$('state').textContent='本机已保存',()=>{$('state').textContent='保存失败，请备份';toast('存储空间或权限不足，请备份')});return writing
}
function image(name,images,w){
 let s=images[name];if(!s||!/^[a-z0-9]+\.(png|jpe?g|gif)$/i.test(name)||!/^[A-Za-z0-9+/=]+$/.test(s))throw Error('图片格式不支持或缺失');
 let e=el('img');e.alt='配图';e.src='data:image/'+(/png$/i.test(name)?'png':/gif$/i.test(name)?'gif':'jpeg')+';base64,'+s;
 if(w)e.width=Math.min(800,Number(w));return e
}
function renderBody(r,q){
 const root=el('div'),t=el('template');t.innerHTML=q.html;
 function safe(src,dst){
 for(let n of src.childNodes){
 if(n.nodeType===3){dst.append(document.createTextNode(n.textContent));continue}
 if(n.nodeName==='IMG'){
 let m=n.getAttribute('src')?.match(/^@@([a-z0-9]+\.[a-z]+)@@$/i);if(!m)throw Error('题图标记异常');
 dst.append(image(m[1],q.images,n.getAttribute('style')?.match(/width:\s*(\d+)px/)?.[1]));continue}
 if(!['P','SPAN','DIV','B','STRONG','I','EM','SUP','SUB','U','BR','TABLE','THEAD','TBODY','TH','TR','TD','UL','LI','SMALL'].includes(n.nodeName)){if(!['STYLE','SCRIPT','OBJECT','FORM','IFRAME','LINK'].includes(n.nodeName))safe(n,dst);continue}
 let e=el(n.nodeName.toLowerCase());if(n.classList?.contains('center'))e.className='center';safe(n,e);dst.append(e)
 }}
 safe(t.content,root);if(!root.textContent.trim()&&!root.querySelector('img')){let p=el('p',r.text);p.style.whiteSpace='pre-wrap';root.append(p)}
 for(let key of q.pictures||[])if(typeof key==='string'&&!q.html.includes(key))root.append(image(key,q.images));
 return root
}
function solutionMedia(q){let n=el('div');for(let k of q.solutions||[])n.append(image(k,q.images));return n}
async function detail(r){
 let a={html:'',answer:r.answer||'',pictures:[],solutions:[],images:{}};
 if(r.full){let key=bank.version+'/'+r.part;if(!cache.has(key)){cache.set(key,dbOp(db,key));if(cache.size>4)cache.delete(cache.keys().next().value)}
 let p=await cache.get(key);if(!p?.questions?.[r.id])throw Error('题目分卷不可用，请重新打开题库');
 a={...p.questions[r.id],images:p.images}}
 a.answer=mine.edits[r.id]?.answer??a.answer;return a
}
function title(r){return mine.edits[r.id]?.title||r.title}
function pressed(id,value){$(id).setAttribute('aria-pressed',String(value))}
function leave(){if(!ed)return true;if(!confirm('放弃未保存的编辑？'))return false;ed=false;return true}
function clean(s){return String(s).toLowerCase().replace(/[\s·，。,.、\-]/g,'')}
function nav(){
 let n=$('chapters');n.replaceChildren();
 for(let [key,label] of Object.entries({'':'全部真题',...groups})){
 let b=button(label,()=>{if(!leave())return;$('cat').value=key;filter()});
 b.classList.toggle('current',$('cat').value===key);
 b.append(el('small',num(bank.rows.filter(r=>r.topic.startsWith(key)&&(!$('verified').checked||r.full)).length)));n.append(b)
 }}
function filter(){
 if(!bank)return;
 let terms=$('q').value.split(/\s+/).map(clean).filter(Boolean),sort=$('sort').value;
 items=bank.rows.filter(r=>(!$('verified').checked||r.full)&&r.topic.startsWith($('cat').value)&&(!$('yr').value||r.year===+$('yr').value)&&(!$('kind').value||r.type===$('kind').value)&&(!$('level').value||r.diff===+$('level').value)&&(!fav||mine.stars.includes(r.id))&&terms.every(x=>clean([title(r),r.text,r.year,r.source,r.type,r.id,groups[r.topic[0]]].join(' ')).includes(x)));
 items.sort((a,b)=>(sort==='asc'?a.diff-b.diff||b.value-a.value:sort==='year'?b.year-a.year||b.value-a.value:b.value-a.value||b.year-a.year||a.diff-b.diff));
 let i=items.findIndex(x=>x.id===cur);if(i<0)cur=items[0]?.id||'';
 page=Math.floor(Math.max(0,i)/limit);anchor=null;nav();list();show();$('results').scrollTop=0
}
function toggle(k){mine.bag=mine.bag.includes(k)?mine.bag.filter(x=>x!==k):[...mine.bag,k]}
function list(){
 let box=$('results');box.replaceChildren();$('found').textContent=num(items.length)+' 题';$('pages').textContent=items.length?(page+1)+' / '+Math.ceil(items.length/limit):'0 题';
 $('prev').disabled=page===0;$('next').disabled=(page+1)*limit>=items.length;
 if(!items.length)box.append(el('div','没有找到符合条件的题目。试试重置筛选。','blank'));
 for(let [j,r] of items.slice(page*limit,(page+1)*limit).entries()){
 let i=page*limit+j,chosen=mine.bag.includes(r.id);
 let b=button('',e=>{
 if(multi||e.shiftKey){
 if(e.shiftKey&&anchor!==null){let range=items.slice(Math.min(i,anchor),Math.max(i,anchor)+1);
 mine.bag=[...new Set(mine.bag.concat(range.filter(x=>x.full).map(x=>x.id)))];if(range.some(x=>!x.full))toast('跳过资料不完整的题目')}
 else {if(!r.full)return toast('请先补齐资料');toggle(r.id);anchor=i}
 save();list();if(!ed)show(false);return}
 if(!leave())return;anchor=i;cur=r.id;list();show();document.body.classList.add('viewing')
 });
 b.classList.toggle('selected',chosen);b.classList.toggle('here',r.id===cur);
 b.append(el('b',(chosen?'✓　':'')+title(r)),el('span',r.text),el('small',r.year+' '+r.source+'　难度 '+r.diff+'　价值 '+r.value+(r.full?'':'　待补全')));box.append(b)
 }}
async function show(reset=true){
 let rev=++token,n=$('paper'),r=byId.get(cur),pos=items.findIndex(x=>x.id===cur),top=n.scrollTop;
 n.replaceChildren();ed=false;
 $('where').textContent=r?groups[r.topic[0]]+'　/　'+r.type:'';
 for(let id of ['star','same','add'])$(id).disabled=!r;
 $('edit').disabled=true;$('up').disabled=pos<=0;$('down').disabled=pos<0||pos>=items.length-1;
 if(!r){n.append(el('div','请调整筛选条件','blank'));return}
 mine.last=cur;save();$('add').disabled=!r.full;
 $('star').textContent=mine.stars.includes(cur)?'已收藏':'收藏';$('add').textContent=mine.bag.includes(cur)?'移出讲义':'加入讲义';
 try{let q=await detail(r);if(rev!==token)return;
 let head=el('h1',title(r)),ans=el('div',q.answer||'本卷解析待补全');ans.id='answer';
 n.append(head,el('div',r.year+' · '+r.source+'　难度 '+'★'.repeat(r.diff)+'　价值 '+'★'.repeat(r.value),'note'));
 if(!r.full)n.append(el('p','仅供检索，原始排版或配图尚未载入。可打开 4.0 教师版主压缩包补齐。','warn'));
 n.append(renderBody(r,q),el('h2','答案与解析'),ans,solutionMedia(q));n.scrollTop=reset?0:top;
 $('edit').disabled=false;$('edit').onclick=()=>{
 if(ed)return;ed=true;let t=el('input'),a=el('textarea'),actions=el('div',undefined,'row');
 t.value=title(r);a.value=q.answer;head.replaceWith(t);
 actions.append(button('取消',()=>show()),button('保存',()=>{
 if(!t.value.trim()||!a.value.trim())return toast('标题和解析不能为空');
 mine.edits[r.id]={title:t.value.trim(),answer:a.value.trim()};ed=false;list();show(false)
 }));ans.replaceWith(a,actions);a.focus()
 }
 }catch(e){if(rev===token)n.textContent=e.message}
}
function move(d){let i=items.findIndex(x=>x.id===cur)+d;if(!items[i]||!leave())return;
 cur=items[i].id;page=Math.floor(i/limit);list();show();document.querySelector('#results .here')?.scrollIntoView({block:'nearest'})}
function fillBag(){
 let n=$('picked');n.replaceChildren();
 mine.bag.forEach((id,i)=>{
 let r=byId.get(id),line=el('div',undefined,'row');
 function swap(d){let j=i+d;if(j<0||j>=mine.bag.length)return;[mine.bag[j],mine.bag[i]]=[mine.bag[i],mine.bag[j]];fillBag();save()}
 line.append(el('b',(i+1)+'. '+title(r)),button('↑',()=>swap(-1)),button('↓',()=>swap(1)),button('移除',()=>{toggle(id);save();fillBag();list()}));n.append(line)
 });
 let incomplete=mine.bag.filter(id=>!byId.get(id).full).length;
 $('bagInfo').textContent=!mine.bag.length?'请先加入题目。多选时可用 Shift 连选。':incomplete?'有 '+incomplete+' 道题需要补全后才能导出。':'共 '+mine.bag.length+' 道题，按上方顺序导出。';
 $('teacher').disabled=$('student').disabled=!mine.bag.length||!!incomplete
}
function build(pool,request,old){
 const selected=new Set(old),added=[],skills=new Set();
 for(let [i,n] of request.entries()){
 let eligible=pool.filter(q=>q.full&&(q.diff<3?0:q.diff===3?1:2)===i);let left=n;
 for(let pass=0;pass<2&&left>0;pass++){
 for(let q of eligible){if(selected.has(q.id)||(!pass&&skills.has(q.topic)))continue;
 selected.add(q.id);skills.add(q.topic);added.push(q.id);if(!--left)break}
 }}
 return added
}

const hasLogin=document.documentElement.dataset.auth==='github';
function setup(){
 $('library').classList.toggle('loaded',!!bank);
 $('greeting').textContent=bank?'管理本机题库':'打开你的题库';
 $('lead').textContent=bank?'题库已经保存在这台设备上。如需更新，打开新版本即可，收藏和修改会保留。':'第一次使用？用有权限的 GitHub 账号下载一次，把 ZIP 拖到这里。以后在本机直接打开。';
 if(hasLogin){
  $('lead').textContent=bank?'本机已有题库，日常选题无需重复登录。登录可读取最新私库，保留本机收藏和修改。':'授权后自动读取你的私人题库，首次载入需要一些时间。以后在本机直接打开。';
  $('gateway').textContent=bank?'通过 GitHub 更新题库':'用 GitHub 登录';
 }
 $('closeDb').disabled=!bank;$('remove').disabled=$('restore').disabled=$('backup').disabled=!bank;
 $('progress').textContent=bank?'本机索引 '+num(bank.rows.length)+' 题，资料齐全 '+num(bank.complete)+' 题。':'';
 if(!$('library').open)$('library').showModal()
}
function activate(newBank){
 bank=newBank;byId=new Map(bank.rows.map(r=>[r.id,r]));cache.clear();
 mine.bag=mine.bag.filter(id=>byId.has(id));mine.stars=mine.stars.filter(id=>byId.has(id));
 $('heading').value=mine.title;cur=mine.last;filter()
}
function wire(){
 for(let [s,val] of [['全部考点',''],...Object.entries(groups).map(([k,v])=>[v,k])])$('cat').add(new Option(s,val));
 $('yr').add(new Option('年份',''));for(let y=2026;y>=2017;y--)$('yr').add(new Option(y,y));
 $('level').add(new Option('难度',''));for(let i=1;i<=5;i++)$('level').add(new Option(i+' 星',i));
 for(let id of ['cat','kind','yr','level','sort','verified'])$(id).onchange=()=>{if(leave())filter()};
 $('reset').onclick=()=>{if(!leave())return;for(let id of ['q','cat','kind','yr','level'])$(id).value='';$('sort').value='value';fav=false;$('verified').checked=true;pressed('favOnly',false);cur='';filter()};
 let pending;$('q').oninput=()=>{clearTimeout(pending);pending=setTimeout(()=>{if(!ed)filter()},120)};
 $('back').onclick=()=>{if(leave()){document.body.classList.remove('viewing');show()}};
 $('prev').onclick=()=>{if(page>0){page--;list();$('results').scrollTop=0}};
 $('next').onclick=()=>{if((page+1)*limit<items.length){page++;list();$('results').scrollTop=0}};
 $('favOnly').onclick=()=>{if(!leave())return;fav=!fav;pressed('favOnly',fav);filter()};
 $('multi').onclick=()=>{multi=!multi;pressed('multi',multi);$('multi').textContent=multi?'完成':'多选';anchor=null};
 $('add').onclick=()=>{toggle(cur);save();list();$('add').textContent=mine.bag.includes(cur)?'移出讲义':'加入讲义'};
 $('star').onclick=()=>{mine.stars=mine.stars.includes(cur)?mine.stars.filter(x=>x!==cur):[...mine.stars,cur];save();$('star').textContent=mine.stars.includes(cur)?'已收藏':'收藏';if(fav&&!ed)filter()};
 $('up').onclick=()=>move(-1);$('down').onclick=()=>move(1);
 $('same').onclick=()=>{if(!leave())return;let r=byId.get(cur);let matches=bank.rows.filter(x=>x.full&&x.id!==cur&&x.topic===r.topic).sort((x,y)=>Math.abs(r.diff-x.diff)-Math.abs(r.diff-y.diff)||y.value-x.value);
 if(!matches.length)return toast('暂无同考点题目');items=matches;page=0;cur=items[0].id;anchor=null;list();show();$('results').scrollTop=0;toast('找到 '+items.length+' 道同类题，点击重置返回')};
 $('basket').onclick=()=>{fillBag();$('folder').showModal()};
 $('closeBag').onclick=()=>$('folder').close();
 $('folder').onclose=()=>{list();if(!ed)show(false)};
 $('heading').onchange=()=>{mine.title=$('heading').value.trim()||fresh().title;save()};
 $('empty').onclick=()=>{if(mine.bag.length&&confirm('清空讲义夹？题库内容不会删除。')){mine.bag=[];save();fillBag();list()}};
 for(let [i,s] of ['基础','中档','提高'].entries()){let label=el('label',s),field=el('input');field.type='number';field.min=0;field.max=100;field.value=6-i;label.append(field);$('counts').append(label)}
 $('auto').onclick=()=>$('build').showModal();$('cancelBuild').onclick=()=>$('build').close();
 $('assemble').onclick=()=>{
 let ns=Array.from($('counts').querySelectorAll('input'),e=>Number(e.value));
 if(ns.some(x=>!Number.isInteger(x)||x<0||x>100))return alert('每档请输入 0 至 100 的整数');
 let ids=build(items,ns,mine.bag);$('build').close();mine.bag.push(...ids);save();list();
 let requested=ns.reduce((a,b)=>a+b,0);if(ids.length<requested)alert('本次有 '+ids.length+' 题符合条件，缺 '+(requested-ids.length)+' 题。');$('basket').click()
 };
 for(const role of ['student','teacher'])$(role).onclick=async()=>{
 let ids=mine.bag.slice(),t=$('heading').value.trim()||fresh().title;let teacher=role==='teacher';
 $('student').disabled=$('teacher').disabled=true;
 try{let blob=await createWord(t,ids,teacher);download(blob,t.replace(/[/\\:*?"<>|]/g,'_')+(teacher?'_教师版.docx':'_学生版.docx'))}
 catch(e){alert('导出已停止。'+e.message)}finally{fillBag()}
 };
 $('db').onclick=setup;$('closeDb').onclick=()=>$('library').close();$('library').oncancel=e=>{if(!bank||installing)e.preventDefault()};
 $('pick').onclick=()=>$('file').click();
 $('file').onchange=e=>{let f=e.target.files[0];e.target.value='';openLocal(f)};
 const dlg=$('library');
 dlg.addEventListener('dragover',e=>{e.preventDefault();if(!installing){dlg.classList.add('dragging');e.dataTransfer.dropEffect='copy'}});
 dlg.addEventListener('dragleave',e=>{if(!dlg.contains(e.relatedTarget))dlg.classList.remove('dragging')});
 dlg.addEventListener('drop',e=>{e.preventDefault();dlg.classList.remove('dragging');if(installing)return;
 if(e.dataTransfer.files.length!==1){$('progress').textContent='请一次拖入一个 ZIP 文件。';return}
 openLocal(e.dataTransfer.files[0])});
 async function openLocal(f){
 if(!f||installing||!leave())return;
 if(!/\.zip$/i.test(f.name)){$('progress').textContent='请选择 ZIP 文件，文件夹无需拖入。';return}
 let dialog=$('library');for(let b of dialog.querySelectorAll('button'))b.disabled=true;
 dialog.setAttribute('aria-busy','true');installing=true;$('progress').textContent='核对题库目录与题源…';
 try{let active=await install(db,f,(i,n)=>{$('progress').textContent='核对分卷与插图　'+i+' / '+n});
 activate(active);dialog.close();toast('索引 '+num(active.rows.length)+' 题，齐全 '+num(active.complete)+' 题')}
 catch(e){$('progress').textContent='没有替换原题库。'+e.message}
 finally{dialog.removeAttribute('aria-busy');installing=false;for(let b of dialog.querySelectorAll('button'))b.disabled=false;$('closeDb').disabled=$('restore').disabled=$('remove').disabled=$('backup').disabled=!bank}
 };
 $('remove').onclick=async()=>{
 if(!bank||!confirm('移除本机缓存的题库？收藏和个人修改会保留。'))return;
 await dbOp(db,'active','delete');for(let i=0;i<=82;i++)await dbOp(db,bank.version+'/'+i,'delete');location.reload()
 };
 $('backup').onclick=()=>download(new Blob([JSON.stringify(mine)],{type:'application/json'}),'中考数学个人备份.json');
 $('restore').onclick=()=>$('load').click();
 $('load').onchange=async e=>{
 let f=e.target.files[0];e.target.value='';if(!f)return;
 try{let x=JSON.parse(await f.text());if(x.format!=='math-teacher-1'||![x.bag,x.stars].every(a=>Array.isArray(a)&&a.every(k=>byId.has(k)))||!x.edits||Object.entries(x.edits).some(([k,v])=>!byId.has(k)||typeof v?.answer!=='string'||typeof v?.title!=='string'))throw Error('备份与当前题库不匹配');
 if(!confirm('恢复这份收藏、解析和讲义夹？当前记录会先下载备份。'))return;
 $('backup').click();await writing.catch(()=>{});await dbOp(db,'personal','put',x);mine=x;activate(bank);$('library').close()
 }catch(err){$('progress').textContent='恢复失败。'+err.message}
 };
 document.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey){if(e.key.toLowerCase()==='k'){e.preventDefault();$('q').focus()};return}if(e.target.matches('textarea,input,select')||document.querySelector('dialog[open]')||!bank||ed)return;
 if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)});
 window.onbeforeunload=e=>{if(ed||installing){e.preventDefault();e.returnValue=''}}
}
(async()=>{wire();try{db=await openDB();mine=await dbOp(db,'personal')||fresh();let active=await dbOp(db,'active');if(active)activate(active);
 if(hasLogin&&location.hash==='#github-import'){
  history.replaceState(null,'',location.pathname);
  setup();await loadFromGitHub()
 }else if(!active)setup()}
catch(e){$('paper').textContent='无法打开本机存储，请允许浏览器保存网站数据。'+e.message}})()

async function loadFromGitHub(){
 const dlg=$('library');
 installing=true;
 dlg.setAttribute('aria-busy','true');
 $('gateway').hidden=true;
 for(let b of dlg.querySelectorAll('button'))b.disabled=true;
 $('progress').textContent='正在读取私库…';
 try{
  const current=await install(db,null,(n,m)=>$('progress').textContent='正在载入并检查题目　'+n+' / '+m);
  activate(current);dlg.close();toast('已载入 '+num(current.rows.length)+' 条索引，资料齐全 '+num(current.complete)+' 道。')
 }catch(e){$('progress').textContent='原有题库已保留。'+e.message}
 finally{
  installing=false;dlg.removeAttribute('aria-busy');$('gateway').hidden=false;
  for(let b of dlg.querySelectorAll('button'))b.disabled=false;
  $('closeDb').disabled=$('restore').disabled=$('backup').disabled=$('remove').disabled=!bank;
  fetch('/access/finish',{method:'POST',headers:{'X-Exam':'import'},credentials:'same-origin',redirect:'error',cache:'no-store'}).catch(()=>{})
 }
}
