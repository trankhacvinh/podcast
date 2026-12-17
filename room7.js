/* V7 – "Phòng radio": căn phòng 3D ấm cúng quanh chiếc radio (three.js + GSAP).
   Nói chuyện với main.js qua DOM và vài móc nhỏ: #chTicks, #audio, data-theme, window.HCY_MIX, window.HCY_THEME.
   - Ánh sáng, nắng qua cửa sổ, đèn, lò sưởi, dây đèn đổi theo thời điểm (giờ thật hoặc tự chọn trên vòng thời gian).
   - Đồ vật theo âm thanh nền: lửa -> lò sưởi cháy, nhạc -> đĩa than quay, mưa/sóng/rừng -> cảnh ngoài cửa sổ (main.js).
   - Con mèo đi lại tự do: sáng tắm nắng, trưa ăn, chiều chơi len, đêm ngủ.
   - Khi phát một tập: tiêu đề bay vào từ một góc màn hình như hình chiếu 3D.
   - Chế độ thư giãn (phím V): camera tự quay quanh phòng, đổi cảnh chậm, tự đổi giờ. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOUCH = matchMedia('(pointer: coarse)').matches;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const theme = () => document.documentElement.dataset.theme || 'night';

const ROOM = { x: 4, z: 3, h: 3.1 };                      // phòng 8 × 6 m, trần 3.1 m
const WIN = { x: .85, y0: .62, y1: 2.5, w: 2.1 };          // ô cửa sổ lớn trên tường sau, sát ghế ngồi
WIN.h = WIN.y1 - WIN.y0; WIN.cy = (WIN.y0 + WIN.y1) / 2; WIN.l = WIN.x - WIN.w / 2; WIN.r = WIN.x + WIN.w / 2;
// bảng màu lofi: ấm, dịu, ít bão hoà
const P = { cream: '#f1e4cf', sage: '#9cae93', trim: '#f7eee0', wood: '#9a6844', woodD: '#6b4530', woodL: '#c99d70', teal: '#5d8784',
  mustard: '#dbae5e', terra: '#cc8466', linen: '#e6d9c1', green: '#6c9462', greenD: '#4b6f49', brick: '#a8684e', dark: '#33281f', brass: '#cfac68', rose: '#d69c90', plum: '#8a5a68' };
// Ánh sáng theo thời điểm. dir: hướng nắng/trăng chiếu qua cửa sổ vào phòng (z dương là vào trong)
const LOOK = {
  morning: { skyT: '#a6c8e0', skyB: '#f8dfc4', far: '#b0bed0', mid: '#8fa98c', near: '#66845e', cloud: '#fff4e8', orb: '#ffe7c0', orbX: 3.6, orbY: 2.5, lights: 0, stars: 0, sky: '#cfe0ea', hs: '#eef3f5', hg: '#8a6e58', hemi: 1.7,  sun: '#ffd49a', sunI: 5.2, dir: [.5, -.42, 1],   beam: .5,  lamp: 0,   floor: 0,   fairy: .15, fire: 0,  exp: 1.12, fog: '#e8dccb' },
  noon:    { skyT: '#86b9df', skyB: '#dcedf3', far: '#a8bcd0', mid: '#86a97f', near: '#5d865c', cloud: '#ffffff', orb: '#fffaf0', orbX: 1.2, orbY: 4.1, lights: 0, stars: 0, sky: '#e9f0f2', hs: '#fff7ea', hg: '#97795c', hemi: 1.85, sun: '#fff0d6', sunI: 5.4, dir: [.12, -1.25, 1], beam: .3,  lamp: 0,   floor: 0,   fairy: .1,  fire: 0,  exp: 1.15, fog: '#efe4d2' },
  evening: { skyT: '#7a6fa6', skyB: '#f7ad7c', far: '#9a7d96', mid: '#73606e', near: '#463a4c', cloud: '#ffcaa6', orb: '#ffb27a', orbX: -1.2, orbY: 1.6, lights: .7, stars: 0, sky: '#f0a57a', hs: '#f2b08c', hg: '#4f362c', hemi: .5,  sun: '#ff9550', sunI: 3.4, dir: [-.6, -.36, 1],  beam: .65, lamp: 2.6, floor: 2.2,   fairy: .85, fire: 1, exp: 1.0,  fog: '#3a2a24' },
  night:   { skyT: '#0e1532', skyB: '#2e3a6a', far: '#2f3760', mid: '#222a4a', near: '#161b33', cloud: '#4a5482', orb: '#f3ecd8', orbX: -.6, orbY: 3.4, lights: 1, stars: 1, sky: '#18203e', hs: '#6c7cb8', hg: '#251f30', hemi: .3,  sun: '#8ea6ff', sunI: .9,  dir: [-.25, -.8, 1],  beam: .14, lamp: 3.2, floor: 2.6, fairy: 1,  fire: .7, exp: 1.08, fog: '#121629' },
};
const BOOK_COLORS = ['#b5523b', '#2f5d62', '#d9a441', '#4a6a8c', '#3f6e48', '#c97b5a', '#8c3b3b', '#2c4a6e', '#a8894e', '#4f6d5b', '#9c5a3c', '#36506b'];

function whenTicks(cb) {
  const t = $('#chTicks');
  if (!t) return;
  if (t.children.length) return cb();
  new MutationObserver((_, o) => { if (t.children.length) { o.disconnect(); cb(); } }).observe(t, { childList: true });
}

function boot() {
  const THREE = window.THREE, canvas = $('#room'), stageCv = $('#stage');
  if (!THREE || !canvas) return document.body.classList.add('no-room');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { console.warn('room off', e); return document.body.classList.add('no-room'); }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#121629', 10, 24);
  const cam = new THREE.PerspectiveCamera(50, 1, .05, 60);

  /* ---------- công cụ dựng hình ---------- */
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, metalness: 0, ...o });
  const shade = m => { m.castShadow = m.receiveShadow = true; return m; };
  const put = (m, parent, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); parent.add(m); return m; };
  const box = (w, h, d, m, x, y, z, parent = scene) => put(shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)), parent, x, y, z);
  const cyl = (rt, rb, h, m, x, y, z, parent = scene, seg = 20) => put(shade(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m)), parent, x, y, z);
  const ball = (r, m, x, y, z, parent = scene, seg = 14) => put(shade(new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.ceil(seg * .75)), m)), parent, x, y, z);
  const rgCache = new Map();
  function rgeo(w, h, d, r) { // hộp bo góc: nệm, gỗ, radio… cho cảm giác mềm, ấm
    const key = [w, h, d, r].join();
    if (rgCache.has(key)) return rgCache.get(key);
    r = Math.min(r, w / 2 - .002, h / 2 - .002, d / 2 - .002);
    const iw = w - 2 * r, ih = h - 2 * r, cr = Math.max(.0005, Math.min(r * .6, iw / 2 - .0005, ih / 2 - .0005));
    const s = new THREE.Shape(), x0 = -iw / 2, y0 = -ih / 2;
    s.moveTo(x0 + cr, y0); s.lineTo(x0 + iw - cr, y0); s.quadraticCurveTo(x0 + iw, y0, x0 + iw, y0 + cr);
    s.lineTo(x0 + iw, y0 + ih - cr); s.quadraticCurveTo(x0 + iw, y0 + ih, x0 + iw - cr, y0 + ih);
    s.lineTo(x0 + cr, y0 + ih); s.quadraticCurveTo(x0, y0 + ih, x0, y0 + ih - cr); s.lineTo(x0, y0 + cr); s.quadraticCurveTo(x0, y0, x0 + cr, y0);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.001, d - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, curveSegments: 4 });
    g.center();
    rgCache.set(key, g);
    return g;
  }
  const rbox = (w, h, d, r, m, x, y, z, parent = scene) => put(shade(new THREE.Mesh(rgeo(w, h, d, r), m)), parent, x, y, z);
  function ctex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); draw(g, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    t.userData.g = g;
    return t;
  }
  // nhiễu nhỏ để bề mặt không phẳng lì như nhựa
  const speckle = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '40,25,15'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };
  const texCache = new Map();
  function woodTex(hex) { // vân gỗ chạy dọc theo trục u
    if (texCache.has('w' + hex)) return texCache.get('w' + hex);
    const tx = ctex(256, 256, (g, w, h) => {
      g.fillStyle = hex; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const y0 = Math.random() * h, amp = 2 + Math.random() * 6, f = .01 + Math.random() * .03, ph = Math.random() * 6;
        g.strokeStyle = `rgba(${Math.random() < .35 ? '255,235,205' : '45,25,12'},${.04 + Math.random() * .1})`; g.lineWidth = .6 + Math.random() * 1.8;
        g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + Math.sin(x * f + ph) * amp); g.stroke();
      }
      speckle(g, w, h, 500, .05);
    });
    texCache.set('w' + hex, tx); return tx;
  }
  function fabricTex(hex, deco) { // vải dệt: sợi ngang dọc + hoạ tiết tuỳ chọn
    const key = 'f' + hex + (deco || '');
    if (texCache.has(key)) return texCache.get(key);
    const tx = ctex(128, 128, (g, w, h) => {
      g.fillStyle = hex; g.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 2) { g.fillStyle = `rgba(255,250,240,${.03 + (i % 4) * .015})`; g.fillRect(i, 0, 1, h); g.fillStyle = `rgba(30,15,5,${.03 + (i % 6) * .01})`; g.fillRect(0, i, w, 1); }
      speckle(g, w, h, 300, .06);
      if (deco === 'tuft') { for (const [x, y] of [[32, 32], [96, 32], [64, 96], [0, 96], [128, 96]]) { const r = g.createRadialGradient(x, y, 0, x, y, 22); r.addColorStop(0, 'rgba(30,10,5,.35)'); r.addColorStop(1, 'rgba(30,10,5,0)'); g.fillStyle = r; g.fillRect(x - 22, y - 22, 44, 44); } }
      if (deco === 'check') { g.fillStyle = 'rgba(255,245,230,.22)'; for (let i = 0; i < w; i += 32) { g.fillRect(i, 0, 10, h); g.fillRect(0, i, w, 10); } }
      if (deco === 'flower') { for (let k = 0; k < 14; k++) { const x = (k * 53) % w, y = (k * 37) % h; g.fillStyle = 'rgba(255,240,225,.5)'; for (let a = 0; a < 5; a++) { g.beginPath(); g.arc(x + Math.cos(a * 1.26) * 4, y + Math.sin(a * 1.26) * 4, 2.6, 0, 7); g.fill(); } g.fillStyle = 'rgba(219,174,94,.8)'; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); } }
    }, [1, 1]);
    texCache.set(key, tx); return tx;
  }
  const woodMat = (hex, o = {}) => mat('#fff', { map: woodTex(hex), roughness: .62, ...o });
  const fabricMat = (hex, deco, o = {}) => mat('#fff', { map: fabricTex(hex, deco), roughness: 1, ...o });
  // bóng tiếp xúc mềm dưới đồ vật: đồ trông "đặt" trên sàn, không lơ lửng như đồ chơi
  const aoTex = ctex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(.55, 'rgba(0,0,0,.25)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const aoM = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, color: '#3a2418' });
  const contact = (w, d, x, z, rotY = 0, y = .006, op = 1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), op === 1 ? aoM : aoM.clone()); if (op !== 1) m.material.opacity = op; m.rotation.set(-Math.PI / 2, 0, rotY); m.position.set(x, y, z); m.renderOrder = 1; scene.add(m); return m; };
  const glowTex = ctex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const glow = (color, size, x, y, z, parent = scene, op = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
    s.scale.setScalar(size); return put(s, parent, x, y, z);
  };
  const tag = (obj, kind, extra = {}) => { obj.traverse(o => { if (o.isMesh) o.userData = { ...o.userData, kind, ...extra }; }); return obj; };

  /* ---------- tường, sàn, trần ---------- */
  // giấy dán tường: nền kem, cành lá nhỏ thưa; nửa dưới ốp ván đứng màu xanh xô thơm
  const paper = ctex(256, 256, (g, w, h) => {
    g.fillStyle = P.cream; g.fillRect(0, 0, w, h); speckle(g, w, h, 900, .05);
    for (let k = 0; k < 8; k++) {
      const x = (k % 4) * 64 + (Math.floor(k / 4) % 2) * 32 + 16, y = Math.floor(k / 4) * 128 + 40;
      g.strokeStyle = 'rgba(140,155,120,.38)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y + 22); g.quadraticCurveTo(x + 4, y + 8, x, y - 8); g.stroke();
      g.fillStyle = 'rgba(140,155,120,.34)';
      for (const [dx, dy, a] of [[-5, 8, -.7], [5, 2, .7], [-4, -3, -.5]]) { g.save(); g.translate(x + dx, y + dy); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 2.6, 6, 0, 0, 7); g.fill(); g.restore(); }
      g.fillStyle = 'rgba(204,132,102,.35)'; g.beginPath(); g.arc(x, y - 10, 2.4, 0, 7); g.fill();
    }
  }, [5, 2.2]);
  const boards = ctex(256, 128, (g, w, h) => {
    g.fillStyle = P.sage; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(40,55,40,.22)'; g.fillRect(x, 0, 2, h); g.fillStyle = 'rgba(255,255,245,.12)'; g.fillRect(x + 2, 0, 2, h); }
    speckle(g, w, h, 400, .05);
  }, [6, 1]);
  const wallM = mat('#fff', { map: paper, roughness: .95 }), sageM = mat('#fff', { map: boards, roughness: .85 }), trimM = mat(P.trim, { roughness: .6 });
  const planks = ctex(1024, 1024, (g, w, h) => {
    const tones = ['#c88f5e', '#bf8455', '#d09a68', '#b97e50', '#c58a5a'];
    for (let r = 0; r < 8; r++) {
      let x = -((r * 137) % 300);
      while (x < w) {
        const len = 300 + ((x * 7 + r * 31) % 260);
        g.fillStyle = tones[(r * 3 + Math.abs(x)) % tones.length]; g.fillRect(x, r * 128, len, 127);
        for (let k = 0; k < 14; k++) { // vân gỗ
          const y0 = r * 128 + 6 + Math.random() * 116, ph = Math.random() * 6;
          g.strokeStyle = `rgba(${Math.random() < .3 ? '255,230,200' : '80,45,20'},${.05 + Math.random() * .08})`; g.lineWidth = .8 + Math.random() * 1.5;
          g.beginPath(); for (let xx = x; xx <= x + len; xx += 12) g.lineTo(xx, y0 + Math.sin(xx * .012 + ph) * 3); g.stroke();
        }
        g.fillStyle = 'rgba(70,40,20,.4)'; g.fillRect(x + len - 3, r * 128, 3, 128);
        x += len;
      }
      g.fillStyle = 'rgba(60,35,20,.5)'; g.fillRect(0, r * 128 + 126, w, 2);
    }
    speckle(g, w, h, 3000, .05);
  }, [2.2, 1.7]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z * 2), mat('#fff', { map: planks, roughness: .55 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const ceil = box(ROOM.x * 2 + .3, .12, ROOM.z * 2 + .3, mat('#efe6d6', { roughness: 1 }), 0, ROOM.h + .06, 0);
  for (const z of [-1.7, .1, 1.9]) box(ROOM.x * 2, .16, .2, woodMat(P.woodD), 0, ROOM.h - .08, z); // dầm gỗ
  // tường sau có lỗ cửa sổ (nắng chỉ lọt qua đây)
  const BW = (x0, x1, y0, y1) => box(x1 - x0, y1 - y0, .16, wallM, (x0 + x1) / 2, (y0 + y1) / 2, -ROOM.z - .08);
  BW(-ROOM.x - .2, WIN.l, 0, ROOM.h); BW(WIN.r, ROOM.x + .2, 0, ROOM.h); BW(WIN.l, WIN.r, WIN.y1, ROOM.h); BW(WIN.l, WIN.r, 0, WIN.y0);
  for (const [x0, x1] of [[-ROOM.x, WIN.l], [WIN.r, ROOM.x]]) {
    box(x1 - x0, .9, .02, sageM, (x0 + x1) / 2, .45, -ROOM.z + .01);
    box(x1 - x0, .05, .05, trimM, (x0 + x1) / 2, .92, -ROOM.z + .025);
  }
  // tường trái, phải, trước: nửa dưới ốp xanh, nửa trên kem
  function sideWall(len, rotY, px, pz) {
    const g = new THREE.Group(); g.position.set(px, 0, pz); g.rotation.y = rotY; scene.add(g);
    const up = new THREE.Mesh(new THREE.PlaneGeometry(len, ROOM.h - .9), wallM); up.position.y = .9 + (ROOM.h - .9) / 2; up.receiveShadow = true; g.add(up);
    const lo = new THREE.Mesh(new THREE.PlaneGeometry(len, .9), sageM); lo.position.y = .45; lo.receiveShadow = true; g.add(lo);
    box(len, .05, .05, trimM, 0, .92, .025, g); box(len, .1, .03, mat(P.woodD), 0, .05, .015, g);
    return g;
  }
  sideWall(ROOM.z * 2, Math.PI / 2, -ROOM.x, 0);
  sideWall(ROOM.z * 2, -Math.PI / 2, ROOM.x, 0);
  sideWall(ROOM.x * 2, Math.PI, 0, ROOM.z);
  box(ROOM.x * 2, .1, .03, mat(P.woodD), 0, .05, -ROOM.z + .015);

  /* ---------- cảnh ngoài cửa sổ: tranh nhiều lớp, tô màu theo giờ, lệch nhau khi camera di chuyển ---------- */
  const OUT = new THREE.Group(); scene.add(OUT);
  const outM = (map, o = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, fog: false, toneMapped: false, depthWrite: false, ...o });
  const layer = (tex, w, h, x, y, z, o) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), outM(tex, o)); m.position.set(x, y, z); OUT.add(m); return m; };
  const skyU = { uTop: { value: new THREE.Color() }, uBot: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(70, 34), new THREE.ShaderMaterial({ uniforms: skyU, fog: false,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 uTop, uBot; varying vec2 vU; void main(){ gl_FragColor = vec4(mix(uBot, uTop, smoothstep(.42, .78, vU.y)), 1.);\n#include <colorspace_fragment>\n}' }));
  sky.position.set(0, 2, -18); OUT.add(sky);
  // mặt trời / mặt trăng
  const orbTex = ctex(128, 128, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); });
  const orb = layer(orbTex, 1.3, 1.3, 0, 0, -17, { transparent: true });
  const craterTex = ctex(128, 128, g => { g.fillStyle = 'rgba(120,120,140,.22)'; for (const [x, y, r] of [[48, 52, 12], [80, 74, 9], [58, 88, 7], [86, 44, 6]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } });
  const crater = layer(craterTex, 1.3, 1.3, 0, 0, -16.95, { opacity: 0 }); // vết trên mặt trăng, chỉ hiện ban đêm
  const orbGlow = glow('#ffffff', 6, 0, 0, -17.1, OUT, .5);
  // sao
  const starGeo = new THREE.BufferGeometry(), sp = [];
  for (let i = 0; i < 260; i++) sp.push(rand(-6, 10), rand(1.2, 6), -17.5);
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const starM = new THREE.PointsMaterial({ color: '#fff6e0', size: .09, map: glowTex, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending });
  OUT.add(new THREE.Points(starGeo, starM));
  // mây mềm trôi chậm
  const cloudTex = ctex(256, 128, g => { for (let i = 0; i < 16; i++) { const x = 40 + Math.random() * 176, y = 64 + Math.random() * 24 - (Math.abs(x - 128) < 60 ? 18 : 0), r = 22 + Math.random() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.6, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } });
  const clouds = [[-4, 3.4, 3.6], [1.5, 4.1, 2.8], [6, 3.0, 4], [-10, 3.8, 3.2], [11, 3.6, 3.4]].map(([x, y, s], i) => { const c = layer(cloudTex, s, s / 2, x, y, -16 + i * .1); c.userData.v = .05 + i * .015; return c; });
  // núi xa, đồi cây, làng, tán cây gần: vẽ trắng-xám rồi tô màu theo giờ
  const ridgeY = (u, base, amp, seed, rough, f = 1) => base - amp * (.55 * Math.sin(u * 7 * f + seed) + .3 * Math.sin(u * 17 * f + seed * 2) + rough * Math.sin(u * 53 * f + seed * 3));
  const ridge = (g, w, h, base, amp, seed, rough, f) => { g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 4) g.lineTo(x, ridgeY(x / w, base, amp, seed, rough, f)); g.lineTo(w, h); g.closePath(); };
  const farTex = ctex(2048, 512, (g, w, h) => {
    g.fillStyle = '#e4e5ea'; ridge(g, w, h, 125, 70, 1.3, .14, 5); g.fill();
    g.fillStyle = '#ffffff'; ridge(g, w, h, 180, 48, 4.1, .1, 4); g.fill();
    const gr = g.createLinearGradient(0, 120, 0, 330); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,.5)'); g.fillStyle = gr; g.globalCompositeOperation = 'source-atop'; g.fillRect(0, 0, w, h); // sương chân núi
  });
  const far = layer(farTex, 44, 11, 0, -1, -15);
  // biển (khi bật âm thanh sóng): một vịnh lấp lánh trước dãy núi
  const seaTex = ctex(512, 256, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const y = 4 + Math.pow(Math.random(), 1.6) * h; g.fillStyle = `rgba(255,255,255,${.5})`; g.fillStyle = `rgba(120,130,150,${.12 + Math.random() * .12})`; g.fillRect(Math.random() * w, y, 10 + Math.random() * 40, 1 + y / 90); } });
  const sea = layer(seaTex, 44, 6, 0, -2, -13, { opacity: 0 });
  const midTex = ctex(2048, 512, (g, w, h) => {
    g.fillStyle = '#ffffff'; ridge(g, w, h, 115, 28, 2.4, .05, 4); g.fill();
    for (let i = 0; i < 260; i++) { // cây tròn và cây thông trên sườn đồi
      const x = Math.random() * w, y = ridgeY(x / w, 115, 28, 2.4, .05, 4) + 8 + Math.random() * 40, s = 7 + Math.random() * 10;
      g.fillStyle = `rgb(${200 + Math.random() * 30 | 0},${200 + Math.random() * 30 | 0},${200 + Math.random() * 30 | 0})`;
      if (Math.random() < .5) { g.beginPath(); g.arc(x, y - s, s, 0, 7); g.fill(); } else { g.beginPath(); g.moveTo(x - s * .7, y); g.lineTo(x, y - s * 2.6); g.lineTo(x + s * .7, y); g.fill(); }
    }
  });
  const mid = layer(midTex, 36, 9, 0, -2, -11.5);
  const townTex = ctex(2048, 512, (g, w, h) => {
    g.fillStyle = '#ffffff'; ridge(g, w, h, 120, 16, 5.2, .02, 3); g.fill();
    for (let x = 30; x < w - 60;) { // mái nhà nhỏ
      const hw = 34 + Math.random() * 40, hh = 26 + Math.random() * 34, gy = ridgeY(x / w, 120, 16, 5.2, .02, 3) + 14;
      g.fillStyle = '#e9e6e2'; g.fillRect(x, gy - hh, hw, hh + 20);
      g.fillStyle = '#b4a9a6'; g.beginPath(); g.moveTo(x - 7, gy - hh + 2); g.lineTo(x + hw / 2, gy - hh - 22 - Math.random() * 10); g.lineTo(x + hw + 7, gy - hh + 2); g.fill();
      g.fillStyle = '#cfc8c3'; g.fillRect(x + hw - 4, gy - hh, 4, hh + 20); // cạnh tường khuất nắng
      g.fillStyle = '#c4bdb8'; for (let wx = x + 8; wx < x + hw - 12; wx += 16) g.fillRect(wx, gy - hh + 10, 7, 9);
      x += hw + 14 + Math.random() * 60;
    }
  });
  const town = layer(townTex, 26, 6.5, 0, -1.65, -8.6);
  const lightsTex = ctex(2048, 512, (g, w, h) => { // ô cửa sáng đèn của làng (cùng hình với townTex)
    const img = townTex.userData.g.getImageData(0, 0, w, h).data;
    for (let i = 0; i < 1300; i++) { const x = Math.random() * w | 0, y = 20 + Math.random() * 200 | 0; if (img[(y * w + x) * 4] > 225 && img[(y * w + x) * 4] < 240) { g.fillStyle = Math.random() < .5 ? '#e9b56e' : '#d99a52'; g.fillRect(x, y, 7, 9); } }
  });
  const townLights = layer(lightsTex, 26, 6.5, 0, -1.65, -8.59, { opacity: 0, blending: THREE.AdditiveBlending });
  const nearTex = ctex(1024, 1024, (g, w, h) => { // cây lớn ngay ngoài cửa sổ bên phải: cành và tán lá
    g.strokeStyle = '#d9d4cc'; g.lineCap = 'round';
    for (const [x0, y0, x1, y1, lw] of [[1000, 1024, 860, 420, 48], [880, 560, 560, 330, 20], [900, 440, 1010, 180, 16], [700, 430, 520, 470, 10]]) { g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + 30, (y0 + y1) / 2, x1, y1); g.stroke(); }
    for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, r = Math.random(); const x = 820 + Math.cos(a) * r * 260, y = 330 + Math.sin(a) * r * 200, s = 30 + Math.random() * 50; g.fillStyle = `rgb(${215 + Math.random() * 40 | 0},${215 + Math.random() * 40 | 0},${215 + Math.random() * 40 | 0})`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
    for (let i = 0; i < 25; i++) { const x = 520 + Math.random() * 120, y = 300 + Math.random() * 200, s = 16 + Math.random() * 20; g.fillStyle = '#f2f2f2'; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
  });
  const near = layer(nearTex, 3.8, 3.8, 1.15, 1.6, -4.4);
  // chim bay (buổi sáng hoặc khi bật âm thanh rừng)
  const birdTex = ctex(64, 32, g => { g.strokeStyle = '#fff'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(4, 12); g.quadraticCurveTo(18, 2, 32, 16); g.quadraticCurveTo(46, 2, 60, 12); g.stroke(); });
  const birds = [0, 1, 2].map(i => { const b = layer(birdTex, .32, .16, -6 - i * .9, 3.2 + i * .35, -12 + i * .2, { opacity: 0 }); b.userData.o = i * 1.3; return b; });
  // mưa ngoài kính
  const rainTex = ctex(256, 256, (g, w, h) => { for (let i = 0; i < 140; i++) { const x = Math.random() * w, y = Math.random() * h, l = 10 + Math.random() * 18; g.strokeStyle = `rgba(220,230,255,${.25 + Math.random() * .4})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3, y + l); g.stroke(); } }, [3, 2]);
  const rainOut = layer(rainTex, 6, 4, WIN.x, WIN.cy, -3.6, { opacity: 0 });
  const outCol = { skyT: new THREE.Color(), skyB: new THREE.Color(), far: new THREE.Color(), mid: new THREE.Color(), near: new THREE.Color(), cloud: new THREE.Color(), orb: new THREE.Color() };
  let seaAmt = 0;
  function updateOutside(t, dt, rain) {
    const grey = tmp.set('#8f97a6');
    skyU.uTop.value.copy(outCol.skyT).lerp(grey, rain * .45); skyU.uBot.value.copy(outCol.skyB).lerp(grey, rain * .4);
    far.material.color.copy(outCol.far).lerp(grey, rain * .3); mid.material.color.copy(outCol.mid); town.material.color.copy(outCol.mid).lerp(outCol.near, .45); near.material.color.copy(outCol.near);
    clouds.forEach(c => { c.material.color.copy(outCol.cloud).lerp(grey, rain * .6); c.material.opacity = .75 + rain * .25; c.position.x += c.userData.v * dt; if (c.position.x > 18) c.position.x = -18; });
    orb.material.color.copy(outCol.orb); orbGlow.material.color.copy(outCol.orb);
    orb.position.set(cur.orbX, cur.orbY, -17); crater.position.set(cur.orbX, cur.orbY, -16.95); crater.material.opacity = cur.stars * (1 - rain * .7); orbGlow.position.set(cur.orbX, cur.orbY, -17.1);
    orb.material.opacity = 1 - rain * .7; orbGlow.material.opacity = (.35 + cur.stars * .1) * (1 - rain * .7);
    starM.opacity = cur.stars * (1 - rain) * (.85 + .15 * Math.sin(t * 2));
    townLights.material.opacity = cur.lights * (.9 + .1 * Math.sin(t * 3.1));
    seaAmt += ((mixOf('ocean') > .01 ? 1 : 0) - seaAmt) * damp(1, dt);
    sea.material.opacity = seaAmt; sea.material.color.copy(outCol.far).lerp(outCol.skyB, .35);
    seaTex.offset.x = (t * .004) % 1;
    const birdOn = (mixOf('forest') > .01 || theme() === 'morning') && rain < .3 ? 1 : 0;
    birds.forEach(b => { const u = ((t * .06 + b.userData.o * .1) % 1); b.position.x = -9 + u * 18; b.position.y = 3.2 + b.userData.o * .3 + Math.sin(t * .7 + b.userData.o) * .2; b.scale.y = .6 + .4 * Math.abs(Math.sin(t * 6 + b.userData.o)); b.material.opacity += (birdOn * .8 * Math.sin(u * Math.PI) - b.material.opacity) * damp(2, dt); b.material.color.copy(outCol.near); });
    rainOut.material.opacity = rain * .7; rainTex.offset.y = (rainTex.offset.y + dt * 1.6) % 1; rainTex.offset.x = (rainTex.offset.x + dt * .25) % 1;
    near.rotation.z = Math.sin(t * .4) * .006; // gió nhẹ lay cây
  }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w, WIN.h), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .035, depthWrite: false }));
  glass.position.set(WIN.x, WIN.cy, -ROOM.z - .02); glass.userData.kind = 'window'; scene.add(glass);
  const frameM = woodMat(P.woodL), fw = .07;
  box(WIN.w + fw * 2, fw, .18, frameM, WIN.x, WIN.y1 + fw / 2, -ROOM.z - .02);
  box(WIN.w + fw * 2, fw, .18, frameM, WIN.x, WIN.y0 - fw / 2 + .01, -ROOM.z - .02);
  box(fw, WIN.h, .18, frameM, WIN.l - fw / 2, WIN.cy, -ROOM.z - .02);
  box(fw, WIN.h, .18, frameM, WIN.r + fw / 2, WIN.cy, -ROOM.z - .02);
  for (const k of [1, 2]) box(.04, WIN.h, .07, frameM, WIN.l + WIN.w * k / 3, WIN.cy, -ROOM.z - .03);
  box(WIN.w, .04, .07, frameM, WIN.x, WIN.y0 + WIN.h * .7, -ROOM.z - .03);
  // rèm và thanh treo
  const curtainM = fabricMat(P.linen, null, { side: THREE.DoubleSide });
  const curtains = [];
  for (const s of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(.55, 2.45, 28, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 26) * .055 + Math.sin(p.getX(i) * 9) * .02);
    geo.computeVertexNormals();
    const c = shade(new THREE.Mesh(geo, curtainM));
    c.position.set(WIN.x + s * (WIN.w / 2 + .3), 2.73 - 1.225, -ROOM.z + .14); scene.add(c); curtains.push(c);
  }
  box(WIN.w + 1.4, .035, .035, mat(P.woodD), WIN.x, 2.78, -ROOM.z + .16);
  // ghế ngồi bên cửa sổ – chỗ mèo tắm nắng
  rbox(WIN.w + .3, .46, .62, .03, woodMat(P.woodL), WIN.x, .23, -ROOM.z + .31);
  contact(WIN.w + .6, .9, WIN.x, -ROOM.z + .4);
  const cushion = rbox(WIN.w + .2, .1, .58, .045, fabricMat(P.teal), WIN.x, .5, -ROOM.z + .31);
  const SEAT_Y = .55;
  const pillowTex = ctex(64, 64, (g, w, h) => { g.fillStyle = '#efe4cf'; g.fillRect(0, 0, w, h); g.fillStyle = '#c4704f'; for (let i = 0; i < 8; i++) g.fillRect(0, i * 8 + 2, w, 3); });
  const pl1 = rbox(.42, .34, .13, .06, fabricMat(P.rose, 'check'), WIN.l + .3, .72, -ROOM.z + .13); pl1.rotation.set(-.22, .15, .08);
  const pl2 = rbox(.38, .32, .13, .06, fabricMat(P.mustard, 'flower'), WIN.r - .32, .71, -ROOM.z + .13); pl2.rotation.set(-.2, -.2, -.06);
  // chồng sách nhỏ trên ghế
  [P.mustard, P.teal, P.terra].forEach((c, i) => { const b = rbox(.24 - i * .02, .05, .17, .01, mat(c), WIN.r - .02, SEAT_Y + .025 + i * .05, -ROOM.z + .45); b.rotation.y = i * .25 - .2; });

  /* ---------- bàn làm việc, radio, đèn bàn ---------- */
  const deskX = -1.7, deskZ = -ROOM.z + .38, deskY = .78;
  const woodM = woodMat(P.wood), woodDM = woodMat(P.woodD);
  rbox(1.9, .055, .74, .02, woodM, deskX, deskY - .027, deskZ);
  contact(2.3, 1.2, deskX, deskZ + .05); contact(.8, .8, deskX - .1, deskZ + .62);
  for (const [dx, dz] of [[-.88, -.32], [.88, -.32], [-.88, .32], [.88, .32]]) box(.06, deskY - .05, .06, woodDM, deskX + dx, (deskY - .05) / 2, deskZ + dz);
  rbox(.5, .5, .66, .02, woodM, deskX + .64, deskY - .32, deskZ);
  for (const y of [.3, .55]) { box(.42, .005, .01, woodDM, deskX + .64, y, deskZ + .335); box(.08, .02, .02, mat(P.brass, { metalness: .6, roughness: .35 }), deskX + .64, y + .1, deskZ + .34); }
  // ghế gỗ trước bàn
  const chair = new THREE.Group(); chair.position.set(deskX - .1, 0, deskZ + .62); chair.rotation.y = .25; scene.add(chair);
  rbox(.44, .04, .42, .015, woodDM, 0, .46, 0, chair);
  for (const [dx, dz] of [[-.19, -.18], [.19, -.18], [-.19, .18], [.19, .18]]) box(.035, .46, .035, woodDM, dx, .23, dz, chair);
  for (const dx of [-.19, .19]) box(.035, .5, .035, woodDM, dx, .72, -.19, chair);
  for (const y of [.8, .92]) box(.4, .05, .025, woodDM, 0, y, -.19, chair);

  // radio – nhân vật chính trên bàn
  const radio = new THREE.Group(); radio.position.set(deskX - .1, deskY, deskZ - .05); radio.rotation.y = .12; scene.add(radio);
  rbox(.8, .46, .3, .05, woodMat('#8a4f2e', { roughness: .4 }), 0, .25, 0, radio);
  rbox(.74, .36, .02, .02, mat('#e8d8b8', { roughness: .8 }), 0, .25, .15, radio);
  const grille = new THREE.Mesh(new THREE.PlaneGeometry(.36, .28), mat('#fff', { roughness: .9, map: ctex(72, 56, (g, w, h) => {
    g.fillStyle = '#cdb489'; g.fillRect(0, 0, w, h); g.fillStyle = '#5d4630';
    for (let y = 3; y < h; y += 4) for (let x = (y % 8 ? 2 : 4); x < w; x += 4) { g.beginPath(); g.arc(x, y, 1.1, 0, 7); g.fill(); }
  }) }));
  put(grille, radio, -.16, .25, .162);
  const dialTex = ctex(128, 40, (g, w, h) => {
    g.fillStyle = '#2a1a0e'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd89a'; g.font = '9px monospace';
    for (let i = 0; i <= 10; i++) { const x = 8 + i * 11.2; g.fillRect(x, 10, 1, i % 2 ? 5 : 9); if (!(i % 2)) g.fillText(String(88 + i * 2), x - 6, 32); }
  });
  const dialM = new THREE.MeshStandardMaterial({ color: '#fff', map: dialTex, emissive: '#ffb35c', emissiveMap: dialTex, emissiveIntensity: .15 });
  put(new THREE.Mesh(new THREE.PlaneGeometry(.3, .095), dialM), radio, .17, .33, .162);
  const needle = put(new THREE.Mesh(new THREE.BoxGeometry(.005, .08, .004), mat('#d6402a', { emissive: '#d6402a', emissiveIntensity: .4 })), radio, .1, .33, .166);
  const brass = mat(P.brass, { metalness: .65, roughness: .3 });
  const knobs = [.1, .24].map(kx => { const k = cyl(.04, .04, .04, brass, kx, .16, .175, radio, 18); k.rotation.x = Math.PI / 2; return k; });
  const handle = shade(new THREE.Mesh(new THREE.TorusGeometry(.2, .016, 8, 28, Math.PI), mat('#3b2418', { roughness: .5 }))); put(handle, radio, 0, .47, 0);
  const ant = cyl(.005, .005, .62, mat('#a9adb2', { metalness: .8, roughness: .25 }), .3, .74, -.06, radio, 6); ant.rotation.z = -.45;
  for (const fx of [-.32, .32]) cyl(.025, .025, .03, woodDM, fx, .015, 0, radio, 10);
  const radioGlow = glow('#ffb35c', .5, .17, .33, .22, radio, 0);
  const radioLight = new THREE.PointLight('#ffb35c', 0, 2.4, 1.6); radioLight.position.set(.15, .35, .45); radio.add(radioLight);
  tag(radio, 'radio');
  const RADIO_POS = V3(radio.position.x, deskY + .3, radio.position.z);

  // đèn bàn
  const lamp = new THREE.Group(); lamp.position.set(deskX - .78, deskY, deskZ - .12); scene.add(lamp);
  const lampM = mat('#2f4f4a', { roughness: .45, metalness: .25 });
  cyl(.1, .12, .03, lampM, 0, .015, 0, lamp);
  const la1 = cyl(.012, .012, .45, lampM, .05, .23, 0, lamp, 8); la1.rotation.z = -.22;
  const la2 = cyl(.012, .012, .34, lampM, .22, .53, 0, lamp, 8); la2.rotation.z = -1.15;
  const lampShadeM = mat('#c4552f', { side: THREE.DoubleSide, roughness: .5, emissive: '#ff9a4a', emissiveIntensity: 0 });
  const lshade = shade(new THREE.Mesh(new THREE.ConeGeometry(.12, .17, 18, 1, true), lampShadeM)); lshade.position.set(.38, .56, 0); lshade.rotation.z = -.55; lamp.add(lshade);
  const bulbM = new THREE.MeshBasicMaterial({ color: '#fff3d6', toneMapped: false });
  const bulb = put(new THREE.Mesh(new THREE.SphereGeometry(.035, 10, 8), bulbM), lamp, .41, .51, 0);
  const lampGlow = glow('#ffcf8a', .7, .42, .49, 0, lamp, 0);
  const lampLight = new THREE.PointLight('#ffc477', 0, 5, 1.5); lampLight.position.set(.45, .44, .05); lamp.add(lampLight);
  tag(lamp, 'lamp');
  let lampOn = true;

  // cốc cà phê bốc khói, sổ tay, chậu sen đá, khung ảnh
  const mug = new THREE.Group(); mug.position.set(deskX + .5, deskY, deskZ + .14); scene.add(mug);
  cyl(.055, .05, .12, mat('#efe6d4', { roughness: .4 }), 0, .06, 0, mug);
  put(shade(new THREE.Mesh(new THREE.TorusGeometry(.035, .01, 6, 14), mat('#efe6d4', { roughness: .4 }))), mug, .065, .06, 0);
  cyl(.048, .048, .004, mat('#3b2418', { roughness: .2 }), 0, .113, 0, mug);
  const steamTex = ctex(32, 32, g => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); });
  const steam = [0, 1, 2, 3].map(i => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false })); s.userData.p = i / 4; mug.add(s); return s; });
  const book1 = rbox(.24, .025, .32, .008, mat('#3f5e7a'), deskX + .22, deskY + .013, deskZ + .08); book1.rotation.y = -.3;
  const pen = cyl(.006, .006, .18, mat(P.mustard), deskX + .25, deskY + .032, deskZ + .1, scene, 6); pen.rotation.set(Math.PI / 2, 0, .9);
  const photo = rbox(.16, .2, .025, .01, mat(P.woodD), deskX + .62, deskY + .1, deskZ - .28); photo.rotation.x = -.12;
  put(new THREE.Mesh(new THREE.PlaneGeometry(.12, .16), mat('#fff', { map: ctex(48, 64, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f6c28b'); gr.addColorStop(1, '#c4704f'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#5b3a26'; g.beginPath(); g.arc(24, 40, 9, 0, 7); g.fill(); g.fillRect(14, 46, 20, 18); }) })), photo, 0, 0, .014);

  // kệ nhỏ trên bàn, khung tranh
  box(1.2, .04, .22, woodDM, deskX, 1.72, -ROOM.z + .11);
  for (const dx of [-.5, .5]) box(.03, .14, .18, woodDM, deskX + dx, 1.64, -ROOM.z + .09);
  const art = (w, h, draw, x, y, z, rotY = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; scene.add(g);
    rbox(w + .06, h + .06, .03, .01, mat(P.woodD), 0, 0, 0, g);
    put(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat('#fff', { roughness: .9, map: ctex(128, Math.round(128 * h / w), draw) })), g, 0, 0, .017);
    return g;
  };
  art(.34, .44, (g, w, h) => { g.fillStyle = '#f2e6cf'; g.fillRect(0, 0, w, h); g.fillStyle = '#c4704f'; g.beginPath(); g.arc(w / 2, h * .38, w * .22, 0, 7); g.fill(); g.fillStyle = '#557f4c'; g.beginPath(); g.moveTo(0, h); g.lineTo(w * .35, h * .62); g.lineTo(w * .6, h * .8); g.lineTo(w * .8, h * .58); g.lineTo(w, h * .75); g.lineTo(w, h); g.fill(); }, deskX - .35, 2.25, -ROOM.z + .02);
  art(.3, .3, (g, w, h) => { g.fillStyle = '#e9dcc4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2f5d62'; g.lineWidth = 5; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(w / 2, h / 2, 12 + i * 12, 0, 7); g.stroke(); } }, deskX + .3, 2.32, -ROOM.z + .02);

  // đồng hồ treo tường (giờ thật)
  const clockTex = ctex(128, 128, () => {});
  const drawClock = () => {
    const g = clockTex.userData.g, d = new Date(), a = (v, m) => v / m * Math.PI * 2 - Math.PI / 2;
    g.clearRect(0, 0, 128, 128); g.fillStyle = '#f6eedd'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
    g.fillStyle = '#3b2a20'; for (let i = 0; i < 12; i++) g.fillRect(64 + Math.cos(a(i, 12)) * 48 - 2, 64 + Math.sin(a(i, 12)) * 48 - 2, 4, 4);
    g.strokeStyle = '#3b2a20'; g.lineCap = 'round';
    const hand = (ang, len, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(ang) * len, 64 + Math.sin(ang) * len); g.stroke(); };
    hand(a(d.getHours() % 12 + d.getMinutes() / 60, 12), 28, 7); hand(a(d.getMinutes(), 60), 42, 4);
    g.fillStyle = '#c4552f'; g.beginPath(); g.arc(64, 64, 5, 0, 7); g.fill();
    clockTex.needsUpdate = true;
  };
  drawClock(); setInterval(drawClock, 20000);
  const clock = new THREE.Group(); clock.position.set(-3.2, 2.2, -ROOM.z + .03); scene.add(clock);
  cyl(.27, .27, .05, mat(P.woodD, { roughness: .5 }), 0, 0, 0, clock, 32).rotation.x = Math.PI / 2;
  put(new THREE.Mesh(new THREE.CircleGeometry(.24, 32), mat('#fff', { map: clockTex, roughness: .7 })), clock, 0, 0, .027);

  /* ---------- cây ---------- */
  const leafGeo = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(.09, .06, .1, .22, 0, .32); s.bezierCurveTo(-.1, .22, -.09, .06, 0, 0); return new THREE.ShapeGeometry(s, 6); })();
  const leafM = [mat(P.green, { side: THREE.DoubleSide, roughness: .7 }), mat(P.greenD, { side: THREE.DoubleSide, roughness: .7 }), mat('#6f9a5c', { side: THREE.DoubleSide, roughness: .7 })];
  function plant(x, y, z, { potC = '#b8643f', potR = .16, potH = .28, n = 10, size = 1, height = .5 } = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    cyl(potR, potR * .8, potH, mat(potC, { roughness: .8 }), 0, potH / 2, 0, g);
    cyl(potR * .92, potR * .92, .01, mat('#3b2a20'), 0, potH - .02, 0, g);
    const sway = [];
    for (let i = 0; i < n; i++) {
      const a = i * 2.39, hgt = potH + height * (.35 + (i % 4) * .2);
      const stem = new THREE.Group(); stem.position.set(0, potH, 0); stem.rotation.y = a; g.add(stem);
      const st = cyl(.006, .008, hgt - potH, mat(P.greenD), 0, (hgt - potH) / 2, 0, stem, 5); st.rotation.z = .25 + (i % 3) * .12; st.castShadow = false;
      const lf = shade(new THREE.Mesh(leafGeo, leafM[i % 3]));
      lf.scale.setScalar(size * (.8 + (i % 3) * .2));
      lf.position.set(-Math.sin(st.rotation.z) * (hgt - potH), hgt - potH - .02, 0); lf.rotation.set(-.6, 0, .9 + (i % 2) * .4);
      stem.add(lf); sway.push(stem);
    }
    g.userData.sway = sway; plants.push(g);
    return g;
  }
  const plants = [];
  plant(-3.45, 0, -2.5, { potR: .22, potH: .4, n: 14, size: 1.5, height: .9 });
  plant(3.5, 0, 2.45, { potC: '#e9dcc4', potR: .24, potH: .42, n: 16, size: 1.7, height: 1.1 });
  plant(WIN.l + .12, SEAT_Y, -ROOM.z + .2, { potC: '#d9c4a0', potR: .07, potH: .12, n: 7, size: .55, height: .22 });
  plant(deskX - .45, 1.74, -ROOM.z + .12, { potC: '#2f5d62', potR: .06, potH: .1, n: 6, size: .45, height: .16 });
  plant(deskX + .3, 1.74, -ROOM.z + .12, { potC: '#c4704f', potR: .055, potH: .09, n: 5, size: .4, height: .14 });

  /* ---------- kệ sách: mỗi cuốn một chương ---------- */
  const ticks = [...document.querySelectorAll('#chTicks button')];
  const SHELF = { x: 3.08, z: -ROOM.z + .2, w: 1.25 };
  const shelf = new THREE.Group(); shelf.position.set(SHELF.x, 0, SHELF.z); scene.add(shelf);
  const shelfM = woodMat('#74503a');
  contact(1.8, .8, SHELF.x, SHELF.z + .05);
  box(.05, 2.25, .38, shelfM, -SHELF.w / 2, 1.125, 0, shelf); box(.05, 2.25, .38, shelfM, SHELF.w / 2, 1.125, 0, shelf);
  box(SHELF.w, .02, .02, shelfM, 0, 1.12, -.18, shelf);
  const shelfYs = [.06, .62, 1.12, 1.62, 2.22];
  for (const y of shelfYs) box(SHELF.w + .05, .045, .38, shelfM, 0, y, 0, shelf);
  box(SHELF.w - .05, 2.2, .03, woodMat('#5a3c2a'), 0, 1.12, -.16, shelf);
  const rows = ticks.length > 6 ? 2 : 1, perRow = Math.ceil(ticks.length / rows);
  const bookRowY = rows === 2 ? [1.645, 1.145] : [1.645];
  const rowX = bookRowY.map(() => -SHELF.w / 2 + .08);
  const books = ticks.map((btn, i) => {
    const row = Math.floor(i / perRow);
    const thick = .1 + ((i * 37) % 5) * .01, hgt = .34 + ((i * 53) % 4) * .035, color = BOOK_COLORS[i % BOOK_COLORS.length];
    const spine = ctex(48, 160, (g, w, h) => {
      g.fillStyle = color; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,236,200,.4)'; g.fillRect(0, 12, w, 3); g.fillRect(0, h - 20, w, 3);
      g.fillStyle = '#fff3dc'; g.font = 'bold 20px ui-monospace, monospace'; g.textAlign = 'center';
      g.fillText(btn.dataset.n || String(i).padStart(2, '0'), w / 2, h - 32);
      g.fillStyle = 'rgba(255,236,200,.55)'; g.fillRect(w / 2 - 8, 34, 16, 52);
    });
    const side = mat(color, { roughness: .75 });
    const m = shade(new THREE.Mesh(new THREE.BoxGeometry(thick, hgt, .26), [side, side, mat('#efe6d4'), side, mat('#fff', { map: spine, roughness: .75 }), side]));
    const x = rowX[row] + thick / 2; rowX[row] += thick + .022;
    m.position.set(x, bookRowY[row] + hgt / 2, .03);
    m.userData = { kind: 'book', i, home: .03, out: 0, title: btn.getAttribute('aria-label') || '' };
    shelf.add(m);
    return m;
  });
  rowX.forEach((x, r) => { // sách nghiêng tựa vào cuối hàng + chặn sách
    const last = books[Math.min((r + 1) * perRow, books.length) - 1]; if (last) { last.rotation.z = -.14; last.position.x += .035; }
  });
  // trang trí các tầng còn lại
  rbox(.4, .26, .3, .04, mat(P.linen, { roughness: 1 }), -.35, .77, 0, shelf);
  // đèn lồng thuỷ tinh ở kệ: sáng lên khi trời tối, soi góc ổ mèo
  const jarM = new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: '#ffb45e', emissiveIntensity: 0, transparent: true, opacity: .55, roughness: .2 });
  put(new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .2, 16), jarM), shelf, .3, .75, .02);
  cyl(.095, .095, .025, mat(P.dark, { metalness: .5 }), .3, .862, .02, shelf, 16);
  const jarGlow = glow('#ffc070', .55, .3, .75, .06, shelf, 0);
  const jarLight = new THREE.PointLight('#ffb45e', 0, 3.2, 1.5); jarLight.position.set(.3, .78, .35); shelf.add(jarLight);
  for (let i = 0; i < 6; i++) { const b = box(.05 + (i % 3) * .015, .2 + (i % 2) * .05, .2, mat(BOOK_COLORS[(i + 5) % 12]), -.5 + i * .075, 2.22 + .12, .02, shelf); b.rotation.z = i === 5 ? -.3 : 0; }
  plant(SHELF.x + .38, 2.245, SHELF.z, { potC: '#efe6d4', potR: .07, potH: .12, n: 7, size: .55, height: .25 });
  ball(.06, mat('#d9c4a0', { roughness: .4 }), .4, .1, 0, shelf).scale.set(1, 1.4, 1);

  /* ---------- góc lò sưởi (tường trái) ---------- */
  const fp = new THREE.Group(); fp.position.set(-ROOM.x, 0, -.45); fp.rotation.y = Math.PI / 2; scene.add(fp);
  const brickTex = ctex(128, 128, (g, w, h) => {
    g.fillStyle = '#d9cbb8'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) { const v = 140 + ((r * 7 + c * 13) % 5) * 9; g.fillStyle = `rgb(${v + 20},${v - 40},${v - 60})`; g.fillRect(c * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14); }
  }, [2, 2]);
  const brickM = mat('#fff', { map: brickTex, roughness: .95 });
  rbox(1.6, 1.15, .45, .02, brickM, 0, .575, .225, fp);
  box(.95, .7, .3, mat('#1d1511', { roughness: 1 }), 0, .45, .32, fp);
  rbox(1.85, .08, .55, .02, woodMat(P.woodD), 0, 1.19, .26, fp);
  contact(2.1, 1.1, -ROOM.x + .4, -.45, Math.PI / 2);
  rbox(1.6, .06, .55, .01, mat('#7a6a5c', { roughness: .9 }), 0, .03, .58, fp);
  box(1.2, 1.4, .06, brickM, 0, 1.9, .03, fp); // ống khói trên tường
  const logM = mat('#5a3a26', { roughness: 1 });
  for (const [x, r] of [[-.18, .2], [.12, -.25]]) { const l = cyl(.05, .05, .55, logM, x, .2, .36, fp, 10); l.rotation.set(0, r, Math.PI / 2); }
  const flameM = [0, 1, 2].map(i => new THREE.MeshBasicMaterial({ color: ['#ff7a2a', '#ffb347', '#ffe08a'][i], transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const flames = [];
  for (let i = 0; i < 7; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(.06 + (i % 3) * .015, .28, 8, 1, true), flameM[i % 3]);
    f.position.set(-.25 + i * .085, .38, .36 + (i % 2) * .05); f.userData.seed = i * 1.7; fp.add(f); flames.push(f);
  }
  const fireGlow = glow('#ff8a3a', 1.6, 0, .45, .45, fp, 0);
  const fireLight = new THREE.PointLight('#ff8a3a', 0, 6, 1.4); fireLight.position.set(0, .55, .8); fp.add(fireLight);
  // nến và đồ trên bệ
  const candles = [-.6, -.48, .55].map((x, i) => {
    cyl(.025, .025, .12 + i * .04, mat('#f3ead6'), x, 1.23 + (.12 + i * .04) / 2, .3, fp, 10);
    return glow('#ffc070', .16, x, 1.23 + .12 + i * .04 + .03, .3, fp, 0);
  });
  rbox(.28, .34, .03, .01, mat(P.woodD), .05, 1.42, .1, fp);
  put(new THREE.Mesh(new THREE.PlaneGeometry(.22, .28), mat('#fff', { map: ctex(44, 56, (g, w, h) => { g.fillStyle = '#2f5d62'; g.fillRect(0, 0, w, h); g.fillStyle = '#f6c28b'; g.beginPath(); g.arc(22, 20, 8, 0, 7); g.fill(); g.fillStyle = '#d9a441'; g.fillRect(0, 38, w, 18); }) })), fp, .05, 1.42, .117);
  tag(fp, 'fire');

  // ổ nằm của mèo cạnh ghế cửa sổ (nhìn thấy từ góc mặc định)
  const bed = new THREE.Group(); bed.position.set(2.15, 0, -1.45); scene.add(bed);
  const bedM = fabricMat('#d9b8a4');
  contact(.95, .95, 2.15, -1.45);
  put(shade(new THREE.Mesh(new THREE.TorusGeometry(.27, .09, 10, 28), bedM)), bed, 0, .09, 0).rotation.x = Math.PI / 2;
  cyl(.25, .25, .06, fabricMat('#f1e4cc', 'flower'), 0, .04, 0, bed, 24);

  // ghế bành, chăn, đèn cây
  const arm = new THREE.Group(); arm.position.set(-2.95, 0, 1.75); arm.rotation.y = Math.PI * .78; scene.add(arm);
  const velvet = fabricMat('#bd7a5c', 'tuft');
  contact(1.5, 1.5, -2.95, 1.75);
  rbox(.92, .36, .86, .06, velvet, 0, .24, 0, arm);
  rbox(.7, .13, .68, .06, fabricMat('#c98668'), 0, .47, .05, arm);
  rbox(.92, .62, .2, .08, velvet, 0, .73, -.34, arm);
  for (const s of [-1, 1]) rbox(.16, .5, .86, .07, velvet, s * .4, .43, 0, arm);
  for (const [dx, dz] of [[-.38, -.36], [.38, -.36], [-.38, .36], [.38, .36]]) cyl(.025, .02, .08, woodDM, dx, .04, dz, arm, 8);
  const throwM = mat('#e9dcc4', { roughness: 1, side: THREE.DoubleSide, map: ctex(64, 64, (g, w, h) => { g.fillStyle = '#e9dcc4'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(47,93,98,.55)'; for (let i = 0; i < 64; i += 16) { g.fillRect(i, 0, 5, h); g.fillRect(0, i, w, 5); } }) });
  const throwG = new THREE.PlaneGeometry(.5, .9, 4, 8), tp = throwG.attributes.position;
  for (let i = 0; i < tp.count; i++) { const y = tp.getY(i); tp.setZ(i, y > .15 ? 0 : (y - .15) * -.0); }
  const thr = shade(new THREE.Mesh(throwG, throwM)); thr.position.set(.38, .72, -.02); thr.rotation.set(-1.2, 0, -.15); arm.add(thr);
  const CHAIR_SEAT = new THREE.Vector3(0, .54, .06).applyMatrix4(arm.updateMatrixWorld() || arm.matrixWorld);
  const CHAIR_FWD = new THREE.Vector3(Math.sin(arm.rotation.y), 0, Math.cos(arm.rotation.y));

  const flamp = new THREE.Group(); flamp.position.set(-3.55, 0, 2.6); scene.add(flamp);
  cyl(.16, .18, .03, mat(P.dark, { metalness: .4, roughness: .4 }), 0, .015, 0, flamp);
  contact(.6, .6, -3.55, 2.6);
  cyl(.014, .014, 1.55, mat(P.dark, { metalness: .4, roughness: .4 }), 0, .79, 0, flamp, 8);
  const fShadeM = fabricMat(P.linen, null, { side: THREE.DoubleSide, emissive: '#ffcf8a', emissiveIntensity: 0, transparent: true, opacity: .96 });
  put(new THREE.Mesh(new THREE.CylinderGeometry(.17, .24, .3, 24, 1, true), fShadeM), flamp, 0, 1.62, 0);
  const flampGlow = glow('#ffd08a', 1.1, 0, 1.6, 0, flamp, 0);
  const flampLight = new THREE.PointLight('#ffc477', 0, 6, 1.4); flampLight.position.set(0, 1.5, 0); flamp.add(flampLight);
  tag(flamp, 'flamp');

  /* ---------- góc nhạc (tường phải): tủ, đĩa than, loa, tranh ---------- */
  const hifi = new THREE.Group(); hifi.position.set(ROOM.x - .27, 0, .45); hifi.rotation.y = -Math.PI / 2; scene.add(hifi);
  rbox(1.45, .66, .5, .02, woodM, 0, .36, 0, hifi);
  contact(.9, 1.9, ROOM.x - .3, .45, 0);
  for (const x of [-.36, .36]) { box(.68, .56, .01, woodDM, x, .36, .255, hifi); cyl(.012, .012, .03, brass, x + (x < 0 ? .26 : -.26), .4, .27, hifi, 8).rotation.x = Math.PI / 2; }
  for (const [dx, dz] of [[-.66, -.2], [.66, -.2], [-.66, .2], [.66, .2]]) cyl(.02, .015, .03, woodDM, dx, .015, dz, hifi, 8);
  const tt = new THREE.Group(); tt.position.set(-.1, .69, 0); hifi.add(tt);
  rbox(.48, .07, .38, .015, mat('#d8c7a5', { roughness: .5 }), 0, .035, 0, tt);
  const platter = new THREE.Group(); platter.position.set(-.05, .075, 0); tt.add(platter);
  cyl(.16, .16, .015, mat('#20201f', { roughness: .3, metalness: .2 }), 0, 0, 0, platter, 32);
  const recLabel = put(new THREE.Mesh(new THREE.CircleGeometry(.05, 24), mat('#fff', { map: ctex(64, 64, (g) => { g.fillStyle = '#c4552f'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#f2c374'; g.fillRect(0, 28, 64, 8); g.fillStyle = '#111'; g.beginPath(); g.arc(32, 32, 3, 0, 7); g.fill(); }) })), platter, 0, .009, 0);
  recLabel.rotation.x = -Math.PI / 2;
  const tonearm = new THREE.Group(); tonearm.position.set(.17, .1, -.12); tt.add(tonearm);
  const ta = box(.01, .01, .26, mat('#bfc3c7', { metalness: .8, roughness: .3 }), 0, 0, .11, tonearm); ta.rotation.y = .2;
  for (const x of [-.6, .6]) {
    rbox(.24, .36, .22, .03, woodMat('#5a3a28'), x, .87, 0, hifi);
    cyl(.07, .07, .01, mat('#1f1a17', { roughness: .8 }), x, .9, .112, hifi, 20).rotation.x = Math.PI / 2;
    cyl(.035, .035, .01, mat('#1f1a17', { roughness: .8 }), x, .77, .112, hifi, 16).rotation.x = Math.PI / 2;
  }
  tag(hifi, 'music');
  // đèn lồng nhỏ trên tủ nhạc: góc này không tối hẳn vào ban đêm
  const lanM = new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: '#ffb45e', emissiveIntensity: 0, transparent: true, opacity: .6, roughness: .2 });
  put(new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, .16, 12), lanM), hifi, .42, .77, .05);
  cyl(.075, .075, .02, mat(P.dark, { metalness: .5 }), .42, .86, .05, hifi, 12);
  const lanGlow = glow('#ffc070', .45, .42, .77, .1, hifi, 0);
  const lanLight = new THREE.PointLight('#ffb45e', 0, 3, 1.5); lanLight.position.set(.42, .9, .4); hifi.add(lanLight);
  art(1.0, .7, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f6d7a8'); gr.addColorStop(1, '#e79a6c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff4dc'; g.beginPath(); g.arc(w * .68, h * .36, w * .1, 0, 7); g.fill();
    g.fillStyle = '#c4704f'; g.beginPath(); g.moveTo(0, h * .75); g.quadraticCurveTo(w * .3, h * .45, w * .6, h * .7); g.quadraticCurveTo(w * .8, h * .85, w, h * .62); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.fillStyle = '#2f5d62'; g.beginPath(); g.moveTo(0, h * .88); g.quadraticCurveTo(w * .5, h * .7, w, h * .9); g.lineTo(w, h); g.lineTo(0, h); g.fill();
  }, ROOM.x - .02, 1.75, .45, -Math.PI / 2);

  /* ---------- tường trước: cửa ra vào, móc áo, bát ăn của mèo ---------- */
  const door = new THREE.Group(); door.position.set(2.3, 0, ROOM.z - .03); door.rotation.y = Math.PI; scene.add(door);
  rbox(.95, 2.1, .06, .015, woodMat('#86593b'), 0, 1.05, 0, door);
  for (const [y, h] of [[1.5, .7], [.6, .7]]) rbox(.7, h, .02, .01, mat('#6b452d', { roughness: .6 }), 0, y, .035, door);
  ball(.035, brass, .36, 1.02, .06, door);
  for (const s of [-1, 1]) box(.06, 2.16, .08, trimM, s * .5, 1.08, 0, door);
  box(1.06, .06, .08, trimM, 0, 2.16, 0, door);
  const hooks = new THREE.Group(); hooks.position.set(.9, 1.7, ROOM.z - .03); hooks.rotation.y = Math.PI; scene.add(hooks);
  box(.6, .06, .03, woodDM, 0, 0, 0, hooks);
  const scarf = rbox(.14, .6, .04, .02, mat('#c4704f', { roughness: 1 }), -.15, -.3, .05, hooks); scarf.rotation.z = .05;
  rbox(.32, .36, .12, .05, mat('#2f5d62', { roughness: 1 }), .15, -.22, .08, hooks);
  const bowls = new THREE.Group(); bowls.position.set(-.5, 0, -1.75); scene.add(bowls); // bát ăn giữa bàn và ghế cửa sổ
  rbox(.6, .012, .32, .006, fabricMat('#a9b8a0'), 0, .006, 0, bowls);
  cyl(.09, .07, .055, mat('#efe6d4', { roughness: .4 }), -.14, .04, 0, bowls);
  cyl(.09, .07, .055, mat('#c4552f', { roughness: .4 }), .14, .04, 0, bowls);
  cyl(.075, .075, .005, mat('#7fb3c4', { roughness: .1, metalness: .1 }), -.14, .062, 0, bowls);
  for (let i = 0; i < 9; i++) ball(.016, mat('#8a5a3b'), .14 + Math.cos(i * 2.4) * .04, .066, Math.sin(i * 2.4) * .04, bowls, 6);
  const BOWL = V3(bowls.position.x + .14, 0, bowls.position.z);

  // thảm tròn giữa phòng + cuộn len
  // thảm dệt bầu dục màu dịu: viền hoa văn, nền kem, tua rua (thay thảm sọc cầu vồng)
  const rugTex = ctex(512, 512, (g, w) => {
    const c = w / 2, ring = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, r, 0, 7); g.fill(); };
    ring(256, '#e9dcc4'); ring(248, '#c98a78'); ring(226, '#efe4d0'); ring(214, '#b98a6a');
    ring(208, '#f3e9d8');
    for (let i = 0; i < 36; i++) { const a = i / 36 * 6.283; g.fillStyle = i % 2 ? '#7f9a8a' : '#d8a66a'; g.save(); g.translate(c + Math.cos(a) * 237, c + Math.sin(a) * 237); g.rotate(a); g.beginPath(); g.moveTo(0, -6); g.lineTo(5, 0); g.lineTo(0, 6); g.lineTo(-5, 0); g.fill(); g.restore(); }
    g.strokeStyle = 'rgba(160,120,95,.35)'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, 150, 0, 7); g.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.fillStyle = 'rgba(201,138,120,.45)'; g.beginPath(); g.ellipse(c + Math.cos(a) * 100, c + Math.sin(a) * 100, 18, 8, a, 0, 7); g.fill(); }
    ring(46, 'rgba(127,154,138,.55)'); ring(26, 'rgba(216,166,106,.6)');
    for (let i = 0; i < 3500; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '90,60,40'},${Math.random() * .06})`; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); }
  });
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1, 64), mat('#fff', { roughness: 1, map: rugTex }));
  const fringe = new THREE.Mesh(new THREE.RingGeometry(1, 1.045, 64, 1), mat('#efe4d0', { roughness: 1, map: ctex(256, 8, (g, w, h) => { for (let x = 0; x < w; x += 2) { g.fillStyle = x % 4 ? '#e6d8bf' : '#f4ead8'; g.fillRect(x, 0, 1.4, h); } }) }));
  fringe.position.z = .0005; rug.add(fringe);
  rug.rotation.x = -Math.PI / 2; rug.scale.set(1.7, 1.0, 1); rug.position.set(.35, .004, -.35); rug.receiveShadow = true; scene.add(rug); // trong khung nhìn mặc định
  const yarn = shade(new THREE.Mesh(new THREE.SphereGeometry(.065, 14, 10), mat('#fff', { roughness: 1, map: ctex(64, 32, (g, w, h) => { g.fillStyle = '#c96a5a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f08a6a'; g.lineWidth = 2; for (let i = -4; i < 12; i++) { g.beginPath(); g.moveTo(i * 8, 0); g.lineTo(i * 8 + 16, h); g.stroke(); } }) })));
  yarn.position.set(.9, .065, -.55); scene.add(yarn);
  const yarnV = V3(0, 0, 0);

  /* ---------- trang trí thêm: chậu cây treo, nệm ngồi, chồng sách dưới sàn ---------- */
  const hang = new THREE.Group(); hang.position.set(WIN.l - .55, 2.1, -ROOM.z + .45); scene.add(hang);
  for (const a of [0, 2.1, 4.2]) { const r = cyl(.003, .003, .95, mat('#cdb48a'), Math.cos(a) * .07, .47, Math.sin(a) * .07, hang, 4); r.rotation.set(Math.sin(a) * .07, 0, -Math.cos(a) * .07); }
  cyl(.13, .09, .16, mat('#e8d9bf', { roughness: .8 }), 0, 0, 0, hang, 18);
  const vineM = [leafM[0], leafM[2]];
  for (let i = 0; i < 9; i++) { // dây trầu bà rủ xuống
    const a = i * .7, len = .25 + (i % 4) * .14;
    for (let k = 0; k < 5; k++) { const lf = shade(new THREE.Mesh(leafGeo, vineM[(i + k) % 2])); lf.scale.setScalar(.38); lf.position.set(Math.cos(a) * (.12 + k * .01), .05 - k * len / 4, Math.sin(a) * (.12 + k * .01)); lf.rotation.set(Math.PI + .4, a, .3 * (k % 2 ? 1 : -1)); hang.add(lf); }
  }
  hang.userData.sway = [hang]; plants.push(hang);
  const pouf = rbox(.62, .2, .62, .1, fabricMat(P.mustard, 'check'), -2.3, .1, .55); pouf.rotation.y = .4; contact(.95, .95, -2.3, .55);
  rbox(.46, .12, .46, .06, fabricMat(P.rose), -2.25, .26, .52).rotation.y = .9;
  [P.teal, P.rose, P.mustard, '#5a6f8c'].forEach((c, i) => { const b = rbox(.3 - i * .02, .055, .22, .01, mat(c), SHELF.x - .95, .03 + i * .055, SHELF.z + .55); b.rotation.y = i * .3 - .3; });
  contact(.6, .5, SHELF.x - .95, SHELF.z + .55);

  /* ---------- dây đèn ---------- */
  const fairy = [];
  const fairyM = new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false });
  const anchors = [-3.9, -2.2, -.3, 1.9, 3.9];
  for (let k = 0; k < anchors.length - 1; k++) {
    for (let j = 0; j < 12; j++) {
      const u = j / 12, x = anchors[k] + (anchors[k + 1] - anchors[k]) * u, y = 2.92 - Math.sin(u * Math.PI) * .22;
      const b = put(new THREE.Mesh(new THREE.SphereGeometry(.016, 6, 5), fairyM), scene, x, y, -ROOM.z + .05);
      fairy.push({ b, g: glow(['#ffcf87', '#ffe2b0', '#ffb86b'][j % 3], .2, x, y, -ROOM.z + .07, scene, 0), seed: Math.random() * 6.28 });
    }
  }
  const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(fairy.map(f => f.b.position)), new THREE.LineBasicMaterial({ color: '#3b2a20' }));
  scene.add(wire);
  const fairyLight = new THREE.PointLight('#ffc98a', 0, 4, 1.5); fairyLight.position.set(0, 2.7, -2.6); scene.add(fairyLight);

  /* ---------- ánh sáng chính ---------- */
  const hemi = new THREE.HemisphereLight('#6c7cb8', '#251f30', .3); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#8ea6ff', 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(TOUCH ? 1024 : 2048, TOUCH ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .006; // normalBias lớn làm nắng rò qua tường vào đồ sát tường (lưng tủ nhấp nháy)
  scene.add(sun, sun.target);
  // vệt nắng qua cửa sổ (khối sáng mờ) + bụi bay trong nắng
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(8 * 3), 3));
  beamGeo.setAttribute('fade', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
  beamGeo.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  const beamM = new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color('#ffd49a') }, uI: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'attribute float fade; varying float vF; varying vec3 vW; void main(){ vF = fade; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform vec3 uC; uniform float uI, uT; varying float vF; varying vec3 vW; void main(){ float a = uI * pow(1. - vF, 1.6) * (.75 + .25 * sin(vW.x * 2.3 + vW.y * 1.7 + uT * .25)); gl_FragColor = vec4(uC * a, a); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamM); beam.frustumCulled = false; scene.add(beam);
  const winCorners = [V3(WIN.l, WIN.y0, -ROOM.z), V3(WIN.r, WIN.y0, -ROOM.z), V3(WIN.r, WIN.y1, -ROOM.z), V3(WIN.l, WIN.y1, -ROOM.z)];
  const DUST = TOUCH ? 70 : 150;
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(DUST * 3), 3));
  const dustM = new THREE.PointsMaterial({ color: '#fff1cf', size: .018, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: glowTex });
  const dust = new THREE.Points(dustGeo, dustM); dust.frustumCulled = false; scene.add(dust);
  const dustSeed = Array.from({ length: DUST }, () => ({ u: Math.random(), v: Math.random(), s: Math.random(), w: Math.random() * 6.28 }));
  const sunDir = V3(0, -1, 1), sunPatch = V3(WIN.x, 0, -1.6);
  function updateBeam(t) {
    const d = sunDir, pos = beamGeo.attributes.position;
    const far = c => { let k = c.y / -d.y; const zMax = ROOM.z - .05 - c.z; if (k * d.z > zMax) k = zMax / d.z; const xLim = d.x > 0 ? (ROOM.x - c.x) / d.x : d.x < 0 ? (-ROOM.x - c.x) / d.x : 1e9; return c.clone().addScaledVector(d, Math.min(k, xLim)); };
    winCorners.forEach((c, i) => { pos.setXYZ(i, c.x, c.y, c.z); const f = far(c); pos.setXYZ(i + 4, f.x, f.y, f.z); });
    pos.needsUpdate = true;
    const dp = dustGeo.attributes.position;
    dustSeed.forEach((s, i) => {
      s.s = (s.s + .0007) % 1;
      const c = V3(WIN.l + (WIN.r - WIN.l) * s.u, WIN.y0 + (WIN.y1 - WIN.y0) * s.v, -ROOM.z), f = far(c);
      const p = c.lerp(f, s.s * .85);
      dp.setXYZ(i, p.x + Math.sin(t * .3 + s.w) * .05, p.y + Math.sin(t * .2 + s.w * 2) * .05, p.z);
    });
    dp.needsUpdate = true;
    // chỗ nắng rơi xuống sàn (mèo nằm sưởi buổi trưa)
    const c = V3(WIN.x, WIN.cy, -ROOM.z), f = far(c);
    sunPatch.set(clamp(f.x, -2.3, 2.6), 0, clamp(f.z, -1.9, 2.1));
  }

  /* ---------- hạt bay: nốt nhạc từ radio, chữ z khi mèo ngủ, tim khi vuốt mèo ---------- */
  const glyphTex = {};
  const glyph = (ch, color) => glyphTex[ch + color] || (glyphTex[ch + color] = ctex(64, 64, g => { g.fillStyle = color; g.font = 'bold 44px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 32, 34); }));
  const parts = [];
  function emit(ch, color, p, v, life = 2.4, size = .1) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glyph(ch, color), transparent: true, depthWrite: false, opacity: 0 }));
    s.position.copy(p); s.scale.setScalar(size); scene.add(s);
    parts.push({ s, v, life, age: 0, size });
  }

  /* ---------- con mèo ---------- */
  const cat = (() => { // mèo cam mũm mĩm: thân tròn, má phúng phính, mắt to có đốm sáng, đuôi xù
    const furTex = ctex(256, 128, (g, w, h) => {
      g.fillStyle = '#e8a065'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { // vằn lượn sóng, mờ
        g.strokeStyle = `rgba(176,92,44,${.22 + (i % 2) * .1})`; g.lineWidth = 4 + (i % 3) * 2;
        g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, i * 14 + 6 + Math.sin(x * .05 + i) * 3); g.stroke();
      }
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,236,210,0)'); gr.addColorStop(.75, 'rgba(255,236,210,0)'); gr.addColorStop(1, 'rgba(255,236,210,.55)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 900, .08);
    });
    const softTex = ctex(64, 64, (g, w, h) => { g.fillStyle = '#e8a065'; g.fillRect(0, 0, w, h); speckle(g, w, h, 200, .08); });
    const furS = mat('#fff', { roughness: 1, map: furTex }), fur = mat('#fff', { roughness: 1, map: softTex }), cream = mat('#f6e7cf', { roughness: 1 });
    const dark = mat('#1c120c', { roughness: .15 }), pink = mat('#eba29a', { roughness: .7 }), shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const root = new THREE.Group(); scene.add(root);
    const hip = new THREE.Group(); hip.position.set(0, .17, -.09); root.add(hip);
    const torso = new THREE.Group(); hip.add(torso);
    put(shade(new THREE.Mesh(new THREE.CapsuleGeometry(.088, .18, 8, 20), furS)), torso, 0, .005, .1).rotation.x = Math.PI / 2;
    ball(.092, furS, 0, .01, .01, torso, 20).scale.set(1, .95, 1);   // mông tròn
    ball(.084, fur, 0, .012, .2, torso, 20);                         // vai
    ball(.068, cream, 0, -.03, .23, torso, 18).scale.set(1, 1, .9);  // ngực lông kem
    const neck = new THREE.Group(); neck.position.set(0, .06, .26); torso.add(neck);
    const head = new THREE.Group(); head.position.set(0, .05, .03); head.rotation.order = 'YXZ'; neck.add(head);
    ball(.08, fur, 0, 0, 0, head, 24).scale.set(1.06, .9, .94);
    for (const s of [-1, 1]) {
      ball(.046, fur, s * .045, -.03, .028, head, 16).scale.set(1, .85, .9);          // má
      const ear = new THREE.Group(); ear.position.set(s * .046, .058, -.008); ear.rotation.set(-.15, 0, -s * .38); head.add(ear);
      put(shade(new THREE.Mesh(new THREE.ConeGeometry(.034, .07, 14), fur)), ear, 0, .028, 0).scale.set(1, 1, .55);
      put(new THREE.Mesh(new THREE.ConeGeometry(.022, .048, 12), pink), ear, 0, .024, .008).scale.set(1, 1, .4);
      ball(.022, cream, s * .016, -.03, .066, head, 12).scale.set(1, .85, .9);         // má phính có ria
    }
    ball(.024, cream, 0, -.047, .058, head, 10).scale.set(1, .7, .9);                    // cằm
    ball(.01, pink, 0, -.016, .086, head, 10).scale.set(1.35, .8, .8);                    // mũi
    const eyes = [-1, 1].map(s => {
      const e = ball(.018, dark, s * .034, .01, .066, head, 14); e.scale.z = .6;
      put(new THREE.Mesh(new THREE.SphereGeometry(.0055, 8, 6), shine), e, .005, .007, .014);
      return e;
    });
    const whisk = [];
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) whisk.push(s * .03, -.03, .078, s * .13, -.022 + (k - 1) * .02, .07 - k * .008);
    const wg = new THREE.BufferGeometry(); const wp = [];
    for (let i = 0; i < whisk.length; i += 6) wp.push(...whisk.slice(i, i + 6));
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
    head.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#fff6e6', transparent: true, opacity: .7 })));
    const legs = { fl: null, fr: null, bl: null, br: null };
    const leg = (parent, x, y, z, thigh) => {
      const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
      if (thigh) ball(.058, furS, 0, -.015, 0, g, 14).scale.set(.8, 1.05, 1.25);
      put(shade(new THREE.Mesh(new THREE.CapsuleGeometry(.023, .11, 4, 10), fur)), g, 0, -.075, 0);
      ball(.027, cream, 0, -.148, .01, g, 12).scale.set(1, .65, 1.3);
      return g;
    };
    legs.fl = leg(torso, -.05, -.02, .2); legs.fr = leg(torso, .05, -.02, .2);
    legs.bl = leg(hip, -.058, 0, 0, true); legs.br = leg(hip, .058, 0, 0, true);
    const tail = []; let tp = new THREE.Group(); tp.position.set(0, .03, -.08); torso.add(tp);
    const tipM = mat('#b8683a', { roughness: 1 });
    for (let i = 0; i < 8; i++) { // đuôi xù: khúc tròn nối khớp cầu, không hở
      const r = .027 - i * .0016, m = i > 5 ? tipM : fur;
      put(shade(new THREE.Mesh(new THREE.CylinderGeometry(r * .94, r, .062, 12), m)), tp, 0, 0, -.031).rotation.x = Math.PI / 2;
      ball(r, m, 0, 0, -.058, tp, 10);
      tail.push(tp);
      const n = new THREE.Group(); n.position.set(0, 0, -.058); tp.add(n); tp = n;
    }
    root.traverse(o => { if (o.isMesh) o.userData.kind = 'cat'; });
    return { root, hip, torso, neck, head, eyes, legs, tail };
  })();
  const POSES = {
    stand:  { hipY: .17, pitch: 0, roll: 0, fl: 0, bl: 0, len: 1, hp: 0, hy: 0, hd: 0, tUp: .9, tCurl: 0, tAmp: .25, eye: 1, paw: 0 },
    walk:   { hipY: .17, pitch: 0, roll: 0, fl: 0, bl: 0, len: 1, hp: .08, hy: 0, hd: 0, tUp: 1.1, tCurl: 0, tAmp: .2, eye: 1, paw: 0 },
    sit:    { hipY: .1, pitch: -.72, roll: 0, fl: .72, bl: -1.35, len: 1.28, hp: .45, hy: 0, hd: 0, tUp: -.25, tCurl: .4, tAmp: .1, eye: 1, paw: 0 },
    groom:  { hipY: .1, pitch: -.72, roll: 0, fl: .72, bl: -1.35, len: 1.28, hp: .95, hy: .55, hd: -.01, tUp: -.25, tCurl: .4, tAmp: .08, eye: .3, paw: 1 },
    loaf:   { hipY: .085, pitch: .04, roll: 0, fl: -1.45, bl: -1.35, len: 1, hp: .05, hy: 0, hd: -.015, tUp: -.15, tCurl: .55, tAmp: .06, eye: .85, paw: 0 },
    sleep:  { hipY: .08, pitch: .05, roll: .32, fl: -1.45, bl: -1.3, len: 1, hp: .6, hy: 1.25, hd: -.05, tUp: -.2, tCurl: 1, tAmp: .03, eye: .06, paw: 0 },
    side:   { hipY: .088, pitch: 0, roll: 1.38, fl: -.65, bl: .65, len: 1, hp: -.1, hy: 0, hd: -.005, tUp: 0, tCurl: .1, tAmp: .1, eye: .08, paw: 0 },
    eat:    { hipY: .16, pitch: .12, roll: 0, fl: -.1, bl: .05, len: 1, hp: .95, hy: 0, hd: -.05, tUp: .7, tCurl: 0, tAmp: .2, eye: .7, paw: 0 },
    crouch: { hipY: .15, pitch: .3, roll: 0, fl: -.6, bl: .1, len: 1, hp: -.35, hy: 0, hd: 0, tUp: .15, tCurl: 0, tAmp: .7, eye: 1, paw: 0 },
    jump:   { hipY: .17, pitch: -.25, roll: 0, fl: -.9, bl: .9, len: 1, hp: -.1, hy: 0, hd: 0, tUp: .4, tCurl: 0, tAmp: .1, eye: 1, paw: 0 },
  };
  const pose = { ...POSES.sleep };
  const C = { x: 2.15, z: -1.45, y: .05, yaw: 1.2, steps: [], act: null, t: 0, walk: 0, phase: 0, blink: 0, react: 0, lookAt: null, lookT: 0, pose: 'sleep', elev: null, zT: 0, played: 0, prev: '' };
  const SPOTS = {
    seat: k => { const x = WIN.x + rand(-.55, .55); return { p: V3(x, SEAT_Y, -ROOM.z + .33), ap: V3(x, 0, -ROOM.z + 1.0), face: k === 'sit' ? Math.PI : pick([Math.PI / 2, -Math.PI / 2]), elev: 'seat' }; },
    bed: () => ({ p: V3(bed.position.x, .05, bed.position.z), face: rand(-3, 3) }),
    bowl: () => ({ p: V3(BOWL.x, 0, BOWL.z - .26), face: 0 }),
    rug: () => { const a = rand(0, 6.28), r = Math.sqrt(Math.random()); return { p: V3(rug.position.x + Math.cos(a) * r * 1.1, 0, rug.position.z + Math.sin(a) * r * .55), face: rand(-3, 3) }; },
    fire: () => ({ p: V3(-2.85, 0, rand(-.95, -.1)), face: -Math.PI / 2 }),
    chair: () => ({ p: V3(CHAIR_SEAT.x, CHAIR_SEAT.y, CHAIR_SEAT.z), ap: CHAIR_SEAT.clone().addScaledVector(CHAIR_FWD, .6).setY(0), face: arm.rotation.y, elev: 'chair' }),
    sun: () => ({ p: sunPatch.clone(), face: rand(-3, 3) }),
    wander: () => ({ p: V3(rand(-1.2, 2.3), 0, rand(-1.6, .2)) }), // vùng sàn thấy được từ góc mặc định
  };
  // [việc, chỗ, giây, trọng số] – việc chính của mỗi thời điểm có trọng số cao nhất
  const PLANS = {
    morning: [['side', 'seat', 40, 6], ['groom', 'seat', 12, 2], ['eat', 'bowl', 14, 2], ['sit', 'sun', 16, 1], ['wander', 'wander', 5, 1]],
    noon:    [['eat', 'bowl', 16, 3], ['side', 'sun', 34, 3], ['play', 'rug', 22, 2], ['groom', 'rug', 12, 1], ['wander', 'wander', 5, 1]],
    evening: [['play', 'rug', 30, 4], ['loaf', 'fire', 26, 2], ['eat', 'bowl', 12, 1], ['loaf', 'chair', 30, 1], ['wander', 'wander', 5, 1]],
    night:   [['sleep', 'bed', 70, 5], ['sleep', 'chair', 70, 2], ['sit', 'seat', 22, 1], ['groom', 'bed', 12, 1]],
  };
  const ACT_NAME = { side: 'đang tắm nắng', groom: 'đang chải lông', eat: 'đang ăn', sit: 'đang ngồi ngắm', play: 'đang chơi cuộn len', loaf: 'đang nằm sưởi', sleep: 'đang ngủ', wander: 'đang đi dạo' };
  function choose() {
    const list = PLANS[theme()] || PLANS.night;
    const opts = list.filter(a => a[0] + a[1] !== C.prev || a[0] === 'sleep');
    let r = Math.random() * opts.reduce((s, a) => s + a[3], 0);
    for (const a of opts) { if ((r -= a[3]) <= 0) return a; }
    return opts[0];
  }
  function planNext() {
    const [kind, where, dur] = choose(); C.prev = kind + where;
    const sp = SPOTS[where](kind), steps = [];
    if (C.elev && sp.elev !== C.elev) steps.push({ k: 'jump', to: C.downAt.clone(), y: 0, elev: null });
    if (sp.elev) { steps.push({ k: 'walk', to: sp.ap }); steps.push({ k: 'jump', to: sp.p, y: sp.p.y, elev: sp.elev, down: sp.ap }); }
    else steps.push({ k: 'walk', to: sp.p, y: sp.p.y });
    if (sp.face != null) steps.push({ k: 'face', yaw: sp.face });
    steps.push({ k: 'do', what: kind, dur: dur * rand(.8, 1.2) });
    C.steps = steps; C.act = kind;
  }
  function settle() { // lúc tải trang: mèo đã đang làm việc chính của thời điểm, không phải đi từ đầu
    const [kind, where, dur] = (PLANS[theme()] || PLANS.night)[0];
    const sp = SPOTS[where](kind);
    C.x = sp.p.x; C.z = sp.p.z; C.y = sp.p.y || 0; C.yaw = sp.face ?? 0; C.elev = sp.elev || null; C.downAt = sp.ap || null;
    C.steps = [{ k: 'do', what: kind, dur }]; C.act = kind; C.prev = kind + where;
    Object.assign(pose, POSES[kind === 'play' ? 'crouch' : kind] || POSES.sit);
  }
  settle();
  let lastTheme = theme();
  const catPos = () => V3(C.x, C.y, C.z);
  const turnTo = (yaw, dt, rate = 4) => { const d = angDiff(C.yaw, yaw); C.yaw += clamp(d, -rate * dt, rate * dt); return Math.abs(d); };
  function updateCat(dt, t) {
    if (theme() !== lastTheme) { // đổi thời điểm: mèo chuyển sang việc hợp giờ mới (vừa tải trang thì đặt luôn vào chỗ)
      lastTheme = theme(); const s = C.steps[0];
      if (t < 4) settle(); else if (s && s.k === 'do' && s.t > 2) s.dur = Math.min(s.dur, s.t + 1.5);
    }
    let want = 'stand', walking = 0;
    const s = C.steps[0];
    if (C.react > 0) {
      C.react -= dt;
      want = C.act === 'sleep' ? 'sleep' : C.act === 'side' ? 'side' : 'sit';
    } else if (!s) planNext();
    else if (s.k === 'walk') {
      const dx = s.to.x - C.x, dz = s.to.z - C.z, dist = Math.hypot(dx, dz);
      if (dist < .04) { C.steps.shift(); }
      else {
        const off = turnTo(Math.atan2(dx, dz), dt, 5);
        const sp = .55 * clamp(1 - off / 1.2, 0, 1) * (s.fast ? 1.6 : 1);
        const m = Math.min(dist, sp * dt); C.x += Math.sin(C.yaw) * m; C.z += Math.cos(C.yaw) * m;
        if (s.y != null) C.y += (s.y * clamp(1 - dist / .3, 0, 1) - C.y) * damp(8, dt);
        else C.y += (0 - C.y) * damp(8, dt);
        walking = sp / .55; want = 'walk';
      }
    } else if (s.k === 'jump') {
      if (!s.t) { s.t = 0; s.from = catPos(); turnTo(Math.atan2(s.to.x - C.x, s.to.z - C.z), 1, 99); }
      s.t += dt / .62;
      const u = Math.min(1, s.t), e = u * u * (3 - 2 * u);
      C.x = s.from.x + (s.to.x - s.from.x) * e; C.z = s.from.z + (s.to.z - s.from.z) * e;
      C.y = s.from.y + (s.y - s.from.y) * e + Math.sin(u * Math.PI) * .28;
      want = 'jump';
      if (u >= 1) { C.steps.shift(); C.elev = s.elev; C.downAt = s.down || null; C.y = s.y; }
    } else if (s.k === 'face') {
      if (turnTo(s.yaw, dt, 3) < .05) C.steps.shift();
      want = 'stand';
    } else if (s.k === 'do') {
      s.t = (s.t || 0) + dt;
      want = s.what === 'wander' ? 'sit' : s.what;
      if (s.what === 'play') want = playStep(s, dt);
      if (s.what === 'sleep') { C.zT -= dt; if (C.zT < 0) { C.zT = 2.2; const hp = cat.head.getWorldPosition(V3()); emit('z', '#f3ead6', hp.add(V3(.05, .08, 0)), V3(.03, .12, 0), 3, .09); } }
      if (s.t > s.dur) { C.steps.shift(); if (s.what === 'wander' && Math.random() < .5) C.steps.push({ k: 'walk', to: SPOTS.wander().p }, { k: 'do', what: 'sit', dur: rand(3, 6) }); }
    }
    // tư thế: hoà dần về tư thế đích
    const target = POSES[want] || POSES.stand, k = damp(want === 'jump' ? 14 : 4, dt);
    for (const key in target) pose[key] += (target[key] - pose[key]) * k;
    C.walk += (walking - C.walk) * damp(8, dt);
    C.phase += dt * 9 * Math.max(.2, C.walk);
    const sw = Math.sin(C.phase) * .55 * C.walk;
    // nhìn: theo chuột khi được vuốt, nhìn radio khi bắt đầu phát
    let lookYaw = 0;
    if (C.lookT > 0 && C.lookAt && want !== 'sleep' && want !== 'side') {
      C.lookT -= dt;
      const d = angDiff(C.yaw, Math.atan2(C.lookAt.x - C.x, C.lookAt.z - C.z));
      lookYaw = clamp(d, -1.2, 1.2) * clamp(C.lookT, 0, 1);
    }
    const breathe = Math.sin(t * (want === 'sleep' ? 1.6 : 2.6)) * (want === 'walk' ? 0 : 1);
    cat.root.position.set(C.x, C.y, C.z); cat.root.rotation.y = C.yaw;
    cat.hip.position.y = pose.hipY + Math.abs(Math.sin(C.phase)) * .012 * C.walk;
    cat.hip.rotation.z = pose.roll;
    cat.torso.rotation.x = pose.pitch;
    cat.torso.scale.set(1 + breathe * .025, 1 + breathe * .025, 1);
    cat.legs.fl.rotation.x = pose.fl + sw - pose.paw * 1.2; cat.legs.fr.rotation.x = pose.fl - sw;
    cat.legs.fl.scale.y = cat.legs.fr.scale.y = pose.len;
    cat.legs.bl.rotation.x = pose.bl - sw; cat.legs.br.rotation.x = pose.bl + sw;
    cat.neck.position.y = .06 + pose.hd;
    cat.head.rotation.x = pose.hp + (want === 'eat' ? Math.sin(t * 7) * .1 : 0) + (want === 'groom' ? Math.sin(t * 9) * .08 : 0);
    cat.head.rotation.y = pose.hy + lookYaw;
    cat.tail.forEach((g, i) => {
      g.rotation.x = pose.tUp / 8 + (i === 0 ? .2 : 0);
      g.rotation.y = pose.tCurl * .38 + Math.sin(t * (want === 'crouch' ? 9 : 1.8) - i * .55) * pose.tAmp * (i / 8 + .2);
    });
    C.blink -= dt; if (C.blink < -.12) C.blink = rand(2.5, 6);
    const open = pose.eye * (C.blink < 0 ? .1 : 1);
    cat.eyes.forEach(e => e.scale.y = Math.max(.08, open));
  }
  // chơi len: rình -> vồ -> đập cuộn len -> đuổi theo
  function playStep(s, dt) {
    s.ph = s.ph || 'crouch'; s.pt = (s.pt || 0) + dt;
    const dx = yarn.position.x - C.x, dz = yarn.position.z - C.z, dist = Math.hypot(dx, dz);
    if (s.ph === 'chase') {
      if (dist < .3) { s.ph = 'crouch'; s.pt = 0; }
      else { turnTo(Math.atan2(dx, dz), dt, 6); const m = Math.min(dist - .28, .9 * dt); C.x += Math.sin(C.yaw) * m; C.z += Math.cos(C.yaw) * m; C.walk = 1.4; return 'walk'; }
    }
    if (s.ph === 'crouch') { turnTo(Math.atan2(dx, dz), dt, 4); if (s.pt > 1.4) { s.ph = 'pounce'; s.pt = 0; s.from = catPos(); s.to = V3(yarn.position.x - Math.sin(C.yaw) * .14, 0, yarn.position.z - Math.cos(C.yaw) * .14); } return 'crouch'; }
    if (s.ph === 'pounce') {
      const u = Math.min(1, s.pt / .42);
      C.x = s.from.x + (s.to.x - s.from.x) * u; C.z = s.from.z + (s.to.z - s.from.z) * u; C.y = Math.sin(u * Math.PI) * .14;
      if (u >= 1) { C.y = 0; s.ph = 'chase'; s.pt = 0; const a = C.yaw + rand(-.8, .8); yarnV.set(Math.sin(a) * rand(.9, 1.6), 0, Math.cos(a) * rand(.9, 1.6)); }
      return 'jump';
    }
    return 'crouch';
  }
  function updateYarn(dt) {
    yarn.position.addScaledVector(yarnV, dt);
    yarnV.multiplyScalar(Math.exp(-1.3 * dt));
    const sp = yarnV.length();
    if (sp > .001) { const axis = V3(yarnV.z, 0, -yarnV.x).normalize(); yarn.rotateOnWorldAxis(axis, sp * dt / .065); }
    const RX = 1.45, RZ = .8, cx = rug.position.x, cz = rug.position.z, ex = (yarn.position.x - cx) / RX, ez = (yarn.position.z - cz) / RZ;
    if (ex * ex + ez * ez > 1) { const n = V3(ex / RX, 0, ez / RZ).normalize(), k = Math.hypot(ex, ez); yarnV.reflect(n).multiplyScalar(.6); yarn.position.x = cx + ex / k * RX * .99; yarn.position.z = cz + ez / k * RZ * .99; }
  }

  /* ---------- thời điểm: màu ánh sáng chuyển dần ---------- */
  const cur = { sky: new THREE.Color(), hs: new THREE.Color(), hg: new THREE.Color(), sun: new THREE.Color(), fog: new THREE.Color(), dir: V3(0, -1, 1), ...outCol };
  const COLS = ['sky', 'hs', 'hg', 'sun', 'fog', ...Object.keys(outCol)];
  const num = ['hemi', 'sunI', 'beam', 'lamp', 'floor', 'fairy', 'fire', 'exp', 'orbX', 'orbY', 'lights', 'stars'];
  const tmp = new THREE.Color(), tmpV = V3(0, 0, 0);
  function snapLook() { const L = LOOK[theme()] || LOOK.night; COLS.forEach(k => cur[k].set(L[k])); num.forEach(k => cur[k] = L[k]); cur.dir.set(...L.dir); }
  snapLook();

  /* ---------- trạng thái từ main.js ---------- */
  const audio = $('#audio');
  let playing = !audio.paused, curCh = ticks.findIndex(b => b.classList.contains('cur'));
  audio.addEventListener('play', () => { playing = true; C.lookAt = RADIO_POS; C.lookT = 4; });
  audio.addEventListener('pause', () => playing = false);
  new MutationObserver(() => { curCh = ticks.findIndex(b => b.classList.contains('cur')); }).observe($('#chTicks'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  const mixOf = id => (window.HCY_MIX || {})[id] || 0;

  /* ---------- camera ---------- */
  const base = { pos: V3(0, 1.6, 2.4), look: V3(0, 1.2, -3) };
  const camPos = V3(), camLook = V3(), goalPos = V3(), goalLook = V3();
  const par = { x: 0, y: 0, tx: 0, ty: 0 }, drag = { yaw: 0, pitch: 0, idle: 99 };
  let portrait = false, offX = 0, offY = 0;
  function frame() {
    const w = innerWidth, h = innerHeight, a = w / h;
    portrait = a < .9;
    renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.5 : 1.75));
    renderer.setSize(w, h, false);
    cam.aspect = a;
    if (portrait) { cam.fov = 64; base.look.set(-.35, 1.15, -3); base.pos.set(-.25, 1.5, 2.35); offX = 0; offY = h * .2; }
    else { cam.fov = a > 1.9 ? 50 : 56; base.look.set(.3, 1.1, -3); base.pos.set(.7, 1.55, 2.8); offX = -w * (a < 1.5 ? .34 : .12); offY = h * .02; }
    applyOffset();
  }
  let video = false;
  const applyOffset = () => {
    const w = innerWidth, h = innerHeight;
    if (video) cam.clearViewOffset(); else cam.setViewOffset(w, h, offX, offY, w, h);
    cam.updateProjectionMatrix();
  };
  frame(); addEventListener('resize', frame);
  camPos.copy(base.pos); camLook.copy(base.look);
  if (!REDUCED && window.gsap) { // vào phòng: đi từ cửa vào
    camPos.set(2.2, 1.75, 2.85); camLook.set(1.5, 1.4, 0);
  }

  /* ---------- chạm, trỏ ---------- */
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(-9, -9);
  const hitList = [glass, ...books]; radio.traverse(o => o.isMesh && hitList.push(o)); lamp.traverse(o => o.isMesh && hitList.push(o));
  fp.traverse(o => o.isMesh && hitList.push(o)); hifi.traverse(o => o.isMesh && hitList.push(o)); flamp.traverse(o => o.isMesh && hitList.push(o)); cat.root.traverse(o => o.isMesh && hitList.push(o));
  const tip = $('#roomTip');
  let hover = null, ptrPx = { x: 0, y: 0 }, dirty = false, down = null;
  const setPtr = e => { const r = canvas.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ptrPx = { x: e.clientX, y: e.clientY }; };
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, yaw: drag.yaw, pitch: drag.pitch, moved: false }; mixerWasOpen = !$('#mixer').hidden; });
  addEventListener('pointerup', () => { if (down) setTimeout(() => (down = null)); });
  canvas.addEventListener('pointermove', e => {
    setPtr(e); dirty = true; par.tx = ptr.x; par.ty = ptr.y;
    if (down && e.buttons) { // kéo để nhìn quanh phòng
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) down.moved = true;
      if (down.moved && !video) { drag.yaw = clamp(down.yaw - dx * .004, -.75, .75); drag.pitch = clamp(down.pitch + dy * .002, -.25, .2); drag.idle = 0; }
    }
  });
  canvas.addEventListener('pointerleave', () => { ptr.set(-9, -9); dirty = true; par.tx = par.ty = 0; });
  const label = o => {
    if (!o) return '';
    const k = o.userData.kind;
    if (k === 'book') return o.userData.title;
    if (k === 'radio') return playing ? 'Tạm dừng radio' : 'Bật radio – nghe tiếp';
    if (k === 'window') return 'Âm thanh ngoài cửa sổ';
    if (k === 'fire') return mixOf('fire') > .01 ? 'Lửa tí tách – chỉnh âm thanh nền' : 'Nhóm lửa – âm thanh nền';
    if (k === 'music') return mixOf('music') > .01 ? 'Đĩa than đang quay – chỉnh âm thanh nền' : 'Đĩa than – âm thanh nền';
    if (k === 'lamp') return lampOn ? 'Tắt đèn bàn' : 'Bật đèn bàn';
    if (k === 'flamp') return lampOn ? 'Tắt đèn' : 'Bật đèn';
    if (k === 'cat') return 'Mèo ' + (ACT_NAME[C.act] || 'đang chơi') + ' – vuốt nhẹ';
    return '';
  };
  function pick3d() {
    ray.setFromCamera(ptr, cam);
    const h = ray.intersectObjects(hitList, false)[0];
    hover = h ? h.object : null;
    canvas.style.cursor = hover ? 'pointer' : (down && down.moved ? 'grabbing' : '');
    if (tip) {
      tip.textContent = label(hover);
      tip.classList.toggle('on', !!hover && !TOUCH && !video);
      tip.style.transform = `translate(${ptrPx.x + 14}px, ${ptrPx.y + 18}px)`;
    }
  }
  let mixerWasOpen = false;
  canvas.addEventListener('click', e => {
    if (down && down.moved) return;
    if (video) return exitVideoSoon();
    setPtr(e); pick3d();
    if (!hover) return;
    const k = hover.userData.kind;
    hint(false);
    if (k === 'book') { const b = hover; b.userData.out = .3; setTimeout(() => (b.userData.out = 0), 650); ticks[b.userData.i].click(); }
    else if (k === 'radio') ($('#bar').classList.contains('shown') ? $('#play') : $('#cta')).click();
    else if (k === 'window' || k === 'fire' || k === 'music') { if (!mixerWasOpen) $('#mixerBtn').click(); }
    else if (k === 'lamp' || k === 'flamp') lampOn = !lampOn;
    else if (k === 'cat') petCat();
    dirty = true;
  });
  function petCat() {
    C.react = 3.2; C.lookAt = camPos.clone(); C.lookT = 3.2;
    const hp = cat.head.getWorldPosition(V3());
    for (let i = 0; i < 3; i++) setTimeout(() => emit('♥', '#e8607a', hp.clone().add(V3(rand(-.06, .06), .1, rand(-.06, .06))), V3(rand(-.05, .05), .22, 0), 1.8, .08), i * 220);
    bubble(C.act === 'sleep' ? 'zzz… (mèo ngủ say)' : pick(['meo~', 'meoo', 'rừ rừ…', 'meo?']));
  }
  const bubbleEl = $('#catBubble'); let bubbleT = 0;
  function bubble(text) { if (!bubbleEl) return; bubbleEl.textContent = text; bubbleEl.classList.add('on'); bubbleT = 2.4; }
  const hintEl = $('#roomHint');
  const hint = show => hintEl && hintEl.classList.toggle('gone', !show);
  setTimeout(() => hint(false), 18000);

  /* ---------- tiêu đề 3D bay vào từ góc màn hình ---------- */
  const holo = $('#holo'), holoCard = holo && $('.holo-card', holo);
  let holoTl = null, lastHoloKey = '', lastCorner = '', lastHoloAt = 0;
  function splitChars(el, text) {
    el.textContent = '';
    text.split(' ').forEach((w, wi, arr) => {
      const ws = document.createElement('span'); ws.className = 'hw';
      [...w].forEach(ch => { const c = document.createElement('span'); c.className = 'hc'; c.textContent = ch; ws.append(c); });
      el.append(ws); if (wi < arr.length - 1) el.append(' ');
    });
    return [...el.querySelectorAll('.hc')];
  }
  function showHolo({ kicker, title, sub }) {
    if (!holoCard || !window.gsap) return;
    lastHoloAt = performance.now();
    const corners = ['tl', 'tr', 'bl', 'br'].filter(c => c !== lastCorner), corner = pick(corners); lastCorner = corner;
    const sx = corner[1] === 'l' ? -1 : 1, sy = corner[0] === 't' ? -1 : 1;
    $('.holo-k', holoCard).textContent = kicker;
    const chars = splitChars($('.holo-t', holoCard), title);
    $('.holo-s', holoCard).textContent = sub || '';
    // chỗ dừng: gần góc nó bay vào; ngoài chế độ video thì ở dải trên để không đè chữ chính
    holo.dataset.corner = (video ? corner[0] : 't') + corner[1];
    holoTl && holoTl.kill();
    const tl = holoTl = gsap.timeline();
    if (REDUCED) {
      tl.fromTo(holoCard, { opacity: 0 }, { opacity: 1, duration: .6 }).to(holoCard, { opacity: 0, duration: .8, delay: 6 });
      return;
    }
    gsap.set(holo, { autoAlpha: 1 });
    tl.fromTo(holoCard,
      { x: sx * innerWidth * .55, y: sy * innerHeight * .5, z: -900, rotationY: -sx * 70, rotationX: sy * 38, rotationZ: sx * sy * 8, opacity: 0, filter: 'blur(14px)' },
      { x: 0, y: 0, z: 0, rotationY: -sx * 13, rotationX: sy * 5, rotationZ: 0, opacity: 1, filter: 'blur(0px)', duration: 1.7, ease: 'expo.out' })
      .fromTo(chars, { z: -260, opacity: 0, rotationY: -sx * 85 }, { z: 0, opacity: 1, rotationY: 0, duration: 1.1, ease: 'expo.out', stagger: .022 }, .2)
      .fromTo($('.holo-scan', holoCard), { yPercent: -120 }, { yPercent: 220, duration: 1.6, ease: 'power1.inOut' }, .5)
      .to(holoCard, { y: -8, rotationY: -sx * 9, duration: 3, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 1.7)
      .to(holoCard, { z: 420, x: -sx * 60, opacity: 0, rotationY: sx * 25, filter: 'blur(10px)', duration: 1.3, ease: 'power2.in' }, 8)
      .set(holo, { autoAlpha: 0 });
  }
  const nowTitle = $('#nowTitle'), nowSub = $('#nowSub');
  function holoFromNow(force) {
    const title = (nowTitle.textContent || '').trim();
    if (!title || title === '—') return;
    const key = title;
    if (!force && key === lastHoloKey && performance.now() - lastHoloAt < 180000) return;
    lastHoloKey = key;
    const chTitle = ((ticks[curCh] || {}).getAttribute?.('aria-label') || '').replace(/^Chương\s*\d+:\s*/, '');
    showHolo({ kicker: 'Đang phát · ' + (nowSub.textContent || '').trim(), title, sub: chTitle });
  }
  audio.addEventListener('playing', () => setTimeout(() => holoFromNow(false), 250));

  /* ---------- chế độ thư giãn: camera tự đi quanh phòng ---------- */
  const SHOTS = {
    orbit:  { len: 34, f: (u, o) => { const a = o.a0 + u * 2.4; return { pos: V3(Math.sin(a) * 1.5 + .2, 1.55 + Math.sin(u * 3) * .1, Math.cos(a) * 1.1 + .4), look: V3(-Math.sin(a) * 3.6 + .2, 1.05, -Math.cos(a) * 2.6 + .4) }; } },
    radio:  { len: 17, f: u => ({ pos: V3(deskX + .95 - u * .3, 1.25 + u * .05, deskZ + 1.55 - u * .3), look: V3(radio.position.x, deskY + .22, radio.position.z) }) },
    window: { len: 18, f: u => ({ pos: V3(WIN.x - 1 + u * 1.4, 1.0 + u * .15, -1.25), look: V3(WIN.x - .2 + u * .4, 1.45, -ROOM.z - .5) }) },
    cat:    { len: 17, f: (u, o) => { const c = catPos(), a = o.a0 + u * 1.1; return { pos: V3(clamp(c.x + Math.sin(a) * 1.15, -3.6, 3.6), clamp(c.y + .55, .45, 2.2), clamp(c.z + Math.cos(a) * 1.15, -2.6, 2.7)), look: c.clone().add(V3(0, .18, 0)) }; } },
    wide:   { len: 20, f: u => ({ pos: V3(3.3 - u * .5, 2.35 - u * .15, 2.55), look: V3(-1.2 + u * .4, .85, -1.6) }) },
    fire:   { len: 17, f: u => ({ pos: V3(-1.35 + u * .2, .95 + u * .1, 1.3 - u * .35), look: V3(-3.8, .65, -.35) }) },
    shelf:  { len: 15, f: u => ({ pos: V3(1.85, 1.45 - u * .15, -1.0 + u * .1), look: V3(SHELF.x - .4 + u * .8, 1.3 - u * .2, SHELF.z) }) },
    hifi:   { len: 15, f: u => ({ pos: V3(2.25 - u * .15, 1.3, .1 + u * .5), look: V3(ROOM.x - .3, .85, .45) }) },
    corner: { len: 20, f: u => ({ pos: V3(-3.3 + u * .4, 2.4, -2.45 + u * .2), look: V3(1.2, .6, 1.4) }) },
  };
  const ORDER = ['orbit', 'radio', 'cat', 'window', 'wide', 'fire', 'cat', 'shelf', 'orbit', 'hifi', 'corner', 'cat'];
  let shotI = 0, shot = null, shotT = 0, shotOpt = {}, cycle = true, cycleT = 0, fading = false;
  const fadeEl = $('#vmFade'), vmEl = $('#vm');
  function startShot(name) {
    shot = SHOTS[name]; shot.name = name; shotT = 0; shotOpt = { a0: rand(0, 6.28) };
    const g = shot.f(0, shotOpt); camPos.copy(g.pos); camLook.copy(g.look);
    if (name === 'cat') setVmCaption('Mèo ' + (ACT_NAME[C.act] || ''));
  }
  function nextShot() {
    if (fading) return;
    fading = true;
    fadeEl.classList.add('on');
    setTimeout(() => {
      shotI = (shotI + 1) % ORDER.length; startShot(ORDER[shotI]);
      fadeEl.classList.remove('on'); fading = false;
      if (playing && shotI % 3 === 0) holoFromNow(true);
    }, REDUCED ? 50 : 1100);
  }
  const vmTime = $('#vmTime'), vmNow = $('#vmNow');
  function setVmCaption(t) { if (vmNow) vmNow.textContent = t; }
  function updateVmText() {
    const d = new Date(), names = { morning: 'Buổi sớm', noon: 'Buổi trưa', evening: 'Buổi tối', night: 'Ban đêm' };
    if (vmTime) vmTime.textContent = `${names[theme()]} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const nt = (nowTitle.textContent || '').trim();
    setVmCaption(playing && nt && nt !== '—' ? 'Đang nghe · ' + nt : 'Mèo ' + (ACT_NAME[C.act] || 'đang chơi'));
  }
  let idleT = 0;
  function enterVideo() {
    if (video) return;
    video = true; document.body.classList.add('video'); applyOffset();
    shotI = 0; startShot(ORDER[0]); cycleT = 0;
    $('#videoBtn')?.setAttribute('aria-pressed', 'true');
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    updateVmText(); wake();
    const t = (nowTitle.textContent || '').trim();
    setTimeout(() => {
      if (t && t !== '—') holoFromNow(true);
      else showHolo({ kicker: 'Chế độ thư giãn', title: 'Học cách yêu – Học cách sống', sub: 'Ngồi xuống, thở chậm, để căn phòng kể chuyện.' });
    }, 900);
  }
  function exitVideo() {
    if (!video) return;
    video = false; document.body.classList.remove('video', 'idle'); applyOffset();
    $('#videoBtn')?.setAttribute('aria-pressed', 'false');
    if (cycled) { window.HCY_THEME?.restore(); cycled = false; }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  function exitVideoSoon() { wake(); }
  let cycled = false;
  function wake() { idleT = 0; document.body.classList.remove('idle'); }
  $('#videoBtn')?.addEventListener('click', () => (video ? exitVideo() : enterVideo()));
  $('#vmExit')?.addEventListener('click', exitVideo);
  const cycleBtn = $('#vmCycle');
  cycleBtn?.addEventListener('click', () => { cycle = !cycle; cycleBtn.setAttribute('aria-pressed', String(cycle)); cycleBtn.querySelector('span').textContent = cycle ? 'Tự đổi giờ: bật' : 'Tự đổi giờ: tắt'; });
  $('#vmNext')?.addEventListener('click', nextShot);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && video) exitVideo(); });
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input, textarea')) return;
    if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey) { video ? exitVideo() : enterVideo(); }
    else if (e.key === 'Escape' && video) exitVideo();
    else if (video) wake();
  });
  addEventListener('pointermove', () => video && wake());

  /* ---------- vòng vẽ ---------- */
  const clk = new THREE.Clock();
  let t = 0, lvl = 0, noteT = 0, frameN = 0, tipShown = 0;
  function tick() {
    requestAnimationFrame(tick);
    if (document.hidden) return;
    const dt = Math.min(clk.getDelta(), .05);
    t += dt; frameN++;
    if (dirty && !video) { pick3d(); dirty = false; }

    // ánh sáng theo thời điểm, chuyển dần
    const L = LOOK[theme()] || LOOK.night, k = damp(1.1, dt);
    COLS.forEach(key => cur[key].lerp(tmp.set(L[key]), k));
    num.forEach(key => cur[key] += (L[key] - cur[key]) * k);
    cur.dir.lerp(tmpV.set(...L.dir), k);
    const rain = mixOf('rain'), cloudy = 1 - clamp(rain * 1.2, 0, .55);
    sunDir.copy(cur.dir).normalize();
    sun.position.copy(V3(WIN.x, 1.2, -1).addScaledVector(sunDir, -14)); sun.target.position.set(WIN.x, 1.2, -1);
    sun.color.copy(cur.sun); sun.intensity = cur.sunI * cloudy;
    hemi.color.copy(cur.hs); hemi.groundColor.copy(cur.hg); hemi.intensity = cur.hemi * (.85 + .15 * cloudy);
    scene.fog.color.copy(cur.fog); scene.background = cur.fog;
    updateOutside(t, dt, rain);
    renderer.toneMappingExposure = cur.exp;
    beamM.uniforms.uC.value.copy(cur.sun); beamM.uniforms.uI.value = cur.beam * .09 * cloudy; beamM.uniforms.uT.value = t;
    dustM.opacity = clamp(cur.beam * 1.4 * cloudy, 0, .85);
    if (frameN % 2 === 0) updateBeam(t);

    // đèn: tự bật buổi tối/đêm (bấm để tắt), lửa khi tối hoặc khi bật âm thanh lửa
    const lampW = lampOn ? Math.max(cur.lamp, 0) : 0, fl = lampOn ? cur.floor : 0;
    lampLight.intensity = lampW; lampGlow.material.opacity = clamp(lampW / 5, 0, 1) * .9; bulbM.color.setScalar(.4 + clamp(lampW / 5, 0, 1) * .8); lampShadeM.emissiveIntensity = lampW * .06;
    flampLight.intensity = fl; flampGlow.material.opacity = clamp(fl / 4, 0, 1) * .7; fShadeM.emissiveIntensity = fl * .14;
    const fireOn = Math.max(cur.fire, mixOf('fire') > .01 ? 1 : 0);
    fireAmt += (fireOn - fireAmt) * damp(1.5, dt);
    const flick = .75 + Math.sin(t * 11) * .1 + Math.sin(t * 17.3) * .08 + Math.sin(t * 5.1) * .07;
    fireLight.intensity = fireAmt * 7 * flick; fireGlow.material.opacity = fireAmt * .55 * flick;
    flames.forEach((f, i) => { const s = fireAmt * (.7 + .3 * Math.sin(t * 9 + f.userData.seed) + .15 * Math.sin(t * 23 + i)); f.scale.set(s, Math.max(.01, s * (1 + .3 * Math.sin(t * 13 + i))), s); f.visible = fireAmt > .02; });
    candles.forEach((c, i) => c.material.opacity = clamp(cur.fairy, 0, 1) * (.75 + .25 * Math.sin(t * 8 + i * 2)));
    // dây đèn: lấp lánh, theo nhịp giọng đọc khi đang phát
    const level = playing ? (window.HCY_LEVEL || 0) : 0;
    fairy.forEach((f, i) => {
      const tw = .7 + .3 * Math.sin(t * 1.3 + f.seed) + level * .6 * Math.sin(i * .7 + t * 3);
      f.g.material.opacity = clamp(cur.fairy * tw, 0, 1);
    });
    fairyM.color.setRGB(1, .85, .6).multiplyScalar(.35 + cur.fairy * .9);
    fairyLight.intensity = cur.fairy * 1.4;
    jarLight.intensity = cur.fairy * 1.6; lanLight.intensity = cur.fairy * 1.4; lanM.emissiveIntensity = cur.fairy * 1.4; lanGlow.material.opacity = cur.fairy * .55; jarM.emissiveIntensity = cur.fairy * 1.4; jarGlow.material.opacity = cur.fairy * .6;

    // radio sáng theo giọng đọc, nốt nhạc bay lên khi phát
    lvl += (((playing ? .55 : 0) + (playing ? level * .9 + Math.sin(t * 7) * .04 : 0)) - lvl) * damp(6, dt);
    dialM.emissiveIntensity = .15 + lvl * 2.2; radioLight.intensity = lvl * 2.2; radioGlow.material.opacity = lvl * .6;
    needle.position.x = .06 + ((curCh < 0 ? 0 : curCh) / Math.max(1, ticks.length - 1)) * .2;
    knobs[0].rotation.z = lvl * .4;
    if (playing && !REDUCED) { noteT -= dt; if (noteT < 0) { noteT = rand(.7, 1.4); emit(pick(['♪', '♫']), '#ffd89a', V3(radio.position.x + rand(-.25, .25), deskY + .5, radio.position.z + .1), V3(rand(-.05, .05), .18, rand(0, .05)), 3, .1); } }
    // đĩa than quay khi bật âm thanh "nhạc"
    const music = mixOf('music') > .01;
    platter.rotation.y -= dt * (music ? 3.5 : 0);
    tonearm.rotation.y += ((music ? -.42 : 0) - tonearm.rotation.y) * damp(3, dt);

    // sách: cuốn đang nghe nhô ra, cuốn đang trỏ nhô thêm
    for (const b of books) {
      const target = b.userData.home + (b.userData.i === curCh ? .08 : 0) + (b === hover ? .06 : 0) + b.userData.out;
      b.position.z += (target - b.position.z) * damp(10, dt);
    }
    // hơi cà phê, lá cây, rèm
    steam.forEach(s => { const p = (t * .22 + s.userData.p) % 1; s.position.set(Math.sin((p + s.userData.p) * 9) * .02, .14 + p * .32, 0); s.scale.setScalar(.05 + p * .1); s.material.opacity = Math.sin(p * Math.PI) * .3; });
    plants.forEach((g, gi) => g.userData.sway.forEach((s, i) => (s.rotation.x = Math.sin(t * .8 + i + gi) * .02)));
    curtains.forEach((c, i) => (c.rotation.y = Math.sin(t * .5 + i * 2) * .02));

    updateCat(dt, t); updateYarn(dt);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.age += dt;
      p.s.position.addScaledVector(p.v, dt); p.s.position.x += Math.sin(p.age * 3) * .002;
      p.s.material.opacity = Math.min(1, p.age * 3) * clamp(1 - p.age / p.life, 0, 1);
      p.s.scale.setScalar(p.size * (1 + p.age * .25));
      if (p.age > p.life) { scene.remove(p.s); p.s.material.dispose(); parts.splice(i, 1); }
    }
    if (bubbleEl && bubbleT > 0) {
      bubbleT -= dt;
      const hp = cat.head.getWorldPosition(V3()).add(V3(0, .2, 0)).project(cam);
      bubbleEl.style.transform = `translate(${(hp.x * .5 + .5) * innerWidth}px, ${(-hp.y * .5 + .5) * innerHeight}px) translate(-50%, -100%)`;
      if (bubbleT <= 0) bubbleEl.classList.remove('on');
    }

    // camera
    if (video) {
      shotT += dt;
      const u = clamp(shotT / shot.len, 0, 1), g = shot.f(REDUCED ? 0 : u, shotOpt);
      const kk = damp(shot.name === 'cat' ? 2 : 1.2, dt);
      camPos.lerp(g.pos, kk); camLook.lerp(g.look, kk);
      cam.position.copy(camPos); cam.lookAt(camLook);
      if (shotT > shot.len - 1.2 && !fading) nextShot();
      if (cycle && !REDUCED) { cycleT += dt; if (cycleT > 75) { cycleT = 0; const list = window.HCY_THEME?.list || []; const nx = list[(list.indexOf(theme()) + 1) % list.length]; if (nx) { window.HCY_THEME.set(nx); cycled = true; } } }
      idleT += dt; if (idleT > 3) document.body.classList.add('idle');
      if (frameN % 30 === 0) updateVmText();
    } else {
      drag.idle += dt;
      if (drag.idle > 6) { drag.yaw *= 1 - damp(.8, dt); drag.pitch *= 1 - damp(.8, dt); }
      par.x += (par.tx - par.x) * damp(2.5, dt); par.y += (par.ty - par.y) * damp(2.5, dt);
      const push = playing ? .12 : 0;
      goalPos.copy(base.pos).lerp(base.look, push * .5);
      goalLook.copy(base.look);
      // xoay hướng nhìn quanh vị trí camera (kéo chuột / vuốt)
      const dir = goalLook.clone().sub(goalPos), yaw = drag.yaw - par.x * .04, pitch = drag.pitch + par.y * .025;
      dir.applyAxisAngle(V3(0, 1, 0), yaw); dir.y += pitch * dir.length();
      goalLook.copy(goalPos).add(dir);
      const kk = damp(REDUCED ? 99 : 1.6, dt);
      camPos.lerp(goalPos, kk); camLook.lerp(goalLook, kk);
      cam.position.set(camPos.x + par.x * .12, camPos.y + par.y * .06 + Math.sin(t * .35) * .006, camPos.z);
      cam.lookAt(camLook);
    }

    renderer.render(scene, cam);
  }
  let fireAmt = 0;
  requestAnimationFrame(tick);
  document.body.classList.add('room-on');
  window.HCY_ROOM = { enterVideo, exitVideo, startShot, cat: C, cam, books, head: cat.head, scene }; // để thử nhanh trong console
}

window.addEventListener('DOMContentLoaded', () => whenTicks(boot));
})();
