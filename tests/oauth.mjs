import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('the static build has no backend or third party script dependency',async()=>{
 const html=await readFile('dist/index.html','utf8');
 const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(x=>x[1].split('?')[0]);
 assert.deepEqual(scripts,['core.js','word.js','app.js']);
 assert.match(html,/https:\/\/github\.com\/login/);
 for(const f of [...scripts,'index.html','app.css']){
  const body=await readFile('dist/'+f,'utf8');
  assert.ok(!/netlify|\/access\/|client_secret|github_pat_/i.test(body),f);
 }
});
