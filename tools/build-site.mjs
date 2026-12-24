import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {discoveryHash,pfpImagePath} from '../public/assets/gallery_logic.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const xmlEscape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export const SITEMAP_MAX_BYTES=18*1024*1024;
export const SITEMAP_IMAGE_CAP_THRESHOLD=25000;
const CF_PAGES_SAFETY_BYTES=24*1024*1024;

export function normalizeMediaBaseUrl(mediaBase){
  if(!mediaBase)return '';
  const url=new URL(mediaBase);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('MEDIA_BASE must be a public HTTP(S) URL without credentials.');
  if(url.search||url.hash)throw new Error('MEDIA_BASE must not include a query or hash.');
  const pathname=url.pathname.replace(/\/+$/,'');
  return `${url.origin}${pathname}/`;
}

function buildSitemapXml(opening,origin,ordered,pages,size,imageBase,imagesPerPage){
  const entries=[];
  let imageCount=0;
  for(let page=1;page<=pages;page++){
    const url=new URL(origin);if(page>1)url.searchParams.set('page',String(page));
    const pageRows=imagesPerPage>0?ordered.slice((page-1)*size,page*size).slice(0,imagesPerPage):[];
    imageCount+=pageRows.length;
    if(pageRows.length){
      const images=pageRows.map(row=>{
        const rel=pfpImagePath(row);
        return `    <image:image><image:loc>${xmlEscape(imageBase+rel.replace(/^\/+/,''))}</image:loc></image:image>`;
      }).join('\n');
      entries.push(`  <url>\n    <loc>${xmlEscape(url.href)}</loc>\n${images}\n  </url>`);
    }else{
      entries.push(`  <url>\n    <loc>${xmlEscape(url.href)}</loc>\n  </url>`);
    }
  }
  const sitemap=opening+'\n'+entries.join('\n')+'\n</urlset>\n';
  return {sitemap,imageCount,sitemapBytes:Buffer.byteLength(sitemap,'utf8')};
}

export function generateSeo(catalogue,siteUrl,pageSize=96,mediaBase=''){
  let origin='';
  if(siteUrl){
    const url=new URL(siteUrl);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('SITE_URL must be a public HTTP(S) origin without credentials.');
    if(url.pathname!=='/'||url.search||url.hash)throw new Error('SITE_URL must be the site root, without a path, query or hash.');
    origin=url.origin+'/';
  }
  const mediaOrigin=normalizeMediaBaseUrl(mediaBase);
  const robots=['# ScarletPic','User-agent: *','Allow: /',...(origin?['',`Sitemap: ${origin}sitemap.xml`]:['','# Sitemap URL is added automatically during the Pages / Netlify build.']),''].join('\n');
  const opening='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">';
  if(!origin){
    const sitemap=opening+'\n  <!-- Public origin not assigned yet. The build populates this sitemap using CF_PAGES_URL, SITE_URL, or URL. -->\n</urlset>\n';
    return {origin,mediaBase:mediaOrigin,robots,sitemap,pageCount:0,imageCount:0,imagesPerPage:0,sitemapBytes:Buffer.byteLength(sitemap,'utf8')};
  }
  const size=[48,96,192].includes(Number(pageSize))?Number(pageSize):96;
  const scores=new Map(catalogue.images.map(row=>[row.id,discoveryHash(row.id,17)]));
  const ordered=[...catalogue.images].sort((a,b)=>scores.get(a.id)-scores.get(b.id));
  const pages=Math.max(1,Math.ceil(ordered.length/size));
  const imageBase=mediaOrigin||origin;
  let imagesPerPage=ordered.length>SITEMAP_IMAGE_CAP_THRESHOLD
    ?Math.max(1,Math.min(size,Math.floor(SITEMAP_IMAGE_CAP_THRESHOLD/pages)))
    :size;
  let built=buildSitemapXml(opening,origin,ordered,pages,size,imageBase,imagesPerPage);
  while(built.sitemapBytes>SITEMAP_MAX_BYTES&&imagesPerPage>0){
    imagesPerPage=Math.floor(imagesPerPage/2);
    built=buildSitemapXml(opening,origin,ordered,pages,size,imageBase,imagesPerPage);
  }
  if(built.sitemapBytes>=CF_PAGES_SAFETY_BYTES){
    throw new Error(`Generated sitemap.xml exceeds 24 MiB safety cap (${built.sitemapBytes} bytes).`);
  }
  return {
    origin,
    mediaBase:mediaOrigin,
    robots,
    sitemap:built.sitemap,
    pageCount:pages,
    imageCount:built.imageCount,
    imagesPerPage,
    sitemapBytes:built.sitemapBytes
  };
}

async function readJsonOptional(filePath){
  try{return JSON.parse(await fs.readFile(filePath,'utf8'));}
  catch(err){if(err?.code==='ENOENT')return null;throw err;}
}

export function resolveCategoryAi(existingAi,defaultAi,dataFiles=[]){
  const baseName=path.posix.basename(defaultAi,'.json');
  const escaped=baseName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const shardRe=new RegExp(`^${escaped}-.+\\.json$`,'i');
  const discovered=[...new Set(dataFiles)]
    .filter(name=>typeof name==='string'&&shardRe.test(name))
    .sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
    .map(name=>`data/${name}`);

  if(Array.isArray(existingAi)){
    const kept=[...new Set(existingAi.filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim()))];
    for(const shard of discovered)if(!kept.includes(shard))kept.push(shard);
    return kept.length?kept:defaultAi;
  }

  const primary=typeof existingAi==='string'&&existingAi.trim()?existingAi.trim():defaultAi;
  if(!discovered.length)return primary;
  const merged=[primary];
  for(const shard of discovered)if(!merged.includes(shard))merged.push(shard);
  return merged;
}

export async function syncManifest(publicDir,catalogue,mediaBase){
  const dataDir=path.join(publicDir,'data');
  const [existingManifest,profiles,matching,banners,wallpapers,dataFiles]=await Promise.all([
    readJsonOptional(path.join(dataDir,'manifest.json')),
    readJsonOptional(path.join(dataDir,'profiles.json')),
    readJsonOptional(path.join(dataDir,'matching.json')),
    readJsonOptional(path.join(dataDir,'banners.json')),
    readJsonOptional(path.join(dataDir,'wallpapers.json')),
    fs.readdir(dataDir).catch(()=>[])
  ]);
  const prevCats=existingManifest?.categories||{};
  const manifest={
    version:1,
    brand:'ScarletPic',
    mediaBase:mediaBase?mediaBase.replace(/\/+$/,''):'',
    categories:{
      pfps:{count:Number(catalogue?.count??catalogue?.images?.length??0),data:'data/catalogue.json',ai:resolveCategoryAi(prevCats.pfps?.ai,'data/ai-tags.json',dataFiles)},
      profiles:{count:Number(profiles?.count??profiles?.profiles?.length??0),data:'data/profiles.json',ai:resolveCategoryAi(prevCats.profiles?.ai,'data/profiles-ai-tags.json',dataFiles)},
      matching:{count:Number(matching?.count??matching?.items?.length??0),data:'data/matching.json',ai:resolveCategoryAi(prevCats.matching?.ai,'data/matching-ai-tags.json',dataFiles)},
      banners:{count:Number(banners?.count??banners?.items?.length??0),data:'data/banners.json',ai:resolveCategoryAi(prevCats.banners?.ai,'data/banners-ai-tags.json',dataFiles)},
      wallpapers:{count:Number(wallpapers?.count??wallpapers?.items?.length??0),data:'data/wallpapers.json',ai:resolveCategoryAi(prevCats.wallpapers?.ai,'data/wallpapers-ai-tags.json',dataFiles)}
    }
  };
  await fs.writeFile(path.join(dataDir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  return manifest;
}

async function main(){
  const config=JSON.parse(await fs.readFile(path.join(root,'site.config.json'),'utf8'));
  const catalogue=JSON.parse(await fs.readFile(path.join(root,'public/data/catalogue.json'),'utf8'));
  const siteIdx=process.argv.indexOf('--site-url');
  const siteUrl=siteIdx>=0?process.argv[siteIdx+1]:process.env.SITE_URL||process.env.CF_PAGES_URL||process.env.URL||config.siteUrl||'';
  if(siteIdx>=0&&!siteUrl)throw new Error('--site-url requires a URL.');
  if(process.env.NETLIFY==='true'&&!siteUrl)throw new Error('Netlify did not provide URL. Set SITE_URL to the production origin.');
  const mediaIdx=process.argv.indexOf('--media-base');
  const rawMediaBase=mediaIdx>=0?process.argv[mediaIdx+1]:process.env.MEDIA_BASE||config.mediaBase||'';
  if(mediaIdx>=0&&rawMediaBase===undefined)throw new Error('--media-base requires a value.');
  const output=generateSeo(catalogue,siteUrl,96,rawMediaBase);
  const publicDir=path.join(root,'public');
  await fs.writeFile(path.join(publicDir,'robots.txt'),output.robots);
  await fs.writeFile(path.join(publicDir,'sitemap.xml'),output.sitemap);
  await syncManifest(publicDir,catalogue,output.mediaBase);
  const indexPath=path.join(publicDir,'index.html');
  let html=await fs.readFile(indexPath,'utf8');
  html=html
    .replace(/\n\s*<link rel="canonical"[^>]*>/g,'')
    .replace(/\n\s*<meta property="og:url"[^>]*>/g,'')
    .replace(/\n\s*<meta name="scarletpic-media-base"[^>]*>/g,'')
    .replace(/\n\s*<link rel="preconnect"[^>]*data-media-preconnect[^>]*>/g,'');
  const headInject=[];
  if(output.origin){
    headInject.push(`  <link rel="canonical" href="${xmlEscape(output.origin)}" data-site-base="${xmlEscape(output.origin)}">`);
    headInject.push(`  <meta property="og:url" content="${xmlEscape(output.origin)}">`);
  }
  if(output.mediaBase){
    const preconnectOrigin=new URL(output.mediaBase).origin;
    headInject.push(`  <meta name="scarletpic-media-base" content="${xmlEscape(output.mediaBase)}">`);
    headInject.push(`  <link rel="preconnect" href="${xmlEscape(preconnectOrigin)}" crossorigin data-media-preconnect="true">`);
  }
  if(headInject.length)html=html.replace('</head>',`${headInject.join('\n')}\n</head>`);
  await fs.writeFile(indexPath,html);
  const mediaNote=output.mediaBase?` (media: ${output.mediaBase})`:' (media: local)';
  const sizeMiB=(output.sitemapBytes/1048576).toFixed(2);
  console.log(output.origin?`ScarletPic ready: sitemap for ${output.pageCount} pages (${output.imageCount.toLocaleString()} images, ${sizeMiB} MiB) at ${output.origin}${mediaNote}`:`ScarletPic ready${mediaNote}. Canonical sitemap URLs will be added when CF_PAGES_URL or SITE_URL is provided.`);
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error(error.message);process.exitCode=1;});
