import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('the static build has no backend or third party script dependency',async()=>{
 const html=await readFile('dist/index.html','utf8');
 const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(x=>x[1].split('?')[0]);
 assert.deepEqual(scripts,['core.js','word.js','cloud.js','app.js']);
 assert.match(html,/https:\/\/github\.com\/login/);
 assert.match(html,/connect-src https:\/\/api\.github\.com;/);
 assert.doesNotMatch(html,/unsafe-eval/);
 assert.match(html,/<input type="password" id="cloudKey"[^>]+>/);
 assert.doesNotMatch(html,/<input [^>]*id="cloudKey"[^>]*value=/);
 for(const f of [...scripts,'index.html','app.css']){
  const body=await readFile('dist/'+f,'utf8');
  assert.ok(!/netlify|\/access\/|client_secret|github_pat_[a-z0-9_]+|gh[pousr]_[a-z0-9]{16,}/i.test(body),f);
 }
});
