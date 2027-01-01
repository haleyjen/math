// GitHub App authorization for a single personal repository. No token is exposed to page scripts.
import {randomBytes,createHash,hkdfSync} from 'node:crypto';
import {EncryptJWT,jwtDecrypt} from 'jose';

const USER='haleyjen', OWNER=365438169, BANK='math-data', REPO=USER+'/'+BANK;
const WEB='https://github.com',API='https://api.github.com';
const nonce=()=>randomBytes(32).toString('base64url');
const cookie=(name,value,ttl)=>'__Host-math-'+name+'='+value+'; Path=/; Max-Age='+ttl+'; Secure; HttpOnly; SameSite=Lax';
const getCookie=(req,name)=>(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-math-'+name+'='))?.split('=')[1]||'';
const headers={'Cache-Control':'private, no-store','Netlify-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'unsafe-inline'; form-action https://github.com"};
function reply(body,status=200,custom={},cookies=[]){
 const h=new Headers({...headers,...custom});
 for(const c of cookies)h.append('Set-Cookie',c);
 return new Response(body,{status,headers:h})
}
const go=(target,cookies)=>reply(null,303,{Location:target},cookies);
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
function screen(title,body,cookies=[]){
 return reply('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>中考数学</title><style>body{font:16px/1.75 system-ui;color:#1a2944;background:#f4f7fa}main{margin:10vh auto;max-width:410px;background:white;padding:32px;border-radius:20px}h1{font-size:24px}p{color:#526583}button,.action{display:block;box-sizing:border-box;border:0;background:#182842;color:white;padding:12px 18px;font:inherit;border-radius:9px;width:100%;text-align:center;text-decoration:none;cursor:pointer}footer{margin-top:22px}a{color:#2454ad}</style><main><small>中考数学　/　私人题库</small><h1>'+esc(title)+'</h1>'+body+'<footer><a href="/">返回题库</a></footer></main></html>',200,{'Content-Type':'text/html; charset=utf-8'},cookies)
}
const fail=()=>screen('登录未完成','<p>请确认当前登录的是题库所有者账号，然后重新授权。本机题目和收藏不受影响。</p><a class="action" href="/access/login">重新登录</a>',[cookie('flow','',0)]);
const locked=()=>reply('Access denied',403,{'Content-Type':'text/plain; charset=utf-8'});
const secretKey=cfg=>new Uint8Array(hkdfSync('sha256',Buffer.from(cfg.secret),Buffer.from(cfg.id),Buffer.from('math-import-v1'),32));
function flow(req,label,state){
 const [kind,value,proof]=getCookie(req,'flow').split('.');
 if(kind!==label||!state||value!==state||!proof||!/^[\w-]{43}$/.test(proof))throw Error('authorization expired');
 return proof
}
function installer(cfg){
 return screen('只选择题库仓库','<p>请在 GitHub 选择 <b>Only select repositories</b>，只勾选 <b>math-data</b>，然后点击 Install。仅需读取权限。</p><a class="action" href="'+WEB+'/apps/'+esc(cfg.slug)+'/installations/new">去 GitHub 选择仓库</a>',[cookie('flow','',0)])
}
function signup(origin){
 const state=nonce();
 const manifest={name:'ExamDesk-'+nonce().slice(0,10).toLowerCase(),url:origin+'/',redirect_url:origin+'/access/registered',callback_urls:[origin+'/access/callback'],setup_url:origin+'/access/installed',description:'个人中考数学选题工具，仅用于读取已选择的私人题库。',public:false,default_events:[],default_permissions:{contents:'read'},hook_attributes:{active:false,url:origin+'/access/ignored'}};
 const form='<form method="post" action="'+WEB+'/settings/apps/new?state='+state+'"><input type="hidden" name="manifest" value="'+esc(JSON.stringify(manifest))+'"><button>在 GitHub 创建私人应用</button></form>';
 return screen('首次连接 GitHub','<p>仅题库主人 '+USER+' 需要配置一次。完成后，其他设备使用同一个 GitHub 账号登录即可。</p><p>下一页保持默认名称，点击 Create GitHub App，再只选择 <b>math-data</b> 仓库。无需复制密钥。</p>'+form,[cookie('flow','setup.'+state+'.'+nonce(),600)])
}
function login(origin,cfg){
 const state=nonce(),proof=nonce(),challenge=createHash('sha256').update(proof).digest('base64url');
 const query=new URLSearchParams({client_id:cfg.id,redirect_uri:origin+'/access/callback',state,code_challenge:challenge,code_challenge_method:'S256',login:USER,allow_signup:'false'});
 return go(WEB+'/login/oauth/authorize?'+query,[cookie('flow','login.'+state+'.'+proof,600)])
}
const userHeaders=(token,accept='application/vnd.github+json')=>({Accept:accept,'User-Agent':'math-private-import','Authorization':'Bearer '+token});
async function requestJson(send,url,options){
 const res=await send(url,{...options,redirect:'error',signal:AbortSignal.timeout(18000)});
 if(!res.ok)throw Error('GitHub request failed');return res.json()
}
export async function handle(req,{origin,store,send=fetch}){
 let u=new URL(req.url),route=u.pathname;
 let dataCall=route==='/access/part'||route==='/access/finish';
 if(!origin||!origin.startsWith('https://')||u.origin!==origin)return locked();
 if(dataCall){
 if(req.method!=='POST'||req.headers.get('origin')!==origin||req.headers.get('x-exam')!=='import')return locked();
 if(route==='/access/finish')return reply(null,204,{},[cookie('session','',0)])
 }else if(req.method!=='GET'||!['/access/login','/access/registered','/access/installed','/access/callback'].includes(route))return locked();
 try{
 const cfg=await store.get('connection',{type:'json'});
 if(cfg&&cfg.origin!==origin)return locked();
 if(route==='/access/login')return cfg?login(origin,cfg):signup(origin);
 const code=u.searchParams.get('code'),state=u.searchParams.get('state');
 if(route==='/access/registered'){
 if(cfg||!code||!/^[a-z0-9_-]{8,160}$/i.test(code))return locked();
 flow(req,'setup',state);
 const app=await requestJson(send,API+'/app-manifests/'+code+'/conversions',{method:'POST',headers:{Accept:'application/vnd.github+json','User-Agent':'math-private-import'}});
 if(app.owner?.id!==OWNER||app.owner?.login?.toLowerCase()!==USER||!app.client_id||!app.client_secret||!/^[A-Za-z0-9_-]+$/.test(app.slug)||app.permissions?.contents!=='read'||Object.values(app.permissions).some(v=>v!=='read'))return locked();
 const conn={origin,id:app.client_id,secret:app.client_secret,slug:app.slug};
 const {modified}=await store.setJSON('connection',conn,{onlyIfNew:true});
 if(!modified)return locked();return installer(conn)
 }
 if(!cfg)return locked();
 if(route==='/access/installed')return login(origin,cfg);
 if(route==='/access/callback'){
 if(!code)return fail();const proof=flow(req,'login',state);
 const result=await requestJson(send,WEB+'/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:cfg.id,client_secret:cfg.secret,code,code_verifier:proof,redirect_uri:origin+'/access/callback'})});
 const token=result.access_token;if(!token||result.error)return fail();
 const account=await requestJson(send,API+'/user',{headers:userHeaders(token)});
 if(account.id!==OWNER||account.login?.toLowerCase()!==USER)return locked();
 const repoRes=await send(API+'/repos/'+REPO,{headers:userHeaders(token),redirect:'error'});
 if([403,404].includes(repoRes.status))return installer(cfg);
 if(!repoRes.ok)return fail();const repo=await repoRes.json();
 if(repo.private!==true||repo.full_name?.toLowerCase()!==REPO||repo.owner?.id!==OWNER)return locked();
 const head=await requestJson(send,API+'/repos/'+REPO+'/git/ref/heads/main',{headers:userHeaders(token)});
 const rev=head?.object?.sha;if(!/^[0-9a-f]{40}$/.test(rev))return fail();
 const ttl=Math.min(1800,Number(result.expires_in)||1800);
 const session=await new EncryptJWT({token,rev}).setProtectedHeader({alg:'dir',enc:'A256GCM'}).setIssuer(origin).setAudience('bank').setSubject(String(OWNER)).setIssuedAt().setExpirationTime(Math.floor(Date.now()/1000)+ttl).encrypt(secretKey(cfg));
 return go(origin+'/#github-import',[cookie('flow','',0),cookie('session',session,ttl)])
 }
 if(route!=='/access/part')return locked();
 const name=u.searchParams.get('file')||'';
 if(!/^(?:manifest\.json|catalog\/[0-9]{2}\.json|data\/[0-9]{3}\.json)$/.test(name))return locked();
 const {payload}=await jwtDecrypt(getCookie(req,'session'),secretKey(cfg),{issuer:origin,audience:'bank',subject:String(OWNER),keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']});
 if(!payload.token||!/^[0-9a-f]{40}$/.test(payload.rev))return locked();
 const source=await send(API+'/repos/'+REPO+'/contents/'+name+'?ref='+payload.rev,{headers:userHeaders(payload.token,'application/vnd.github.raw+json'),signal:AbortSignal.timeout(40000),redirect:'error'});
 if(!source.ok)return reply(null,source.status===401||source.status===403?403:502);
 return reply(source.body,200,{'Content-Type':'application/json; charset=utf-8'})
 }catch{return dataCall?locked():fail()}
}
