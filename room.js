/* V6 – "Căn phòng": một căn phòng pixel 3D (three.js) quanh chiếc radio.
   Chỉ nói chuyện với main.js qua DOM: đọc #chTicks, #audio, data-theme; bấm các nút có sẵn.
   - Kệ sách: mỗi cuốn là một chương, bấm để đổi chương.
   - Radio: bấm để phát/dừng, đèn mặt số sáng theo giọng đọc.
   - Ô cửa sổ: cảnh của chương (canvas #stage của main.js), bấm để mở âm thanh nền.
   - Đèn bàn: bấm để bật/tắt. Đồng hồ treo tường chạy theo giờ thật. */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PIX = 2;                      // 1 điểm ảnh render = 2 px CSS: ra chất pixel, khớp cảnh vẽ tay
const WIN = { x: -0.55, y: 1.78, w: 2.4, h: 1.2, z: -2.18 };
const SHELF = { x: 1.95, z: -1.98, w: 1.3 };
const LOOK = {                       // màu tường, sàn, ánh sáng theo thời điểm
  morning: { wall: '#c3c8b4', floor: '#8a6a4e', sky: '#e6eef2', ground: '#6b5a48', amb: 1.25, sun: '#fff2d2', sunI: 3.2, lamp: 0,   fog: '#c3c8b4' },
  noon:    { wall: '#dccaa7', floor: '#9a7350', sky: '#fff1da', ground: '#7a5c40', amb: 1.35, sun: '#ffe4b4', sunI: 3.6, lamp: 0,   fog: '#dccaa7' },
  evening: { wall: '#6a4c44', floor: '#5a3d2c', sky: '#ffb08a', ground: '#4a3328', amb: .95,  sun: '#ff9858', sunI: 2.8, lamp: 3.2, fog: '#3b2c29' },
  night:   { wall: '#323858', floor: '#3e3030', sky: '#8a97d4', ground: '#2a2436', amb: .75,  sun: '#9fb2ff', sunI: 1.3, lamp: 4.2, fog: '#151a2e' },
};
const BOOK_COLORS = ['#b5523b', '#2f5d62', '#d9a441', '#4a6a8c', '#3f6e48', '#c97b5a', '#8c3b3b', '#2c4a6e', '#a8894e', '#4f6d5b', '#9c5a3c', '#36506b'];

function whenTicks(cb) {
  const t = $('#chTicks');
  if (!t) return;
  if (t.children.length) return cb();
  new MutationObserver((_, o) => { if (t.children.length) { o.disconnect(); cb(); } }).observe(t, { childList: true });
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  t.userData.ctx = c.getContext('2d'); t.userData.canvas = c;
  return t;
}

function boot() {
  const THREE = window.THREE, canvas = $('#room'), stageCv = $('#stage');
  if (!THREE || !canvas) return document.body.classList.add('no-room');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
  catch (e) { console.warn('room off', e); return document.body.classList.add('no-room'); }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;   // bóng cạnh sắc, hợp chất pixel
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#151a2e', 7, 16);
  const cam = new THREE.PerspectiveCamera(38, 1, .1, 40);
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .9, metalness: 0, ...o });
  const box = (w, h, d, m, x, y, z, parent = scene) => {
    const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    g.position.set(x, y, z); g.castShadow = g.receiveShadow = true; parent.add(g); return g;
  };
  const cyl = (rt, rb, h, m, x, y, z, seg = 16, parent = scene) => {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
    g.position.set(x, y, z); g.castShadow = g.receiveShadow = true; parent.add(g); return g;
  };

  /* ---------- phòng ---------- */
  const wallM = mat('#272c48'), floorM = mat('#33282a');
  const planks = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { g.fillStyle = `rgba(0,0,0,${.05 + (i % 3) * .035})`; g.fillRect(0, i * 32, w, 31); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect((i * 97) % w, i * 32, 2, 32); }
  });
  planks.wrapS = planks.wrapT = THREE.RepeatWrapping; planks.repeat.set(4, 4);
  floorM.map = planks;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), floorM);
  floor.rotation.x = -Math.PI / 2; floor.position.z = 2; floor.receiveShadow = true; scene.add(floor);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), wallM);
  back.position.set(0, 3.5, -2.2); back.receiveShadow = true; scene.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(10, 7), wallM);
  left.rotation.y = Math.PI / 2; left.position.set(-3.4, 3.5, 2.8); left.receiveShadow = true; scene.add(left);
  box(14, .12, .04, mat('#1d1a1c'), 0, .06, -2.18); // chân tường
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.9), mat('#fff', { map: canvasTex(64, 40, (g, w, h) => {
    g.fillStyle = '#8f3f35'; g.fillRect(0, 0, w, h); g.fillStyle = '#d9a441'; g.fillRect(3, 3, w - 6, h - 6); g.fillStyle = '#8f3f35'; g.fillRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#2f5d62'; for (let i = 8; i < w - 8; i += 6) g.fillRect(i, 12, 3, h - 24);
  }) }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(-.4, .005, -.55); rug.receiveShadow = true; scene.add(rug);

  /* ---------- cửa sổ: cảnh của chương ---------- */
  const winTex = new THREE.CanvasTexture(stageCv);
  winTex.colorSpace = THREE.SRGBColorSpace;
  // cảnh 16:9 có bậu cửa + cốc ở dưới: chỉ lấy phần trời và núi
  winTex.repeat.set(.81, .72); winTex.offset.set(.095, .28);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w, WIN.h), new THREE.MeshBasicMaterial({ map: winTex, toneMapped: false }));
  glass.position.set(WIN.x, WIN.y, WIN.z); glass.userData.kind = 'window'; scene.add(glass);
  const frameM = mat('#e9e2d0');
  const fw = .09;
  box(WIN.w + fw * 2, fw, .12, frameM, WIN.x, WIN.y + WIN.h / 2 + fw / 2, WIN.z + .02);
  box(WIN.w + fw * 2, fw, .12, frameM, WIN.x, WIN.y - WIN.h / 2 - fw / 2, WIN.z + .02);
  box(fw, WIN.h, .12, frameM, WIN.x - WIN.w / 2 - fw / 2, WIN.y, WIN.z + .02);
  box(fw, WIN.h, .12, frameM, WIN.x + WIN.w / 2 + fw / 2, WIN.y, WIN.z + .02);
  box(.05, WIN.h, .06, frameM, WIN.x, WIN.y, WIN.z + .02);                  // song đứng
  box(WIN.w, .05, .06, frameM, WIN.x, WIN.y + WIN.h * .12, WIN.z + .02);    // song ngang
  box(WIN.w + .5, .06, .26, frameM, WIN.x, WIN.y - WIN.h / 2 - .1, WIN.z + .1); // bậu cửa
  // rèm hai bên
  const curtainM = mat('#c9b48a', { side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(.5, WIN.h + .55, 6, 1), curtainM);
    const p = c.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 18) * .035);
    c.geometry.computeVertexNormals();
    c.position.set(WIN.x + s * (WIN.w / 2 + .32), WIN.y + .08, WIN.z + .14); c.castShadow = true; scene.add(c);
  }
  box(WIN.w + 1.3, .03, .03, mat('#3b2a20'), WIN.x, WIN.y + WIN.h / 2 + .38, WIN.z + .16); // thanh treo rèm

  /* ---------- bàn, radio, cốc, đèn, cây ---------- */
  const wood = mat('#6e4a33'), woodDark = mat('#4a3022');
  const deskY = .78, deskZ = -1.72;
  box(2.9, .06, .78, wood, WIN.x, deskY, deskZ);
  for (const [dx, dz] of [[-1.38, -.33], [1.38, -.33], [-1.38, .33], [1.38, .33]]) box(.06, deskY, .06, woodDark, WIN.x + dx, deskY / 2, deskZ + dz);
  box(.9, .16, .7, woodDark, WIN.x - .85, deskY - .12, deskZ); // ngăn kéo

  // radio
  const radio = new THREE.Group(); radio.position.set(WIN.x + .38, deskY + .03, deskZ + .08); radio.rotation.y = -.12; scene.add(radio);
  const rBody = box(.66, .36, .26, mat('#7a4a2c', { roughness: .6 }), 0, .18, 0, radio);
  const grille = new THREE.Mesh(new THREE.PlaneGeometry(.3, .26), mat('#fff', { map: canvasTex(30, 26, (g, w, h) => {
    g.fillStyle = '#d8c39a'; g.fillRect(0, 0, w, h); g.fillStyle = '#6b5236'; for (let y = 1; y < h; y += 3) for (let x = (y % 2); x < w; x += 3) g.fillRect(x, y, 1, 1);
  }) }));
  grille.position.set(-.15, .18, .131); radio.add(grille);
  const dialM = new THREE.MeshStandardMaterial({ color: '#2a1d12', emissive: '#ffb35c', emissiveIntensity: .05 });
  const dialFace = new THREE.Mesh(new THREE.PlaneGeometry(.24, .09), dialM); dialFace.position.set(.16, .24, .131); radio.add(dialFace);
  const needle = box(.006, .08, .01, mat('#c0392b'), .1, .24, .136, radio); needle.castShadow = false;
  const brass = mat('#c9a35a', { metalness: .6, roughness: .35 });
  for (const kx of [.1, .22]) { const k = cyl(.035, .035, .03, brass, kx, .1, .14, 12, radio); k.rotation.x = Math.PI / 2; }
  const ant = cyl(.006, .006, .5, mat('#9aa0a6', { metalness: .7, roughness: .3 }), .2, .55, -.05, 6, radio); ant.rotation.z = -.5;
  const radioLight = new THREE.PointLight('#ffb35c', 0, 2.2, 1.5); radioLight.position.set(.1, .25, .35); radio.add(radioLight);
  rBody.userData.kind = grille.userData.kind = dialFace.userData.kind = 'radio';
  const radioHit = [rBody, grille, dialFace];

  // cốc + hơi nóng
  const mug = new THREE.Group(); mug.position.set(WIN.x - .32, deskY + .03, deskZ + .2); scene.add(mug);
  cyl(.055, .05, .12, mat('#efe6d4'), 0, .06, 0, 14, mug);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.035, .01, 6, 12), mat('#efe6d4')); handle.position.set(.065, .06, 0); mug.add(handle);
  const coffee = cyl(.048, .048, .005, mat('#3b2418'), 0, .115, 0, 14, mug); coffee.castShadow = false;
  const steamTex = canvasTex(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); });
  const steam = [0, 1, 2].map(i => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false })); s.scale.setScalar(.07); s.userData.p = i / 3; mug.add(s); return s; });

  // đèn bàn
  const lamp = new THREE.Group(); lamp.position.set(WIN.x + 1.2, deskY + .03, deskZ - .12); scene.add(lamp); // chụp đèn hướng về radio
  const lampM = mat('#2f4f4a', { roughness: .5, metalness: .2 });
  cyl(.1, .12, .03, lampM, 0, .015, 0, 16, lamp);
  const arm1 = cyl(.012, .012, .42, lampM, 0, .22, 0, 8, lamp); arm1.rotation.z = .25;
  const arm2 = cyl(.012, .012, .32, lampM, -.12, .5, 0, 8, lamp); arm2.rotation.z = 1.1;
  const shade = new THREE.Mesh(new THREE.ConeGeometry(.11, .16, 16, 1, true), mat('#c4552f', { side: THREE.DoubleSide, roughness: .5, emissive: '#ff9a4a', emissiveIntensity: .25 }));
  shade.position.set(-.27, .54, 0); shade.rotation.z = .5; shade.castShadow = true; lamp.add(shade);
  const bulbM = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd08a', emissiveIntensity: 2 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.035, 10, 8), bulbM); bulb.position.set(-.3, .5, 0); lamp.add(bulb);
  const lampLight = new THREE.PointLight('#ffc77a', 3, 4.5, 1.3); lampLight.position.set(-.32, .46, .02); lamp.add(lampLight);
  lampLight.castShadow = true; lampLight.shadow.mapSize.set(512, 512); lampLight.shadow.bias = -.004;
  shade.userData.kind = bulb.userData.kind = 'lamp';
  let lampOn = true;

  // cây trong chậu
  const plant = new THREE.Group(); plant.position.set(-2.55, 0, -1.6); scene.add(plant);
  cyl(.2, .15, .36, mat('#b8643f'), 0, .18, 0, 12, plant);
  const leafM = mat('#3f6e48');
  for (let i = 0; i < 7; i++) {
    const l = new THREE.Mesh(new THREE.ConeGeometry(.08, .7 + (i % 3) * .2, 5), leafM);
    l.position.set(Math.cos(i * 2.4) * .08, .65 + (i % 3) * .1, Math.sin(i * 2.4) * .08); l.rotation.set(Math.sin(i * 1.7) * .4, 0, Math.cos(i * 2.4) * .4); l.castShadow = true; plant.add(l);
  }

  // đồng hồ treo tường (giờ thật)
  const clockTex = canvasTex(64, 64, () => {});
  const drawClock = () => {
    const g = clockTex.userData.ctx, d = new Date(), a = (v, m) => v / m * Math.PI * 2 - Math.PI / 2;
    g.clearRect(0, 0, 64, 64); g.fillStyle = '#f3ead6'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill();
    g.strokeStyle = '#3b2a20'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#3b2a20'; for (let i = 0; i < 12; i++) g.fillRect(32 + Math.cos(a(i, 12)) * 24 - 1, 32 + Math.sin(a(i, 12)) * 24 - 1, 2, 2);
    const hand = (ang, len, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(ang) * len, 32 + Math.sin(ang) * len); g.stroke(); };
    hand(a(d.getHours() % 12 + d.getMinutes() / 60, 12), 14, 4); hand(a(d.getMinutes(), 60), 21, 2);
    clockTex.needsUpdate = true;
  };
  drawClock(); setInterval(drawClock, 30000);
  const clock = new THREE.Mesh(new THREE.CircleGeometry(.24, 24), new THREE.MeshStandardMaterial({ map: clockTex, transparent: true }));
  clock.position.set(-2.95, 2.25, -2.17); scene.add(clock);

  /* ---------- kệ sách: mỗi cuốn một chương ---------- */
  const ticks = [...document.querySelectorAll('#chTicks button')];
  const shelfM = mat('#5a3b28');
  const shelf = new THREE.Group(); shelf.position.set(SHELF.x, 0, SHELF.z); scene.add(shelf);
  const rows = ticks.length > 6 ? 2 : 1, perRow = Math.ceil(ticks.length / rows);
  const shelfYs = rows === 2 ? [1.46, .82] : [1.12]; // chương đầu ở tầng trên, đọc từ trái sang
  const rowX = [-SHELF.w / 2 + .1, -SHELF.w / 2 + .14];
  box(.05, 2.2, .34, shelfM, -SHELF.w / 2, 1.1, 0, shelf); box(.05, 2.2, .34, shelfM, SHELF.w / 2, 1.1, 0, shelf);
  box(SHELF.w, .05, .34, shelfM, 0, 2.18, 0, shelf); box(SHELF.w, .08, .34, shelfM, 0, .04, 0, shelf);
  box(SHELF.w, .02, .02, shelfM, 0, 1.1, -.16, shelf);
  for (const y of [...shelfYs, .3]) box(SHELF.w - .05, .04, .34, shelfM, 0, y - .02, 0, shelf);
  // đồ trang trí tầng dưới
  box(.34, .22, .26, mat('#c9b48a'), -.3, .41, 0, shelf);
  cyl(.09, .07, .2, mat('#2f5d62'), .3, .4, 0, 10, shelf);
  box(.5, .03, .22, mat('#efe6d4'), 0, 2.22, 0, shelf); // chồng giấy trên nóc

  const books = ticks.map((btn, i) => {
    const row = Math.floor(i / perRow), col = i % perRow;
    const thick = .1 + ((i * 37) % 5) * .008, hgt = .36 + ((i * 53) % 4) * .03;
    const color = BOOK_COLORS[i % BOOK_COLORS.length];
    const spine = canvasTex(32, 128, (g, w, h) => {
      g.fillStyle = color; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,240,210,.35)'; g.fillRect(0, 10, w, 3); g.fillRect(0, h - 16, w, 3);
      g.fillStyle = '#fff3dc'; g.font = 'bold 15px ui-monospace, monospace'; g.textAlign = 'center';
      g.fillText(btn.dataset.n || String(i).padStart(2, '0'), w / 2, h - 26);
      g.fillStyle = 'rgba(255,240,210,.55)'; g.fillRect(w / 2 - 6, 30, 12, 40);
    });
    const side = mat(color, { roughness: .8 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(thick, hgt, .24), [side, side, mat('#efe6d4'), side, mat('#fff', { map: spine, roughness: .8 }), side]);
    const x = rowX[row] + thick / 2; rowX[row] += thick + .025;
    m.position.set(x, shelfYs[row] + hgt / 2, .02);
    m.castShadow = m.receiveShadow = true;
    m.userData = { kind: 'book', i, home: m.position.z, out: 0, title: btn.getAttribute('aria-label') || '' };
    shelf.add(m);
    return m;
  });
  // cuốn cuối hàng nghiêng nhẹ vào vách cho tự nhiên
  for (let r = 0; r < rows; r++) { const last = books[Math.min((r + 1) * perRow, books.length) - 1]; if (last) { last.rotation.z = -.12; last.position.x += .03; } }

  /* ---------- ánh sáng ---------- */
  const hemi = new THREE.HemisphereLight('#7685c4', '#1a1726', .4); scene.add(hemi);
  const sun = new THREE.SpotLight('#9fb2ff', 1, 14, .5, .45, 0);
  sun.position.set(WIN.x + .9, 3.6, -4.6); sun.target.position.set(WIN.x - .4, .2, .4); scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0006; sun.shadow.camera.near = 1; sun.shadow.camera.far = 12;
  const shelfLight = new THREE.PointLight('#ffd9a0', 1.6, 3, 1.2); shelfLight.position.set(SHELF.x - .2, 2.05, SHELF.z + .9); scene.add(shelfLight);

  // màu chuyển dần khi đổi thời điểm
  const cur = { wall: new THREE.Color(), floor: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color(), sun: new THREE.Color(), fog: new THREE.Color(), amb: .4, sunI: 1, lamp: 3 };
  let goal = LOOK.night;
  const applyLook = k => { const l = LOOK[k] || LOOK.night; return l; };
  const snap = l => { for (const k of ['wall', 'floor', 'sky', 'ground', 'sun', 'fog']) cur[k].set(l[k]); cur.amb = l.amb; cur.sunI = l.sunI; cur.lamp = l.lamp; };
  goal = applyLook(document.documentElement.dataset.theme); snap(goal);
  new MutationObserver(() => { goal = applyLook(document.documentElement.dataset.theme); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const tmp = new THREE.Color();

  /* ---------- trạng thái từ main.js ---------- */
  const audio = $('#audio');
  let playing = !audio.paused, curCh = ticks.findIndex(b => b.classList.contains('cur'));
  audio.addEventListener('play', () => playing = true);
  audio.addEventListener('pause', () => playing = false);
  new MutationObserver(() => { curCh = ticks.findIndex(b => b.classList.contains('cur')); }).observe($('#chTicks'), { subtree: true, attributes: true, attributeFilter: ['class'] });

  /* ---------- camera ---------- */
  const base = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const par = { x: 0, y: 0, tx: 0, ty: 0 };
  function frame() {
    const w = innerWidth, h = innerHeight, a = w / h, portrait = a < .95;
    renderer.setPixelRatio(1 / PIX);
    renderer.setSize(w, h, false);
    cam.aspect = a;
    const halfW = portrait ? 1.75 : 2.95, cx = portrait ? -.3 : .8;
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * a;
    const d = Math.max(portrait ? 3.6 : 4.2, halfW / tanH);
    base.look.set(cx, portrait ? 1.32 : 1.38, -1.9);
    base.pos.set(cx + .3, portrait ? 1.7 : 1.55, -1.9 + d);
    // chừa chỗ cho chữ: bên trái (máy tính) hoặc phía dưới (điện thoại)
    cam.setViewOffset(w, h, portrait ? 0 : -w * .16, portrait ? h * .22 : h * .03, w, h);
    cam.updateProjectionMatrix();
  }
  frame();
  addEventListener('resize', frame);
  camPos.copy(base.pos); camLook.copy(base.look);
  if (!REDUCED && window.gsap) { // vào phòng: lùi từ cửa vào
    camPos.set(base.pos.x - .6, base.pos.y + .5, base.pos.z + 2.4);
    gsap.to(camPos, { x: base.pos.x, y: base.pos.y, z: base.pos.z, duration: 2.6, ease: 'expo.out', delay: .2 });
  }

  /* ---------- tương tác ---------- */
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(-9, -9);
  const hitList = [glass, ...radioHit, shade, bulb, ...books];
  const tip = $('#roomTip');
  let hover = null, ptrPx = { x: 0, y: 0 }, dirty = false;
  canvas.addEventListener('pointermove', e => {
    ptr.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ptrPx = { x: e.clientX, y: e.clientY }; dirty = true;
    par.tx = ptr.x; par.ty = ptr.y;
  });
  canvas.addEventListener('pointerleave', () => { ptr.set(-9, -9); dirty = true; });
  const label = o => {
    if (!o) return '';
    const k = o.userData.kind;
    if (k === 'book') return o.userData.title;
    if (k === 'radio') return playing ? 'Tạm dừng radio' : 'Bật radio – nghe tiếp';
    if (k === 'window') return 'Âm thanh ngoài cửa sổ';
    if (k === 'lamp') return lampOn ? 'Tắt đèn bàn' : 'Bật đèn bàn';
    return '';
  };
  function pick() {
    ray.setFromCamera(ptr, cam);
    const h = ray.intersectObjects(hitList, false)[0];
    hover = h ? h.object : null;
    canvas.style.cursor = hover ? 'pointer' : '';
    if (tip) {
      tip.textContent = label(hover);
      tip.classList.toggle('on', !!hover);
      tip.style.transform = `translate(${ptrPx.x + 14}px, ${ptrPx.y + 18}px)`;
    }
  }
  // main.js đóng bảng âm thanh ở pointerdown ngoài bảng: nhớ trạng thái để bấm cửa sổ lần nữa là đóng, không mở lại
  let mixerWasOpen = false;
  canvas.addEventListener('pointerdown', () => { mixerWasOpen = !$('#mixer').hidden; }, true);
  canvas.addEventListener('click', e => {
    ptr.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); pick();
    if (!hover) return;
    const k = hover.userData.kind;
    hint(false);
    if (k === 'book') { const b = hover; b.userData.out = .32; setTimeout(() => (b.userData.out = 0), 650); ticks[b.userData.i].click(); }
    else if (k === 'radio') ($('#bar').classList.contains('shown') ? $('#play') : $('#cta')).click();
    else if (k === 'window') { if (!mixerWasOpen) $('#mixerBtn').click(); }
    else if (k === 'lamp') lampOn = !lampOn;
    dirty = true;
  });
  const hintEl = $('#roomHint');
  const hint = show => hintEl && hintEl.classList.toggle('gone', !show);
  setTimeout(() => hint(false), 16000);

  /* ---------- vòng vẽ ---------- */
  const clk = new THREE.Clock();
  let t = 0, lvl = 0;
  function tick() {
    requestAnimationFrame(tick);
    if (document.hidden) return;
    const dt = Math.min(clk.getDelta(), .05), k = 1 - Math.pow(.04, dt);
    t += REDUCED ? 0 : dt;
    if (dirty) { pick(); dirty = false; }

    // ánh sáng theo thời điểm
    for (const key of ['wall', 'floor', 'sky', 'ground', 'sun', 'fog']) cur[key].lerp(tmp.set(goal[key]), k * .5);
    cur.amb += (goal.amb - cur.amb) * k * .5; cur.sunI += (goal.sunI - cur.sunI) * k * .5; cur.lamp += ((lampOn ? Math.max(goal.lamp, .9) : 0) - cur.lamp) * k * .8;
    wallM.color.copy(cur.wall); floorM.color.copy(cur.floor);
    hemi.color.copy(cur.sky); hemi.groundColor.copy(cur.ground); hemi.intensity = cur.amb;
    sun.color.copy(cur.sun); sun.intensity = cur.sunI * 2.2;
    scene.fog.color.copy(cur.fog); scene.background = cur.fog;
    lampLight.intensity = cur.lamp; bulbM.emissiveIntensity = .2 + cur.lamp * .8;

    // radio sáng theo giọng đọc
    lvl += (((playing ? .55 : 0) + (playing ? (window.HCY_LEVEL || 0) * .8 + Math.sin(t * 7) * .04 : 0)) - lvl) * k * 2;
    dialM.emissiveIntensity = .05 + lvl * 2.4; radioLight.intensity = lvl * 1.4;
    needle.position.x = .06 + ((curCh < 0 ? 0 : curCh) / Math.max(1, ticks.length - 1)) * .2;

    // sách: cuốn đang nghe nhô ra, cuốn đang trỏ nhô thêm
    for (const b of books) {
      const target = b.userData.home + (b.userData.i === curCh ? .07 : 0) + (b === hover ? .06 : 0) + b.userData.out;
      b.position.z += (target - b.position.z) * k * 1.6;
    }
    // hơi nóng từ cốc
    for (const s of steam) {
      const p = (t * .25 + s.userData.p) % 1;
      s.position.set(Math.sin((p + s.userData.p) * 9) * .02, .14 + p * .3, 0); s.scale.setScalar(.05 + p * .09);
      s.material.opacity = Math.sin(p * Math.PI) * (goal === LOOK.night || goal === LOOK.evening ? .35 : .22);
    }
    // camera thở nhẹ theo chuột
    par.x += (par.tx - par.x) * k * .6; par.y += (par.ty - par.y) * k * .6;
    const sway = REDUCED ? 0 : 1;
    cam.position.set(camPos.x + par.x * .22 * sway, camPos.y + par.y * .1 * sway + Math.sin(t * .4) * .01, camPos.z);
    camLook.lerp(base.look, k);
    cam.lookAt(camLook);

    winTex.needsUpdate = true; // khung mới của cảnh (main.js vừa vẽ trong cùng khung hình)
    renderer.render(scene, cam);
  }
  requestAnimationFrame(tick);
  document.body.classList.add('room-on');
}

window.addEventListener('DOMContentLoaded', () => whenTicks(boot));
})();
