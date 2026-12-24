// Buildless WebGL2 liquid "melt" morph transition stage for lucidity.lat viewers.
// Tuned to MorphSlider defaults: transition="melt", intensity=0.55, aberration=0.35, drift=0.40.

const VERTEX_SHADER = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uPrev;
uniform sampler2D uNext;
uniform vec2 uPrevScale;
uniform vec2 uNextScale;
uniform float uProgress;
uniform float uDir;
uniform float uIntensity;
uniform float uAberration;
uniform float uDrift;
uniform float uTime;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  mat2 m = mat2(1.62, 1.16, -1.16, 1.62);
  float v = 0.54 * noise(p);
  p = m * p + vec2(4.7, 2.3);
  v += 0.30 * noise(p);
  p = m * p - vec2(1.9, 5.1);
  v += 0.16 * noise(p);
  return v;
}

vec4 sampleContain(sampler2D tex, vec2 uv, vec2 scale) {
  vec2 mapped = (uv - 0.5) / scale + 0.5;
  if (mapped.x < 0.0 || mapped.x > 1.0 || mapped.y < 0.0 || mapped.y > 1.0) {
    return vec4(0.0);
  }
  // Soft 1.5px edge feather to avoid hard stair-stepping during liquid warp
  vec2 edge = smoothstep(0.0, 0.008, mapped) * smoothstep(0.0, 0.008, 1.0 - mapped);
  float mask = edge.x * edge.y;
  vec4 c = texture(tex, mapped);
  return vec4(c.rgb, c.a * mask);
}

vec4 sampleAberrated(sampler2D tex, vec2 uv, vec2 scale, vec2 shift) {
  vec4 cr = sampleContain(tex, uv + shift, scale);
  vec4 cg = sampleContain(tex, uv, scale);
  vec4 cb = sampleContain(tex, uv - shift, scale);
  float a = max(cg.a, max(cr.a, cb.a));
  return vec4(cr.r, cg.g, cb.b, a);
}

void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  float bell = sin(p * 3.14159265);
  float dir = uDir;

  // Fluid melt flow field (vertical drip + directional shear + multi-octave fbm)
  vec2 flowPos = vUv * vec2(3.4, 2.7) + vec2(-dir * p * 1.15, p * 0.85 + uTime * 0.18);
  float n1 = fbm(flowPos);
  float n2 = fbm(flowPos * 1.85 + vec2(n1 * 1.4, -p * 1.3));
  float drip = sin(vUv.x * 11.0 + n1 * 4.5 + dir * 2.0) * 0.5 + 0.5;

  vec2 meltField = vec2(
    (n1 - 0.5) * 0.58 - dir * (0.28 + 0.34 * n2),
    (n2 - 0.35) * 0.72 + drip * 0.24
  );

  float dispAmp = uIntensity * 0.34;
  float driftX = dir * uDrift * 0.16;

  // Outgoing melts & drifts away; incoming coalesces from opposite liquid displacement
  vec2 uvPrev = vUv - meltField * (p * dispAmp * (0.45 + 0.85 * bell)) + vec2(driftX * p, 0.0);
  vec2 uvNext = vUv + meltField * ((1.0 - p) * dispAmp * (0.45 + 0.85 * bell)) - vec2(driftX * (1.0 - p), 0.0);

  // Chromatic aberration prism split peaking smoothly at mid-morph
  vec2 chromaShift = (meltField * 0.65 + vec2(dir * 0.5, 0.14)) * (uAberration * 0.048 * bell);

  vec4 colPrev = sampleAberrated(uPrev, uvPrev, uPrevScale, chromaShift);
  vec4 colNext = sampleAberrated(uNext, uvNext, uNextScale, -chromaShift);

  // Organic melt front sweep guided by direction + liquid noise
  float directional = mix(vUv.x, 1.0 - vUv.x, step(0.0, -dir));
  float front = (n1 * 0.52 + n2 * 0.28 + directional * 0.20);
  float mixMask = smoothstep(front - 0.20, front + 0.20, p * 1.44 - 0.22);
  mixMask = mix(mixMask, smoothstep(0.0, 1.0, p), 0.26);

  // Premultiplied-style alpha blend so different aspect ratios melt seamlessly without dark halo
  vec3 rgbPrev = colPrev.rgb * colPrev.a;
  vec3 rgbNext = colNext.rgb * colNext.a;
  float outA = mix(colPrev.a, colNext.a, mixMask);
  vec3 outRgb = mix(rgbPrev, rgbNext, mixMask);

  // Delicate liquid specular shimmer along the active melt seam
  float seam = exp(-pow((mixMask - 0.5) * 5.2, 2.0)) * bell * outA;
  outRgb += vec3(0.95, 0.24, 0.32) * seam * (0.14 * uIntensity);

  vec3 finalRgb = outA > 0.001 ? outRgb / outA : vec3(0.0);
  outColor = vec4(finalRgb, clamp(outA, 0.0, 1.0));
}`;

function easeMelt(t) {
  // Snappy liquid onset with silky deceleration tail
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const out = 1 - Math.pow(1 - t, 3);
  return cubic * 0.58 + out * 0.42;
}

function fitScale(stageW, stageH, imgW, imgH, fit = 'contain') {
  if (!stageW || !stageH || !imgW || !imgH) return [1, 1];
  const stageAspect = stageW / stageH;
  const imgAspect = imgW / imgH;
  let sx = 1, sy = 1;
  if (fit === 'cover') {
    if (imgAspect > stageAspect) sx = imgAspect / stageAspect;
    else sy = stageAspect / imgAspect;
  } else {
    if (imgAspect > stageAspect) sy = stageAspect / imgAspect;
    else sx = imgAspect / stageAspect;
  }
  return [sx, sy];
}

function loadCorsImage(src) {
  return new Promise((resolve, reject) => {
    if (!src) { reject(new Error('empty src')); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = async () => {
      try { await img.decode(); } catch {}
      if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img);
      else reject(new Error('zero dimensions'));
    };
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

export function createMorphStage(stageEl, {
  intensity = 0.55,
  aberration = 0.35,
  drift = 0.40,
  duration = 560,
  fit = 'contain',
  targetImgSelector = null
} = {}) {
  let canvas = null;
  let gl = null;
  let program = null;
  let texPrev = null;
  let texNext = null;
  let uniforms = null;
  let raf = 0;
  let activeToken = 0;
  let lastLoadedImg = null;
  let lastLoadedSrc = '';
  let webglFailed = false;
  const imgCache = new Map();

  function loadCachedImage(src) {
    if (!src) return Promise.reject(new Error('empty src'));
    if (imgCache.has(src)) return imgCache.get(src);
    const p = loadCorsImage(src).catch(err => {
      imgCache.delete(src);
      throw err;
    });
    imgCache.set(src, p);
    if (imgCache.size > 6) {
      const oldest = imgCache.keys().next().value;
      if (oldest && oldest !== lastLoadedSrc) imgCache.delete(oldest);
    }
    return p;
  }

  function prefetch(src) {
    if (!src) return;
    loadCachedImage(src).catch(() => {});
  }

  function ensureGl() {
    if (webglFailed) return false;
    if (gl && program) return true;
    try {
      canvas = document.createElement('canvas');
      canvas.className = 'morph-stage-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      stageEl.append(canvas);

      gl = canvas.getContext('webgl2', {alpha: true, antialias: false, depth: false, premultipliedAlpha: false});
      if (!gl) throw new Error('no webgl2');

      const compile = (type, source) => {
        const s = gl.createShader(type);
        if (!s) throw new Error('shader alloc failed');
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          const log = gl.getShaderInfoLog(s);
          gl.deleteShader(s);
          throw new Error(log || 'shader compile failed');
        }
        return s;
      };

      program = gl.createProgram();
      const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('link failed');

      const makeTex = () => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return t;
      };
      texPrev = makeTex();
      texNext = makeTex();

      gl.useProgram(program);
      uniforms = {
        uPrev: gl.getUniformLocation(program, 'uPrev'),
        uNext: gl.getUniformLocation(program, 'uNext'),
        uPrevScale: gl.getUniformLocation(program, 'uPrevScale'),
        uNextScale: gl.getUniformLocation(program, 'uNextScale'),
        uProgress: gl.getUniformLocation(program, 'uProgress'),
        uDir: gl.getUniformLocation(program, 'uDir'),
        uIntensity: gl.getUniformLocation(program, 'uIntensity'),
        uAberration: gl.getUniformLocation(program, 'uAberration'),
        uDrift: gl.getUniformLocation(program, 'uDrift'),
        uTime: gl.getUniformLocation(program, 'uTime')
      };
      gl.uniform1i(uniforms.uPrev, 0);
      gl.uniform1i(uniforms.uNext, 1);

      canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        cancel();
        gl = null;
        program = null;
      });
      return true;
    } catch {
      webglFailed = true;
      canvas?.remove();
      canvas = null;
      gl = null;
      program = null;
      return false;
    }
  }

  function uploadTexture(tex, unit, img) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }

  function syncCanvasSize() {
    if (!canvas || !gl) return {w: 1, h: 1};
    const targetImg = targetImgSelector ? stageEl.querySelector(targetImgSelector) : null;
    const hostRect = stageEl.getBoundingClientRect();
    const cs = getComputedStyle(stageEl);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const padT = parseFloat(cs.paddingTop) || 0;
    const padB = parseFloat(cs.paddingBottom) || 0;
    const boxW = Math.max(64, hostRect.width - padL - padR);
    const boxH = Math.max(64, hostRect.height - padT - padB);

    canvas.style.left = `${padL}px`;
    canvas.style.top = `${padT}px`;
    canvas.style.width = `${boxW}px`;
    canvas.style.height = `${boxH}px`;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const maxDim = 1440;
    const scale = Math.min(dpr, maxDim / Math.max(boxW, boxH));
    const pw = Math.max(1, Math.round(boxW * scale));
    const ph = Math.max(1, Math.round(boxH * scale));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    gl.viewport(0, 0, pw, ph);
    return {w: boxW, h: boxH, targetImg};
  }

  function cancel() {
    activeToken++;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    stageEl.classList.remove('is-morphing', 'morph-css-prev', 'morph-css-next');
    if (canvas) canvas.classList.remove('active');
  }

  function setCurrent(src) {
    lastLoadedSrc = src || '';
    lastLoadedImg = null;
    if (!src) return;
    loadCachedImage(src).then(img => {
      if (lastLoadedSrc === src) lastLoadedImg = img;
    }).catch(() => {});
  }

  async function transitionTo(nextSrc, direction = 1, onComplete = null) {
    const token = ++activeToken;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }

    const prevImg = lastLoadedImg;
    lastLoadedSrc = nextSrc;

    // Fallback directional CSS liquid-fade if no previous WebGL texture or WebGL2 unavailable
    const runCssFallback = () => {
      if (token !== activeToken) return;
      stageEl.classList.remove('morph-css-prev', 'morph-css-next');
      void stageEl.offsetWidth;
      stageEl.classList.add(direction >= 0 ? 'morph-css-next' : 'morph-css-prev');
      setTimeout(() => {
        if (token === activeToken) stageEl.classList.remove('morph-css-prev', 'morph-css-next');
      }, 360);
      onComplete?.();
    };

    if (!prevImg || !ensureGl()) {
      loadCachedImage(nextSrc).then(img => {
        if (lastLoadedSrc === nextSrc) lastLoadedImg = img;
      }).catch(() => {});
      runCssFallback();
      return false;
    }

    let nextImg;
    try {
      nextImg = await loadCachedImage(nextSrc);
    } catch {
      runCssFallback();
      return false;
    }
    if (token !== activeToken) return false;

    try {
      const {w, h} = syncCanvasSize();
      const prevScale = fitScale(w, h, prevImg.naturalWidth, prevImg.naturalHeight, fit);
      const nextScale = fitScale(w, h, nextImg.naturalWidth, nextImg.naturalHeight, fit);

      gl.useProgram(program);
      uploadTexture(texPrev, 0, prevImg);
      uploadTexture(texNext, 1, nextImg);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('tex upload error');

      gl.uniform2f(uniforms.uPrevScale, prevScale[0], prevScale[1]);
      gl.uniform2f(uniforms.uNextScale, nextScale[0], nextScale[1]);
      gl.uniform1f(uniforms.uDir, direction >= 0 ? 1.0 : -1.0);
      gl.uniform1f(uniforms.uIntensity, intensity);
      gl.uniform1f(uniforms.uAberration, aberration);
      gl.uniform1f(uniforms.uDrift, drift);

      gl.clearColor(0, 0, 0, 0);
      stageEl.classList.add('is-morphing');
      canvas.classList.add('active');

      const started = performance.now();
      const draw = now => {
        if (token !== activeToken) return;
        const raw = Math.min(1, (now - started) / duration);
        const eased = easeMelt(raw);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uniforms.uProgress, eased);
        gl.uniform1f(uniforms.uTime, (now - started) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (raw < 1) {
          raf = requestAnimationFrame(draw);
        } else {
          raf = 0;
          lastLoadedImg = nextImg;
          stageEl.classList.remove('is-morphing');
          canvas.classList.remove('active');
          onComplete?.();
        }
      };
      raf = requestAnimationFrame(draw);
      return true;
    } catch {
      lastLoadedImg = nextImg;
      stageEl.classList.remove('is-morphing');
      if (canvas) canvas.classList.remove('active');
      runCssFallback();
      return false;
    }
  }

  function reset() {
    cancel();
    lastLoadedImg = null;
    lastLoadedSrc = '';
  }

  return {setCurrent, prefetch, transitionTo, cancel, reset};
}

export function attachSwipeNav(element, onNavigate) {
  if (!element || typeof onNavigate !== 'function') return;
  let startX = 0, startY = 0, startTime = 0, tracking = false;
  element.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) { tracking = false; return; }
    const t = event.touches[0];
    startX = t.clientX;
    startY = t.clientY;
    startTime = performance.now();
    tracking = true;
  }, {passive: true});
  element.addEventListener('touchend', event => {
    if (!tracking || !event.changedTouches.length) return;
    tracking = false;
    const t = event.changedTouches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    const dt = performance.now() - startTime;
    if (dt < 650 && Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      onNavigate(dx < 0 ? 1 : -1);
    }
  }, {passive: true});
  element.addEventListener('touchcancel', () => { tracking = false; }, {passive: true});
}
