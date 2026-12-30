import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {root} from '../tools/build.mjs';
import '../tools/build-vercel.mjs';
test('Vercel artifact serves routes without building or writing at runtime',async()=>{
 const output=path.join(root,'.vercel/output');
 const fn=path.join(output,'functions/site.func');
 assert.ok(!fs.existsSync(path.join(fn,'tools/editor.mjs')));
 assert.ok(!fs.existsSync(path.join(fn,'.env')));
 assert.ok(!fs.existsSync(path.join(output,'static/content')));
 assert.ok(fs.existsSync(path.join(output,'static/assets')));
 const termsPdf=fs.readFileSync(path.join(output,'static/assets/okt-algemene-voorwaarden-2026-12-02.pdf'));
 assert.equal(termsPdf.subarray(0,5).toString(),'%PDF-');
 assert.equal(termsPdf.length,106407);
 // The artifact test must not inherit live mail credentials from the Vercel build.
 const mailKeys=['RESEND_API_KEY','MAIL_FROM','PRIVACY_READY','FORM_TOKEN_SECRET','PUBLIC_ORIGIN','SITE_ORIGIN'];
 const savedMailEnv=Object.fromEntries(mailKeys.map(k=>[k,process.env[k]]));
 for(const key of mailKeys)delete process.env[key];
 const {default:handler}=await import(pathToFileURL(path.join(fn,'entry.mjs')));
 const server=http.createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 try{
  for(const route of ['/','/contact/','/koeltransport-duitsland/','/sitemap.xml'])assert.equal((await fetch(base+route)).status,200);
  for(const [route,page] of [['/algemene-voorwaarden/',7],['/en/terms-and-conditions/',4],['/de/geschaeftsbedingungen/',1]]){
   const response=await fetch(base+route);assert.equal(response.status,200);
   const html=await response.text();assert.ok(html.includes('href="/assets/okt-algemene-voorwaarden-2026-12-02.pdf#page='+page+'"'),route);
   assert.ok(html.includes('href="/assets/okt-algemene-voorwaarden-2026-12-02.pdf" download'),route);
  }
  const redirect=await fetch(base+'/diepvriestransport.html?q=test',{redirect:'manual'});assert.equal(redirect.status,301);assert.equal(redirect.headers.get('location'),'/vriestransport/?q=test');
  const config=JSON.parse(fs.readFileSync(path.join(output,'config.json'),'utf8'));
  for(const [from,to] of Object.entries(JSON.parse(fs.readFileSync(path.join(root,'content/redirects.json'),'utf8')))){
   for(const suffix of ['', '/']){
    const old=from.replace(/\/$/,'')+suffix;
    const rule=config.routes.find(r=>r.status===308&&new RegExp(r.src).test(old));
    assert.equal(rule?.headers.Location,to);
    const res=await fetch(base+old,{redirect:'manual'});assert.equal(res.status,301);assert.equal(res.headers.get('location'),to);
   }
   assert.equal((await fetch(base+to)).status,200);
  }
  for(const route of ['/unknown/','/content/site.json','/.env','/tools/editor.html'])assert.equal((await fetch(base+route)).status,404);
  assert.equal((await fetch(base+'/api/config').then(r=>r.json())).emailReady,false);
 }finally{await new Promise(r=>server.close(r));for(const key of mailKeys){if(savedMailEnv[key]===undefined)delete process.env[key];else process.env[key]=savedMailEnv[key];}}
});
