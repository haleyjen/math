import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handle} from '../server/github.mjs';
import access from '../netlify/functions/access.mjs';
const origin='https://example.test';
const owner={id:365438169,login:'haleyjen'};
const app={owner,slug:'private-math',client_id:'demo-client',client_secret:'demo-credential',permissions:{contents:'read',metadata:'read'}};
const revision='a'.repeat(40),token='synthetic-user-grant';
function kit(){
 let data=null,viewer=owner,repoPrivate=true,hit=0;
 const store={get:async()=>data,setJSON:async(k,v,o)=>{assert.ok(o.onlyIfNew);assert.equal(data,null);data=v;return {modified:true}}};
 async function send(url,init){
  if(url.includes('app-manifests/'))return Response.json(app);
  if(url.endsWith('/access_token')){
   assert.equal(init.body.get('client_secret'),app.client_secret);assert.equal(init.body.get('code_verifier').length,43);
   return Response.json({access_token:token,expires_in:3000})
  }
  assert.equal(init.headers.Authorization,'Bearer '+token);
  if(url.endsWith('/user'))return Response.json(viewer);
  if(url.endsWith('/haleyjen/math-data'))return Response.json({owner,full_name:'haleyjen/math-data',private:repoPrivate});
  if(url.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:revision}});
  if(url.endsWith('/contents/manifest.json?ref='+revision)){hit++;return Response.json({authorized:true})}
  return new Response(null,{status:404})
 }
 const call=(s,cookie='',post=false,extra={})=>handle(new Request(origin+'/access/'+s,{method:post?'POST':'GET',headers:{cookie,...(post?{origin,'X-Exam':'import'}:{}),...extra}}),{origin,send,store});
 return {call,user:x=>viewer=x,private:x=>repoPrivate=x,hits:()=>hit,conf:()=>data}
}
const cookie=(r,s='flow')=>r.headers.getSetCookie().find(x=>x.startsWith('__Host-math-'+s+'=')).split(';')[0];
async function setup(k){
 let r=await k.call('login'),c=cookie(r),page=await r.text(),state=page.match(/new\?state=([\w-]+)/)[1];
 assert.ok(page.includes('math-data'));assert.ok(!page.includes(app.client_secret));
 assert.equal((await k.call('registered?state=bad&code=fixture123',c)).status,200);
 assert.equal(k.conf(),null);
 r=await k.call('registered?state='+state+'&code=fixture123',c);assert.ok((await r.text()).includes('/installations/new'));
 assert.equal(k.conf().id,app.client_id);assert.equal(k.conf().pem,undefined)
}
async function login(k){
 let r=await k.call('login'),href=new URL(r.headers.get('location')),c=cookie(r);
 assert.equal(href.origin,'https://github.com');assert.equal(href.searchParams.get('code_challenge_method'),'S256');
 assert.ok(!href.href.includes(app.client_secret));return k.call('callback?code=login1234&state='+href.searchParams.get('state'),c)
}
test('server only and no exposed keys',async()=>{
 const page=await readFile('dist/index.html','utf8');assert.ok(page.includes('/access/login'));assert.ok(!page.includes('client_secret'));
 globalThis.Netlify={env:{get:()=>origin}};
 assert.equal((await access(new Request(origin+'/access/login'),{deploy:{context:'deploy-preview'}})).status,403)
});
test('restricted OAuth and authenticated archive read',async()=>{
 let k=kit();await setup(k);let r=await login(k);assert.equal(r.headers.get('location'),origin+'/#github-import');
 const c=cookie(r,'session');assert.ok(!c.includes(token));assert.ok(r.headers.get('set-cookie').includes('HttpOnly'));
 let s=await k.call('part?file=manifest.json',c,true);assert.equal(s.status,200);assert.ok(s.headers.get('cache-control').includes('no-store'));assert.ok((await s.json()).authorized);
 for(let path of ['../private','data/12.json','README.md','config.json','data/003.json?ref=abc'])assert.equal((await k.call('part?file='+encodeURIComponent(path),c,true)).status,403);
 assert.equal((await k.call('part?file=manifest.json',c,true,{origin:'https://else.test'})).status,403);
 assert.equal((await k.call('part?file=manifest.json',c)).status,403);
 assert.equal((await k.call('part?file=manifest.json','',true)).status,403);
 assert.equal((await k.call('part?file=manifest.json',c+'invalid',true)).status,403);
 assert.equal(k.hits(),1);assert.ok((await k.call('finish',c,true)).headers.get('set-cookie').includes('Max-Age=0'))
});
test('wrong account, public repo and incorrect state all fail closed',async()=>{
 let k=kit();await setup(k);k.user({...owner,id:123});assert.equal((await login(k)).status,403);
 k.user(owner);k.private(false);assert.equal((await login(k)).status,403);
 let r=await k.call('callback?code=bogus&state=bad');assert.ok(!r.headers.get('location'));assert.ok(!r.headers.get('set-cookie').includes('session='));assert.equal(k.hits(),0)
});
