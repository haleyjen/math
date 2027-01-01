'use strict';
function docZip(entries){
 const pack=fields=>{let a=new Uint8Array(fields.reduce((s,[w])=>s+w,0)),off=0;for(let [w,x] of fields)for(let k=0;k<w;k++)a[off++]=(x>>>(k*8))&255;return a};
 let data=[],dir=[],total=0,ds=0;const enc=new TextEncoder();
 for(let [name,raw] of entries){
 let n=enc.encode(name),buf=typeof raw==='string'?enc.encode(raw):raw,len=buf.length;
 let fields=[[2,20],[2,2048],[2,0],[2,0],[2,33],[4,crc32(buf)],[4,len],[4,len],[2,n.length],[2,0]];
 let local=pack([[4,0x04034b50],...fields]),central=pack([[4,0x02014b50],[2,20],...fields,[2,0],[2,0],[2,0],[4,0],[4,total]]);
 data.push(local,n,buf);dir.push(central,n);total+=local.length+n.length+len;ds+=central.length+n.length
 }
 return new Blob([...data,...dir,pack([[4,0x06054b50],[2,0],[2,0],[2,entries.length],[2,entries.length],[4,ds],[4,total],[2,0]])],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})
}
function escapeXml(s){return String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')}
function run(s,size=24,bold=false,script=''){
 return '<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体"/>'+(bold?'<w:b/>':'')+'<w:sz w:val="'+size+'"/>'+(script?'<w:vertAlign w:val="'+script+'"/>':'')+'</w:rPr><w:t xml:space="preserve">'+escapeXml(s)+'</w:t></w:r>'
}
function para(s,bold=false,size=23,after=96,center=false){
 return '<w:p><w:pPr>'+(bold?'<w:keepNext/>':'')+'<w:spacing w:line="350" w:lineRule="auto" w:after="'+after+'"/>'+(center?'<w:jc w:val="center"/>':'')+'</w:pPr>'+String(s).split('\n').map(x=>run(x,size,bold)).join('<w:r><w:br/></w:r>')+'</w:p>'
}
async function createWord(title,ids,teacher){
 let ns='http://schemas.openxmlformats.org/',docNS=ns+'officeDocument/2006/relationships',pkgNS=ns+'package/2006/relationships',draw=ns+'drawingml/2006/',files=[],relations=[],media=0;
 let body=para(title,true,32,320,true);
 async function imageRun(node){
 let match=node.src.match(/^data:image\/(png|jpeg|gif);base64,([A-Za-z0-9+/=]+)$/);
 if(!match)throw Error('题目图片不完整');
 let pic=new Image();pic.src=node.src;await pic.decode();
 let cx=Math.round(Math.min(540,node.width||pic.naturalWidth,640*pic.naturalWidth/pic.naturalHeight)*9525),cy=Math.round(cx*pic.naturalHeight/pic.naturalWidth);
 let id=++media,path='media/p'+id+'.'+match[1];files.push(['word/'+path,Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0))]);
 relations.push('<Relationship Id="rId'+id+'" Type="'+docNS+'/image" Target="'+path+'"/>');
 return '<w:r><w:drawing><wp:inline><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+id+'" name="Image'+id+'"/><a:graphic><a:graphicData uri="'+draw+'picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="Image'+id+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
 }
 async function write(el){
 let runs='';let flush=()=>{if(runs)body+='<w:p><w:pPr><w:spacing w:after="92"/></w:pPr>'+runs+'</w:p>';runs=''};
 async function visit(n,script=''){
 if(n.nodeType===3){runs+=run(n.textContent,24,false,script);return}
 if(n.nodeName==='IMG'){runs+=await imageRun(n);return}
 if(n.nodeName==='BR'){runs+='<w:r><w:br/></w:r>';return}
 let block=['P','TR','DIV','LI'].includes(n.nodeName);if(block)flush();
 for(let c of n.childNodes)await visit(c,n.nodeName==='SUP'?'superscript':n.nodeName==='SUB'?'subscript':script);
 if(n.nodeName==='TD'||n.nodeName==='TH')runs+='<w:r><w:tab/></w:r>';if(block)flush()
 }
 await visit(el);flush()
 }
 for(let [i,id] of ids.entries()){
 let r=byId.get(id),q=await detail(r);if(!r.full)throw Error('所选题目中有资料不完整的题');
 body+=para('例 '+(i+1)+'　'+('★'.repeat(r.diff)),true,23,60);await write(renderBody(r,q));
 if(teacher){body+=para(q.answer,false,22,160);await write(solutionMedia(q))}
 else body+=para('',false,20,[0,70,170,410,880,1200][r.diff])
 }
 let xml='<w:document xmlns:w="'+ns+'wordprocessingml/2006/main" xmlns:r="'+docNS+'" xmlns:wp="'+draw+'wordprocessingDrawing" xmlns:a="'+draw+'main" xmlns:pic="'+draw+'picture"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1190" w:right="1190" w:top="1120" w:bottom="1120"/></w:sectPr></w:body></w:document>';
 files.push(['word/document.xml',xml],['word/_rels/document.xml.rels','<Relationships xmlns="'+pkgNS+'">'+relations.join('')+'</Relationships>'],['_rels/.rels','<Relationships xmlns="'+pkgNS+'"><Relationship Id="rId1" Type="'+docNS+'/officeDocument" Target="word/document.xml"/></Relationships>'],['[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>']);
 return docZip(files)
}