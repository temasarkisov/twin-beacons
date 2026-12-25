'use strict';
/* =====================================================================
   Drawing the Midnight Apple: ground, gas light, buildings, signs, rain, fog, crows
   The picture is made in this order: ground - units - light (multiply) - glow, buildings, signs, weather - text.
   ===================================================================== */
const canvas = $('game'), ctx = canvas.getContext('2d', { alpha: false });
const mm = $('minimap'), mctx = mm.getContext('2d');
let dpr = 1;
const QUALITY = {
  high:   { label: 'High',   dpr: 2,    post: true,  light: true,  rain: 1,   bake: 1.35 },
  medium: { label: 'Medium', dpr: 1.25, post: true,  light: true,  rain: 0.6, bake: 1.1 },
  low:    { label: 'Low',    dpr: 1,    post: false, light: false, rain: 0,   bake: 0.8 },
};
let quality = QUALITY.high;
const clock = () => performance.now() / 1000;     // city life goes on even when the game is paused

function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
function polyOn(g, x, y, r, n, rot) {
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  g.closePath();
}
const poly = (x, y, r, n, rot) => polyOn(ctx, x, y, r, n, rot);
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function mix(a, b, k) {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16), f = s => Math.round(lerp((p >> s) & 255, (q >> s) & 255, k));
  return '#' + ((1 << 24) + (f(16) << 16) + (f(8) << 8) + f(0)).toString(16).slice(1);
}

// Soft light spots, made one time for each color.
const glows = {};
function glowSprite(color) {
  if (glows[color]) return glows[color];
  const c = glows[color] = makeCanvas(128, 128), g = c.getContext('2d'), k = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.fillStyle = color; g.globalAlpha = 1;
  g.fillRect(0, 0, 128, 128);
  g.globalCompositeOperation = 'destination-in';
  k.addColorStop(0, 'rgba(0,0,0,1)'); k.addColorStop(0.18, 'rgba(0,0,0,.72)'); k.addColorStop(0.45, 'rgba(0,0,0,.26)'); k.addColorStop(0.75, 'rgba(0,0,0,.06)'); k.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = k; g.fillRect(0, 0, 128, 128);
  return c;
}
// Adds light to the picture.
function glow(x, y, r, color, alpha, squash) {
  if (alpha <= 0.004) return;
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, alpha);
  const ry = r * (squash || 1);
  ctx.drawImage(glowSprite(color), x - r, y - ry, r * 2, ry * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

/* ---------- height: things that are high move away from the middle of the screen ---------- */
const HEIGHT = 1150;
const up = z => 1 + z / HEIGHT;
const px = (x, z) => cam.x + (x - cam.x) * up(z);
const py = (y, z) => cam.y + (y - cam.y) * up(z);

/* =====================================================================
   Ground (drawn one time into big tiles)
   ===================================================================== */
const CHUNK = 800, CHUNKS = WORLD_W / CHUNK, GROUND_PAD = 40;
const ground = { tiles: [], scale: 0, light: null, roofs: [] };
const FONT = 'Cabin, "Gill Sans", "Trebuchet MS", sans-serif', FONT_BIG = 'Oswald, "Arial Narrow", Impact, sans-serif', FONT_SIGN = 'Limelight, Oswald, "Arial Narrow", serif';
const canalL = y => MID_X - 85 + 28 * Math.sin(y / 150), canalR = y => MID_X + 85 + 28 * Math.sin(y / 150 + 1.2);
const BULB = '#ffcf8a';                                                                   // the warm light of an old electric bulb
const NEON = ['#ff6a45', '#ffcf7a', '#86d9a4', '#ff9a4a', '#f2dfb4', '#7cc9bf'];           // glass tubes of the 1930s: more fire than ice

/* ---------- ritual signs: circles, stars and runes. The whole city is full of them ---------- */
function rune(g, x, y, s, seed, rot) {
  const R = seeded(seed * 733 + 11), n = 2 + Math.floor(R() * 2);
  g.save(); g.translate(x, y); g.rotate(rot || 0); g.beginPath(); g.moveTo(0, -s); g.lineTo(0, s);
  for (let i = 0; i < n; i++) { const a = -s + R() * 1.5 * s, k = R() < 0.5 ? -1 : 1, d = (R() - 0.35) * s; g.moveTo(0, a); g.lineTo(k * s * 0.62, a + d); if (R() < 0.35) g.lineTo(0, a + d * 2); }
  if (R() < 0.3) { g.moveTo(s * 0.3, 0); g.arc(0, 0, s * 0.3, 0, TAU); }
  g.stroke(); g.restore();
}
// n: points of the star. The lines use the stroke color of g.
function ritual(g, x, y, r, n, seed, w) {
  const q = r * 0.84, step = n % 2 ? (n - 1) / 2 : n / 2 - 1, at = i => { const a = i * TAU / n - Math.PI / 2; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; };
  g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.lineWidth = w * 0.6; g.beginPath(); g.arc(x, y, q, 0, TAU); g.stroke();
  g.beginPath(); for (let i = 0; i < n; i++) { g.moveTo(...at(i)); g.lineTo(...at(i + step)); } g.stroke();
  for (let i = 0; i < n; i++) { const [X, Y] = at(i); g.beginPath(); g.arc(X, Y, r * 0.045, 0, TAU); g.stroke(); }
  const m = Math.max(8, Math.round(r / 9)); for (let i = 0; i < m; i++) { const a = i * TAU / m; rune(g, x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92, r * 0.045 + 1, seed + i, a + Math.PI / 2); }
}
// The same sign as a small picture of light, for things that move.
const sigils = {};
function sigilSprite(color, n) {
  const key = color + n;
  if (sigils[key]) return sigils[key];
  const c = sigils[key] = makeCanvas(512, 512), g = c.getContext('2d');
  g.strokeStyle = color; g.lineCap = 'round'; ritual(g, 256, 256, 244, n, n * 7, 5);
  return c;
}
function drawSigil(x, y, r, color, alpha, rot, n) {
  if (alpha <= 0.01) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, alpha); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(sigilSprite(color, n || 7), -r * 1.05, -r * 1.05, r * 2.1, r * 2.1); ctx.restore();
}
// Letters that stand on a circle.
function ringText(g, text, x, y, r, font, color) {
  g.save(); g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = text.length; for (let i = 0; i < n; i++) { const a = i * TAU / n; g.save(); g.translate(x + Math.sin(a) * r, y - Math.cos(a) * r); g.rotate(a); g.fillText(text[i], 0, 0); g.restore(); }
  g.restore();
}

const decor = { puddles: [], cracks: [], manholes: [], vents: [], lamps: [], signs: [], towersBg: [], flocks: [], candles: [], chalk: [] };
(function buildDecor() {
  const R = seeded(77);
  const onLane = (x, y, pad) => LANES.some(l => Math.abs(y - laneY(x, l)) < LANE_HALF + pad);
  for (let i = 0; i < 260; i++) {
    const x = R() * WORLD_W, y = BAND_TOP + R() * (BAND_BOTTOM - BAND_TOP);
    if (inWall(x, y, 20) || parkDepth(x, y) > -40) continue;
    decor.puddles.push({ x, y, r: 26 + R() * 62, sq: 0.35 + R() * 0.35, seed: Math.floor(R() * 1e6), color: x < MID_X - 700 ? pickR(R, ['#ffb054', '#ffd9a0', '#ff8a4a']) : x > MID_X + 700 ? pickR(R, ['#a765ff', '#d9b8ff', '#ff8a5a']) : pickR(R, NEON) });
  }
  for (let i = 0; i < 150; i++) decor.cracks.push({ x: R() * WORLD_W, y: BAND_TOP + R() * (BAND_BOTTOM - BAND_TOP), n: 3 + Math.floor(R() * 5), a: R() * TAU, seed: Math.floor(R() * 1e6) });
  for (const l of LANES) for (let x = l === 1 ? 400 : 1660; x < WORLD_W - (l === 1 ? 0 : 1600); x += 700) decor.manholes.push({ x, y: laneY(x, l) + (R() < 0.5 ? -1 : 1) * (52 + R() * 22) });
  for (let i = 0; i < 60; i++) {
    const x = 150 + R() * (WORLD_W - 300), y = BAND_TOP + 40 + R() * (BAND_BOTTOM - BAND_TOP - 80);
    if (onLane(x, y, 40) || inWall(x, y, 50) || parkDepth(x, y) > -60) continue;
    decor.vents.push({ x, y, phase: R() * 6 });
  }
  // somebody drew these with chalk, and somebody else tried to wash them away
  for (let i = 0; i < 80; i++) {
    const x = 200 + R() * (WORLD_W - 400), y = BAND_TOP + 60 + R() * (BAND_BOTTOM - BAND_TOP - 120), r = 34 + R() * 46;
    if (onLane(x, y, r) || inWall(x, y, r + 10) || Math.abs(x - MID_X) < 420 || parkDepth(x, y) > -r) continue;
    decor.chalk.push({ x, y, r, n: 5 + Math.floor(R() * 4), a: 0.14 + R() * 0.16, seed: Math.floor(R() * 999) });
  }
  let side = 1;
  for (const l of LANES) for (let x = l === 1 ? 420 : 1340; x < WORLD_W - (l === 1 ? 300 : 1300); x += 380) {
    side = -side;
    const y = laneY(x, l) + side * 122;
    if (inWall(x, y, 14) || Math.abs(x - MID_X) < 150) continue;
    decor.lamps.push({ x, y, side, color: x < MID_X ? '#ffc878' : '#e6ccff', seed: R() });
  }
  // candles on both sides of the road. The flames have the color of the team
  for (const l of LANES) for (let x = l === 1 ? 520 : 1120; x < WORLD_W - (l === 1 ? 500 : 1100); x += 190) for (const s of [-1, 1]) {
    const cx = x + s * 29 + (R() - 0.5) * 26, q = laneSpot(cx, l, s * (LANE_HALF + 2 + R() * 6));
    if (Math.abs(cx - MID_X) < 170) continue;
    decor.candles.push({ x: q.x, y: q.y, n: 1 + Math.floor(R() * 3), seed: R() * 50, team: cx < MID_X ? DAWN : DUSK });
  }
  // signs on the city blocks. The blocks have a road on both sides
  const words = ['JAZZ', 'HOTEL', 'TAROT', 'DINER', 'PAWN SHOP', 'OPEN ALL NIGHT', 'GIN', 'FUNERALS', 'TAILOR', 'LUCKY 7', 'SEANCE', 'OYSTERS', 'CIGARS', 'WAX MUSEUM', 'BAR', 'PALM READER', 'DANCE HALL', 'OLD BOOKS', 'PHARMACY', 'LOANS', 'CANDLES', 'THE BLACK CAT'];
  BLOCKS.forEach((b, i) => {
    const n = 2;
    for (let k = 0; k < n; k++) { const south = (i + k) % 2 === 0; decor.signs.push({ x: b.x + b.w * (0.3 + 0.4 * k), y: south ? b.y + b.h : b.y, z: b.z * 0.62, text: words[(i * 2 + k) % words.length], color: NEON[(i + k * 2) % NEON.length], style: (i + k) % 3, size: 30 + R() * 14, max: b.w * 0.56, south, flicker: R() < 0.3, seed: R() * 100 }); }
  });
  // tall buildings behind the edges of the battlefield
  for (const top of [true, false]) {
    let x = -160;
    while (x < WORLD_W + 160) {
      const w = 220 + R() * 260, z = 260 + R() * 420, d = 200 + R() * 90;
      const b = { x, y: top ? BAND_TOP - 14 - d : BAND_BOTTOM + 14, w: w - 26, h: d, z, i: 100 + decor.towersBg.length, half: x + w / 2 < MID_X ? DAWN : DUSK };
      decor.towersBg.push(b);
      if (R() < 0.75) decor.signs.push({ x: b.x + b.w * (0.3 + R() * 0.4), y: top ? b.y + b.h : b.y, z: 60 + R() * 110, text: words[Math.floor(R() * words.length)], color: NEON[Math.floor(R() * NEON.length)], style: Math.floor(R() * 3), size: 38 + R() * 22, south: top, flicker: R() < 0.2, seed: R() * 100 });
      x += w;
    }
  }
  for (let i = 0; i < 11; i++) decor.flocks.push({ y: i % 2 ? BAND_TOP + 40 + R() * 240 : BAND_BOTTOM - 40 - R() * 240, z: 330 + R() * 160, speed: (95 + R() * 70) * (i % 2 ? 1 : -1), phase: R() * 9000, n: 4 + Math.floor(R() * 5), seed: Math.floor(R() * 999) });
})();
function pickR(R, list) { return list[Math.floor(R() * list.length)]; }
// A place beside the middle line of a road. off: how far, a: the direction of the road there.
function laneSpot(x, lane, off) {
  const a = Math.atan((laneY(x + 5, lane) - laneY(x - 5, lane)) / 10);
  return { x: x - Math.sin(a) * off, y: laneY(x, lane) + Math.cos(a) * off, a };
}
const laneFrom = lane => (lane === 1 ? -80 : 770), laneTo = lane => WORLD_W - laneFrom(lane);         // the outer roads begin under the middle one
function strokeLane(g, x0, x1, off, width, style, lane) {
  g.beginPath();
  for (let x = Math.max(x0, laneFrom(lane)), end = Math.min(x1, laneTo(lane)); ; x = Math.min(end, x + 20)) { if (x > end) break; const q = laneSpot(x, lane, off); g.lineTo(q.x, q.y); if (x === end) break; }
  g.strokeStyle = style; g.lineWidth = width; g.stroke();
}
// Places on a road with the same distance between them, also where the road turns.
const STONE = 27;
const lanePath = lane => {
  const out = []; let x = laneFrom(lane);
  while (x < laneTo(lane)) { const q = laneSpot(x, lane, 0); out.push(q); x += STONE * Math.cos(q.a); }
  return out;
};
const PATHS = LANES.map(lanePath);
function sideGradient(g, a, b, c) {
  const k = g.createLinearGradient(0, 0, WORLD_W, 0);
  k.addColorStop(0, a); k.addColorStop(0.42, a); k.addColorStop(0.5, b); k.addColorStop(0.58, c); k.addColorStop(1, c);
  return k;
}

function bakeGround(index) {
  const x0 = index * CHUNK, S = ground.scale, c = makeCanvas(CHUNK * S, (WORLD_H + GROUND_PAD * 2) * S), g = c.getContext('2d');
  g.setTransform(S, 0, 0, S, -x0 * S, GROUND_PAD * S);
  const a = x0 - 120, b = x0 + CHUNK + 120, R = seeded(1000 + index);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // the sidewalk: big old stone plates, never quite the same
  g.fillStyle = '#2b2824'; g.fillRect(a, -GROUND_PAD, b - a, WORLD_H + GROUND_PAD * 2);
  const T = 80;
  for (let ty = -1; ty < WORLD_H / T + 1; ty++) for (let tx = Math.floor(a / T) - 1; tx < b / T; tx++) {
    if (parkDepth(tx * T + T / 2, ty * T + T / 2) > 90) continue;          // the forest covers it
    const Q = seeded(tx * 7919 + ty * 104729 + 13), x = tx * T + (ty & 1) * T / 2, y = ty * T, cut = Q(), plate = (px0, w) => {
      const v = Q();
      g.fillStyle = mix('#4c4740', v < 0.5 ? '#363129' : '#625a4e', Math.abs(v - 0.5) * 1.5); g.fillRect(px0 + 1.5, y + 1.5, w - 3, T - 3);
      g.fillStyle = 'rgba(255,240,210,.09)'; g.fillRect(px0 + 1.5, y + 1.5, w - 3, 1.6); g.fillStyle = 'rgba(0,0,0,.24)'; g.fillRect(px0 + 1.5, y + T - 4, w - 3, 2.5);
      for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${Q() < 0.5 ? '18,14,10' : '200,186,158'},${0.04 + Q() * 0.05})`; g.beginPath(); g.ellipse(px0 + Q() * w, y + Q() * T, 4 + Q() * 16, 3 + Q() * 9, Q() * 3, 0, TAU); g.fill(); }
    };
    if (cut < 0.3) { plate(x, T / 2); plate(x + T / 2, T / 2); } else plate(x, T);
  }
  for (const k of decor.cracks) {
    if (k.x < a - 100 || k.x > b + 100) continue;
    const Q = seeded(k.seed); let x = k.x, y = k.y, an = k.a;
    g.strokeStyle = 'rgba(12,9,6,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < k.n; i++) { an += (Q() - 0.5) * 1.6; x += Math.cos(an) * 26; y += Math.sin(an) * 26; g.lineTo(x, y); }
    g.stroke();
  }
  for (const k of decor.chalk) { if (k.x < a - 100 || k.x > b + 100) continue; g.strokeStyle = `rgba(240,230,205,${k.a})`; ritual(g, k.x, k.y, k.r, k.n, k.seed, 2.2); }
  bakePark(g, a, b);          // see forest.js
  // home and Beacon squares: a round floor of stone and brass. The sun for Dawn, the moon for Dusk
  for (const team of [DAWN, DUSK]) {
    const f = FOUNTAIN[team], B = structureLayout(team).beacon, t = TEAM[team];
    if (Math.abs(f.x - x0 - CHUNK / 2) > 1300) continue;
    for (const [x, y, r] of [[B.x, B.y, 300], [f.x, f.y, FOUNTAIN_R]]) {
      g.fillStyle = '#211d19'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = '#6b604f'; g.lineWidth = 9; g.stroke();
      const n = 32; for (let i = 0; i < n; i++) { const q = i * TAU / n; g.fillStyle = i % 2 ? 'rgba(232,206,150,.10)' : 'rgba(0,0,0,.16)'; g.beginPath(); g.moveTo(x + Math.cos(q) * r * 0.36, y + Math.sin(q) * r * 0.36); g.arc(x, y, r - 8, q, q + TAU / n); g.closePath(); g.fill(); }
      g.strokeStyle = '#a5864a'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r - 16, 0, TAU); g.stroke();
      g.strokeStyle = rgba(t.main, 0.7); ritual(g, x, y, r - 26, team === DAWN ? 8 : 7, 40 + team, 3);
    }
    g.fillStyle = '#14110e'; g.beginPath(); g.arc(f.x, f.y, 96, 0, TAU); g.fill(); g.strokeStyle = '#c9a55c'; g.lineWidth = 5; g.stroke(); g.fillStyle = rgba(t.main, 0.92);
    if (team === DAWN) { g.beginPath(); g.arc(f.x, f.y, 34, 0, TAU); g.fill(); for (let i = 0; i < 16; i++) { const q = i * TAU / 16, l = i % 2 ? 66 : 82; g.beginPath(); g.moveTo(f.x + Math.cos(q - 0.12) * 42, f.y + Math.sin(q - 0.12) * 42); g.lineTo(f.x + Math.cos(q) * l, f.y + Math.sin(q) * l); g.lineTo(f.x + Math.cos(q + 0.12) * 42, f.y + Math.sin(q + 0.12) * 42); g.fill(); } }
    else { g.beginPath(); g.arc(f.x, f.y, 62, 0.75, TAU - 0.75); g.quadraticCurveTo(f.x - 26, f.y, f.x + Math.cos(0.75) * 62, f.y + Math.sin(0.75) * 62); g.fill(); for (const [i, j, s] of [[40, -14, 9], [58, 20, 6], [26, 22, 5]]) { polyOn(g, f.x + i, f.y + j, s, 4, 0); g.fill(); } }
  }
  // the road: round cobblestones that follow the curve, with the old streetcar rails in the middle
  const cw = STONE, ch = 17.5, edge = sideGradient(g, TEAM[DAWN].main, '#cdb58a', TEAM[DUSK].main);
  for (const lane of [0, 2, 1]) {
  strokeLane(g, a, b, 0, 232, '#6f6555', lane); strokeLane(g, a, b, 0, 220, '#16120f', lane); strokeLane(g, a, b, 0, 210, '#1f1b17', lane);
  for (let k = -5; k <= 5; k++) for (let i = 0; i < PATHS[lane].length; i++) {
    const s = PATHS[lane][i], along = (k & 1) * cw / 2, x = s.x - Math.sin(s.a) * k * ch + Math.cos(s.a) * along, y = s.y + Math.cos(s.a) * k * ch + Math.sin(s.a) * along;
    if (x < a || x > b) continue;
    const Q = seeded(i * 6151 + k * 3571 + 99 + lane * 77), v = Q(), w = cw - 3 - Q() * 2.5, h = ch - 2.6 - Q() * 2;
    g.save(); g.translate(x, y); g.rotate(s.a);
    g.fillStyle = mix('#453f38', v < 0.5 ? '#2d2824' : '#5f574b', Math.abs(v - 0.5) * 1.7); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 5); g.fill();
    g.fillStyle = `rgba(255,244,220,${0.05 + Q() * 0.09})`; g.beginPath(); g.roundRect(-w / 2 + 2.5, -h / 2 + 1.6, w - 8, h * 0.32, 2.5); g.fill(); g.restore();
  }
  if (lane === 1) for (const off of [-46, -22, 22, 46]) { strokeLane(g, a, b, off, 9, 'rgba(12,9,7,.85)', lane); strokeLane(g, a, b, off, 4, '#7b7264', lane); strokeLane(g, a, b, off - 1, 1.2, '#cfc4ac', lane); }
  // brass lines with runes on both sides
  for (const off of [-98, 98]) { strokeLane(g, a, b, off, 13, 'rgba(14,10,7,.9)', lane); strokeLane(g, a, b, off - 4.5, 1.6, '#a5864a', lane); strokeLane(g, a, b, off + 4.5, 1.6, '#a5864a', lane); g.globalAlpha = 0.75; g.strokeStyle = edge; g.lineWidth = 1.7; for (let x = Math.max(Math.floor(a / 22) * 22, laneFrom(lane)); x < Math.min(b, laneTo(lane)); x += 22) { const q = laneSpot(x, lane, off); rune(g, q.x, q.y, 3.1, Math.floor(x / 22) + off, q.a); } g.globalAlpha = 1; }
  }
  // chalk and paint on the road
  const tilt = x => laneSpot(x, 1, 0).a;
  const mark = (x, y, rot, text, font, color) => { if (x < a - 260 || x > b + 260) return; g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 0); g.restore(); };
  for (const m of [1, -1]) {
    const X = x => (m === 1 ? x : WORLD_W - x);
    for (const l of LANES) for (const x of [1700, 2700]) {     // a brass arrow in the stone, toward the middle
      const q = laneSpot(X(x), l, -72 * m); g.save(); g.translate(q.x, q.y); g.rotate(q.a + (m === 1 ? 0 : Math.PI)); g.strokeStyle = 'rgba(214,178,106,.6)'; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(-46, 0); g.lineTo(40, 0); g.moveTo(22, -13); g.lineTo(42, 0); g.lineTo(22, 13); g.moveTo(8, -13); g.lineTo(28, 0); g.lineTo(8, 13); g.stroke(); polyOn(g, -54, 0, 7, 4, 0); g.stroke(); g.restore();
    }
    for (const l of LANES) if (X(2160) > a - 200 && X(2160) < b + 200) { g.strokeStyle = 'rgba(244,234,208,.36)'; ritual(g, X(2160), laneY(X(2160), l), 74, 5 + l, 9 + l, 2.6); }
    mark(X(1480), laneY(X(1480)) + 70 * m, tilt(X(1480)), m === 1 ? 'DAWN' : 'DUSK', `400 40px ${FONT_SIGN}`, 'rgba(244,234,208,.5)');
    for (const l of LANES) for (const x of [1960]) {            // two worn white lines: people cross here
      g.save(); g.translate(X(x), laneY(X(x), l)); g.rotate(laneSpot(X(x), l, 0).a); g.fillStyle = 'rgba(236,226,200,.26)';
      for (const s of [-30, 24]) for (let k = -84; k < 80; k += 18) g.fillRect(s + (k % 5) * 0.4, k, 7, 15);
      g.restore();
    }
  }
  // ritual ground around towers
  for (const team of [DAWN, DUSK]) for (const slot of ['t0', 't1', 't2', 'inner']) {
    const s = structureLayout(team)[slot];
    if (s.x < a - 140 || s.x > b + 140) continue;
    ritualGround(g, s.x, s.y, 104, TEAM[team].main, 6, 20 + team); g.fillStyle = '#1b1713'; polyOn(g, s.x, s.y, 70, 8, Math.PI / 8); g.fill(); g.strokeStyle = '#6b604f'; g.lineWidth = 4; g.stroke();
  }
  for (const m of decor.manholes) {
    if (m.x < a || m.x > b) continue;
    g.fillStyle = '#12100e'; g.beginPath(); g.arc(m.x, m.y, 23, 0, TAU); g.fill(); g.strokeStyle = '#6b6254'; g.lineWidth = 3; g.stroke(); g.lineWidth = 1.6; polyOn(g, m.x, m.y, 15, 6, 0); g.stroke();
    for (let k = 0; k < 6; k++) { const q = k * TAU / 6; g.beginPath(); g.moveTo(m.x + Math.cos(q) * 5, m.y + Math.sin(q) * 5); g.lineTo(m.x + Math.cos(q) * 20, m.y + Math.sin(q) * 20); g.stroke(); }
  }
  for (const v of decor.vents) { if (v.x < a || v.x > b) continue; g.fillStyle = '#5d5447'; g.fillRect(v.x - 34, v.y - 20, 68, 40); g.fillStyle = '#0d0b09'; g.fillRect(v.x - 30, v.y - 16, 60, 32); g.fillStyle = '#6b6254'; for (let k = -26; k <= 26; k += 6.5) g.fillRect(v.x + k - 1.2, v.y - 16, 2.4, 32); g.fillRect(v.x - 30, v.y - 1.5, 60, 3); }
  // the camps
  for (const k of CAMPS) {
    if (k.x < a - 150 || k.x > b + 150) continue;
    const Q = seeded(Math.floor(k.x + k.y)); g.fillStyle = 'rgba(10,8,6,.42)'; g.beginPath(); g.arc(k.x, k.y, 112, 0, TAU); g.fill(); g.strokeStyle = 'rgba(150,214,160,.34)'; ritual(g, k.x, k.y, 114, 5, 31, 2.6);
    for (let i = 0; i < 7; i++) {               // old gravestones that nobody asked for
      const q = i * TAU / 7 + Q() * 0.4, x = k.x + Math.cos(q) * 124, y = k.y + Math.sin(q) * 124;
      if (inWall(x, y, 10)) continue;
      g.save(); g.translate(x, y); g.rotate((Q() - 0.5) * 0.7); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-9, -6, 26, 20); g.fillStyle = '#6a6458'; g.beginPath(); g.moveTo(-11, 12); g.lineTo(-11, -7); g.arc(0, -7, 11, Math.PI, 0); g.lineTo(11, 12); g.fill(); g.strokeStyle = '#8f8772'; g.lineWidth = 1.6; g.stroke(); g.beginPath(); g.moveTo(0, -11); g.lineTo(0, 5); g.moveTo(-5, -5); g.lineTo(5, -5); g.stroke(); g.restore();
    }
  }
  // the black canal and the iron bridge
  if (Math.abs(MID_X - x0 - CHUNK / 2) < 700) {
    const bank = pad => { g.beginPath(); for (let y = -60; y <= WORLD_H + 60; y += 30) g.lineTo(canalL(y) - pad, y); for (let y = WORLD_H + 60; y >= -60; y -= 30) g.lineTo(canalR(y) + pad, y); g.closePath(); };
    bank(24); g.fillStyle = '#7a705f'; g.fill(); bank(10); g.fillStyle = '#12100d'; g.fill(); bank(0);
    const k = g.createLinearGradient(MID_X - 110, 0, MID_X + 110, 0); k.addColorStop(0, '#0d1f1c'); k.addColorStop(0.5, '#2a5a4c'); k.addColorStop(1, '#0c1d1f'); g.fillStyle = k; g.fill();
    for (let y = -40; y < WORLD_H + 40; y += 44) for (const [x, s] of [[canalL(y) - 17, -1], [canalR(y) + 17, 1]]) { g.fillStyle = '#2a251f'; g.fillRect(x - 13, y - 21, 26, 42); g.fillStyle = '#857a67'; g.fillRect(x - 11, y - 19, 22, 38); g.fillStyle = 'rgba(255,240,210,.14)'; g.fillRect(x - 11, y - 19, 22, 3); if (((y + 40) / 44) % 3 < 1) { g.fillStyle = '#14110e'; g.beginPath(); g.arc(x + s * 1, y, 5.5, 0, TAU); g.fill(); g.strokeStyle = '#b8964f'; g.lineWidth = 2; g.stroke(); } }
    for (const l of LANES) {
    g.save(); g.translate(MID_X, laneY(MID_X, l)); g.rotate(laneSpot(MID_X, l, 0).a);
    g.fillStyle = '#1d1814'; g.fillRect(-140, -106, 280, 212);
    for (let x = -140; x < 140; x += 20) { const Q = seeded(x + 900); g.fillStyle = mix('#5a4632', '#3a2c20', Q()); g.fillRect(x + 1, -100, 18, 200); g.strokeStyle = 'rgba(20,12,6,.45)'; g.lineWidth = 1; for (let i = 0; i < 3; i++) { const q = x + 4 + Q() * 12; g.beginPath(); g.moveTo(q, -98); g.quadraticCurveTo(q + 3, 0, q - 1, 98); g.stroke(); } }
    for (const s of [-1, 1]) { g.fillStyle = '#1a1613'; g.fillRect(-150, s * 106 - 9, 300, 18); g.strokeStyle = '#8f8069'; g.lineWidth = 2; g.strokeRect(-150, s * 106 - 9, 300, 18); g.beginPath(); for (let x = -150; x < 150; x += 25) { g.moveTo(x, s * 106 - 8); g.lineTo(x + 25, s * 106 + 8); g.moveTo(x + 25, s * 106 - 8); g.lineTo(x, s * 106 + 8); } g.lineWidth = 1.6; g.stroke(); g.fillStyle = '#d8b468'; for (let x = -150; x <= 150; x += 50) { g.beginPath(); g.arc(x, s * 106, 4, 0, TAU); g.fill(); } }
    g.restore();
    }
    // the Warden's places: two stone islands between the bridges
    for (const q of BOSS_PITS) {
      ritualGround(g, q.x, q.y, 116, TEAM[ROGUE].main, 9, 66);
      ringText(g, 'THE WARDEN SLEEPS HERE · DO NOT WAKE IT · ', q.x, q.y, 84, `600 11px ${FONT_BIG}`, 'rgba(178,226,180,.55)');
    }
    // the track of the Night Express
    const rail = (off, w, color) => { g.beginPath(); for (let y = -60; y <= WORLD_H + 60; y += 20) g.lineTo(trackX(y) + off, y); g.lineWidth = w; g.strokeStyle = color; g.lineCap = 'butt'; g.stroke(); };
    rail(0, 100, 'rgba(12,9,7,.5)');
    for (let y = -40; y < WORLD_H + 40; y += 26) { g.fillStyle = '#4a3826'; g.fillRect(trackX(y) - 47, y, 94, 11); g.fillStyle = 'rgba(255,226,170,.14)'; g.fillRect(trackX(y) - 47, y, 94, 2); }
    for (const q of [-32, 32]) { rail(q, 12, '#0d0a08'); rail(q, 6, '#7f7565'); rail(q, 1.8, '#e2d8c0'); }
    for (const l of LANES) for (let y = laneY(MID_X, l) - 96; y < laneY(MID_X, l) + 96; y += 30) for (const q of [-1, 1]) { g.fillStyle = '#b8482e'; g.beginPath(); g.arc(trackX(y) + q * 58, y + 6, 4.6, 0, TAU); g.fill(); }
  }
  // wet places that reflect the lamps
  for (const p of decor.puddles) {
    if (p.x < a - 100 || p.x > b + 100) continue;
    const Q = seeded(p.seed);
    g.save(); g.beginPath();
    for (let i = 0; i <= 14; i++) { const an = i * TAU / 14, r = p.r * (0.72 + (i === 14 ? seeded(p.seed)() : Q()) * 0.5); g.lineTo(p.x + Math.cos(an) * r, p.y + Math.sin(an) * r * p.sq); }
    g.closePath(); g.fillStyle = 'rgba(12,12,14,.42)'; g.fill(); g.clip();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) { const x = p.x + (Q() - 0.5) * p.r * 1.2, w = 7 + Q() * 11, h = p.r * p.sq * 1.5; g.globalAlpha = 0.2 + Q() * 0.2; g.drawImage(glowSprite(p.color), x - w, p.y - h, w * 2, h * 2); }
    g.globalAlpha = 0.5; g.drawImage(glowSprite('#dfe6e2'), p.x - p.r * 0.5, p.y - p.r * p.sq * 0.75, p.r * 0.7, 7);
    g.restore();
  }
  // wax under the candles
  for (const k of decor.candles) { if (k.x < a || k.x > b) continue; g.fillStyle = 'rgba(232,218,184,.5)'; g.beginPath(); g.ellipse(k.x, k.y + 1, 9 + k.n * 3, 5 + k.n, 0, 0, TAU); g.fill(); }
  // soft shadow around the walls, and a stone step
  for (const k of [...BLOCKS, ...decor.towersBg]) {
    if (k.x > b + 60 || k.x + k.w < a - 60) continue;
    for (const [e, al] of [[44, 0.12], [28, 0.18], [13, 0.26]]) { g.fillStyle = `rgba(6,4,3,${al})`; g.beginPath(); g.rect(k.x - e, k.y - e, k.w + e * 2, k.h + e * 2); g.fill(); }
    g.fillStyle = '#5b5143'; g.fillRect(k.x - 7, k.y - 7, k.w + 14, k.h + 14); g.fillStyle = '#0c0a08'; g.fillRect(k.x, k.y, k.w, k.h);
  }
  return c;
}
// Dark stone with a ritual circle in it.
function ritualGround(g, x, y, r, color, n, seed) {
  const k = g.createRadialGradient(x, y, r * 0.3, x, y, r); k.addColorStop(0, 'rgba(14,11,9,.85)'); k.addColorStop(0.9, 'rgba(14,11,9,.7)'); k.addColorStop(1, 'rgba(14,11,9,0)');
  g.fillStyle = k; g.beginPath(); g.arc(x, y, r * 1.06, 0, TAU); g.fill();
  g.strokeStyle = '#8c7444'; ritual(g, x, y, r + 1.5, n, seed, Math.max(3.6, r / 42)); g.strokeStyle = rgba(color, 0.75); ritual(g, x, y, r, n, seed, Math.max(2.2, r / 80));
}
/* ---------- the light of everything that does not move, small and soft ---------- */
const LS = 1 / 8;
function bakeLight() {
  const c = makeCanvas(WORLD_W * LS, WORLD_H * LS), g = c.getContext('2d');
  g.setTransform(LS, 0, 0, LS, 0, 0); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
  const spot = (x, y, r, color, a, sq) => { g.globalAlpha = a; g.drawImage(glowSprite(color), x - r, y - r * (sq || 1), r * 2, r * 2 * (sq || 1)); g.globalAlpha = 1; };
  const side = al => sideGradient(g, rgba(TEAM[DAWN].main, al), `rgba(190,160,255,${al})`, rgba(TEAM[DUSK].main, al));
  for (const l of LANES) {
    strokeLane(g, 0, WORLD_W, 0, 210, 'rgba(174,164,146,.24)', l);
    for (const off of [-98, 98]) for (const [w, al] of [[34, 0.09], [90, 0.07], [150, 0.04]]) strokeLane(g, 0, WORLD_W, off, w, side(al), l);
  }
  parkLights(spot);
  for (const c of decor.candles) spot(c.x, c.y, 74 + c.n * 14, TEAM[c.team].main, 0.34);
  for (let y = -40; y < WORLD_H + 40; y += 60) spot((canalL(y) + canalR(y)) / 2, y, 190, '#5fbf96', 0.26);
  for (const l of decor.lamps) { spot(l.x, l.y - l.side * 40, 270, l.color, 0.68); spot(l.x, l.y - l.side * 40, 120, '#fff0d0', 0.5); }
  for (const s of decor.signs) { spot(s.x, s.y + (s.south ? 70 : -70), 220, s.style === 1 ? BULB : s.color, 0.72, 0.8); }
  for (const team of [DAWN, DUSK]) { spot(FOUNTAIN[team].x, FOUNTAIN[team].y, 520, TEAM[team].main, 0.7); spot(FOUNTAIN[team].x, FOUNTAIN[team].y, 300, '#f1ebdd', 0.4); }
  for (const p of BOSS_PITS) spot(p.x, p.y, 200, TEAM[ROGUE].main, 0.42);
  for (const p of CAMPS) spot(p.x, p.y, 230, TEAM[ROGUE].main, 0.36);
  for (const l of LANES) spot(MID_X, laneY(MID_X, l), 260, '#ffffff', 0.32);
  return c;
}

/* ---------- roofs ---------- */
function bakeRoof(b) {
  const S = ground.scale, c = makeCanvas(b.w * S, b.h * S), g = c.getContext('2d'), R = seeded(b.i * 97 + 5), w = b.w, h = b.h;
  g.scale(S, S); g.lineCap = 'round';
  g.fillStyle = mix('#2a2521', '#352c25', R()); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '8,6,4' : '150,130,104'},${0.05 + R() * 0.09})`; g.fillRect(R() * w, R() * h, 20 + R() * 90, 14 + R() * 60); }
  g.strokeStyle = 'rgba(10,7,5,.5)'; g.lineWidth = 1.5; for (let x = 46; x < w; x += 46) { g.beginPath(); g.moveTo(x, 14); g.lineTo(x, h - 14); g.stroke(); }
  // a stone edge in steps, like on the big Art Deco houses
  g.lineCap = 'butt'; g.lineJoin = 'miter'; g.strokeStyle = '#6e6250'; g.lineWidth = 15; g.strokeRect(7, 7, w - 14, h - 14); g.strokeStyle = '#8f8068'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4); g.strokeStyle = '#17120e'; g.lineWidth = 3; g.strokeRect(16, 16, w - 32, h - 32); g.strokeStyle = 'rgba(214,174,98,.55)'; g.lineWidth = 1.6; g.strokeRect(9, 9, w - 18, h - 18);
  for (const [x, y, i, j] of [[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]]) for (const [q, col] of [[30, '#7d7059'], [21, '#94866c'], [12, '#b39a63']]) { g.fillStyle = col; g.fillRect(x, y, i * q, j * q); }
  const box = (x, y, bw, bh, col) => { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x + 7, y + 9, bw, bh); g.fillStyle = col; g.fillRect(x, y, bw, bh); g.fillStyle = 'rgba(255,236,200,.16)'; g.fillRect(x, y, bw, 3); g.fillRect(x, y, 3, bh); };
  const spots = Math.max(2, Math.round(w * h / 12000));
  for (let i = 0; i < spots; i++) {
    const x = 34 + R() * Math.max(1, w - 126), y = 32 + R() * Math.max(1, h - 104), k = R();
    if (k < 0.34) {              // a wooden water tower with a pointed roof, seen from above
      const X = x + 28, Y = y + 28; g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.arc(X + 11, Y + 14, 27, 0, TAU); g.fill(); g.fillStyle = '#2e2117'; g.beginPath(); g.arc(X, Y, 29, 0, TAU); g.fill();
      for (let q = 0; q < 14; q++) { const a = q * TAU / 14; g.fillStyle = mix('#8a6440', '#4a321f', 0.5 - 0.5 * Math.cos(a - 3.9)); g.beginPath(); g.moveTo(X, Y); g.arc(X, Y, 26, a, a + TAU / 14 - 0.03); g.fill(); }
      g.fillStyle = '#b48a5a'; g.beginPath(); g.arc(X, Y, 3.5, 0, TAU); g.fill();
    } else if (k < 0.58) {       // a glass roof with light under it
      box(x, y, 72, 44, '#3a3027'); const lit = R() < 0.7; for (let q = 0; q < 4; q++) for (let v = 0; v < 2; v++) { g.fillStyle = lit ? `rgba(255,${196 + Math.floor(R() * 30)},118,${0.5 + R() * 0.35})` : 'rgba(120,140,136,.4)'; g.fillRect(x + 5 + q * 16, y + 5 + v * 18, 13, 15); }
    } else if (k < 0.8) {        // brick chimneys
      for (let q = 0; q < 2; q++) { box(x + q * 34, y + q * 8, 26, 26, '#6a3b2a'); g.strokeStyle = 'rgba(30,12,6,.6)'; g.lineWidth = 1; for (let v = 6; v < 26; v += 6) { g.beginPath(); g.moveTo(x + q * 34, y + q * 8 + v); g.lineTo(x + q * 34 + 26, y + q * 8 + v); g.stroke(); } g.fillStyle = '#0b0806'; g.fillRect(x + q * 34 + 7, y + q * 8 + 7, 12, 12); }
    } else {                     // washing on a line
      g.strokeStyle = '#a59678'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 42, y + 12, x + 86, y + 4); g.stroke(); for (let q = 0; q < 5; q++) { g.fillStyle = ['#d8cdb4', '#8c4a3a', '#c8bfa8', '#5d6a62', '#e2d8c0'][q]; g.fillRect(x + 8 + q * 15, y + 6 + (q === 2 ? 2 : 0), 11, 15 + R() * 8); }
    }
  }
  if (w > 300 && h > 160 && R() < 0.8) { g.lineCap = 'round'; g.strokeStyle = 'rgba(240,230,205,.32)'; ritual(g, w * (0.35 + R() * 0.3), h / 2, 58, 5 + Math.floor(R() * 4), b.i, 2.6); }
  return c;
}

// Three kinds of signs: 0 glass tubes, 1 a theater sign with bulbs, 2 painted wood with a lamp
const signSprites = {};
function signSprite(s) {
  const key = s.text + s.color + s.style;
  if (signSprites[key]) return signSprites[key];
  const font = s.style === 0 ? `400 48px ${FONT_SIGN}` : s.style === 1 ? `400 46px ${FONT_SIGN}` : `600 44px ${FONT_BIG}`;
  const m = makeCanvas(4, 4).getContext('2d'); m.font = font;
  const w = Math.ceil(m.measureText(s.text).width) + 92, c = makeCanvas(w * 1.5, 120 * 1.5), g = c.getContext('2d');
  g.scale(1.5, 1.5); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const plate = (x, y, bw, bh, q) => { g.beginPath(); g.moveTo(x + q, y); g.lineTo(x + bw - q, y); g.lineTo(x + bw - q, y + q); g.lineTo(x + bw, y + q); g.lineTo(x + bw, y + bh - q); g.lineTo(x + bw - q, y + bh - q); g.lineTo(x + bw - q, y + bh); g.lineTo(x + q, y + bh); g.lineTo(x + q, y + bh - q); g.lineTo(x, y + bh - q); g.lineTo(x, y + q); g.lineTo(x + q, y + q); g.closePath(); };
  if (s.style === 0) {
    plate(14, 18, w - 28, 84, 9); g.fillStyle = '#15100d'; g.fill(); g.strokeStyle = '#6e5a3a'; g.lineWidth = 2.5; g.stroke();
    g.shadowColor = s.color; g.shadowBlur = 16; g.strokeStyle = s.color; g.lineWidth = 2.4; plate(22, 26, w - 44, 68, 9); g.stroke();
    g.fillStyle = s.color; g.fillText(s.text, w / 2, 62); g.shadowBlur = 5; g.fillStyle = mix(s.color, '#fff6e0', 0.62); g.fillText(s.text, w / 2, 62);
  } else if (s.style === 1) {
    plate(12, 14, w - 24, 92, 11); g.fillStyle = '#5a1a17'; g.fill(); g.strokeStyle = '#d8ae5c'; g.lineWidth = 3; g.stroke(); plate(30, 30, w - 60, 60, 6); g.fillStyle = '#f2e3bd'; g.fill();
    g.fillStyle = '#2a120d'; g.fillText(s.text, w / 2, 63); g.shadowColor = BULB; g.shadowBlur = 8; g.fillStyle = '#fff3d0';
    const dot = (x, y) => { g.beginPath(); g.arc(x, y, 3.3, 0, TAU); g.fill(); }, n = Math.round((w - 60) / 16);
    for (let i = 0; i <= n; i++) { const x = 30 + i * (w - 60) / n; dot(x, 22); dot(x, 98); } for (let i = 0; i < 4; i++) { dot(21, 37 + i * 15.5); dot(w - 21, 37 + i * 15.5); }
  } else {
    plate(16, 20, w - 32, 80, 8); g.fillStyle = '#1f3029'; g.fill(); g.strokeStyle = '#c9a258'; g.lineWidth = 2.5; g.stroke(); plate(22, 26, w - 44, 68, 8); g.lineWidth = 1.2; g.stroke();
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(s.text, w / 2 + 2, 63); g.fillStyle = '#ecca84'; g.fillText(s.text, w / 2, 61);
  }
  return (signSprites[key] = { c, w, h: 120 });
}
// Prepare the big pictures. One per frame, so the menu does not stop.
let bakeQueue = [];
function startBake() {
  const want = Math.min(quality.bake, Math.max(0.7, Math.round(view.scale * dpr * 10) / 10));
  if (ground.scale && Math.abs(want - ground.scale) < 0.16) return;
  ground.scale = want;
  bakeQueue = [];
  const near = Math.floor(cam.x / CHUNK);
  const order = [...Array(CHUNKS).keys()].sort((a, b) => Math.abs(a - near) - Math.abs(b - near));
  for (const i of order) bakeQueue.push(() => { ground.tiles[i] = bakeGround(i); });
  for (const b of [...BLOCKS, ...decor.towersBg]) bakeQueue.push(() => { ground.roofs[b.i] = bakeRoof(b); });
}
function bakeStep(n) { while (n-- > 0 && bakeQueue.length) bakeQueue.shift()(); }

function resize() {
  const r = { width: window.innerWidth, height: window.innerHeight };
  dpr = Math.min(quality.dpr, window.devicePixelRatio || 1);
  view.cw = Math.max(1, r.width); view.ch = Math.max(1, r.height);
  canvas.width = Math.round(view.cw * dpr); canvas.height = Math.round(view.ch * dpr);
  zoomView();
  const mr = mm.getBoundingClientRect(), md = Math.min(2, window.devicePixelRatio || 1);
  if (mr.width) { mm.width = Math.round(mr.width * md); mm.height = Math.round(mr.height * md); }
  startBake();
}
const lowScreen = matchMedia('(pointer: coarse) and (max-height: 560px)');          // a phone on its side: the camera is closer, or the heroes are too small
function zoomView() {
  view.scale = Math.min(view.ch / (lowScreen.matches ? PHONE_VIEW_H : VIEW_H), view.cw / 1150) * cam.zoom * (1 + (reducedMotion ? 0 : cam.punch));
  view.w = view.cw / view.scale; view.h = view.ch / view.scale;
}

/* =====================================================================
   Every frame
   ===================================================================== */
let power = 1;        // electricity of the city: 1 is normal, 0 is a blackout
function updatePower(dt) {
  const want = isBlackout() && !state.over ? 0 : 1;
  power += clamp(want - power, -dt * 1.6, dt * 0.9);
}
const flick = () => (power >= 1 ? 1 : power <= 0 ? 0 : Math.max(0, power + (Math.random() - 0.5) * 0.7 * (reducedMotion ? 0 : 1)));

function drawGround(x0, x1) {
  const S = ground.scale;
  ctx.fillStyle = '#29241f'; ctx.fillRect(x0, -200, x1 - x0, WORLD_H + 400);
  for (let i = Math.max(0, Math.floor(x0 / CHUNK)); i <= Math.min(CHUNKS - 1, Math.floor(x1 / CHUNK)); i++) {
    const t = ground.tiles[i];
    if (t) ctx.drawImage(t, i * CHUNK, -GROUND_PAD, t.width / S + 0.6, t.height / S);
  }
  // moving water
  if (x0 < MID_X + 140 && x1 > MID_X - 140) {
    const t = clock();
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const y = ((i * 171 + t * (46 + (i % 5) * 16)) % (WORLD_H + 160)) - 80;
      if (LANES.some(l => y > laneY(MID_X, l) - 150 && y < laneY(MID_X, l) + 110) || BOSS_PITS.some(q => Math.abs(y - q.y) < 120)) continue;
      const k = ((i * 37) % 100) / 100, x = lerp(canalL(y) + 14, canalR(y) - 14, k), l = 26 + (i * 13) % 50;
      ctx.strokeStyle = `rgba(150,214,184,${0.06 + (i % 4) * 0.045})`; ctx.lineWidth = 2 + (i % 3) * 1.6;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 7 * Math.sin(y / 60 + i), y + l / 2, lerp(canalL(y + l) + 14, canalR(y + l) - 14, k), y + l); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

let lightCanvas = null, lctx = null;
function drawLight() {
  if (!quality.light) return;
  const D = 6, w = Math.ceil(view.cw / D), h = Math.ceil(view.ch / D);
  if (!lightCanvas || lightCanvas.width !== w || lightCanvas.height !== h) { lightCanvas = makeCanvas(w, h); lctx = lightCanvas.getContext('2d', { alpha: false }); }
  if (!ground.light) ground.light = bakeLight();
  const g = lctx, k = view.scale / D, ox = w / 2 - cam.x * k, oy = h / 2 - cam.y * k, p = flick();
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  const sky = storm.flash * storm.flash * 120;
  const red = redMoon;          // the blood moon colors everything (see forest.js)
  g.fillStyle = `rgb(${Math.round(lerp(38, 88, p) + sky + 62 * red)},${Math.round(lerp(46, 96, p) * (1 - 0.42 * red) + sky)},${Math.round(lerp(54, 112, p) * (1 - 0.48 * red) + sky * 1.1)})`; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.12 + 0.88 * p;
  g.drawImage(ground.light, ox, oy, WORLD_W * k, WORLD_H * k);
  const spot = (x, y, r, color, a) => {
    const X = ox + x * k, Y = oy + y * k, r2 = r * k;
    if (X < -r2 || X > w + r2 || Y < -r2 || Y > h + r2) return;
    g.globalAlpha = clamp(a, 0, 1); g.drawImage(glowSprite(color), X - r2, Y - r2, r2 * 2, r2 * 2);
  };
  for (const u of state.units) {
    if (!u.alive || (u.hidden && u.team === DUSK && state.player)) continue;
    const t = TEAM[u.team];
    if (u.kind === 'hero') { spot(u.x, u.y, 220, '#fff1d8', 0.72); spot(u.x, u.y, 300, u.look.accent, 0.22); }
    else if (u.kind === 'tower') spot(u.x, u.y, 340, t.main, (0.25 + 0.6 * p) * (u.swing > 0 ? 1.2 : 1));
    else if (u.kind === 'beacon') { spot(u.x, u.y, 560, t.main, 0.8); spot(u.x, u.y, 240, '#ffffff', 0.35); }
    else if (u.kind === 'twin') spot(u.x, u.y, 200, t.main, 0.5);
    else if (u.r > 40) { spot(u.x, u.y, 330, t.main, 0.8); spot(u.x, u.y, 170, '#ffffff', 0.7); }
    else { spot(u.x, u.y, 92, '#ffffff', 0.62); spot(u.x, u.y, 130, t.main, 0.42); }
  }
  for (const q of state.projectiles) spot(q.x, q.y, q.big ? 220 : q.radius > 60 ? 330 : 150, q.color, 0.8);
  for (const a of state.aoes) spot(a.x, a.y, a.r * 1.5, `rgb(${a.color})`, 0.3 + 0.5 * a.t / a.delay);
  extraLights(spot);
  for (const l of state.lasers) spot(l.x, l.y, 520, '#ffd23d', l.t > 0 ? 1 : 0.4);
  for (const s of state.powers) if (s.type) spot(s.x, s.y, 180, POWERS[s.type].color, 0.8);
  for (const f of state.fx) if (f.type === 'flash') spot(f.x, f.y, f.r * 1.7, f.color, 1 - f.t / f.life);
  g.globalAlpha = 1;
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lightCanvas, cam.x - view.w / 2, cam.y - view.h / 2, view.w * (w * D / view.cw), view.h * (h * D / view.ch));
  ctx.restore();
}

// The candles on both sides of the road. The flames jump a little with the music, and all go out in a blackout.
function drawCandles(x0, x1) {
  const t = clock(), b = beat() * (0.35 + 0.65 * cityHeat), p = flick();
  for (const c of decor.candles) {
    if (c.x < x0 || c.x > x1) continue;
    const col = TEAM[c.team].main;
    for (let i = 0; i < c.n; i++) {
      const x = c.x + (i - (c.n - 1) / 2) * 8, y = c.y - (i % 2) * 4, z = 9 + (i * 5 + c.seed) % 7, X = px(x, z), Y = py(y, z) - z * 0.5;
      line(x, y, X, Y, '#d9cba6', 4.4); line(x - 1, y, X - 1, Y, '#fff4d8', 1.4);
      if (p < 0.15) continue;
      const f = (1 + Math.sin(t * 11 + c.seed + i * 2) * 0.16 + Math.sin(t * 27 + c.seed * 3) * 0.1 + b * 0.5) * p, sway = Math.sin(t * 3.1 + c.seed) * 1.6;
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(X + sway, Y - 13 * f); ctx.quadraticCurveTo(X + 5, Y - 3, X, Y + 1); ctx.quadraticCurveTo(X - 5, Y - 3, X + sway, Y - 13 * f); ctx.fill(); disc(X, Y - 3, 1.8, '#fffbe8');
    }
    glow(c.x, c.y - 10, 30 + c.n * 6 + 16 * b, col, (0.34 + 0.14 * Math.sin(t * 9 + c.seed) + 0.25 * b) * p);
  }
}
/* ---------- buildings with height ---------- */
const LIT = ['#ffc976', '#ffb35a', '#ffe2a6', '#a8e0b0'], BRICK = ['#4a2c22', '#3f3228', '#523626', '#38302a', '#45302c'];
function drawBuilding(b, dim) {
  const k = up(b.z), rx = px(b.x, b.z), ry = py(b.y, b.z), rw = b.w * k, rh = b.h * k, p = flick(), brick = BRICK[b.i % BRICK.length];
  const wall = (ax, ay, bx, by, shade, seed) => {       // one side, from the ground edge to the roof edge
    const X0 = px(ax, b.z), Y0 = py(ay, b.z), X1 = px(bx, b.z), Y1 = py(by, b.z);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(X1, Y1); ctx.lineTo(X0, Y0); ctx.closePath();
    ctx.fillStyle = shade; ctx.fill();
    const len = Math.hypot(bx - ax, by - ay), cols = Math.max(2, Math.round(len / 30)), floors = Math.max(2, Math.round(b.z / 32)), depth = Math.hypot(X0 - ax, Y0 - ay) + Math.hypot(X1 - bx, Y1 - by);
    if (depth < 16) return;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(214,190,146,.2)'; ctx.lineWidth = 1.6; ctx.beginPath();       // stone lines between the floors
    for (const q of [0.18, 0.86, 0.95]) { const z = q * b.z; ctx.moveTo(px(ax, z), py(ay, z)); ctx.lineTo(px(bx, z), py(by, z)); } ctx.stroke();
    ctx.lineWidth = Math.max(1.4, depth / 2 / floors * 0.5);
    for (let c = -1; c < LIT.length; c++) {              // -1: dark windows
      ctx.strokeStyle = c < 0 ? '#0f0b09' : LIT[c]; ctx.globalAlpha = c < 0 ? 0.7 : (0.1 + 0.68 * p) * (dim || 1); ctx.beginPath();
      for (let f = 0; f < floors; f++) {
        const z = (f + 0.6) / floors * b.z, x0 = px(ax, z), y0 = py(ay, z), x1 = px(bx, z), y1 = py(by, z);
        for (let i = 0; i < cols; i++) {
          const n = (Math.imul(seed + f * 131 + i * 977, 2654435761) >>> 24), on = n < 66 ? (n < 4 ? 3 : n % 3) : -1;
          if (on !== c) continue;
          const q0 = (i + 0.3) / cols, q1 = (i + 0.7) / cols;
          ctx.moveTo(lerp(x0, x1, q0), lerp(y0, y1, q0)); ctx.lineTo(lerp(x0, x1, q1), lerp(y0, y1, q1));
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  const x1 = b.x + b.w, y1 = b.y + b.h, s = b.i * 7919;
  if (cam.y < b.y) wall(b.x, b.y, x1, b.y, mix(brick, '#000000', 0.3), s + 1);
  if (cam.y > y1) wall(b.x, y1, x1, y1, mix(brick, '#000000', 0.12), s + 2);
  if (cam.x < b.x) wall(b.x, b.y, b.x, y1, mix(brick, '#000000', 0.45), s + 3);
  if (cam.x > x1) wall(x1, b.y, x1, y1, mix(brick, '#000000', 0.45), s + 4);
  const roof = ground.roofs[b.i];
  if (roof) ctx.drawImage(roof, rx, ry, rw, rh); else { ctx.fillStyle = '#2a2521'; ctx.fillRect(rx, ry, rw, rh); }
  ctx.fillStyle = `rgba(12,12,16,${0.34 + 0.32 * (1 - p)})`; ctx.fillRect(rx, ry, rw, rh);          // the moon is weak up here
  if (b.z > 330) {              // the highest houses get smaller in steps
    for (let i = 1; i < 4; i++) { const e = 0.13 * i, z = b.z + i * 46, X = px(b.x + b.w * e, z), Y = py(b.y + b.h * e, z), q = up(z), W = b.w * (1 - 2 * e) * q, H = b.h * (1 - 2 * e) * q; ctx.fillStyle = mix(brick, '#0a0705', 0.55); ctx.fillRect(X - 4, Y - 4, W + 8, H + 8); ctx.fillStyle = mix(brick, '#0a0705', 0.3 - i * 0.06); ctx.fillRect(X, Y, W, H); ctx.strokeStyle = 'rgba(206,170,98,.5)'; ctx.lineWidth = 2; ctx.strokeRect(X + 5, Y + 5, W - 10, H - 10); }
  } else if (b.i % 2) {         // smoke from a chimney
    const mx = b.x + b.w * 0.8, my = b.y + b.h * 0.25, t = clock(); for (let i = 0; i < 4; i++) { const q = (t * 0.16 + i / 4 + b.i * 0.13) % 1, z = b.z + 20 + q * 150; puff(px(mx, z) + q * 34, py(my, z) - q * 22, 14 + 40 * q, 0.3 * (1 - q) * Math.min(1, q * 6), false); }
  }
}
function drawBuildings(x0, x1) {
  const near = b => (b.x + b.w) > x0 - 200 && b.x < x1 + 200;
  const far = b => Math.max(Math.abs(b.x + b.w / 2 - cam.x) - b.w / 2, 0) + Math.max(Math.abs(b.y + b.h / 2 - cam.y) - b.h / 2, 0);
  const list = BLOCKS.filter(near);
  if (cam.y - view.h / 2 < BAND_TOP + 10) list.push(...decor.towersBg.filter(b => b.y < LANE_MID_Y && near(b)));
  if (cam.y + view.h / 2 > BAND_BOTTOM - 10) list.push(...decor.towersBg.filter(b => b.y > LANE_MID_Y && near(b)));
  list.sort((a, b) => far(b) - far(a));
  for (const b of list) drawBuilding(b);
  const t = clock(), pulse = beat();
  for (const s of decor.signs) {
    const X = px(s.x, s.z), Y = py(s.y, s.z);
    if (X < x0 - 200 || X > x1 + 200 || Y < cam.y - view.h / 2 - 80 || Y > cam.y + view.h / 2 + 80) continue;
    let a = flick(), see = 1;
    if (s.flicker && !reducedMotion) { const n = Math.sin(t * 1.7 + s.seed) + Math.sin(t * 13 + s.seed * 3); if (n > 1.2) a *= 0.25; }
    const q = signSprite(s), k = Math.min(s.size / 46, (s.max || 1e9) / q.w) * up(s.z), w = q.w * k, h = q.h * k;
    // a sign over your hero gets glassy, so you always see yourself
    const me = state.mode === 'play' && state.player; if (me && Math.abs(me.x - X) < w / 2 + 40 && Math.abs(me.y - Y) < h / 2 + 40) { a *= 0.3; see = 0.25; }
    ctx.globalAlpha = (0.25 + 0.75 * a) * see; ctx.drawImage(q.c, X - w / 2, Y - h / 2, w, h); ctx.globalAlpha = 1;
    glow(X, Y, w * 0.7, s.style ? BULB : s.color, (s.style === 2 ? 0.08 : 0.13 + 0.12 * pulse) * a, 0.6);
  }
}
// Old iron street lamps with a round glass.
function drawLamps(x0, x1) {
  const p = flick(), t = clock();
  for (const l of decor.lamps) {
    if (l.x < x0 || l.x > x1) continue;
    const z = 130, hx = l.x, hy = l.y - l.side * 36, X = px(hx, z), Y = py(hy, z);
    disc(l.x, l.y, 11, '#0e0b09'); ctx.strokeStyle = '#8c7444'; ctx.lineWidth = 2; circle(l.x, l.y, 11); ctx.stroke(); circle(l.x, l.y, 6); ctx.stroke();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; for (const [c, w] of [['#0e0b09', 8], ['#4a3f33', 4]]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(px(l.x, z), py(l.y, z)); ctx.quadraticCurveTo(px(l.x, z + 34), py(l.y, z + 34), px(hx, z + 10), py(hy, z + 10)); ctx.stroke(); }
    disc(X, Y, 13, '#0e0b09'); disc(X, Y, 10.5, p > 0.4 ? '#fff0c8' : '#4a3f33'); ctx.strokeStyle = '#a5864a'; ctx.lineWidth = 2; circle(X, Y, 12.5); ctx.stroke();
    glow(X, Y, 74, l.color, 0.62 * p); glow(X, Y, 26, '#fff4d8', 0.6 * p);
    // moths love the light
    if (p > 0.5) for (let i = 0; i < 2; i++) { const a = t * (2.2 + i) + l.seed * 40 + i * 3, d = 17 + 7 * Math.sin(t * 3.3 + i * 2 + l.seed * 9); disc(X + Math.cos(a) * d, Y + Math.sin(a * 1.3) * d, 1.7, '#e8dcc0'); }
  }
}
/* ---------- weather and traffic ---------- */
function puff(x, y, r, a, light) {
  ctx.globalAlpha = a; ctx.drawImage(glowSprite(light ? '#c4ccc2' : '#817869'), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1;
}
function drawSteam(x0, x1) {
  const t = clock();
  for (const z of STEAM) {
    if (z.x < x0 - 160 || z.x > x1 + 160) continue;
    const mine = state.player && state.player.zone && state.player.zone.x === z.x;
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + Math.sin(t * 0.22 + i) * 0.5, d = z.r * (0.12 + 0.62 * ((i * 0.37) % 1)), r = z.r * (0.62 + 0.14 * Math.sin(t * 0.7 + i * 1.7));
      puff(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d * 0.85, r, mine ? 0.13 : 0.27, i % 2);
    }
    ctx.strokeStyle = `rgba(236,228,209,${mine ? 0.35 : 0.16})`; ctx.lineWidth = 2; ctx.setLineDash([6, 14]); circle(z.x, z.y, z.r); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const v of decor.vents) {
    if (v.x < x0 - 60 || v.x > x1 + 60) continue;
    for (let i = 0; i < 4; i++) { const k = (t * 0.34 + v.phase + i / 4) % 1; puff(v.x + Math.sin(k * 5 + v.phase) * 14, v.y - k * 90, 18 + 46 * k, 0.26 * (1 - k), true); }
  }
}
// Low fog that moves slowly over the streets. It is thicker near the canal.
function drawFog(x0, x1) {
  if (!quality.light) return;
  const t = clock();
  for (let i = 0; i < 26; i++) {
    const river = i > 20, L = WORLD_W + 1200, x = river ? MID_X + Math.sin(i * 2.7 + t * 0.07) * 260 : (((i * 1733 + t * (9 + i % 4 * 4)) % L) + L) % L - 600, y = river ? ((i * 397 + t * 16) % (WORLD_H + 400)) - 200 : BAND_TOP + ((i * 613) % (BAND_BOTTOM - BAND_TOP)), r = 230 + (i * 47) % 150;
    if (x < x0 - r || x > x1 + r || y < cam.y - view.h / 2 - r || y > cam.y + view.h / 2 + r) continue;
    ctx.globalAlpha = (river ? 0.13 : 0.085) + 0.03 * Math.sin(t * 0.4 + i); ctx.drawImage(glowSprite(river ? '#8fc4a6' : '#a9aca6'), x - r * 1.5, y - r * 0.7, r * 3, r * 1.4);
  }
  ctx.globalAlpha = 1;
}
// Crows over the roofs, and one airship that is always late.
function drawTraffic(x0, x1) {
  const t = clock(), L = WORLD_W + 1600;
  for (const f of decor.flocks) {
    const gx = (((f.phase + t * f.speed) % L) + L) % L - 800, R = seeded(f.seed), dir = Math.sign(f.speed);
    for (let i = 0; i < f.n; i++) {
      const ox = -dir * i * 34 + R() * 26, oy = (i % 2 ? 1 : -1) * i * 17 + R() * 22, flap = Math.sin(t * (7 + R() * 3) + i * 1.7), X = px(gx + ox, f.z), Y = py(f.y + oy, f.z) + Math.sin(t * 1.3 + i) * 5;
      if (X < x0 - 40 || X > x1 + 40) continue;
      ctx.save(); ctx.translate(X, Y); ctx.scale(dir * 1.2, 1.2); const w = 15 + flap * 5;
      for (const [q, c] of [[1.12, 'rgba(176,186,186,.3)'], [1, '#0b0908']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(10 * q, 0); ctx.quadraticCurveTo(3, -4, 2, -w * q); ctx.lineTo(-3, -w * 0.9 * q); ctx.quadraticCurveTo(-3, -4, -12 * q, -3); ctx.lineTo(-12 * q, 3); ctx.quadraticCurveTo(-3, 4, -3, w * 0.9 * q); ctx.lineTo(2, w * q); ctx.quadraticCurveTo(3, 4, 10 * q, 0); ctx.fill(); }
      ctx.restore();
    }
  }
  const z = 430, gx = ((t * 34 + 2600) % (WORLD_W + 2400)) - 1200, X = px(gx, z), Y = py(BAND_TOP - 40, z), l = 250;
  if (X < x0 - l * 1.4 || X > x1 + l * 1.4 || Y < cam.y - view.h / 2 - 120) return;
  ctx.save(); ctx.translate(X, Y); ctx.lineJoin = 'round';
  for (const s of [-1, 0, 1]) shape([-l * 0.72, s * 14, -l * 1.04, s * 62, -l * 1.14, s * 62, -l * 0.98, s * 6], '#6a231c', INK, 3);
  const g = ctx.createLinearGradient(0, -66, 0, 66); g.addColorStop(0, '#a39a88'); g.addColorStop(0.45, '#6d6557'); g.addColorStop(1, '#2a251f'); oval(0, 0, l + 3, 65, INK); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, l, 62, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(16,11,7,.45)'; ctx.lineWidth = 2; for (const k of [0.3, 0.62, 0.9]) { ctx.beginPath(); ctx.ellipse(0, 0, l, 62 * k, 0, 0, TAU); ctx.stroke(); }
  ctx.font = `400 40px ${FONT_SIGN}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffdf9a'; ctx.fillText('SLEEP TIGHT', 0, 3);
  ctx.restore(); glow(X + l * 0.96, Y, 60, BULB, 0.7); if (Math.sin(t * 3) > 0) glow(X - l * 1.08, Y, 34, '#ff4a2e', 0.9);
}
// Something old lives in the canal. You can see its bones through the water.
function drawSerpent(x0, x1) {
  if (x0 > MID_X + 420 || x1 < MID_X - 420 || !quality.light) return;
  const t = clock() * 0.13, z = 40, n = 26, pts = [], p = 0.55 + 0.45 * flick();
  const at = u => ({ x: MID_X + Math.sin(u * 2.1) * 90, y: LANE_MID_Y + Math.sin(u) * 1150 });
  for (let i = 0; i < n; i++) { const a = at(t - i * 0.021), w = Math.sin(clock() * 1.9 - i * 0.42) * i * 1.15, b = at(t - i * 0.021 - 0.01), an = Math.atan2(a.y - b.y, a.x - b.x); pts.push({ x: px(a.x - Math.sin(an) * w, z), y: py(a.y + Math.cos(an) * w, z), an }); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.34 * p;
  ctx.strokeStyle = '#4fa883'; ctx.lineWidth = 30; ctx.beginPath(); for (const q of pts) ctx.lineTo(q.x, q.y); ctx.globalAlpha = 0.1 * p; ctx.stroke(); ctx.globalAlpha = 0.42 * p; ctx.strokeStyle = '#b8ecc9'; ctx.lineWidth = 4; ctx.stroke();
  ctx.lineWidth = 2.4; ctx.beginPath();
  for (let i = 2; i < n - 2; i++) { const q = pts[i], w = (i < 8 ? 12 + i * 3 : 38 - (i - 8) * 1.9); for (const s of [-1, 1]) { const a = q.an + s * 1.9; ctx.moveTo(q.x, q.y); ctx.quadraticCurveTo(q.x + Math.cos(q.an + s * 1.3) * w * 0.7, q.y + Math.sin(q.an + s * 1.3) * w * 0.7, q.x + Math.cos(a) * w, q.y + Math.sin(a) * w); } } ctx.stroke();
  const h = pts[0]; ctx.translate(h.x, h.y); ctx.rotate(h.an); ctx.fillStyle = 'rgba(184,236,201,.6)'; ctx.beginPath(); ctx.moveTo(44, -4); ctx.lineTo(16, -15); ctx.lineTo(-10, -17); ctx.lineTo(-16, 0); ctx.lineTo(-10, 17); ctx.lineTo(16, 15); ctx.lineTo(44, 4); ctx.lineTo(26, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore(); for (const s of [-1, 1]) glow(h.x + Math.cos(h.an + s * 1.1) * 12, h.y + Math.sin(h.an + s * 1.1) * 12, 16, '#d8ffc4', 0.7 * p);
}
const drops = Array.from({ length: 170 }, (_, i) => ({ x: Math.random(), y: Math.random(), s: 0.7 + Math.random() * 0.6, p: Math.random() }));
function drawRain() {
  if (!quality.rain || reducedMotion) return;
  const t = clock(), n = Math.floor(drops.length * quality.rain), left = cam.x - view.w / 2 - 60, topY = cam.y - view.h / 2 - 60, w = view.w + 120, h = view.h + 120;
  ctx.strokeStyle = 'rgba(205,214,214,.26)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.beginPath();
  const rings = [];
  for (let i = 0; i < n; i++) {
    const d = drops[i], run = t * d.s * 1.5 + d.p, k = run % 1, cyc = Math.floor(run);
    // each drop has its own place on the ground, and falls to it from above
    const gx = left + (((d.x + cyc * 0.377) * w - left) % w + w) % w, gy = topY + (((d.y + cyc * 0.619) * h - topY) % h + h) % h;
    if (k < 0.72) { const z = (1 - k / 0.72) * 620, z2 = z + 90; ctx.moveTo(px(gx, z) + z * 0.12, py(gy, z)); ctx.lineTo(px(gx, z2) + z2 * 0.12, py(gy, z2)); }
    else rings.push(gx, gy, (k - 0.72) / 0.28);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(236,228,209,.4)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < rings.length; i += 3) { ctx.globalAlpha = 1 - rings[i + 2]; ctx.beginPath(); ctx.ellipse(rings[i], rings[i + 1], 3 + 11 * rings[i + 2], (3 + 11 * rings[i + 2]) * 0.7, 0, 0, TAU); ctx.stroke(); }
  ctx.globalAlpha = 1;
}

/* =====================================================================
   Minimap and camera
   ===================================================================== */
let parkMap = null;
function drawMinimap() {
  const w = mm.width, h = mm.height, m = mctx, D = Math.min(2, window.devicePixelRatio || 1);
  if (!w) return;
  const kx = w / WORLD_W, y0 = BAND_TOP - 40, ky = h / (BAND_BOTTOM + 40 - y0), Y = y => (y - y0) * ky, t = clock();
  m.setTransform(1, 0, 0, 1, 0, 0); m.globalAlpha = 1;
  m.fillStyle = '#15120e'; m.fillRect(0, 0, w, h);
  if (!parkMap || parkMap.width !== w || parkMap.height !== h) { parkMap = makeCanvas(w, h); drawParkMap(parkMap.getContext('2d'), kx, ky, Y); }          // the forest does not move: one picture
  m.drawImage(parkMap, 0, 0);
  m.fillStyle = '#2c5648'; m.fillRect((MID_X - 90) * kx, 0, 180 * kx, h);
  m.strokeStyle = '#5b4f45'; m.lineWidth = 200 * ky; m.lineCap = 'butt'; m.lineJoin = 'round';
  for (const l of LANES) { m.beginPath(); for (let x = l === 1 ? 0 : BEACON_X; x <= WORLD_W - (l === 1 ? 0 : BEACON_X); x += 100) m.lineTo(x * kx, Y(laneY(x, l))); m.stroke(); }
  m.fillStyle = '#443a33'; for (const b of BLOCKS) m.fillRect(b.x * kx, Y(b.y), b.w * kx, b.h * ky);
  m.fillStyle = 'rgba(236,228,209,.28)'; for (const s of STEAM) { m.beginPath(); m.arc(s.x * kx, Y(s.y), 80 * kx, 0, TAU); m.fill(); }
  const dot = (x, y, r, color) => { m.fillStyle = color; m.beginPath(); m.arc(x * kx, Y(y), r * D, 0, TAU); m.fill(); };
  for (const c of state.camps) if (c.units.some(u => u.alive)) { m.strokeStyle = TEAM[ROGUE].main; m.lineWidth = 1.5 * D; const s = 3 * D; m.strokeRect(c.x * kx - s, Y(c.y) - s, s * 2, s * 2); }
  for (const s of state.powers) if (s.type) { const r = (POWERS[s.type].small ? 1.6 : 3 + Math.sin(t * 5) * 0.8) * D; m.fillStyle = POWERS[s.type].color; m.beginPath(); m.moveTo(s.x * kx, Y(s.y) - r); m.lineTo(s.x * kx + r, Y(s.y)); m.lineTo(s.x * kx, Y(s.y) + r); m.lineTo(s.x * kx - r, Y(s.y)); m.fill(); }
  drawParkIcons(m, kx, Y, D, t);
  if (trainSoon() && Math.sin(t * 12) > 0) { m.fillStyle = 'rgba(255,70,60,.9)'; m.fillRect((MID_X - 60) * kx, 0, 120 * kx, h); }
  if (state.boss) { dot(state.boss.x, state.boss.y, 5.5, TEAM[ROGUE].main); dot(state.boss.x, state.boss.y, 2.5, '#15120e'); }
  for (const u of state.units) {
    if (u.kind === 'hero' || u.team === ROGUE || (!u.alive && isSoft(u))) continue;
    const c = u.alive ? TEAM[u.team].main : '#5f5750';
    if (u.kind === 'beacon') { dot(u.x, u.y, 6, c); if (u.alive) dot(u.x, u.y, 2.6, '#fff'); }
    else if (u.kind === 'tower') { m.fillStyle = c; m.fillRect(u.x * kx - 3 * D, Y(u.y) - 3 * D, 6 * D, 6 * D); }
    else dot(u.x, u.y, u.type === 'warden' ? 4.5 : u.kind === 'twin' ? 3 : 1.5, u.kind === 'twin' ? '#ffffff' : c);
  }
  for (const u of state.heroes.slice().sort((a, b) => (a === state.player) - (b === state.player))) {   // draw the player last, on top of the others
    if (!u.alive || (u.hidden && u.team === DUSK && state.player)) continue;
    const me = u === state.player;
    dot(u.x, u.y, me ? 6 : 5, me ? '#fff' : '#0a0807'); dot(u.x, u.y, me ? 4 : 3.8, TEAM[u.team].main);
  }
  m.strokeStyle = 'rgba(255,255,255,.6)'; m.lineWidth = D;
  m.strokeRect((cam.x - view.w / 2) * kx, Math.max(0.5, Y(cam.y - view.h / 2)), view.w * kx, Math.min(h - 1, view.h * ky));
}

function updateCamera(dt, snap) {
  const p = state.player;
  let tx, ty, k;
  zoomView();
  if (ui.cine) { tx = ui.cine.x; ty = ui.cine.y; k = 1 - Math.exp(-dt * 3.2); }
  else if (p) {
    // look a little toward the pointer, so you see more of the place you aim at
    const lead = p.alive && !ui.paused ? 0.1 : 0, m = aimPoint();
    tx = p.x + clamp(m.x - p.x, -700, 700) * lead; ty = p.y + clamp(m.y - p.y, -450, 450) * lead; k = 1 - Math.exp(-dt * 7);
  } else {
    const a = frontCreep(DAWN), b = a && nearestEnemy(a, 1500);
    tx = a ? (b ? (a.x + b.x) / 2 : a.x) : MID_X;
    ty = laneY(tx, a ? a.lane : 1) + 40;
    k = snap ? 1 : 1 - Math.exp(-dt * 1.1);
  }
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  cam.x = view.w >= WORLD_W ? MID_X : clamp(cam.x, view.w / 2, WORLD_W - view.w / 2);
  cam.y = view.h >= WORLD_H ? WORLD_H / 2 : clamp(cam.y, view.h / 2, WORLD_H - view.h / 2);
}
