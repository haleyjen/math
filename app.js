'use strict';
// Adjust the rem-based UI only on Windows, without changing the browser zoom.
const clientPlatform=navigator.userAgentData?.platform||navigator.platform||'';
if(/^Win/i.test(clientPlatform)||(!clientPlatform&&/Windows NT/i.test(navigator.userAgent))){
 document.documentElement.classList.add('windows')
}
const $=id=>document.getElementById(id),num=x=>x.toLocaleString('zh-CN');
const groups=Object.fromEntries(['数','式','方程与不等式','函数','几何基础','三角形','三角形提高','四边形','圆','概率与统计','综合专题'].map((s,i)=>[String.fromCharCode(65+i),s]));
const fresh=()=>({format:'math-teacher-1',stars:[],bag:[],edits:{},last:'',title:'中考数学精选练习',local:[]});
let mine=fresh(),db,bank,byId=new Map(),cur='',items=[],fav=false,multi=false,anchor=null,ed=false,token=0,cache=new Map(),timer,writing=Promise.resolve(),installing=false;
function el(name,s,cls){let e=document.createElement(name);if(s!==undefined)e.textContent=s;if(cls)e.className=cls;return e}
function button(s,f){let b=el('button',s);b.onclick=f;return b}
function toast(s){clearTimeout(timer);let t=$('toast');t.textContent=s;t.hidden=false;timer=setTimeout(()=>t.hidden=true,3200)}
function download(data,name){let url=URL.createObjectURL(data),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function save(){
 $('total').textContent=mine.bag.length;let copy=structuredClone(mine);
 writing=writing.catch(()=>{}).then(()=>dbOp(db,'personal','put',copy));
 writing.then(()=>$('state').textContent='',()=>{$('state').textContent='保存失败，请备份';toast('存储空间或权限不足，请备份')});return writing
}
// Keep personal images separate from the small record saved during navigation.
const clipName=/^clip[a-f0-9]{32}\.(png|jpeg|gif)$/;
const clipsOf=record=>[...(record?.stemImages||[]),...(record?.answerImages||[])];
function mediaKeys(personal){
 return new Set([...personal.local||[],...Object.values(personal.edits)].flatMap(clipsOf))
}
async function readMedia(keys){
 const entries=await Promise.all([...keys].map(async key=>{
  const data=await dbOp(db,'picture/'+key);
  if(!data)throw Error('本机图片缺失，请恢复个人备份');
  return [key,data]
 }));
 return Object.fromEntries(entries)
}
let committing=false;
async function commitPersonal(next,added={}){
 if(committing)throw Error('正在保存');
 committing=true;
 const main=document.querySelector('main');main.inert=true;
 try{
  await writing.catch(()=>{});
  const needed=mediaKeys(next),old=mediaKeys(mine);
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('bank','readwrite'),s=tx.objectStore('bank');
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('保存中断'));
   try{
    for(const k of needed)if(Object.hasOwn(added,k))s.put(added[k],'picture/'+k);
    for(const k of old)if(!needed.has(k))s.delete('picture/'+k);
    s.put(next,'personal')
   }catch(err){tx.abort();reject(err)}
  });
  mine=next
 }finally{main.inert=false;committing=false}
}
function validateRecord(x){
 if(!x||typeof x!=='object'||Array.isArray(x))return false;
 if(['title','answer','source'].some(k=>k in x&&typeof x[k]!=='string'))return false;
 if(['diff','value'].some(k=>k in x&&(!Number.isInteger(x[k])||x[k]<1||x[k]>5)))return false;
 if('year' in x&&(!Number.isInteger(x.year)||x.year!==0&&(x.year<1900||x.year>2100)))return false;
 return ['stemImages','answerImages'].every(k=>!(k in x)||Array.isArray(x[k])&&x[k].every(name=>typeof name==='string'&&clipName.test(name)))
}
async function backupPersonal(){
 const copy=structuredClone(mine);
 copy.imageFiles=await readMedia(mediaKeys(copy));
 download(new Blob([JSON.stringify(copy)],{type:'application/json'}),'中考数学个人备份.json')
}
async function restorePersonal(x){
 const local=x.local??[];
 if(!Array.isArray(local)||!local.every(r=>isLocal(r)&&validateRecord(r))||new Set(local.map(r=>r.id)).size!==local.length)throw Error('自录题格式有误');
 const valid=new Set([...bank.rows,...local].map(r=>r.id));
 if(x.format!=='math-teacher-1'||![x.bag,x.stars].every(a=>Array.isArray(a)&&a.every(k=>valid.has(k)))||
  !x.edits||typeof x.edits!=='object'||Array.isArray(x.edits)||Object.entries(x.edits).some(([k,v])=>!valid.has(k)||!validateRecord(v)))throw Error('备份与当前题库不匹配');
 const media=x.imageFiles||{};delete x.imageFiles;
 for(const key of mediaKeys(x)){
  if(typeof media[key]!=='string')throw Error('备份缺少图片，已保留当前资料');
  const img=image(key,media);await img.decode().catch(()=>{throw Error('图片无法打开，已保留当前资料')})
 }
 if(!confirm('恢复收藏、个人修改、自录题、图片和题单？当前记录会先下载备份。'))return;
 await backupPersonal();await commitPersonal(x,media);activate(bank);$('library').close()
}
function editedRow(r){
 const edit=mine.edits[r.id];if(!edit)return r;
 const row={...r};
 for(const k of ['year','source','diff','value'])if(edit[k]!==undefined)row[k]=edit[k];
 return row
}
function updateYears(){
 const select=$('yr'),before=select.value;
 const years=[...new Set(pool.map(r=>r.year).filter(Boolean))].sort((a,b)=>b-a);
 select.replaceChildren(new Option('全部年份',''),...years.map(y=>new Option(y+'年',y)));
 if(years.includes(+before))select.value=before
}
async function asPicture(blob){
 const url=URL.createObjectURL(blob),img=new Image();
 try{
  img.src=url;await img.decode();
  if(!['image/png','image/jpeg','image/gif'].includes(blob.type)){
   const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
   c.getContext('2d').drawImage(img,0,0);
   blob=await new Promise((ok,bad)=>c.toBlob(v=>v?ok(v):bad(Error()),'image/png'))
  }
  const data=await new Promise((ok,bad)=>{
   const reader=new FileReader();reader.onload=()=>ok(String(reader.result).split(',')[1]);reader.onerror=()=>bad(reader.error);reader.readAsDataURL(blob)
  });
  return ['clip'+crypto.randomUUID().replaceAll('-','')+'.'+blob.type.split('/')[1],data]
 }finally{URL.revokeObjectURL(url)}
}
function transferredImages(dt){
 const files=Array.from(dt?.files||[]).filter(f=>f.type.startsWith('image/'));
 if(files.length)return files;
 const items=Array.from(dt?.items||[]).filter(x=>x.kind==='file'&&x.type.startsWith('image/')).map(x=>x.getAsFile()).filter(Boolean);
 if(items.length)return items;
 // Accept embedded clipboard images without loading external image addresses.
 const html=dt?.getData('text/html')||'';
 const matches=html.matchAll(/<img\b[^>]*?\bsrc=["']data:image\/(png|jpe?g|gif|webp);base64,([a-z0-9+/=\s]+)["']/gi);
 const blobs=[];
 for(const [,ext,data] of matches){
  try{blobs.push(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/'+ext.toLowerCase().replace(/^jpg$/,'jpeg')}))}catch{}
 }
 return blobs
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
 if(r.local){a.html='';a.answer=r.answer||''}
 else if(r.full){let key=bank.version+'/'+r.part;if(!cache.has(key)){cache.set(key,dbOp(db,key));if(cache.size>4)cache.delete(cache.keys().next().value)}
 let p=await cache.get(key);if(!p?.questions?.[r.id])throw Error('题目分卷不可用，请重新打开题库');
 a={...p.questions[r.id],images:p.images}}
 const changes=r.local?r:mine.edits[r.id];
 const keys=clipsOf(changes);
 if(keys.length){
  a.images=Object.assign(Object.create(a.images||null),await readMedia(keys));
  a.pictures=[...a.pictures||[],...changes.stemImages||[]];
  a.solutions=[...a.solutions||[],...changes.answerImages||[]]
 }
 a.answer=mine.edits[r.id]?.answer??a.answer;return a
}
function title(r){return mine.edits[r.id]?.title||r.title}
function pressed(id,value){$(id).setAttribute('aria-pressed',String(value))}
function leave(){if(committing)return false;if(!ed)return true;if(!confirm('放弃未保存的编辑？'))return false;ed=false;setEditing(false);return true}
function clean(s){return String(s).toLowerCase().replace(/[\s·，。,.、\-]/g,'')}

// Stable codes in the 3.4 knowledge directory, ordered by teaching sequence.
const topics={
 "A13": "正负数与基准量",
 "A15": "有理数的分类与零",
 "A1": "实数分类 · 有理数与无理数",
 "A16": "相反数与多重符号",
 "A17": "倒数与乘积关系",
 "A2": "数轴读数与符号判断",
 "A19": "有理数的大小比较",
 "A11": "实数的大小比较",
 "A12": "根式估值与整数范围",
 "A5": "近似数与科学记数法",
 "A18": "绝对值的定义与应用",
 "A6": "绝对值的化简与分类讨论",
 "A7": "绝对值的几何意义与最值",
 "A8": "数轴动点",
 "A9": "动角问题",
 "A3": "平方根与算术平方根",
 "A20": "立方根",
 "A4": "有理数的基本运算",
 "A21": "含实数的混合运算",
 "A14": "非负数的性质与综合",
 "A10": "整数与整除问题",
 "A22": "实数的运算与大小比较",
 "B1": "代数式的表示与求值",
 "B2": "整式的概念与加减",
 "B3": "幂的运算与整式乘除",
 "B4": "乘法公式",
 "B15": "整体代入与代数式变形",
 "B5": "因式分解的基本方法",
 "B6": "十字相乘、分组与配凑",
 "B7": "因式定理与多项式长除法",
 "B8": "因式分解与整式综合",
 "B17": "零指数幂与负整数指数幂",
 "B9": "分式的定义与性质",
 "B10": "分式的运算与化简求值",
 "B16": "分式等式变形与整体代入",
 "B11": "分式方程的解法与检验",
 "B12": "分式方程的应用",
 "B13": "二次根式的定义与性质",
 "B14": "二次根式的四则运算",
 "C1": "等式性质与一元一次方程",
 "C2": "二元一次方程组",
 "C3": "三元一次方程组",
 "C4": "一元二次方程的解法",
 "C5": "根的判别式与韦达定理",
 "C6": "方程与方程组的应用",
 "C16": "工效、行程与差量法",
 "C7": "不等式的性质与解法",
 "C8": "一元一次不等式组",
 "C9": "不等式的应用与方案选择",
 "C10": "含参方程与分类讨论",
 "C11": "不定方程与整数解",
 "C13": "高次方程与换元降次",
 "C14": "非线性方程组",
 "C15": "无理方程与增根检验",
 "C12": "均值不等式与柯西不等式",
 "D1": "平面直角坐标系",
 "D2": "函数的定义与图像",
 "D3": "一次函数的解析式与性质",
 "D4": "一次函数与方程、不等式",
 "D5": "一次函数的实际应用",
 "D6": "一次函数的图像变换与几何综合",
 "D7": "反比例函数的解析式与性质",
 "D8": "反比例函数与一次函数",
 "D9": "反比例函数中 k 的几何意义与综合",
 "D10": "二次函数的解析式、图像与性质",
 "D11": "二次函数与方程、不等式",
 "D12": "二次函数的实际应用",
 "D13": "二次函数的图像变换",
 "D14": "二次函数的比大小与区间最值",
 "D15": "二次函数的长度与周长",
 "D16": "二次函数的面积问题",
 "D17": "二次函数的角度问题",
 "D18": "二次函数的存在性问题",
 "D19": "二次函数与整数及综合性质",
 "E1": "几何图形、展开图与三视图",
 "E8": "空间几何体的度量",
 "E2": "线段的认识与计算",
 "E3": "角度的认识与计算",
 "E4": "相交线与平行线",
 "E5": "轴对称、平移与旋转",
 "E6": "尺规作图与网格作图",
 "E7": "垂直平分线与轴对称性质",
 "F1": "三角形的边角关系",
 "F2": "中线、角平分线与高",
 "F3": "等腰三角形与等边三角形",
 "F4": "直角三角形的性质",
 "F5": "勾股定理及其逆定理",
 "F13": "三角形的五心",
 "F14": "三角形中位线",
 "F6": "全等三角形的性质与判定",
 "F7": "比例线段与平行线分线段成比例",
 "F8": "相似三角形的性质与判定",
 "F9": "位似",
 "F10": "锐角三角函数与特殊角",
 "F11": "解直角三角形及其应用",
 "F12": "正弦定理与余弦定理",
 "G1": "全等辅助线与 SSA 问题",
 "G2": "中点与倍长中线",
 "G3": "截长补短",
 "G4": "全等构造与三大变换",
 "G5": "一线三等角与弦图",
 "G6": "手拉手、脚拉脚与旋转全等",
 "G7": "非圆的对角互补、半角与折叠",
 "G8": "A 字形与 8 字形相似",
 "G9": "母子相似与射影定理",
 "G10": "旋转相似与多组相似",
 "G11": "固定变换下的轨迹 · 瓜豆原理",
 "G12": "三角形综合与特殊模型",
 "H1": "多边形的内角和与外角和",
 "H2": "平行四边形",
 "H3": "矩形",
 "H4": "菱形",
 "H5": "正方形",
 "H6": "梯形",
 "H7": "中点四边形与垂美四边形",
 "H8": "四边形的折叠、旋转与综合",
 "I1": "圆的定义与基本性质",
 "I2": "弧、弦、圆心角的关系",
 "I3": "垂径定理",
 "I4.1": "圆内接四边形对角互补",
 "I4.2": "同弧所对圆周角相等",
 "I4.3": "直径与直角",
 "I4.4": "圆心角、弧与圆周角",
 "I5": "点、直线与圆的位置关系",
 "I6": "切线的性质与判定",
 "I7": "切线长定理与三角形的内切圆",
 "I8": "正多边形与圆",
 "I9": "弧长、扇形面积与圆锥展开",
 "I10": "圆幂定理",
 "I11": "辅助圆与四点共圆",
 "I12": "直线与圆的方程",
 "I13": "圆的综合证明与计算",
 "I14": "动圆与圆上最值",
 "I15": "圆与圆的位置关系",
 "J1": "数据收集、整理与统计图表",
 "J2": "频数分布与数据分组",
 "J3": "平均数、中位数与众数",
 "J4": "极差、方差与标准差",
 "J11": "四分位数与箱线图",
 "J5": "统计分析与评价",
 "J10": "多项统计量的综合比较",
 "J6": "随机事件与简单概率",
 "J7": "枚举法、列表法与树状图",
 "J8": "用频率估计概率",
 "J9": "统计与概率综合",
 "K1": "新定义与阅读理解",
 "K2": "程序与框图",
 "K3": "动点与图像",
 "K4": "数式与图形规律",
 "K5": "几何最值与将军饮马",
 "K6": "胡不归与阿氏圆",
 "K7": "费马点与米勒圆",
 "K8": "逆等线与轨迹探究",
 "K9": "综合与实践",
 "K10": "命题、逆命题与反例",
 "K11": "数位关系与整除推理"
};
// Combine fine-grained topic IDs for display only. Stored questions retain their original codes.
const numberSections=[
 ['A1','数的分类与大小比较',['A1','A13','A15','A19','A11','A12']],
 ['A2','数轴、相反数、绝对值与倒数',['A2','A16','A17','A18']],
 ['A3','平方根、算术平方根与立方根',['A3','A20']],
 ['A4','有理数的六则运算与实数计算',['A4','A14','A21','A22']],
 ...['A5','A6','A7','A8','A9','A10'].map(k=>[k,topics[k],[k]])
];
const sectionFor=new Map(numberSections.flatMap(([id,,codes])=>codes.map(c=>[c,id])));
const chapterKey=id=>sectionFor.get(id)||id;
const directory={...Object.fromEntries(numberSections.map(([k,v])=>[k,v])),
 ...Object.fromEntries(Object.entries(topics).filter(([k])=>!sectionFor.has(k)))};
const paths={
  "rating":"M12 2.15l3.04 6.2 6.84 1-4.95 4.82 1.17 6.8L12 17.76 5.9 21l1.17-6.83-4.95-4.82 6.84-1z",
  "book":"M12 5.5Q8 2 2 4v15q6-2 10 1.5 4-3.5 10-1.5V4Q16 2 12 5.5v15",
 "panel": "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M10 3v18",
 "books": "M3 4h3v16H3zM9 4h3v16H9zM13 5l3-1 5 15-3 1z",
 "folder": "M3 7V5a1.5 1.5 0 0 1 1.5-1.5h5l2.5 3h7A2 2 0 0 1 21 8.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
 "opened": "M3 17V6a2 2 0 0 1 2-2h4l3 3h6a2 2 0 0 1 2 2M3 18l2.5-7H22l-2.5 8H4z",
 "left": "M14.5 6l-6 6 6 6",
 "right": "M9.5 6l6 6-6 6",
 "down": "M5 9l7 7 7-7",
 "search": "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5",
 "notes": "M3 6l1.7 1.7L8 4M12 6h9M3 13l1.7 1.7L8 11m4 2h9M3 20l1.7 1.7L8 18m4 2h9",
 "sliders": "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h7m4 0h7M8 4v4m8 2v4m-5 2v4",
 "sort": "M6 4v16m-4-4 4 4 4-4M11 5h10M11 9h7m-7 4h4",
 "tune": "M3 6h3m6 0h9M3 17h9m6 0h3M12 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0M18 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
 "star": "M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4z",
 "edit": "M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4m-5 11h8",
 "more": "M5 12h.01M12 12h.01M19 12h.01",
 "plus": "M4 12h16m-8-8v16",
 "export": "M12 3v12m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4",
 "settings": "M10 2h4l.7 2.5 2.6 1.4 2.5-.6 2 3.5-1.9 2v2.7l1.8 1.9-2 3.4-2.5-.5-2.5 1.4L14 22h-4l-.7-2.4-2.6-1.4-2.5.6-2-3.5 1.9-2v-2.7L2.3 8.7l2-3.4 2.5.5 2.5-1.4zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
 "refresh": "M3 10a9 9 0 0 1 15.7-4l2.3 2M21 3v5h-5m5 6a9 9 0 0 1-15.7 4L3 16m0 5v-5h5",
 "close": "M5 5l14 14M5 19 19 5",
 "check": "M4 12l5 5L20 6"
};
function icon(name,target=el('i')){
 target.dataset.ico=name;target.setAttribute('aria-hidden','true');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':name==='more'?3.3:1.7,'stroke-linejoin':'round','stroke-linecap':'round'}))svg.setAttribute(k,v);
 path.setAttribute('d',paths[name]);svg.append(path);target.replaceChildren(svg);return target
}
function action(label,fn,cls='plain'){let b=button(label,fn);b.className=cls;return b}
function labelOf(key){return directory[chapterKey(key)]||groups[key]||key||'全部知识点'}
let selected='',expanded=new Set(),pool=[],available=[],start=0,end=0,answerText='';
const narrow=()=>matchMedia('(max-width:1060px)').matches;
const activeTopic=r=>!selected||(selected.length===1?r.topic[0]===selected:chapterKey(r.topic)===selected);
function inSource(r){
 const v=$('sourceFilter').value;return v==='both'||(v==='own'?!!r.local:!r.local)
}
function sourceOptions(value){
 const s=$('sourceFilter'),n=mine.local.length;
 s.replaceChildren(new Option('中考真题　'+bank.rows.length,'exam'),new Option('我的录入　'+n,'own'));
 if(n)s.add(new Option('全部题源　'+(bank.rows.length+n),'both'));
 s.value=value==='own'?'own':value==='both'&&n?'both':'exam'
}
function rememberNav(){
 try{localStorage.setItem('math.ui.tree',JSON.stringify({selected,layout:'plus',source:$('sourceFilter').value,expanded:[...expanded],compact:document.body.classList.contains('compact'),verified:$('verified').checked}))}catch{}
}
function restoreNav(){
 try{
  let opt=JSON.parse(localStorage.getItem('math.ui.tree'))||{};
  selected=Object.hasOwn(topics,opt.selected)||Object.hasOwn(groups,opt.selected)?chapterKey(opt.selected):'';
  expanded=new Set(Array.isArray(opt.expanded)?opt.expanded:['A']);
  document.body.classList.toggle('compact',!!opt.compact);
  $('verified').checked=opt.verified!==false;
  sourceOptions(opt.source||(mine.local.length?'both':'exam'))
 }catch{expanded=new Set(['A'])}
}
function choose(key){
 if(!bank||!leave())return;
 if(key.length===1){if(expanded.has(key))expanded.delete(key);else expanded.add(key)}
 else if(key)expanded.add(key[0]);
 selected=key;cur='';rememberNav();filter();
 if(key.length!==1||!narrow())document.body.classList.remove('drawer');
 document.body.classList.remove('viewing')
}
function nav(){
 const n=$('chapters'),y=n.scrollTop,counts=new Map();
 for(const r of pool){if(!inSource(r))continue;
  for(let key of ['',r.topic[0],chapterKey(r.topic)])counts.set(key,(counts.get(key)||0)+1)
 }
 $('allCount').textContent=counts.get('')||0;
 $('all').classList.toggle('active',!selected);
 let branchList=document.createDocumentFragment();
 for(let [key,label] of Object.entries(groups)){
  const open=expanded.has(key),row=el('div',undefined,'branch'+(selected===key?' current':''));
  const twist=action('',()=>{if(open)expanded.delete(key);else expanded.add(key);rememberNav();nav()},'twist');
  twist.setAttribute('aria-label',(open?'收起':'展开')+label);
  twist.setAttribute('aria-expanded',open);twist.append(icon(open?'down':'right'));
  let b=action('',()=>choose(key),'group');b.dataset.topic=key;
  b.setAttribute('aria-expanded',open);b.append(icon(open?'opened':'folder'),el('span',label),el('small',counts.get(key)||0));
  row.append(twist,b);branchList.append(row);
  if(open)for(let [code,name] of Object.entries(directory)){
   if(code[0]!==key)continue;
   let leaf=action('',()=>choose(code),'leaf'+(selected===code?' current':''));
   leaf.dataset.topic=code;leaf.setAttribute('aria-current',selected===code?'true':'false');
   leaf.append(el('span',name),el('small',counts.get(code)||0));branchList.append(leaf)
  }
 }
 n.replaceChildren(branchList);n.scrollTop=y
}
function revealCurrent(){
 const r=byId.get(cur);if(!r)return;
 if(!leave())return;
 expanded.add(r.topic[0]);selected=chapterKey(r.topic);document.body.classList.remove('compact');
 if(narrow())document.body.classList.add('drawer');
 rememberNav();filter();$('chapters').querySelector('.leaf.current')?.scrollIntoView({block:'nearest'})
}
function compare(mode){
 return (a,b)=>mode==='asc'?a.diff-b.diff||b.value-a.value:mode==='desc'?b.diff-a.diff||b.value-a.value:
  mode==='year'?b.year-a.year||b.value-a.value:b.value-a.value||b.year-a.year||a.diff-b.diff
}
function updateLabels(){
 for(let id of ['level','value']){
  let select=$(id);$(id+'Label').textContent=(id==='level'?'难度':'价值')+(select.value?' '+select.value:'');
  select.parentElement.classList.toggle('active',!!select.value)
 }
 $('orderLabel').textContent=$('sort').selectedOptions[0].text;
 $('filters').classList.toggle('active',!!($('yr').value||$('kind').value||!$('verified').checked));
 $('all').title='当前题源的全部知识点';
 pressed('favOnly',fav)
}
function filter(){
 if(!bank)return;
 const terms=$('q').value.split(/\s+/).map(clean).filter(Boolean),stars=new Set(mine.stars);
 const verify=$('verified').checked,yr=+$('yr').value,kind=$('kind').value,level=+$('level').value,value=+$('value').value;
 items=pool.filter(r=>inSource(r)&&(!verify||r.full)&&activeTopic(r)&&(!yr||r.year===yr)&&(!kind||r.type===kind)&&(!level||r.diff===level)&&(!value||r.value===value)&&(!fav||stars.has(r.id))&&(!terms.length||terms.every(x=>clean([title(r),r.text,r.year,r.source,r.type,r.id,groups[r.topic[0]],topics[r.topic],labelOf(r.topic)].join(' ')).includes(x))));
 items.sort(compare($('sort').value));
 let idx=items.findIndex(x=>x.id===cur);if(idx<0)cur=items[0]?.id||'';
 available=items.filter(r=>r.full).map(r=>r.id);
 anchor=null;updateLabels();nav();list(true);show()
}
function resetFilters(){
 for(let id of ['q','kind','yr','level','value'])$(id).value='';
 $('sort').value='value';fav=false;$('verified').checked=true;selected=''
}
function toggle(k){mine.bag=mine.bag.includes(k)?mine.bag.filter(x=>x!==k):[...mine.bag,k]}
function favorite(id){
 const set=new Set(mine.stars);if(set.has(id))set.delete(id);else set.add(id);
 mine.stars=[...set];save();if(fav&&!ed)filter();else sync()
}
function sync(){
 let picked=new Set(mine.bag),stars=new Set(mine.stars),count=available.reduce((c,id)=>c+Number(picked.has(id)),0);
 $('checkAll').checked=!!available.length&&count===available.length;$('checkAll').indeterminate=count>0&&count<available.length;
 $('checkAll').disabled=!available.length;
 $('total').textContent=picked.size;$('exportChosen').disabled=!picked.size;
 $('handout').disabled=!picked.size&&!available.length;
 $('star').querySelector('span').textContent=stars.has(cur)?'已收藏':'收藏';pressed('star',stars.has(cur));
 $('add').querySelector('span').textContent=picked.has(cur)?'取消勾选':'勾选本题';pressed('add',picked.has(cur));
 for(let row of $('results').querySelectorAll('.result')){
  let id=row.dataset.id;row.classList.toggle('selected',picked.has(id));row.classList.toggle('here',id===cur);
  row.querySelector('input').checked=picked.has(id);row.querySelector('.mark input').checked=stars.has(id);
  row.querySelector('button').setAttribute('aria-current',id===cur?'true':'false')
 }
}
function checkItem(i,shift){
 let r=items[i];if(!r)return;
 if(shift&&anchor!==null){
  let range=items.slice(Math.min(i,anchor),Math.max(i,anchor)+1);
  mine.bag=[...new Set(mine.bag.concat(range.filter(x=>x.full).map(x=>x.id)))];
  if(range.some(x=>!x.full))toast('跳过资料不完整的题目')
 }else{
  if(!r.full)return toast('资料尚未补齐');toggle(r.id);anchor=i
 }
 save();sync()
}
function meter(score,kind){
 const node=el('span',undefined,'meter '+kind);
 const label=(kind==='difficulty'?'难度 ':'价值 ')+score;
 node.setAttribute('role','img');node.setAttribute('aria-label',label);node.title=label;
 for(let i=1;i<=5;i++){
  const glyph=kind==='difficulty'?icon('rating'):el('i',undefined,'gem');
  if(i<=score)glyph.classList.add('lit');node.append(glyph)
 }
 return node
}
function result(i){
 let r=items[i],row=el('div',undefined,'result');row.dataset.id=r.id;
 let cb=el('input');cb.type='checkbox';cb.disabled=!r.full;cb.setAttribute('aria-label','选择 '+title(r));cb.onclick=e=>checkItem(i,e.shiftKey);
 let b=button('',e=>{
  if(multi||e.shiftKey){checkItem(i,e.shiftKey);return}
  if(!leave())return;anchor=i;cur=r.id;sync();show();document.body.classList.add('viewing')
 });
 let pre=el('span',undefined,'preview');pre.append(el('b',title(r)),el('span',r.text));
 const stamps=el('span',undefined,'stamps'),amount=el('b',undefined,'amount');
 amount.append(el('i',undefined,'gem'),String(r.value));amount.setAttribute('aria-label','价值 '+r.value);
 stamps.append(meter(r.diff,'difficulty'),amount);
 
 stamps.append(el('span',[r.year?r.year+'年':'',r.source.replace(/\s*第\s*\d+\s*题.*$/,'')].filter(Boolean).join(' · '),'origin'));
 if(r.full){const book=icon('book');book.title='资料齐全';stamps.append(book)}
 else stamps.append(el('em','待补全'));
 b.append(pre,stamps);
 let mark=el('label',undefined,'mark'),star=el('input');star.type='checkbox';star.setAttribute('aria-label','收藏 '+title(r));star.onchange=()=>favorite(r.id);mark.append(star,icon('star'));
 row.append(cb,b,mark);return row
}
function list(reset=false){
 let box=$('results'),old=box.scrollTop,idx=Math.max(0,items.findIndex(x=>x.id===cur));
 if(reset||idx<start||idx>=end){start=Math.max(0,idx-32);end=Math.min(items.length,start+72)}
 $('found').textContent='共 '+items.length+' 题';let frag=document.createDocumentFragment();
 if(!items.length){
  const own=$('sourceFilter').value==='own'&&!mine.local.length;
  let empty=el('div',own?'还没有自录题目':'没有符合条件的题目','blank');empty.append(el('br'),own?action('录入题目',()=>$('newItem').click()):action('重置筛选',()=>$('reset').click()));frag.append(empty)
 }
 if(start)frag.append(action('查看前面的题目',()=>extend(-1),'plain loadMore'));
 for(let i=start;i<end;i++)frag.append(result(i));
 if(end<items.length)frag.append(action('加载更多',()=>extend(1),'plain loadMore'));
 box.replaceChildren(frag);sync();box.scrollTop=reset?0:old;
 if(reset&&idx>0)box.querySelector('.here')?.scrollIntoView({block:'nearest'})
}
function extend(direction){
 let box=$('results'),before=box.scrollHeight,offset=box.scrollTop;
 if(direction<0&&!start||direction>0&&end>=items.length)return;
 if(direction<0)start=Math.max(0,start-40);else end=Math.min(items.length,end+40);
 list();if(direction<0)box.scrollTop=offset+box.scrollHeight-before
}

function pretty(answer){
 let a=el('div');a.id='answer';
 for(let line of answer.split(/\r?\n/)){
  let m=line.match(/^\s*(主要思路|应用考点|[①-⑳])[\s：:]*(.*)$/);
  if(m){let row=el('div',undefined,m[1]==='主要思路'?'thought':m[1]==='应用考点'?'points':'step');row.append(el('b',m[1]),el('span',m[2]));a.append(row)}
  else a.append(el('div',line,/^第.{1,8}[步问]/.test(line)?'phase':''))
 }
 return a
}
function setEditing(on){
 ed=on;
 for(const k of ['q','level','value','sort','filters','favOnly','edit','more','newItem','basket','gear','treeOptions','sourceFilter'])$(k).disabled=on;
 document.querySelector('.meta').hidden=on
}
async function show(reset=true){
 let rev=++token,n=$('detail'),r=byId.get(cur),pos=items.findIndex(x=>x.id===cur),top=$('paper').scrollTop;
 n.replaceChildren();setEditing(false);$('where').replaceChildren();answerText='';
 document.querySelector('.meta').hidden=!r;
 $('position').textContent=(pos+1)+' / '+items.length;
 $('up').disabled=pos<=0;$('down').disabled=pos<0||pos>=items.length-1;
 $('add').disabled=$('single').disabled=!r?.full;
 $('edit').disabled=$('more').disabled=true;
 $('copy').disabled=true;
 if(!r){n.append(el('div','请选择题目','blank'));return}
 let group=action(groups[r.topic[0]],()=>choose(r.topic[0])),leaf=action(labelOf(r.topic),()=>choose(chapterKey(r.topic)));
 $('where').append(group,icon('right'),leaf);leaf.title=labelOf(r.topic);
 $('type').textContent=r.type;$('source').textContent=[r.year?r.year+'年':'',r.source].filter(Boolean).join(' · ');
 $('deleteOwn').hidden=!r.local;
 mine.last=cur;save();sync();
 try{
  let q=await detail(r);if(rev!==token)return;
  let head=el('div',undefined,'headline'),h=el('h1',title(r),'srOnly'),rating=el('div',undefined,'ratings');
  rating.append('难度',meter(r.diff,'difficulty'),el('i',undefined,'division'),'价值',meter(r.value,'worth'));
  head.append(h,rating);n.append(head);
  if(!r.full)n.append(el('p','这题的原卷资料尚未载入，暂不能导出。','warn'));
  let stem=renderBody(r,q);stem.classList.add('body');n.append(stem);
  answerText=q.answer||'';$('copy').disabled=!answerText;
  n.append(el('h2','答案与解析'),pretty(answerText||(!q.solutions?.length?'暂无解析':'')),solutionMedia(q));
  $('paper').scrollTop=reset?0:top;
  $('edit').disabled=$('more').disabled=false;$('edit').onclick=()=>editor(r,q)
 }catch(e){if(rev===token)n.textContent=e.message}
}
function move(d){
 let i=items.findIndex(x=>x.id===cur)+d;if(!items[i]||!leave())return;
 cur=items[i].id;
 if(i<start||i>=end)list(true);else sync();
 show();$('results').querySelector('.here')?.scrollIntoView({block:'nearest'})
}
function gradeField(box,caption,key,initial){
 const group=el('div',undefined,'gradePick '+key),name=el('span',caption);
 group.setAttribute('role','group');group.setAttribute('aria-label',caption);
 group.append(name);box.append(group);
 const buttons=[];
 function pick(v){
  group.dataset.score=v;
  buttons.forEach((b,i)=>{b.classList.toggle('lit',i<v);b.setAttribute('aria-pressed',String(i+1===v))})
 }
 for(let n=1;n<=5;n++){
  const b=action('',()=>pick(n));b.type='button';b.setAttribute('aria-label',caption+' '+n);b.title=caption+' '+n;
  b.append(key==='diff'?icon('rating'):el('i',undefined,'gem'));buttons.push(b);group.append(b)
 }
 pick(initial);return ()=>Number(group.dataset.score)
}
function editor(r,q){
 const local=!r||r.local,record=local?r:mine.edits[r.id],id=r?.id||'own-'+crypto.randomUUID();
 ++token;setEditing(true);document.body.classList.add('viewing');
 const form=el('form'),n=$('detail');n.replaceChildren(form);
 const added={},attachments={stemImages:[...record?.stemImages||[]],answerImages:[...record?.answerImages||[]]};
 let target=r?'answerImages':'stemImages',queue=Promise.resolve(),submitting=false,failed=false;
 function field(box,labelText,name,type,val,opts){
  const label=el('label',labelText),input=el(type);input.name=name;label.append(input);box.append(label);
  for(const [k,v] of opts||[])input.add(new Option(v,k));
  input.value=val||'';return input
 }
 const bar=el('div',undefined,'entry-actions');
 const abort=button('取消',()=>{show(false);if(!r)document.body.classList.remove('viewing')});abort.type='button';
 const commit=el('button','保存','blue');commit.type='submit';commit.title='Ctrl / ⌘ + S';
 const status=el('span',undefined,'editStatus');status.setAttribute('role','status');
 bar.append(status,abort,commit);form.append(bar);
 const heading=field(form,'标题','title','input',r?title(r):'');heading.placeholder='留空使用题干开头';
 let topic,kind,text;
 if(local){
  const a=el('div',undefined,'row');form.append(a);
  topic=field(a,'知识点','topic','select',r?.topic||byId.get(cur)?.topic||(topics[selected]?selected:Object.keys(topics).find(k=>k[0]===selected))||'A1',Object.entries(topics).map(([k,v])=>[k,groups[k[0]]+' · '+v]));
  topic.parentElement.className='wide';
  kind=field(a,'题型','kind','select',r?.type||'解答题',['选择题','填空题','解答题'].map(x=>[x,x]))
 }
 const fields=el('div',undefined,'row editSource');form.append(fields);
 const year=field(fields,'年份','year','input',r?.year);year.type='number';year.min=1900;year.max=2100;year.placeholder='可留空';
 const origin=r?.source||'',parts=origin.match(/^(.*?)\s*(第\s*\d+\s*题.*)$/);
 const source=field(fields,'地区 / 来源','source','input',parts?parts[1]:origin);source.parentElement.className='wide';source.placeholder='如安徽中考';
 const number=field(fields,'题号','number','input',parts?.[2]);number.placeholder='可留空';
 const grades=el('div',undefined,'gradeRow');form.append(grades);
 const diff=gradeField(grades,'难度','diff',r?.diff??3),value=gradeField(grades,'价值','value',r?.value??3);
 const areas={};
 function focusArea(key){
  target=key;for(const [k,area] of Object.entries(areas))area.classList.toggle('pasteHere',key===k)
 }
 function areaFor(key,caption){
  const box=el('div',undefined,'mediaField'),head=el('div',undefined,'mediaHead'),label=el('label',caption);
  areas[key]=box;box.dataset.area=key;form.append(box);box.append(head);
  const file=el('input');file.type='file';file.multiple=true;file.accept='image/*';file.hidden=true;
  const add=action('添加图片',()=>{focusArea(key);file.click()});add.type='button';add.prepend(icon('plus'));
  head.append(label,add,file);file.onchange=()=>{addFiles(key,[...file.files]);file.value=''};
  box.onfocusin=box.onpointerdown=()=>focusArea(key);
  box.ondragover=e=>{if(Array.from(e.dataTransfer.types).includes('Files')){e.preventDefault();focusArea(key)}};
  box.ondrop=e=>{e.preventDefault();focusArea(key);addFiles(key,transferredImages(e.dataTransfer))};
  return [box,label]
 }
 const [stemBox,stemLabel]=areaFor('stemImages','题目');
 if(local){
  text=el('textarea');text.name='stem';text.id='editStem';text.value=r?.text||'';text.placeholder='输入题干或粘贴题图';text.rows=4;
  stemLabel.htmlFor=text.id;stemBox.append(text)
 }else{
  const view=renderBody(r,{...q,pictures:(q.pictures||[]).filter(k=>!attachments.stemImages.includes(k))});
  view.className='body stemOriginal';view.tabIndex=0;view.id='editStem';view.setAttribute('aria-label','原题，粘贴图片可添加题图');stemBox.append(view)
 }
 const [answerBox,answerLabel]=areaFor('answerImages','答案与解析');
 const answer=el('textarea');answer.name='answer';answer.id='editAnswer';answer.rows=6;answer.value=q?.answer||'';
 answer.placeholder='输入解析，或直接粘贴手写图片';answerLabel.htmlFor=answer.id;answerBox.append(answer);
 if(q?.solutions?.length)answerBox.append(solutionMedia({...q,solutions:q.solutions.filter(k=>!attachments.answerImages.includes(k))}));
 for(const [key,area] of Object.entries(areas)){
  const strip=el('div',undefined,'editPics');area.append(strip);
  function redraw(){
   strip.replaceChildren();
   attachments[key].forEach((name,i)=>{
    const tile=el('div',undefined,'editPic'),img=image(name,added[name]?added:q.images);
    const remove=action('移除',()=>{attachments[key].splice(i,1);delete added[name];redraw()});remove.type='button';
    remove.setAttribute('aria-label','移除第 '+(i+1)+' 张'+(key==='stemImages'?'题图':'解析图'));
    tile.append(img,remove);strip.append(tile)
   })
  }
  area.redraw=redraw;redraw()
 }
 function addFiles(key,files){
  if(submitting||!files.length)return;
  focusArea(key);status.textContent='正在添加图片…';
  queue=queue.then(async()=>{
   for(const file of files){
    if(!form.isConnected)return;
    try{
     const [name,data]=await asPicture(file);
     if(!form.isConnected)return;
     added[name]=data;attachments[key].push(name);areas[key].redraw();
     if(!failed)status.textContent=(key==='stemImages'?'题图':'解析图')+'已添加';
     if(!submitting)areas[key].querySelector('.editPic:last-child')?.scrollIntoView({block:'nearest'})
    }catch{failed=true;status.textContent='图片无法读取，请重新粘贴'}
   }
  })
 }
 form.acceptPaste=e=>{
  if(!e.clipboardData||submitting)return;
  const files=transferredImages(e.clipboardData);if(!files.length)return;
  e.preventDefault();addFiles(e.target.closest?.('[data-area]')?.dataset.area||target,files)
 };
 focusArea(target);status.textContent='可直接粘贴图片';$('paper').scrollTop=0;heading.focus({preventScroll:true});
 form.onsubmit=async e=>{
  e.preventDefault();if(submitting||committing)return;
  submitting=true;commit.disabled=abort.disabled=true;
  try{
   await queue;
   if(!form.isConnected)return;
   if(failed){failed=false;status.textContent='有图片未添加，请重贴或再次保存';return}
   const stem=(text?.value||'').trim();
   if(local&&!stem&&!attachments.stemImages.length){text.focus();status.textContent='请填写题目或粘贴题图';return}
   const t=heading.value.trim()||stem.slice(0,20)||r?.title||'图片题';
   const location=source.value.trim(),no=number.value.trim();
   let sourceText=[location,/^\d+$/.test(no)?'第'+no+'题':no].filter(Boolean).join(' ');
   if(location===(parts?parts[1]:origin)&&no===(parts?.[2]||''))sourceText=origin;
   const changes={diff:diff(),value:value(),year:+year.value,source:sourceText,...attachments};
   const next={...mine,last:id};
   if(local){
    const item={id,title:t,topic:topic.value,type:kind.value,text:stem,answer:answer.value.trim(),local:true,full:true,...changes};
    next.local=[item,...mine.local.filter(x=>x.id!==id)]
   }else{
    const patch={...record,...attachments};
    for(const k of ['diff','value','source','year'])if(changes[k]!==r[k])patch[k]=changes[k];
    if(t!==title(r))patch.title=t;
    if(answer.value!==(q.answer||'').replace(/\r\n?/g,'\n'))patch.answer=answer.value.trim();
    next.edits={...mine.edits,[id]:patch}
   }
   status.textContent='正在保存…';await commitPersonal(next,added);
   setEditing(false);
   if(local){resetFilters();sourceOptions($('sourceFilter').value==='own'?'own':'both');expanded.add(topic.value[0]);rememberNav()}
   activate(bank,false);
   toast(cur===id?'已保存到本机':'已保存，当前筛选条件下不显示该题')
  }catch(err){status.textContent=err.name==='QuotaExceededError'?'本机存储空间不足，未保存':'未能保存，请重试'}
  finally{submitting=false;commit.disabled=abort.disabled=false}
 }
}
function isLocal(r){
 return r?.local===true&&r.full===true&&/^own-[0-9a-f-]{36}$/.test(r.id)&&Object.hasOwn(topics,r.topic)&&
 [r.title,r.text,r.answer,r.source,r.type].every(x=>typeof x==='string')&&Number.isInteger(r.year)&&[r.diff,r.value].every(x=>Number.isInteger(x)&&x>=1&&x<=5)
}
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
 $('lead').textContent=bank?'当前页面已保存本机题库。登录站的收藏和修改单独保存。':'题库主人可直接登录，自动载入真题。登录站和本页各自保存个人修改。';
 if(!hasLogin)$('gateway').textContent=bank?'前往 GitHub 登录站':'用 GitHub 登录';
 if(hasLogin){
  $('lead').textContent=bank?'本机已有题库，日常选题无需重复登录。登录可读取最新私库，保留本机收藏和修改。':'授权后自动读取你的私人题库，首次载入需要一些时间。以后在本机直接打开。';
  $('gateway').textContent=bank?'通过 GitHub 更新题库':'用 GitHub 登录';
 }
 $('closeDb').disabled=!bank;$('remove').disabled=$('restore').disabled=$('backup').disabled=!bank;
 $('progress').textContent=bank?'本机索引 '+num(bank.rows.length)+' 题，资料齐全 '+num(bank.complete)+' 题。':'';
 if(!$('library').open)$('library').showModal()
}

function activate(newBank,restore=true){
 bank=newBank;mine.local=Array.isArray(mine.local)?mine.local.filter(isLocal):[];
 pool=[...mine.local,...bank.rows.map(editedRow)];updateYears();byId=new Map(pool.map(r=>[r.id,r]));cache.clear();
 mine.bag=mine.bag.filter(id=>byId.has(id));mine.stars=mine.stars.filter(id=>byId.has(id));
 $('heading').value=mine.title;cur=mine.last;sourceOptions($('sourceFilter').value);if(restore)restoreNav();filter();
 $('chapters').querySelector('.leaf.current')?.scrollIntoView({block:'nearest'})
}
function exportPanel(mode){
 let dlg=$('exportPanel'),range=$('range'),seq=$('seq'),single=mode==='single';
 $('expTitle').textContent=single?'导出单题':mode==='chosen'?'导出已选':'导出讲义';
 $('rangeWrap').hidden=mode!=='handout';$('seqWrap').hidden=single;
 range.options[0].disabled=!mine.bag.length;range.options[1].disabled=!available.length;
 range.value=mine.bag.length?'chosen':'current';seq.value='natural';
 let ids=[];
 function refreshExport(){
  let chosen=range.value==='chosen';
  ids=single?[cur]:chosen?mine.bag.slice():available.slice();
  seq.options[0].text=chosen?'题单顺序':'列表顺序';
  if(!single&&seq.value!=='natural')ids.sort((x,y)=>compare(seq.value)(byId.get(x),byId.get(y)));
  let ok=ids.filter(id=>byId.get(id)?.full);
  let skipped=!single&&!chosen?items.length-available.length:0;
  $('expStatus').textContent='共 '+ok.length+' 题'+(skipped?'，已跳过 '+skipped+' 道资料不齐的题':'')+(ids.length!==ok.length?'，题单中有待补全的题，请先移除':'');
  $('expStudent').disabled=$('expTeacher').disabled=!ok.length||ok.length!==ids.length
 }
 function preset(){
  $('expName').value=single?title(byId.get(cur)):range.value==='chosen'?mine.title:selected?labelOf(selected):fresh().title;
  refreshExport()
 }
 range.onchange=preset;seq.onchange=refreshExport;preset();
 for(const teacher of [true,false])$(teacher?'expTeacher':'expStudent').onclick=async()=>{
  if(ids.length>150&&!confirm('本次将导出 '+ids.length+' 题，文件可能很大。继续导出？'))return;
  const t=$('expName').value.trim()||fresh().title;
  $('expTeacher').disabled=$('expStudent').disabled=true;
  try{
   let blob=await createWord(t,ids.slice(),teacher);
   download(blob,t.replace(/[/\\:*?"<>|]/g,'_')+(teacher?'_教师版.docx':'_学生版.docx'));dlg.close()
  }catch(e){$('expStatus').textContent='导出失败。'+e.message}
  finally{$('expTeacher').disabled=$('expStudent').disabled=false}
 };
 dlg.showModal()
}
function wire(){
 for(let el of document.querySelectorAll('[data-ico]'))icon(el.dataset.ico,el);
 for(let b of document.querySelectorAll('[popovertarget]')){
  let menu=$(b.getAttribute('popovertarget'));
  menu.addEventListener('beforetoggle',e=>{
   if(e.newState==='open'){
    let rect=b.getBoundingClientRect(),up=b.id==='gear',scale=parseFloat(getComputedStyle(document.documentElement).fontSize)/16;
    Object.assign(menu.style,{top:up?'auto':Math.max(6,Math.min(innerHeight-248*scale,rect.bottom+6))+'px',bottom:up?innerHeight-rect.top+5+'px':'auto',
      left:Math.max(8,Math.min(innerWidth-224*scale,b.id==='more'||b.id==='treeOptions'?rect.right-158*scale:rect.left))+'px'})
   }
  });
  menu.addEventListener('click',e=>{if(e.target.closest('button'))menu.hidePopover()})
 }
 for(let b of document.querySelectorAll('.close'))b.onclick=()=>b.closest('dialog').close();
 $('collapse').onclick=()=>{if(narrow())document.body.classList.remove('drawer');else{document.body.classList.add('compact');rememberNav()}};
 $('reveal').onclick=()=>{if(narrow())document.body.classList.add('drawer');else{document.body.classList.remove('compact');rememberNav()}};
 $('shade').onclick=()=>document.body.classList.remove('drawer');
 $('sourceFilter').onchange=()=>{
  if(!leave())return;
  resetFilters();cur='';rememberNav();filter();
  document.body.classList.remove('viewing','drawer')
 };
 $('all').onclick=()=>choose('');
 $('expandAll').onclick=()=>{expanded=new Set(Object.keys(groups));rememberNav();nav()};
 $('foldAll').onclick=()=>{expanded.clear();rememberNav();nav()};
 $('locate').onclick=revealCurrent;
 $('upgrade').onclick=()=>$('upgradePanel').showModal();
 $('refresh').onclick=async()=>{try{await writing;location.reload()}catch{$('upgradePanel').close();toast('保存失败，请先备份')}};

 for(let k of ['level','value']){
  $(k).add(new Option(k==='level'?'全部难度':'全部价值',''));for(let i=1;i<=5;i++)$(k).add(new Option(i+' 星',i))
 }
 for(let id of ['kind','yr','level','value','sort','verified'])$(id).onchange=()=>{if(leave()){cur='';rememberNav();filter()}};
 $('reset').onclick=()=>{if(!leave())return;resetFilters();cur='';rememberNav();filter()};
 let pending;$('q').oninput=()=>{clearTimeout(pending);pending=setTimeout(()=>{if(!ed){cur='';filter()}},120)};
 $('back').onclick=()=>{if(leave()){document.body.classList.remove('viewing');show()}};
 $('favOnly').onclick=()=>{if(!leave())return;fav=!fav;filter()};
 $('multi').onclick=()=>{multi=!multi;pressed('multi',multi);$('multi').textContent=multi?'完成':'选择';anchor=null};
 $('checkAll').onchange=()=>{
  let set=new Set(mine.bag);for(let id of available)if($('checkAll').checked)set.add(id);else set.delete(id);
  mine.bag=[...set];save();sync()
 };
 $('results').onscroll=()=>{
  let box=$('results');if(!box.clientHeight)return;
  if(box.scrollHeight-box.clientHeight-box.scrollTop<150)extend(1);
  else if(box.scrollTop<48)extend(-1)
 };
 $('add').onclick=()=>{toggle(cur);save();sync()};
 $('star').onclick=()=>favorite(cur);
 $('up').onclick=()=>move(-1);$('down').onclick=()=>move(1);
 $('same').onclick=()=>{if(!leave())return;let r=byId.get(cur);if(!r)return;
  resetFilters();selected=chapterKey(r.topic);expanded.add(selected[0]);cur=r.id;rememberNav();filter();
  $('chapters').querySelector('.leaf.current')?.scrollIntoView({block:'nearest'})
 };
 $('newItem').onclick=()=>editor();
 $('copy').onclick=async()=>{if(!answerText)return toast('这道题暂无文字解析');try{await navigator.clipboard.writeText(answerText);toast('解析已复制')}catch{toast('请选中解析后复制')}};
 $('deleteOwn').onclick=async()=>{
  let r=byId.get(cur);if(!r?.local||!confirm('删除这道自录题？'))return;
  const next={...mine,local:mine.local.filter(x=>x.id!==cur),last:'',bag:mine.bag.filter(k=>k!==cur),stars:mine.stars.filter(k=>k!==cur)};
  try{await commitPersonal(next)}catch{return toast('删除未保存，请重试')}
  if(!mine.local.length)$('sourceFilter').value='exam';activate(bank,false);rememberNav();save()
 };
 $('single').onclick=()=>exportPanel('single');
 $('exportChosen').onclick=()=>exportPanel('chosen');
 $('handout').onclick=()=>exportPanel('handout');
 $('basket').onclick=()=>{fillBag();$('folder').showModal()};
 $('closeBag').onclick=()=>$('folder').close();
 $('folder').onclose=()=>{list();if(!ed)show(false)};
 $('heading').onchange=()=>{mine.title=$('heading').value.trim()||fresh().title;save()};
 $('empty').onclick=()=>{if(mine.bag.length&&confirm('清空题单？题库内容不会删除。')){mine.bag=[];save();fillBag();list()}};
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
 $('backup').onclick=async()=>{try{await backupPersonal()}catch(e){$('progress').textContent='备份失败。'+e.message}};
 $('restore').onclick=()=>$('load').click();
 $('load').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{await restorePersonal(JSON.parse(await f.text()));}
  catch(err){$('progress').textContent='恢复失败。'+err.message}
 };
 document.addEventListener('paste',e=>{
  if(ed&&!committing&&!document.querySelector('dialog[open]'))$('detail').querySelector('form')?.acceptPaste?.(e)
 },true);
  document.addEventListener('keydown',e=>{
 if(ed&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
  e.preventDefault();$('detail').querySelector('form')?.requestSubmit();return
 }
 if(e.key==='Escape')document.body.classList.remove('drawer');if(e.ctrlKey||e.metaKey){if(e.key.toLowerCase()==='k'){e.preventDefault();$('q').focus()};return}if(e.target.matches('textarea,input,select')||document.querySelector('.menu:popover-open')||document.querySelector('dialog[open]')||!bank||ed)return;
 if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)});
 window.onbeforeunload=e=>{if(ed||installing||committing){e.preventDefault();e.returnValue=''}}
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
