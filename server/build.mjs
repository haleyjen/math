import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
for(const f of ['index.html','word.js','core.js','app.js','cloud.js','app.css','zuoyebang.png'])await copyFile(f,'dist/'+f);
