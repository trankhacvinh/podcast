(() => {
'use strict';
const THREE = window.THREE;

/* ================================================================
   Học cách yêu – v5 prototype
   - Three.js: cảnh cửa sổ pixel-art, chuyển cảnh "pixel dissolve",
     mưa trên kính / ánh lửa / sóng nước gắn với âm thanh nền,
     đom đóm & bụi nắng, ánh đèn thành phố nhịp theo giọng đọc.
   - GSAP: chữ, ngăn kéo, thư viện, thanh phát.
   ================================================================ */

const $ = (s, r = document) => r.querySelector(s);
const ROOT = '';
const THEMES = ['morning', 'noon', 'evening', 'night'];
const THEME_NAME = { morning: 'Sớm', noon: 'Trưa', evening: 'Tối', night: 'Đêm' };
const THEME_ANGLE = { morning: 160, noon: 113, evening: 67, night: 20 };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
// iPhone/iPad (kể cả iPadOS báo là Mac): volume chỉ đọc, Web Audio dừng khi khoá màn hình
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (IOS) document.documentElement.classList.add('ios');
const pad2 = n => String(n).padStart(2, '0');
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + pad2(m) : m) + ':' + pad2(x); };
const mins = s => Math.max(1, Math.round(s / 60)) + '′';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const store = {
  key: 'hcy-v5',
  data: { theme: 'auto', mix: null, mixAuto: true, pos: {}, done: {}, last: null, speed: 1, vol: .9, chapter: 0 },
  load() { try { Object.assign(this.data, JSON.parse(localStorage.getItem(this.key)) || {}); } catch {} },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch {} },
};

let DATA, PEAKS = {}, gsap = window.gsap;
const S = { ch: 0, theme: 'night', track: null, playing: false, sleep: 0, sleepTimer: null, barShown: false, panel: null };

/* ================================================================ STAGE (three.js) */
const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const FRAG = `
precision highp float;
uniform sampler2D tA, tB;
uniform float uMix, uTime, uRain, uFire, uWave, uAudio, uZoom;
uniform vec2 uRes, uImg, uMouse;
uniform vec3 uAccent;
varying vec2 vUv;

float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec2 cover(vec2 uv){
  float sr = uRes.x/uRes.y, ir = uImg.x/uImg.y;
  vec2 s = sr > ir ? vec2(1., ir/sr) : vec2(sr/ir, 1.);
  return (uv - .5) * s / uZoom + .5;
}
// Giọt nước trên kính: xy = độ lệch khúc xạ, z = mặt nạ giọt
vec3 rain(vec2 uv, float t){
  vec2 p = uv * vec2(uRes.x/uRes.y, 1.);
  vec3 o = vec3(0.);
  // giọt đọng
  vec2 g = p*26.; vec2 id = floor(g); vec2 f = fract(g) - .5;
  float r = h21(id);
  vec2 c = (vec2(h21(id+1.7), h21(id+3.3)) - .5) * .6;
  float life = fract(t*.08 + r*7.);
  float s = (.07 + .16*h21(id+5.1)) * smoothstep(0., .15, life) * (1. - smoothstep(.8, 1., life));
  vec2 d = f - c; float m = smoothstep(s, s*.35, length(d)) * step(r, .62);
  o += vec3(d * m * 3., m);
  // giọt chảy dài
  vec2 g2 = p * vec2(9., 1.6); vec2 cid = floor(g2); vec2 cf = fract(g2);
  float cr = h21(cid + 11.);
  if (cr < .55) {
    float sp = .25 + cr*.5;
    float y = 1. - fract(t*sp*.35 + cr*13.);
    float x = .5 + sin(cf.y*9. + cr*20.)*.12;
    vec2 dd = vec2((cf.x - x)/9., (cf.y - y)/1.6);
    float big = smoothstep(.016, .006, length(dd*vec2(1., .8)));
    float trail = smoothstep(.004, .0015, abs(dd.x)) * step(y, cf.y) * (1. - smoothstep(y, y+.5, cf.y));
    float beads = smoothstep(.007, .002, length(vec2(dd.x, (fract(cf.y*14.) - .5)/22.))) * step(y, cf.y) * (1. - smoothstep(y, y+.45, cf.y));
    o += vec3(dd*big*40., big) + vec3(0., 0., max(trail*.35, beads*.8));
  }
  return o;
}
vec3 scene(vec2 iuv, float k){ return mix(texture2D(tA, iuv).rgb, texture2D(tB, iuv).rgb, k); }

void main(){
  vec2 uv = vUv;
  vec3 dr = uRain > .01 ? rain(uv, uTime) : vec3(0.);
  vec2 iuv = cover(uv) + (uMouse - .5) * .014 + dr.xy * .09 * uRain;
  float band = smoothstep(.15, .2, iuv.y) * (1. - smoothstep(.25, .31, iuv.y));
  iuv.x += sin(iuv.y*220. + uTime*1.4) * .0016 * uWave * band;

  // chuyển cảnh: tan rã theo khối pixel
  vec2 blk = floor(uv * vec2(48., 27.));
  float n = h21(blk);
  float e = uMix * 1.15 - .075;
  float k = step(n, e);
  vec3 col = scene(iuv, k);
  float edge = (1. - smoothstep(0., .07, abs(n - e))) * step(.001, uMix) * step(uMix, .999);
  col = mix(col, uAccent, edge * .85);

  // kính mờ hơi nước khi mưa
  if (uRain > .01) {
    float o = .004;
    vec3 bl = (scene(iuv+vec2(o,0.),k) + scene(iuv-vec2(o,0.),k) + scene(iuv+vec2(0.,o),k) + scene(iuv-vec2(0.,o),k)) * .25;
    float clear = clamp(dr.z, 0., 1.);
    col = mix(col, bl * .9 + .025, uRain * .6 * (1. - clear));
    col += clear * uRain * (.06 + .22 * smoothstep(.0, .6, -dr.y * 8.));
    col -= clear * uRain * .12 * smoothstep(.0, .6, dr.y * 8.);
  }
  // đèn thành phố nhịp theo giọng đọc
  float lum = dot(col, vec3(.299, .587, .114));
  col += col * smoothstep(.5, .85, lum) * uAudio * .55;
  // ánh lửa
  float fl = .6 + .25*sin(uTime*9.1) * sin(uTime*13.7 + 1.3) + .15*sin(uTime*23.);
  vec2 fp = (uv - vec2(.42, -.05)) * vec2(uRes.x/uRes.y, 1.);
  col = mix(col, col * vec3(1.1, .96, .84), uFire * .55);
  col += vec3(1., .52, .22) * uFire * .22 * fl * exp(-dot(fp, fp) * 2.6);
  // vignette
  col *= 1. - .38 * pow(length(uv - .5) * 1.25, 2.2);
  gl_FragColor = vec4(col, 1.);
}`;

const P_VERT = `
attribute vec4 seed;
uniform float uTime, uMode, uDpr, uAudio;
varying float vA;
void main(){
  float t = uTime * (.6 + seed.z*.8);
  float x = fract(seed.x + sin(t*.07 + seed.w*6.28)*.04 + t*.004*(seed.z - .5));
  float y = fract(seed.y + t*(uMode > .5 ? .004 : .009) + sin(t*.11 + seed.x*9.)*.02);
  gl_Position = vec4(x*2. - 1., y*2. - 1., 0., 1.);
  float blink = uMode > .5 ? pow(.5 + .5*sin(t*1.3 + seed.w*40.), 3.) : .55 + .45*sin(t*.5 + seed.w*20.);
  vA = blink * (.35 + seed.w*.65) * (1. + uAudio*.8);
  gl_PointSize = (uMode > .5 ? 5. + seed.w*7. : 1.5 + seed.w*3.5) * uDpr;
}`;
const P_FRAG = `
uniform vec3 uColor; uniform float uAmt;
varying float vA;
void main(){
  float d = length(gl_PointCoord - .5);
  float a = smoothstep(.5, 0., d); a *= a;
  gl_FragColor = vec4(uColor * a * vA * uAmt, 1.);
}`;

const STAGE_LOOK = {
  morning: { color: [1, .97, .86], mode: 0, amt: .55 },
  noon:    { color: [1, .86, .58], mode: 0, amt: .6 },
  evening: { color: [.92, 1, .45], mode: 1, amt: 1 },
  night:   { color: [1, .85, .55], mode: 0, amt: .45 },
};

class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    // data-keep="1": giữ khung hình để room.js (V6) dùng canvas này làm texture cho ô cửa sổ
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: canvas.dataset.keep === '1' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.dpr = Math.min(devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.dpr);
    this.scene = new THREE.Scene();
    this.cam = new THREE.Camera();
    this.loader = new THREE.TextureLoader();
    this.u = {
      tA: { value: null }, tB: { value: null }, uMix: { value: 0 }, uTime: { value: 0 },
      uRain: { value: 0 }, uFire: { value: 0 }, uWave: { value: 0 }, uAudio: { value: 0 }, uZoom: { value: 1.04 },
      uRes: { value: new THREE.Vector2(1, 1) }, uImg: { value: new THREE.Vector2(960, 540) },
      uMouse: { value: new THREE.Vector2(.5, .5) }, uAccent: { value: new THREE.Color(1, .8, .5) },
    };
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, depthTest: false }));
    this.scene.add(quad);

    const N = 140, seeds = new Float32Array(N * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    this.pu = { uTime: this.u.uTime, uMode: { value: 0 }, uDpr: { value: this.dpr }, uAudio: this.u.uAudio, uColor: { value: new THREE.Color(1, .9, .7) }, uAmt: { value: .5 } };
    const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: P_VERT, fragmentShader: P_FRAG, uniforms: this.pu, transparent: true, depthTest: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false;
    this.scene.add(pts);

    this.target = { rain: 0, fire: 0, wave: 0, fly: 0, music: 0, audio: 0, mx: .5, my: .5 };
    this.look = STAGE_LOOK.night;
    this.mouse = { x: .5, y: .5 };
    this.cache = new Map();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    if (!REDUCED) addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); this.target.mx = clamp((e.clientX - r.left) / r.width, 0, 1); this.target.my = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); });
    this.clock = new THREE.Clock();
    this.tick = this.tick.bind(this);
    requestAnimationFrame(this.tick);
  }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.u.uRes.value.set(w, h);
  }
  load(url) {
    if (this.cache.has(url)) return this.cache.get(url);
    const p = new Promise((res, rej) => this.loader.load(url, t => {
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
      t.colorSpace = THREE.NoColorSpace; res(t);
    }, undefined, rej));
    this.cache.set(url, p);
    return p;
  }
  async show(url, instant) {
    const tex = await this.load(url);
    if (this.u.tA.value === tex && !this.swapping) return;
    if (this.swapping) { this.swapping.kill(); this.u.tA.value = this.u.tB.value; this.u.uMix.value = 0; }
    if (!this.u.tA.value || instant || !gsap) { this.u.tA.value = tex; this.u.uMix.value = 0; return; }
    this.u.tB.value = tex;
    this.u.uMix.value = 0;
    await new Promise(done => {
      this.swapping = gsap.to(this.u.uMix, { value: 1, duration: REDUCED ? .01 : 1.5, ease: 'power2.inOut', onComplete: () => {
        this.u.tA.value = tex; this.u.uMix.value = 0; this.swapping = null; done();
      } });
    });
  }
  setTheme(theme, accent) {
    this.look = STAGE_LOOK[theme];
    this.pu.uMode.value = this.look.mode;
    this.pu.uColor.value.setRGB(...this.look.color);
    this.u.uAccent.value.set(accent);
  }
  setAmbient(mix) {
    this.target.rain = (mix.rain || 0) * 1.4;
    this.target.fire = (mix.fire || 0) * 1.6;
    this.target.wave = (mix.ocean || 0) * 1.6;
    this.target.fly = (mix.forest || 0);
    this.target.music = (mix.music || 0);
  }
  tick() {
    requestAnimationFrame(this.tick);
    if (document.hidden) return;
    const dt = Math.min(this.clock.getDelta(), .05);
    const u = this.u, t = this.target, l = 1 - Math.pow(.02, dt);
    u.uTime.value += REDUCED ? 0 : dt;
    u.uRain.value += (clamp(t.rain, 0, 1) - u.uRain.value) * l * .6;
    u.uFire.value += (clamp(t.fire, 0, 1) - u.uFire.value) * l * .6;
    u.uWave.value += (clamp(t.wave, 0, 1) - u.uWave.value) * l * .6;
    u.uAudio.value += (t.audio - u.uAudio.value) * l * 3;
    u.uMouse.value.x += (t.mx - u.uMouse.value.x) * l;
    u.uMouse.value.y += (t.my - u.uMouse.value.y) * l;
    const flyBoost = t.fly * (this.look.mode ? .6 : 1.2) + t.music * .5;
    this.pu.uAmt.value += ((this.look.amt + flyBoost) - this.pu.uAmt.value) * l * .5;
    if (t.fly > .05 && this.look.mode === 0) this.pu.uMode.value += (1 - this.pu.uMode.value) * l; // rừng -> đom đóm
    else this.pu.uMode.value += (this.look.mode - this.pu.uMode.value) * l;
    this.renderer.render(this.scene, this.cam);
    window.HCY_LEVEL = u.uAudio.value; // nhịp giọng đọc cho room.js
    S.onFrame && S.onFrame(dt);
  }
}

/* ================================================================ AUDIO */
const audio = $('#audio');
let actx, analyser, freq;
function ensureAudioGraph() {
  if (location.protocol === 'file:') return; // file:// làm Web Audio tắt tiếng media -> bỏ hiệu ứng nhịp giọng
  if (IOS) return; // giữ podcast phát tiếp khi khoá màn hình iPhone
  // Audio ở domain khác mà không bật CORS sẽ bị Web Audio tắt tiếng -> chỉ nối khi an toàn
  const cors = DATA.settings.remoteAudioCors === true;
  const sameOrigin = DATA.chapters.every(c => c.episodes.every(e => new URL(ROOT + e.audio, location.href).origin === location.origin));
  if (!sameOrigin && !cors) return;
  if (cors) audio.crossOrigin = 'anonymous';
  if (actx) { actx.state === 'suspended' && actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const src = actx.createMediaElementSource(audio);
    analyser = actx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = .82;
    freq = new Uint8Array(analyser.frequencyBinCount);
    src.connect(analyser); analyser.connect(actx.destination);
  } catch (e) { console.warn('AudioContext', e); }
}
function voiceLevel() {
  if (!analyser || !S.playing) return 0;
  analyser.getByteFrequencyData(freq);
  let s = 0; for (let i = 2; i < 40; i++) s += freq[i];
  return clamp((s / 38 / 255 - .18) * 2.2, 0, 1);
}

/* ================================================================ AMBIENT MIXER */
const ICONS = {
  rain: '<svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 0 1-.6-8A6 6 0 0 1 18 8.5 3.5 3.5 0 0 1 17.5 15"/><path d="M8 18l-1 2M12 17l-1 3M16 18l-1 2"/></svg>',
  ocean: '<svg viewBox="0 0 24 24"><path d="M3 10c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 3 2"/><path d="M3 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 3 2"/></svg>',
  forest: '<svg viewBox="0 0 24 24"><path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/></svg>',
  fire: '<svg viewBox="0 0 24 24"><path d="M12 21a6 6 0 0 0 6-6c0-4-3-6-4-10-2 2-3 4-3 6-1-1-1.5-2-1.5-3C7 10 6 12.5 6 15a6 6 0 0 0 6 6z"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
};
const SHORT = { rain: 'Mưa', ocean: 'Sóng', forest: 'Rừng', fire: 'Lửa', music: 'Nhạc' };
const amb = {};
let mix = {};
const ARC = 2 * Math.PI * 24 * .75;

function buildMixer() {
  const tracks = DATA.settings.ambient.tracks;
  const box = $('#channels');
  box.innerHTML = '';
  tracks.forEach(t => {
    const a = new Audio(ROOT + t.audio); a.loop = true; a.preload = 'none'; a.volume = 0;
    amb[t.id] = a;
    mix[t.id] = mix[t.id] || 0;
    const el = document.createElement('div');
    el.className = 'ch'; el.dataset.id = t.id;
    el.innerHTML = `
      <div class="knob" role="slider" tabindex="0" aria-label="${t.title}" aria-valuemin="0" aria-valuemax="100">
        <svg viewBox="0 0 58 58"><circle class="track" cx="29" cy="29" r="24" stroke-dasharray="${ARC} 999"/><circle class="lvl" cx="29" cy="29" r="24" stroke-dasharray="${ARC} 999"/></svg>
        <span class="ico">${ICONS[t.id] || ICONS.music}</span>
      </div>
      <span class="ch-name">${SHORT[t.id] || t.title}</span><span class="ch-val mono"></span>`;
    box.append(el);
    const knob = $('.knob', el);
    let startY, startV, moved;
    knob.addEventListener('pointerdown', e => { knob.setPointerCapture(e.pointerId); startY = e.clientY; startV = mix[t.id]; moved = false; });
    knob.addEventListener('pointermove', e => {
      if (startY == null) return;
      const dv = (startY - e.clientY) / 120;
      if (Math.abs(startY - e.clientY) > 3) moved = true;
      if (moved) setMix(t.id, clamp(startV + dv, 0, 1));
    });
    knob.addEventListener('pointerup', () => {
      if (!moved) setMix(t.id, mix[t.id] > 0 ? 0 : (el._last || .5), true);
      startY = null;
    });
    knob.addEventListener('wheel', e => { e.preventDefault(); setMix(t.id, clamp(mix[t.id] - e.deltaY / 800, 0, 1)); }, { passive: false });
    knob.addEventListener('keydown', e => {
      const d = { ArrowUp: .05, ArrowRight: .05, ArrowDown: -.05, ArrowLeft: -.05 }[e.key];
      if (d) { e.preventDefault(); setMix(t.id, clamp(mix[t.id] + d, 0, 1)); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMix(t.id, mix[t.id] > 0 ? 0 : (el._last || .5), true); }
    });
  });
  $('#mixerMute').onclick = () => {
    store.data.ambMuted = !store.data.ambMuted;
    applyMix();
    toast(store.data.ambMuted ? 'Đã tắt toàn bộ âm thanh nền' : 'Đã bật lại âm thanh nền');
  };
  $('#mixerReset').onclick = () => {
    store.data.ambMuted = false; store.data.mixAuto = true;
    document.querySelectorAll('.ch').forEach(el => delete el._last);
    followTheme();
    toast('Đã đặt lại: âm thanh nền theo thời gian trong ngày');
  };
  renderMixer();
}
function setMix(id, v, animate) {
  store.data.mixAuto = false;
  if (store.data.ambMuted && v > 0) store.data.ambMuted = false; // chỉnh núm thì bật lại
  const el = $(`.ch[data-id="${id}"]`);
  if (v > 0) el._last = v;
  if (animate && gsap && !REDUCED) {
    const o = { v: mix[id] };
    gsap.to(o, { v, duration: .5, ease: 'power3.out', onUpdate: () => { mix[id] = o.v; applyMix(); } });
    gsap.fromTo($('.ico', el), { scale: .8 }, { scale: 1, duration: .6, ease: 'elastic.out(1, .4)' });
  } else { mix[id] = v; applyMix(); }
}
function followTheme() {
  const f = DATA.settings.ambient.followTheme || {};
  const want = f[S.theme];
  Object.keys(mix).forEach(id => setMixRaw(id, id === want ? .45 : 0));
}
function setMixRaw(id, v) {
  if (!gsap || REDUCED) { mix[id] = v; return applyMix(); }
  const o = { v: mix[id] };
  gsap.to(o, { v, duration: 1.2, ease: 'power2.inOut', onUpdate: () => { mix[id] = o.v; applyMix(); } });
}
let ambientUnlocked = false;
// iOS bỏ qua audio.volume -> chỉnh âm lượng nền bằng GainNode (tạo trong lần chạm đầu tiên)
let ambCtx = null; const ambGain = {};
function unlockAmbient() {
  ambientUnlocked = true;
  if (IOS && !ambCtx && location.protocol !== 'file:') {
    try {
      ambCtx = new (window.AudioContext || window.webkitAudioContext)();
      Object.entries(amb).forEach(([id, a]) => { const g = ambCtx.createGain(); ambCtx.createMediaElementSource(a).connect(g); g.connect(ambCtx.destination); ambGain[id] = g; });
    } catch (e) { console.warn('ambient gain', e); }
  }
  ambCtx && ambCtx.state === 'suspended' && ambCtx.resume();
  applyMix();
}
function applyMix() {
  const master = DATA.settings.ambient.volume ? Math.min(1, DATA.settings.ambient.volume * 4) : .6;
  Object.entries(mix).forEach(([id, v]) => {
    const a = amb[id]; if (!a) return;
    const vol = store.data.ambMuted ? 0 : clamp(v * master, 0, 1);
    if (ambGain[id]) ambGain[id].gain.value = vol; else a.volume = vol;
    const on = v > .005 && !store.data.ambMuted;
    if (on && a.paused && ambientUnlocked) a.play().catch(() => {});
    if (!on && !a.paused) a.pause();
  });
  store.data.mix = { ...mix }; store.save();
  window.HCY_MIX = store.data.ambMuted ? {} : { ...mix }; // room7.js: đồ vật trong phòng theo âm thanh nền
  stage && stage.setAmbient(store.data.ambMuted ? {} : mix);
  renderMixer();
}
function renderMixer() {
  document.querySelectorAll('.ch').forEach(el => {
    const v = mix[el.dataset.id] || 0;
    el.classList.toggle('on', v > .005);
    $('.lvl', el).style.strokeDashoffset = ARC * (1 - v);
    $('.ch-val', el).textContent = v > .005 ? Math.round(v * 100) : 'tắt';
    $('.knob', el).setAttribute('aria-valuenow', Math.round(v * 100));
  });
  const muted = !!store.data.ambMuted;
  $('#mixerBtn .eq').classList.toggle('on', !muted && Object.values(mix).some(v => v > .005));
  $('#mixerBtn').classList.toggle('amb-muted', muted);
  $('#channels').classList.toggle('muted', muted);
  const mb = $('#mixerMute'); mb.setAttribute('aria-pressed', muted); mb.classList.toggle('active', muted);
  $('span', mb).textContent = muted ? 'Bật lại' : 'Tắt hết';
  const f = (DATA.settings.ambient.followTheme || {})[S.theme];
  const fname = (DATA.settings.ambient.tracks.find(t => t.id === f) || {}).title;
  $('#mixerMode').textContent = muted ? 'Đang tắt toàn bộ – mức chỉnh của bạn vẫn được giữ.'
    : store.data.mixAuto ? `Theo thời gian · ${THEME_NAME[S.theme]}${fname ? ' → ' + fname : ''}`
    : 'Tuỳ chỉnh – cửa sổ sẽ đổi theo những gì bạn nghe.';
}

/* ================================================================ THEME + DIAL */
function autoTheme() {
  const h = new Date().getHours(), th = DATA.settings.themeHours || { morning: 5, noon: 11, evening: 17, night: 22 };
  if (h >= th.night || h < th.morning) return 'night';
  if (h >= th.evening) return 'evening';
  if (h >= th.noon) return 'noon';
  return 'morning';
}
const dialPos = deg => { const a = deg * Math.PI / 180; return { x: 75 + 60 * Math.cos(a), y: 58 - 60 * Math.sin(a) }; };
function buildDial() {
  const stops = $('#dialStops'), ticks = $('#dialTicks');
  THEMES.forEach(t => {
    const p = dialPos(THEME_ANGLE[t]);
    const b = document.createElement('button');
    b.setAttribute('role', 'radio'); b.dataset.label = THEME_NAME[t]; b.setAttribute('aria-label', THEME_NAME[t]);
    b.style.left = p.x + 'px'; b.style.top = p.y + 'px';
    b.onclick = () => { store.data.theme = t; store.save(); setTheme(t); };
    b.dataset.theme = t;
    stops.append(b);
    ticks.insertAdjacentHTML('beforeend', `<circle cx="${p.x - 5}" cy="${p.y}" r="2"/>`);
  });
  $('#dialName').parentElement.addEventListener('click', () => { store.data.theme = 'auto'; store.save(); setTheme(autoTheme()); });
  $('#dialName').parentElement.style.cursor = 'pointer';
  $('#dialName').parentElement.title = 'Bấm để theo giờ thực';
}
const dialState = { a: THEME_ANGLE.night };
function moveOrb(theme, instant) {
  const orb = $('#dialOrb');
  const place = () => { const p = dialPos(dialState.a); orb.style.left = p.x + 'px'; orb.style.top = p.y + 'px'; };
  const moon = { morning: '30px', noon: '30px', evening: '11px', night: '5px' }[theme];
  orb.style.setProperty('--moon', moon);
  if (instant || !gsap) { dialState.a = THEME_ANGLE[theme]; place(); return; }
  gsap.to(dialState, { a: THEME_ANGLE[theme], duration: 1.4, ease: 'power3.inOut', onUpdate: place });
}
// room7.js (chế độ video): đổi thời điểm tạm thời, không ghi đè lựa chọn đã lưu
window.HCY_THEME = { set: t => THEMES.includes(t) && setTheme(t), restore: () => setTheme(store.data.theme === 'auto' ? autoTheme() : store.data.theme), list: THEMES };
function setTheme(theme, instant) {
  const changed = theme !== S.theme;
  S.theme = theme;
  const root = document.documentElement;
  if (instant) { root.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => root.style.transition = '')); }
  root.dataset.theme = theme;
  $('#dial').classList.toggle('auto', store.data.theme === 'auto');
  $('#dialName').textContent = THEME_NAME[theme];
  document.querySelectorAll('#dialStops button').forEach(b => b.setAttribute('aria-checked', b.dataset.theme === theme));
  moveOrb(theme, instant);
  const accent = { morning: '#c4552f', noon: '#a8461f', evening: '#e3d36e', night: '#f2c374' }[theme];
  stage && stage.setTheme(theme, accent);
  showScene(instant);
  if (changed && store.data.mixAuto) followTheme();
  if (document.querySelector('.ch')) renderMixer();
  updateThumb();
  if (S.panel === 'library') renderLibrary();
}
// Bản build offline nhúng ảnh dạng data URI (window.HCY_IMAGES) để WebGL đọc được cả khi mở bằng file://
// Ảnh cảnh: assets/lofi-XX-<theme>.webp. XX lấy theo "scene" của chương, nếu không có thì theo số trong "cover"
// (vd. chapter-04.svg → 04), cuối cùng theo số chương; vượt quá số cảnh có sẵn (settings.scenes, mặc định 6) thì quay vòng.
function sceneNo(ch) {
  const total = +DATA.settings?.scenes || 6;
  let n = parseInt(ch.scene ?? /chapter-(\d+)/.exec(ch.cover || '')?.[1] ?? ch.number, 10);
  if (!(n >= 1 && n <= total)) n = ((Math.max(0, n || 0) + total - 1) % total) + 1;
  return pad2(n);
}
/* Bản tóm tắt (all.mp3) là "chương" ảo SUM = -1; S.quick = đang ở chế độ Nghe nhanh */
const SUM = -1;
const chAt = i => i === SUM ? DATA.sumCh : DATA.chapters[i];
const heroIdx = () => S.quick ? SUM : S.ch;
const sceneUrl = (chIdx, theme = S.theme) => { const p = `assets/lofi-${sceneNo(chAt(chIdx))}-${theme}.webp`; return (window.HCY_IMAGES && window.HCY_IMAGES[p]) || ROOT + p; };
function showScene(instant) {
  const url = sceneUrl(S.ch);
  if (stage) stage.show(url, instant);
  else document.body.style.setProperty('--fallback-img', `url("${url}")`);
  // tải trước các cảnh lân cận
  if (stage) [S.ch + 1, S.ch - 1].forEach(i => DATA.chapters[i] && stage.load(sceneUrl(i)));
}

/* ================================================================ CHAPTER / HERO */
let split;
function epKey(ep) { return ep.audio; }
function epDur(ep) { return PEAKS[ep.audio]?.duration || 0; }
function epPos(ep) { return store.data.pos[epKey(ep)] || 0; }
function epDone(ep) { return !!store.data.done[epKey(ep)]; }
function findEp(key) {
  if (DATA.summary && key === DATA.summary.audio) return { ch: SUM, ep: 0 };
  for (let c = 0; c < DATA.chapters.length; c++) {
    const e = DATA.chapters[c].episodes.findIndex(x => x.audio === key);
    if (e >= 0) return { ch: c, ep: e };
  }
  return null;
}
function lastTrack() {
  const l = store.data.last;
  if (!l) return null;
  if (l.audio) return findEp(l.audio);
  return DATA.chapters[l.ch]?.episodes[l.ep] ? { ch: l.ch, ep: l.ep } : null; // dữ liệu lưu kiểu cũ
}
function resumeTarget(ch) {
  const eps = ch.episodes;
  const last = lastTrack();
  if (last && last.ch === (ch === DATA.sumCh ? SUM : DATA.chapters.indexOf(ch)) && !epDone(eps[last.ep])) return last.ep;
  const started = eps.findIndex(e => epPos(e) > 5 && !epDone(e));
  if (started >= 0) return started;
  const fresh = eps.findIndex(e => !epDone(e));
  return fresh >= 0 ? fresh : 0;
}
function renderHero() {
  const ch = chAt(heroIdx());
  const sumDur = S.quick ? epDur(DATA.summary) : 0;
  $('#bignum').textContent = S.quick ? (sumDur ? Math.round(sumDur / 60) + '′' : '') : pad2(ch.number);
  $('#kicker').textContent = S.quick ? 'NGHE NHANH' + (sumDur ? ' · ' + mins(sumDur).replace('′', ' PHÚT') : '') : 'CHƯƠNG ' + pad2(ch.number);
  $('#season').textContent = DATA.series.season || 'Season 01';
  $('#desc').textContent = ch.description || '';
  $('#quote').textContent = ch.quote ? '“' + ch.quote + '”' : '';
  $('#epsCount').textContent = ch.episodes.length + ' tập';
  document.body.classList.toggle('quick', S.quick);
  document.querySelectorAll('.listen-seg button').forEach(b => b.setAttribute('aria-checked', (b.dataset.mode === 'quick') === S.quick));
  document.querySelectorAll('#chTicks button').forEach((b, i) => { b.classList.toggle('cur', !S.quick && i === S.ch); b.setAttribute('aria-current', i === S.ch); });
  if (split) split.revert();
  $('#title').textContent = ch.title.normalize('NFC');
  if (window.SplitText) split = SplitText.create('#title', { type: 'words,chars', wordsClass: 'w' });
  renderCta();
}
function renderCta() {
  const hi = heroIdx(), ch = chAt(hi);
  const cur = S.track && S.track.ch === hi;
  const i = cur ? S.track.ep : resumeTarget(ch);
  const ep = ch.episodes[i];
  const pos = cur && audio.currentTime > 0 ? audio.currentTime : epPos(ep), dur = epDur(ep);
  const cta = $('#cta');
  cta.classList.toggle('is-playing', cur && S.playing);
  if (cur && S.playing) { $('#ctaMain').textContent = 'Đang phát'; $('#ctaSub').textContent = `${ep.id} · còn ${mins(dur - pos)}`; }
  else if (pos > 5) { $('#ctaMain').textContent = 'Nghe tiếp'; $('#ctaSub').textContent = `${ep.id} · còn ${mins(dur - pos)}`; }
  else { $('#ctaMain').textContent = i === 0 || S.quick ? 'Bắt đầu nghe' : 'Nghe ' + ep.id; $('#ctaSub').textContent = MISSING.has(ep.audio) && !LOCAL.has(ep.audio) ? `${ep.id} · chưa có audio` : dur ? `${ep.id} · ${mins(dur)}` : ep.id; }
  cta.dataset.ep = i;
}
function heroIn(dir = 1) {
  if (!gsap || REDUCED) return;
  const tl = gsap.timeline();
  if (split) tl.from(split.chars, { yPercent: 110 * dir, rotate: 6 * dir, duration: .9, ease: 'expo.out', stagger: .018 }, 0);
  tl.from(['.kicker', '#desc', '.cta'], { y: 16, opacity: 0, duration: .7, ease: 'power3.out', stagger: .07 }, .15)
    .from('#bignum', { xPercent: -8 * dir, opacity: 0, duration: 1.1, ease: 'expo.out' }, 0)
    .from('#quote', { opacity: 0, y: 10, duration: 1, ease: 'power2.out' }, .4);
  return tl;
}
async function goChapter(i, opts = {}) {
  i = (i + DATA.chapters.length) % DATA.chapters.length;
  if (S.quick) { S.quick = false; store.data.listen = 'full'; opts.force = true; } // chọn một chương = chuyển sang nghe đầy đủ
  if (i === S.ch && !opts.force) return;
  const dir = i > S.ch ? 1 : -1;
  S.ch = i; store.data.chapter = i; store.data.chapterId = DATA.chapters[i].id; store.save();
  if (gsap && !REDUCED && split) {
    await gsap.to(split.chars, { yPercent: -110 * dir, duration: .45, ease: 'power3.in', stagger: .008 });
  }
  renderHero();
  showScene();
  heroIn(dir);
  if (S.panel === 'drawer') renderEpisodes();
}

/* ================================================================ EPISODES DRAWER */
function renderEpisodes() {
  const ch = DATA.chapters[S.ch];
  $('#drKicker').textContent = 'CHƯƠNG ' + pad2(ch.number);
  $('#drTitle').textContent = ch.title;
  const list = $('#eps'); list.innerHTML = '';
  let done = 0;
  ch.episodes.forEach((ep, i) => {
    const dur = epDur(ep), pos = epPos(ep), isDone = epDone(ep);
    if (isDone) done++;
    const cur = S.track && S.track.ch === S.ch && S.track.ep === i;
    const li = document.createElement('li');
    li.className = 'ep' + (cur ? ' cur' : '') + (cur && S.playing ? ' playing' : '') + (isDone ? ' done' : '');
    li.tabIndex = 0;
    li.innerHTML = `<span class="n"><span>${pad2(i + 1)}</span><span class="eq on"><i></i><i></i><i></i><i></i></span></span>
      <b>${ep.title}${LOCAL.has(ep.audio) ? ' <em class="tag">file máy</em>' : MISSING.has(ep.audio) && !LOCAL.has(ep.audio) ? ' <em class="tag off">chưa có audio</em>' : ''}</b><span class="d">${dur ? mins(dur) : ''}</span>
      <small>${ep.description || ''}</small>
      <span class="prog"><i style="transform:scaleX(${isDone ? 1 : dur ? clamp(pos / dur, 0, 1) : 0})"></i></span>`;
    li.onclick = () => { cur ? togglePlay() : playEpisode(S.ch, i); };
    li.onkeydown = e => { if (e.key === 'Enter') li.onclick(); };
    list.append(li);
  });
  $('#chProgress').textContent = `${done}/${ch.episodes.length} đã nghe`;
}

/* ================================================================ LIBRARY */
function renderLibrary() {
  const grid = $('#libGrid'); grid.innerHTML = '';
  DATA.chapters.forEach((ch, i) => {
    const done = ch.episodes.filter(epDone).length;
    const wrap = document.createElement('div'); wrap.className = 'win-wrap';
    const b = document.createElement('button');
    b.className = 'win' + (i === S.ch ? ' cur' : '');
    b.innerHTML = `<span class="img" style="background-image:url('${sceneUrl(i)}')"></span>
      <span class="num">${pad2(ch.number)}</span>
      <span class="state">${done === ch.episodes.length ? 'đã nghe' : done + '/' + ch.episodes.length}</span>
      <b>${ch.title}</b><small>${ch.quote || ''}</small>
      <span class="bar-p"><i style="width:${done / ch.episodes.length * 100}%"></i></span>`;
    b.onclick = () => { closePanel(); goChapter(i); };
    wrap.append(b);
    const ri = resumeTarget(ch), rep = ch.episodes[ri], rpos = epPos(rep);
    if (rpos > 5 && !epDone(rep)) {
      const go = document.createElement('button');
      go.className = 'win-play';
      go.innerHTML = `<span class="pp"><i></i><i></i></span><span>Nghe tiếp ${rep.id} · còn ${mins(epDur(rep) - rpos)}</span>`;
      go.onclick = () => { closePanel(); playEpisode(i, ri); };
      wrap.append(go);
    }
    grid.append(wrap);
  });
}

/* ================================================================ FILE TRÊN MÁY */
const LOCAL = new Map(); // audio path -> blob URL (chỉ trong phiên này)
const MISSING = new Set(); // audio không mở được (chưa có file)
function srcFor(ep) { return LOCAL.get(ep.audio) || ROOT + ep.audio; }
function attachLocal(files) {
  files = [...files]; if (!files.length) return;
  const ch = DATA.chapters[S.ch];
  const pairs = [];
  if (files.length === 1) {
    const i = S.track && S.track.ch === S.ch ? S.track.ep : resumeTarget(ch);
    pairs.push([ch.episodes[i], files[0]]);
  } else {
    for (const f of files) {
      const stem = f.name.replace(/\.[^.]+$/, '').toLowerCase();
      let ep = DATA.chapters.flatMap(c => c.episodes).find(e => e.audio.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase() === stem);
      if (!ep) { const m = stem.match(/ep[ _-]*0*(\d+)/); if (m) ep = ch.episodes.find((e, k) => +e.id.replace(/\D/g, '') === +m[1] || k + 1 === +m[1]); }
      if (ep) pairs.push([ep, f]);
    }
  }
  for (const [ep, f] of pairs) {
    if (LOCAL.has(ep.audio)) URL.revokeObjectURL(LOCAL.get(ep.audio));
    LOCAL.set(ep.audio, URL.createObjectURL(f));
  }
  const miss = files.length - pairs.length;
  toast(pairs.length ? `Đã gắn ${pairs.length} file${miss ? `, ${miss} file không khớp tên EP` : ''}` : 'Không khớp được file nào – đặt tên theo EP, vd. EP03.mp3');
  if (S.track) {
    const cur = chAt(S.track.ch).episodes[S.track.ep];
    if (pairs.some(([e]) => e === cur)) { const t = audio.currentTime, playing = !audio.paused; audio.src = srcFor(cur); audio.addEventListener('loadedmetadata', () => { audio.currentTime = t; playing && audio.play().catch(() => {}); }, { once: true }); }
  }
  renderEpisodes();
}

/* ================================================================ LỊCH SỬ */
const rtf = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });
function ago(ts) {
  const s = (ts - Date.now()) / 1000;
  for (const [u, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u);
  return 'vừa xong';
}
function recentList() {
  const hist = store.data.hist || {};
  return DATA.chapters.flatMap((ch, ci) => ch.episodes.map((ep, ei) => ({ ch, ep, ci, ei, at: hist[ep.audio] })))
    .filter(x => x.at).sort((a, b) => b.at - a.at).slice(0, 8);
}
function renderRecent() {
  const items = recentList(), box = $('#recent');
  $('#recentWrap').hidden = !items.length;
  box.innerHTML = '';
  items.forEach(({ ch, ep, ci, ei, at }) => {
    const dur = epDur(ep), pos = epPos(ep), done = epDone(ep);
    const b = document.createElement('button');
    b.className = 'rc';
    b.innerHTML = `<span class="rc-img" style="background-image:url('${sceneUrl(ci)}')"></span>
      <span class="rc-txt"><b></b><small class="mono">${ep.id} · Ch.${pad2(ch.number)} · ${done ? 'đã nghe xong' : 'còn ' + mins(dur - pos)}</small><small>${ago(at)}</small></span>
      <span class="rc-p"><i style="width:${done ? 100 : dur ? clamp(pos / dur, 0, 1) * 100 : 0}%"></i></span>`;
    $('b', b).textContent = ep.title;
    b.onclick = () => { closePanel(); playEpisode(ci, ei, done ? 0 : undefined); };
    box.append(b);
  });
}

/* ================================================================ ĐANG NGHE */
function renderNow() {
  if (!S.track) return;
  const ch = chAt(S.track.ch), ep = ch.episodes[S.track.ep];
  $('#nvKicker').textContent = S.track.ch === SUM ? 'ĐANG NGHE · BẢN TÓM TẮT' : `ĐANG NGHE · CHƯƠNG ${pad2(ch.number)} · ${ep.id}`;
  $('#nvTitle').textContent = ep.title;
  $('#nvDesc').textContent = ep.description || ch.description || '';
  $('#nowArtImg').style.backgroundImage = `url('${sceneUrl(S.track.ch)}')`;
  $('#nvDur').textContent = fmt(S.track.dur);
  $('#nvCur').textContent = fmt(audio.currentTime);
  $('#markAt').textContent = fmt(Math.max(0, audio.currentTime - 2));
  $('#markForm').hidden = true;
  renderMarks();
}
function nowIn(el) {
  const tl = gsap.timeline();
  tl.from(el, { opacity: 0, duration: .45, ease: 'power2.out' });
  // ảnh bìa bay từ thanh phát lên (FLIP)
  const from = $('#thumb').getBoundingClientRect(), art = $('#nowArt'), to = art.getBoundingClientRect();
  if (from.width && to.width) tl.from(art, { x: from.left - to.left, y: from.top - to.top, scaleX: from.width / to.width, scaleY: from.height / to.height, transformOrigin: '0 0', borderRadius: 40, duration: .9, ease: 'expo.out' }, 0);
  tl.from(['#nvKicker', '#nvTitle', '#nvDesc', '.marks'], { y: 24, opacity: 0, duration: .7, ease: 'power3.out', stagger: .06 }, .15)
    .from('.now-bottom', { y: 30, opacity: 0, duration: .7, ease: 'power3.out' }, .25);
  waveReveal();
  return tl;
}

/* ================================================================ TẬP TIẾP THEO */
const UPNEXT_SEC = 5;
const UN = { target: null, timer: null, tick: null, tween: null };
const autoNext = () => store.data.autoNext ?? (DATA.settings.autoplayNext !== false);
function nextOf(t) {
  if (t.ch === SUM) return { ch: 0, ep: 0 };
  let { ch, ep } = t; ep++;
  if (ep >= DATA.chapters[ch].episodes.length) { ch++; ep = 0; }
  return DATA.chapters[ch] ? { ch, ep } : null;
}
function upNext() {
  const target = nextOf(S.track);
  if (!target) return toast('Bạn đã nghe hết mùa này. Cảm ơn đã đồng hành.');
  const ch = DATA.chapters[target.ch], ep = ch.episodes[target.ep];
  const fromSum = S.track.ch === SUM, newChapter = target.ch !== S.track.ch;
  UN.target = target;
  const el = $('#upnext');
  $('#unTitle').textContent = ep.title;
  $('#unSub').textContent = `${ep.id} · ${newChapter ? 'Sang chương ' + pad2(ch.number) + ' – ' + ch.title : 'Chương ' + pad2(ch.number)}${epDur(ep) ? ' · ' + mins(epDur(ep)) : ''}`;
  $('#unAuto').checked = autoNext();
  el.hidden = false;
  if (gsap && !REDUCED) gsap.fromTo(el, { y: 30, opacity: 0, scale: .96 }, { y: 0, opacity: 1, scale: 1, duration: .6, ease: 'expo.out' });
  autoNext() && !fromSum ? startCountdown() : idleUpNext();
  if (fromSum) $('#unKicker').textContent = 'MUỐN NGHE KỸ HƠN? BẮT ĐẦU BẢN ĐẦY ĐỦ';
  $('#unPlay').focus({ preventScroll: true });
}
function startCountdown() {
  clearCountdown();
  const el = $('#upnext'), ring = $('#unRing'), C = 2 * Math.PI * 21;
  el.classList.add('counting'); el.classList.remove('idle');
  $('#unKicker').textContent = 'TẬP TIẾP THEO';
  ring.style.strokeDasharray = C;
  let left = UPNEXT_SEC;
  $('#unCount').textContent = left;
  // setTimeout thay vì rAF: vẫn chạy khi khoá màn hình / tab ẩn
  UN.tick = setInterval(() => { left = Math.max(0, left - 1); $('#unCount').textContent = left; }, 1000);
  UN.timer = setTimeout(() => playUpNext(), UPNEXT_SEC * 1000);
  if (gsap && !REDUCED) UN.tween = gsap.fromTo(ring, { strokeDashoffset: 0 }, { strokeDashoffset: C, duration: UPNEXT_SEC, ease: 'none' });
  else ring.style.strokeDashoffset = 0;
}
function idleUpNext() {
  clearCountdown();
  const el = $('#upnext');
  el.classList.remove('counting'); el.classList.add('idle');
  $('#unKicker').textContent = 'ĐÃ HẾT TẬP · NGHE TIẾP?';
  $('#unRing').style.strokeDashoffset = 0;
}
function clearCountdown() {
  clearTimeout(UN.timer); clearInterval(UN.tick); UN.tween && UN.tween.kill();
  UN.timer = UN.tick = UN.tween = null;
}
function closeUpNext() {
  clearCountdown();
  const el = $('#upnext');
  if (el.hidden) return;
  UN.target = null;
  if (gsap && !REDUCED) gsap.to(el, { y: 20, opacity: 0, duration: .25, ease: 'power2.in', onComplete: () => { el.hidden = true; } });
  else el.hidden = true;
}
function playUpNext() {
  const t = UN.target; closeUpNext();
  if (t) playEpisode(t.ch, t.ep, 0);
}
function stopUpNext() {
  closeUpNext();
  toast('Đã dừng. Bấm phát khi bạn muốn nghe tiếp.');
}
const upNextOpen = () => !$('#upnext').hidden && UN.target;

/* ================================================================ PANELS */
const PANELS = {
  drawer: { el: '#drawer', btn: ['#epsBtn', '#queueBtn'], veil: true, render: renderEpisodes,
    in: el => gsap.timeline().from(el, { x: 60, opacity: 0, duration: .6, ease: 'expo.out' }).from('.ep', { x: 24, opacity: 0, duration: .5, ease: 'power3.out', stagger: .045 }, .1) },
  library: { el: '#library', btn: ['#libraryBtn'], veil: false, render: () => { renderRecent(); renderLibrary(); },
    in: el => gsap.timeline().from(el, { opacity: 0, scale: .985, duration: .5, ease: 'power3.out' }).from('.win-wrap', { y: 40, opacity: 0, duration: .8, ease: 'expo.out', stagger: { each: .06, from: 'start' } }, .05).from('.rc', { x: 30, opacity: 0, duration: .6, ease: 'power3.out', stagger: .05 }, .05).from('.lib-head', { y: 14, opacity: 0, duration: .6 }, 0) },
  now: { el: '#now', btn: ['#nowBtn'], veil: false, render: renderNow, in: nowIn },
  mixer: { el: '#mixer', btn: ['#mixerBtn'], veil: false, render: () => {},
    in: el => gsap.timeline().from(el, { opacity: 0, y: -10, scale: .96, duration: .45, ease: 'back.out(1.6)' }).from('.ch', { y: 14, opacity: 0, duration: .5, ease: 'power3.out', stagger: .05 }, .05) },
};
function openPanel(name) {
  if (S.panel === name) return closePanel();
  if (S.panel) closePanel(true);
  const p = PANELS[name], el = $(p.el);
  p.render();
  el.hidden = false;
  el.style.pointerEvents = '';
  $('#veil').hidden = !p.veil;
  p.btn.forEach(b => $(b).setAttribute('aria-expanded', 'true'));
  S.panel = name;
  if (gsap && !REDUCED) p.in(el);
  const f = name === 'now' ? $('#nvPlay') : el.querySelector('.ep, .rc, .win, .knob, [data-close]');
  f && f.focus({ preventScroll: true });
}
function closePanel(instant) {
  if (!S.panel) return;
  const p = PANELS[S.panel], el = $(p.el);
  p.btn.forEach(b => $(b).setAttribute('aria-expanded', 'false'));
  $('#veil').hidden = true;
  S.panel = null;
  el.style.pointerEvents = 'none';
  if (gsap && !REDUCED && !instant) gsap.to(el, { opacity: 0, y: p === PANELS.mixer ? -8 : 0, x: p === PANELS.drawer ? 40 : 0, yPercent: p === PANELS.now ? 6 : 0, duration: .25, ease: 'power2.in', onComplete: () => { el.hidden = true; gsap.set(el, { clearProps: 'all' }); } });
  else { el.hidden = true; el.style.pointerEvents = ''; }
}

/* ================================================================ PLAYER */
function updateThumb() {
  if (!S.track) return;
  $('#thumb').style.backgroundImage = `url('${sceneUrl(S.track.ch)}')`;
}
function showBar() {
  if (S.barShown) return;
  S.barShown = true;
  $('#bar').classList.add('shown');
}
function loadTrack(chI, epI, { autoplay = true, from } = {}) {
  if (upNextOpen()) closeUpNext();
  ensureAudioGraph();
  const ch = chAt(chI), ep = ch.episodes[epI];
  const same = S.track && S.track.ch === chI && S.track.ep === epI;
  S.track = { ch: chI, ep: epI, peaks: shapePeaks(PEAKS[ep.audio]?.peaks || []), dur: epDur(ep) };
  store.data.last = { audio: ep.audio }; store.save();
  if (!same) {
    audio.src = srcFor(ep);
    const start = from != null ? from : (epDone(ep) ? 0 : epPos(ep));
    audio.addEventListener('loadedmetadata', () => { if (start) audio.currentTime = start; renderCta(); }, { once: true });
    waveReveal();
  }
  audio.playbackRate = store.data.speed;
  $('#nowTitle').textContent = ep.title;
  $('#nowSub').textContent = chI === SUM ? `${ep.id} · cả ${DATA.chapters.length - 1} chương` : `${ep.id} · Chương ${pad2(ch.number)}`;
  $('#tDur').textContent = fmt(S.track.dur);
  updateThumb();
  showBar();
  mediaSession(ch, ep);
  S.userPlay = autoplay;
  if (autoplay) audio.play().catch(() => {});
  renderCta();
  if (S.panel === 'drawer') renderEpisodes();
  if (S.panel === 'now' && !same) { renderNow(); if (gsap && !REDUCED) gsap.from(['#nvTitle', '#nvDesc'], { y: 16, opacity: 0, duration: .6, ease: 'power3.out', stagger: .05 }); }
}
function shapePeaks(p) {
  if (!p.length) return p;
  const sorted = [...p].sort((a, b) => a - b), lo = sorted[Math.floor(p.length * .04)], hi = sorted[Math.floor(p.length * .98)] || 1;
  return p.map(v => Math.pow(clamp((v - lo) / (hi - lo || 1), 0, 1), 1.6) * .92 + .08);
}
function playEpisode(chI, epI, from) {
  if (chI === SUM) { if (!S.quick) setQuick(true); }
  else if (chI !== S.ch || S.quick) goChapter(chI);
  loadTrack(chI, epI, { from });
}
function togglePlay() {
  if (upNextOpen()) return playUpNext();
  ensureAudioGraph();
  if (!S.track) return loadTrack(heroIdx(), resumeTarget(chAt(heroIdx())));
  const cur = chAt(S.track.ch).episodes[S.track.ep];
  if (MISSING.has(cur.audio) && !LOCAL.has(cur.audio)) return toast(`${cur.id} chưa có audio – tập này sẽ sớm lên sóng.`);
  audio.paused ? audio.play().catch(() => {}) : audio.pause();
}
function step(d) {
  if (!S.track || S.track.ch === SUM) return;
  let { ch, ep } = S.track; ep += d;
  if (ep >= DATA.chapters[ch].episodes.length) { ch++; ep = 0; }
  if (ep < 0) { ch--; if (ch < 0) return; ep = DATA.chapters[ch].episodes.length - 1; }
  if (!DATA.chapters[ch]) return;
  playEpisode(ch, ep, 0);
}
function savePos() {
  if (!S.track) return;
  const ep = chAt(S.track.ch).episodes[S.track.ep];
  store.data.pos[ep.audio] = audio.currentTime;
  if (audio.currentTime > 3) (store.data.hist ||= {})[ep.audio] = Date.now();
  if (S.track.dur && audio.currentTime > S.track.dur - 15) store.data.done[ep.audio] = true;
  store.save();
}
function setPlaying(p) {
  S.playing = p;
  for (const b of [$('#play'), $('#nvPlay')]) { b.classList.toggle('is-playing', p); b.setAttribute('aria-label', p ? 'Tạm dừng' : 'Phát'); }
  renderCta();
  if (S.panel === 'drawer') document.querySelectorAll('.ep.cur').forEach(e => e.classList.toggle('playing', p));
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = p ? 'playing' : 'paused';
}
function mediaSession(ch, ep) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: ep.title, artist: DATA.series.author || DATA.series.title, album: ch.title,
    artwork: [{ src: new URL(sceneUrl(ch === DATA.sumCh ? SUM : DATA.chapters.indexOf(ch)), location.href).href, sizes: '960x540', type: 'image/webp' }] });
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => audio.play()); ms.setActionHandler('pause', () => audio.pause());
  ms.setActionHandler('previoustrack', () => step(-1)); ms.setActionHandler('nexttrack', () => step(1));
  ms.setActionHandler('seekbackward', () => audio.currentTime -= 15); ms.setActionHandler('seekforward', () => audio.currentTime += 30);
}

/* ---------- Waveform (thanh phát + màn hình Đang nghe) ---------- */
const W = { reveal: 1 };
function waveReveal() {
  if (!gsap || REDUCED) { W.reveal = 1; return; }
  W.reveal = 0; gsap.to(W, { reveal: 1, duration: 1.4, ease: 'power3.out' });
}
const curMarks = () => { if (!S.track) return []; const ep = chAt(S.track.ch).episodes[S.track.ep]; return (store.data.marks ||= {})[ep.audio] ||= []; };
class WaveView {
  constructor(canvas, tip, { bar = 2, gap = 1.6, mirror = false } = {}) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.tip = tip; this.o = { bar, gap, mirror }; this.hover = -1; this.drag = false;
    canvas.addEventListener('pointermove', e => { this.hover = this.frac(e); this.showTip(e); if (this.drag) this.seek(this.hover); });
    canvas.addEventListener('pointerleave', () => { this.hover = -1; tip.parentElement.classList.remove('hover'); });
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId); this.drag = true;
      const m = this.nearMark(this.frac(e));
      this.seek(m ? m.t / S.track.dur : this.frac(e));
    });
    canvas.addEventListener('pointerup', () => { this.drag = false; savePos(); });
    canvas.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { audio.currentTime += 10; e.preventDefault(); }
      if (e.key === 'ArrowLeft') { audio.currentTime -= 10; e.preventDefault(); }
    });
  }
  frac(e) { const r = this.c.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); }
  seek(f) { if (S.track?.dur) audio.currentTime = f * S.track.dur; }
  nearMark(f) {
    const d = S.track?.dur; if (!d) return null;
    const px = this.c.getBoundingClientRect().width || 1;
    return curMarks().find(m => Math.abs(m.t / d - f) * px < 7) || null;
  }
  showTip(e) {
    const m = this.nearMark(this.hover);
    this.tip.textContent = m ? fmt(m.t) + (m.note ? ' · ' + m.note : ' · đã đánh dấu') : fmt(this.hover * (S.track?.dur || 0));
    const pr = this.c.parentElement.getBoundingClientRect();
    this.tip.style.left = clamp(e.clientX - pr.left, 40, pr.width - 40) + 'px';
    this.c.parentElement.classList.add('hover');
  }
  draw(ink, acc) {
    const c = this.c, ctx = this.ctx, r = c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return;
    if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
    const w = c.width, h = c.height, mirror = this.o.mirror;
    ctx.clearRect(0, 0, w, h);
    const peaks = S.track?.peaks || [];
    const bw = this.o.bar * dpr, gap = this.o.gap * dpr, n = Math.floor(w / (bw + gap));
    const dur = S.track?.dur || 0, prog = dur ? audio.currentTime / dur : 0, hov = this.hover;
    const mid = mirror ? h * .68 : h / 2;
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const pi = f * (peaks.length - 1), a = Math.floor(pi), b = Math.min(peaks.length - 1, a + 1);
      const v = peaks.length ? peaks[a] + (peaks[b] - peaks[a]) * (pi - a) : .15;
      const rv = clamp((W.reveal * 1.3 - f * .3), 0, 1);
      const x = i * (bw + gap);
      ctx.fillStyle = f <= prog ? acc : ink;
      const al = f <= prog ? 1 : (hov >= 0 && f <= hov ? .55 : .24);
      if (mirror) {
        const top = Math.max(2 * dpr, v * mid * .92 * rv), bot = top * .42;
        ctx.globalAlpha = al; ctx.fillRect(x, mid - top, bw, top);
        ctx.globalAlpha = al * .35; ctx.fillRect(x, mid + 2 * dpr, bw, bot);
      } else {
        const bh = Math.max(2 * dpr, v * h * rv);
        ctx.globalAlpha = al; ctx.fillRect(x, (h - bh) / 2, bw, bh);
      }
    }
    // dấu khoảnh khắc
    if (dur) {
      ctx.globalAlpha = 1; ctx.fillStyle = acc;
      for (const m of curMarks()) {
        const x = m.t / dur * w, rr = (mirror ? 4 : 2.6) * dpr;
        ctx.globalAlpha = .5; ctx.fillRect(x - .5 * dpr, rr * 2, 1 * dpr, (mirror ? mid : h) - rr * 2);
        ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(x, rr + dpr, rr, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}
const barWave = new WaveView($('#wave'), $('#tip'));
const bigWave = new WaveView($('#bigWave'), $('#bigTip'), { bar: 3, gap: 2, mirror: true });

/* ---------- Đánh dấu khoảnh khắc ---------- */
function addMark(note = '') {
  if (!S.track) return toast('Hãy phát một tập trước đã');
  const t = Math.max(0, audio.currentTime - 2); // lùi 2s để không lỡ đầu câu
  const list = curMarks();
  if (list.some(m => Math.abs(m.t - t) < 4)) return toast('Khoảnh khắc này đã được lưu');
  list.push({ t, note: note.trim(), at: Date.now() });
  list.sort((a, b) => a.t - b.t);
  store.save();
  renderMarks();
  toast('Đã lưu khoảnh khắc ' + fmt(t));
  if (gsap && !REDUCED) gsap.fromTo('#markBtn svg', { scale: .6, rotate: -12 }, { scale: 1, rotate: 0, duration: .7, ease: 'elastic.out(1,.4)' });
}
function renderMarks() {
  const ol = $('#markList'); if (!ol) return;
  const list = curMarks();
  ol.innerHTML = list.length ? '' : '<li class="empty">Nghe thấy câu nào chạm vào mình, bấm “Đánh dấu” (hoặc phím B) để giữ lại.</li>';
  list.forEach((m, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<button class="mk-go"><span class="mono">${fmt(m.t)}</span><span class="mk-note"></span></button><button class="mk-del" aria-label="Xoá dấu ${fmt(m.t)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
    $('.mk-note', li).textContent = m.note || 'Khoảnh khắc không ghi chú';
    $('.mk-go', li).onclick = () => { audio.currentTime = m.t; audio.paused && audio.play().catch(() => {}); };
    $('.mk-del', li).onclick = () => { list.splice(i, 1); store.save(); renderMarks(); };
    ol.append(li);
  });
}

/* ---------- Thông báo nhỏ ---------- */
let toastT;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ================================================================ WIRING */
function wire() {
  $('#cta').onclick = () => {
    const i = +$('#cta').dataset.ep;
    if (S.track && S.track.ch === heroIdx()) return togglePlay();
    loadTrack(heroIdx(), i);
  };
  $('#play').onclick = togglePlay;
  $('#back').onclick = () => audio.currentTime -= 15;
  $('#fwd').onclick = () => audio.currentTime += 30;
  $('#chPrev').onclick = () => goChapter(S.ch - 1);
  $('#chNext').onclick = () => goChapter(S.ch + 1);
  $('#fromStart').onclick = () => { closePanel(); playEpisode(S.ch, 0, 0); };
  $('#nowBtn').onclick = () => openPanel('now');
  $('#nvPlay').onclick = togglePlay;
  $('#nvBack').onclick = () => audio.currentTime -= 15;
  $('#nvFwd').onclick = () => audio.currentTime += 30;
  $('#nvPrev').onclick = () => step(-1);
  $('#nvNext').onclick = () => step(1);
  $('#markBtn').onclick = () => addMark();
  $('#unNow').onclick = $('#unPlay').onclick = () => playUpNext();
  $('#unStop').onclick = () => stopUpNext();
  // bấm vào phần thân thẻ (không phải nút) cũng huỷ việc tự chuyển
  $('#upnext').addEventListener('click', e => { if (!e.target.closest('button, label') && UN.timer) { idleUpNext(); toast('Đã huỷ tự chuyển tập'); } });
  $('#unAuto').onchange = e => {
    store.data.autoNext = e.target.checked; store.save();
    if (e.target.checked && upNextOpen()) startCountdown(); else idleUpNext();
    toast(e.target.checked ? 'Sẽ tự chuyển tập sau 5 giây' : 'Đã tắt tự chuyển tập');
  };
  $('#markAdd').onclick = () => { const f = $('#markForm'); f.hidden = false; $('#markNote').value = ''; $('#markNote').focus(); };
  $('#markForm').onsubmit = e => { e.preventDefault(); addMark($('#markNote').value); $('#markForm').hidden = true; };
  $('#pickLocal').onclick = () => $('#localFiles').click();
  $('#localFiles').onchange = e => { attachLocal(e.target.files); e.target.value = ''; };
  $('#clearHist').onclick = () => {
    if (!confirm('Xoá lịch sử và tiến độ nghe trên trình duyệt này? Các khoảnh khắc đã đánh dấu vẫn được giữ.')) return;
    Object.assign(store.data, { pos: {}, done: {}, hist: {}, last: null }); store.save();
    renderRecent(); renderLibrary(); renderCta(); toast('Đã xoá lịch sử nghe');
  };
  // vuốt lên trên thanh phát (mobile) -> mở Đang nghe; vuốt xuống trên Đang nghe -> thu nhỏ
  const swipe = (el, dir, fn) => { let y0 = null; el.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true }); el.addEventListener('touchend', e => { if (y0 != null && (e.changedTouches[0].clientY - y0) * dir > 50) fn(); y0 = null; }); };
  swipe($('#bar'), -1, () => S.panel !== 'now' && S.track && openPanel('now'));
  swipe($('.now-grid'), 1, () => S.panel === 'now' && closePanel());
  $('#epsBtn').onclick = () => openPanel('drawer');
  $('#queueBtn').onclick = () => openPanel('drawer');
  $('#libraryBtn').onclick = () => openPanel('library');
  $('#mixerBtn').onclick = () => openPanel('mixer');
  $('#veil').onclick = () => closePanel();
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => closePanel());
  document.addEventListener('pointerdown', e => {
    if (!ambientUnlocked || (ambCtx && ambCtx.state === 'suspended')) unlockAmbient();
    if (S.panel === 'mixer' && !e.target.closest('#mixer, #mixerBtn')) closePanel();
  });

  const ticks = $('#chTicks');
  DATA.chapters.forEach((c, i) => {
    const b = document.createElement('button'); b.setAttribute('aria-label', `Chương ${c.number}: ${c.title}`); b.title = c.title; b.dataset.n = pad2(c.number);
    b.onclick = () => goChapter(i); ticks.append(b);
  });

  const SPEEDS = [1, 1.25, 1.5, 1.75, 2, .75];
  const sp = $('#speed');
  const showSpeed = () => sp.textContent = store.data.speed + '×';
  sp.onclick = () => { store.data.speed = SPEEDS[(SPEEDS.indexOf(store.data.speed) + 1) % SPEEDS.length]; audio.playbackRate = store.data.speed; store.save(); showSpeed(); };
  showSpeed();

  const SLEEP = [0, 15, 30, 60, 'ep'];
  $('#sleep').onclick = () => {
    S.sleep = SLEEP[(SLEEP.indexOf(S.sleep) + 1) % SLEEP.length];
    clearTimeout(S.sleepTimer);
    $('#sleepTxt').textContent = S.sleep === 'ep' ? 'EP' : S.sleep || '';
    $('#sleep').setAttribute('aria-label', S.sleep ? `Hẹn giờ dừng: ${S.sleep === 'ep' ? 'hết tập' : S.sleep + ' phút'}` : 'Hẹn giờ dừng');
    if (typeof S.sleep === 'number' && S.sleep) S.sleepTimer = setTimeout(() => { audio.pause(); S.sleep = 0; $('#sleepTxt').textContent = ''; }, S.sleep * 60000);
  };

  const vol = $('#volume');
  vol.value = audio.volume = store.data.vol;
  vol.oninput = () => { audio.volume = +vol.value; audio.muted = false; store.data.vol = +vol.value; store.save(); $('#mute').classList.toggle('muted', !+vol.value); };
  $('#mute').onclick = () => { audio.muted = !audio.muted; $('#mute').classList.toggle('muted', audio.muted); };

  audio.addEventListener('play', () => setPlaying(true));
  audio.addEventListener('error', () => {
    if (!S.track || !audio.getAttribute('src')) return;
    const ep = chAt(S.track.ch).episodes[S.track.ep];
    MISSING.add(ep.audio);
    setPlaying(false);
    if (S.userPlay) toast(`${ep.id} chưa có audio – tập này sẽ sớm lên sóng.`);
    if (S.panel === 'drawer') renderEpisodes();
    renderCta();
  });
  audio.addEventListener('loadedmetadata', () => { if (S.track) MISSING.delete(chAt(S.track.ch).episodes[S.track.ep].audio); });
  audio.addEventListener('pause', () => { setPlaying(false); savePos(); });
  audio.addEventListener('ended', () => {
    savePos();
    if (S.sleep === 'ep') { S.sleep = 0; $('#sleepTxt').textContent = ''; return; }
    upNext();
  });
  let lastSave = 0;
  audio.addEventListener('timeupdate', () => {
    $('#tCur').textContent = fmt(audio.currentTime);
    const pct = S.track?.dur ? Math.round(audio.currentTime / S.track.dur * 100) : 0;
    for (const c of [barWave.c, bigWave.c]) { c.setAttribute('aria-valuenow', pct); c.setAttribute('aria-valuetext', fmt(audio.currentTime)); }
    if (S.panel === 'now') { $('#nvCur').textContent = fmt(audio.currentTime); $('#markAt').textContent = fmt(Math.max(0, audio.currentTime - 2)); }
    if (performance.now() - lastSave > 5000) { lastSave = performance.now(); savePos(); renderCta(); }
  });
  audio.addEventListener('durationchange', () => { if (S.track && isFinite(audio.duration)) { S.track.dur = audio.duration; $('#tDur').textContent = fmt(audio.duration); } });

  addEventListener('keydown', e => {
    if (e.key === 'Escape') return upNextOpen() ? stopUpNext() : closePanel();
    if (e.target.closest('input, textarea, select, [role=slider]')) return;
    if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); togglePlay(); }
    else if (e.key === 'Escape') closePanel();
    else if (e.key === 'ArrowRight' && !S.panel) audio.currentTime += 30;
    else if (e.key === 'ArrowLeft' && !S.panel) audio.currentTime -= 15;
    else if (e.key.toLowerCase() === 'l') openPanel('library');
    else if (e.key.toLowerCase() === 'e') openPanel('drawer');
    else if (e.key.toLowerCase() === 'm') openPanel('mixer');
    else if (e.key.toLowerCase() === 'n' && S.track) openPanel('now');
    else if (e.key.toLowerCase() === 'b') addMark();
  });
  addEventListener('beforeunload', savePos);

  const tickClock = () => {
    const d = new Date(); $('#clock').textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (store.data.theme === 'auto' && autoTheme() !== S.theme) setTheme(autoTheme());
  };
  tickClock(); setInterval(tickClock, 20000);

  S.onFrame = () => {
    if (stage) stage.target.audio = voiceLevel();
    if (!S.barShown) return;
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue('--ink').trim(), acc = cs.getPropertyValue('--accent').trim();
    barWave.draw(ink, acc);
    if (S.panel === 'now') bigWave.draw(ink, acc);
  };
}

/* ================================================================ NGHE NHANH / ĐẦY ĐỦ + MÀN HÌNH CHÀO */
function setQuick(q, { swap } = {}) {
  S.quick = q; store.data.listen = q ? 'quick' : 'full'; store.save();
  renderHero(); heroIn();
  if (S.panel === 'drawer' && q) closePanel();
  // swap: đổi luôn bài đang phát (đang nghe thì phát tiếp bản kia từ chỗ đã dừng)
  if (swap && (!S.track || (S.track.ch === SUM) !== q)) {
    const wasPlaying = !audio.paused, hi = heroIdx();
    loadTrack(hi, resumeTarget(chAt(hi)), { autoplay: wasPlaying });
  }
}
const totalHours = () => DATA.chapters.reduce((s, c) => s + c.episodes.reduce((a, e) => a + epDur(e), 0), 0) / 3600;
const nEps = () => DATA.chapters.reduce((s, c) => s + c.episodes.length, 0);
function buildListen() {
  if (!DATA.summary) return;
  const seg = document.createElement('div');
  seg.className = 'listen-seg'; seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'Cách nghe');
  const h = totalHours();
  seg.innerHTML = `<button role="radio" data-mode="quick"><b>Nghe nhanh</b><small class="mono">${mins(epDur(DATA.summary))}</small></button>
    <button role="radio" data-mode="full"><b>Nghe đầy đủ</b><small class="mono">${nEps()} tập${h ? ' · ' + h.toFixed(1).replace('.', ',') + ' giờ' : ''}</small></button>`;
  seg.onclick = e => { const b = e.target.closest('button'); if (b && (b.dataset.mode === 'quick') !== S.quick) setQuick(b.dataset.mode === 'quick', { swap: true }); };
  $('#hero').prepend(seg);
}
function showWelcome() {
  const page = document.body.classList.contains('v7') ? 'room' : 'simple';
  const h = totalHours();
  const el = document.createElement('div');
  el.className = 'welcome'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'wcTitle');
  el.innerHTML = `<form class="wc-card">
    <p class="mono kicker-s">${(DATA.series.season || 'SEASON 01').toUpperCase()} · PODCAST</p>
    <h2 id="wcTitle">${DATA.series.title || 'Học cách yêu – Học cách sống'}</h2>
    <fieldset><legend>Bạn muốn nghe thế nào?</legend>
      <label class="wc-opt"><input type="radio" name="listen" value="quick" checked><span><b>Nghe nhanh</b><small class="mono">${mins(epDur(DATA.summary))} · một lần nghe</small><em>Một bản liền mạch đi qua cả ${DATA.chapters.length - 1} chương. Hợp khi bạn muốn nắm ý chính.</em></span></label>
      <label class="wc-opt"><input type="radio" name="listen" value="full"><span><b>Nghe đầy đủ</b><small class="mono">${nEps()} tập${h ? ' · ' + h.toFixed(1).replace('.', ',') + ' giờ' : ''}</small><em>Đi sâu từng chương, mỗi tập 10–25 phút. Hợp khi bạn có nhiều thời gian.</em></span></label>
    </fieldset>
    <fieldset><legend>Nghe ở đâu?</legend>
      <label class="wc-opt"><input type="radio" name="ui" value="room"${page === 'room' ? ' checked' : ''}><span><b>Phòng radio 3D</b><em>Căn phòng ấm có mèo, cửa sổ đổi theo giờ. Cần máy khá.</em></span></label>
      <label class="wc-opt"><input type="radio" name="ui" value="simple"${page === 'simple' ? ' checked' : ''}><span><b>Bản đơn giản</b><em>Nhẹ, tải nhanh, hợp điện thoại.</em></span></label>
    </fieldset>
    <button class="play-cta wc-go" type="submit"><span class="pp" aria-hidden="true"><i></i><i></i></span><span class="cta-text"><b>Vào nghe</b><small>Đổi lại được bất cứ lúc nào</small></span></button>
  </form>`;
  document.body.append(el);
  if (gsap && !REDUCED) gsap.from(el.querySelector('.wc-card'), { y: 24, opacity: 0, duration: .8, ease: 'expo.out', delay: .2 });
  $('form', el).onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target), q = f.get('listen') === 'quick', ui = f.get('ui');
    try { localStorage.setItem('hcy-ui', ui); } catch {}
    setQuick(q, { swap: true });
    if (ui !== page) return location.replace(ui === 'simple' ? 'simple.html' : 'index.html');
    const done = () => { el.remove(); $('#cta').focus({ preventScroll: true }); };
    gsap && !REDUCED ? gsap.to(el, { opacity: 0, duration: .5, ease: 'power2.out', onComplete: done }) : done();
  };
  el.querySelector('input:checked').focus({ preventScroll: true });
}

/* ================================================================ BOOT */
function loadConfigJs() {
  return new Promise((res, rej) => {
    if (window.PODCAST_CONFIG) return res(window.PODCAST_CONFIG);
    const sc = document.createElement('script'); sc.src = ROOT + 'config.js';
    sc.onload = () => window.PODCAST_CONFIG ? res(window.PODCAST_CONFIG) : rej(new Error('config.js trống'));
    sc.onerror = () => rej(new Error('Không đọc được podcasts.json hay config.js'));
    document.head.append(sc);
  });
}
let stage = null;
async function boot() {
  gsap = window.gsap;
  if (gsap && window.SplitText) gsap.registerPlugin(SplitText);
  store.load();
  // Bản build: ảnh nhúng chỉ cần khi mở bằng file:// (WebGL không đọc được ảnh local)
  if (location.protocol === 'file:' && !window.HCY_IMAGES) {
    await new Promise(res => { const sc = document.createElement('script'); sc.src = 'images.js'; sc.onload = sc.onerror = res; document.head.append(sc); });
  }
  const [data, peaks] = await Promise.all([
    window.HCY_DATA || fetch(ROOT + 'podcasts.json', { cache: 'no-cache' }).then(r => r.json()).catch(loadConfigJs),
    window.HCY_PEAKS || fetch(ROOT + 'peaks.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
  ]);
  DATA = data; PEAKS = peaks;
  if (DATA.summary) DATA.sumCh = { id: 'all', number: 0, title: DATA.summary.title, description: DATA.summary.description, cover: DATA.chapters[0]?.cover, episodes: [DATA.summary] };
  S.quick = !!DATA.summary && store.data.listen !== 'full';
  $('#libCount').textContent = pad2(DATA.chapters.length);
  const WORDS = ['Không', 'Một', 'Hai', 'Ba', 'Bốn', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười', 'Mười một', 'Mười hai'];
  if ($('#libTitle')) $('#libTitle').textContent = `${WORDS[DATA.chapters.length] || DATA.chapters.length} ô cửa sổ`;
  const byId = DATA.chapters.findIndex(c => c.id === store.data.chapterId);
  S.ch = byId >= 0 ? byId : clamp(store.data.chapter || 0, 0, DATA.chapters.length - 1);
  try { if (!THREE) throw new Error('three.js chưa tải'); stage = new Stage($('#stage')); } catch (e) { console.warn('WebGL off', e); document.body.classList.add('no-webgl'); }
  mix = store.data.mix || {};
  buildMixer();
  buildDial();
  wire();
  buildListen();
  await document.fonts?.ready;
  renderHero();
  const qTheme = new URLSearchParams(location.search).get('theme'); // ?theme=morning|noon|evening|night: xem nhanh / chia sẻ
  if (THEMES.includes(qTheme)) store.data.theme = qTheme;
  setTheme(store.data.theme === 'auto' ? autoTheme() : store.data.theme, true);
  if (store.data.mixAuto && !store.data.mix) followTheme(); else applyMix();
  const lt = lastTrack();
  if (lt && (lt.ch === SUM) === S.quick) loadTrack(lt.ch, lt.ep, { autoplay: false });
  else if (S.quick && DATA.summary) loadTrack(SUM, 0, { autoplay: false }); // lần đầu: nạp sẵn bản tóm tắt
  else if (lt) loadTrack(S.ch, resumeTarget(DATA.chapters[S.ch]), { autoplay: false }); // lần trước nghe bản tóm tắt, giờ ở chế độ đầy đủ
  if (DATA.summary && !store.data.listen) showWelcome();

  if (gsap && !REDUCED) {
    gsap.from('#stage', { opacity: 0, scale: 1.06, duration: 2.2, ease: 'power2.out' });
    gsap.from('.top > *', { y: -14, opacity: 0, duration: .9, ease: 'power3.out', stagger: .08, delay: .3 });
    heroIn().delay(.35);
    gsap.from('.stepper', { opacity: 0, duration: 1, delay: 1 });
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
