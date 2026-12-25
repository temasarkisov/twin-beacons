'use strict';
/* =====================================================================
   Helpers, world layout and all game numbers.
   Files load in this order: data, game, twin, street, park, bots, orders, audio, post, world, units, juice, forest, portraits, ui, relay, net, lag, pwa, main.
   They share one global scope, so there is nothing to build.
   ===================================================================== */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pick = list => list[Math.floor(Math.random() * list.length)];
const $ = id => document.getElementById(id);
const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function seeded(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const store = {
  get(key, fallback) { try { const v = localStorage.getItem('twinBeacons.' + key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
  set(key, value) { try { localStorage.setItem('twinBeacons.' + key, JSON.stringify(value)); } catch (e) { /* storage can be blocked */ } },
};

/* =====================================================================
   World layout
   ===================================================================== */
const WORLD_W = 6400, WORLD_H = 2800, MID_X = WORLD_W / 2, LANE_MID_Y = WORLD_H / 2;
const BAND_TOP = 250, BAND_BOTTOM = WORLD_H - 250;   // everybody stays between these lines
const PHONE_VIEW_H = 720;                    // the same on a phone
const VIEW_H = 1060;                         // how many world units fit on screen from top to bottom
const DAWN = 0, DUSK = 1, ROGUE = 2;         // the player is always on the Dawn team; Rogue monsters belong to nobody
const MAX_LEVEL = 18;
const FOUNTAIN_R = 330;
const WAVE_EVERY = 22;
const PASSIVE_GOLD = 0.7;                    // almost all money comes from last hits
const START_GOLD = 0;
const TEAM = [
  { name: 'Dawn', main: '#ffb03a', dark: '#7a4510', light: '#ffe6b0', rgb: '255,176,58' },
  { name: 'Dusk', main: '#a765ff', dark: '#40206e', light: '#dcc4ff', rgb: '167,101,255' },
  { name: 'Rogue', main: '#7fd08a', dark: '#24503a', light: '#d2f2d0', rgb: '127,208,138' },
];
const BRASS = '#e9c46a';     // the color of things you can press or should look at

// Three roads: 0 north, 1 middle, 2 south. They start at one Beacon, run side by side, and meet again at the other Beacon.
// The map is the same for both teams if you turn it by 180 degrees.
const LANES = [0, 1, 2], LANE_NAMES = ['north', 'middle', 'south'];
const LANE_GAP = 980, LANE_HALF = 105;       // from the middle of one road to the next one; half of the width of a road
const BASE_X = 1600;                         // the roads run side by side between this line and the same line on the other side
const BEACON_X = 700, TOWER_X = 2440;
const easeIn = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const laneY = (x, lane = 1) => LANE_MID_Y + 32 * Math.sin((x - MID_X) / MID_X * Math.PI)
  + (lane - 1) * LANE_GAP * easeIn((Math.min(x, WORLD_W - x) - BEACON_X) / (BASE_X - BEACON_X));
// The road that is closest to a place.
const laneOf = o => LANES.reduce((a, b) => (Math.abs(o.y - laneY(o.x, b)) < Math.abs(o.y - laneY(o.x, a)) ? b : a), 1);
const offRoad = (x, y) => LANES.every(l => Math.abs(y - laneY(x, l)) > LANE_HALF);
const FOUNTAIN = [
  { x: 250, y: laneY(250) },
  { x: WORLD_W - 250, y: laneY(WORLD_W - 250) },
];
function structureLayout(team) {
  // Written for Dawn, then turned for Dusk. t0, t1, t2: one tower on each road. inner: the last tower, in front of the Beacon.
  const at = (x, y) => (team === DAWN ? { x, y } : { x: WORLD_W - x, y: WORLD_H - y }), lane = l => (team === DAWN ? l : 2 - l);
  return {
    beacon: at(BEACON_X, laneY(BEACON_X)),
    inner: at(1130, laneY(1130)),
    ['t' + lane(0)]: at(TOWER_X, laneY(TOWER_X, 0)),
    ['t' + lane(1)]: at(TOWER_X, laneY(TOWER_X, 1)),
    ['t' + lane(2)]: at(TOWER_X, laneY(TOWER_X, 2)),
  };
}

// City blocks are walls: [x, y, width, depth, height]. Written for the Dawn half, then turned for the Dusk half.
// They fill the corners behind the outer roads.
const HALF_BLOCKS = [
  [120, 300, 380, 230, 190], [580, 290, 340, 210, 150], [1000, 300, 230, 190, 120], [130, 640, 350, 230, 140],
  [120, 2270, 380, 230, 150], [580, 2300, 340, 210, 190], [1000, 2310, 230, 190, 140], [130, 1930, 350, 230, 120],
];
const turned = b => [WORLD_W - b[0] - b[2], WORLD_H - b[1] - b[3], b[2], b[3], b[4]];
const BLOCKS = [...HALF_BLOCKS, ...HALF_BLOCKS.map(turned)].map(([x, y, w, d, h], i) => ({ x, y, w, h: d, z: h, i, half: i < HALF_BLOCKS.length ? DAWN : DUSK }));

/* =====================================================================
   The Old Park: a big haunted forest between the three roads
   ===================================================================== */
// Everything here is written for the Dawn half: the park north of the middle road (y about 910) and the one south of it (y about 1890).
const flip = o => ({ ...o, x: WORLD_W - o.x, y: WORLD_H - o.y });          // the same place on the other side of the map
const PARK_X = 1240;                         // here the park begins
// How deep a place is inside of the park. Less than 0: outside.
const parkDepth = (x, y) => Math.min(Math.min(x, WORLD_W - x) - PARK_X, y - laneY(x, 0) - LANE_HALF - 46, laneY(x, 2) - y - LANE_HALF - 46, Math.abs(y - laneY(x, 1)) - LANE_HALF - 46);
const inPark = (x, y) => parkDepth(x, y) > 0;
// Trails: lists of places. Heroes run fast on them, and no tree stands there.
const HALF_TRAILS = [
  // north: the long trail, and the ways between the roads
  [[1330, 1030], [1500, 960], [1800, 890], [2120, 940], [2450, 900], [2800, 880], [MID_X, 910]],
  [[1850, 480], [1800, 890], [1880, 1340]],
  [[2120, 940], [2240, 1150], [2170, 1340]],
  [[2600, 480], [2640, 690], [2800, 880], [2690, 1120], [2760, 1340]],
  [[2120, 480], [2070, 650], [2120, 940]],
  // south
  [[1330, 1770], [1560, 1850], [1850, 1930], [2170, 1870], [2500, 1900], [2850, 1930], [MID_X, 1890]],
  [[1800, 2320], [1850, 1930], [1780, 1460]],
  [[2240, 2320], [2280, 2120], [2170, 1870], [2210, 1460]],
  [[2700, 2320], [2750, 2130], [2850, 1930], [2670, 1690], [2730, 1460]],
];
const TRAIL_HALF = 62;
const TRAILS = [...HALF_TRAILS, ...HALF_TRAILS.map(t => t.map(([x, y]) => [WORLD_W - x, WORLD_H - y]))];
function trailDist(x, y) {
  let best = Infinity;
  for (const t of TRAILS) for (let i = 1; i < t.length; i++) {
    const [ax, ay] = t[i - 1], [bx, by] = t[i];
    if (x < Math.min(ax, bx) - 400 || x > Math.max(ax, bx) + 400) continue;
    const dx = bx - ax, dy = by - ay, k = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1), d = Math.hypot(ax + dx * k - x, ay + dy * k - y);
    if (d < best) best = d;
  }
  return best;
}

// Shops in the park. Each half has both of them. zora: artifacts, tiger: the black market.
const HALF_STORES = [{ kind: 'tiger', x: 2450, y: 800, r: 200 }, { kind: 'zora', x: 2500, y: 2010, r: 200 }];
const STORES = [...HALF_STORES.map(o => ({ ...o, team: DAWN })), ...HALF_STORES.map(o => ({ ...flip(o), team: DUSK }))];
// Old altars: stand there to light one for your team.
const HALF_ALTARS = [{ x: 2800, y: 880 }];
const ALTARS = [...HALF_ALTARS, ...HALF_ALTARS.map(flip)].map(o => ({ ...o, r: 130 }));
// Big old things that nobody took away. They are walls too. r: how wide.
const HALF_SIGHTS = [{ kind: 'carousel', x: 1530, y: 880, r: 96 }, { kind: 'angel', x: 1560, y: 1950, r: 44 }, { kind: 'tomb', x: 2160, y: 2010, r: 58 }, { kind: 'greenhouse', x: 2330, y: 1190, r: 62 }, { kind: 'angel', x: 2920, y: 2040, r: 40 }];
const SIGHTS = [...HALF_SIGHTS, ...HALF_SIGHTS.map(flip)];

// Fog hides a hero from enemies who are outside of it.
const HALF_STEAM = [[1960, 1130, 92], [2640, 1010, 88], [2010, 2060, 92], [2960, 1720, 92], [3010, 1090, 84]];
const STEAM = [...HALF_STEAM, ...HALF_STEAM.map(([x, y, r]) => [WORLD_W - x, WORLD_H - y, r])].map(([x, y, r]) => ({ x, y, r }));

// Camps of stray monsters. Each team has six on its own side: two in the old town behind the roads, four in the park.
const HALF_CAMPS = [
  { x: 1040, y: 700, type: 'scrap', respawn: 75 },
  { x: 1040, y: 2090, type: 'scrap', respawn: 75 },
  { x: 2010, y: 650, type: 'hound', respawn: 85 },
  { x: 2240, y: 1150, type: 'enforcer', respawn: 100 },
  { x: 2280, y: 2130, type: 'widow', respawn: 100 },
  { x: 1800, y: 1650, type: 'hound', respawn: 85 },
];
const CAMPS = [...HALF_CAMPS.map(c => ({ ...c, team: DAWN })), ...HALF_CAMPS.map(c => ({ ...flip(c), team: DUSK }))];
const CAMP_FIRST = 120;
const BOSS_PITS = [{ x: MID_X, y: 1890 }, { x: MID_X, y: 910 }];
const HALF_POWERS = [{ x: 2850, y: 1930 }, { x: MID_X - 190, y: 1130 }];
const POWER_SPOTS = [...HALF_POWERS, ...HALF_POWERS.map(flip)];
// Free places where something can fall from the sky.
const HALF_CLEARINGS = [[1700, 900], [2120, 940], [2640, 690], [2690, 1130], [1850, 1930], [1700, 1890], [2170, 1870], [2670, 1690], [2760, 2130], [3010, 1900], [3000, 895]];
const CLEARINGS = [...HALF_CLEARINGS, ...HALF_CLEARINGS.map(([x, y]) => [WORLD_W - x, WORLD_H - y])].map(([x, y]) => ({ x, y }));

// Trees are round walls. They are planted by a fixed plan, so every computer has the same forest. tone, kind and turn are only for the picture.
const TREES = (() => {
  const R = seeded(1938), out = [], open = [];
  for (const o of STORES) open.push([o.x, o.y, 150]);
  for (const o of ALTARS) open.push([o.x, o.y, 140]);
  for (const o of SIGHTS) open.push([o.x, o.y, o.r + (o.kind === 'carousel' ? 110 : 60)]);
  for (const o of CAMPS) open.push([o.x, o.y, 128]);
  for (const o of BOSS_PITS) open.push([o.x, o.y, 210]);
  for (const o of STEAM) open.push([o.x, o.y, o.r + 6]);
  for (const o of POWER_SPOTS) open.push([o.x, o.y, 70]);
  const add = o => { out.push(o, { ...flip(o), turn: o.turn + Math.PI }); };
  for (let i = 0; i < 26000; i++) {
    const near = R() < 0.7 && out.length ? out[Math.floor(R() * out.length)] : null, big = R(), r = i < 5000 ? 46 + big * 34 : 24 + big * 24, a = R() * TAU;
    // most trees grow close to another one, so there are thick woods and open places
    const x = near ? near.x + Math.cos(a) * (near.r + r - 8) : PARK_X + R() * (MID_X - PARK_X), y = near ? near.y + Math.sin(a) * (near.r + r - 8) : BAND_TOP + R() * (BAND_BOTTOM - BAND_TOP), seed = Math.floor(R() * 1e6), turn = R() * TAU, k = R(), tone = R();
    if (parkDepth(x, y) < r * 0.75 - 24 || x > MID_X - 150 - r) continue;          // the canal and the track are free
    if (trailDist(x, y) < TRAIL_HALF + r * 0.9 || open.some(([p, q, d]) => Math.hypot(x - p, y - q) < d + r)) continue;
    if (out.some(t => { const d = Math.hypot(x - t.x, y - t.y) - r - t.r; return d < -16 || (d > 3 && d < 58); })) continue;          // trees touch, or there is a real way between them
    // near the canal most trees are dead
    add({ x, y, r, seed, turn, tone, kind: k < 0.1 + 0.4 * clamp((x - 2300) / 900, 0, 1) ? 'dead' : k > 0.86 ? 'pine' : 'leaf' });
  }
  return out.sort((a, b) => a.x - b.x).map(t => ({ ...t, half: t.x < MID_X ? DAWN : DUSK }));
})();
// All round walls together: trees, old things, and the houses of the shops (they stand behind the place where you buy).
const storeHouse = s => ({ x: s.x, y: s.y + (s.y < laneY(s.x, 1) ? -1 : 1) * 86 });
const ROUNDS = [...TREES, ...SIGHTS, ...STORES.map(s => ({ ...storeHouse(s), r: s.kind === 'zora' ? 62 : 74 }))].map(({ x, y, r }) => ({ x, y, r })).sort((a, b) => a.x - b.x);

/* =====================================================================
   What comes when. A match starts with only ghouls, walking and the basic attack.
   ===================================================================== */
// The level at which a hero gets each thing. The abilities have their own number (unlock), see HEROES:
// 2, 5, 8 and 10. So every level from 2 to 11 brings one new thing.
const UNLOCK = { shop: 3, flask: 4, talent: 6, swing: 6, twin: 7, pact: 9, relic: 11 };
// Map events (seconds)
const BOSS_FIRST = 420, BOSS_AGAIN = 210;
const POWER_FIRST = 180, POWER_AGAIN = 70;
const BLACKOUT_FIRST = 540, BLACKOUT_AGAIN = 210, BLACKOUT_WARN = 10, BLACKOUT_TIME = 14;
// The park wakes up step by step: one new thing at a time, and later many of them together. first, again: seconds. Rush has everything two times sooner.
const PARK = {
  chest: { first: 120, again: 38, time: 2.4, r: 74 },          // a coffin full of money. time: how long you must stand there
  zora: { first: 200 }, tiger: { first: 300 },
  altar: { first: 250, time: 4, power: 0.05, gold: 0.8 },
  truck: { first: 345, again: 65, speed: 112 },
  rider: { first: 400, again: 70, stay: 80 },
  parade: { first: 440, again: 85, speed: 150, half: 380 },
  peddler: { first: 490, again: 80, stay: 48, cut: 0.6 },
  moon: { first: 535, again: 120, time: 30, speed: 1.2, dmg: 1.25, gold: 2 },
  stars: { first: 590, again: 85, time: 15 },
};
const EVENT_SHOW = 45;       // the screen shows an event only this many seconds before its first time

/* =====================================================================
   Items. Parts are cheap. An upgrade is made from two parts and has a special effect.
   ===================================================================== */
const ITEMS = {
  blade:  { name: 'Switchblade',  cost: 350, text: '+16 attack damage',                stats: { dmg: 16 } },
  servo:  { name: 'Quick Gloves',  cost: 400, text: '+20% attack speed',                stats: { as: 0.2 } },
  lens:   { name: 'Third Eye',    cost: 400, text: '+15% chance for a critical hit (175% damage)', stats: { crit: 0.15 } },
  leech:  { name: 'Blood Vial', cost: 450, text: 'Attacks heal you for 10% of the damage', stats: { leech: 0.1 } },
  chip:   { name: 'Tarot Card',   cost: 400, text: '+20% ability damage',              stats: { sp: 0.2 } },
  cell:   { name: 'Spirit Candle', cost: 300, text: '+200 spirit, +3 spirit per second', stats: { mana: 200, manaRegen: 3 } },
  heart:  { name: 'Saint Heart',  cost: 350, text: '+220 health, heals 3 per second',  stats: { hp: 220, hpRegen: 3 } },
  plate:  { name: 'Iron Vest', cost: 400, text: 'Take 10% less damage',             stats: { armor: 0.1 } },
  boots:  { name: 'Dance Shoes',  cost: 300, text: '+25 move speed',                   stats: { speed: 25 }, boots: true },

  katana:   { name: 'Cursed Sabre', cost: 1650, from: ['blade', 'leech'], text: '+42 attack damage, attacks heal you for 16%',
    effect: 'Blood Price: below 40% health, attacks heal you twice as much.', stats: { dmg: 42, leech: 0.16 } },
  gauntlet: { name: 'Storm Knuckles', cost: 1650, from: ['servo', 'blade'], text: '+26 attack damage, +35% attack speed',
    effect: 'Storm: every 4th attack sends lightning to 3 more enemies.', stats: { dmg: 26, as: 0.35 } },
  railcore: { name: 'Silver Bullets', cost: 1800, from: ['lens', 'blade'], text: '+38 attack damage, +25% critical chance',
    effect: 'Dead Eye: critical hits deal 220% damage.', stats: { dmg: 38, crit: 0.25, critMul: 0.45 } },
  overmind: { name: 'Crystal Ball', cost: 1850, from: ['chip', 'chip'], text: '+65% ability damage',
    effect: 'Vision: your R ability is ready 25% sooner.', stats: { sp: 0.65, ultCdr: 0.25 } },
  cascade:  { name: 'Full Tarot Deck', cost: 1500, from: ['chip', 'cell'], text: '+35% ability damage, +250 spirit, +4 spirit per second',
    effect: 'Good Hand: all abilities are ready 18% sooner.', stats: { sp: 0.35, mana: 250, manaRegen: 4, cdr: 0.18 } },
  virus:    { name: 'Hex Doll', cost: 1600, from: ['chip', 'heart'], text: '+35% ability damage, +250 health',
    effect: 'Curse: your abilities burn enemies for 4% of their health over 3 seconds.', stats: { sp: 0.35, hp: 250 } },
  cloak:    { name: 'Storm Coat', cost: 1550, from: ['plate', 'chip'], text: 'Take 14% less damage, +25% ability damage',
    effect: 'Static: enemies close to you take damage every second.', stats: { armor: 0.14, sp: 0.25 } },
  titan:    { name: 'Golem Plate', cost: 1600, from: ['heart', 'plate'], text: '+500 health, take 14% less damage',
    effect: 'Living Stone: heal fast after 5 seconds without damage.', stats: { hp: 500, armor: 0.14 } },
  mirror:   { name: 'Black Mirror', cost: 1500, from: ['plate', 'plate'], text: 'Take 26% less damage',
    effect: 'Reflect: attackers take 20% of their attack damage.', stats: { armor: 0.26 } },
  second:   { name: 'Second Heart', cost: 1700, from: ['heart', 'heart'], text: '+600 health, heals 6 per second',
    effect: 'Not Yet: when you would fall, you get 30% health instead. Works again after 120 seconds.', stats: { hp: 600, hpRegen: 6 } },
  phase:    { name: 'Ghost Shoes', cost: 1150, from: ['boots', 'servo'], text: '+40 move speed, +25% attack speed', boots: true,
    effect: 'Afterimage: run 20% faster for 1.5 seconds after each ability.', stats: { speed: 40, as: 0.25 } },
  sprint:   { name: 'Getaway Shoes', cost: 1100, from: ['boots', 'heart'], text: '+38 move speed, +280 health', boots: true,
    effect: 'Steady: slow effects are half as strong on you.', stats: { speed: 38, hp: 280 } },
};
const PART_ORDER = ['blade', 'servo', 'lens', 'leech', 'chip', 'cell', 'heart', 'plate', 'boots'];
const UPGRADE_ORDER = ['katana', 'gauntlet', 'railcore', 'overmind', 'cascade', 'virus', 'cloak', 'titan', 'mirror', 'second', 'phase', 'sprint'];
const SELL_PART = 0.6;

/* =====================================================================
   Artifacts. Madame Zora sells them in the park. A hero has two pockets for them.
   ===================================================================== */
const ART_SLOTS = 2;
const ARTIFACTS = {
  lantern: { name: 'Wisp Lantern', cost: 850, role: 'melee', text: 'Three blue fires fly around you. They burn every enemy they touch.' },
  raven:   { name: 'Raven of Salem', cost: 900, role: 'ranged', text: 'A raven flies with you. Every 1.5 seconds it attacks the closest enemy.' },
  skull:   { name: 'Crystal Skull', cost: 750, role: 'ranged', text: 'Each last hit gives you a soul: +1 attack damage and +0.5% ability damage. It can hold 60 souls.' },
  dime:    { name: "Devil's Dime", cost: 600, text: 'You get 25% more dollars from ghouls and monsters, and 1.5 dollars every second.' },
  fern:    { name: 'Fern Flower', cost: 650, text: 'In the park you run 20% faster and heal 2% of your health every second.' },
  mask:    { name: 'Hollow Mask', cost: 800, role: 'ranged', text: 'When your health falls below 35%, nobody can see you for 2.5 seconds, and you run faster. Works again after 45 seconds.' },
  bell:    { name: 'Drowned Bell', cost: 900, role: 'melee', text: 'Every 6 seconds it rings, if an enemy is near. The wave hurts all enemies around you and makes them slow.' },
  feather: { name: 'Phoenix Feather', cost: 800, role: 'melee', text: 'When you fall, you explode and come back in half of the time.' },
  watch:   { name: 'Stopped Watch', cost: 950, text: 'Your abilities, your relic and your Twin are ready 15% sooner.', stats: { hp: 100 } },
  chalice: { name: 'Blood Chalice', cost: 850, role: 'melee', text: 'A kill or an assist heals you for 35% of your health. A last hit heals you for 3%.', stats: { hp: 150 } },
  flute:   { name: 'Bone Flute', cost: 700, role: 'support', text: 'Ghouls of your team near you deal 40% more damage and walk faster.' },
  comet:   { name: 'Fallen Star', cost: 1200, role: 'ranged', text: 'Every 9 seconds a star falls on the closest enemy hero near you.' },
};
const ART_IDS = Object.keys(ARTIFACTS);

/* =====================================================================
   The black market (a bar called The Blind Tiger). Things that work at once. cd: seconds until you can buy the same thing again
   ===================================================================== */
const WARES = {
  soup:   { name: 'Hot Soup', icon: 'heal', cost: 90, cd: 25, text: 'You get 50% of your health and spirit back.',
    use(h) { heal(h, h.maxHp * 0.5); h.mana = Math.min(h.maxMana, h.mana + h.maxMana * 0.5); fxRing(h.x, h.y, 20, 90, 0.5, '#a9e0b0', 6); } },
  gin:    { name: 'Dragon Gin', icon: 'flame', cost: 220, cd: 60, text: 'For 50 seconds you deal 18% more damage and run 10% faster.',
    use(h) { addBuff(h, { id: 'gin', dur: 50, power: 0.18, haste: 0.1 }); fxRing(h.x, h.y, 90, 20, 0.5, '#ff8a3a', 7); fxSparks(h.x, h.y, '#ff8a3a', 14, 260, 5); } },
  powder: { name: 'Vanishing Powder', icon: 'ghost', cost: 180, cd: 60, text: 'For 12 seconds nobody can see you, and you run 25% faster. An attack ends it.',
    use(h) { addBuff(h, { id: 'powder', dur: 12, stealth: true, haste: 0.25 }); h.lastLoudAt = -99; fxSmoke(h.x, h.y, 7, 60, false); } },
  gang:   { name: 'Hire a Gang', icon: 'team', cost: 320, cd: 70, text: 'Three bruisers with guns join your ghouls on the closest road.',
    use(h) {
      const lane = laneOf(h), dir = h.team === DAWN ? 1 : -1, home = nextBuilding(h.team, lane);
      for (const [i, off] of [-55, 0, 55].entries()) { const x = home.x + dir * (90 + i * 8), c = makeCreep('bruiser', h.team, x, laneY(x, lane) + off, off, lane); fxSmoke(c.x, c.y, 2, 40, true); }
      forPlayer(h, () => toast(`Your gang starts at your ${home.lane === null ? 'last' : LANE_NAMES[lane]} ${home.kind === 'beacon' ? 'Beacon' : 'tower'}.`, 'good'));
    } },
  boom:   { name: 'Bootleg Dynamite', icon: 'bomb', cost: 280, cd: 70, text: 'Barrels explode under the first enemy ghouls on the closest road.',
    problem: h => (frontCreep(1 - h.team, laneOf(h)) ? '' : 'There are no enemy ghouls on this road now.'),
    use(h) {
      const c = frontCreep(1 - h.team, laneOf(h)), dir = h.team === DAWN ? 1 : -1;
      for (let i = 0; i < 6; i++) { const x = c.x + dir * (i * 62 - 40); spawnAoe({ src: h, x, y: laneY(x, c.lane) + (i % 2 ? 34 : -34), r: 125, delay: 0.7 + i * 0.13, dmg: 230 + 14 * h.level, color: '255,140,60', style: 'rockets' }); }
    } },
  bribe:  { name: 'Night Masons', icon: 'plate', cost: 350, cd: 110, text: 'Your most broken tower gets 35% of its health back. Late in a match it is less.',
    problem: h => (brokenTower(h.team) ? '' : 'All your towers are fine.'),
    use(h) {
      const s = brokenTower(h.team); s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.35 / oldWalls());
      fxRing(s.x, s.y, 160, 60, 0.8, TEAM[h.team].light, 9); fxPillar(s.x, s.y, TEAM[h.team].main);
      forPlayer(h, () => toast(`The masons repair your ${s.kind === 'beacon' ? 'Beacon' : `${s.lane === null ? 'last' : LANE_NAMES[s.lane]} tower`}.`, 'good'));
    } },
};
const WARE_IDS = Object.keys(WARES);
const brokenTower = team => structuresOf(team).filter(s => s.alive && s.hp < s.maxHp * 0.97).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] || null;
const STORE = {
  zora: { name: "Madame Zora", what: 'artifacts', color: '#8fd6ff' },
  tiger: { name: 'The Blind Tiger', what: 'the black market', color: '#ff9a4a' },
  peddler: { name: 'The Night Peddler', what: 'cheap artifacts', color: '#b9f0a0' },
};

const CREEPS = {
  melee:  { hp: 330, dmg: 13, atkCd: 1.0,  range: 62,  speed: 148, r: 17, gold: 40, xp: 42 },
  ranged: { hp: 220, dmg: 21, atkCd: 1.25, range: 250, speed: 148, r: 15, gold: 32, xp: 34, projSpeed: 620 },
  siege:  { hp: 650, dmg: 30, atkCd: 1.8,  range: 300, speed: 138, r: 25, gold: 65, xp: 65, projSpeed: 560, siegeMul: 2.2 },
  warden: { hp: 2600, dmg: 85, atkCd: 1.5, range: 130, speed: 112, r: 56, gold: 160, xp: 220, siegeMul: 2.6 },
  bruiser: { hp: 760, dmg: 34, atkCd: 0.9, range: 230, speed: 140, r: 20, gold: 45, xp: 60, projSpeed: 900, siegeMul: 1.5 },      // from the black market
  // only in the Night Shift
  scrap:  { hp: 170, dmg: 14, atkCd: 1.0,  range: 200, speed: 175, r: 15, gold: 18, xp: 24, projSpeed: 600 },
  enforcer: { hp: 1000, dmg: 46, atkCd: 1.4, range: 90, speed: 120, r: 32, gold: 60, xp: 95, siegeMul: 1.4 },
};
const NEUTRALS = {
  scrap:    { name: 'Gargoyle', hp: 300, dmg: 17, atkCd: 1.1, range: 230, speed: 150, r: 17, gold: 24, xp: 38, projSpeed: 750 },
  enforcer: { name: 'Golem', hp: 900, dmg: 44, atkCd: 1.4, range: 90, speed: 150, r: 32, gold: 70, xp: 110 },
  hound:    { name: 'Black Dog', hp: 330, dmg: 21, atkCd: 0.8, range: 58, speed: 205, r: 18, gold: 30, xp: 44 },
  widow:    { name: 'The Widow', hp: 1050, dmg: 40, atkCd: 1.5, range: 250, speed: 140, r: 34, gold: 90, xp: 130, projSpeed: 700 },
  // these two walk over the whole map
  rider:    { name: 'Headless Horseman', hp: 1900, dmg: 70, atkCd: 1.1, range: 95, speed: 205, r: 36, gold: 170, xp: 260 },
  truck:    { name: 'Bank Truck', hp: 1300, dmg: 0, atkCd: 9, range: 0, speed: 112, r: 44, gold: 60, xp: 120 },
  boss:     { name: 'The Warden', hp: 4300, dmg: 88, atkCd: 1.5, range: 170, speed: 130, r: 66, gold: 0, xp: 0 },
};

// dodge: chance to walk out of a marked area. think: seconds between bot decisions. aimErr: aim mistake in radians. cast: chance to use an ability when it could.
const DIFFS = {
  easy:   { label: 'Easy',   note: 'Slow enemies who often miss. Good for a first match.', dodge: 0.1, think: 0.42, aimErr: 0.30, cast: 0.4, lastHit: 0.3,  retreatAt: 0.20, aggro: -0.06, goldMul: 0.85, rep: 0.7 },
  normal: { label: 'Normal', note: 'A fair fight.', dodge: 0.4, think: 0.25, aimErr: 0.12, cast: 0.8, lastHit: 0.7,  retreatAt: 0.27, aggro: 0,     goldMul: 1, rep: 1 },
  hard:   { label: 'Hard',   note: 'Good aim, fast decisions and a little more money.', dodge: 0.75, think: 0.14, aimErr: 0.04, cast: 1,   lastHit: 0.95, retreatAt: 0.30, aggro: 0.07,  goldMul: 1.15, rep: 1.5 },
  chrome: { label: 'Nightmare', note: 'Almost perfect enemies with 35% more money. Good luck.', dodge: 0.95, think: 0.1, aimErr: 0.015, cast: 1, lastHit: 1, retreatAt: 0.32, aggro: 0.1, goldMul: 1.35, rep: 2.2 },
};

// Match types. size: heroes on each team. crew: the size with friends, if it is different. crewNote: the text for the host.
// xpShare: how much XP each hero gets when 1, 2, 3 or more teammates stand near a dying ghoul.
// goldShare: part of the ghoul money that teammates near the last hit also get.
// gold, xp: everybody gets this many times more. cd: abilities need this part of their normal time.
const MODES = {
  duel:  { label: '1v1', size: 1, note: 'You against one enemy hero, on three roads.', buildingHp: 0.85, bossHp: 0.8, xpShare: [0.7], goldShare: 0 },
  team:  { label: '3v3', size: 3, note: 'You and two bot teammates against three enemy heroes.', crewNote: 'You and your friends against three enemy heroes.', buildingHp: 1.6, bossHp: 1.5, xpShare: [1, 0.75, 0.6], goldShare: 0.4 },
  five:  { label: '5v5', size: 5, note: 'You and four bot teammates against five enemy heroes.', crewNote: 'You and up to four friends against five enemy heroes.', buildingHp: 2.7, bossHp: 2.4, xpShare: [1, 0.75, 0.6, 0.52, 0.46], goldShare: 0.3 },
  rush:  { label: 'Rush', size: 3, note: 'A fast 3v3. You reach new levels twice as fast, abilities are ready much sooner, and you get more pacts.', buildingHp: 1.4, bossHp: 1.2, xpShare: [1, 0.8, 0.7], goldShare: 0.5,
    gold: 1.6, xp: 2, cd: 0.62, modLevels: [9, 11, 12, 13, 14, 15, 16, 17], park: 0.5, trainFirst: 120, bossFirst: 210, darkFirst: 270 },
  night: { label: 'Night Shift', size: 1, night: true, crew: 3, note: 'Wave after wave of monsters, alone or with friends. Protect your Beacon as long as you can.', buildingHp: 2.4, bossHp: 1, xpShare: [1, 0.75, 0.6], goldShare: 0.4,
    gold: 1, xp: 1.6, cd: 0.8, modLevels: [9] },
};
const MOD_LEVELS = [9, 12, 15, 18];
const NEAR_XP = 0.5;        // a hero who stands near a dying ghoul, but did not make the last hit, gets this part of the XP
const SHARE_RANGE = 440;   // teammates this close to a dying ghoul share its rewards
const HELP_TIME = 8;        // seconds: damage newer than this counts as help with a kill
// A fallen hero is worth more later in the match, so ghouls are the best money at the start.
const killGold = level => 70 + 15 * level, ASSIST_PART = 0.5, BOUNTY = 60, FIRST_KILL_GOLD = 40;

/* =====================================================================
   Relics. You choose one before the match. The flask is the same for everybody.
   ===================================================================== */
const GADGETS = {
  blink:   { name: 'Shadow Step', icon: 'blink', cd: 80, range: 380, desc: () => 'Jump at once toward the pointer. It also goes through walls.',
    cast(h, ax, ay) {
      dodgeCheck(h);
      const a = clampAim(h, ax, ay, 380), p = freeSpot(a.x, a.y, 26);
      fxGhost(h); fxRing(h.x, h.y, 60, 10, 0.3, TEAM[h.team].light, 5);
      h.x = p.x; h.y = p.y; h.px = p.x; h.py = p.y; h.nav = null;
      fxRing(h.x, h.y, 10, 90, 0.35, TEAM[h.team].light, 5); fxSparks(h.x, h.y, TEAM[h.team].main, 14, 300, 5);
    } },
  repair:  { name: 'Holy Water', icon: 'heal', cd: 70, desc: h => `Heal yourself for ${Math.round(h.maxHp * 0.24)} health, and teammates near you for a half of that.`,
    cast(h) {
      for (const o of state.heroes) if (o.alive && o.team === h.team && dist(o, h) < 600) {
        heal(o, (o === h ? 0.24 : 0.12) * h.maxHp, false, h); fxRing(o.x, o.y, 20, 90, 0.5, '#a9e0b0', 6);
      }
    } },
  overdrive: { name: 'Hot Jazz', icon: 'buff', cd: 60, desc: () => 'For 5 seconds you run 35% faster and attack 30% faster.',
    cast(h) { addBuff(h, { id: 'overdrive', dur: 5, haste: 0.35, atkSpeed: 0.3 }); fxRing(h.x, h.y, 20, 90, 0.4, BRASS, 6); } },
  emp:     { name: 'Silver Bell', icon: 'aoeSelf', cd: 75, radius: 280, desc: () => 'Stun enemies around you for 1 second and break their shields.',
    cast(h) {
      for (const u of state.units) if (u.alive && u.team !== h.team && isSoft(u) && dist(u, h) < 280 + u.r) {
        for (const b of u.buffs) if (b.shield) b.t = 0;
        addBuff(u, { id: 'stun', dur: 1, stun: true });
        if (u.kind === 'hero') { u.lastHeroDamageAt = state.time; u.hitBy.set(actorOf(h), state.time); }
      }
      fxRing(h.x, h.y, 20, 280, 0.45, '#eef0e4', 9); shockwave(h.x, h.y, 0.7);
    } },
  barrier: { name: 'Salt Circle', icon: 'shield', cd: 60, desc: h => `Get a shield for 3 seconds. It blocks ${150 + 32 * h.level} damage.`,
    cast(h) { addBuff(h, { id: 'barrier', dur: 3, shield: 150 + 32 * h.level }); fxRing(h.x, h.y, 80, 40, 0.3, '#f1e6cc', 6); } },
};
const GADGET_IDS = Object.keys(GADGETS);
const STIM = { name: 'Flask', icon: 'stim', cd: 14, charges: 2, dur: 4, heal: h => 130 + 20 * h.level, desc: h => `Heal ${STIM.heal(h)} health over 4 seconds and get 25% of your spirit back. You have 2 drinks. They refill at home.` };

/* =====================================================================
   Power-ups on the canal
   ===================================================================== */
const POWERS = {
  haste:  { name: 'Quicksilver', color: '#f2ead0', text: 'You run 40% faster for 10 seconds.', take(h) { addBuff(h, { id: 'p-haste', dur: 10, haste: 0.4 }); } },
  power:  { name: 'Fury', color: '#ff6a3a', text: 'You deal 30% more damage for 12 seconds.', take(h) { addBuff(h, { id: 'p-power', dur: 12, power: 0.3 }); } },
  repair: { name: 'Elixir', color: '#86e08c', text: 'You get 40% of your health and spirit.', take(h) { heal(h, h.maxHp * 0.4); h.mana = Math.min(h.maxMana, h.mana + h.maxMana * 0.4); } },
  shield: { name: 'Guardian', color: '#9cc8e0', text: 'A strong shield protects you for 12 seconds.', take(h) { addBuff(h, { id: 'p-shield', dur: 12, shield: 160 + 35 * h.level }); } },
};

const POWER_TYPES = Object.keys(POWERS);          // what comes to the places on the map. The next two only lie on the ground after something happened
Object.assign(POWERS, {
  cash: { name: 'Money bag', color: '#e9c46a', small: true, take(h) { const g = 45 + 3 * h.level; earn(h, g); forPlayer(h, () => addText(h.x, h.y - 60, '+' + Math.round(g), '#f0c860', 26)); } },
  star: { name: 'Star dust', color: '#a9d4ff', small: true, take(h) { earn(h, 30); grantXp(h, 40 + 5 * h.level); forPlayer(h, () => addText(h.x, h.y - 60, 'Star dust', '#a9d4ff', 24)); } },
});
// What lives in a camp: [type, dx, dy]
const CAMP_MOBS = {
  scrap: [['scrap', -46, 20], ['scrap', 48, 26], ['scrap', 0, -46]],
  enforcer: [['enforcer', 0, 0], ['scrap', -78, 26]],
  hound: [['hound', -44, 18], ['hound', 46, 24], ['hound', 2, -44]],
  widow: [['widow', 0, 0]],
};

/* =====================================================================
   Your Twin (key Space). Every hero has one.
   The first press: a copy of you does again what you did in the last seconds.
   The second press: you change places with the copy, and it explodes where you stood.
   ===================================================================== */
const TWIN = {
  name: 'Twin', icon: 'twin', memory: 5, cd: 26, power: 0.5, hp: 0.4, radius: 190, delay: 0.32,
  blast: h => spellDmg(h, 60, 15),
  desc: h => `A copy of you does again everything you did in the last ${memoryOf(h)} seconds: walks, attacks, abilities. It deals ${Math.round(twinPower(h) * 100)}% of your damage. Press again to change places with it. It explodes where you stood and deals ${TWIN.blast(h)} damage.`,
};

/* =====================================================================
   Swing (in the code: flow): a combo meter for the player. Last hits, hits on heroes, kills and close calls fill it.
   Each step gives more dollars from ghouls, and the Twin comes back sooner.
   ===================================================================== */
const FLOW = [
  { name: '', at: 0, color: '#c9b896' },
  { name: 'Warm', at: 20, color: '#e9c46a' },
  { name: 'Hot', at: 45, color: '#ff9d3a' },
  { name: 'On fire', at: 70, color: '#ff5a36' },
  { name: 'Possessed', at: 95, color: '#8cf0b4' },
];
const FLOW_GOLD = 0.1, FLOW_TWIN = 0.25;       // for each step

/* =====================================================================
   The Night Express: a ghost train that runs along the canal and crosses the road
   ===================================================================== */
const TRAIN = { first: 270, again: 60, warn: 3.6, speed: 2500, length: 1500, half: 52, hero: 0.42, big: 0.2 };
const trackX = y => MID_X + 23 * Math.sin(y / 150 + 0.6);

/* =====================================================================
   Pacts (in the code: mods): deals with the other side. At some levels you choose 1 of 3. They change how you play until the end of the match.
   tier: 1 often, 2 sometimes, 3 rare
   ===================================================================== */
const MODS = {
  hot:      { name: 'Burning Bullets', icon: 'flame', tier: 1, text: 'Your attacks set enemies on fire for 3 seconds.' },
  double:   { name: 'Double Tap', icon: 'double', tier: 1, text: 'Your attacks have a 25% chance to hit a second time.' },
  quick:    { name: 'Quick Hands', icon: 'dash', tier: 1, text: 'Your first three abilities are ready 20% sooner.' },
  big:      { name: 'Big Boom', icon: 'aoeSelf', tier: 1, text: 'Your explosions are 25% larger and deal 10% more damage.' },
  zapper:   { name: 'Storm Step', icon: 'bolt', tier: 1, text: 'After each ability, lightning hits up to 3 enemies near you.' },
  giant:    { name: 'Giant', icon: 'titan', tier: 1, text: 'You grow! +20% health and more reach.' },
  spender:  { name: 'Side Job', icon: 'coin', tier: 1, text: 'You get 20% more dollars from everything.' },
  shell:    { name: 'Blood Ward', icon: 'shield', tier: 1, text: 'Each kill or assist gives you a strong shield for 6 seconds.' },
  ricochet: { name: 'Ricochet', icon: 'ricochet', tier: 2, text: 'Your attacks jump to one more enemy for 60% damage.' },
  boom:     { name: 'Dynamite', icon: 'burst', tier: 2, text: 'Every 4th attack explodes.' },
  chain:    { name: 'Chain Reaction', icon: 'chain', tier: 2, text: 'Ghouls you finish explode and hurt other enemies near them.' },
  trail:    { name: 'Ghost Trail', icon: 'trail', tier: 2, text: 'You leave a line of cold fire behind you. It burns enemies.' },
  loot:     { name: 'Lucky Loot', icon: 'gift', tier: 2, text: 'Ghouls you finish sometimes drop a power-up.' },
  execute:  { name: 'Last Rites', icon: 'skull', tier: 2, text: 'Enemy heroes below 12% health fall at once when you hit them.' },
  glass:    { name: 'Glass Cannon', icon: 'shard', tier: 2, text: 'You deal 22% more damage, but you have 12% less health.' },
  reload:   { name: 'Free Reload', icon: 'reload', tier: 2, text: 'Each ability has a 25% chance to be ready again at once.' },
  vampire:  { name: 'Vampire Kiss', icon: 'leech', tier: 2, text: 'All your damage to heroes heals you for 12%.' },
  adrenaline: { name: 'Adrenaline', icon: 'buff', tier: 2, text: 'Below 35% health you run 25% faster and take 25% less damage.' },
  perfect:  { name: 'Perfect Double', icon: 'twin', tier: 2, twin: true, text: 'Your Twin deals 90% of your damage, not 50%.' },
  memory:   { name: 'Long Memory', icon: 'tape', tier: 2, twin: true, text: 'Your Twin remembers 8 seconds, and it is ready 20% sooner.' },
  bomb:     { name: 'Bomb Twin', icon: 'bomb', tier: 2, twin: true, text: 'The Twin explosion is much bigger. Your Twin also explodes when its time is over.' },
  crowd:    { name: 'Crowd', icon: 'team', tier: 3, twin: true, text: 'Two Twins come out, one after the other.' },
  backup:   { name: 'Borrowed Time', icon: 'second', tier: 3, twin: true, text: 'When you would fall, you jump 5 seconds back in time with 35% health. Works again after 90 seconds.' },
};
const TIERS = [null, { name: 'Common', color: '#cbb78e', weight: 1 }, { name: 'Rare', color: '#7fc8b0', weight: 0.8 }, { name: 'Legendary', color: '#ff8a4a', weight: 0.35 }];

/* =====================================================================
   Night Shift: one hero, or a team of three, against waves of monsters
   ===================================================================== */
const NIGHT = {
  pause: 9, limit: 54, spawnX: MID_X + 330,
  grow: n => 0.72 + 0.07 * (n - 1) + 0.008 * (n - 1) * (n - 1),
  lanes: n => (n < 3 ? [1] : n < 6 ? [0, 2] : LANES),      // the roads that monsters use in wave n
  crowd: 2.2, tough: 1.7,                      // a team of three meets more monsters, and they are stronger
  // what comes in wave n
  list(n, team) {
    const k = team ? NIGHT.crowd : 1, out = [], add = (type, count) => { for (let i = 0; i < Math.floor(Math.floor(count) * k); i++) out.push(type); };
    add('melee', 4 + n * 0.6); add('ranged', 1 + n * 0.45);
    if (n % 2 === 0) add('scrap', 2 + n * 0.7);
    if (n >= 3) add('siege', (n - 1) / 3);
    if (n >= 4) add('enforcer', (n - 1) / 3);
    if (n % 5 === 0) add('warden', 1 + Math.floor(n / 15));
    return out;
  },
  hunters: (n, team) => (n % 3 === 0 ? Math.min(3, (team ? 2 : 1) + Math.floor(n / 9)) : 0),    // enemy heroes who come with the wave
};

const xpNeed = level => 130 + 75 * (level - 1);
const spellDmg = (h, base, perLevel) => Math.round((base + perLevel * h.level) * (1 + h.spellPower));

/* =====================================================================
   Heroes
   Each ability has:
     cast(hero, aimX, aimY) - what it does
     ai                     - tells the bot how to use it, and the screen how to show the aim
     unlock                 - the level that opens it
   Basic attacks fly straight and can miss (see heroAttack in game.js). SHOT_R: half of the width of a shot.
   A close fighter (projSpeed 0) hits everything in front of them. SWING: half of that angle, in radians.
   look: colors of the drawing. role: used to build teams that make sense.
   ===================================================================== */
const SHOT_R = 15, SWING = 0.95;
const HEROES = {
  archer: {
    id: 'archer', name: 'Kaya', title: 'Ember Archer', role: 'ranged', color: '#e8743a', skin: '#e8b48c',
    look: { armor: '#3b2a22', cloth: '#8c2f1c', accent: '#ff9142', hair: '#c4481f', visor: '#ffcf70' },
    blurb: 'Shoots burning arrows from far away. Weak when enemies get close.', tag: 'Long range', bars: [5, 1, 3, 2],
    base: { hp: 620, hpL: 80, mana: 300, manaL: 32, dmg: 55, dmgL: 4.2, atkCd: 0.85, range: 430, speed: 214, r: 28, projSpeed: 940 },
    build: ['phase', 'railcore', 'gauntlet', 'katana', 'second', 'titan'], gadget: 'blink',
    passive: { name: 'Marked Target', icon: 'aoeTarget', desc: h => `Every 3rd attack on the same enemy deals ${25 + 7 * h.level} extra damage.` },
    abilities: [
      { name: 'Piercing Arrow', icon: 'line', cd: 6, mana: 40, unlock: 2,
        ai: { kind: 'line', range: 900, speed: 1500, radius: 22, pierce: true },
        desc: h => `Shoot an arrow in a line. It flies through enemies and deals ${spellDmg(h, 70, 16)} damage to each one.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay);
          spawnLine({ src: h, x: h.x, y: h.y, dx: d.x, dy: d.y, speed: 1500, range: 900, radius: 22, dmg: spellDmg(h, 70, 16), pierce: true, style: 'arrow', color: '#ffb04a' });
          sfxAt('rail', h);
        } },
      { name: 'Quick Step', icon: 'dash', cd: 9, mana: 30, unlock: 5,
        ai: { kind: 'dash', range: 330 },
        desc: () => 'Jump a short way toward the pointer, also over walls. Good for escaping or chasing.',
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay);
          startDash(h, d.x, d.y, clamp(d.len, 170, 330), 0.17, null);
          sfxAt('dash', h);
        } },
      { name: "Hunter's Focus", icon: 'buff', cd: 14, mana: 45, unlock: 8,
        ai: { kind: 'buff' },
        desc: () => 'For 4 seconds you attack 60% faster and move 15% faster.',
        cast(h) {
          addBuff(h, { id: 'focus', dur: 4, atkSpeed: 0.6, haste: 0.15 });
          fxRing(h.x, h.y, 20, 80, 0.4, '#ff9d4d', 5);
          sfxAt('buff', h);
        } },
      { name: 'Fire Rain', icon: 'aoeTarget', cd: 55, mana: 100, unlock: 10, ult: true,
        ai: { kind: 'aoeTarget', range: 800, radius: 260, delay: 0.9, cc: true },
        desc: h => `After a short wait, burning arrows fall on a big area. They deal ${spellDmg(h, 190, 35)} damage and slow enemies.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 800);
          spawnAoe({ src: h, x: p.x, y: p.y, r: 260, delay: 0.9, dmg: spellDmg(h, 190, 35), slow: 0.4, slowDur: 2, color: '255,122,61', big: true, style: 'rockets' });
          sfxAt('charge', h);
        } },
    ],
  },
  guard: {
    id: 'guard', name: 'Bram', title: 'Iron Doorman', role: 'melee', color: '#7f9ec4', skin: '#c98f68',
    look: { armor: '#27334a', cloth: '#6a1f26', accent: '#e0b45a', hair: '#1f1a18', visor: '#bcd4e6' },
    blurb: 'Guards the door of a club for ghosts. Hard to kill, and can stun enemies.', tag: 'Close range', bars: [3, 5, 3, 1],
    base: { hp: 820, hpL: 106, mana: 260, manaL: 28, dmg: 70, dmgL: 4.8, atkCd: 1.0, range: 150, speed: 221, r: 31, projSpeed: 0 },
    build: ['sprint', 'titan', 'katana', 'mirror', 'gauntlet', 'second'], gadget: 'emp',
    passive: { name: 'Brass Buttons', icon: 'shield', desc: h => `If you take no damage for 7 seconds, you get a shield that blocks ${Math.round(h.maxHp * 0.1)} damage.` },
    abilities: [
      { name: 'Ground Slam', icon: 'aoeSelf', cd: 6, mana: 35, unlock: 2,
        ai: { kind: 'aoeSelf', radius: 230, cc: true },
        desc: h => `Hit the ground. Enemies around you take ${spellDmg(h, 68, 16)} damage and are slowed.`,
        cast(h) {
          blast({ src: h, x: h.x, y: h.y, r: 230, dmg: spellDmg(h, 68, 16), slow: 0.35, slowDur: 1.5 });
          fxRing(h.x, h.y, 30, 230, 0.35, '#e8d3a0', 9); fxCrack(h.x, h.y, 190); shockwave(h.x, h.y, 0.45);
          sfxAt('boom', h);
        } },
      { name: 'Charge', icon: 'dash', cd: 11, mana: 40, unlock: 5,
        ai: { kind: 'dash', range: 430, cc: true },
        desc: h => `Run fast toward the pointer. Enemies where you stop take ${spellDmg(h, 40, 10)} damage and are stunned for 0.9 seconds.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay), len = clamp(d.len, 170, 430), dmg = spellDmg(h, 40, 10);
          startDash(h, d.x, d.y, len, len / 1700, () => {
            blast({ src: h, x: h.x, y: h.y, r: 165, dmg, stun: 0.9 });
            fxRing(h.x, h.y, 30, 165, 0.3, '#f2e4c0', 8); fxCrack(h.x, h.y, 130);
            sfxAt('boom', h);
          });
          sfxAt('dash', h);
        } },
      { name: 'Iron Skin', icon: 'shield', cd: 15, mana: 50, unlock: 8,
        ai: { kind: 'shield' },
        desc: h => `Get a shield for 4 seconds. It blocks the next ${spellDmg(h, 100, 35)} damage.`,
        cast(h) {
          addBuff(h, { id: 'iron', dur: 4, shield: spellDmg(h, 100, 35) });
          fxRing(h.x, h.y, 60, 30, 0.3, '#dff3ff', 5);
          sfxAt('buff', h);
        } },
      { name: 'Earthquake', icon: 'aoeSelf', cd: 60, mana: 100, unlock: 10, ult: true,
        ai: { kind: 'aoeSelf', radius: 380, cc: true },
        desc: h => `After a short wait, the street breaks around you. Enemies take ${spellDmg(h, 180, 32)} damage and are stunned for 1.3 seconds.`,
        cast(h) {
          spawnAoe({ src: h, x: h.x, y: h.y, r: 380, delay: 0.5, dmg: spellDmg(h, 180, 32), stun: 1.3, color: '224,180,90', big: true, follow: true, style: 'quake' });
          sfxAt('charge', h);
        } },
    ],
  },
  mage: {
    id: 'mage', name: 'Sola', title: 'Frost Medium', role: 'ranged', color: '#8cc8dc', skin: '#f1c6a8',
    look: { armor: '#20343c', cloth: '#2f5f70', accent: '#a4e0ea', hair: '#e6ebe6', visor: '#c4f0f2' },
    blurb: 'Talks to the cold ghosts of the river. Slows, freezes and can heal herself.', tag: 'Abilities', bars: [5, 1, 4, 2],
    base: { hp: 550, hpL: 74, mana: 400, manaL: 50, dmg: 48, dmgL: 3.2, atkCd: 1.0, range: 415, speed: 210, r: 28, projSpeed: 790 },
    build: ['cascade', 'sprint', 'overmind', 'virus', 'cloak', 'second'], gadget: 'barrier',
    passive: { name: 'Cold Voices', icon: 'shard', desc: h => `After each ability, your next attack deals ${20 + 6 * h.level} extra damage and slows.` },
    abilities: [
      { name: 'Ice Bolt', icon: 'line', cd: 5, mana: 35, unlock: 2,
        ai: { kind: 'line', range: 850, speed: 1300, radius: 24, cc: true },
        desc: h => `Throw a ball of ice. The first enemy it hits takes ${spellDmg(h, 70, 14)} damage and is slowed.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay);
          spawnLine({ src: h, x: h.x, y: h.y, dx: d.x, dy: d.y, speed: 1300, range: 850, radius: 24, dmg: spellDmg(h, 70, 14), slow: 0.3, slowDur: 1.5, style: 'bolt', color: '#8fe0ff' });
          sfxAt('cast', h);
        } },
      { name: 'Mending Mist', icon: 'heal', cd: 16, mana: 70, unlock: 5,
        ai: { kind: 'heal' },
        desc: h => `Heal yourself for ${spellDmg(h, 82, 20)} health over 3 seconds.`,
        cast(h) {
          addBuff(h, { id: 'mist', dur: 3, hot: spellDmg(h, 82, 20) / 3 });
          fxRing(h.x, h.y, 20, 90, 0.5, '#8bea9f', 5);
          sfxAt('buff', h);
        } },
      { name: 'Frost Ring', icon: 'aoeTarget', cd: 11, mana: 60, unlock: 8,
        ai: { kind: 'aoeTarget', range: 700, radius: 170, delay: 0.6, cc: true },
        desc: h => `After a short wait, ice hits an area. Enemies take ${spellDmg(h, 70, 15)} damage and cannot move or act for 0.9 seconds.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 700);
          spawnAoe({ src: h, x: p.x, y: p.y, r: 170, delay: 0.6, dmg: spellDmg(h, 70, 15), stun: 0.9, color: '150,220,255', style: 'ice' });
          sfxAt('cast', h);
        } },
      { name: 'Black Tide', icon: 'wave', cd: 55, mana: 110, unlock: 10, ult: true,
        ai: { kind: 'line', range: 1100, speed: 900, radius: 110, pierce: true, cc: true },
        desc: h => `Call the dead river. A wide wave runs in a line. It flies through enemies, deals ${spellDmg(h, 190, 34)} damage, and slows them a lot.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay);
          spawnLine({ src: h, x: h.x, y: h.y, dx: d.x, dy: d.y, speed: 900, range: 1100, radius: 110, dmg: spellDmg(h, 190, 34), pierce: true, slow: 0.5, slowDur: 2, style: 'wave', color: '#6ecbff' });
          sfxAt('wave', h);
        } },
    ],
  },
  blade: {
    id: 'blade', name: 'Nix', title: 'Ghost Blade', role: 'melee', color: '#b0a0c8', skin: '#d9a98c',
    look: { armor: '#1d1b20', cloth: '#5c1624', accent: '#d8d0e4', hair: '#15110f', visor: '#ff5a4a' },
    blurb: 'Becomes invisible, strikes, and is gone. Finishes weak enemies.', tag: 'Surprise attacks', bars: [5, 2, 1, 5],
    base: { hp: 790, hpL: 109, mana: 280, manaL: 28, dmg: 64, dmgL: 4.8, atkCd: 0.85, range: 145, speed: 228, r: 27, projSpeed: 0 },
    build: ['phase', 'katana', 'railcore', 'gauntlet', 'second', 'titan'], gadget: 'overdrive',
    passive: { name: 'Cold Read', icon: 'blade', desc: () => 'You deal 20% more damage to heroes below 40% health. Your damage to heroes heals you for 15%.' },
    abilities: [
      { name: 'Razor Dash', icon: 'dash', cd: 7, mana: 35, unlock: 2,
        ai: { kind: 'dash', range: 340, hits: true },
        desc: h => `Dash and cut everything on your way for ${spellDmg(h, 82, 16)} damage. If you defeat something, it is ready again almost at once.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay), len = clamp(d.len, 180, 340);
          startDash(h, d.x, d.y, len, len / 1900, null);
          Object.assign(h.dash, { cut: spellDmg(h, 82, 16), hit: new Set(), slot: 0 });
          sfxAt('slice', h);
        } },
      { name: 'Ghost Cloak', icon: 'ghost', cd: 16, mana: 50, unlock: 5,
        ai: { kind: 'stealth' },
        desc: h => `You are invisible for 2.5 seconds and run 25% faster. Your next attack deals ${50 + 13 * h.level} extra damage.`,
        cast(h) {
          fxGhost(h);
          addBuff(h, { id: 'cloak', dur: 2.5, stealth: true, haste: 0.25 });
          addBuff(h, { id: 'ambush', dur: 5, empower: 50 + 13 * h.level });
          h.lastLoudAt = -99;
          sfxAt('cloak', h);
        } },
      { name: 'Blade Fan', icon: 'fan', cd: 9, mana: 45, unlock: 8,
        ai: { kind: 'line', range: 480, speed: 1400, radius: 18, cc: true, cone: 0.42 },
        desc: h => `Throw 5 blades. Each one deals ${spellDmg(h, 58, 12)} damage and slows. One enemy can be hit only once.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay), a = Math.atan2(d.y, d.x), hit = new Set();
          for (let i = -2; i <= 2; i++) {
            const b = a + i * 0.21;
            spawnLine({ src: h, x: h.x, y: h.y, dx: Math.cos(b), dy: Math.sin(b), speed: 1400, range: 480, radius: 18, dmg: spellDmg(h, 58, 12), slow: 0.3, slowDur: 1.5, style: 'knife', color: '#e2dcea', hit });
          }
          sfxAt('slice', h);
        } },
      { name: 'Midnight', icon: 'skull', cd: 58, mana: 90, unlock: 10, ult: true,
        ai: { kind: 'strike', range: 600 },
        desc: h => `Jump behind an enemy hero near the pointer. Deal ${spellDmg(h, 125, 27)} damage plus 25% of the health they have lost.`,
        ready: (h, ax, ay) => (strikeTarget(h, ax, ay) ? '' : 'No enemy hero close enough.'),
        cast(h, ax, ay) {
          const t = strikeTarget(h, ax, ay);
          if (!t) return;
          fxGhost(h);
          const p = freeSpot(t.x - Math.cos(t.facing) * (t.r + h.r + 8), t.y - Math.sin(t.facing) * (t.r + h.r + 8), 26);
          fxBeam(h.x, h.y, p.x, p.y, '#e2dcea', 10, 0.35);
          h.x = p.x; h.y = p.y; h.px = p.x; h.py = p.y; h.nav = null;
          h.attackTarget = t; h.autoTarget = false; h.facing = Math.atan2(t.y - h.y, t.x - h.x);
          const dmg = spellDmg(h, 125, 27) + (t.maxHp - t.hp) * 0.25;
          fxSlash(h, t, true); shockwave(t.x, t.y, 0.5);
          sfxAt('execute', h);
          applyHit({ src: h, dmg }, t);
        } },
    ],
  },
  medic: {
    id: 'medic', name: 'Juno', title: 'Night Nurse', role: 'support', color: '#8fdca0', skin: '#8d5a3e',
    look: { armor: '#ece6d6', cloth: '#2c5a4c', accent: '#8ce8a8', hair: '#1f1513', visor: '#c8f4cc' },
    blurb: 'Keeps the team alive with kind ghosts and quick hands. Best with friends.', tag: 'Helps teammates', bars: [2, 3, 5, 3],
    base: { hp: 600, hpL: 80, mana: 400, manaL: 46, dmg: 52, dmgL: 3.7, atkCd: 0.95, range: 405, speed: 214, r: 28, projSpeed: 830 },
    build: ['cascade', 'sprint', 'virus', 'cloak', 'titan', 'overmind'], gadget: 'repair',
    passive: { name: 'House Call', icon: 'heal', desc: h => `You and teammates near you heal ${(2 + 0.5 * h.level).toFixed(1)} more health per second.` },
    abilities: [
      { name: 'Holy Light', icon: 'line', cd: 5.5, mana: 45, unlock: 2,
        ai: { kind: 'line', range: 820, speed: 1400, radius: 24, heals: true },
        desc: h => `Hit the first enemy for ${spellDmg(h, 89, 18)} damage. The most hurt teammate near you (or you) heals ${spellDmg(h, 35, 9)}.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay);
          spawnLine({ src: h, x: h.x, y: h.y, dx: d.x, dy: d.y, speed: 1400, range: 820, radius: 24, dmg: spellDmg(h, 89, 18), style: 'beam', color: '#7dffc0' });
          const t = hurtFriend(h, 650, true), amount = spellDmg(h, 35, 9);
          if (t) { heal(t, amount, false, h); fxBeam(h.x, h.y, t.x, t.y, '#7dffc0', 6, 0.3); fxRing(t.x, t.y, 16, 60, 0.35, '#7dffc0', 5); }
          sfxAt('cast', h);
        } },
      { name: 'Guardian Ghost', icon: 'shield', cd: 11, mana: 55, unlock: 5,
        ai: { kind: 'allyShield', range: 650 },
        desc: h => `Give a shield to the teammate closest to the pointer, or to yourself. It blocks ${spellDmg(h, 70, 20)} damage for 4 seconds and gives 20% speed.`,
        cast(h, ax, ay) {
          const t = friendAt(h, ax, ay, 650);
          addBuff(t, { id: 'drone', dur: 4, shield: spellDmg(h, 70, 20), haste: 0.2 });
          if (t !== h) fxBeam(h.x, h.y, t.x, t.y, '#d8fff0', 5, 0.3);
          fxRing(t.x, t.y, 70, 38, 0.3, '#d8fff0', 6);
          sfxAt('buff', h);
        } },
      { name: 'Flash Bulb', icon: 'aoeTarget', cd: 12, mana: 60, unlock: 8,
        ai: { kind: 'aoeTarget', range: 680, radius: 165, delay: 0.55, cc: true },
        desc: h => `Throw a flash bulb from a newspaper camera. Enemies take ${spellDmg(h, 65, 13)} damage and are stunned for 0.9 seconds.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 680);
          spawnAoe({ src: h, x: p.x, y: p.y, r: 165, delay: 0.55, dmg: spellDmg(h, 65, 13), stun: 0.9, color: '200,255,230', style: 'flash' });
          sfxAt('throw', h);
        } },
      { name: 'Second Wind', icon: 'team', cd: 62, mana: 110, unlock: 10, ult: true,
        ai: { kind: 'teamHeal', radius: 800 },
        desc: h => `You and all teammates near you heal ${spellDmg(h, 170, 34)} health over 2 seconds and run 25% faster. Stuns and slows end.`,
        cast(h) {
          for (const o of state.heroes) {
            if (!o.alive || o.team !== h.team || dist(o, h) > 800) continue;
            for (const b of o.buffs) if (b.stun || b.slow) b.t = 0;
            addBuff(o, { id: 'wind', dur: 2, hot: spellDmg(h, 170, 34) / 2, haste: 0.25, src: h });
            fxRing(o.x, o.y, 20, 130, 0.6, '#7dffc0', 8);
            if (o !== h) fxBeam(h.x, h.y, o.x, o.y, '#7dffc0', 8, 0.5);
          }
          fxRing(h.x, h.y, 60, 800, 0.8, 'rgba(125,255,192,.6)', 6);
          sfxAt('bigheal', h);
        } },
    ],
  },
  tech: {
    id: 'tech', name: 'Otto', title: 'Mad Inventor', role: 'ranged', color: '#d8b24a', skin: '#f0c49c',
    look: { armor: '#4a3a28', cloth: '#6e5a34', accent: '#ffd76a', hair: '#8a4b22', visor: '#fff0a8' },
    blurb: 'Builds turrets, pulls enemies together, and calls a death ray from the sky.', tag: 'Controls the area', bars: [4, 2, 4, 1],
    base: { hp: 590, hpL: 78, mana: 370, manaL: 44, dmg: 50, dmgL: 3.4, atkCd: 0.95, range: 400, speed: 209, r: 29, projSpeed: 860 },
    build: ['cascade', 'sprint', 'overmind', 'virus', 'second', 'cloak'], gadget: 'barrier',
    passive: { name: 'Collector', icon: 'cell', desc: () => 'When an enemy ghoul falls near you, you get 10 spirit and 3 dollars.' },
    abilities: [
      { name: 'Chain Shock', icon: 'bolt', cd: 7.5, mana: 45, unlock: 2,
        ai: { kind: 'chain', range: 620 },
        desc: h => `Lightning hits the enemy closest to the pointer for ${spellDmg(h, 60, 13)} damage, then jumps to 3 more enemies.`,
        ready: (h, ax, ay) => (chainTarget(h, ax, ay, 620) ? '' : 'No enemy close enough.'),
        cast(h, ax, ay) {
          const t = chainTarget(h, ax, ay, 620);
          if (t) { h.facing = Math.atan2(t.y - h.y, t.x - h.x); chainLightning(h, h, t, spellDmg(h, 60, 13), 4, 0.85, 'spell'); }
          sfxAt('zap', h);
        } },
      { name: 'Spark Coil', icon: 'turret', cd: 15, mana: 60, unlock: 5,
        ai: { kind: 'turret', range: 380 },
        desc: h => `Build an electric coil for 18 seconds. It shoots for ${spellDmg(h, 9, 2.3)} damage. You can have 2.`,
        cast(h, ax, ay) {
          const a = clampAim(h, ax, ay, 380), p = freeSpot(a.x, a.y, 30);
          makeTurret(h, p.x, p.y);
          sfxAt('build', h);
        } },
      { name: 'Magnet Mine', icon: 'magnet', cd: 12, mana: 60, unlock: 8,
        ai: { kind: 'aoeTarget', range: 680, radius: 220, delay: 0.65, cc: true },
        desc: h => `After a short wait, pull enemies to the middle of an area. They take ${spellDmg(h, 60, 12)} damage and are slowed.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 680);
          spawnAoe({ src: h, x: p.x, y: p.y, r: 220, delay: 0.65, dmg: spellDmg(h, 60, 12), slow: 0.45, slowDur: 1.2, pull: 0.75, color: '255,210,61', style: 'magnet' });
          sfxAt('throw', h);
        } },
      { name: 'Death Ray', icon: 'laser', cd: 60, mana: 110, unlock: 10, ult: true,
        ai: { kind: 'laser', range: 750, radius: 125 },
        desc: h => `A ray from the sky follows your pointer for 3.5 seconds. It deals ${spellDmg(h, 82, 20)} damage per second.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 750);
          state.lasers.push({ src: h, team: h.team, x: p.x, y: p.y, r: 125, t: -0.5, dur: 3.5, tick: 0, dps: spellDmg(h, 82, 20), speed: 330 });
          sfxAt('laser', h);
        } },
    ],
  },
  dev: {
    id: 'dev', name: 'Ed', title: 'Star Novelist', role: 'ranged', color: '#d08a6a', skin: '#f0c8b0',
    look: { armor: '#4e4132', cloth: '#7c2a2c', accent: '#ff9f86', hair: '#33221b', visor: '#cfe6d0' },
    blurb: 'A famous novelist from Edinburgh. He must never talk about book VI. He talks about it all day.', tag: 'Fun and chaos', bars: [4, 2, 3, 4],
    base: { hp: 650, hpL: 88, mana: 330, manaL: 36, dmg: 57, dmgL: 4.2, atkCd: 0.9, range: 395, speed: 216, r: 28, projSpeed: 790 },
    build: ['phase', 'cascade', 'gauntlet', 'overmind', 'virus', 'second'], gadget: 'overdrive',
    passive: { name: 'Wanted Level', icon: 'star', desc: () => 'You get a star for each kill, assist or Golem, up to 5. Each star: +3% damage and +2% speed, until you fall.' },
    // What he says. See quip() in game.js.
    quips: {
      0: ['Haggis!', 'Lunch is here!', 'It is a family recipe.', 'Do not ask what is inside.'],
      1: ['One more page…', 'I will sleep after the last chapter.', 'This is coffee number nine.'],
      2: ['I only borrowed it!', 'I park like this at home too.', 'Sorry! Wrong side of the road!'],
      3: ['It comes out soon!', 'Read the first page!', 'It is not late. It is polished.'],
      kill: ['The end.', 'You did not see that coming.', 'What a plot twist!', 'You are in chapter one now.'],
      fall: ['It worked in the first draft…', 'I need a new ending…', 'Please do not tell my publisher…'],
      back: ['Rain? I feel at home.', 'Second edition of me. Fewer mistakes.', 'You did not see the number on my book.', 'A secret chapter? Just type the number.'],
    },
    abilities: [
      { name: 'Flying Haggis', icon: 'haggis', cd: 6, mana: 45, unlock: 2,
        ai: { kind: 'aoeTarget', range: 720, radius: 150, delay: 0.55, cc: true },
        desc: h => `Throw a hot haggis, a famous Scottish dish. It deals ${spellDmg(h, 80, 16)} damage in an area and slows enemies.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 720);
          spawnAoe({ src: h, x: p.x, y: p.y, r: 150, delay: 0.55, dmg: spellDmg(h, 80, 16), slow: 0.35, slowDur: 1.5, color: '232,150,84', style: 'haggis' });
          sfxAt('throw', h);
        } },
      { name: 'Deadline', icon: 'can', cd: 14, mana: 45, unlock: 5,
        ai: { kind: 'buff' },
        desc: h => `Drink very strong coffee. For 4 seconds you attack 50% faster, run 15% faster, and heal ${spellDmg(h, 55, 12)} health.`,
        cast(h) {
          addBuff(h, { id: 'crunch', dur: 4, atkSpeed: 0.5, haste: 0.15, hot: spellDmg(h, 55, 12) / 4 });
          fxRing(h.x, h.y, 20, 85, 0.4, '#c98a4a', 6); fxSparks(h.x, h.y, '#f0c890', 14, 240, 5);
          sfxAt('soda', h);
        } },
      { name: 'Borrowed Car', icon: 'car', cd: 12, mana: 45, unlock: 8,
        ai: { kind: 'dash', range: 480, cc: true },
        desc: h => `Drive toward the pointer, also through walls. Enemies on your way take ${spellDmg(h, 62, 13)} damage and are slowed.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay), len = clamp(d.len, 200, 480);
          startDash(h, d.x, d.y, len, len / 1250, null);
          Object.assign(h.dash, { cut: spellDmg(h, 62, 13), hit: new Set(), car: true, slow: 0.35 });
          sfxAt('honk', h);
        } },
      { name: 'The Big Release', icon: 'release', cd: 58, mana: 100, unlock: 10, ult: true,
        ai: { kind: 'aoeTarget', range: 800, radius: 280, delay: 1.5, cc: true },
        desc: h => `The first page slows enemies in an area. Then the book comes out, a little late: ${spellDmg(h, 200, 36)} damage and a 1 second stun.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 800);
          for (const u of state.units) if (u.alive && u.team !== h.team && isSoft(u) && dist(u, p) < 280 + u.r) addBuff(u, { id: 'slow', dur: 1.5, slow: 0.5 });
          spawnAoe({ src: h, x: p.x, y: p.y, r: 280, delay: 1.5, dmg: spellDmg(h, 200, 36), stun: 1, color: '255,159,134', big: true, style: 'release' });
          sfxAt('charge', h);
        } },
    ],
  },
  pilot: {
    id: 'pilot', name: 'Efim', title: 'Sky Pilot', role: 'ranged', color: '#e08aa0', skin: '#ecb795',
    look: { armor: '#c9738a', cloth: '#f4ead6', accent: '#ff9fb4', hair: '#3a261f', visor: '#d8e6e4' },
    blurb: 'A pilot who brought the airport with him. Flies over walls, drops lost luggage, and calls a real plane.', tag: 'Flies over walls', bars: [4, 3, 3, 4],
    base: { hp: 620, hpL: 83, mana: 340, manaL: 38, dmg: 54, dmgL: 3.9, atkCd: 0.92, range: 380, speed: 216, r: 30, projSpeed: 900 },
    build: ['phase', 'cascade', 'overmind', 'titan', 'virus', 'second'], gadget: 'overdrive',
    passive: { name: 'Runway', icon: 'runway', desc: h => `After a long walk you run 12% faster, and your next attack deals ${16 + 6 * h.level} extra damage.` },
    abilities: [
      { name: 'Paper Plane', icon: 'paper', cd: 6.5, mana: 40, unlock: 2,
        ai: { kind: 'line', range: 800, speed: 1050, radius: 24, boom: true },
        desc: h => `Throw a paper plane. It explodes at the first enemy or at the end of its way, and deals ${spellDmg(h, 64, 13)} damage.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay);
          spawnLine({ src: h, x: h.x, y: h.y, dx: d.x, dy: d.y, speed: 1050, range: 800, radius: 24, dmg: spellDmg(h, 64, 13), boom: 125, style: 'paper', color: '#ffb8c4' });
          sfxAt('paper', h);
        } },
      { name: 'Takeoff', icon: 'takeoff', cd: 16, mana: 60, unlock: 5,
        ai: { kind: 'dash', range: 520, cc: true },
        desc: h => `Fly over walls. Nothing can hit you in the air. Where you land, enemies take ${spellDmg(h, 50, 11)} damage and are slowed.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay), len = clamp(d.len, 220, 520), dur = len / 950, dmg = spellDmg(h, 50, 11);
          startDash(h, d.x, d.y, len, dur, () => {
            blast({ src: h, x: h.x, y: h.y, r: 160, dmg, slow: 0.35, slowDur: 1.5 });
            fxRing(h.x, h.y, 30, 160, 0.35, '#ffd0e8', 8); fxSmoke(h.x, h.y, 5, 90);
            sfxAt('stomp', h);
          });
          addBuff(h, { id: 'flight', dur, immune: true });
          fxRing(h.x, h.y, 20, 110, 0.35, '#ffd0e8', 6); fxSmoke(h.x, h.y, 4, 70);
          sfxAt('takeoff', h);
        } },
      { name: 'Lost Luggage', icon: 'luggage', cd: 12, mana: 60, unlock: 8,
        ai: { kind: 'aoeTarget', range: 690, radius: 170, delay: 0.7, cc: true },
        desc: h => `After a short wait, suitcases fall on an area. Enemies take ${spellDmg(h, 68, 14)} damage and are stunned for 0.8 seconds.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 690);
          spawnAoe({ src: h, x: p.x, y: p.y, r: 170, delay: 0.7, dmg: spellDmg(h, 68, 14), stun: 0.8, color: '255,143,200', style: 'luggage' });
          sfxAt('throw', h);
        } },
      { name: 'Low Pass', icon: 'plane', cd: 60, mana: 110, unlock: 10, ult: true,
        ai: { kind: 'line', range: 1200, speed: 800, radius: 125, pierce: true, cc: true },
        desc: h => `A big plane flies low over the street. It deals ${spellDmg(h, 175, 31)} damage and slows enemies. You and teammates under it get a shield (${spellDmg(h, 70, 16)}).`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay), back = 420;          // the plane comes from behind
          spawnLine({ src: h, x: h.x - d.x * back, y: h.y - d.y * back, dx: d.x, dy: d.y, speed: 1500, range: back + 1200, radius: 125, dmg: spellDmg(h, 175, 31), pierce: true, slow: 0.45, slowDur: 1.6, gift: spellDmg(h, 70, 16), style: 'jet', color: '#ff9fb4' });
          sfxAt('jet', h);
        } },
    ],
  },
  charmer: {
    id: 'charmer', name: 'Ilya', title: 'Certified Charmer', role: 'ranged', color: '#e0485a', skin: '#efc3ab',
    look: { armor: '#e4d8c0', cloth: '#1a1614', accent: '#ff5464', hair: '#3d2b20', visor: '#a9c4cc' },
    blurb: 'Women love him. Enemies feel his hammer of love.', tag: 'Charm and chaos', bars: [3, 2, 5, 3],
    base: { hp: 640, hpL: 87, mana: 350, manaL: 40, dmg: 57, dmgL: 4.2, atkCd: 0.9, range: 395, speed: 215, r: 28, projSpeed: 790 },
    build: ['phase', 'cascade', 'overmind', 'sprint', 'virus', 'second'], gadget: 'barrier',
    passive: { name: 'Full of Love', icon: 'heart', desc: () => 'Kills, assists and charmed heroes put hearts on your hammer (up to 5). Each: +3% damage, until you fall.' },
    quips: {
      0: ['Are you a radio? I feel a connection.', 'Are you a tower? I am falling for you.', 'Do you have a map? I am lost in your eyes.', 'Is it hot here, or is it me? It is me.'],
      1: ['Smooth.', 'I practiced this in my kitchen.', 'Look at the shoes. And the hair.'],
      2: ['Do not look into my eyes. Too late.', 'It is a gift. And a problem.', 'One at a time, please!'],
      3: ['Love hurts. Look up!', 'Special delivery: one hammer of love!', 'I made it with love. And with a lot of steel.'],
      kill: ['It is not you. It is me.', 'I will call you. Maybe.', 'You will miss me.'],
      fall: ['Not the hair…', 'Tell my mirror… I love it…', 'At least I fell handsome…'],
      back: ['Did you miss me? Of course.', 'Sorry, I was fixing my hair.', 'I am back. You may clap now.'],
    },
    abilities: [
      { name: 'Pick-up Line', icon: 'pickup', cd: 5.5, mana: 40, unlock: 2,
        ai: { kind: 'line', range: 820, speed: 1150, radius: 26, cc: true },
        desc: h => `Say something terrible. The first enemy who hears it takes ${spellDmg(h, 86, 18)} damage and is slowed.`,
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay);
          spawnLine({ src: h, x: h.x, y: h.y, dx: d.x, dy: d.y, speed: 1150, range: 820, radius: 26, dmg: spellDmg(h, 86, 18), slow: 0.35, slowDur: 1.5, style: 'heart', color: '#ff4d67' });
          sfxAt('kiss', h);
        } },
      { name: 'Moonwalk', icon: 'moonwalk', cd: 11, mana: 35, unlock: 5,
        ai: { kind: 'dash', range: 380 },
        desc: () => 'Slide backwards toward the pointer, also through walls. Then you attack 45% faster for 4 seconds.',
        cast(h, ax, ay) {
          const d = aimDir(h, ax, ay), len = clamp(d.len, 180, 380);
          startDash(h, d.x, d.y, len, len / 1150, null);
          h.facing = Math.atan2(-d.y, -d.x);          // he looks the other way, of course
          addBuff(h, { id: 'smooth', dur: 4, atkSpeed: 0.45 });
          sfxAt('slide', h);
        } },
      { name: 'The Wink', icon: 'wink', cd: 12, mana: 60, unlock: 8,
        ai: { kind: 'aoeTarget', range: 640, radius: 160, delay: 0.55, cc: true },
        desc: h => `Wink at an area. Enemies take ${spellDmg(h, 70, 14)} damage, fall in love, and only walk to you for 1.2 seconds.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 640);
          spawnAoe({ src: h, x: p.x, y: p.y, r: 160, delay: 0.55, dmg: spellDmg(h, 70, 14), charm: 1.2, color: '255,95,130', style: 'wink' });
          sfxAt('whistle', h);
        } },
      { name: 'Hammer of Love', icon: 'hammer', cd: 58, mana: 100, unlock: 10, ult: true,
        ai: { kind: 'aoeTarget', range: 780, radius: 270, delay: 1.05, cc: true },
        desc: h => `A giant hammer falls from the sky. It deals ${spellDmg(h, 200, 36)} damage and stuns for 1 second. Your fans love it.`,
        cast(h, ax, ay) {
          const p = clampAim(h, ax, ay, 780);
          spawnAoe({ src: h, x: p.x, y: p.y, r: 270, delay: 1.05, dmg: spellDmg(h, 200, 36), stun: 1, color: '255,95,130', big: true, style: 'hammer' });
          fanClub(p.x, p.y, 270);
          sfxAt('charge', h);
        } },
    ],
  },
};
const HERO_IDS = Object.keys(HEROES);
const KEYS = ['Q', 'W', 'E', 'R'];

/* =====================================================================
   Outfits (in the code: paints), reputation and achievements (saved in this browser)
   ===================================================================== */
const PAINTS = {
  factory: { name: 'Classic', level: 1 },
  toxic:   { name: 'Absinthe', level: 2, look: { armor: '#1c2a1c', cloth: '#3f6a34', accent: '#a8e07a', visor: '#dcf4a8' } },
  ghost:   { name: 'Ghost', level: 4, look: { armor: '#dcdad0', cloth: '#8f938c', accent: '#f4fff4', visor: '#8cf0b4' } },
  gold:    { name: 'High Roller', level: 6, look: { armor: '#5c430d', cloth: '#b8860b', accent: '#ffd75e', visor: '#fff6c9' } },
  void:    { name: 'Blood Moon', level: 9, look: { armor: '#120c0b', cloth: '#5a0f14', accent: '#ff3a2e', visor: '#ff7a5a' } },
};
const REP_NAMES = ['Nobody', 'Errand Runner', 'Lookout', 'Private Eye', 'Ghost Hunter', 'Night Shift', 'Headliner', 'City Famous', 'Untouchable', 'Legend'];
const repNeed = level => 300 + 200 * (level - 1);
const ACHIEVEMENTS = {
  first:    { name: 'First Light', text: 'Win a match.' },
  clean:    { name: 'Clean Shift', text: 'Win without being defeated.' },
  hard:     { name: 'Wide Awake', text: 'Win on Hard or Nightmare.' },
  team:     { name: 'Good Company', text: 'Win a 3v3, 5v5 or Rush match.' },
  triple:   { name: 'Three in a Row', text: 'Defeat 3 enemy heroes within 30 seconds.' },
  warden:   { name: 'New Pet', text: 'Take down the Warden yourself or with your team.' },
  dark:     { name: 'Lights Out', text: 'Destroy a tower during a blackout.' },
  farm:     { name: 'Grave Digger', text: 'Make 80 last hits in one match.' },
  fast:     { name: 'Express Delivery', text: 'Win in less than 8 minutes.' },
  everyone: { name: 'Full Roster', text: 'Win with every hero.' },
  twin:     { name: 'Two of Me', text: 'Your Twin defeats an enemy hero.' },
  gap:      { name: 'Mind the Gap', text: 'An enemy hero you hit is caught by the Night Express.' },
  unreal:   { name: 'Possessed', text: 'Reach the highest Swing.' },
  dodge:    { name: 'Close Call', text: 'Make 5 close calls in one match.' },
  truck:    { name: 'Bank Holiday', text: 'Break open a bank truck.' },
  rider:    { name: 'Off with His Horse', text: 'Break the Headless Horseman.' },
  altar:    { name: 'Light Keeper', text: 'Light an altar in the park.' },
  coffin:   { name: 'Rest in Money', text: 'Open a coffin full of money.' },
  artifact: { name: 'Two Full Pockets', text: 'Carry two artifacts at the same time.' },
  night10:  { name: 'Night Owl', text: 'Reach wave 10 in the Night Shift.' },
  night20:  { name: 'Until Sunrise', text: 'Reach wave 20 in the Night Shift.' },
};
