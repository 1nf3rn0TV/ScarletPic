// Pure gallery logic, media URL resolution, and CORS-safe download helpers.
export const cleanTags = tags => Array.isArray(tags)
  ? [...new Set(tags.filter(tag=>typeof tag==='string').map(tag=>tag.trim().toLowerCase().replace(/\s+/g,'_').slice(0,50)).filter(Boolean))].slice(0,100)
  : [];

export function computedTags(row) {
  const ratio=row.width/row.height;
  const shape=ratio>1.12?'landscape':ratio<.89?'portrait':'square';
  return [row.color,row.palette,shape,...(row.brightness<.2?['dark']:row.brightness>.8?['bright']:[])];
}

export function discoveryHash(text,seed=17) {
  let value=2166136261^seed;
  for(let i=0;i<text.length;i++)value=Math.imul(value^text.charCodeAt(i),16777619);
  return value>>>0;
}

export function filterRows(rows,state,saved=new Set()) {
  const terms=state.query.trim().toLowerCase().replaceAll('_',' ').split(/\s+/).filter(Boolean);
  const result=rows.filter(row=>(state.view!=='saved'||saved.has(row.id))&&(!state.color||row.color===state.color)&&(!state.palette||row.palette===state.palette)&&(!state.tag||row.tags.has(state.tag))&&terms.every(term=>row.search.includes(term)));
  switch(state.sort){
    case 'newest':result.sort((a,b)=>b.id.localeCompare(a.id));break;
    case 'oldest':result.sort((a,b)=>a.id.localeCompare(b.id));break;
    case 'bright':result.sort((a,b)=>b.brightness-a.brightness);break;
    case 'dark':result.sort((a,b)=>a.brightness-b.brightness);break;
    case 'name':result.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));break;
    default:{const scores=new Map(result.map(row=>[row.id,discoveryHash(row.id,state.seed)]));result.sort((a,b)=>scores.get(a.id)-scores.get(b.id));}
  }
  return result;
}

export function paginateRows(rows,page=1,pageSize=96) {
  const size=[48,96,192].includes(Number(pageSize))?Number(pageSize):96;
  const total=rows.length,pageCount=Math.max(1,Math.ceil(total/size));
  const current=Math.max(1,Math.min(pageCount,Math.floor(Number(page))||1));
  const start=(current-1)*size,end=Math.min(total,start+size);
  return {items:rows.slice(start,end),page:current,pageSize:size,pageCount,total,start,end};
}

let currentMediaBase = '';

export function normalizeMediaBase(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return '';
  try {
    const url = new URL(trimmed);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    const pathname = url.pathname.replace(/\/+$/, '');
    return `${url.origin}${pathname}/`;
  } catch {
    return '';
  }
}

export function setMediaBase(base) {
  currentMediaBase = normalizeMediaBase(base);
  return currentMediaBase;
}

export function getMediaBase() {
  return currentMediaBase;
}

export function resolveRuntimeMediaBase(metaContent = '', manifestBase = '', loc = globalThis.location) {
  const configured = normalizeMediaBase(metaContent || manifestBase || '');
  if (loc) {
    const query = new URLSearchParams(loc.search || '');
    const override = (query.get('media') || '').trim().toLowerCase();
    if (override === 'local') return '';
    if (override === 'remote') return configured || 'https://media.lucidity.lat/';
    const host = String(loc.hostname || '').toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '0.0.0.0';
    if (isLocal) return '';
  }
  return configured;
}

export function mediaUrl(relPath, baseOverride) {
  if (typeof relPath !== 'string') return '';
  const raw = relPath.trim();
  if (!raw) return '';
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(raw)) return raw;
  const base = baseOverride !== undefined ? normalizeMediaBase(baseOverride) : currentMediaBase;
  const clean = raw.replace(/^\.\//, '').replace(/^\/+/, '');
  return base ? `${base}${clean}` : clean;
}

export function isGifPath(assetPath) {
  if (typeof assetPath !== 'string') return false;
  return /\.gif(?:[?#].*)?$/i.test(assetPath.trim());
}

export function pfpImagePath(row) {
  if (!row) return '';
  if (typeof row.image === 'string' && row.image.trim()) return row.image.trim();
  const ext = typeof row.ext === 'string' && row.ext.trim()
    ? row.ext.trim().replace(/^\./, '').toLowerCase()
    : 'webp';
  return `media/images/${row.id}.${ext}`;
}

export function pfpThumbPath(row) {
  if (!row) return '';
  if (typeof row.thumb === 'string' && row.thumb.trim()) return row.thumb.trim();
  return `media/thumbs/${row.id}.webp`;
}

export function isPfpAnimated(row) {
  if (!row) return false;
  return Boolean(row.animated || String(row.ext || '').toLowerCase() === 'gif' || isGifPath(row.image));
}

const REAL_STYLE_TAGS = new Set([
  'photorealistic', 'realistic', 'irl', 'photo', 'photography', 'women', 'men',
  'celebrity', 'selfie', 'mirror_selfie', 'football', 'f1', 'real_life', 'cosplay'
]);
const ANIME_STYLE_TAGS = new Set([
  'anime', 'manga', '2d', '1girl', '1boy', '2girls', '2boys', '3girls', 'multiple_girls',
  'chibi', 'cartoon', 'vtuber', 'anime_coloring', 'cel_shading', 'comic', 'monochrome_manga'
]);

export function inferItemStyle(item) {
  if (!item) return 'art';
  const explicit = typeof item.style === 'string' ? item.style.trim().toLowerCase() : '';
  if (explicit === 'anime' || explicit === 'real' || explicit === 'art') return explicit;

  const bag = new Set();
  const addTag = raw => {
    const t = typeof raw === 'string' ? raw : raw?.tag;
    if (typeof t === 'string' && t) bag.add(t.trim().toLowerCase().replace(/\s+/g, '_'));
  };
  if (item.tags instanceof Set) {
    for (const t of item.tags) addTag(t);
  } else if (Array.isArray(item.tags)) {
    for (const t of item.tags) addTag(t);
  }
  if (item.tagSet instanceof Set) {
    for (const t of item.tagSet) addTag(t);
  }
  if (Array.isArray(item.styleTags)) for (const t of item.styleTags) addTag(t);
  if (Array.isArray(item.postTags)) for (const t of item.postTags) addTag(t);
  let hasCharacterAi = false;
  if (Array.isArray(item.aiTags)) {
    for (const entry of item.aiTags) {
      addTag(entry);
      if (entry?.category === 'character') hasCharacterAi = true;
    }
  }

  for (const t of REAL_STYLE_TAGS) {
    if (bag.has(t)) return 'real';
  }
  if (hasCharacterAi) return 'anime';
  for (const t of ANIME_STYLE_TAGS) {
    if (bag.has(t)) return 'anime';
  }
  return 'art';
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function loadImageFromBlobUrl(blobUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try { await img.decode(); } catch {}
      resolve(img);
    };
    img.onerror = () => reject(new Error('Could not decode downloaded image.'));
    img.src = blobUrl;
  });
}

async function blobToPng(blob) {
  let bitmap = null;
  let objectUrl = '';
  try {
    let source = null;
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(blob);
        source = bitmap;
      } catch {
        bitmap = null;
      }
    }
    if (!source) {
      objectUrl = URL.createObjectURL(blob);
      source = await loadImageFromBlobUrl(objectUrl);
    }
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    if (!width || !height) throw new Error('Empty image dimensions.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(source, 0, 0, width, height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(out => out ? resolve(out) : reject(new Error('PNG export failed.')), 'image/png');
    });
  } finally {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export async function downloadMediaAsset(assetUrl, baseFilename, {format = 'png'} = {}) {
  const resolvedUrl = mediaUrl(assetUrl);
  if (!resolvedUrl) throw new Error('Asset URL is missing.');
  const safeBase = String(baseFilename || 'ScarletPic-asset')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'ScarletPic-asset';

  const response = await fetch(resolvedUrl, {mode: 'cors'});
  if (!response.ok) throw new Error('Could not fetch asset for download.');
  const blob = await response.blob();

  if (isGifPath(resolvedUrl) || blob.type === 'image/gif') {
    triggerBlobDownload(blob, `${safeBase}.gif`);
    return 'GIF';
  }

  if (format === 'original' || format === 'webp') {
    const ext = resolvedUrl.split('?')[0].split('.').pop()?.toLowerCase() || (blob.type === 'image/png' ? 'png' : 'webp');
    triggerBlobDownload(blob, `${safeBase}.${ext}`);
    return ext.toUpperCase();
  }

  if (blob.type === 'image/png') {
    triggerBlobDownload(blob, `${safeBase}.png`);
    return 'PNG';
  }

  try {
    const pngBlob = await blobToPng(blob);
    triggerBlobDownload(pngBlob, `${safeBase}.png`);
    return 'PNG';
  } catch {
    const ext = resolvedUrl.split('?')[0].split('.').pop()?.toLowerCase() || 'webp';
    triggerBlobDownload(blob, `${safeBase}.${ext}`);
    return ext.toUpperCase();
  }
}
