import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from '../auth/bridge.mjs'
test('GitHub application exchange accepts only the expected owner, origin and permissions',async t=>{
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync(new URL('../auth/schema.sql',import.meta.url),'utf8'))
 const env={DB:{prepare(sql){
  const stmt=db.prepare(sql)
  return {first:()=>stmt.get(),bind:(...values)=>({run:()=>({meta:stmt.run(...values)})})}
 }},WRAP_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64')}
 const page='https://haleyjen.github.io/math/',origin=new URL(page).origin
 const request=(path,value={},site=origin)=>worker.fetch(new Request('https://example.test/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:site},body:JSON.stringify(value)}),env)
 const secret='unit-test-application-'+'z'.repeat(20),client='fixtureForTests42'
 const code='sampleAppCode21',verifier='z'.repeat(43),owner=365438169
 const token='ghu_'+'a'.repeat(32),rotation='ghr_'+'b'.repeat(32)
 let githubUser=0,wrongScope=true,userOK=false,calls=0
 const saved=globalThis.fetch
 t.after(()=>{globalThis.fetch=saved;db.close()})
 globalThis.fetch=async(url,opts)=>{
  calls++
  assert.equal(opts.redirect,'error')
  if(url==='https://api.github.com/app-manifests/'+code+'/conversions'){
   return Response.json({owner:{id:githubUser},external_url:page,permissions:wrongScope?{contents:'write',issues:'write'}:{contents:'write',metadata:'read'},slug:'only-math',client_id:client,client_secret:secret,pem:'ignored'})
  }
  if(url==='https://api.github.com/user'){
   assert.equal(opts.headers.Authorization,'Bearer '+token)
   return Response.json({id:userOK?owner:0})
  }
  assert.equal(url,'https://github.com/login/oauth/access_token')
  const x=JSON.parse(opts.body)
  assert.equal(x.client_id,client);assert.equal(x.client_secret,secret)
  if(x.refresh_token){assert.equal(x.refresh_token,rotation);assert.equal(x.grant_type,'refresh_token')}
  else{assert.equal(x.repository_id,1520661552);assert.equal(x.redirect_uri,page);assert.equal(x.code_verifier,verifier)}
  return Response.json({access_token:token,refresh_token:rotation,expires_in:28800})
 }
 assert.equal((await request('register',{code},'https://other.example')).status,403)
 assert.equal((await request('register',{code:'../path'})).status,400)
 assert.equal(calls,0)
 assert.deepEqual(await (await request('config')).json(),{setup:true})
 assert.equal((await request('register',{code})).status,403)
 githubUser=owner
 assert.equal((await request('register',{code})).status,403)
 wrongScope=false
 const expected={client,slug:'only-math'}
 assert.deepEqual(await (await request('register',{code})).json(),expected)
 assert.equal((await request('register',{code})).status,409)
 assert.deepEqual(await (await request('config')).json(),expected)
 const check=()=>JSON.stringify(db.prepare('SELECT * FROM math_registration').all())
 assert.ok(!check().includes(secret))
 assert.equal((await request('exchange',{client,code})).status,400)
 assert.equal((await request('exchange',{client,code,verifier})).status,403)
 userOK=true
 const ok=await request('exchange',{client,code,verifier})
 assert.equal(ok.headers.get('cache-control'),'no-store')
 assert.equal(ok.headers.get('access-control-allow-origin'),origin)
 assert.deepEqual(await ok.json(),{access:token,refresh:rotation,seconds:28800})
 assert.equal((await request('renew',{client,refresh:rotation})).status,200)
 assert.ok(!check().includes(token)&&!check().includes(rotation))
})
