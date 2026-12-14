import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {root} from '../tools/build.mjs';
import {prepareRedirects} from '../tools/routes.mjs';
import {englishPages} from '../tools/english.mjs';
test('redirect chains flatten and invalid destinations and cycles are rejected',()=>{
 assert.deepEqual(prepareRedirects({'/oud.html':'/tussen/','/tussen/':'/nieuw/'}),{'/oud/':'/nieuw/','/tussen/':'/nieuw/'});
 assert.deepEqual(prepareRedirects({'/en/contact-us':'/en/contact/'}),{'/en/contact-us/':'/en/contact/'});
 for(const bad of ['//evil.example/','/../secret','/en/../../secret','/en/contact?x=1'])assert.throws(()=>prepareRedirects({'/old/':bad}));
 for(const input of [{'/a/':'/a/'},{'/a/':'/b/','/b/':'/a/'},{'/a/':'https://other.example/'}])assert.throws(()=>prepareRedirects(input));
});
test('sitemap matches indexable content and canonical/social URLs',()=>{
 const dir=path.join(root,'content');const site=JSON.parse(fs.readFileSync(path.join(dir,'site.json'),'utf8'));
 const sitemap=fs.readFileSync(path.join(root,'public/sitemap.xml'),'utf8');const expected=[];
 for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.json')&&!['site.json','redirects.json'].includes(f))){
  const p=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));const slug=file.slice(0,-5);const url=site.domain+(slug==='index'?'/':`/${slug}/`);
  const html=fs.readFileSync(path.join(root,'public',slug+'.html'),'utf8');
  assert.ok(html.includes(`rel="canonical" href="${url}"`));assert.ok(html.includes(`property="og:url" content="${url}"`));
  assert.match(html,/<meta name="twitter:image"/);
  if(!['hidden','draft'].includes(p.type))expected.push(url);
 }
 const languageRoutes=JSON.parse(fs.readFileSync(path.join(root,'tools/language-routes.json'),'utf8'));
 for(const lang of ['en','de'])for(const [slug,route] of Object.entries(languageRoutes[lang])){const p=JSON.parse(fs.readFileSync(path.join(dir,slug+'.json'),'utf8'));if(!['hidden','draft'].includes(p.type))expected.push(site.domain+route);}
 const actual=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);assert.deepEqual(actual.sort(),expected.sort());
 assert.ok(fs.readFileSync(path.join(root,'public/robots.txt'),'utf8').includes('Sitemap: '+site.domain+'/sitemap.xml'));
});

test('editorial dates are optional and agree with Article and sitemap',()=>{
 const dir=path.join(root,'content');const sitemap=fs.readFileSync(path.join(root,'public/sitemap.xml'),'utf8');
 for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.json')&&!['site.json','redirects.json'].includes(f))){
  const p=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));const html=fs.readFileSync(path.join(root,'public',file.replace('.json','.html')),'utf8');
  const schemas=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  if(p.type==='article'){const article=schemas.find(s=>s['@type']==='Article');assert.equal(article.dateModified,p.lastModified);assert.equal(article.datePublished,p.datePublished);}
  if(p.lastModified&&!['hidden','draft'].includes(p.type))assert.ok(sitemap.includes(`<lastmod>${p.lastModified}</lastmod>`));
 }
});

test('translated structured data follows visible headings and editorial dates',()=>{
 const routes=JSON.parse(fs.readFileSync(path.join(root,'tools/language-routes.json'),'utf8'));
 const sitemap=fs.readFileSync(path.join(root,'public/sitemap.xml'),'utf8');
 for(const lang of ['en','de']){
  const data=JSON.parse(fs.readFileSync(path.join(root,'content/translations',lang+'.json'),'utf8'));
  const updates=JSON.parse(fs.readFileSync(path.join(root,'content/translations/editorial-updates.json'),'utf8'))[lang]||{};
  for(const [slug,route] of Object.entries(routes[lang])){
   const html=fs.readFileSync(path.join(root,'public',route.slice(1,-1).replaceAll('/','--')+'.html'),'utf8');
   const schemas=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
   const service=schemas.find(s=>s['@type']==='Service');
   if(service)assert.equal(service.name,html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1],route);
   const article=schemas.find(s=>s['@type']==='Article');
   if(!article)continue;
   assert.equal(article.headline,html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1],route);
   const modified=updates[slug]?.lastModified||data.lastModified?.[slug];
   if(modified){
    assert.equal(article.dateModified,modified,route);
    assert.ok(sitemap.includes(`<loc>https://www.oktlogisticholland.com${route}</loc><lastmod>${modified}</lastmod>`));
   }
  }
 }
});

test('service update dates match the published language version',()=>{
 const routes=JSON.parse(fs.readFileSync(path.join(root,'tools/language-routes.json'),'utf8'));
 for(const slug of ['koeltransport','geconditioneerd-transport']){
  const content=JSON.parse(fs.readFileSync(path.join(root,'content',slug+'.json'),'utf8'));
  const nl=fs.readFileSync(path.join(root,'public',slug+'.html'),'utf8');
  const graph=JSON.parse(nl.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(graph.find(s=>s['@type']==='WebPage').dateModified,content.lastModified);
  assert.ok(nl.includes(`<time datetime="${content.lastModified}">`));
  for(const lang of ['en','de']){
   const data=JSON.parse(fs.readFileSync(path.join(root,'content/translations',lang+'.json'),'utf8'));
   const updates=JSON.parse(fs.readFileSync(path.join(root,'content/translations/editorial-updates.json'),'utf8'))[lang]||{};
   const translated=fs.readFileSync(path.join(root,'public',routes[lang][slug].slice(1,-1).replaceAll('/','--')+'.html'),'utf8');
   const schemas=JSON.parse(translated.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
   assert.equal(schemas.find(s=>s['@type']==='WebPage').dateModified,updates[slug]?.lastModified||data.lastModified?.[slug]);
  }
 }
});

test('footer service links do not alter the product comparison',()=>{
 const html=fs.readFileSync(path.join(root,'public/geconditioneerd-transport.html'),'utf8');
 const table=html.match(/<table>[\s\S]*?<\/table>/)[0];
 assert.match(table,/href="\/koeltransport\/"/);
 assert.match(table,/href="\/vriestransport\/"/);
 assert.doesNotMatch(table,/koeltransport-brabant/);
 assert.match(html.match(/<footer[\s\S]*?<\/footer>/)[0],/href="\/koeltransport-brabant\/"/);
});
