import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {cleanTags,computedTags,filterRows,paginateRows} from '../public/assets/gallery_logic.js';
import {buildProfileColorCounts,buildProfileTagOptions,canRenderLiveCard,filterProfiles,indexProfile,isGifPath,normalizeHex,profileColors,resolveAvatarSrc,resolveStageMode} from '../public/assets/profiles_ui.js';
import {generateSeo} from './build-site.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFile(path.join(root,file),'utf8');
const catalogue=JSON.parse(await read('public/data/catalogue.json'));
assert.equal(catalogue.brand,'ScarletPic');
const totalImages=catalogue.count;
assert.ok(Number.isInteger(totalImages)&&totalImages>0);
assert.equal(catalogue.images.length,totalImages);
assert.equal(new Set(catalogue.images.map(row=>row.id)).size,totalImages);
assert.deepEqual(new Set(catalogue.images.map(row=>row.post)),new Set(Object.keys(catalogue.posts)));
for(const [field,totals] of [['color',catalogue.colors],['palette',catalogue.palettes]]){
  const actual={};
  for(const row of catalogue.images)actual[row[field]]=(actual[row[field]]||0)+1;
  assert.deepEqual(actual,totals);
}
const rows=catalogue.images.map(row=>{
  const tags=new Set([...(catalogue.posts[row.post]?.tags||[]),...computedTags(row)]);
  return {...row,tags,search:`${row.name} ${row.id} ${[...tags].join(' ')}`.toLowerCase().replaceAll('_',' ')};
});
const base={view:'all',query:'',color:'',palette:'',tag:'',sort:'discover',seed:17};
const discover=filterRows(rows,base);
assert.deepEqual(discover.map(row=>row.id),filterRows(rows,base).map(row=>row.id));
assert.notDeepEqual(discover.map(row=>row.id),filterRows(rows,{...base,seed:33}).map(row=>row.id));
const blueMulti=filterRows(rows,{...base,color:'blue',palette:'multicolor'});
assert.ok(blueMulti.length>0);
assert.ok(blueMulti.every(row=>row.color==='blue'&&row.palette==='multicolor'));
const searchMatches=filterRows(rows,{...base,query:'blue multicolor'});
assert.deepEqual(new Set(searchMatches.map(row=>row.id)),new Set(rows.filter(row=>row.search.includes('blue')&&row.search.includes('multicolor')).map(row=>row.id)));
const animeCaptionTagImages=filterRows(rows,{...base,tag:'anime'}).length;
assert.ok(animeCaptionTagImages>0);
const saved=new Set([rows[0].id,rows[100].id]);
assert.equal(filterRows(rows,{...base,view:'saved'},saved).length,2);
assert.equal(filterRows(rows,{...base,view:'saved'},new Set()).length,0);
assert.deepEqual(cleanTags([' Blue sky ','blue_sky',null,7,'',' ANIME ']),['blue_sky','anime']);
for(const size of [48,96,192]){
  const expected=Math.ceil(rows.length/size),ids=[];
  for(let page=1;page<=expected;page++){
    const result=paginateRows(discover,page,size);
    assert.equal(result.pageCount,expected);
    assert.equal(result.start,(page-1)*size);
    assert.equal(result.end,Math.min(page*size,rows.length));
    ids.push(...result.items.map(row=>row.id));
  }
  assert.deepEqual(ids,discover.map(row=>row.id));
}
const pages=Math.ceil(totalImages/96),lastPageImages=totalImages-(pages-1)*96;
assert.equal(paginateRows(rows,pages).items.length,lastPageImages);
assert.equal(paginateRows(rows,Number.MAX_SAFE_INTEGER).page,pages);
assert.equal(paginateRows(Array.from({length:97},(_,i)=>i),3,48).items[0],96);
assert.equal(paginateRows(rows,-3).page,1);
assert.equal(paginateRows(rows,'bad',12).pageSize,96);
assert.equal(paginateRows([],9).page,1);
assert.equal(paginateRows([],9).items.length,0);

const seo=generateSeo(catalogue,'https://scarletpic.example');
assert.equal(seo.pageCount,pages);
assert.equal((seo.sitemap.match(/<url>/g)||[]).length,pages);
assert.equal((seo.sitemap.match(/<image:loc>/g)||[]).length,totalImages);
assert.ok(seo.robots.includes('Sitemap: https://scarletpic.example/sitemap.xml'));
const imageIds=[...seo.sitemap.matchAll(/<image:loc>https:\/\/scarletpic\.example\/media\/images\/([^<]+)\.webp<\/image:loc>/g)].map(match=>match[1]);
assert.deepEqual(imageIds,discover.map(row=>row.id));
assert.ok(seo.sitemap.includes(`<loc>https://scarletpic.example/?page=${pages}</loc>`));
assert.equal(generateSeo(catalogue,'').pageCount,0);
assert.ok(!generateSeo(catalogue,'').sitemap.includes('<url>'));
for(const invalid of ['file:///tmp','https://name:password@example.com','https://example.com/path','https://example.com/?q=1'])assert.throws(()=>generateSeo(catalogue,invalid));

let mediaBytes=0,mediaFiles=0;
for(const directory of ['thumbs','images']){
  const mediaDir=path.join(root,'public/media',directory);
  assert.equal((await fs.readdir(mediaDir)).length,totalImages);
  // Limit filesystem concurrency to keep the check usable on slower disks.
  for(let start=0;start<rows.length;start+=64){
    const results=await Promise.all(rows.slice(start,start+64).map(row=>fs.stat(path.join(mediaDir,row.id+'.webp'))));
    for(const stat of results){assert.ok(stat.isFile()&&stat.size>12);mediaBytes+=stat.size;mediaFiles++;}
  }
}
const html=await read('public/index.html'),app=await read('public/assets/app.js'),profilesUi=await read('public/assets/profiles_ui.js');
const css=await read('public/assets/style.css'),config=await read('netlify.toml');
const served=[html,app,profilesUi,css,await read('public/data/catalogue.json'),await read('public/404.html')].join('\n');
assert.ok(html.includes('<title>ScarletPic'));
assert.ok(!/tiktok|imqualtz|source-credit|viewer-source/i.test(served));
assert.ok(!/<img\b[^>]*\bsrc\s*=/i.test(html));
assert.ok(/rootMargin:'0px',threshold:\.01/.test(app));
assert.ok(app.includes('while(activeLoads<4&&queue.length)'));
assert.ok(app.includes("button.dataset.visible!=='true'"));
assert.ok(!/\[\[redirects\]\]|http-equiv=["']refresh|location\.(assign|replace)\(/i.test(config+'\n'+served));
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
assert.equal(ids.length,new Set(ids).size);
const idSet=new Set(ids);
for(const match of app.matchAll(/\$\('#([\w-]+)'\)/g))assert.ok(idSet.has(match[1]),`Missing static element #${match[1]}`);
for(const match of profilesUi.matchAll(/\$\('#([\w-]+)'\)/g))assert.ok(idSet.has(match[1]),`Missing static profile viewer element #${match[1]}`);
for(const match of html.matchAll(/(?:href|src)="([^"#]+)"/g)){
  const value=match[1].split('#')[0];
  if(!value||value==='./'||/^(https?:|data:)/.test(value))continue;
  await fs.access(path.join(root,'public',value));
}
for(const file of ['rules.txt','robots.txt','sitemap.xml','404.html','_headers'])await fs.access(path.join(root,'public',file));
const ai=JSON.parse(await read('public/data/ai-tags.json'));
assert.equal(typeof ai.images,'object');
const knownIds=new Set(rows.map(row=>row.id));
let aiPredictions=0;
const distinctAiTags=new Set();
for(const [id,tags] of Object.entries(ai.images)){
  assert.ok(knownIds.has(id),`Unknown AI image ID: ${id}`);
  assert.ok(Array.isArray(tags));
  assert.equal(tags.length,new Set(tags.map(item=>item.tag)).size,`Duplicate AI tag on ${id}`);
  for(let i=0;i<tags.length;i++){
    const item=tags[i];
    assert.equal(typeof item.tag,'string');assert.ok(item.tag.length>0);
    assert.ok(['general','character'].includes(item.category));
    assert.ok(Number.isFinite(item.score)&&item.score>=0&&item.score<=1);
    const threshold=item.category==='character'?ai.parameters?.character_threshold:ai.parameters?.threshold;
    if(threshold!==undefined)assert.ok(item.score+0.00005>=threshold);
    if(i)assert.ok(tags[i-1].score>=item.score);
    aiPredictions++;distinctAiTags.add(item.tag);
  }
}
const aiCoverage=Object.keys(ai.images).length;
if(process.argv.includes('--require-complete-ai'))assert.equal(aiCoverage,rows.length,'AI coverage must include every image');
const aiRows=rows.map(row=>{
  const tags=new Set([...row.tags,...(ai.images[row.id]||[]).map(item=>item.tag)]);
  return {...row,tags,search:`${row.name} ${row.id} ${[...tags].join(' ')}`.toLowerCase().replaceAll('_',' ')};
});
const aiSearchResults={};
if(ai.images['7284274130143186222-03']?.some(item=>item.tag==='glasses')){
  for(const query of ['glasses','black hair glasses','squirtle','sonic the hedgehog']){
    const matches=filterRows(aiRows,{...base,query});assert.ok(matches.length>0,query);
    aiSearchResults[query]=matches.length;
  }
}
// Ready Profiles pure logic unit checks + optional data validation when profiles.json exists.
assert.equal(normalizeHex('#abc'),'#AABBCC');
assert.equal(normalizeHex('292829'),'#292829');
assert.equal(normalizeHex('invalid','#112233'),'#112233');
assert.deepEqual(profileColors({colors:['#292829','#d0ccce'],color:'black'}),['#292829','#D0CCCE']);
assert.equal(isGifPath('media/profiles/x/pfp.gif?retry=1'),true);
assert.equal(isGifPath('media/profiles/x/pfp.webp'),false);
const mockSources={yudzuruhub:{label:'Yudzuru',url:'https://t.me/yudzuruhub',count:1},dscrdprfl:{label:'Discord Profile',url:'https://t.me/dscrdprfl',count:1}};
const mockProfiles=[
  indexProfile({id:'yudzuruhub-294',source:'yudzuruhub',number:'294',name:'Profile #294',postUrl:'https://t.me/yudzuruhub/294',date:'2026-12-01T00:00:00Z',hasKit:true,animated:false,matching:false,preview:'media/profiles/a/preview.webp',thumb:'media/profiles/a/thumb.webp',pfp:'media/profiles/a/pfp.webp',banner:'media/profiles/a/banner.webp',colors:['#292829','#D0CCCE'],colorsSource:'caption',color:'black',palette:'monochrome',paletteColors:['black','gray'],tags:['solo','static'],brightness:0.25},{'yudzuruhub-294':[{tag:'1girl',score:0.95,category:'general'}]},mockSources),
  indexProfile({id:'dscrdprfl-10',source:'dscrdprfl',number:'10',name:'Profile #10',postUrl:'https://t.me/dscrdprfl/10',date:'2026-12-10T00:00:00Z',hasKit:false,animated:true,matching:true,preview:'media/profiles/b/preview.webp',thumb:'media/profiles/b/thumb.webp',pfp:null,banner:null,colors:['#5577CC','#EEAAFF'],colorsSource:'extracted',color:'blue',palette:'multicolor',paletteColors:['blue','pink'],tags:['valorant'],brightness:0.65},{},mockSources)
];
assert.equal(filterProfiles(mockProfiles,{query:'',color:'',tag:'',kit:'',source:'',sort:'featured',seed:17})[0].id,'yudzuruhub-294');
assert.equal(filterProfiles(mockProfiles,{query:'',color:'',tag:'',kit:'',source:'',sort:'newest',seed:17})[0].id,'dscrdprfl-10');
assert.equal(filterProfiles(mockProfiles,{query:'',color:'',tag:'',kit:'full',source:'',sort:'featured',seed:17}).length,1);
assert.equal(filterProfiles(mockProfiles,{query:'',color:'',tag:'',kit:'preview',source:'',sort:'featured',seed:17}).length,1);
assert.equal(filterProfiles(mockProfiles,{query:'#292829 1girl',color:'black',tag:'1girl',kit:'',source:'yudzuruhub',sort:'featured',seed:17}).length,1);
assert.equal(filterProfiles(mockProfiles,{query:'',color:'',tag:'matching',kit:'',source:'',sort:'featured',seed:17},new Set(['dscrdprfl-10']),true).length,1);
assert.ok(buildProfileTagOptions(mockProfiles).some(opt=>opt.value==='1girl'&&opt.count===1));
assert.deepEqual(buildProfileColorCounts(mockProfiles),{black:1,blue:1});
assert.equal(canRenderLiveCard(mockProfiles[0]),true);
assert.equal(canRenderLiveCard(mockProfiles[1]),false);
assert.equal(resolveAvatarSrc(mockProfiles[0],false),'media/profiles/a/pfp.webp');
assert.equal(resolveAvatarSrc(mockProfiles[1],false),'');
assert.equal(resolveAvatarSrc(mockProfiles[1],true),'');
assert.equal(resolveStageMode(mockProfiles[0],'split',1440),'split');
assert.equal(resolveStageMode(mockProfiles[0],'split',390),'live');
assert.equal(resolveStageMode(mockProfiles[1],'split',1440),'mockup');
assert.equal(resolveStageMode(mockProfiles[1],'live',1440),'mockup');
assert.equal(resolveStageMode(mockProfiles[1],'live',390),'mockup');
const mockPartial=indexProfile({id:'partial-1',source:'yudzuruhub',number:'1',name:'Partial #1',postUrl:'',date:'2026-12-01T00:00:00Z',hasKit:false,animated:false,matching:false,preview:'media/profiles/c/preview.webp',thumb:'media/profiles/c/thumb.webp',pfp:'media/profiles/c/pfp.webp',banner:null,colors:['#112233','#445566'],colorsSource:'extracted',color:'blue',palette:'limited',paletteColors:['blue'],tags:['solo','static'],brightness:0.3},{},mockSources);
assert.equal(canRenderLiveCard(mockPartial),true);
assert.equal(resolveAvatarSrc(mockPartial,false),'media/profiles/c/pfp.webp');
assert.equal(resolveStageMode(mockPartial,'split',1440),'split');
assert.equal(resolveStageMode(mockPartial,'split',390),'live');

let readyProfilesSummary={present:false,count:0,fullKits:0,aiTagged:0};
try{
  const rawProfiles=await read('public/data/profiles.json');
  assert.ok(!/tiktok|imqualtz|source-credit|viewer-source/i.test(rawProfiles),'Banned term in profiles.json');
  const pdata=JSON.parse(rawProfiles);
  assert.equal(pdata.brand,'ScarletPic');
  assert.ok(Array.isArray(pdata.profiles));
  assert.equal(pdata.profiles.length,pdata.count);
  assert.equal(new Set(pdata.profiles.map(p=>p.id)).size,pdata.count,'Duplicate profile ID');
  let fullKits=0;
  for(const p of pdata.profiles){
    if(p.hasKit)fullKits++;
    for(const field of ['pfp','banner','pfp2','banner2']){
      if(p[field])assert.ok(!/-(?:preview|thumb)\./i.test(p[field]),`Profile ${p.id} ${field} must not point to preview/thumb asset: ${p[field]}`);
    }
    for(const field of ['thumb','preview','pfp','banner','pfp2','banner2']){
      if(p[field])await fs.access(path.join(root,'public',p[field]));
    }
  }
  let aiTagged=0;
  try{
    const pai=JSON.parse(await read('public/data/profiles-ai-tags.json'));
    if(pai&&typeof pai.profiles==='object')aiTagged=Object.keys(pai.profiles).length;
  }catch{}
  readyProfilesSummary={present:true,count:pdata.count,fullKits,aiTagged};
}catch(err){
  if(err?.code!=='ENOENT')throw err;
}

console.log(JSON.stringify({passed:true,images:rows.length,photoPosts:Object.keys(catalogue.posts).length,mediaFiles,mediaBytes,pages,lastPageImages,pageSizes:[48,96,192],animeCaptionTagImages,blueMulticolorImages:blueMulti.length,sitemapImageEntries:totalImages,aiCoverage,aiPredictions,distinctAiTags:distinctAiTags.size,aiSearchResults,readyProfiles:readyProfilesSummary,browserQa:'Not performed: browser tool URL policy blocked observation.',aiInference:aiCoverage?`Tags present for ${aiCoverage} images`:'Not run; optional tool included.'},null,2));
