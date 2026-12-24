import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  cleanTags,
  computedTags,
  filterRows,
  getMediaBase,
  inferItemStyle,
  isPfpAnimated,
  mediaUrl,
  normalizeMediaBase,
  paginateRows,
  pfpImagePath,
  pfpThumbPath,
  resolveRuntimeMediaBase,
  setMediaBase
} from '../public/assets/gallery_logic.js';
import {
  buildProfileColorCounts,
  buildProfileTagOptions,
  canRenderLiveCard,
  filterProfiles,
  indexProfile,
  isGifPath,
  normalizeHex,
  profileColors,
  resolveAvatarSrc,
  resolveStageMode
} from '../public/assets/profiles_ui.js';
import {
  buildCollectionColorCounts,
  buildCollectionPaletteCounts,
  buildCollectionTagOptions,
  extractBannersFromProfiles,
  filterBannerItems,
  filterMatchingItems,
  filterWallpaperItems,
  indexBannerItem,
  indexMatchingItem,
  indexWallpaperItem
} from '../public/assets/collections_ui.js';
import {
  extractComboNitroColors,
  hexToLab,
  deltaE,
  parsePromptLocally,
  pickHarmonizedPair,
  prepareBuilderBanner,
  prepareBuilderPfp,
  scoreHarmony
} from '../public/assets/builder_ui.js';
import {
  VALID_COLORS,
  onRequestPost as composePost,
  parsePromptFallback,
  sanitizeComposeSpec
} from '../functions/api/compose.js';
import {
  SITEMAP_IMAGE_CAP_THRESHOLD,
  SITEMAP_MAX_BYTES,
  generateSeo,
  resolveCategoryAi
} from './build-site.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFile(path.join(root,file),'utf8');
const MAX_CF_PAGES_FILE_BYTES=24*1024*1024;

const siteConfig=JSON.parse(await read('site.config.json'));
const remoteFlag=process.argv.includes('--remote-media');
let hasLocalMedia=true;
try{await fs.access(path.join(root,'public/media'));}catch{hasLocalMedia=false;}
const skipLocalMedia=remoteFlag||(Boolean(siteConfig.mediaBase)&&!hasLocalMedia);

function assertRelativeMediaPath(value,label){
  assert.equal(typeof value,'string',`${label} must be a string`);
  assert.ok(/^media\/[^\s]+$/.test(value),`${label} must be a relative media/ path: ${value}`);
  assert.ok(!value.includes('..'),`${label} must not contain path traversal: ${value}`);
  assert.ok(!/^(?:https?:|\/\/)/i.test(value),`${label} must not be an absolute URL: ${value}`);
}

function assertRelativeDataPath(value,label){
  assert.equal(typeof value,'string',`${label} must be a string`);
  assert.ok(/^data\/[^\s]+\.json$/i.test(value),`${label} must be a relative data/*.json path: ${value}`);
  assert.ok(!value.includes('..'),`${label} must not contain path traversal: ${value}`);
}

function normalizeAiPaths(aiSpec,label){
  if(typeof aiSpec==='string'){
    assertRelativeDataPath(aiSpec,label);
    return [aiSpec];
  }
  assert.ok(Array.isArray(aiSpec)&&aiSpec.length>0,`${label} must be a data/*.json string or non-empty array of shard paths`);
  const seen=new Set();
  for(const item of aiSpec){
    assertRelativeDataPath(item,`${label} shard`);
    assert.ok(!seen.has(item),`${label} contains duplicate shard path: ${item}`);
    seen.add(item);
  }
  return aiSpec;
}

function validateAiShards(shardEntries,fieldKey,knownIds,label='AI tags'){
  const merged={};
  let predictions=0;
  const distinctTags=new Set();
  const shardsLoaded=[];
  for(const {relPath,shard} of shardEntries){
    assert.ok(shard&&typeof shard==='object'&&!Array.isArray(shard),`${label} shard ${relPath} must be a JSON object`);
    const map=shard[fieldKey];
    assert.ok(map&&typeof map==='object'&&!Array.isArray(map),`${label} shard ${relPath} must define an object at "${fieldKey}"`);
    const thresholdGeneral=shard.parameters?.threshold;
    const thresholdChar=shard.parameters?.character_threshold;
    for(const [id,tags] of Object.entries(map)){
      assert.ok(knownIds.has(id),`Unknown ${label} ID "${id}" in ${relPath}`);
      assert.ok(!Object.hasOwn(merged,id),`Duplicate ${label} ID "${id}" across shards (${relPath})`);
      assert.ok(Array.isArray(tags),`${label} tags for "${id}" in ${relPath} must be an array`);
      assert.equal(tags.length,new Set(tags.map(item=>item.tag)).size,`Duplicate AI tag on "${id}" in ${relPath}`);
      for(let i=0;i<tags.length;i++){
        const item=tags[i];
        assert.equal(typeof item.tag,'string',`Invalid tag string on "${id}" in ${relPath}`);
        assert.ok(item.tag.length>0,`Empty tag string on "${id}" in ${relPath}`);
        assert.ok(['general','character'].includes(item.category),`Invalid tag category "${item.category}" on "${id}" in ${relPath}`);
        assert.ok(Number.isFinite(item.score)&&item.score>=0&&item.score<=1,`Invalid tag score on "${id}" in ${relPath}`);
        const threshold=item.category==='character'?thresholdChar:thresholdGeneral;
        if(threshold!==undefined)assert.ok(item.score+0.00005>=threshold,`Tag "${item.tag}" below threshold on "${id}" in ${relPath}`);
        if(i)assert.ok(tags[i-1].score>=item.score,`Tags not sorted descending by score on "${id}" in ${relPath}`);
        predictions++;
        distinctTags.add(item.tag);
      }
      merged[id]=tags;
    }
    shardsLoaded.push(relPath);
  }
  return {merged,coverage:Object.keys(merged).length,predictions,distinctTags,shardsLoaded};
}

async function loadAndValidateAiShards(aiSpec,fieldKey,knownIds,{required=false,label='AI tags'}={}){
  const shardPaths=normalizeAiPaths(aiSpec,label);
  const shardEntries=[];
  for(const relPath of shardPaths){
    let raw;
    try{
      raw=await read(path.posix.join('public',relPath));
    }catch(err){
      if(err?.code==='ENOENT'&&!required&&shardPaths.length===1)continue;
      throw err;
    }
    shardEntries.push({relPath,shard:JSON.parse(raw)});
  }
  return validateAiShards(shardEntries,fieldKey,knownIds,label);
}

async function collectFiles(dir){
  const entries=await fs.readdir(dir,{withFileTypes:true});
  const out=[];
  for(const entry of entries){
    const full=path.join(dir,entry.name);
    if(entry.isDirectory())out.push(...await collectFiles(full));
    else if(entry.isFile())out.push(full);
  }
  return out;
}

function parseCspDirectives(csp){
  const map=new Map();
  for(const part of csp.split(';')){
    const trimmed=part.trim();
    if(!trimmed)continue;
    const [name,...tokens]=trimmed.split(/\s+/);
    map.set(name.toLowerCase(),new Set(tokens));
  }
  return map;
}

// 1. mediaUrl & runtime mediaBase unit checks
assert.equal(normalizeMediaBase('https://media.lucidity.lat'),'https://media.lucidity.lat/');
assert.equal(normalizeMediaBase('https://media.lucidity.lat///'),'https://media.lucidity.lat/');
assert.equal(normalizeMediaBase(''),'');
assert.equal(normalizeMediaBase('javascript:alert(1)'),'');
setMediaBase('');
assert.equal(mediaUrl('media/thumbs/1.webp'),'media/thumbs/1.webp');
assert.equal(mediaUrl('https://media.lucidity.lat/media/thumbs/1.webp'),'https://media.lucidity.lat/media/thumbs/1.webp');
setMediaBase('https://media.lucidity.lat');
assert.equal(getMediaBase(),'https://media.lucidity.lat/');
assert.equal(mediaUrl('media/thumbs/1.webp'),'https://media.lucidity.lat/media/thumbs/1.webp');
assert.equal(mediaUrl('/media/thumbs/1.webp'),'https://media.lucidity.lat/media/thumbs/1.webp');
assert.equal(mediaUrl('https://media.lucidity.lat/media/thumbs/1.webp'),'https://media.lucidity.lat/media/thumbs/1.webp');
assert.equal(mediaUrl('data:image/png;base64,AAA'),'data:image/png;base64,AAA');
assert.equal(mediaUrl('blob:https://lucidity.lat/abc'),'blob:https://lucidity.lat/abc');
assert.equal(resolveRuntimeMediaBase('https://media.lucidity.lat/','',{hostname:'lucidity.lat',search:''}),'https://media.lucidity.lat/');
assert.equal(resolveRuntimeMediaBase('https://media.lucidity.lat/','',{hostname:'localhost',search:''}),'');
assert.equal(resolveRuntimeMediaBase('https://media.lucidity.lat/','',{hostname:'127.0.0.1',search:''}),'');
assert.equal(resolveRuntimeMediaBase('https://media.lucidity.lat/','',{hostname:'localhost',search:'?media=remote'}),'https://media.lucidity.lat/');
assert.equal(resolveRuntimeMediaBase('','',{hostname:'localhost',search:'?media=remote'}),'https://media.lucidity.lat/');
assert.equal(resolveRuntimeMediaBase('https://media.lucidity.lat/','',{hostname:'lucidity.lat',search:'?media=local'}),'');
setMediaBase('');

// 1b. PFP GIF / row.image / row.ext & style inference checks
assert.equal(pfpImagePath({id:'abc'}),'media/images/abc.webp');
assert.equal(pfpImagePath({id:'abc',ext:'gif'}),'media/images/abc.gif');
assert.equal(pfpImagePath({id:'abc',image:'media/images/yp-abc.gif'}),'media/images/yp-abc.gif');
assert.equal(pfpThumbPath({id:'abc'}),'media/thumbs/abc.webp');
assert.equal(pfpThumbPath({id:'abc',thumb:'media/thumbs/yp-abc.webp'}),'media/thumbs/yp-abc.webp');
assert.equal(isPfpAnimated({id:'abc'}),false);
assert.equal(isPfpAnimated({id:'abc',ext:'gif'}),true);
assert.equal(isPfpAnimated({id:'abc',image:'media/images/yp-1.gif'}),true);
assert.equal(inferItemStyle({style:'real',tags:['1girl']}),'real');
assert.equal(inferItemStyle({aiTags:[{tag:'realistic',category:'general'},{tag:'1girl',category:'general'}]}),'real');
assert.equal(inferItemStyle({aiTags:[{tag:'1girl',category:'general'},{tag:'anime_coloring',category:'general'}]}),'anime');
assert.equal(inferItemStyle({aiTags:[{tag:'no_humans',category:'general'},{tag:'scenery',category:'general'}]}),'art');

// 2. Explore (PFPs) catalogue & pure logic checks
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

// 3. SEO, sitemap cap & sharded manifest/AI unit checks (including R2 mediaBase image:loc)
const seo=generateSeo(catalogue,'https://scarletpic.example');
assert.equal(seo.pageCount,pages);
assert.equal((seo.sitemap.match(/<url>/g)||[]).length,pages);
const seoImageLocs=[...seo.sitemap.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map(match=>match[1]);
const expectedSeoLocs=[];
for(let page=1;page<=pages;page++){
  const slice=discover.slice((page-1)*96,page*96).slice(0,seo.imagesPerPage);
  for(const row of slice)expectedSeoLocs.push(`https://scarletpic.example/${pfpImagePath(row).replace(/^\/+/,'')}`);
}
assert.equal(seoImageLocs.length,seo.imageCount);
assert.deepEqual(seoImageLocs,expectedSeoLocs);
if(totalImages<=SITEMAP_IMAGE_CAP_THRESHOLD)assert.equal(seoImageLocs.length,totalImages);
else assert.ok(seoImageLocs.length<=SITEMAP_IMAGE_CAP_THRESHOLD,'Large catalogues must cap sitemap <image:loc> entries');
assert.ok(Buffer.byteLength(seo.sitemap,'utf8')<=SITEMAP_MAX_BYTES,'Generated sitemap.xml must stay within 18 MiB budget');
assert.ok(seo.robots.includes('Sitemap: https://scarletpic.example/sitemap.xml'));
assert.ok(seo.sitemap.includes(`<loc>https://scarletpic.example/?page=${pages}</loc>`));
const seoR2=generateSeo(catalogue,'https://lucidity.lat',96,'https://media.lucidity.lat');
assert.equal(seoR2.mediaBase,'https://media.lucidity.lat/');
assert.ok(seoR2.sitemap.includes(`<image:loc>https://media.lucidity.lat/${pfpImagePath(discover[0]).replace(/^\/+/,'')}</image:loc>`));
assert.ok(seoR2.sitemap.includes('<loc>https://lucidity.lat/</loc>'));
assert.ok(Buffer.byteLength(seoR2.sitemap,'utf8')<=SITEMAP_MAX_BYTES);
assert.equal(generateSeo(catalogue,'').pageCount,0);
assert.ok(!generateSeo(catalogue,'').sitemap.includes('<url>'));
for(const invalid of ['file:///tmp','https://name:password@example.com','https://example.com/path','https://example.com/?q=1'])assert.throws(()=>generateSeo(catalogue,invalid));
for(const invalidMedia of ['ftp://media.lucidity.lat','https://user:pass@media.lucidity.lat','https://media.lucidity.lat/?a=1'])assert.throws(()=>generateSeo(catalogue,'https://lucidity.lat',96,invalidMedia));

// 3b. Large-scale sitemap capping (40k PFPs) & sharded manifest/AI unit checks
const syntheticLargeCatalogue={
  images:Array.from({length:40000},(_,i)=>i%50===0
    ?{id:`yp-${i}`,image:`media/images/yp-${i}.gif`,ext:'gif'}
    :{id:`yp-${i}`})
};
const seoLarge=generateSeo(syntheticLargeCatalogue,'https://lucidity.lat',96,'https://media.lucidity.lat');
assert.equal(seoLarge.pageCount,Math.ceil(40000/96));
assert.equal((seoLarge.sitemap.match(/<url>/g)||[]).length,seoLarge.pageCount);
assert.ok(seoLarge.imageCount>0&&seoLarge.imageCount<=SITEMAP_IMAGE_CAP_THRESHOLD);
assert.ok(seoLarge.sitemapBytes<=SITEMAP_MAX_BYTES,`40k sitemap (${seoLarge.sitemapBytes} B) must stay <= 18 MiB`);
assert.ok(seoLarge.sitemap.includes('.gif</image:loc>'));

assert.equal(resolveCategoryAi('data/ai-tags.json','data/ai-tags.json',['ai-tags.json','profiles-ai-tags.json','matching-ai-tags.json','ai-tags-yp-1.json.tmp']),'data/ai-tags.json');
assert.deepEqual(resolveCategoryAi(['data/ai-tags.json'],'data/ai-tags.json',['ai-tags.json']),['data/ai-tags.json']);
assert.deepEqual(
  resolveCategoryAi(['data/ai-tags.json','data/ai-tags-yp-1.json'],'data/ai-tags.json',['ai-tags.json','ai-tags-yp-1.json','ai-tags-yp-10.json','ai-tags-yp-2.json']),
  ['data/ai-tags.json','data/ai-tags-yp-1.json','data/ai-tags-yp-2.json','data/ai-tags-yp-10.json']
);
assert.deepEqual(
  resolveCategoryAi('data/ai-tags.json','data/ai-tags.json',['ai-tags.json','ai-tags-yp-2.json','ai-tags-yp-1.json']),
  ['data/ai-tags.json','data/ai-tags-yp-1.json','data/ai-tags-yp-2.json']
);
assert.deepEqual(
  resolveCategoryAi(['data/profiles-ai-tags-1.json','data/profiles-ai-tags-2.json'],'data/profiles-ai-tags.json',['profiles-ai-tags-1.json','profiles-ai-tags-2.json']),
  ['data/profiles-ai-tags-1.json','data/profiles-ai-tags-2.json']
);
assert.deepEqual(normalizeAiPaths('data/ai-tags.json','test'),['data/ai-tags.json']);
assert.deepEqual(normalizeAiPaths(['data/ai-tags.json','data/ai-tags-yp-1.json'],'test'),['data/ai-tags.json','data/ai-tags-yp-1.json']);
for(const badAi of [[],'','../secret.json',['data/a.json','data/a.json'],[123]])assert.throws(()=>normalizeAiPaths(badAi,'test'));
const mockShardValid=validateAiShards([
  {relPath:'data/ai-tags.json',shard:{model:'wd',parameters:{threshold:0.35,character_threshold:0.85},images:{'id-1':[{tag:'1girl',score:0.9,category:'general'}]}}},
  {relPath:'data/ai-tags-yp-1.json',shard:{model:'wd',parameters:{threshold:0.35,character_threshold:0.85},images:{'id-2':[{tag:'kirby',score:0.92,category:'character'},{tag:'solo',score:0.5,category:'general'}]}}}
],'images',new Set(['id-1','id-2']),'mock AI');
assert.equal(mockShardValid.coverage,2);
assert.equal(mockShardValid.predictions,3);
assert.throws(()=>validateAiShards([
  {relPath:'data/a.json',shard:{images:{'id-1':[{tag:'1girl',score:0.9,category:'general'}]}}},
  {relPath:'data/b.json',shard:{images:{'id-1':[{tag:'solo',score:0.8,category:'general'}]}}}
],'images',new Set(['id-1']),'dup test'));
assert.throws(()=>validateAiShards([
  {relPath:'data/a.json',shard:{parameters:{threshold:0.35},images:{'id-1':[{tag:'1girl',score:0.2,category:'general'}]}}}
],'images',new Set(['id-1']),'threshold test'));

// 4. Local media check (skipped cleanly when --remote-media is set)
let mediaBytes=0,mediaFiles=0;
if(!skipLocalMedia){
  for(const directory of ['thumbs','images']){
    const mediaDir=path.join(root,'public/media',directory);
    assert.equal((await fs.readdir(mediaDir)).length,totalImages);
    for(let start=0;start<rows.length;start+=64){
      const results=await Promise.all(rows.slice(start,start+64).map(row=>fs.stat(path.join(root,'public',directory==='thumbs'?pfpThumbPath(row):pfpImagePath(row)))));
      for(const stat of results){assert.ok(stat.isFile()&&stat.size>12);mediaBytes+=stat.size;mediaFiles++;}
    }
  }
}

// 5. Static HTML, JS, CSS, CSP dual-file parity, Cloudflare Pages config & manifest validation
const html=await read('public/index.html');
const app=await read('public/assets/app.js');
const profilesUi=await read('public/assets/profiles_ui.js');
const collectionsUi=await read('public/assets/collections_ui.js');
const promptBarJs=await read('public/assets/prompt_bar.js');
const refineFrameJs=await read('public/assets/refine_frame.js');
const builderUi=await read('public/assets/builder_ui.js');
const composeFn=await read('functions/api/compose.js');
const wranglerJsonc=await read('wrangler.jsonc');
const css=await read('public/assets/style.css');
const config=await read('netlify.toml');
const headersFile=await read('public/_headers');
const served=[html,app,profilesUi,collectionsUi,promptBarJs,refineFrameJs,builderUi,css,await read('public/data/catalogue.json'),await read('public/404.html')].join('\n');

assert.ok(html.includes('<title>lucidity.lat'));
assert.ok(!/tiktok|imqualtz|source-credit|viewer-source/i.test(served));
assert.ok(!/<img\b[^>]*\bsrc\s*=/i.test(html));
assert.ok(/rootMargin:'0px',threshold:\.01/.test(app));
assert.ok(app.includes('while(activeLoads<4&&queue.length)'));
assert.ok(app.includes("button.dataset.visible!=='true'"));
assert.ok(app.includes('async function fetchMergedAi(')&&app.includes('fetchMergedAi(aiSpec, fieldKey)'),'app.js must use fetchMergedAi for sharded AI tag loading');
assert.ok(!/\[\[redirects\]\]|http-equiv=["']refresh|location\.(assign|replace)\(/i.test(config+'\n'+served));

// Cloudflare Pages config & private AI compose checks
assert.ok(wranglerJsonc.includes('"pages_build_output_dir"')&&wranglerJsonc.includes('"public"'),'wrangler.jsonc must configure pages_build_output_dir = public');
assert.ok(wranglerJsonc.includes('"ai"')&&wranglerJsonc.includes('"AI"'),'wrangler.jsonc must bind Workers AI as AI');
assert.ok(composeFn.includes('context.env?.AI')&&composeFn.includes('onRequestPost'),'functions/api/compose.js must use context.env.AI in onRequestPost');
assert.ok(builderUi.includes("fetch('/api/compose'")&&!/openai|anthropic|groq|generativelanguage|api\.cloudflare\.com/i.test(builderUi+promptBarJs+refineFrameJs),'Client Builder must call same-origin /api/compose with zero external AI providers');
assert.ok(promptBarJs.includes('#version 300 es')&&promptBarJs.includes('flute')&&promptBarJs.includes('lens')&&promptBarJs.includes('shine')&&promptBarJs.includes('bloom')&&promptBarJs.includes('grain')&&promptBarJs.includes('ARROW_UP')&&promptBarJs.includes('SQUARE'),'prompt_bar.js must include WebGL2 fluted-light shader and morphing send glyph');
assert.ok(refineFrameJs.includes('#version 300 es')&&refineFrameJs.includes('textureLod')&&refineFrameJs.includes('LINEAR_MIPMAP_LINEAR')&&refineFrameJs.includes("crossOrigin = 'anonymous'"),'refine_frame.js must include WebGL2 mipmap reveal shader and R2 CORS-safe anonymous loading');

// Dual-file CSP parity & R2 media origin check
const netlifyCspMatch=/Content-Security-Policy\s*=\s*"([^"]+)"/.exec(config);
const headersCspMatch=/Content-Security-Policy:\s*([^\r\n]+)/.exec(headersFile);
assert.ok(netlifyCspMatch&&headersCspMatch,'Both netlify.toml and public/_headers must define Content-Security-Policy');
assert.equal(netlifyCspMatch[1].trim(),headersCspMatch[1].trim(),'netlify.toml and public/_headers CSP must match identically');
const cspMap=parseCspDirectives(headersCspMatch[1].trim());
assert.ok(cspMap.get('img-src')?.has("'self'")&&cspMap.get('img-src')?.has('https://media.lucidity.lat'),'CSP img-src must allow self and https://media.lucidity.lat');
assert.ok(cspMap.get('connect-src')?.has("'self'")&&cspMap.get('connect-src')?.has('https://media.lucidity.lat'),'CSP connect-src must allow self and https://media.lucidity.lat');
if(siteConfig.mediaBase){
  const configuredOrigin=new URL(siteConfig.mediaBase).origin;
  assert.ok(cspMap.get('img-src')?.has(configuredOrigin),`CSP img-src must allow configured mediaBase origin ${configuredOrigin}`);
  assert.ok(cspMap.get('connect-src')?.has(configuredOrigin),`CSP connect-src must allow configured mediaBase origin ${configuredOrigin}`);
}

const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
assert.equal(ids.length,new Set(ids).size,'Duplicate id attribute in public/index.html');
const idSet=new Set(ids);
for(const [label,src] of [['app.js',app],['profiles_ui.js',profilesUi],['collections_ui.js',collectionsUi],['builder_ui.js',builderUi],['prompt_bar.js',promptBarJs],['refine_frame.js',refineFrameJs]]){
  for(const match of src.matchAll(/\$\('#([\w-]+)'\)/g))assert.ok(idSet.has(match[1]),`Missing static element #${match[1]} referenced by ${label}`);
}

for(const match of html.matchAll(/(?:href|src)="([^"#]+)"/g)){
  const value=match[1].split(/[?#]/)[0];
  if(!value||value==='./'||/^(https?:|data:)/.test(value))continue;
  await fs.access(path.join(root,'public',value));
}
for(const file of ['rules.txt','robots.txt','sitemap.xml','404.html','_headers','data/manifest.json'])await fs.access(path.join(root,'public',file));

// Cloudflare Pages 25 MiB per-file safety guard (< 24 MiB for all public/data/* and public/sitemap.xml)
const dataFiles=await collectFiles(path.join(root,'public/data'));
assert.ok(dataFiles.length>0,'public/data/ must contain data files');
let maxDataFileBytes=0;
for(const filePath of dataFiles){
  let stat;
  try{stat=await fs.stat(filePath);}
  catch(err){if(err?.code==='ENOENT'&&filePath.endsWith('.tmp'))continue;throw err;}
  const rel=path.relative(root,filePath).replaceAll('\\','/');
  assert.ok(stat.size<MAX_CF_PAGES_FILE_BYTES,`${rel} (${(stat.size/1048576).toFixed(2)} MiB) must be strictly < 24 MiB`);
  if(stat.size>maxDataFileBytes)maxDataFileBytes=stat.size;
}
const sitemapStat=await fs.stat(path.join(root,'public/sitemap.xml'));
assert.ok(sitemapStat.size<MAX_CF_PAGES_FILE_BYTES,`public/sitemap.xml (${(sitemapStat.size/1048576).toFixed(2)} MiB) must be strictly < 24 MiB`);

// Manifest schema check (supports single string OR sharded array for categories[k].ai)
const manifest=JSON.parse(await read('public/data/manifest.json'));
assert.equal(manifest.version,1);
assert.equal(manifest.brand,'ScarletPic');
assert.equal(typeof manifest.mediaBase,'string');
for(const key of ['pfps','profiles','matching','banners','wallpapers']){
  const entry=manifest.categories?.[key];
  assert.ok(entry&&Number.isInteger(entry.count)&&entry.count>=0,`Invalid manifest entry for ${key}`);
  assertRelativeDataPath(entry.data,`manifest.categories.${key}.data`);
  normalizeAiPaths(entry.ai,`manifest.categories.${key}.ai`);
}
assert.equal(manifest.categories.pfps.count,totalImages);

// 6. Explore AI tags validation (reads & merges all declared shards in manifest.categories.pfps.ai)
const knownIds=new Set(rows.map(row=>row.id));
const pfpAi=await loadAndValidateAiShards(manifest.categories.pfps.ai,'images',knownIds,{required:true,label:'pfps AI'});
const aiCoverage=pfpAi.coverage;
const aiPredictions=pfpAi.predictions;
const distinctAiTags=pfpAi.distinctTags;
if(process.argv.includes('--require-complete-ai'))assert.equal(aiCoverage,rows.length,'AI coverage must include every image');
const aiRows=rows.map(row=>{
  const tags=new Set([...row.tags,...(pfpAi.merged[row.id]||[]).map(item=>item.tag)]);
  return {...row,tags,search:`${row.name} ${row.id} ${[...tags].join(' ')}`.toLowerCase().replaceAll('_',' ')};
});
const aiSearchResults={};
if(pfpAi.merged['7284274130143186222-03']?.some(item=>item.tag==='glasses')){
  for(const query of ['glasses','black hair glasses','squirtle','sonic the hedgehog']){
    const matches=filterRows(aiRows,{...base,query});assert.ok(matches.length>0,query);
    aiSearchResults[query]=matches.length;
  }
}

// 7. Ready Profiles pure logic unit checks + dataset validation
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

// 8. Matching PFPs & Wallpapers pure logic unit checks
const mockMatchingSources={avatarka_oboi7:{label:'Avatarka Pairs',url:'https://t.me/avatarka_oboi7',count:2}};
const mockMatching=[
  indexMatchingItem({id:'match-1',source:'avatarka_oboi7',sourceLabel:'Avatarka Pairs',name:'Crimson Pair #1',date:'2026-12-10T00:00:00Z',postUrl:'https://t.me/avatarka_oboi7/1',thumb1:'media/matching/avatarka_oboi7/match-1-thumb1.webp',thumb2:'media/matching/avatarka_oboi7/match-1-thumb2.webp',image1:'media/matching/avatarka_oboi7/match-1-1.webp',image2:'media/matching/avatarka_oboi7/match-1-2.webp',width1:1080,height1:1080,width2:1080,height2:1080,color:'red',palette:'limited',paletteColors:['red','black'],brightness:0.22,tags:['anime','couple']},{'match-1':[{tag:'2girls',score:0.91,category:'general'}]},mockMatchingSources),
  indexMatchingItem({id:'match-2',source:'avatarka_oboi7',sourceLabel:'Avatarka Pairs',name:'Blue Pair #2',date:'2026-12-15T00:00:00Z',postUrl:'',thumb1:'media/matching/avatarka_oboi7/match-2-thumb1.webp',thumb2:'media/matching/avatarka_oboi7/match-2-thumb2.webp',image1:'media/matching/avatarka_oboi7/match-2-1.webp',image2:'media/matching/avatarka_oboi7/match-2-2.webp',width1:720,height1:720,width2:720,height2:720,color:'blue',palette:'monochrome',paletteColors:['blue'],brightness:0.75,tags:['cyber']},{},mockMatchingSources)
];
assert.equal(filterMatchingItems(mockMatching,{query:'',color:'',palette:'',tag:'',source:'',sort:'newest',seed:17})[0].id,'match-2');
assert.equal(filterMatchingItems(mockMatching,{query:'2girls crimson',color:'red',palette:'limited',tag:'2girls',source:'avatarka_oboi7',sort:'discover',seed:17}).length,1);
assert.equal(filterMatchingItems(mockMatching,{query:'',color:'',palette:'',tag:'',source:'',sort:'discover',seed:17},new Set(['match-1']),true).length,1);
assert.deepEqual(buildCollectionColorCounts(mockMatching),{red:1,blue:1});
assert.deepEqual(buildCollectionPaletteCounts(mockMatching),{multicolor:0,limited:1,monochrome:1});
assert.ok(buildCollectionTagOptions(mockMatching).some(opt=>opt.value==='2girls'&&opt.count===1));

const mockWallpaperSources={iwals:{label:'iWals',url:'https://t.me/iwals',count:2}};
const mockWallpapers=[
  indexWallpaperItem({id:'iwals-1',source:'iwals',sourceLabel:'iWals',name:'Midnight Skyline',date:'2026-12-01T00:00:00Z',postUrl:'https://t.me/iwals/1',thumb:'media/wallpapers/iwals/iwals-1-thumb.webp',image:'media/wallpapers/iwals/iwals-1.webp',width:1290,height:2796,color:'black',palette:'monochrome',paletteColors:['black','gray'],brightness:0.12,tags:['amoled','city']},{'iwals-1':[{tag:'night_sky',score:0.88,category:'general'}]},mockWallpaperSources),
  indexWallpaperItem({id:'iwals-2',source:'iwals',sourceLabel:'iWals',name:'Sakura Dawn',date:'2026-12-20T00:00:00Z',postUrl:'https://t.me/iwals/2',thumb:'media/wallpapers/iwals/iwals-2-thumb.webp',image:'media/wallpapers/iwals/iwals-2.webp',width:1440,height:3120,color:'pink',palette:'multicolor',paletteColors:['pink','blue'],brightness:0.84,tags:['sakura']},{},mockWallpaperSources)
];
assert.equal(filterWallpaperItems(mockWallpapers,{query:'',color:'',palette:'',tag:'',source:'',sort:'newest',seed:17})[0].id,'iwals-2');
assert.equal(filterWallpaperItems(mockWallpapers,{query:'',color:'',palette:'',tag:'',source:'',sort:'dark',seed:17})[0].id,'iwals-1');
assert.equal(filterWallpaperItems(mockWallpapers,{query:'night sky amoled',color:'black',palette:'monochrome',tag:'night_sky',source:'iwals',sort:'discover',seed:17}).length,1);
assert.equal(filterWallpaperItems(mockWallpapers,{query:'',color:'',palette:'',tag:'',source:'',sort:'discover',seed:17},new Set(['iwals-2']),true).length,1);

// 8b. Banners, Builder Color-Harmony Scoring & Bilingual FR/EN /api/compose unit checks
const extractedBanners=extractBannersFromProfiles(mockProfiles);
assert.equal(extractedBanners.length,1);
assert.equal(extractedBanners[0].image,'media/profiles/a/banner.webp');
const mockBanners=[
  indexBannerItem({id:'ban-1',source:'community',sourceLabel:'Your Profile',name:'Crimson Vampire Banner',date:'2026-12-10T00:00:00Z',style:'anime',animated:false,thumb:'media/banners/community/ban-1-thumb.webp',image:'media/banners/community/ban-1.webp',width:960,height:420,hex:'#8C1D24',colors:['#1A0B0E','#D92638'],color:'red',palette:'limited',paletteColors:['red','black'],brightness:0.21,tags:['vampire','dark']},{'ban-1':[{tag:'1girl',score:0.9,category:'general'},{tag:'blood',score:0.8,category:'general'}]}),
  indexBannerItem({id:'ban-2',source:'community',sourceLabel:'Your Profile',name:'Pastel Sakura GIF',date:'2026-12-15T00:00:00Z',style:'anime',animated:true,thumb:'media/banners/community/ban-2-thumb.webp',image:'media/banners/community/ban-2.gif',width:400,height:180,hex:'#EB7FB2',colors:['#2B1624','#EB7FB2'],color:'pink',palette:'limited',paletteColors:['pink','white'],brightness:0.78,tags:['pastel','sakura']},{})
];
assert.equal(filterBannerItems(mockBanners,{query:'',color:'red',style:'anime',tag:'blood',source:'',sort:'discover',seed:17}).length,1);
assert.equal(filterBannerItems(mockBanners,{query:'',color:'',style:'animated',tag:'',source:'',sort:'discover',seed:17}).length,1);

// Bilingual FR/EN client parser fallback & server compose handler tests
const frSpec=parsePromptLocally('sombre vampire anime rouge');
assert.equal(frSpec.style,'anime');
assert.ok(frSpec.colors.includes('red')&&frSpec.colors.includes('black'));
assert.ok(frSpec.moodTags.includes('vampire')&&frSpec.moodTags.includes('dark'));
assert.equal(frSpec.nitroColors.length,2);
const enIrlSpec=parsePromptLocally('clean irl monochrome girl');
assert.equal(enIrlSpec.style,'real');
assert.ok(enIrlSpec.colors.includes('white')||enIrlSpec.colors.includes('gray'));
const enAnimSpec=parsePromptLocally('cute pastel pink cat animated');
assert.equal(enAnimSpec.animated,'yes');
assert.ok(enAnimSpec.colors.includes('pink'));
assert.ok(enAnimSpec.moodTags.includes('cat'));

const sanitized=sanitizeComposeSpec({style:'ANIME',colors:['RED','ultraviolet','black'],moodTags:['Vampire','tiktok_bad','1girl'],animated:'YES',nitroColors:['#1a0b0e','bad']});
assert.equal(sanitized.style,'anime');
assert.deepEqual(sanitized.colors,['red','black']);
assert.ok(sanitized.moodTags.includes('vampire')&&!sanitized.moodTags.some(t=>t.includes('tiktok')));
assert.equal(sanitized.animated,'yes');
assert.equal(sanitized.nitroColors[0],'#1A0B0E');
assert.ok(/^#[0-9A-F]{6}$/.test(sanitized.nitroColors[1]));

const mockReq=new Request('https://lucidity.lat/api/compose',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:'sombre vampire anime rouge'})});
const mockAiRes=await composePost({
  request:mockReq,
  env:{AI:{async run(){return {response:{style:'anime',colors:['red','black','neon_fake'],moodTags:['vampire','dark','1girl'],animated:'any',nitroColors:['#1A0B0E','#D92638']}};}}}
});
assert.equal(mockAiRes.status,200);
const mockAiJson=await mockAiRes.json();
assert.equal(mockAiJson.style,'anime');
assert.deepEqual(mockAiJson.colors,['red','black']);
assert.ok(mockAiJson.colors.every(c=>VALID_COLORS.includes(c)));
assert.ok(!/llama|cloudflare|workers/i.test(JSON.stringify(mockAiJson)));

const emptyReq=new Request('https://lucidity.lat/api/compose',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:'   '})});
assert.equal((await composePost({request:emptyReq,env:{}})).status,400);

const errFallbackReq=new Request('https://lucidity.lat/api/compose',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:'cute pastel pink cat animated'})});
const errFallbackRes=await composePost({request:errFallbackReq,env:{AI:{async run(){throw new Error('simulated internal error');}}}});
assert.equal(errFallbackRes.status,200);
const errFallbackJson=await errFallbackRes.json();
assert.equal(errFallbackJson.animated,'yes');
assert.ok(errFallbackJson.colors.includes('pink'));
assert.ok(!/simulated|error|llama/i.test(JSON.stringify(errFallbackJson)));

// Color harmony scoring & pairing checks
assert.ok(deltaE(hexToLab('#D92638'),hexToLab('#B01C2C'))<deltaE(hexToLab('#D92638'),hexToLab('#26D96B')));
const prepPfps=[
  prepareBuilderPfp({id:'p-red',name:'Crimson Girl',color:'red',hex:'#B81E2E',palette:'limited',paletteColors:['red','black'],brightness:0.22,tags:new Set(['anime','vampire','dark','1girl','blood'])}),
  prepareBuilderPfp({id:'p-pink',name:'Sakura Cat',color:'pink',hex:'#F094BC',palette:'limited',paletteColors:['pink','white'],brightness:0.80,tags:new Set(['anime','cat','pastel','cute'])})
];
const prepBanners=mockBanners.map(prepareBuilderBanner);
const goodHarmony=scoreHarmony(prepPfps[0],prepBanners[0],frSpec,'max');
const weakHarmony=scoreHarmony(prepPfps[1],prepBanners[0],frSpec,'max');
assert.ok(goodHarmony.total>weakHarmony.total,`Expected crimson vampire pair (${goodHarmony.total}) > mismatched pair (${weakHarmony.total})`);
const picked=pickHarmonizedPair({pfps:prepPfps,banners:prepBanners,spec:frSpec,effort:'max',rng:()=>0.01});
assert.equal(picked.pfp.id,'p-red');
assert.equal(picked.banner.id,'ban-1');
const autoNitro=extractComboNitroColors(prepPfps[0],prepBanners[0]);
assert.equal(autoNitro.length,2);
assert.ok(/^#[0-9A-F]{6}$/.test(autoNitro[0])&&/^#[0-9A-F]{6}$/.test(autoNitro[1]));

// 9. Ready Profiles dataset validation
let readyProfilesSummary={present:false,count:0,fullKits:0,aiTagged:0,aiShards:0};
try{
  const rawProfiles=await read(path.posix.join('public',manifest.categories.profiles.data));
  assert.ok(!/tiktok|imqualtz|source-credit|viewer-source/i.test(rawProfiles),'Banned term in profiles.json');
  const pdata=JSON.parse(rawProfiles);
  assert.equal(pdata.brand,'ScarletPic');
  assert.ok(Array.isArray(pdata.profiles));
  assert.equal(pdata.profiles.length,pdata.count);
  assert.equal(manifest.categories.profiles.count,pdata.count);
  const profileIds=new Set(pdata.profiles.map(p=>p.id));
  assert.equal(profileIds.size,pdata.count,'Duplicate profile ID');
  let fullKits=0;
  for(const p of pdata.profiles){
    if(p.hasKit)fullKits++;
    for(const field of ['pfp','banner','pfp2','banner2']){
      if(p[field])assert.ok(!/-(?:preview|thumb)\./i.test(p[field]),`Profile ${p.id} ${field} must not point to preview/thumb asset: ${p[field]}`);
    }
    for(const field of ['thumb','preview','pfp','banner','pfp2','banner2']){
      if(p[field]){
        assertRelativeMediaPath(p[field],`Profile ${p.id}.${field}`);
        if(!skipLocalMedia)await fs.access(path.join(root,'public',p[field]));
      }
    }
  }
  const pai=await loadAndValidateAiShards(manifest.categories.profiles.ai,'profiles',profileIds,{required:false,label:'profiles AI'});
  readyProfilesSummary={present:true,count:pdata.count,fullKits,aiTagged:pai.coverage,aiShards:pai.shardsLoaded.length};
}catch(err){
  if(err?.code!=='ENOENT')throw err;
}

// 10. Optional Matching PFPs dataset validation
let matchingSummary={present:false,count:0,aiTagged:0,aiShards:0};
try{
  const rawMatching=await read(path.posix.join('public',manifest.categories.matching.data));
  assert.ok(!/tiktok|imqualtz|source-credit|viewer-source/i.test(rawMatching),'Banned term in matching.json');
  const mdata=JSON.parse(rawMatching);
  assert.equal(mdata.brand,'ScarletPic');
  assert.ok(Array.isArray(mdata.items));
  assert.equal(mdata.items.length,mdata.count);
  assert.equal(manifest.categories.matching.count,mdata.count);
  const matchingIds=new Set(mdata.items.map(item=>item.id));
  assert.equal(matchingIds.size,mdata.count,'Duplicate matching item ID');
  for(const item of mdata.items){
    for(const field of ['thumb1','thumb2','image1','image2']){
      assertRelativeMediaPath(item[field],`Matching ${item.id}.${field}`);
      if(!skipLocalMedia)await fs.access(path.join(root,'public',item[field]));
    }
  }
  const mai=await loadAndValidateAiShards(manifest.categories.matching.ai,'items',matchingIds,{required:false,label:'matching AI'});
  matchingSummary={present:true,count:mdata.count,aiTagged:mai.coverage,aiShards:mai.shardsLoaded.length};
}catch(err){
  if(err?.code!=='ENOENT')throw err;
}

// 11. Optional Wallpapers dataset validation
let wallpapersSummary={present:false,count:0,aiTagged:0,aiShards:0};
try{
  const rawWallpapers=await read(path.posix.join('public',manifest.categories.wallpapers.data));
  assert.ok(!/tiktok|imqualtz|source-credit|viewer-source/i.test(rawWallpapers),'Banned term in wallpapers.json');
  const wdata=JSON.parse(rawWallpapers);
  assert.equal(wdata.brand,'ScarletPic');
  assert.ok(Array.isArray(wdata.items));
  assert.equal(wdata.items.length,wdata.count);
  assert.equal(manifest.categories.wallpapers.count,wdata.count);
  const wallpaperIds=new Set(wdata.items.map(item=>item.id));
  assert.equal(wallpaperIds.size,wdata.count,'Duplicate wallpaper item ID');
  for(const item of wdata.items){
    for(const field of ['thumb','image']){
      assertRelativeMediaPath(item[field],`Wallpaper ${item.id}.${field}`);
      if(!skipLocalMedia)await fs.access(path.join(root,'public',item[field]));
    }
  }
  const wai=await loadAndValidateAiShards(manifest.categories.wallpapers.ai,'items',wallpaperIds,{required:false,label:'wallpapers AI'});
  wallpapersSummary={present:true,count:wdata.count,aiTagged:wai.coverage,aiShards:wai.shardsLoaded.length};
}catch(err){
  if(err?.code!=='ENOENT')throw err;
}

// 11b. Optional Banners dataset validation
let bannersSummary={present:false,count:0,aiTagged:0,aiShards:0};
try{
  const rawBanners=await read(path.posix.join('public',manifest.categories.banners.data));
  assert.ok(!/tiktok|imqualtz|source-credit|viewer-source/i.test(rawBanners),'Banned term in banners.json');
  const bdata=JSON.parse(rawBanners);
  assert.equal(bdata.brand,'ScarletPic');
  assert.ok(Array.isArray(bdata.items));
  assert.equal(bdata.items.length,bdata.count);
  assert.equal(manifest.categories.banners.count,bdata.count);
  const bannerIds=new Set(bdata.items.map(item=>item.id));
  assert.equal(bannerIds.size,bdata.count,'Duplicate banner item ID');
  for(const item of bdata.items){
    for(const field of ['thumb','image']){
      assertRelativeMediaPath(item[field],`Banner ${item.id}.${field}`);
      if(!skipLocalMedia)await fs.access(path.join(root,'public',item[field]));
    }
  }
  const bai=await loadAndValidateAiShards(manifest.categories.banners.ai,'items',bannerIds,{required:false,label:'banners AI'});
  bannersSummary={present:true,count:bdata.count,aiTagged:bai.coverage,aiShards:bai.shardsLoaded.length};
}catch(err){
  if(err?.code!=='ENOENT')throw err;
}

console.log(JSON.stringify({
  passed:true,
  remoteMediaMode:skipLocalMedia,
  images:rows.length,
  photoPosts:Object.keys(catalogue.posts).length,
  mediaFiles,
  mediaBytes,
  pages,
  lastPageImages,
  pageSizes:[48,96,192],
  animeCaptionTagImages,
  blueMulticolorImages:blueMulti.length,
  sitemapImageEntries:seo.imageCount,
  sitemapBytes:sitemapStat.size,
  maxDataFileBytes,
  aiCoverage,
  aiShards:pfpAi.shardsLoaded.length,
  aiPredictions,
  distinctAiTags:distinctAiTags.size,
  aiSearchResults,
  readyProfiles:readyProfilesSummary,
  matching:matchingSummary,
  banners:bannersSummary,
  wallpapers:wallpapersSummary,
  builderUnitChecks:{frPromptStyle:frSpec.style,goodHarmony:goodHarmony.total,weakHarmony:weakHarmony.total,composeApiTested:true},
  shardUnitChecks:{largeSitemapPages:seoLarge.pageCount,largeSitemapImages:seoLarge.imageCount,largeSitemapBytes:seoLarge.sitemapBytes},
  cspParity:true
},null,2));
