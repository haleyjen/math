// Static Pages stays usable without a server. Only the Functions deployment enables OAuth.
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
for(const f of ['word.js','core.js','app.js','app.css','zuoyebang.png'])await copyFile(f,'dist/'+f);
const page=(await readFile('index.html','utf8'))
 .replace('<html lang="zh-CN">','<html lang="zh-CN" data-auth="github">')
 .replace("connect-src 'none'","connect-src 'self'")
 .replace(/<a class="gateway"[^>]*>[^<]+<\/a>/,'<a class="gateway" id="gateway" href="/access/login">用 GitHub 登录</a>')
 .replace(/<p class="direct"[^>]*>.*?<\/p>/,'<p class="direct" id="direct">也可以使用本机文件</p>')
 .replace(/<p id="lead">.*?<\/p>/,'<p id="lead">使用你的 GitHub 账号，授权后自动载入私人题库。</p>');
if(!page.includes('data-auth="github"')||!page.includes('href="/access/login"'))throw Error('Missing login action');
await writeFile('dist/index.html',page);
