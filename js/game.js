'use strict';
/* =====================================================================
   State
   ===================================================================== */
const state = {};
let nextId = 1, matchCounter = 0;
function resetState() {
  Object.assign(state, {
    time: 0, units: [], heroes: [], projectiles: [], aoes: [], lasers: [], fx: [], texts: [], shocks: [],
    struct: [null, null], player: null, waveTimer: 3, waveNo: 0,
    camps: [], boss: null, bossAt: BOSS_FIRST, bossPit: Math.random() < 0.5 ? 0 : 1, bossWarned: false,
    powers: POWER_SPOTS.map((s, i) => ({ x: s.x, y: s.y, type: null, at: POWER_FIRST + i * POWER_AGAIN / 2 })),
    blackout: { at: BLACKOUT_FIRST, until: -1, warned: false },
    firstKill: false, flags: {},
    trails: [], decals: [], train: { at: TRAIN.first, on: false, warned: false, dir: 1, y: 0, hit: new Set() },
    flow: newFlow(), night: null, stop: 0, park: newPark(1),          // park: see park.js
    size: 1, type: 'duel', rules: MODES.duel, mode: 'demo', over: false, winner: null, shake: 0, hurt: 0, slow: 0, matchId: ++matchCounter,
  });
}
const cam = { x: MID_X, y: LANE_MID_Y, zoom: 1, punch: 0, kx: 0, ky: 0 };
const view = { cw: 1, ch: 1, scale: 1, w: 1600, h: 960 };
const ui = { paused: false, hover: null, marker: null, aim: -1, amove: false, previewRange: 0, cine: null };

const isSoft = u => u.kind !== 'tower' && u.kind !== 'beacon';      // everything except buildings
const isBlackout = () => state.time < state.blackout.until;
const sees = (team, u) => u.team === team || !u.hidden;
const has = (h, item) => h.items.includes(item);
const newFlow = () => ({ v: 0, rank: 0, last: -99, chain: 0, chainAt: -99, closeAt: -99, closeCalls: 0, hitAt: 0 });     // see street.js
const isPerson = u => !!u && u.kind === 'hero' && !u.ai;            // a real player, not a bot
const nameOf = h => h.nick || h.def.name;

function baseUnit(kind, team, x, y, r) {
  return {
    id: nextId++, kind, team, x, y, r, px: x, py: y, vx: 0, vy: 0,
    hp: 1, maxHp: 1, alive: true, invulnerable: false, hidden: false, buffs: [],
    facing: team === DUSK ? Math.PI : 0, atkTimer: 0, swing: 0, target: null,
    flash: 0, moving: false, walk: Math.random() * 9, born: state.time, lastDamagedAt: -99, lastHeroDamageAt: -99, burnT: 0,
  };
}

function makeStructure(kind, team, pos, slot) {
  const s = baseUnit(kind, team, pos.x, pos.y, kind === 'beacon' ? 105 : 62);
  if (kind === 'tower') Object.assign(s, { maxHp: slot === 'inner' ? 2200 : 1800, dmg: 105, range: 480, atkCd: 1.0 });
  else Object.assign(s, { maxHp: 3400, dmg: 75, range: 480, atkCd: 1.1 });
  Object.assign(s, { slot, lane: slot[0] === 't' ? Number(slot[1]) : null, projSpeed: 950, ramp: 0, aim: s.facing });
  s.maxHp = Math.round(s.maxHp * state.rules.buildingHp);
  s.hp = s.maxHp;
  return s;
}
const structuresOf = team => { const s = state.struct[team]; return [s.t0, s.t1, s.t2, s.inner, s.beacon]; };
// A road tower guards only its own road. The last tower and the Beacon guard everything around them.
const guards = (s, pos) => s.lane === null || Math.abs(pos.y - laneY(pos.x, s.lane)) < LANE_GAP / 2;
// When one road tower falls, the last tower can be hurt. When the last tower falls, the Beacon can be hurt.
function refreshInvulnerable() {
  for (const s of state.struct) {
    s.inner.invulnerable = s.t0.alive && s.t1.alive && s.t2.alive;
    s.beacon.invulnerable = s.inner.alive;
  }
  if (state.night) for (const s of structuresOf(DUSK)) s.invulnerable = true;   // the Night Shift is only about your own Beacon
}

const placesIn = type => MODES[type].crew || MODES[type].size;      // how many people can play this match type together

// Each hero of a team has its own place at home, so teammates do not stand on each other.
function homeSpot(team, slot) {
  const f = FOUNTAIN[team];
  return { x: f.x, y: f.y + [0, -95, 95, -190, 190][slot] };
}

// The memory of a bot. lane: the road it works on now, see pickLane in bots.js.
function makeAi(cfg, slot) {
  return { cfg, timer: rand(0, 0.3), retreat: false, fighting: false, lane: [1, 0, 2, 0, 2][slot], laneAt: 0, laneOffset: rand(-60, 60), dodge: null, camp: null };
}
function makeHero(defId, team, aiCfg, slot = 0, opts = {}) {
  const def = HEROES[defId], f = homeSpot(team, slot);
  const h = baseUnit('hero', team, f.x, f.y, def.base.r);
  Object.assign(h, {
    def, slot, level: 1, xp: 0, gold: state.rules.startGold || START_GOLD, items: [], cds: [0, 0, 0, 0], mana: 0, maxMana: 1,
    gadget: opts.gadget || def.gadget, gadgetCd: 0, stims: STIM.charges, stimCd: 0, look: Object.assign({}, def.look, opts.look),
    moveTarget: null, attackTarget: null, autoTarget: false, amove: null, dash: null, recall: null, nav: null,
    respawn: 0, kills: 0, deaths: 0, assists: 0, lastHits: 0, lastHitHeroAt: -99, lastLoudAt: -99, zone: null,
    streak: 0, multi: 0, multiAt: -99, killTimes: [], mark: null, arc: 0, platesReady: true, secondAt: -999, staticT: 0,
    tape: { f: [], e: [] }, twins: [], twinCd: 0, twinUsed: 0, swaps: 0,          // see twin.js
    mods: [], modPicks: 0, offer: null, flow: newFlow(), boomN: 0, backupAt: -999, trailAt: null, scale: 1,       // see street.js
    casts: 0, steer: null, wish: null, shotAt: -9, gone: false,       // wish: the next basic attack of a real player
    arts: [], souls: 0, artAt: {}, wares: {}, orbit: 0,               // artifacts, and when the black market sells each thing again (see park.js)
    sum: { hero: 0, build: 0, heal: 0, taken: 0, earned: 0, twin: 0 },
    hitBy: new Map(),   // enemy hero -> time of their last damage to this hero
    nick: opts.nick || '', guest: opts.guest || null, pointer: null,   // for real players: name, and the connection of a friend (see net.js)
    ai: aiCfg ? makeAi(aiCfg, slot) : null,
  });
  recomputeStats(h);
  for (let i = 1; i < (opts.level || state.rules.level || 1); i++) levelUp(h, true);
  h.hp = h.maxHp; h.mana = h.maxMana;
  return h;
}

function recomputeStats(h) {
  const b = h.def.base, L = h.level - 1;
  let hp = b.hp + b.hpL * L, mana = b.mana + b.manaL * L, dmg = b.dmg + b.dmgL * L, speed = b.speed;
  let as = 0, sp = 0, armor = 1, leech = 0, crit = 0, critMul = 1.75, cdr = 0, ultCdr = 0, manaRegen = 3 + 0.25 * L, hpRegen = 2 + 0.3 * L;
  for (const s of [...h.items.map(id => ITEMS[id].stats), ...h.arts.map(id => ARTIFACTS[id].stats || {})]) {
    hp += s.hp || 0; mana += s.mana || 0; dmg += s.dmg || 0; speed += s.speed || 0;
    as += s.as || 0; sp += s.sp || 0; leech += s.leech || 0; crit += s.crit || 0; critMul += s.critMul || 0;
    cdr = Math.max(cdr, s.cdr || 0); ultCdr = Math.max(ultCdr, s.ultCdr || 0);
    manaRegen += s.manaRegen || 0; hpRegen += s.hpRegen || 0;
    if (s.armor) armor *= 1 - s.armor;
  }
  if (art(h, 'skull')) { dmg += h.souls; sp += h.souls * 0.005; }
  if (art(h, 'watch')) cdr = 1 - (1 - cdr) * 0.85;
  if (mod(h, 'giant')) hp *= 1.2;
  if (mod(h, 'glass')) hp *= 0.88;
  h.scale = mod(h, 'giant') ? 1.28 : 1; h.r = b.r * (mod(h, 'giant') ? 1.16 : 1);
  const gainHp = hp - h.maxHp, gainMana = mana - h.maxMana;
  h.maxHp = hp; h.maxMana = mana;
  if (h.alive && gainHp > 0) h.hp = Math.min(hp, h.hp + gainHp);
  if (h.alive && gainMana > 0) h.mana = Math.min(mana, h.mana + gainMana);
  h.hp = Math.min(h.hp, hp); h.mana = Math.min(h.mana, mana);
  Object.assign(h, {
    dmg, speed, asBonus: as, spellPower: sp, armorMul: armor, leech, crit, critMul, cdr, ultCdr, manaRegen, hpRegen,
    range: b.range + (mod(h, 'giant') ? 35 : 0), atkCd: b.atkCd, projSpeed: b.projSpeed,
  });
}

/* =====================================================================
   Walls and finding a way around them
   ===================================================================== */
// True if a straight walk from a to b touches a wall. pad: half of the walker's width.
function wallBetween(ax, ay, bx, by, pad) {
  for (const b of BLOCKS) {
    const x0 = b.x - pad, x1 = b.x + b.w + pad, y0 = b.y - pad, y1 = b.y + b.h + pad;
    if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) continue;
    let t0 = 0, t1 = 1, ok = true;
    const dx = bx - ax, dy = by - ay;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; }
      else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (ok && t1 - t0 > 1e-6) return true;
  }
  // round walls: how close does the way come to the middle?
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy, lo = Math.min(ax, bx), hi = Math.max(ax, bx), top = Math.min(ay, by), low = Math.max(ay, by);
  for (const o of ROUNDS) {
    let r = o.r + pad;
    if (o.x - r > hi) { if (o.x - 140 > hi) break; continue; }
    if (o.x + r < lo || o.y - r > low || o.y + r < top) continue;
    const from = Math.hypot(ax - o.x, ay - o.y); if (from < r) r = Math.max(o.r * 0.6, from - 0.5);          // already very close: only a way deeper into the tree is blocked
    const k = len2 ? clamp(((o.x - ax) * dx + (o.y - ay) * dy) / len2, 0, 1) : 0, ex = ax + dx * k - o.x, ey = ay + dy * k - o.y;
    if (ex * ex + ey * ey < r * r) return true;
  }
  return false;
}
function inWall(x, y, pad) {
  for (const b of BLOCKS) if (x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad) return true;
  for (const o of ROUNDS) {          // they are sorted from left to right. The biggest one has a radius of less than 100
    if (o.x < x - 100 - pad) continue;
    if (o.x > x + 100 + pad) break;
    const r = o.r + pad, dx = x - o.x, dy = y - o.y; if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}
// The closest place where somebody can stand.
function freeSpot(x, y, pad) {
  x = clamp(x, 40, WORLD_W - 40); y = clamp(y, BAND_TOP, BAND_BOTTOM);
  if (!inWall(x, y, pad)) return { x, y };
  // out of a tree: straight away from its middle. Two or three times, because trees stand close together
  let qx = x, qy = y;
  for (let i = 0; i < 4; i++) {
    let hit = null, deep = 0;
    for (const o of ROUNDS) { if (o.x > qx + 100 + pad) break; const d = o.r + pad - Math.hypot(qx - o.x, qy - o.y); if (d > deep) { deep = d; hit = o; } }
    if (!hit) break;
    const d = Math.hypot(qx - hit.x, qy - hit.y), ux = d > 0.5 ? (qx - hit.x) / d : 1, uy = d > 0.5 ? (qy - hit.y) / d : 0;
    qx = hit.x + ux * (hit.r + pad + 0.5); qy = hit.y + uy * (hit.r + pad + 0.5);
  }
  if ((qx !== x || qy !== y) && qx > 40 && qx < WORLD_W - 40 && qy >= BAND_TOP && qy <= BAND_BOTTOM && !inWall(qx, qy, pad)) return { x: qx, y: qy };
  let best = null, bd = Infinity;
  for (const b of BLOCKS) {
    if (!(x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad)) continue;
    for (const [nx, ny] of [[b.x - pad - 1, y], [b.x + b.w + pad + 1, y], [x, b.y - pad - 1], [x, b.y + b.h + pad + 1]]) {
      if (ny < BAND_TOP || ny > BAND_BOTTOM || inWall(nx, ny, pad)) continue;
      const d = Math.hypot(nx - x, ny - y);
      if (d < bd) { bd = d; best = { x: nx, y: ny }; }
    }
  }
  // between many trees: look around in growing circles
  for (let r = 20; !best && r < 700; r += 20) for (let i = 0; i < 20 && !best; i++) { const nx = x + Math.cos(i * TAU / 20) * r, ny = y + Math.sin(i * TAU / 20) * r; if (nx > 40 && nx < WORLD_W - 40 && ny > BAND_TOP && ny < BAND_BOTTOM && !inWall(nx, ny, pad)) best = { x: nx, y: ny }; }
  return best || { x, y: laneY(x) };
}

const CELL = 40, GRID_W = WORLD_W / CELL, GRID_H = Math.ceil(WORLD_H / CELL), WALK_PAD = 30;
const grid = new Uint8Array(GRID_W * GRID_H);
for (let gy = 0; gy < GRID_H; gy++) for (let gx = 0; gx < GRID_W; gx++) {
  const x = (gx + 0.5) * CELL, y = (gy + 0.5) * CELL;
  if (y < BAND_TOP || y > BAND_BOTTOM || inWall(x, y, WALK_PAD + 2)) grid[gy * GRID_W + gx] = 1;
}
const trailMap = new Uint8Array(GRID_W * GRID_H);          // 1: a trail of the park
for (let gy = 0; gy < GRID_H; gy++) for (let gx = 0; gx < GRID_W; gx++) if (trailDist((gx + 0.5) * CELL, (gy + 0.5) * CELL) < TRAIL_HALF + 24) trailMap[gy * GRID_W + gx] = 1;
const onTrail = (x, y) => trailMap[clamp(Math.floor(y / CELL), 0, GRID_H - 1) * GRID_W + clamp(Math.floor(x / CELL), 0, GRID_W - 1)] === 1;
const navCost = new Float32Array(GRID_W * GRID_H), navFrom = new Int32Array(GRID_W * GRID_H), navSeen = new Uint32Array(GRID_W * GRID_H);
let navRun = 0;
function freeCell(x, y) {
  const cx = clamp(Math.floor(x / CELL), 0, GRID_W - 1), cy = clamp(Math.floor(y / CELL), 0, GRID_H - 1);
  for (let r = 0; r < 6; r++) {
    let best = -1, bd = Infinity;
    for (let gy = cy - r; gy <= cy + r; gy++) for (let gx = cx - r; gx <= cx + r; gx++) {
      if (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H || grid[gy * GRID_W + gx]) continue;
      const d = Math.hypot((gx + 0.5) * CELL - x, (gy + 0.5) * CELL - y);
      if (d < bd) { bd = d; best = gy * GRID_W + gx; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
// A* search on a grid, then the way is made straight where nothing blocks it.
function findPath(ax, ay, bx, by) {
  const start = freeCell(ax, ay), goal = freeCell(bx, by);
  if (start < 0 || goal < 0) return [{ x: bx, y: by }];
  const run = ++navRun, gx1 = goal % GRID_W, gy1 = (goal / GRID_W) | 0;
  const heap = [[0, start]];
  const push = (f, c) => { let i = heap.length; heap.push([f, c]); while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= f) break; heap[i] = heap[p]; i = p; } heap[i] = [f, c]; };
  const pop = () => {
    const out = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; }
      heap[i] = last;
    }
    return out[1];
  };
  navSeen[start] = run; navCost[start] = 0; navFrom[start] = -1;
  let found = start === goal;
  while (heap.length && !found) {
    const c = pop(), cx = c % GRID_W, cy = (c / GRID_W) | 0;
    if (c === goal) { found = true; break; }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H) continue;
      const n = ny * GRID_W + nx;
      if (grid[n] || (dx && dy && (grid[cy * GRID_W + nx] || grid[ny * GRID_W + cx]))) continue;
      const g = navCost[c] + (dx && dy ? 1.4142 : 1);
      if (navSeen[n] === run && navCost[n] <= g) continue;
      navSeen[n] = run; navCost[n] = g; navFrom[n] = c;
      const hx = Math.abs(nx - gx1), hy = Math.abs(ny - gy1);
      push(g + Math.max(hx, hy) + 0.4142 * Math.min(hx, hy), n);
    }
  }
  if (!found) return [{ x: bx, y: by }];
  const pts = [];
  for (let c = goal; c >= 0; c = navFrom[c]) pts.push({ x: (c % GRID_W + 0.5) * CELL, y: (((c / GRID_W) | 0) + 0.5) * CELL });
  pts.reverse();
  pts[pts.length - 1] = { x: bx, y: by };
  const out = [];
  let from = { x: ax, y: ay }, i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && wallBetween(from.x, from.y, pts[j].x, pts[j].y, WALK_PAD - 4)) j--;
    out.push(pts[j]); from = pts[j]; i = j + 1;
  }
  return out;
}
// A tower stands in the way: the place next to it where the walk should go first. null: the way is free.
function pastTower(u, tx, ty) {
  const dx = tx - u.x, dy = ty - u.y, len = Math.hypot(dx, dy);
  if (len < 1) return null;
  for (const team of [DAWN, DUSK]) for (const s of structuresOf(team)) {
    const sx = s.x - u.x, sy = s.y - u.y, R = s.r + u.r * 0.6 + 8;
    if (!s.alive || Math.abs(sx) > R + 240 || Math.abs(sy) > R + 240) continue;
    const along = (sx * dx + sy * dy) / len, side = (sx * dy - sy * dx) / len;        // side: how far the tower is from the straight line
    if (along <= 0 || along >= len || Math.abs(side) >= R) continue;
    const k = side >= 0 ? 1 : -1, spot = q => ({ x: s.x - dy / len * (R + 8) * q, y: s.y + dx / len * (R + 8) * q }), a = spot(k), b = spot(-k);
    return inWall(a.x, a.y, u.r * 0.7) ? b : a;
  }
  return null;
}
// Walks to a place and goes around walls. Returns true on arrival.
function walkTo(u, tx, ty, dt, stopDist) {
  if (!wallBetween(u.x, u.y, tx, ty, WALK_PAD - 6)) {
    const q = pastTower(u, tx, ty);
    u.nav = null;
    if (q && dist(u, { x: tx, y: ty }) > (stopDist || 0)) { stepToward(u, q.x, q.y, dt); return false; }
    return stepToward(u, tx, ty, dt, stopDist);
  }
  let n = u.nav;
  if (!n || Math.hypot(n.tx - tx, n.ty - ty) > 70 || state.time - n.at > 1.2) n = u.nav = { tx, ty, at: state.time, i: 0, path: findPath(u.x, u.y, tx, ty) };
  const p = n.path[n.i];
  if (!p) { u.nav = null; return stepToward(u, tx, ty, dt, stopDist); }
  const q = pastTower(u, p.x, p.y);
  if (stepToward(u, (q || p).x, (q || p).y, dt, 0) && !q || Math.hypot(p.x - u.x, p.y - u.y) < 12) n.i++;
  return dist(u, { x: tx, y: ty }) <= (stopDist || 0) + 2;
}

// The closest place to a click where a hero can stand.
const groundPoint = w => freeSpot(clamp(w.x, 40, WORLD_W - 40), clamp(w.y, BAND_TOP, BAND_BOTTOM), WALK_PAD);

/* =====================================================================
   Drones, camps, the Warden, power-ups, blackout
   ===================================================================== */
// Drones get stronger with time. After 13 minutes they grow fast, so a match always comes to an end.
const creepGrowth = () => { const m = state.time / 60; return 1 + 0.04 * m + Math.max(0, m - 13) * 0.12; };
// After 13 minutes buildings also lose their protection step by step.
const oldWalls = () => 1 + Math.max(0, state.time / 60 - (state.night ? 13 : state.type === 'rush' ? 7 : 10)) * 0.4;
function makeCreep(type, team, x, y, off, lane = 1) {
  const d = CREEPS[type], mult = creepGrowth(), c = baseUnit('creep', team, x, y, d.r);
  Object.assign(c, {
    type, maxHp: Math.round(d.hp * mult), dmg: d.dmg * mult, atkCd: d.atkCd, range: d.range, speed: d.speed,
    gold: d.gold, xp: d.xp, projSpeed: d.projSpeed || 0, siegeMul: d.siegeMul || 1,
    lane, laneOffset: off * 0.8, retarget: Math.random() * 0.3,
  });
  c.hp = c.maxHp;
  state.units.push(c);
  return c;
}
function spawnWave() {
  state.waveNo++;
  const minutes = state.time / 60;
  const list = [['melee', 330, -32], ['melee', 330, 32], ['ranged', 235, 0]];
  if (state.waveNo % 3 === 0) list.push(['siege', 165, 0]);
  if (minutes > 5) list.push(['melee', 350, 0]);
  if (minutes > 10) list.push(['ranged', 215, 50]);
  for (const team of [DAWN, DUSK]) for (const lane of LANES) {
    const b = state.struct[team].beacon, dir = team === DAWN ? 1 : -1;
    for (const [type, ahead, off] of list) { const x = b.x + dir * ahead; makeCreep(type, team, x, laneY(x, lane) + off, off, lane); }
  }
}

function makeNeutral(type, x, y, home) {
  const d = NEUTRALS[type], m = state.time / 60, grow = 1 + 0.07 * m;
  const u = baseUnit(type === 'boss' ? 'boss' : 'neutral', ROGUE, x, y, d.r);
  Object.assign(u, {
    type, name: d.name, maxHp: Math.round(d.hp * grow * (type === 'boss' ? state.rules.bossHp : 1)), dmg: d.dmg * grow, atkCd: d.atkCd, range: d.range, speed: d.speed,
    gold: d.gold, xp: d.xp * (1 + 0.05 * m), projSpeed: d.projSpeed || 0, home, angry: null, going: false, facing: rand(0, TAU), slamAt: 0, rocketAt: 0,
  });
  u.hp = u.maxHp;
  state.units.push(u);
  return u;
}
function updateEvents(dt) {
  const t = state.time;
  for (const c of state.camps) {
    if (c.units.some(u => u.alive)) continue;
    if (c.units.length) { c.units = []; c.at = t + c.respawn; }
    if (t < c.at) continue;
    if (state.heroes.some(h => h.alive && dist(h, c) < 260)) { c.at = t + 2; continue; }   // never on top of a hero
    c.units = CAMP_MOBS[c.type].map(([type, dx, dy]) => makeNeutral(type, c.x + dx, c.y + dy, { x: c.x + dx, y: c.y + dy }));
    for (const u of c.units) u.camp = c;
  }
  // The Warden wakes up at the canal, one time on the south side, one time on the north side.
  if (!state.boss && !state.bossWarned && t > state.bossAt - 20) { state.bossWarned = true; toast(`The Warden wakes up in 20 seconds on the ${state.bossPit === 0 ? 'south' : 'north'} side of the canal.`); }
  if (!state.boss && t >= state.bossAt) {
    const p = BOSS_PITS[state.bossPit];
    state.boss = makeNeutral('boss', p.x, p.y, { x: p.x, y: p.y });
    state.boss.slamAt = 5; state.boss.rocketAt = 9;
    fxRing(p.x, p.y, 40, 340, 0.9, TEAM[ROGUE].main, 10); shockwave(p.x, p.y, 0.8);
    announce('The Warden is awake', 'Defeat it, and it will fight for your team', 'rogue'); sfx('alarm');
  }
  for (let i = state.powers.length - 1; i >= 0; i--) {
    const s = state.powers[i];
    if (s.once && (!s.type || t > s.until)) { state.powers.splice(i, 1); continue; }     // a dropped power-up
    if (!s.type && t >= s.at) { s.type = pick(POWER_TYPES); s.born = t; fxRing(s.x, s.y, 10, 80, 0.5, POWERS[s.type].color, 6); }
    if (!s.type) continue;
    const h = state.heroes.find(o => o.alive && dist(o, s) < o.r + 34);
    if (!h) continue;
    const p = POWERS[s.type];
    p.take(h);
    fxRing(s.x, s.y, 20, 130, 0.5, p.color, 8); fxSparks(s.x, s.y, p.color, 18, 320, 5); sfxAt('power', s);
    if (!p.small) forPlayer(h, () => toast(`${p.name}: ${p.text}`, 'good'));
    s.type = null; s.at = t + POWER_AGAIN;
  }
  const b = state.blackout;
  if (!b.warned && t >= b.at - BLACKOUT_WARN) { b.warned = true; toast('The lights go out in 10 seconds. All towers will fall asleep.'); sfx('alarm'); }
  if (t >= b.at) {
    b.until = t + BLACKOUT_TIME; b.at = t + BLACKOUT_AGAIN; b.warned = false;
    announce('Blackout', `Towers sleep for ${BLACKOUT_TIME} seconds`, 'dark'); sfx('powerdown');
  }
  if (b.until > 0 && t >= b.until) { b.until = -1; toast('The lights are back. Towers are awake again.'); sfx('powerup'); }
  updateTrain(dt);
  updateTrails();
  updatePark(dt);
}

/* =====================================================================
   Combat core
   ===================================================================== */
const goldMul = h => (h.ai ? h.ai.cfg.goldMul : 1);
// A turret and a Twin work for their owner.
const actorOf = src => { while (src && src.owner) src = src.owner; return src; };
const stunned = u => u.buffs.some(b => b.stun);
const inLove = u => u.buffs.some(b => b.id === 'charm') && !u.buffs.some(b => b.stun && b.id !== 'charm');       // Ilya winked at this one
const flying = u => u.buffs.some(b => b.id === 'flight');           // Efim in the air: nothing can hit him
const inRange = (u, t, extra = 0) => dist(u, t) <= u.range + t.r + extra;
function earn(h, amount) { amount *= (state.rules.gold || 1) * (mod(h, 'spender') ? 1.2 : 1); h.gold += amount; h.sum.earned += amount; }

function addBuff(u, buff) {
  if (!u.alive) return;
  const b = Object.assign({ t: buff.dur, acc: 0 }, buff);
  if (b.slow && u.kind === 'hero' && has(u, 'sprint')) b.slow *= 0.5;
  if (u.kind === 'boss' && (b.stun || b.slow)) return;               // too big to stop
  if ((b.stun || b.slow || b.dot) && flying(u)) return;
  if (u.type === 'warden' && b.stun) b.t = b.dur *= 0.4;
  const i = u.buffs.findIndex(x => x.id === b.id);
  if (i >= 0) u.buffs[i] = b; else u.buffs.push(b);
}
function updateBuffs(u, dt) {
  for (let i = u.buffs.length - 1; i >= 0; i--) {
    const b = u.buffs[i];
    if (!b) continue;
    if (b.hot) heal(u, b.hot * dt, true, b.src);
    if (b.dot) {
      b.acc += dt;
      if (b.acc >= 0.5) { b.acc -= 0.5; dealDamage(b.src, u, b.dot * 0.5, 'dot'); if (!u.alive) return; }
    }
    b.t -= dt;
    if (b.t <= 0) u.buffs.splice(i, 1);
  }
}
function moveSpeed(u) {
  let m = 1;
  for (const b of u.buffs) { if (b.slow) m *= 1 - b.slow; if (b.haste) m *= 1 + b.haste; }
  if (u.mods && u.hp < u.maxHp * 0.35 && mod(u, 'adrenaline')) m *= 1.25;
  if (u.kind === 'hero') { if (onShortCut(u)) m *= onTrail(u.x, u.y) ? TRAIL_RUN : SHORT_CUT; if (u.arts && art(u, 'fern') && inPark(u.x, u.y)) m *= 1.2; }
  else if (u.kind === 'creep' && moonUp()) m *= PARK.moon.speed;
  return u.speed * m;
}
// Heroes walk slowly in a fight, but run through the park and behind their own towers. So a change of the road takes about 3 seconds.
const SHORT_CUT = 1.45, TRAIL_RUN = 1.65, RUN_X = TOWER_X - 240;
const onShortCut = h => state.time - h.lastHeroDamageAt > 1.5 && state.time - h.lastHitHeroAt > 1.5
  && ((h.team === DAWN ? h.x : WORLD_W - h.x) < RUN_X || offRoad(h.x, h.y));
const talent = h => h.level >= UNLOCK.talent;         // the special talent of a hero (passive) works from this level
function attackInterval(u) {
  let as = u.asBonus || 0;
  for (const b of u.buffs) if (b.atkSpeed) as += b.atkSpeed;
  return u.atkCd / (1 + as);
}
function heal(u, amount, quiet, by) {
  if (!u.alive) return;
  const before = u.hp;
  u.hp = Math.min(u.maxHp, u.hp + amount);
  const real = u.hp - before, who = by || u;
  if (who.sum && real > 0) who.sum.heal += real;
  if (!quiet && real >= 5) forPlayer(u, () => addText(u.x, u.y - u.r - 34, '+' + Math.round(real), '#8bffb4', 20));
}

function dealDamage(src, tgt, amount, type, crit) {
  if (!tgt.alive || tgt.invulnerable || state.over) return 0;
  if (tgt.buffs.some(b => b.immune)) return 0;
  const actor = actorOf(src), byHero = !!actor && actor.kind === 'hero';
  let dmg = amount;
  if (src) for (const b of src.buffs) if (b.power) dmg *= 1 + b.power;
  if (!isSoft(tgt)) dmg *= oldWalls();
  if (src && src.kind === 'creep' && moonUp()) dmg *= PARK.moon.dmg;
  if (byHero && actor.def.id === 'blade' && talent(actor) && tgt.kind === 'hero' && tgt.hp < tgt.maxHp * 0.4) dmg *= 1.2;
  if (tgt.kind === 'hero' && type !== 'true') dmg *= tgt.armorMul;
  if (byHero && mod(actor, 'glass')) dmg *= 1.22;
  if (tgt.kind === 'hero' && tgt.hp < tgt.maxHp * 0.35 && mod(tgt, 'adrenaline')) dmg *= 0.75;
  const full = dmg;
  for (const b of tgt.buffs) {
    if (b.shield > 0 && dmg > 0) {
      const a = Math.min(b.shield, dmg);
      b.shield -= a; dmg -= a;
      if (b.shield <= 0) b.t = 0;
    }
  }
  tgt.hp -= dmg;
  tgt.flash = 0.12;
  tgt.lastDamagedAt = state.time;
  // Everything that a person feels (numbers, shaking, sounds) is only for the person who plays this hero.
  const people = [actor, tgt].filter(isPerson);
  if (src && type !== 'dot') for (const q of people) forPlayer(q, () => jolt(tgt.id, Math.atan2(tgt.y - src.y, tgt.x - src.x), clamp(full / 12, 2, 11)));
  if (tgt.kind === 'hero') {
    if (tgt.recall) cancelRecall(tgt);
    tgt.sum.taken += full; tgt.platesReady = false;
    if (byHero) {
      actor.lastHitHeroAt = state.time; actor.sum.hero += full; tgt.lastHeroDamageAt = state.time; tgt.hitBy.set(actor, state.time);
      if (src.kind === 'twin') actor.sum.twin += full;
      flowHit(actor, type);
      if (actor.alive && mod(actor, 'vampire')) heal(actor, full * 0.12, true);
      if (tgt.hp > 0 && tgt.hp < tgt.maxHp * 0.12 && mod(actor, 'execute')) { tgt.hp = 0; addText(tgt.x, tgt.y - tgt.r - 60, 'LAST RITES', '#8cf0b4', 34, true); }
    }
    tgt.flow.v = Math.max(0, tgt.flow.v - full / tgt.maxHp * 45);
    forPlayer(tgt, () => hurtFlash(full / tgt.maxHp * 2.2, type === 'dot'));
  } else if (byHero && !isSoft(tgt)) actor.sum.build += full;
  if ((tgt.kind === 'neutral' || tgt.kind === 'boss') && byHero) alertCamp(tgt, actor);
  if (src && src.kind === 'hero' && type === 'attack' && src.leech > 0 && src.alive) {
    const k = has(src, 'katana') && src.hp < src.maxHp * 0.4 ? 2 : 1;
    heal(src, full * src.leech * k, true);
  }
  if (byHero && actor.def.id === 'blade' && talent(actor) && tgt.kind === 'hero' && actor.alive) heal(actor, full * 0.15, true);
  if (type === 'attack' && tgt.kind === 'hero' && src && isSoft(src) && src.alive && has(tgt, 'mirror')) dealDamage(tgt, src, full * 0.2, 'proc');
  // the number is shown to the player who made the damage, and to the player who took it
  if (full >= 1) for (const q of people) forPlayer(q, () => {
    if (crit && actor === q) { hitStop(0.045); kick(0.012, 0); }
    const color = tgt === q ? '#ff6b7d' : crit ? '#ffcf5a' : type === 'spell' ? '#a8e4dc' : type === 'dot' ? '#ff9d5c' : type === 'proc' ? '#d8c8a8' : '#fff8ea';
    damageText(tgt.id, tgt.x, tgt.y - tgt.r - 14, full, type, color, !!crit);
  });
  if (tgt.kind === 'hero' && tgt.hp > 0) hollowMask(tgt);
  if (tgt.hp <= 0) {
    if (tgt.kind === 'hero' && has(tgt, 'second') && state.time - tgt.secondAt > 120) {
      tgt.secondAt = state.time; tgt.hp = tgt.maxHp * 0.3;
      for (const b of tgt.buffs) if (b.stun || b.slow || b.dot) b.t = 0;
      addBuff(tgt, { id: 'restart', dur: 1, immune: true });
      fxRing(tgt.x, tgt.y, 10, 200, 0.6, '#ff5b7d', 10); shockwave(tgt.x, tgt.y, 0.6); sfxAt('revive', tgt);
      forPlayer(tgt, () => toast('Second Heart: you are back with 30% health.', 'good'));
    } else if (tgt.kind === 'hero' && mod(tgt, 'backup') && state.time - tgt.backupAt > 90) restoreBackup(tgt);
    else killUnit(tgt, src);
  }
  return full;
}

// Extra effects when a hero's basic attack lands.
function attackLanded(h, tgt, extra) {
  if (h.kind !== 'hero' || !tgt.alive) return;
  if (extra) { dealDamage(h, tgt, extra, 'spell'); fxSparks(tgt.x, tgt.y, h.look.accent, 8, 260, 5); if (h.def.id === 'mage' && isSoft(tgt)) addBuff(tgt, { id: 'slow', dur: 1, slow: 0.3 }); }
  if (h.def.id === 'archer' && talent(h) && tgt.alive && isSoft(tgt)) {
    if (!h.mark || h.mark.tgt !== tgt) h.mark = { tgt, n: 0 };
    if (++h.mark.n >= 3) { h.mark = null; dealDamage(h, tgt, 25 + 7 * h.level, 'proc'); fxRing(tgt.x, tgt.y, tgt.r + 30, tgt.r, 0.25, '#ffb04a', 5); }
  }
  if (h.mods.length) modAttack(h, tgt);
  if (has(h, 'gauntlet') && ++h.arc >= 4) {
    h.arc = 0;
    if (tgt.alive && isSoft(tgt)) chainLightning(h, tgt, null, 40 + 6 * h.level, 3, 1, 'proc', tgt);
  }
}

// Lightning that jumps from enemy to enemy.
function chainTarget(h, ax, ay, range) {
  let best = null, bd = Infinity;
  for (const u of state.units) {
    if (!u.alive || u.team === h.team || !isSoft(u) || !sees(h.team, u) || dist(u, h) > range + u.r) continue;
    const d = Math.hypot(u.x - ax, u.y - ay) - (u.kind === 'hero' ? 60 : 0);
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}
function chainLightning(h, from, first, dmg, jumps, falloff, type, skip) {
  const hit = new Set(skip ? [skip] : []);
  let a = from, t = first;
  for (let i = 0; i < jumps; i++) {
    if (!t) {
      let bd = 330;
      for (const u of state.units) {
        if (!u.alive || u.team === h.team || !isSoft(u) || hit.has(u) || !sees(h.team, u)) continue;
        const d = dist(a, u) - u.r;
        if (d < bd) { bd = d; t = u; }
      }
    }
    if (!t) return;
    hit.add(t);
    state.fx.push({ type: 'bolt', x: a.x, y: a.y, x2: t.x, y2: t.y, life: 0.28, t: 0, color: type === 'proc' ? '#d8e8c8' : '#ffe76a', seed: Math.random() * 1000 });
    fxSparks(t.x, t.y, '#fff2a8', 5, 220, 4);
    a = { x: t.x, y: t.y };
    if (type === 'spell') applyHit({ src: h, dmg }, t); else dealDamage(h, t, dmg, type);
    dmg *= falloff; t = null;
  }
}

function killUnit(u, src) {
  const actor = actorOf(src);
  const killer = actor && actor.kind === 'hero' ? actor : null;
  loseLove(u);
  u.alive = false; u.hp = 0; u.buffs.length = 0; u.target = null;
  if (u.kind === 'twin') { twinGone(u); if (killer) { earn(killer, 15); forPlayer(killer, () => addText(u.x, u.y - 34, '+15', '#f0c860', 20)); } return; }
  const small = u.kind === 'creep' || u.kind === 'neutral' || u.kind === 'turret';
  if (u.type === 'warden' || u.kind === 'boss') fxExplode(u.x, u.y, 150, TEAM[u.team].main);
  else if (small) { fxSparks(u.x, u.y, TEAM[u.team].main, 9, 230, 4); fxDebris(u.x, u.y, 5, TEAM[u.team].main); sfxAt('pop', u); }
  if (u.kind !== 'turret') scorch(u.x, u.y, u.r * (small ? 1.5 : 2.2));

  if (u.kind === 'creep' || u.kind === 'neutral' || u.kind === 'turret') {
    if (u.kind === 'turret') { if (killer) earn(killer, 10); return; }
    if (killer) {
      const g = Math.round(u.gold * goldMul(killer) * (1 + FLOW_GOLD * killer.flow.rank) * (art(killer, 'dime') ? 1.25 : 1) * (u.kind === 'creep' && moonUp() ? PARK.moon.gold : 1));
      earn(killer, g); killer.lastHits++;
      if (isPerson(killer)) flowLastHit(killer);
      forPlayer(killer, () => { addText(u.x, u.y - 34, '+' + Math.round(g * (state.rules.gold || 1)), '#f0c860', 22 + Math.min(12, killer.flow.chain)); fxCoins(u); if (killer.lastHits >= 80) setFlag('farm'); });
      if (killer.mods.length) modLastHit(killer, u);
      artLastHit(killer);
      if (state.night) state.night.kills++;
      for (const h of state.heroes) {
        if (h === killer || h.team !== killer.team || !h.alive || dist(h, u) >= SHARE_RANGE) continue;
        const part = Math.round(u.gold * state.rules.goldShare * goldMul(h));
        earn(h, part);
        forPlayer(h, () => addText(u.x, u.y - 34, '+' + part, '#d9bd62', 17));
      }
      campPrize(u, killer);
      if (u.type === 'enforcer') {
        gainStar(killer);
        for (const h of state.heroes) if (h.alive && h.team === killer.team && dist(h, u) < SHARE_RANGE) {
          addBuff(h, { id: 'rage', dur: 75, power: 0.12 });
          fxRing(h.x, h.y, 80, 20, 0.5, '#ff5b3d', 6);
          forPlayer(h, () => toast('Golem heart: you deal 12% more damage for 75 seconds.', 'good'));
        }
      }
    }
    if (u.roam) roamerDown(u, killer);
    const near = state.heroes.filter(h => h.alive && (h === killer || dist(h, u) < SHARE_RANGE) && (u.team === ROGUE ? killer && h.team === killer.team : h.team !== u.team));
    for (const h of near) {
      grantXp(h, u.xp * state.rules.xpShare[near.length - 1] * (h === killer ? 1 : NEAR_XP));
      if (h.def.id === 'tech' && talent(h) && u.kind === 'creep') { h.mana = Math.min(h.maxMana, h.mana + 10); earn(h, 3); }
    }
  } else if (u.kind === 'boss') {
    state.boss = null; state.bossAt = state.time + BOSS_AGAIN; state.bossPit = 1 - state.bossPit; state.bossWarned = false;
    const team = killer ? killer.team : u.angry ? u.angry.team : null;
    state.shake = 0.8; sfx('boom2');
    if (team === null) return;
    for (const h of state.heroes) if (h.team === team) { earn(h, 160); grantXp(h, 260); }
    const w = makeCreep('warden', team, u.x, u.y, 0);
    w.facing = u.facing; w.born = state.time;
    fxRing(u.x, u.y, 30, 420, 1, TEAM[team].main, 12);
    if (team === DAWN) setFlag('warden');
    announce(team === DAWN ? 'The Warden is yours' : 'The enemy took the Warden', team === DAWN ? 'It walks down the road and breaks towers. +160 dollars' : 'It walks to your towers. Stop it!', team === DAWN ? 'good' : 'bad');
  } else if (u.kind === 'hero') {
    u.deaths++; quip(u, 'fall');
    u.respawn = (5 + 1.7 * u.level) * (state.night ? 0.6 : 1);
    if (u.oneLife) u.gone = true;
    if (art(u, 'feather')) phoenix(u);
    u.tape.f.length = u.tape.e.length = 0; u.steer = null;
    for (const t of u.twins) if (t.alive) { t.alive = false; twinGone(t); }
    u.attackTarget = null; u.moveTarget = null; u.amove = null; u.dash = null; u.recall = null; u.nav = null; u.hidden = false;
    fxExplode(u.x, u.y, 60, u.look.accent); fxGhost(u, true);
    fxVoxels(u);
    for (const h of [u, killer]) forPlayer(h, () => bigMoment(u, h === killer));
    if (killer && src.kind === 'twin') forPlayer(killer, () => { setFlag('twin'); addText(u.x, u.y - u.r - 64, 'Twin kill', '#b9e6da', 32, true); });
    rewardHeroKill(u, killer);
  } else if (u.kind === 'tower') {
    for (const h of state.heroes) if (h.team !== u.team) { earn(h, 120); grantXp(h, 80); }
    state.shake = 0.6; hitStop(0.08); kick(0.05, 0.6);
    for (const h of state.heroes) if (h.team !== u.team) addFlow(h, 25);
    fxExplode(u.x, u.y, 170, TEAM[u.team].main); shockwave(u.x, u.y, 1);
    sfxAt('boom2', u);
    if (u.team === DUSK && isBlackout()) setFlag('dark');
    const where = u.lane === null ? 'last' : LANE_NAMES[u.lane];
    announce(u.team === DAWN ? `Your ${where} tower is down` : `Enemy ${where} tower is down`, u.team === DAWN ? (u.lane === null ? 'Protect the Beacon!' : 'Now they can attack your last tower') : `${u.lane === null ? 'Now break the Beacon' : 'Now their last tower can be hurt'}. +120 dollars`, u.team === DAWN ? 'bad' : 'good');
  } else if (u.kind === 'beacon') {
    state.shake = 1;
    endMatch(1 - u.team, u);
  }
}

// Ed, "Wanted Level": 1 to 5 stars. Every number of stars has its own id, so friends see the right number too.
const starsOf = u => { const b = u.buffs.find(o => o.id.startsWith('star')); return b ? Number(b.id[4]) : 0; };
function gainStar(h) {
  const n = starsOf(h) + 1, old = h.buffs.find(o => o.id.startsWith('star'));
  if (h.def.id !== 'dev' || !talent(h) || !h.alive || n > 5) return;
  const star = { id: 'star' + n, dur: 9999, power: 0.03 * n, haste: 0.02 * n };
  if (old) Object.assign(old, star); else addBuff(h, star);
  fxRing(h.x, h.y, 90, 30, 0.4, '#ffd23d', 5);
}
// Ilya, "Full of Love": 1 to 5 hearts on his hammer. Every number has its own id, so friends see the right one too.
const loveOf = u => { const b = u.buffs.find(o => o.id.startsWith('love')); return b ? Number(b.id[4]) : 0; };
function gainLove(h) {
  const n = loveOf(h) + 1, old = h.buffs.find(o => o.id.startsWith('love'));
  if (h.def.id !== 'charmer' || !talent(h) || !h.alive || n > 5) return;
  const love = { id: 'love' + n, dur: 9999, power: 0.03 * n };
  if (old) Object.assign(old, love); else addBuff(h, love);
  fxRing(h.x, h.y, 24, 80, 0.4, h.look.accent, 5);
}
function loseLove(h) {
  if (!loveOf(h)) return;
  addText(h.x, h.y - h.r - 40, 'Heartbreak!', '#ffd0d8', 34, true); fxDebris(h.x, h.y, 8, h.look.accent); sfxAt('heartbreak', h);
}
// Somebody falls in love: they walk to him (or to his Twin) and cannot do anything else.
const LOVE_WORDS = ['He smells so good…', 'Why do I like him?', 'Wow. That suit…', 'Call me!', 'My heart! My armor!', 'I am not crying!'];
function charm(src, u, dur) {
  addBuff(u, { id: 'charm', dur, stun: true, by: src });
  if (u.kind !== 'hero' || !inLove(u)) return;
  gainLove(actorOf(src));
  if (state.mode !== 'play') return;
  u.quipAt = state.time + 4;
  state.fx.push({ type: 'say', h: u, x: u.x, y: u.y, text: pick(LOVE_WORDS), life: 1.9, t: 0 });
}
function walkInLove(u, dt) {
  const b = inLove(u) && u.buffs.find(o => o.id === 'charm');
  if (b && b.by && b.by.alive) stepToward(u, b.by.x, b.by.y, dt * 0.6, b.by.r + u.r + 14);
}
// Women from the whole city run to see his hammer. One of them is his mum. They change nothing in the fight.
function fanClub(x, y, r) {
  const n = reducedMotion ? 4 : 9, a0 = rand(0, TAU);
  for (let i = 0; i < n; i++) {
    const a = a0 + i * TAU / n + rand(-0.12, 0.12), d = r + rand(34, 62);
    state.fx.push({ type: 'fan', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, a, life: 3.4, t: -rand(0, 0.25), look: i, seed: rand(0, 9) });
  }
  if (state.mode === 'play') state.fx.push({ type: 'say', x: x + Math.cos(a0) * (r + 48), y: y + Math.sin(a0) * (r + 48), text: pick(['That is my son!', 'Ilya! Wear a scarf!', 'He is still single, ladies!']), life: 2.2, t: -0.7 });
}
// Some heroes like to talk. A speech bubble stays above them for a moment. when: an ability (0-3), 'kill', 'fall' or 'back'
function quip(h, when) {
  const list = h.def.quips && h.def.quips[when];
  if (!list || state.mode !== 'play' || state.time < (h.quipAt || 0)) return;
  h.quipAt = state.time + 6;
  state.fx.push({ type: 'say', h, x: h.x, y: h.y, text: pick(list), life: 2.6, t: 0 });
}
// The secret of Ed: his old cheat code (V, then I). Highland cows, a flamingo and a sunset. It changes nothing in the fight.
function cheatCode(h) {
  if (h.def.id !== 'dev' || state.time < (h.cheatAt || 0)) return;
  h.cheatAt = state.time + 20; h.quipAt = state.time + 6;
  announce('Secret chapter', 'Number VI. Look at the road!', '');
  for (const type of ['sunset', 'palms']) state.fx.push({ type, h, x: h.x, y: h.y, life: 8, t: 0 });              // one by one: friends get only the first thing of a push
  state.fx.push({ type: 'say', h, x: h.x, y: h.y, text: 'I told them: the book needs cows!', life: 3, t: -2.6 });      // he speaks when the big title is gone
  const n = reducedMotion ? 3 : 9;
  for (let i = 0; i < n; i++) state.fx.push({ type: 'cow', x: h.x - 980 - i * 135 - (i === n - 1 ? 110 : rand(0, 40)), y: h.y, lane: laneOf(h), off: rand(-90, 90), v: 430 + rand(-15, 25), life: 7.6, t: 0, bird: i === n - 1, moo: i % 3 === 0, seed: rand(0, 9) });
  sfxAt('bagpipes', h);
}

const MULTI = [, , 'Double kill', 'Triple kill', 'Quadra kill', 'Penta kill'];
const STREAKS = { 3: 'On fire', 5: 'Unstoppable', 7: 'City legend' };
// Full reward if an enemy hero helped in the last 8 seconds. A small reward if a tower or drones did it alone.
function rewardHeroKill(u, killer) {
  const helpers = [...u.hitBy].filter(([, at]) => state.time - at < HELP_TIME).sort((a, b) => b[1] - a[1]).map(([h]) => h);
  const winner = killer || helpers[0] || null;
  const lost = u.streak, people = state.heroes.filter(isPerson);   // each real player gets their own message
  u.hitBy.clear();
  u.streak = 0; u.multi = 0;
  if (winner) {
    const group = [winner, ...helpers.filter(h => h !== winner)];
    const xp = (40 + 25 * u.level) * state.rules.xpShare[group.length - 1];
    const bounty = BOUNTY * clamp(lost - 1, 0, 5), first = state.firstKill ? 0 : FIRST_KILL_GOLD;
    const base = killGold(u.level), prize = base + bounty + first, help = Math.round(base * ASSIST_PART);
    group.forEach((h, i) => {
      earn(h, Math.round((i === 0 ? prize : help) * goldMul(h)));
      if (i === 0) h.kills++; else h.assists++;
      if (mod(h, 'shell')) { addBuff(h, { id: 'shell', dur: 6, shield: h.maxHp * 0.22 }); fxRing(h.x, h.y, 90, 40, 0.4, '#f1e6cc', 6); }
      gainStar(h); gainLove(h);
      if (art(h, 'chalice') && h.alive) { heal(h, h.maxHp * 0.35, false, h); fxRing(h.x, h.y, 90, 30, 0.5, '#ff4a5e', 6); }
      if (isPerson(h)) { addFlow(h, i === 0 ? 38 : 22); h.twinCd = i === 0 ? 0 : Math.max(0, h.twinCd - 10); }
      grantXp(h, xp);
    });
    winner.streak++; quip(winner, 'kill');
    winner.multi = state.time - winner.multiAt < 12 ? winner.multi + 1 : 1;
    winner.multiAt = state.time;
    winner.killTimes.push(state.time);
    if (winner.killTimes.filter(t => state.time - t < 30).length >= 3) forPlayer(winner, () => setFlag('triple'));
    if (state.train.hit.has(u) && state.time - u.trainAt < 3) for (const h of group) forPlayer(h, () => setFlag('gap'));
    const mine = winner.team === DAWN;
    const wiped = state.size > 1 && state.heroes.every(h => h.team !== u.team || !h.alive);
    const title = !state.firstKill ? 'First strike' : wiped ? (mine ? 'Enemy team wiped out' : 'Your team is wiped out') : MULTI[Math.min(5, winner.multi)] || STREAKS[winner.streak] || (lost >= 3 ? 'Shutdown' : null);
    state.firstKill = true;
    for (const p of people) forPlayer(p, () => {
      if (title) announce(title, `${winner === p ? 'You' : heroLabel(winner, true)} defeated ${u === p ? 'you' : heroLabel(u)}${winner === p ? ` · +${prize} dollars` : ''}`, mine ? 'good' : 'bad');
      else if (group.includes(p)) toast(winner === p ? `You defeated ${heroLabel(u)}! +${prize} dollars` : `You helped to defeat ${heroLabel(u)}! +${help} dollars`, 'good');
      else if (u === p) toast(`${heroLabel(winner, true)} defeated you.`, 'bad');
    });
  } else {
    for (const h of state.heroes) {
      if (h.team === u.team) continue;
      earn(h, Math.round(90 / state.size * goldMul(h)));
      grantXp(h, (40 + 10 * u.level) / state.size);
    }
    for (const p of people) forPlayer(p, () => { if (u.team !== p.team) toast(`${heroLabel(u, true)} was defeated.`, 'good'); else if (u === p) toast('You were defeated.', 'bad'); });
  }
  for (const p of people) forPlayer(p, () => { if (u === p) sfx('lose'); else if (u.team !== p.team) sfx(winner === p ? 'myKill' : 'kill'); });
  addFeed(winner, u);
}
// Both teams can have the same hero, so messages must say which one it is.
function heroLabel(h, start) {
  if (h.nick) return h.nick;
  if (state.size === 1) return h.def.name;
  const side = h.team === DAWN ? 'your' : 'enemy';
  return `${start ? side[0].toUpperCase() + side.slice(1) : side} ${h.def.name}`;
}

function levelUp(h) {
  h.level++;
  recomputeStats(h);
  if ((state.rules.modLevels || MOD_LEVELS).includes(h.level)) giveModPick(h);
}
function grantXp(h, amount) {
  if (h.level >= MAX_LEVEL) return;
  h.xp += amount * (state.rules.xp || 1);
  while (h.level < MAX_LEVEL && h.xp >= xpNeed(h.level)) {
    h.xp -= xpNeed(h.level);
    levelUp(h);
    fxRing(h.x, h.y, 20, 110, 0.6, BRASS, 6); fxPillar(h.x, h.y, BRASS);
    forPlayer(h, () => {
      addText(h.x, h.y - h.r - 50, 'Level ' + h.level, BRASS, 30, true);
      sfx('level');
      levelNews(h.level);
    });
  }
  if (h.level >= MAX_LEVEL) h.xp = 0;
}

/* ---------- abilities ---------- */
function aimDir(h, ax, ay) {
  let dx = ax - h.x, dy = ay - h.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) { dx = Math.cos(h.facing); dy = Math.sin(h.facing); } else { dx /= len; dy /= len; }
  h.facing = Math.atan2(dy, dx);
  return { x: dx, y: dy, len };
}
function clampAim(h, ax, ay, range) {
  const d = aimDir(h, ax, ay), len = Math.min(d.len, range);
  return { x: h.x + d.x * len, y: h.y + d.y * len };
}
const cooldownOf = (h, ab) => ab.cd * (state.rules.cd || 1) * (1 - h.cdr) * (ab.ult ? 1 - h.ultCdr : mod(h, 'quick') ? 0.8 : 1);
const gadgetCdOf = h => GADGETS[h.gadget].cd * (state.rules.cd || 1) * (art(h, 'watch') ? 0.85 : 1);
function canCast(h, i) {
  const ab = h.def.abilities[i];
  return h.alive && !stunned(h) && !h.dash && h.level >= ab.unlock && h.cds[i] <= 0 && h.mana >= ab.mana;
}
function getLoud(h) {
  h.lastLoudAt = state.time;
  for (const b of h.buffs) if (b.stealth) b.t = 0;
}
function castAbility(h, i, ax, ay) {
  const ab = h.def.abilities[i];
  if (!canCast(h, i)) {
    if (h.alive) forPlayer(h, () => {
      if (h.level < ab.unlock) toast(`${ab.name} unlocks at level ${ab.unlock}.`);
      else if (h.cds[i] > 0) toast(`${ab.name} is not ready yet.`);
      else if (h.mana < ab.mana) toast('Not enough spirit.');
      sfx('deny');
    });
    return false;
  }
  const problem = ab.ready && ab.ready(h, ax, ay);
  if (problem) { forPlayer(h, () => { toast(problem); sfx('deny'); }); return false; }
  h.mana -= ab.mana;
  h.cds[i] = cooldownOf(h, ab);
  if (h.recall) cancelRecall(h);
  getLoud(h);
  h.castAt = state.time;
  noteCast(h, i, ax, ay);
  ab.cast(h, ax, ay);
  if (h.mods.length) modCast(h, i);
  h.casts++; if (ab.ult) forPlayer(h, () => kick(0.05, 0.2));
  quip(h, i);
  if (h.def.id === 'mage' && talent(h)) addBuff(h, { id: 'surge', dur: 6, empower: 20 + 6 * h.level });
  if (has(h, 'phase')) addBuff(h, { id: 'afterimage', dur: 1.5, haste: 0.2 });
  return true;
}
// Some things open only at a higher level. Tells the player about it.
function closed(h, what, name) {
  if (h.level >= UNLOCK[what]) return false;
  if (h.alive) forPlayer(h, () => { toast(`${name} unlocks at level ${UNLOCK[what]}.`); sfx('deny'); });
  return true;
}
function useGadget(h, ax, ay) {
  const g = GADGETS[h.gadget];
  if (closed(h, 'relic', g.name)) return false;
  if (!h.alive || stunned(h) || h.dash || h.gadgetCd > 0) {
    if (h.alive && h.gadgetCd > 0) forPlayer(h, () => { toast(`${g.name} is ready in ${Math.ceil(h.gadgetCd)} seconds.`); sfx('deny'); });
    return false;
  }
  h.gadgetCd = gadgetCdOf(h);
  noteEvent(h, 'gadget', { ax, ay });
  if (h.recall) cancelRecall(h);
  if (h.gadget !== 'overdrive') getLoud(h);
  g.cast(h, ax, ay);
  sfxAt('gadget', h);
  return true;
}
function useStim(h) {
  if (closed(h, 'flask', 'Your flask')) return false;
  if (!h.alive || h.stims <= 0 || h.stimCd > 0) {
    if (h.alive) forPlayer(h, () => { toast(h.stims <= 0 ? 'Your flask is empty. It refills at home.' : `Your flask is ready in ${Math.ceil(h.stimCd)} seconds.`); sfx('deny'); });
    return false;
  }
  h.stims--; h.stimCd = STIM.cd;
  addBuff(h, { id: 'stim', dur: STIM.dur, hot: STIM.heal(h) / STIM.dur });
  h.mana = Math.min(h.maxMana, h.mana + h.maxMana * 0.25);
  fxRing(h.x, h.y, 60, 20, 0.35, '#a9d8a0', 5); sfxAt('stim', h);
  return true;
}
function strikeTarget(h, ax, ay) {
  let best = null, bd = Infinity;
  for (const o of state.heroes) {
    if (!o.alive || o.team === h.team || o.hidden || dist(o, h) > 600 + o.r) continue;
    const d = Math.hypot(o.x - ax, o.y - ay);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function friendAt(h, ax, ay, range) {
  let best = h, bd = Math.min(220, Math.hypot(h.x - ax, h.y - ay));
  for (const o of state.heroes) {
    if (o === h || !o.alive || o.team !== h.team || dist(o, h) > range) continue;
    const d = Math.hypot(o.x - ax, o.y - ay);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function hurtFriend(h, range, self) {
  let best = null, low = 0.995;
  for (const o of state.heroes) {
    if (!o.alive || o.team !== h.team || (o === h && !self) || dist(o, h) > range) continue;
    const k = o.hp / o.maxHp;
    if (k < low) { low = k; best = o; }
  }
  return best;
}
// Hits everybody else in a circle. Buildings are safe from abilities.
function blast(o) {
  const own = actorOf(o.src);
  if (own.mods && mod(own, 'big') && !o.sized) { o = Object.assign({}, o, { r: o.r * 1.25, dmg: o.dmg * 1.1, sized: true }); fxRing(o.x, o.y, o.r * 0.6, o.r, 0.35, '#ffffff', 4); }
  for (const u of state.units.slice()) if (u.guest && u.team !== o.src.team) whenSeen(u, () => blastHit(o, u)); else blastHit(o, u);          // the hero of a friend: see lag.js
}
function blastHit(o, u) {
  if (!u.alive || u.team === o.src.team || !isSoft(u) || flying(u) || Math.hypot(u.x - o.x, u.y - o.y) > o.r + u.r) return;
  if (o.pull && u.kind !== 'boss' && u.kind !== 'turret') {
    const p = freeSpot(lerp(u.x, o.x, o.pull), lerp(u.y, o.y, o.pull), u.r * 0.8);
    fxBeam(u.x, u.y, p.x, p.y, 'rgba(255,210,61,.8)', 5, 0.25);
    u.x = p.x; u.y = p.y;
  }
  applyHit(o, u);
}
function applyHit(o, u) {
  dealDamage(o.src, u, o.dmg, 'spell');
  if (!u.alive) return;
  if (o.slow) addBuff(u, { id: 'slow', dur: o.slowDur, slow: o.slow });
  if (o.stun) addBuff(u, { id: 'stun', dur: o.stun, stun: true });
  if (o.charm) charm(o.src, u, o.charm);
  if (o.src.kind === 'hero' && has(o.src, 'virus')) addBuff(u, { id: 'virus', dur: 3.05, dot: Math.min(u.maxHp * 0.04, 90) / 3, src: o.src });
}
function spawnLine(o) {
  state.projectiles.push(Object.assign({ type: 'line', traveled: 0, hit: new Set(), team: o.src.team }, o));
}
const isFigure = u => u.kind === 'hero' || u.kind === 'twin';
function spawnHoming(src, tgt, dmg, extra, crit) {
  const high = !isSoft(src);
  if (isFigure(src)) state.fx.push({ type: 'muzzle', x: src.x + Math.cos(src.facing) * src.r * 1.5, y: src.y + Math.sin(src.facing) * src.r * 1.5, a: src.facing, life: 0.09, t: 0, color: src.look.accent });
  state.projectiles.push({
    type: 'homing', src, tgt, dmg, extra, crit, team: src.team, big: high, speed: src.projSpeed, look: isFigure(src) ? src.def.id : src.kind,
    color: isFigure(src) ? src.look.accent : TEAM[src.team].main,
    x: src.x + (high ? 0 : Math.cos(src.facing) * src.r), y: src.y + (high ? -34 : Math.sin(src.facing) * src.r), a: src.facing,
  });
}
let aoeId = 1;
function spawnAoe(o) {
  const own = actorOf(o.src);
  if (own.mods && mod(own, 'big')) { o.r *= 1.25; o.dmg *= 1.1; o.sized = true; }
  state.aoes.push(Object.assign({ id: aoeId++, t: 0, team: o.src.team }, o));
}
function makeTurret(by, x, y) {
  const h = actorOf(by);         // a turret built by a Twin belongs to the real hero
  const mine = state.units.filter(u => u.alive && u.kind === 'turret' && u.owner === h);
  if (mine.length >= 2) killUnit(mine[0], null);
  const u = baseUnit('turret', h.team, x, y, 22);
  Object.assign(u, { owner: h, type: 'turret', maxHp: 200 + 38 * h.level, dmg: spellDmg(by, 10, 2.6), atkCd: 0.7, range: 520, projSpeed: 1300, life: 18, speed: 0, facing: by.facing });
  u.hp = u.maxHp;
  state.units.push(u);
  fxRing(x, y, 60, 24, 0.35, h.look.accent, 5); fxSparks(x, y, h.look.accent, 10, 200, 4);
}
// A dash that hurts: with a blade, or with a car.
function cutHit(h, u, d) {
  if (d.car) { fxSparks(u.x, u.y, '#ffe9a8', 12, 340, 6); fxDebris(u.x, u.y, 3, h.look.accent); sfxAt('hit', h); } else fxSlash(h, u, true);
  applyHit({ src: h, dmg: d.cut, slow: d.slow, slowDur: 1 }, u);
}
function startDash(h, dx, dy, len, dur, onEnd) {
  dodgeCheck(h);
  h.dash = { dx, dy, speed: len / dur, t: dur, onEnd };
  h.facing = Math.atan2(dy, dx); h.nav = null;
  if (h.recall) cancelRecall(h);
}
function startRecall(h) {
  if (!h.alive || h.recall || h.dash || stunned(h)) return;
  h.recall = { t: 0, dur: 4 };
  h.moveTarget = null; h.attackTarget = null; h.amove = null;
}
function cancelRecall(h) { h.recall = null; }

/* ---------- effects ---------- */
function fxRing(x, y, r0, r1, life, color, width) { state.fx.push({ type: 'ring', x, y, r0, r1, life, t: 0, color, width: width || 4 }); }
function fxSparks(x, y, color, n, speed, size) {
  if (reducedMotion) n = Math.ceil(n / 3);
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(0.3, 1) * speed;
    state.fx.push({ type: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.6), t: 0, color, size: rand(0.5, 1) * size });
  }
}
function fxDebris(x, y, n, color) {
  if (reducedMotion) return;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(60, 260);
    state.fx.push({ type: 'debris', x, y, z: 10, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(80, 240), life: rand(0.6, 1.2), t: 0, color, size: rand(3, 8), rot: rand(0, TAU), spin: rand(-14, 14) });
  }
}
function fxSmoke(x, y, n, r, dark) {
  for (let i = 0; i < n; i++) state.fx.push({ type: 'smoke', x: x + rand(-r, r) * 0.5, y: y + rand(-r, r) * 0.5, vx: rand(-30, 30), vy: rand(-46, -8), r: rand(0.4, 0.9) * r, life: rand(0.8, 1.7), t: 0, dark });
}
function fxExplode(x, y, r, color) {
  fxRing(x, y, r * 0.2, r * 1.9, 0.6, color, 10); fxRing(x, y, r * 0.1, r * 1.1, 0.35, '#ffffff', 8);
  fxSparks(x, y, color, Math.min(46, 12 + r / 3), r * 3.4, 7); fxSparks(x, y, '#ffffff', 10, r * 2.4, 5);
  fxDebris(x, y, Math.min(24, 5 + r / 8), color); fxSmoke(x, y, Math.min(9, 2 + r / 22), r * 0.7, true);
  state.fx.push({ type: 'flash', x, y, r: r * 2.2, life: 0.35, t: 0, color });
}
function fxSlash(u, tgt, big) { state.fx.push({ type: 'slash', x: tgt.x, y: tgt.y, a: Math.atan2(tgt.y - u.y, tgt.x - u.x), r: (tgt.r + 8) * (big ? 1.9 : 1), life: big ? 0.35 : 0.18, t: 0, color: isFigure(u) ? u.look.accent : TEAM[u.team].light, flip: Math.random() < 0.5 ? -1 : 1, big }); }
function fxGhost(h, dead) { state.fx.push({ type: 'ghost', h, x: h.x, y: h.y, facing: h.facing, life: dead ? 0.9 : 0.35, t: 0, dead }); }
function fxBeam(x, y, x2, y2, color, width, life) { state.fx.push({ type: 'beam', x, y, x2, y2, color, width, life, t: 0 }); }
function fxCrack(x, y, r) { state.fx.push({ type: 'crack', x, y, r, life: 2.2, t: 0, seed: Math.floor(Math.random() * 1e6) }); }
function fxPillar(x, y, color) { state.fx.push({ type: 'pillar', x, y, color, life: 0.8, t: 0 }); }
function fxCoins(u) { for (let i = 0; i < 4; i++) state.fx.push({ type: 'coin', x: u.x + rand(-14, 14), y: u.y + rand(-14, 14), life: rand(0.35, 0.55), t: 0 }); }
// A hero falls: a short slow motion for the people in this fight.
function bigMoment(u, won) { slowTime(won ? 0.5 : 0.35); hitStop(0.09); shockwave(u.x, u.y, 0.9); kick(0.07, 0.35); }
function hurtFlash(k, quiet) { state.hurt = Math.min(1, state.hurt + k); if (!quiet) sfx('hurt'); }
function setFlag(name) { state.flags[name] = true; }          // something for the achievements
// Slow motion and very short stops change the time of the match. Friends play in the same time, so there are none online.
function slowTime(sec) { if (!net.on) state.slow = sec; }
function hitStop(sec) { if (!net.on) state.stop = Math.max(state.stop, sec); }
// The camera jumps closer for a moment and shakes. x: where it happens, so somebody far away does not feel it.
function kick(punch, shake, x) {
  if (!state.player || (x != null && Math.abs(x - cam.x) > 900)) return;
  cam.punch = Math.max(cam.punch, punch); state.shake = Math.max(state.shake, shake);
}
function recoil(a) { cam.kx -= Math.cos(a) * 2.2; cam.ky -= Math.sin(a) * 2.2; }
// A new level brings one new thing. The names of the keys are not the same for everybody, so each computer makes its own text.
function levelNews(level) {
  const def = state.player.def, i = def.abilities.findIndex(a => a.unlock === level);
  const news = i >= 0 ? [def.abilities[i].name, howTo(i)]
    : level === UNLOCK.shop ? ['The shop is open', `${sticksOn() ? 'Tap Home, then Shop' : 'Press B to go home and P to buy'}. You can also buy while you are down`]
    : level === UNLOCK.flask ? ['Flask', `${howTo(5)} It heals you`]
    : level === UNLOCK.talent ? [`Talent: ${def.passive.name}`, 'It always works. Last hits also fill your Swing now']
    : level === UNLOCK.twin ? ['Your Twin', `${howTo(6)} It does your last 5 seconds again`]
    : level === UNLOCK.pact && !state.night ? ['Your first pact', 'Choose one of three. It stays until the end of the match']
    : level === UNLOCK.relic ? [`Relic: ${GADGETS[state.player.gadget].name}`, howTo(4)] : null;
  if (news) announce(news[0], `Level ${level}. ${news[1]}`, 'good');
}
// A hero breaks into small cubes of light that fly up.
function fxVoxels(h) {
  const n = reducedMotion ? 8 : 34;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), d = rand(0, h.r * 1.1);
    state.fx.push({ type: 'voxel', x: h.x + Math.cos(a) * d, y: h.y + Math.sin(a) * d, z: rand(0, 20), vz: rand(60, 330), vx: Math.cos(a) * rand(5, 70), vy: Math.sin(a) * rand(5, 70), life: rand(0.6, 1.5), t: -rand(0, 0.25), size: rand(4, 11), color: pick([h.look.accent, h.look.accent, '#ffffff', TEAM[h.team].main]) });
  }
}
function scorch(x, y, r) { if (state.mode === 'demo' && state.decals.length > 20) return; state.decals.push({ x, y, r, at: state.time, a: rand(0, TAU), seed: Math.floor(Math.random() * 1e6) }); if (state.decals.length > 70) state.decals.shift(); }
// The picture of a unit is pushed away from the attacker for a moment. Its real place does not change. a: the direction
function jolt(id, a, power) {
  const u = state.units.find(o => o.id === id);
  if (!u || !isSoft(u)) return;
  u.jx = clamp((u.jx || 0) + Math.cos(a) * power, -16, 16); u.jy = clamp((u.jy || 0) + Math.sin(a) * power, -16, 16);
  if (u === state.player) { cam.kx += Math.cos(a) * power * 0.7; cam.ky += Math.sin(a) * power * 0.7; }
}
function settleJolt(u, dt) {
  if (!u.jx && !u.jy) return;
  const k = Math.exp(-dt * 16);
  u.jx *= k; u.jy *= k;
  if (Math.abs(u.jx) + Math.abs(u.jy) < 0.2) u.jx = u.jy = 0;
}
// Many small hits of one kind on one target (id) become one number that grows.
function damageText(id, x, y, amount, type, color, crit) {
  const last = state.texts.find(t => t.of === id && t.kind === type && !t.crit && t.t < 0.4);
  if (last && !crit) { last.sum += amount; last.text = String(Math.round(last.sum)); last.t = 0.05; last.size = Math.min(40, last.size + 1.6); return; }
  addText(x + rand(-16, 16), y, Math.round(amount) + (crit ? '!' : ''), color, crit ? 36 : type === 'spell' ? 27 : type === 'dot' ? 17 : 22, crit);
  Object.assign(state.texts[state.texts.length - 1], { of: id, kind: type, sum: amount, crit });
}
function shockwave(x, y, power) { if (!reducedMotion) state.shocks.push({ x, y, t: 0, life: 0.7, power }); }
function addText(x, y, text, color, size, pop) { state.texts.push({ x, y, text: String(text), color, size: size || 22, t: 0, life: pop ? 1.15 : 0.9, pop, vx: rand(-14, 14) }); }

/* =====================================================================
   Unit updates
   ===================================================================== */
function stepToward(u, tx, ty, dt, stopDist) {
  stopDist = stopDist || 0;
  const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
  if (d <= stopDist + 0.5) return true;
  const step = Math.min(d - stopDist, moveSpeed(u) * dt);
  u.x += dx / d * step; u.y += dy / d * step;
  u.facing = Math.atan2(dy, dx);
  u.moving = true; u.walk += step;
  return d - step <= stopDist + 0.5;
}

/* ---------- basic attacks of heroes ----------
   A shot flies straight and hits the first enemy on its way, so you must aim to hit a hero.
   lock: the shot follows this one. With aimed controls only ghouls, other monsters and buildings, so last hits are fair.
   With right-click controls also heroes: the player chooses a target and does not aim. */
const canLock = t => t.kind !== 'hero' && t.kind !== 'twin';
const clearShot = (u, t) => !isSoft(t) || !wallBetween(u.x, u.y, t.x, t.y, 2);         // a wall stops basic shots
const canHit = (u, t) => inRange(u, t) && clearShot(u, t);
function heroAttack(u, a, lock) {
  u.facing = a;
  if (u.atkTimer > 0) return false;
  u.atkTimer = attackInterval(u);
  u.swing = 0.18; u.shotAt = state.time;
  let dmg = u.dmg, extra = 0, crit = false;
  if (u.kind === 'hero') {
    getLoud(u); noteEvent(u, 'attack', { tgt: lock, a });
    if (u.projSpeed) forPlayer(u, () => recoil(a));
    if (u.crit > 0 && !net.guess && (!lock || isSoft(lock)) && Math.random() < u.crit) { crit = true; dmg *= u.critMul; }
    for (const b of u.buffs) if (b.empower) { extra += b.empower; b.t = 0; }
  }
  if (!u.projSpeed) { swingHit(u, a, dmg, extra, crit, lock); return true; }
  if (lock) spawnHoming(u, lock, dmg, extra, crit);
  else {
    const dx = Math.cos(a), dy = Math.sin(a);
    state.fx.push({ type: 'muzzle', x: u.x + dx * u.r * 1.5, y: u.y + dy * u.r * 1.5, a, life: 0.09, t: 0, color: u.look.accent });
    spawnLine({ basic: true, src: u, x: u.x + dx * u.r * 0.5, y: u.y + dy * u.r * 0.5, dx, dy, a, speed: u.projSpeed, range: u.range + 20, radius: SHOT_R, dmg, extra, crit, look: u.def.id, style: 'shot', color: u.look.accent });
  }
  sfxAt(u.def.id === 'archer' ? 'bow' : 'shoot', u);
  return true;
}
// A close fighter hits everything in front. One target gets the full damage, the other ghouls less than a half. Heroes always get all of it.
function swingHit(u, a, dmg, extra, crit, lock) {
  const list = state.units.filter(t => {
    if (!t.alive || t.team === u.team || t.invulnerable || flying(t) || !canHit(u, t)) return false;
    const turn = Math.atan2(t.y - u.y, t.x - u.x) - a;
    return t === lock || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < SWING;
  }).sort((p, q) => (q === lock) - (p === lock) || dist(u, p) - p.r - dist(u, q) + q.r);
  if (!list.length) { fxSlash(u, { x: u.x + Math.cos(a) * u.range * 0.7, y: u.y + Math.sin(a) * u.range * 0.7, r: 26 }); sfxAt('swing', u); return; }
  list.forEach((t, i) => {
    if (i && !isSoft(t)) return;
    const full = !i || t.kind === 'hero', real = crit && !isSoft(t) ? dmg / u.critMul : dmg;
    dealDamage(u, t, full ? real : real * 0.4, 'attack', crit && isSoft(t) && full);
    if (!i) attackLanded(u, t, extra);
    fxSlash(u, t, !i && (crit || extra > 0));
  });
  sfxAt(crit ? 'crit' : u.def.id === 'blade' ? 'slice' : 'hit', u);
}
// A straight basic shot reached somebody.
function shotHit(p, t) {
  dealDamage(p.src, t, p.crit && !isSoft(t) ? p.dmg / p.src.critMul : p.dmg, 'attack', p.crit && isSoft(t));
  attackLanded(p.src, t, p.extra);
}

function tryAttack(u, tgt) {
  if (isFigure(u)) {               // bots and Twins. To hit a hero they must guess where the hero will be, and they can miss
    if (canLock(tgt)) heroAttack(u, Math.atan2(tgt.y - u.y, tgt.x - u.x), tgt);
    else if (u.atkTimer <= 0) {
      const q = predict(tgt, u.projSpeed ? dist(u, tgt) / u.projSpeed : 0.05), err = u.ai ? u.ai.cfg.aimErr * 0.8 : 0.05;
      heroAttack(u, Math.atan2(q.y - u.y, q.x - u.x) + rand(-err, err), null);
    }
    return;
  }
  u.facing = Math.atan2(tgt.y - u.y, tgt.x - u.x);
  if (u.atkTimer > 0) return;
  u.atkTimer = attackInterval(u);
  u.swing = 0.18; u.shotAt = state.time;
  let dmg = u.dmg;
  if (u.kind === 'creep' && !isSoft(tgt)) dmg *= u.siegeMul;
  if (u.projSpeed) {
    spawnHoming(u, tgt, dmg);
    if (u.kind === 'turret') sfxAt('pew', u);
  } else {
    dealDamage(u, tgt, dmg, 'attack');
    fxSlash(u, tgt);
  }
}

// calm: also take neutral machines that nobody attacked yet. lockable: no heroes. clear: nobody behind a wall.
function nearestEnemy(u, range, calm, lockable, clear) {
  let best = null, bd = Infinity;
  for (const o of state.units) {
    if (!o.alive || o.team === u.team || o.invulnerable || !sees(u.team, o)) continue;
    if ((o.team === ROGUE && !calm && !o.angry) || (lockable && !canLock(o)) || ((lockable || clear) && !clearShot(u, o))) continue;
    const d = dist(u, o) - o.r;
    if (d <= range && d < bd) { best = o; bd = d; }
  }
  return best;
}

function fountainBurn(u, dt) {
  if (dist(u, FOUNTAIN[1 - u.team]) >= FOUNTAIN_R) return;
  u.burnT += dt;
  if (u.burnT >= 0.25) { u.burnT = 0; dealDamage(null, u, 70 + u.maxHp * 0.04, 'true'); }
}

function respawnHero(h) {
  const f = homeSpot(h.team, h.slot);
  h.alive = true; h.x = f.x; h.y = f.y; h.px = f.x; h.py = f.y;
  h.hp = h.maxHp; h.mana = h.maxMana; h.buffs.length = 0; h.stims = STIM.charges;
  h.attackTarget = null; h.moveTarget = null; h.amove = null; h.nav = null; h.wish = null; h.hold = false;
  if (h.ai) { h.ai.retreat = false; h.ai.fighting = false; }
  fxPillar(h.x, h.y, TEAM[h.team].main); fxRing(h.x, h.y, 10, 120, 0.6, TEAM[h.team].main, 6);
  forPlayer(h, () => { toast('You are back. Your team needs you.'); sfx('powerup'); });
  quip(h, 'back');
}

// Heroes are hidden in steam or under a cloak, until they attack or an enemy hero comes close.
function updateHidden() {
  for (const h of state.heroes) h.zone = h.alive ? STEAM.find(z => dist(h, z) < z.r) || null : null;
  for (const h of state.heroes) {
    if (!h.alive) { h.hidden = false; continue; }
    const cloak = h.buffs.some(b => b.stealth);
    const steam = h.zone && state.time - h.lastLoudAt > 1.2 && state.time - h.lastDamagedAt > 0.6
      && !state.heroes.some(o => o.alive && o.team !== h.team && (o.zone === h.zone || dist(o, h) < 110));
    h.hidden = !!(cloak || steam);
  }
}

function heroPassives(h, dt) {
  if (!talent(h)) { /* not open yet */ }
  else if (h.def.id === 'guard' && !h.platesReady && state.time - h.lastDamagedAt > 7) {
    h.platesReady = true;
    addBuff(h, { id: 'plates', dur: 9999, shield: h.maxHp * 0.1 });
  }
  else if (h.def.id === 'medic') for (const o of state.heroes) if (o.alive && o.team === h.team && dist(o, h) < 650) heal(o, (2 + 0.5 * h.level) * dt, true, h);
  else if (h.def.id === 'pilot') {                         // Runway: a long walk charges the next attack
    h.run = h.buffs.some(b => b.id === 'runway') ? 0 : (h.run || 0) + Math.min(1000, Math.hypot(h.vx, h.vy)) * dt;
    if (h.run > 450) addBuff(h, { id: 'runway', dur: 6, haste: 0.12, empower: 16 + 6 * h.level });
  }
  if (has(h, 'titan') && state.time - h.lastDamagedAt > 5) heal(h, h.maxHp * 0.02 * dt, true);
  if (has(h, 'cloak')) {
    h.staticT += dt;
    if (h.staticT >= 1) {
      h.staticT = 0;
      for (const u of state.units.slice()) if (u.alive && u.team !== h.team && isSoft(u) && (u.team !== ROGUE || u.angry) && dist(u, h) < 250 + u.r) {
        dealDamage(h, u, 14 + 3 * h.level, 'proc');
        state.fx.push({ type: 'bolt', x: h.x, y: h.y, x2: u.x, y2: u.y, life: 0.16, t: 0, color: '#d8e8c8', seed: Math.random() * 1000 });
      }
    }
  }
}

function updateHero(h, dt) {
  if (h.gone) return;
  if (!h.alive) {
    if (h.ai && Math.floor(h.respawn) !== Math.floor(h.respawn - dt)) aiShop(h);   // once per second
    h.respawn -= dt;
    if (h.respawn <= 0) respawnHero(h);
    return;
  }
  const atHome = dist(h, FOUNTAIN[h.team]) < FOUNTAIN_R;
  h.hp = Math.min(h.maxHp, h.hp + (h.hpRegen + (atHome ? h.maxHp * 0.14 : 0)) * dt);
  h.mana = Math.min(h.maxMana, h.mana + (h.manaRegen + (atHome ? h.maxMana * 0.14 : 0)) * dt);
  if (atHome) h.stims = STIM.charges;
  earn(h, PASSIVE_GOLD * goldMul(h) * dt);
  for (let i = 0; i < 4; i++) if (h.cds[i] > 0) h.cds[i] = Math.max(0, h.cds[i] - dt);
  h.gadgetCd = Math.max(0, h.gadgetCd - dt); h.stimCd = Math.max(0, h.stimCd - dt);
  h.twinCd = Math.max(0, h.twinCd - dt * (1 + FLOW_TWIN * h.flow.rank) / (state.rules.cd || 1));
  h.atkTimer -= dt;
  h.swing = Math.max(0, h.swing - dt);
  heroPassives(h, dt);
  if (h.arts.length) artTick(h, dt);
  fountainBurn(h, dt);
  if (!h.alive) return;

  if (h.ai) aiUpdate(h, dt);
  if (!h.alive) return;
  if (stunned(h)) { walkInLove(h, dt); return; }

  if (h.dash) {
    const d = h.dash, s = d.speed * dt;
    h.x = clamp(h.x + d.dx * s, 40, WORLD_W - 40);
    h.y = clamp(h.y + d.dy * s, BAND_TOP, BAND_BOTTOM);
    if (Math.random() < 0.5) fxGhost(h);
    if (d.cut) for (const u of state.units.slice()) {
      if (!u.alive || u.team === h.team || !isSoft(u) || d.hit.has(u) || dist(u, h) > u.r + h.r + 22) continue;
      d.hit.add(u);
      cutHit(h, u, d);
      if (!u.alive && !d.car) h.cds[d.slot] = Math.min(h.cds[d.slot], 0.7);
    }
    d.t -= dt;
    if (d.t <= 0) {
      h.dash = null;
      const p = freeSpot(h.x, h.y, 26); h.x = p.x; h.y = p.y;
      if (d.onEnd) d.onEnd();
    }
    return;
  }
  if (h.recall) {
    if (h.moveTarget || h.attackTarget || h.amove) cancelRecall(h);
    else {
      h.recall.t += dt;
      if (h.recall.t >= h.recall.dur) {
        const f = homeSpot(h.team, h.slot);
        fxRing(h.x, h.y, 80, 10, 0.4, TEAM[h.team].light, 5); fxPillar(h.x, h.y, TEAM[h.team].main);
        h.x = f.x; h.y = f.y; h.px = f.x; h.py = f.y; h.recall = null;
        fxRing(h.x, h.y, 10, 90, 0.4, TEAM[h.team].light, 5); fxPillar(h.x, h.y, TEAM[h.team].main);
        forPlayer(h, () => sfx('recall'));
      }
      return;
    }
  }

  if (!h.ai && !h.clicks) { playerStep(h, dt); return; }
  // Bots, and players who play with the right mouse button.
  const idle = !h.ai && !h.amove;          // a player who did not choose a target: attack only from this place, and stay hidden
  let t = h.attackTarget;
  if (t && (!t.alive || t.invulnerable || !sees(h.team, t))) { t = h.attackTarget = null; h.autoTarget = false; }
  if (t && h.autoTarget && (idle ? h.hidden || !canHit(h, t) : !inRange(h, t, 160))) { t = h.attackTarget = null; h.autoTarget = false; }
  if (t) {
    if (canHit(h, t)) { h.nav = null; if (h.ai) tryAttack(h, t); else heroAttack(h, Math.atan2(t.y - h.y, t.x - h.x), t); }
    else walkTo(h, t.x, t.y, dt, h.range + t.r - 4);
  } else if (h.moveTarget) {
    if (walkTo(h, h.moveTarget.x, h.moveTarget.y, dt)) h.moveTarget = null;
  } else {
    // Nothing to do, or an attack move: attack the closest enemy in reach.
    const n = !idle ? nearestEnemy(h, h.range + 40, !!h.amove) : h.hold || h.hidden ? null : nearestEnemy(h, h.range, false, false, true);
    if (n) { h.attackTarget = n; h.autoTarget = true; }
    else if (h.amove && walkTo(h, h.amove.x, h.amove.y, dt)) h.amove = null;
  }
}

// A real player with aimed controls: walk with the stick, and shoot only when the player shoots.
const WISH_TIME = 0.45;        // seconds: a shot that comes a little too early waits for the next moment
function playerStep(h, dt) {
  h.moveTarget = null; h.amove = null; h.attackTarget = null; h.nav = null;
  if (h.steer) {
    const step = moveSpeed(h) * dt;
    h.x += h.steer.x * step; h.y += h.steer.y * step;
    if (state.time - h.shotAt > 0.3) h.facing = Math.atan2(h.steer.y, h.steer.x);
    h.moving = true; h.walk += step * Math.hypot(h.steer.x, h.steer.y);
  }
  shootWish(h);
}
function shootWish(h) {
  const w = h.wish;
  if (!w) return;
  if (state.time - w.at > WISH_TIME) { h.wish = null; return; }
  if (h.atkTimer > 0) return;
  h.wish = null;
  const shot = () => {
    const t = w.id ? state.units.find(u => u.id === w.id) : null, ok = t && t.alive && t.team !== h.team && canLock(t) && !t.invulnerable && sees(h.team, t) && canHit(h, t);
    heroAttack(h, ok ? Math.atan2(t.y - h.y, t.x - h.x) : w.a, ok ? t : null);
  };
  if (h.guest && w.lag) lookBack(h.guest, w, shot); else shot();          // the shot of a friend: see lag.js
}

function pickCreepTarget(c) {
  let best = null, bs = Infinity;
  for (const u of state.units) {
    if (!u.alive || u.team === c.team || u.team === ROGUE || u.invulnerable || !sees(c.team, u)) continue;
    const d = dist(c, u) - u.r;
    if (d > (u.slot === 'inner' || u.slot === 'beacon' ? 620 : 330)) continue;          // the roads end here, so a ghoul must look farther
    let s = d;
    if (u.kind === 'hero') s += 140; else if (!isSoft(u)) s += c.type === 'warden' ? -120 : 60;
    if (u === c.target) s -= 60;
    if (s < bs && !(isSoft(u) && wallBetween(c.x, c.y, u.x, u.y, 4))) { bs = s; best = u; }
  }
  return best;
}
function updateCreep(c, dt) {
  c.atkTimer -= dt;
  c.swing = Math.max(0, c.swing - dt);
  fountainBurn(c, dt);
  if (!c.alive) return;
  if (stunned(c)) { walkInLove(c, dt); return; }
  if (c.type === 'warden' && state.time - c.born < 1.4) return;   // it needs a moment to stand up
  c.retarget -= dt;
  if (c.retarget <= 0 || (c.target && (!c.target.alive || c.target.invulnerable || !sees(c.team, c.target)))) {
    c.retarget = 0.4 + Math.random() * 0.2;
    c.target = pickCreepTarget(c);
  }
  const t = c.target;
  if (t) {
    if (inRange(c, t)) {
      const ready = c.atkTimer <= 0;
      tryAttack(c, t);
      if (c.type === 'warden' && ready) { fxCrack(t.x, t.y, 70); fxRing(t.x, t.y, 20, 110, 0.3, TEAM[c.team].main, 7); sfxAt('stomp', c); state.shake = Math.max(state.shake, Math.abs(c.x - cam.x) < 800 ? 0.2 : 0); }
    } else stepToward(c, t.x, t.y, dt, c.range + t.r - 4);
  } else {
    const dir = c.team === DAWN ? 1 : -1, tx = c.x + dir * 140, ty = laneY(tx, c.lane) + c.laneOffset, q = pastTower(c, tx, ty);
    stepToward(c, q ? q.x : tx, q ? q.y : ty, dt);
  }
}

function updateTurret(u, dt) {
  u.life -= dt; u.atkTimer -= dt; u.swing = Math.max(0, u.swing - dt);
  if (u.life <= 0) { killUnit(u, null); return; }
  if (stunned(u)) return;
  const own = u.owner.attackTarget;
  const t = own && own.alive && own.team !== u.team && isSoft(own) && inRange(u, own) && sees(u.team, own) ? own : nearestEnemy(u, u.range);
  if (t) tryAttack(u, t);
}

/* ---------- neutral machines ---------- */
function alertCamp(u, by) {
  for (const o of u.camp ? u.camp.units : [u]) if (o.alive && !o.going) o.angry = o.angry && o.angry.alive ? o.angry : by;
}
function updateNeutral(u, dt) {
  u.atkTimer -= dt; u.swing = Math.max(0, u.swing - dt);
  if (stunned(u)) { walkInLove(u, dt); return; }
  if (u.roam) { updateRoamer(u, dt); return; }
  const boss = u.kind === 'boss', leash = boss ? 480 : 380;
  if (u.going) {
    u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.25 * dt);
    if (walkTo(u, u.home.x, u.home.y, dt, 4)) { u.going = false; u.angry = null; if (u.stray) u.alive = false; }
    return;
  }
  if (!u.angry) { if (boss && u.hp < u.maxHp && state.time - u.lastDamagedAt > 6) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.05 * dt); return; }
  // Attack the closest hero who is near the camp.
  let t = null, bd = Infinity;
  for (const h of state.heroes) {
    if (!h.alive || h.hidden || dist(h, u.home) > leash + 160) continue;
    const d = dist(h, u) - (h === u.angry ? 90 : 0);
    if (d < bd) { bd = d; t = h; }
  }
  if (!t || dist(u, u.home) > leash) { u.going = true; return; }
  if (boss) {
    u.slamAt -= dt; u.rocketAt -= dt;
    if (u.slamAt <= 0 && bd < 330) {
      u.slamAt = 8; u.atkTimer = Math.max(u.atkTimer, 1.2);
      spawnAoe({ src: u, x: u.x, y: u.y, r: 270, delay: 1, dmg: u.dmg * 1.5, stun: 0.6, color: '166,255,61', big: true, style: 'quake' }); sfxAt('charge', u);
    } else if (u.rocketAt <= 0) {
      u.rocketAt = u.hp < u.maxHp * 0.5 ? 6.5 : 10;
      for (const h of state.heroes) if (h.alive && dist(h, u) < 700) {
        spawnAoe({ src: u, x: h.x + h.vx * 0.5, y: h.y + h.vy * 0.5, r: 120, delay: 1.1, dmg: u.dmg, color: '255,120,70', style: 'rockets' });
        spawnAoe({ src: u, x: h.x + rand(-190, 190), y: h.y + rand(-190, 190), r: 110, delay: 1.35, dmg: u.dmg * 0.8, color: '255,120,70', style: 'rockets' });
      }
      sfxAt('throw', u);
    }
  }
  if (inRange(u, t)) tryAttack(u, t);
  else walkTo(u, t.x, t.y, dt, u.range + t.r - 6);
}

function updateTower(s, dt) {
  s.atkTimer -= dt;
  s.swing = Math.max(0, s.swing - dt);
  if (isBlackout()) { s.target = null; s.ramp = 0; return; }
  let tgt = s.target;
  if (tgt && (!tgt.alive || dist(s, tgt) > s.range + tgt.r || !guards(s, tgt) || !sees(s.team, tgt))) tgt = null;
  // A hero who hurts our hero near the tower becomes the first target.
  // With several attackers, stay on the current one, or take the closest.
  const attackers = state.heroes.filter(h => h.team !== s.team && h.alive && !h.hidden && state.time - h.lastHitHeroAt < 2 && dist(s, h) <= s.range + h.r && guards(s, h));
  if (attackers.length && !attackers.includes(tgt)) tgt = attackers.reduce((a, b) => (dist(s, b) < dist(s, a) ? b : a));
  if (!tgt) {
    let bd = Infinity, heroPick = null, hd = Infinity;
    for (const u of state.units) {
      if (!u.alive || u.team === s.team || u.team === ROGUE || !isSoft(u) || !sees(s.team, u)) continue;
      const d = dist(s, u);
      if (d > s.range + u.r || !guards(s, u)) continue;
      if (u.kind !== 'hero' && d < bd) { bd = d; tgt = u; }
      else if (u.kind === 'hero' && d < hd) { hd = d; heroPick = u; }
    }
    if (!tgt) tgt = heroPick;
  }
  if (tgt !== s.target) { s.target = tgt; s.ramp = 0; }
  if (tgt) {
    s.aim = Math.atan2(tgt.y - s.y, tgt.x - s.x);
    if (s.atkTimer <= 0) {
      s.atkTimer = s.atkCd; s.swing = 0.2;
      // Each shot on the same hero hurts more.
      const dmg = s.dmg * (tgt.kind === 'hero' ? 1 + 0.3 * Math.min(s.ramp, 4) : 1);
      s.ramp++;
      spawnHoming(s, tgt, dmg);
      sfxAt('tower', s);
    }
  }
}

function updateProjectiles(dt) {
  const list = state.projectiles;
  for (let i = list.length - 1; i >= 0; i--) if (stepShot(list[i], dt)) list.splice(i, 1);
}
// One shot flies a little. Returns true when it is over.
function stepShot(p, dt) {
  if (p.type === 'homing') {
    const t = p.tgt;
    if (!t.alive) return true;
    const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy), step = p.speed * dt;
    if (d > step + t.r * 0.6) { p.x += dx / d * step; p.y += dy / d * step; p.a = Math.atan2(dy, dx); return false; }
    dealDamage(p.src, t, p.dmg, 'attack', p.crit);
    if (p.src.type === 'widow' && t.kind === 'hero') addBuff(t, { id: 'slow', dur: 1.2, slow: 0.3 });          // sticky threads
    if (p.src.kind === 'hero' && !p.bounce) attackLanded(p.src, t, p.extra);
    fxSparks(t.x, t.y, p.color, p.big ? 10 : p.crit ? 9 : 3, p.crit ? 300 : 170, 4);
    if (p.big) fxRing(t.x, t.y, 6, 46, 0.22, p.color, 5);
    return true;
  }
  let done = false;
  for (let sub = 0; sub < 2 && !done; sub++) {
    const step = p.speed * dt / 2;
    p.x += p.dx * step; p.y += p.dy * step; p.traveled += step;
    for (const u of state.units) {
      if (!u.alive || p.hit.has(u.id)) continue;
      if (p.gift && u.team === p.team && u.kind === 'hero' && Math.hypot(u.x - p.x, u.y - p.y) <= p.radius + u.r) {          // the plane drops a shield for teammates
        p.hit.add(u.id); addBuff(u, { id: 'airdrop', dur: 5, shield: p.gift }); fxRing(u.x, u.y, 90, 40, 0.35, '#ffe3f1', 6);
      }
      if (u.guest && lagOf(u)) continue;          // a friend gets the time to dodge: see lateShots in lag.js
      if (shotTouches(p, u) && shotLands(p, u)) { done = true; break; }
    }
    if (p.basic && !done && inWall(p.x, p.y, 0)) { fxSparks(p.x, p.y, '#cdb58a', 3, 120, 3); done = true; }
    if (p.traveled >= p.range) done = true;
  }
  if (done) shotEnds(p);
  return done;
}
const shotTouches = (p, u) => u.team !== p.team && (isSoft(u) || p.basic) && !flying(u) && Math.hypot(u.x - p.x, u.y - p.y) <= p.radius + u.r * (isSoft(u) ? 1 : 0.8);
// A straight shot meets a unit. Returns true when the shot stops there.
function shotLands(p, u) {
  if (p.basic) { shotHit(p, u); fxSparks(p.x, p.y, p.color, p.crit ? 9 : 4, p.crit ? 300 : 190, 4); return true; }
  if (p.boom) return true;
  p.hit.add(u.id);
  applyHit(p, u);
  fxSparks(u.x, u.y, p.color, 6, 220, 5);
  return !p.pierce;
}
function shotEnds(p) {
  if (!p.boom) return;
  blast({ src: p.src, x: p.x, y: p.y, r: p.boom, dmg: p.dmg }); fxExplode(p.x, p.y, p.boom * 0.5, p.color); sfxAt('pop', p);
}
function updateAoes(dt) {
  for (let i = state.aoes.length - 1; i >= 0; i--) {
    const a = state.aoes[i];
    if (a.follow && a.src.alive) { a.x = a.src.x; a.y = a.src.y; }
    a.t += dt;
    if (a.t >= a.delay) {
      state.aoes.splice(i, 1);
      blast(a);
      const col = `rgb(${a.color})`;
      fxRing(a.x, a.y, a.r * 0.3, a.r, 0.4, col, 8);
      if (a.style === 'rockets') { for (let k = 0; k < (a.big ? 6 : 2); k++) { const q = rand(0, TAU), d = rand(0, a.r * 0.75); fxExplode(a.x + Math.cos(q) * d, a.y + Math.sin(q) * d, a.big ? 60 : 44, col); } }
      else fxSparks(a.x, a.y, col, a.big ? 34 : 16, a.r * 2.2, 7);
      if (a.dust) drop(a.x, a.y, 'star', 16);
      if (a.style === 'release') { for (let k = 0; k < 6; k++) { const q = k * TAU / 6, d = a.r * 0.6; fxExplode(a.x + Math.cos(q) * d, a.y + Math.sin(q) * d, 54, k % 2 ? '#f4ead0' : '#ff9f86'); } addText(a.x, a.y - 30, 'Out now!', '#ffe3ea', 52, true); }
      if (a.style === 'wink') state.fx.push({ type: 'hearts', x: a.x, y: a.y, r: a.r, life: 1.2, t: 0, seed: Math.floor(rand(0, 999)) });
      if (a.style === 'hammer') { state.fx.push({ type: 'hammer', x: a.x, y: a.y, r: a.r * 0.4, life: 1.6, t: 0 }); state.fx.push({ type: 'hearts', x: a.x, y: a.y, r: a.r, life: 1.5, t: 0, seed: Math.floor(rand(0, 999)) }); fxCrack(a.x, a.y, a.r * 0.8); addText(a.x, a.y - a.r * 0.7, 'Bonk!', '#ffe3ea', 56, true); sfxAt('bonk', a); }
      if (a.style === 'haggis') fxDebris(a.x, a.y, 9, '#e89654');
      if (a.style === 'luggage') { fxDebris(a.x, a.y, 14, '#ff8fc8'); fxSmoke(a.x, a.y, 4, 80); }
      if (a.style === 'quake') { fxCrack(a.x, a.y, a.r * 0.9); fxDebris(a.x, a.y, 16, '#a09b92'); }
      state.fx.push({ type: 'flash', x: a.x, y: a.y, r: a.r * 1.2, life: 0.3, t: 0, color: col });
      if (a.big) { state.shake = Math.max(state.shake, Math.abs(a.x - cam.x) < 1000 ? 0.4 : 0); shockwave(a.x, a.y, 0.8); }
      if (a.style !== 'pop') scorch(a.x, a.y, a.r * 0.7);
      if (a.big) kick(0.035, 0, a.x);
      sfxAt(a.style === 'ice' ? 'ice' : a.style === 'pop' ? 'pop' : a.style === 'haggis' ? 'splat' : a.style === 'wink' ? 'kiss' : 'boom', a);
    }
  }
  for (let i = state.lasers.length - 1; i >= 0; i--) {
    const l = state.lasers[i], h = l.src;
    l.t += dt;
    if (l.t >= l.dur || (!h.alive && l.t < 0)) { state.lasers.splice(i, 1); continue; }
    // It follows the pointer of the player, or the enemy that the bot fights.
    let aim = null;
    if (h === state.player) { if (h.alive) aim = laserAim(); } else if (h.guest) { if (h.alive) aim = h.pointer; }
    else { const foe = nearestFoe(l, h.team); if (foe && dist(foe, l) < 700) aim = foe; }
    if (aim) { const d = Math.hypot(aim.x - l.x, aim.y - l.y), s = Math.min(d, l.speed * dt); if (d > 1) { l.x += (aim.x - l.x) / d * s; l.y += (aim.y - l.y) / d * s; } }
    if (l.t < 0) continue;
    l.tick -= dt;
    if (l.tick <= 0) {
      l.tick += 0.25;
      blast({ src: h, x: l.x, y: l.y, r: l.r * 0.85, dmg: l.dps * 0.25, slow: 0.2, slowDur: 0.4 });
      fxSparks(l.x, l.y, '#f0c860', 6, 380, 6); fxSmoke(l.x, l.y, 1, 60, true);
      if (Math.abs(l.x - cam.x) < 900) state.shake = Math.max(state.shake, 0.14);
    }
  }
}
function updateFx(dt) {
  for (let i = state.fx.length - 1; i >= 0; i--) {
    const f = state.fx[i];
    f.t += dt;
    if (f.type === 'spark') { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92; }
    else if (f.type === 'debris') { f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vz -= 620 * dt; f.rot += f.spin * dt; if (f.z < 0) { f.z = 0; f.vz *= -0.35; f.vx *= 0.5; f.vy *= 0.5; f.spin *= 0.5; } }
    else if (f.type === 'voxel') { if (f.t > 0) { f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vz += 90 * dt; } }
    else if (f.type === 'casing') { f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vz -= 700 * dt; f.rot += 18 * dt; if (f.z < 0) { f.z = 0; f.vz *= -0.4; f.vx *= 0.5; f.vy *= 0.5; } }
    else if (f.type === 'smoke') { f.x += f.vx * dt; f.y += f.vy * dt; }
    else if (f.type === 'cow') { f.x += f.v * dt; f.y = laneY(f.x, f.lane) + f.off; }
    else if ((f.type === 'say' || f.type === 'sunset' || f.type === 'palms') && f.h && f.h.alive) { f.x = f.h.x; f.y = f.h.y; }
    if (f.t >= f.life) state.fx.splice(i, 1);
  }
  if (state.fx.length > 700) state.fx.splice(0, state.fx.length - 700);
  for (let i = state.texts.length - 1; i >= 0; i--) {
    const t = state.texts[i];
    t.t += dt; t.y -= 52 * dt; t.x += t.vx * dt;
    if (t.t >= t.life) state.texts.splice(i, 1);
  }
  for (let i = state.shocks.length - 1; i >= 0; i--) { const s = state.shocks[i]; s.t += dt; if (s.t >= s.life) state.shocks.splice(i, 1); }
  state.shake = Math.max(0, state.shake - dt * 1.6);
  state.hurt = Math.max(0, state.hurt - dt * 1.3);
}

function resolveCollisions() {
  // Sorted from left to right, so each unit only looks at the ones close to it.
  const mob = [];
  for (const u of state.units) if (u.alive && isSoft(u) && u.kind !== 'twin') mob.push(u);
  mob.sort((a, b) => a.x - b.x);
  const weight = u => (u.kind === 'boss' || u.kind === 'turret' ? 60 : u.type === 'warden' || u.roam ? 20 : u.kind === 'hero' ? 3 : u.type === 'enforcer' || u.type === 'widow' ? 4 : 1);
  for (let i = 0; i < mob.length; i++) {
    const a = mob[i];
    if (a.dash) continue;
    for (let j = i + 1; j < mob.length; j++) {
      const b = mob[j];
      if (b.x - a.x > 125) break;
      if (b.dash) continue;
      const dx = b.x - a.x, dy = b.y - a.y, min = (a.r + b.r) * 0.85;
      if (dx > min || dx < -min || dy > min || dy < -min) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      if (d2 < 0.01) { b.x += 1; continue; }
      const d = Math.sqrt(d2), push = min - d, wa = weight(a), wb = weight(b);
      const fa = wb / (wa + wb), fb = wa / (wa + wb), nx = dx / d, ny = dy / d;
      a.x -= nx * push * fa; a.y -= ny * push * fa;
      b.x += nx * push * fb; b.y += ny * push * fb;
    }
  }
  for (const team of [DAWN, DUSK]) for (const s of structuresOf(team)) {
    if (!s.alive) continue;
    for (const u of mob) {
      const dx = u.x - s.x, dy = u.y - s.y, min = s.r + u.r * 0.6;
      if (dx > min || dx < -min) continue;
      const d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d < 0.01) { u.x += min; continue; }
      // Push out, and slide a little to the side so units walk around buildings.
      u.x = s.x + dx / d * min - dy / d * 1.5;
      u.y = s.y + dy / d * min + dx / d * 1.5;
    }
  }
  for (const u of mob) {
    if (!u.dash) for (const b of BLOCKS) {
      if (u.x < b.x - 30 || u.x > b.x + b.w + 30) continue;
      const pad = Math.min(u.r, 30) * 0.8, cx = clamp(u.x, b.x, b.x + b.w), cy = clamp(u.y, b.y, b.y + b.h), dx = u.x - cx, dy = u.y - cy;
      if (dx > pad || dx < -pad || dy > pad || dy < -pad) continue;
      const d = Math.hypot(dx, dy);
      if (d >= pad) continue;
      if (d < 0.01) { const p = freeSpot(u.x, u.y, pad); u.x = p.x; u.y = p.y; }
      else { u.x = cx + dx / d * pad; u.y = cy + dy / d * pad; }
    }
    if (!u.dash && u.x > PARK_X - 40 && u.x < WORLD_W - PARK_X + 40) for (const o of ROUNDS) {          // trees
      if (o.x < u.x - 130) continue;
      if (o.x > u.x + 130) break;
      const min = o.r + Math.min(u.r, 30) * 0.8, dx = u.x - o.x, dy = u.y - o.y;
      if (dy > min || dy < -min) continue;
      const d = Math.hypot(dx, dy); if (d >= min) continue;
      if (d < 0.01) { u.x += min; continue; }
      u.x = o.x + dx / d * min; u.y = o.y + dy / d * min;
    }
    u.x = clamp(u.x, 40, WORLD_W - 40);
    u.y = clamp(u.y, BAND_TOP, BAND_BOTTOM);
  }
}

/* =====================================================================
   Shop
   ===================================================================== */
const canShop = h => h.level >= UNLOCK.shop && (!h.alive || dist(h, FOUNTAIN[h.team]) < FOUNTAIN_R);
// What an item costs now. Parts that the hero already has make an upgrade cheaper.
function priceOf(h, id) {
  const it = ITEMS[id], bag = h.items.slice(), used = [];
  let price = it.cost;
  for (const part of it.from || []) {
    const i = bag.indexOf(part);
    if (i >= 0) { bag.splice(i, 1); used.push(part); price -= ITEMS[part].cost; }
  }
  return { price, used, bag };
}
// anywhere: do not check if the hero stands in the shop.
function buyProblem(h, id, anywhere) {
  const it = ITEMS[id], { price, bag } = priceOf(h, id);
  if (h.level < UNLOCK.shop && !anywhere) return `The shop opens at level ${UNLOCK.shop}.`;
  if (it.boots && bag.some(o => ITEMS[o].boots)) return 'You can wear only one pair of shoes.';
  if (it.from && bag.includes(id)) return 'You can have only one of each upgrade.';
  if (bag.length >= 6) return 'All 6 slots are full. Sell something first.';
  if (h.gold < price) return `You need ${Math.ceil(price - h.gold)} more dollars.`;
  if (!anywhere && !canShop(h)) return `You can buy only at home. ${sticksOn() ? 'Tap Home' : 'Press B'} to go there.`;
  return '';
}
function buyItem(h, id) {
  if (buyProblem(h, id)) return false;
  const { price, bag } = priceOf(h, id);
  h.gold -= price;
  h.items = [...bag, id];
  recomputeStats(h);
  return true;
}
const sellPrice = id => Math.round(ITEMS[id].cost * SELL_PART);
function sellItem(h, slot) {
  const id = h.items[slot];
  if (!id || !canShop(h)) return false;
  h.items.splice(slot, 1);
  h.gold += sellPrice(id);
  recomputeStats(h);
  return true;
}
// The next thing to buy from a list of upgrades: the upgrade itself, or a part for it.
function nextBuy(h, build) {
  const id = build.find(b => !has(h, b));
  if (!id) return null;
  if (!buyProblem(h, id, true)) return id;
  const missing = ITEMS[id].from.slice();
  for (const u of priceOf(h, id).used) missing.splice(missing.indexOf(u), 1);
  return missing.sort((x, y) => ITEMS[y].cost - ITEMS[x].cost).find(q => !buyProblem(h, q, true)) || null;
}

/* =====================================================================
   Main update
   ===================================================================== */
function update(dt) {
  if (state.over) { updateFx(dt); return; }
  state.time += dt;
  if (state.night) updateNight(dt);
  else {
    state.waveTimer -= dt;
    if (state.waveTimer <= 0) { spawnWave(); state.waveTimer = WAVE_EVERY; }
  }
  refreshInvulnerable();
  updateHidden();
  updateEvents(dt);
  // New units can join while these loops run. They wait for the next step.
  const units = state.units, count = units.length;
  let dead = false;
  for (let i = 0; i < count; i++) {
    const u = units[i];
    if (u.flash > 0) u.flash = Math.max(0, u.flash - dt);
    u.moving = false;
    if (u.alive && u.buffs.length) updateBuffs(u, dt);
  }
  for (let i = 0; i < count; i++) {
    if (state.over) break;   // a Beacon fell in this step, so nobody has anything left to do
    const u = units[i];
    if (u.kind === 'hero') updateHero(u, dt);
    else if (!u.alive) continue;
    else if (u.kind === 'creep') updateCreep(u, dt);
    else if (u.kind === 'turret') updateTurret(u, dt);
    else if (u.kind === 'twin') updateTwin(u, dt);
    else if (u.team === ROGUE) updateNeutral(u, dt);
    else updateTower(u, dt);
  }
  resolveCollisions();
  updateProjectiles(dt);
  updateAoes(dt);
  updateFx(dt);
  updateFlow(dt);
  for (const h of state.heroes) if (h.alive) recordTape(h);
  for (const u of units) {
    settleJolt(u, dt);
    u.vx = (u.x - u.px) / dt; u.vy = (u.y - u.py) / dt;
    u.px = u.x; u.py = u.y;
    if (!u.alive && u.kind !== 'hero' && isSoft(u)) dead = true;
  }
  if (dead) state.units = units.filter(u => u.alive || u.kind === 'hero' || !isSoft(u));
}

/* =====================================================================
   Making a match
   ===================================================================== */
// Heroes for one team. The first ones can be given. Teams get at least one close fighter and not more than one medic.
function draftTeam(first, size, avoid) {
  const team = first.slice();
  const pool = shuffled(HERO_IDS).filter(id => !first.includes(id) && id !== avoid);
  const melee = id => HEROES[id].role === 'melee';
  while (team.length < size) {
    const last = team.length === size - 1;
    const id = pool.find(o => !team.includes(o) && (size === 1 || ((!last || team.some(melee) || melee(o)) && !(HEROES[o].role === 'support' && team.some(t => HEROES[t].role === 'support')))));
    team.push(id);
  }
  return team;
}
function newMatch(mode, opts = {}) {
  const type = MODES[opts.type] ? opts.type : 'team', rules = MODES[type], size = opts.crew ? placesIn(type) : rules.size;
  resetState();
  state.mode = mode; state.type = type; state.diff = opts.diff || 'normal'; state.size = size; state.rules = rules;
  state.park = newPark(rules.park || 1, !!rules.night);
  if (rules.bossFirst) state.bossAt = rules.bossFirst;
  if (rules.trainFirst) state.train.at = rules.trainFirst;
  if (rules.darkFirst) state.blackout.at = rules.darkFirst;
  if (rules.night) { state.night = newNight(); state.bossAt = Infinity; }
  for (const team of [DAWN, DUSK]) {
    const L = structureLayout(team);
    state.struct[team] = {};
    for (const slot in L) state.struct[team][slot] = makeStructure(slot === 'beacon' ? 'beacon' : 'tower', team, L[slot], slot);
    state.units.push(...structuresOf(team));
  }
  state.camps = CAMPS.map(c => ({ ...c, units: [], at: CAMP_FIRST }));
  const foeCfg = DIFFS[opts.diff || 'normal'], mateCfg = Object.assign({}, foeCfg, { goldMul: 1 }), play = mode === 'play';
  // The real players are the first heroes of the left team. opts.crew: a list of them, when friends play together.
  const people = !play ? [] : opts.crew || [{ hero: opts.hero, gadget: opts.gadget, paint: opts.paint }];
  const crews = opts.teams || [draftTeam(people.map(q => q.hero), size), rules.night ? [] : draftTeam([], size, size === 1 ? opts.hero : null)];
  state.heroes = []; state.mateCfg = mateCfg;
  crews.forEach((ids, team) => ids.forEach((id, i) => {
    const who = team === DAWN && people[i];
    const h = makeHero(id, team, who ? null : team === DAWN ? mateCfg : foeCfg, i, who ? { gadget: who.gadget, look: (PAINTS[who.paint] || {}).look, nick: who.nick, guest: who.guest } : {});
    state.heroes.push(h);
  }));
  state.player = play ? state.heroes[opts.me || 0] : null;
  if (state.player) state.flow = state.player.flow;       // the Flow that is on the screen
  state.units.push(...state.heroes);
  refreshInvulnerable();
  ui.paused = false; ui.hover = null; ui.marker = null; ui.previewRange = 0; ui.aim = -1; ui.amove = false; ui.cine = null; ui.queued = null; ui.offer = null; ui.offerAt = 0; ui.lastMod = null;
  Object.assign(cam, { punch: 0, kx: 0, ky: 0 });
}
