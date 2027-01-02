// Only GitHub App credential exchange. This service has no repository-data endpoints.
const page='https://haleyjen.github.io/math/', origin=new URL(page).origin
const owner=365438169, repository=1520661552
const enc=new TextEncoder(), decode=new TextDecoder()
const policy={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",'Vary':'Origin'}
const cors={...policy,'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}
const reply=(data,status=200)=>Response.json(data,{status,headers:cors})
const fail=(reason,status=400)=>reply({reason},status)
const base64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)))
const bytes=s=>Uint8Array.from(atob(s),v=>v.charCodeAt(0))
const validCode=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{10,128}$/.test(s)
const validVerifier=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{43,128}$/.test(s)
const userToken=t=>typeof t==='string'&&/^ghu_[a-zA-Z0-9_]{20,512}$/.test(t)
const renewal=t=>typeof t==='string'&&/^ghr_[a-zA-Z0-9_]{20,512}$/.test(t)
const tokenUrl='https://github.com/login/oauth/access_token'
async function secretKey(env){
 return crypto.subtle.importKey('raw',bytes(env.WRAP_KEY),'AES-GCM',false,['encrypt','decrypt'])
}
function options(client,iv){
 return {name:'AES-GCM',iv,additionalData:enc.encode('haleyjen/math-data:'+client)}
}
async function github(url,method='GET',body=undefined,token=undefined){
 const headers={Accept:'application/json','User-Agent':'Math-Pages-GitHub-App'}
 if(body)headers['Content-Type']='application/json'
 if(token)headers.Authorization='Bearer '+token
 const res=await fetch(url,{headers,method,body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(16000)})
 if(!res.ok)return null
 return res.json()
}
async function run(request,env){
 const url=new URL(request.url)
 if(request.method==='GET'&&url.pathname==='/health'){
  await env.DB.prepare('SELECT id FROM math_registration WHERE id=1').first()
  await secretKey(env)
  return Response.json({ready:true},{headers:policy})
 }
 if(request.method==='GET'&&url.pathname==='/')return new Response(null,{status:302,headers:{...policy,Location:page}})
 if(request.headers.get('Origin')!==origin)return new Response(null,{status:403,headers:policy})
 if(!['/config','/register','/exchange','/renew'].includes(url.pathname)||url.search)return fail('route',404)
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
 if(request.method!=='POST'||request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return fail('format')
 if(Number(request.headers.get('Content-Length'))>2048)return fail('size',413)
 const body=await request.text()
 if(body.length>2048)return fail('size',413)
 let input
 try{input=JSON.parse(body)}catch{return fail('format')}
 if(!input||typeof input!=='object'||Array.isArray(input))return fail('format')
 const record=await env.DB.prepare('SELECT client,slug,iv,wrapped FROM math_registration WHERE id=1').first()
 if(url.pathname==='/config')return reply(record?{client:record.client,slug:record.slug}:{setup:true})
 if(url.pathname==='/register'){
  if(record)return fail('exists',409)
  if(!validCode(input.code))return fail('code')
  const info=await github('https://api.github.com/app-manifests/'+input.code+'/conversions','POST')
  if(!info)return fail('manifest',401)
  if(info.owner?.id!==owner||info.external_url!==page||info.permissions?.contents!=='write'||Object.keys(info.permissions).some(p=>!['contents','metadata'].includes(p))||info.public===true)return fail('owner',403)
  const {client_id:client,slug,client_secret:secret}=info
  if(!/^[a-z0-9-]{2,100}$/.test(slug)||!validCode(client)||typeof secret!=='string'||secret.length<20)return fail('manifest')
  // GitHub may also return a signing key and a webhook secret. Neither is used or persisted.
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const wrapped=await crypto.subtle.encrypt(options(client,iv),await secretKey(env),enc.encode(secret))
  const result=await env.DB.prepare('INSERT OR IGNORE INTO math_registration(id,client,slug,iv,wrapped) VALUES(1,?,?,?,?)').bind(client,slug,base64(iv),base64(wrapped)).run()
  return result.meta.changes===1?reply({client,slug}):fail('exists',409)
 }
 if(!record||input.client!==record.client)return fail('config',409)
 const renew=url.pathname==='/renew'
 if(renew?!renewal(input.refresh):!validCode(input.code)||!validVerifier(input.verifier))return fail('format')
 const secret=decode.decode(await crypto.subtle.decrypt(options(record.client,bytes(record.iv)),await secretKey(env),bytes(record.wrapped)))
 const fields=renew?{grant_type:'refresh_token',refresh_token:input.refresh}:{code:input.code,code_verifier:input.verifier,redirect_uri:page,repository_id:repository}
 const grant=await github(tokenUrl,'POST',{client_id:record.client,client_secret:secret,...fields})
 if(!userToken(grant?.access_token)||grant.refresh_token&&!renewal(grant.refresh_token))return fail('expired',401)
 // Never store access or refresh tokens. Check owner on initial authorization.
 if(!renew&&(await github('https://api.github.com/user','GET',undefined,grant.access_token))?.id!==owner)return fail('owner',403)
 return reply({access:grant.access_token,refresh:grant.refresh_token||'',seconds:Number(grant.expires_in)||0})
}
export default {async fetch(req,env){try{return await run(req,env)}catch{return fail('unavailable',503)}}}
