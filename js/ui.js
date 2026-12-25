'use strict';
/* =====================================================================
   Screen: messages, HUD, shop, score table, menu, settings, controls
   ===================================================================== */
const el = {};
for (const n of document.querySelectorAll('[id]')) el[n.id] = n;
let cache = {}, abilityEls = [], slotEls = [], chipEls = [], tiles = {};
function set(key, value, apply) { if (cache[key] !== value) { cache[key] = value; apply(value); } }
function make(tag, cls, html, parent) { const n = document.createElement(tag); if (cls) n.className = cls; if (html !== undefined) n.innerHTML = html; if (parent) parent.appendChild(n); return n; }
function button(cls, html, parent, onClick) { const b = make('button', cls, html, parent); b.type = 'button'; b.addEventListener('click', onClick); return b; }
const fmtTime = t => { const s = Math.max(0, Math.floor(t)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const num = v => Math.round(v).toLocaleString('en-US');

/* ---------- saved progress ---------- */
const career = Object.assign({ level: 1, xp: 0, wins: 0, matches: 0, kills: 0, time: 0, ach: {}, heroWins: {}, night: 0, nightTeam: 0 }, store.get('career', {}));
const sel = Object.assign({ hero: 'archer', diff: 'normal', type: 'duel', gadgets: {}, paints: {} }, store.get('choice', {}));
if (!HEROES[sel.hero]) sel.hero = 'archer';
if (!DIFFS[sel.diff]) sel.diff = 'normal';
if (sel.size) { sel.type = sel.size === 3 ? 'team' : 'duel'; delete sel.size; }      // choice saved by an older version
if (!MODES[sel.type]) sel.type = 'duel';
// What is written on the keys. slot: 0-3 abilities, 4 gadget, 5 stim, 6 Twin
const KEY_NAMES = { aimed: ['Q', 'E', 'F', 'R', 'Shift', 'C', 'Space'], click: ['Q', 'W', 'E', 'R', 'D', 'F', 'Space'] };
const keyName = slot => (clicksOn() ? KEY_NAMES.click : KEY_NAMES.aimed)[slot];
// The ways to play: id, the name on the menu button, the name in the settings.
const CONTROLS = [['keys', 'W A S D + mouse', 'W A S D and mouse: you aim, like in Brawl Stars'], ['click', 'Right click', 'Right click: like in Dota and LoL'], ['sticks', 'Joysticks', 'Joysticks on the screen']];
// A short text: how to use an ability, the relic (4), the flask (5) or the Twin (6).
function howTo(slot) {
  const aim = slot < 5 && !NO_AIM.includes(slotKind(slot));
  if (sticksOn()) return aim ? 'Drag its button to aim, then let go.' : 'Tap its button.';
  return aim ? `Hold ${keyName(slot)} to aim, then let go.` : `Press ${keyName(slot)}.`;
}
const needOf = slot => (slot < 4 ? state.player.def.abilities[slot].unlock : [UNLOCK.relic, UNLOCK.flask, UNLOCK.twin][slot - 4]);        // the level that opens a button
const myGadget = () => (GADGETS[sel.gadgets[sel.hero]] ? sel.gadgets[sel.hero] : HEROES[sel.hero].gadget);
const myPaint = () => (PAINTS[sel.paints[sel.hero]] && PAINTS[sel.paints[sel.hero]].level <= career.level ? sel.paints[sel.hero] : 'factory');
const repName = level => REP_NAMES[Math.min(REP_NAMES.length - 1, Math.floor((level - 1) / 2))];

/* =====================================================================
   Messages
   ===================================================================== */
let toastTimer = 0;
function toast(msg, kind) {
  if (state.mode !== 'play') return;
  el.toast.textContent = msg; el.toast.className = 'show' + (kind ? ' ' + kind : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.toast.className = ''; }, 3400);
}
// Big messages wait for each other, so you can read all of them.
const news = { list: [], until: 0 };
function announce(title, sub, kind) {
  if (state.mode !== 'play') return;
  if (news.list.length > 2) news.list.shift();
  news.list.push({ title, sub, kind });
}
function updateNews(now) {
  if (now < news.until) return;
  const n = news.list.shift();
  if (!n) { if (el.announce.className) el.announce.className = ''; return; }
  el.announce.className = '';
  void el.announce.offsetWidth;            // start the animation again
  el.announce.firstElementChild.textContent = n.title; el.announce.lastElementChild.textContent = n.sub || '';
  el.announce.className = 'show ' + (n.kind || '');
  news.until = now + (news.list.length ? 1700 : 2900);
  say(n.title);
  if (n.kind === 'good' || n.kind === 'bad') sfx('announce');
}
function addFeed(winner, loser) {
  if (state.mode !== 'play') return;
  const face = (h, lost) => `<span class="who ${h.team === DAWN ? 'dawn' : 'dusk'}${lost ? ' lost' : ''}"><i>${faceOf(h.def.id, h.look)}</i>${h === state.player ? 'You' : nameOf(h)}</span>`;
  const row = make('p', '', (winner ? face(winner) : '<span class="who">City</span>') + `<b>${svg('skull')}</b>` + face(loser, true), el.feed);
  while (el.feed.children.length > 4) el.feed.firstChild.remove();
  setTimeout(() => row.remove(), 7000);
}

/* =====================================================================
   HUD
   ===================================================================== */
const BUFFS = {
  focus: ['Focus', 'buff'], iron: ['Shield', 'shield'], mist: ['Healing', 'heal'], wind: ['Healing', 'heal'], stim: ['Flask', 'stim'], cloak: ['Hidden', 'ghost'], ambush: ['Next hit +', 'blade'], surge: ['Next hit +', 'shard'], drone: ['Shield', 'shield'],
  crunch: ['Deadline', 'can'], star1: ['★', 'star'], star2: ['★★', 'star'], star3: ['★★★', 'star'], star4: ['★★★★', 'star'], star5: ['★★★★★', 'star'],
  overdrive: ['Hot Jazz', 'buff'], barrier: ['Shield', 'shield'], plates: ['Brass Buttons', 'shield'], 'p-haste': ['Quicksilver', 'boots'], 'p-power': ['Fury', 'flame'], 'p-shield': ['Guardian', 'shield'], rage: ['Golem Rage', 'titan'], afterimage: ['Fast', 'boots'], restart: ['Second Heart', 'second'], shell: ['Blood Ward', 'shield'], hot: ['On fire', 'flame', 1],
  love1: ['♥', 'hammer'], love2: ['♥♥', 'hammer'], love3: ['♥♥♥', 'hammer'], love4: ['♥♥♥♥', 'hammer'], love5: ['♥♥♥♥♥', 'hammer'], smooth: ['Smooth', 'moonwalk'], charm: ['In love', 'heart', 1],
  runway: ['Next hit +', 'runway'], flight: ['Flying', 'takeoff'], airdrop: ['Shield', 'shield'],
  gin: ['Dragon Gin', 'flame'], powder: ['Hidden', 'ghost'], mask: ['Hidden', 'art-mask'], silk: ['Silk shield', 'shield'], howl: ['Fast', 'boots'], ride: ['Horseman', 'horse'], parade: ['Parade', 'horn'], altar1: ['Altar', 'star'], altar2: ['Two altars', 'star'],
  stun: ['Stunned', 'bolt', 1], slow: ['Slow', 'dash', 1], virus: ['Burning', 'virus', 1],
};
function showTip(node, html) {
  el.tooltip.innerHTML = html; el.tooltip.hidden = false;
  const r = node.getBoundingClientRect(), w = el.tooltip.offsetWidth, h = el.tooltip.offsetHeight;
  el.tooltip.style.left = clamp(r.left + r.width / 2 - w / 2, 8, window.innerWidth - w - 8) + 'px';
  el.tooltip.style.top = (r.top - h - 12 < 8 ? r.bottom + 12 : r.top - h - 12) + 'px';
}
function hideTip() { el.tooltip.hidden = true; ui.previewRange = 0; }
function tipOn(node, html, range) {
  node.addEventListener('mouseenter', () => { const t = html(); if (t) { showTip(node, t); ui.previewRange = range || 0; } });
  node.addEventListener('mouseleave', hideTip);
}
const itemTip = (id, extra) => `<b>${ITEMS[id].name}</b><p>${ITEMS[id].text}</p>${ITEMS[id].effect ? `<p class="fx">${ITEMS[id].effect}</p>` : ''}${extra ? `<small>${extra}</small>` : ''}`;

function buildHud() {
  const p = state.player;
  cache = {}; abilityEls = []; slotEls = []; tiles = {}; news.list = []; news.until = 0; el.announce.className = ''; el.toast.className = '';
  for (const id of ['abilities', 'items', 'shopUpgrades', 'shopParts', 'feed', 'shopInfo', 'modRow', 'coach', 'arts', 'happenings', 'shopTabs']) el[id].innerHTML = '';
  el.portrait.innerHTML = faceOf(p.def.id, p.look); el.heroName.textContent = p.def.name;
  const key = (cls, icon, k, cost, name, tip, range, use) => {
    const b = button('ability ' + cls, `<span class="ic">${svg(icon)}</span><i class="mask"></i><span class="key">${k}</span><span class="cost">${cost}</span><span class="num"></span>`, el.abilities, () => {});
    dragButton(b, abilityEls.length, use);
    b.setAttribute('aria-label', `${name}, key ${k}`); tipOn(b, tip, range);
    abilityEls.push({ root: b, mask: b.querySelector('.mask'), num: b.querySelector('.num'), cost: b.querySelector('.cost') });
  };
  const pv = p.def.passive, pb = make('div', 'ability passive', `<span class="ic">${svg(pv.icon)}</span>`, el.abilities);
  pb.id = 'talent'; el.talent = pb;
  tipOn(pb, () => `<b>${pv.name}</b> <i>your talent, always on</i><p>${pv.desc(p)}</p>`);
  p.def.abilities.forEach((ab, i) => key(ab.ult ? 'ult' : '', ab.icon, keyName(i), ab.mana, ab.name,
    () => `<b>${ab.name}</b> <kbd>${keyName(i)}</kbd><p>${ab.desc(p)}</p><small>Spirit ${ab.mana} · ready again after ${cooldownOf(p, ab).toFixed(1).replace('.0', '')} s${p.level < ab.unlock ? ' · unlocks at level ' + ab.unlock : ''}</small>`,
    ab.ai.range || ab.ai.radius, () => { const a = smartAim(p, ab.ai); order('cast', i, a.x, a.y); }));
  const g = GADGETS[p.gadget];
  key('gadget', g.icon, keyName(4), '', g.name, () => `<b>${g.name}</b> <kbd>${keyName(4)}</kbd><p>${g.desc(p)}</p><small>Your relic · ready again after ${Math.round(gadgetCdOf(p))} s</small>`, g.range || g.radius, () => { const a = smartAim(p, { range: 500 }); order('gadget', a.x, a.y); });
  key('gadget stim', STIM.icon, keyName(5), '2', STIM.name, () => `<b>${STIM.name}</b> <kbd>${keyName(5)}</kbd><p>${STIM.desc(p)}</p>`, 0, () => order('stim'));
  key('twinKey', TWIN.icon, 'Space', '', 'Your Twin', () => `<b>Your Twin</b> <kbd>Space</kbd><p>${TWIN.desc(p)}</p><small>Ready again after ${Math.round(twinCdOf(p) * (state.rules.cd || 1))} s. Last hits, kills and Swing make it faster.</small>`, 0, () => order('twin'));
  el.hud.classList.toggle('nightMode', !!state.night); el.offer.hidden = true; ui.offer = null; el.modRow.dataset.key = '';
  startCoach();
  for (let i = 0; i < 6; i++) {
    const s = button('slot', '', el.items, () => { if (p.items[i]) { toggleShop(true); showItem(p.items[i], i); } else toggleShop(); canvas.focus(); });
    s.setAttribute('aria-label', `Item slot ${i + 1}`);
    tipOn(s, () => (p.items[i] ? itemTip(p.items[i], canShop(p) ? `Right-click to sell for ${sellPrice(p.items[i])}` : 'You can sell it at home') : ''));
    s.addEventListener('contextmenu', e => { e.preventDefault(); sell(i); });
    slotEls.push(s);
  }
  artEls = [];
  for (let i = 0; i < ART_SLOTS; i++) {
    const s = button('slot', '', el.arts, () => { const id = p.arts[i]; toggleShop(true); openTab('zora'); updateShop(false); if (id) showGoods(id, i); canvas.focus(); });
    s.setAttribute('aria-label', `Artifact pocket ${i + 1}`);
    tipOn(s, () => { const id = p.arts[i]; return id ? artTip(id, storeAt(p) && storeAt(p).kind !== 'tiger' ? `Right-click to sell for ${artSell(id)}` : 'You can sell it at the wagon of Madame Zora', id === 'skull' ? `Souls: ${p.souls}` : '') : '<b>Artifact pocket</b><p>Madame Zora sells artifacts in the park. Look for the blue house on the map.</p>'; });
    s.addEventListener('contextmenu', e => { e.preventDefault(); sellArtifact(i); });
    artEls.push(s);
  }
  ui.tab = 'home'; ui.goods = '';
  const tile = (id, box) => {
    const b = button('tile', `<span class="ic">${svg(id)}</span><span class="nm">${ITEMS[id].name}</span><span class="pr"></span>`, box, () => { showItem(id); buy(id); canvas.focus(); });
    b.addEventListener('mouseenter', () => showItem(id)); b.addEventListener('focus', () => showItem(id));
    tiles[id] = { root: b, price: b.querySelector('.pr') };
  };
  UPGRADE_ORDER.forEach(id => tile(id, el.shopUpgrades)); PART_ORDER.forEach(id => tile(id, el.shopParts));
  showItem(p.def.build[0]);
  for (const [node, team] of [[el.pipsDawn, DAWN], [el.pipsDusk, DUSK]]) node.innerHTML = team === DAWN ? '<i class="big"></i><i class="gate"></i><i></i><i></i><i></i>' : '<i></i><i></i><i></i><i class="gate"></i><i class="big"></i>';
  // hero pictures at the top (3v3 and 5v5)
  const team = state.size > 1;
  el.roster.hidden = !team; el.roster.classList.toggle('many', state.size > 3); el.roster.innerHTML = ''; chipEls = [];
  if (team) {
    const sides = [DAWN, DUSK].map(t => make('div', t === DAWN ? 'dawn' : 'dusk', '', el.roster));
    for (const h of state.heroes) {
      const c = make('span', 'chip' + (h === p ? ' me' : ''), `${faceOf(h.def.id, h.look)}<b></b><i></i>`, sides[h.team]);
      c.title = h === p ? `You (${h.def.name})` : heroLabel(h, true); chipEls.push({ h, root: c, num: c.querySelector('b') });
    }
  }
}

let artEls = [];
const artTip = (id, extra, more) => `<b>${ARTIFACTS[id].name}</b> <i>artifact</i><p>${ARTIFACTS[id].text}</p>${ARTIFACTS[id].stats ? `<p>+${ARTIFACTS[id].stats.hp} health</p>` : ''}${more ? `<p class="fx">${more}</p>` : ''}${extra ? `<small>${extra}</small>` : ''}`;

function smartAim(h, a) {
  const range = (a.range || a.radius || 400) + 100, foe = nearestFoe(h, h.team);
  if (foe && dist(h, foe) < range) return foe;
  return nearestEnemy(h, range) || { x: h.x + Math.cos(h.facing) * 300, y: h.y + Math.sin(h.facing) * 300 };
}

function updateHud() {
  const p = state.player;
  if (!p) return;
  const kills = team => state.heroes.reduce((n, h) => n + (h.team === team ? h.kills : 0), 0);
  set('gold', Math.floor(p.gold), v => { el.gold.textContent = num(v); });
  set('clock', fmtTime(state.time), v => { el.clock.textContent = v; });
  if (!state.night) set('kd', kills(DAWN), v => { el.killsDawn.textContent = v; }); if (!state.night) set('ke', kills(DUSK), v => { el.killsDusk.textContent = v; });
  set('lvl', p.level, v => { el.level.textContent = v; });
  const hp = clamp(p.hp / p.maxHp, 0, 1), shield = p.buffs.reduce((n, b) => n + (b.shield > 0 ? b.shield : 0), 0);
  set('hpw', Math.round(hp * 300), v => { el.hpFill.style.transform = el.hpLag.style.transform = `scaleX(${v / 300})`; });
  set('hps', Math.round(Math.min(1, shield / p.maxHp) * 200), v => { el.shFill.style.transform = `scaleX(${v / 200})`; });
  set('hpl', p.alive && hp < 0.3, v => el.hud.classList.toggle('low', v));
  set('hpt', `${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`, v => { el.hpText.textContent = v; });
  set('mw', Math.round(p.mana / p.maxMana * 200), v => { el.manaFill.style.transform = `scaleX(${v / 200})`; });
  set('mt', `${Math.floor(p.mana)} / ${Math.round(p.maxMana)}`, v => { el.manaText.textContent = v; });
  set('xw', p.level >= MAX_LEVEL ? 100 : Math.round(p.xp / xpNeed(p.level) * 100), v => { el.xpFill.style.strokeDasharray = `${v} 100`; });
  set('stats', `${Math.round(p.dmg)} damage · ${p.kills}/${p.deaths}/${p.assists} · ${p.lastHits} last hits`, v => { el.heroStats.textContent = v; });
  const slot = (i, cd, max, locked, noMana) => {
    const a = abilityEls[i];
    set('al' + i, !!locked, v => a.root.classList.toggle('locked', v)); set('am' + i, !!noMana, v => a.root.classList.toggle('nomana', v)); set('aw' + i, cd > 0, v => { a.root.classList.toggle('wait', v); if (!v && cache.built) { a.root.classList.remove('ready'); void a.root.offsetWidth; a.root.classList.add('ready'); } });
    set('ah' + i, Math.round(clamp(cd / max, 0, 1) * 60), v => a.mask.style.setProperty('--k', v / 60)); set('aa' + i, ui.aim === i, v => a.root.classList.toggle('aim', v));
    set('an' + i, locked ? 'Lv ' + locked : cd > 0 ? (cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd))) : '', v => { a.num.textContent = v; });
  };
  p.def.abilities.forEach((ab, i) => slot(i, p.cds[i], cooldownOf(p, ab), p.level < ab.unlock ? ab.unlock : 0, p.mana < ab.mana));
  // A new player sees only what is open now, and the next button that comes.
  const soon = Math.min(...abilityEls.map((q, i) => needOf(i)).filter(n => n > p.level));
  abilityEls.forEach((q, i) => { const need = needOf(i); set('off' + i, need > soon, v => q.root.classList.toggle('off', v)); set('new' + i, need === p.level && p.level > 1, v => q.root.classList.toggle('new', v)); });
  set('seeTalent', p.level >= UNLOCK.talent, v => { el.talent.hidden = !v; }); set('seeTape', p.level >= UNLOCK.twin, v => { el.tape.hidden = !v; });
  set('seeShop', shopKnown(p), v => { el.shopBtn.hidden = !v; el.items.hidden = !v; }); set('seeMana', p.level >= p.def.abilities[0].unlock, v => { el.manaFill.parentNode.style.visibility = v ? '' : 'hidden'; });
  const live = liveTwin(p), lock = i => (p.level < needOf(i) ? needOf(i) : 0);
  slot(4, p.gadgetCd, gadgetCdOf(p), lock(4)); slot(6, live ? 0 : p.twinCd * (state.rules.cd || 1), twinCdOf(p) * (state.rules.cd || 1), lock(6));
  set('twl', !!live, v => { abilityEls[6].root.classList.toggle('live', v); abilityEls[6].cost.textContent = v ? 'Swap' : ''; });
  slot(5, p.stims > 0 ? p.stimCd : 0, STIM.cd, lock(5), p.stims <= 0);
  set('stims', p.stims, v => { abilityEls[5].cost.textContent = v; });
  cache.built = true;
  for (let i = 0; i < 6; i++) set('it' + i, p.items[i] || '', v => { slotEls[i].innerHTML = v ? svg(v) : ''; slotEls[i].classList.toggle('up', !!(v && ITEMS[v].from)); });
  set('buffs', p.buffs.filter(b => BUFFS[b.id] && !(b.id === 'plates' && b.shield <= 0)).map(b => b.id + (b.dur < 100 ? Math.ceil(b.t) : '')).join(), () => {
    el.buffs.innerHTML = p.buffs.filter(b => BUFFS[b.id]).map(b => { const [name, icon, bad] = BUFFS[b.id]; return `<span class="${bad ? 'bad' : ''}">${svg(icon)}${name}${b.dur < 100 ? ` <b>${Math.max(1, Math.ceil(b.t))}</b>` : ''}</span>`; }).join('');
  });
  [state.struct[DAWN], state.struct[DUSK]].forEach((s, team) => {
    const pips = (team === DAWN ? el.pipsDawn : el.pipsDusk).children, list = team === DAWN ? [s.beacon, s.inner, s.t0, s.t1, s.t2] : [s.t0, s.t1, s.t2, s.inner, s.beacon];
    list.forEach((b, j) => { set('pip' + team + j, b.alive, v => pips[j].classList.toggle('on', v)); set('pih' + team + j, state.time - b.lastDamagedAt < 1.5 && b.alive, v => pips[j].classList.toggle('hit', v)); });
  });
  chipEls.forEach(({ h, root, num: n }, i) => {
    set('ca' + i, h.alive, v => root.classList.toggle('dead', !v)); set('ct' + i, h.alive ? String(h.level) : String(Math.ceil(h.respawn)), v => { n.textContent = v; }); set('cl' + i, Math.round(h.hp / h.maxHp * 30), v => root.style.setProperty('--life', v / 30));
  });
  const wardenOn = state.units.find(u => u.type === 'warden' && u.alive);
  if (state.night) {
    const n = state.night;
    set('evn', n.on ? `Wave ${n.wave} · ${n.left} left` : `Wave ${n.wave + 1} in ${Math.max(0, Math.ceil(n.next))}`, v => { el.evBoss.className = 'event warden live'; el.evBoss.innerHTML = svg('moon') + v; });
  } else set('evb', state.boss ? 'on' : wardenOn ? 'w' + wardenOn.team : fmtTime(state.bossAt - state.time), v => {
    el.evBoss.className = 'event warden' + (v === 'on' ? ' live' : v === 'w0' ? ' dawn' : v === 'w1' ? ' dusk' : '');
    el.evBoss.innerHTML = svg('skull') + (v === 'on' ? 'Warden is awake' : v === 'w0' ? 'Your Warden' : v === 'w1' ? 'Enemy Warden' : 'Warden ' + v);
  });
  // An event stays off the screen until shortly before its first time.
  const t = state.time, first = { train: state.rules.trainFirst || TRAIN.first, boss: state.rules.bossFirst || BOSS_FIRST, dark: state.rules.darkFirst || BLACKOUT_FIRST };
  set('seeTrain', t > first.train - EVENT_SHOW, v => { el.evTrain.hidden = !v; }); set('seeBoss', !!state.night || t > first.boss - EVENT_SHOW, v => { el.evBoss.hidden = !v; }); set('seeDark', t > first.dark - EVENT_SHOW, v => { el.evDark.hidden = !v; });
  const tr = state.train, late = tr.on || tr.warned;
  set('evt', late ? 'on' : fmtTime(tr.at - TRAIN.warn - state.time), v => { el.evTrain.className = 'event train' + (late ? ' live' : ''); el.evTrain.innerHTML = svg('train') + (late ? 'Off the track!' : 'Express ' + v); });
  updateFlowHud(p); updateModRow(p); updateCoach(p); drawTape();
  const dark = isBlackout();
  set('evd', dark ? 'on' + Math.ceil(state.blackout.until - state.time) : fmtTime(state.blackout.at - state.time), v => {
    el.evDark.className = 'event dark' + (dark ? ' live' : ''); el.evDark.innerHTML = svg('bolt') + (dark ? `Blackout ${v.slice(2)}` : 'Blackout ' + v);
  });
  set('dead', !p.alive && !state.over, v => { el.deathBanner.hidden = !v; });
  if (!p.alive) set('deadT', Math.ceil(p.respawn), v => { el.deathText.textContent = `You return in ${v} s.${p.level >= UNLOCK.shop ? ' You can shop while you wait (P).' : ''}`; });
  updateParkHud(p);
  const at = canShop(p), next = nextBuy(p, p.def.build);
  set('canBuy', (at && !!next) || !!storeAt(p), v => el.shopBtn.classList.toggle('hot', v));
  if (!el.shop.hidden) updateShop(at, next);
  if (!el.board.hidden) set('board', Math.floor(state.time * 2), () => { el.board.innerHTML = scoreTable(); });
}

// The list under the map: everything that happens now, with an arrow that shows where. And the two pockets for artifacts.
function updateParkHud(p) {
  const list = happenings().slice(0, 6);
  set('hap', list.map(q => q.icon + q.text).join('|'), () => { el.happenings.innerHTML = list.map(q => `<span class="${q.cls}">${svg(q.icon)}${q.text}${q.spot ? `<i>${svg('arrow')}</i>` : ''}<b></b></span>`).join(''); for (let i = 0; i < 6; i++) cache['hpt' + i] = cache['hpd' + i] = undefined; });
  list.forEach((q, i) => {
    const n = el.happenings.children[i]; if (!n) return;
    set('hpt' + i, q.left, v => { n.lastElementChild.textContent = v; });
    if (q.spot) set('hpd' + i, Math.round(Math.atan2(q.spot.y - p.y, q.spot.x - p.x) * 180 / Math.PI / 8) * 8, v => n.style.setProperty('--turn', v));
  });
  const known = parkOpen('zora') || p.arts.length > 0;
  set('seeArts', known, v => { el.arts.hidden = !v; });
  if (known) for (let i = 0; i < ART_SLOTS; i++) { const id = p.arts[i] || ''; set('ar' + i, id + (id === 'skull' ? p.souls : ''), () => { artEls[i].innerHTML = id ? svg('art-' + id) + (id === 'skull' ? `<em>${p.souls}</em>` : '') : ''; artEls[i].classList.toggle('on', !!id); }); }
  // the first time in a shop: say how it works
  const s = storeAt(p);
  set('inStore', s ? s.kind : '', v => {
    if (!v) { if (!el.shop.hidden && ui.tab !== 'home' && ui.byStore) toggleShop(false); return; }
    if (el.shop.hidden) toast(`${STORE[v].name} sells ${STORE[v].what}. ${sticksOn() ? 'Tap Shop' : 'Press P'} to look.`); else openTab(v === 'tiger' ? 'tiger' : 'zora');
  });
}

/* ---------- Flow, mods and first steps ---------- */
function updateFlowHud(p) {
  const f = state.flow, r = FLOW[f.rank];
  set('flv', Math.round(Math.min(100, f.v)), v => { el.flow.classList.toggle('show', v > 3); el.flow.style.setProperty('--k', v / 100); });
  set('flr', f.rank, (v) => { el.flow.style.setProperty('--fc', r.color); el.flowName.textContent = r.name || 'Swing'; el.flow.classList.remove('up'); void el.flow.offsetWidth; if (v) el.flow.classList.add('up'); });
  const chain = state.time - f.chainAt < 6 && f.chain > 1 ? f.chain : 0;
  set('flc', chain + '/' + f.rank, () => { el.flowNote.textContent = [chain ? `${chain} last hits in a row` : '', f.rank ? `+${f.rank * 10}% dollars` : ''].filter(Boolean).join(' · '); });
}
function updateModRow(p) {
  const key = p.mods.join() + '|' + (p.modPicks && !ui.offer ? 1 : 0);
  if (el.modRow.dataset.key === key) return;
  el.modRow.dataset.key = key; el.modRow.innerHTML = '';
  for (const id of p.mods) { const m = MODS[id], n = make('span', 'modIcon', svg(m.icon), el.modRow); n.style.setProperty('--tier', TIERS[m.tier].color); tipOn(n, () => `<b>${m.name}</b> <i>${TIERS[m.tier].name} pact</i><p>${m.text}</p>`); }
  if (p.modPicks && !ui.offer) make('span', 'modIcon wait', String(p.modPicks), el.modRow).title = 'A new pact comes after the fight';
}
// Shows three mods. The match almost stops while you choose. It waits until the fight is over.
// With friends the match goes on, so the cards are small and you can play while you see them.
function watchOffer() {
  const p = state.player, list = p && p.offer;
  if (!list || !p.modPicks || list.includes(ui.lastMod)) { ui.offerAt = 0; return; }          // lastMod: the host does not know about this choice yet
  if (ui.offer || state.over || ui.intro || ui.paused || (!p.alive && !net.on)) return;
  if (!ui.offerAt) ui.offerAt = state.time;
  const t = state.time, busy = t - p.lastHeroDamageAt < 2.2 || t - p.lastHitHeroAt < 1.8 || liveTwin(p) || p.dash || ui.aim >= 0;
  if (t - ui.offerAt < 0.6 || (busy && !net.on && t - ui.offerAt < 14)) return;
  ui.offer = list; ui.offerShown = performance.now(); sfx('offer');
  if (!net.on) { releaseMouse(); hideTip(); toggleShop(false); }
  el.offer.classList.toggle('small', net.on);
  el.offerCards.innerHTML = '';
  list.forEach((id, i) => {
    const m = MODS[id], t2 = TIERS[m.tier], b = button('modCard t' + m.tier, `<kbd>${i + 1}</kbd><span class="ic">${svg(m.icon)}</span><em>${t2.name}${m.twin ? ' · Twin' : ''}</em><b>${m.name}</b><p>${m.text}</p>`, el.offerCards, () => chooseMod(i));
    b.style.setProperty('--tier', t2.color); b.style.animationDelay = i * 0.06 + 's'; b.addEventListener('mouseenter', () => sfx('hoverTick'));
  });
  el.offer.hidden = false;
}
function chooseMod(i) {
  if (!ui.offer || !ui.offer[i] || performance.now() - ui.offerShown < 350) return;      // no choice by accident
  ui.lastMod = ui.offer[i]; ui.offer = null; ui.offerAt = 0; el.offer.hidden = true;
  order('mod', ui.lastMod); canvas.focus();
}
// A short list of first steps for new players.
// Each step: the text, when it is done, and the level it waits for. New things are explained only when they are open.
const COACH = [
  [() => (sticksOn() ? 'Drag on the left side to walk. ' : clicksOn() ? 'Click the road with the right mouse button to walk. ' : 'Walk with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>. ') + (state.night ? 'The monsters come from the right.' : 'Follow your ghouls.'), p => p.walk > 700],
  [() => `${sticksOn() ? 'Tap the right side to attack a ghoul' : clicksOn() ? 'Right-click an enemy ghoul to attack it' : 'Point at an enemy ghoul and click'}. A pale yellow bar means: one hit finishes it. Only the last hit gives you dollars. Make 4 last hits.`, p => p.lastHits >= 4],
  [() => clicksOn() ? 'Right-click an enemy hero. You follow them and attack by yourself. Right-click the road to walk away. Hit one hero.' : `${sticksOn() ? 'Drag the right side to aim, let go to shoot' : 'Hold the left button to aim, let go to shoot'}. Shots at heroes fly straight, so aim where they will be. Hit one.`, p => p.sum.hero > 0],
  [() => `Your first ability is open. ${howTo(0)}`, p => (p.casts || 0) >= 1, 2],
  [() => 'There are three roads. Run through the park between them to help on another road. You are faster there.', p => ui.roads.size >= 2],
  [() => (sticksOn() ? 'Tap <b>Home</b>, stand still, then tap <b>Shop</b> to buy something.' : 'Press <kbd>B</kbd> to go home and <kbd>P</kbd> to buy something.'), p => p.items.length >= 1, UNLOCK.shop],
  [() => `${howTo(6)} Your Twin does your last 5 seconds again.`, p => p.twinUsed >= 1, UNLOCK.twin],
  [() => 'Do it again while your Twin is there. You change places, and it explodes.', p => p.swaps >= 1, UNLOCK.twin],
];
function startCoach() { ui.coach = store.get('coached2', false) ? -1 : 0; ui.coachAt = 0; ui.roads = new Set(); showCoach(); }
function showCoach() {
  const wait = ui.coach >= 0 && state.player.level < (COACH[ui.coach][2] || 1);
  ui.coachWait = wait; el.coach.hidden = ui.coach < 0 || wait;
  if (el.coach.hidden) return;
  el.coach.innerHTML = `<small>First steps ${ui.coach + 1} of ${COACH.length}</small><p>${COACH[ui.coach][0]()}</p>`; el.coach.classList.remove('done');
}
function updateCoach(p) {
  if (ui.coach < 0) return;
  if (p.alive && Math.min(p.x, WORLD_W - p.x) > BASE_X && !offRoad(p.x, p.y)) ui.roads.add(laneOf(p));
  if (ui.coachWait) { if (p.level >= COACH[ui.coach][2]) showCoach(); return; }
  if (ui.coachAt) { if (state.time < ui.coachAt) return; ui.coachAt = 0; ui.coach++; if (ui.coach >= COACH.length) { ui.coach = -1; el.coach.hidden = true; store.set('coached2', true); return; } showCoach(); return; }
  if (COACH[ui.coach][1](p)) { ui.coachAt = state.time + 0.9; el.coach.classList.add('done'); sfx('buff'); }
}

/* ---------- shop ---------- */
let shownItem = null, shownSlot = -1;
// The shop panel has three sides: parts (at home), artifacts (Madame Zora, the Night Peddler) and the black market (The Blind Tiger).
const shopKnown = p => p.level >= UNLOCK.shop || !!storeAt(p);
const TABS = [['home', 'Parts and upgrades', () => true], ['zora', 'Artifacts', () => parkOpen('zora')], ['tiger', 'Black market', () => parkOpen('tiger')]];
function openTab(id) {
  ui.tab = id; ui.goods = ''; cache.shopOk = cache.quick = cache.tabs = undefined;
  if (id === 'home') showItem(shownItem || state.player.def.build[0]);
}
function showGoods(id, slot = -1) {
  const a = ARTIFACTS[id], w = WARES[id], it = a || w, p = state.player;
  el.shopInfo.innerHTML = `<div class="infoTop"><span class="ic">${svg(a ? 'art-' + id : w.icon)}</span><div><strong>${it.name}</strong><p>${it.text}${a && a.stats ? ` +${a.stats.hp} health.` : ''}</p></div></div>${a ? '<p class="into">An artifact goes into its own pocket. You can carry two.</p>' : `<p class="into">It works at once. The bar has a new one after ${w.cd} seconds.</p>`}${slot >= 0 ? `<button type="button" class="btn wide sell">Sell for ${artSell(id)}</button>` : ''}`;
  const s = el.shopInfo.querySelector('.sell'); if (s) s.addEventListener('click', () => { sellArtifact(slot); canvas.focus(); });
}
function buyGoods(id) {
  const p = state.player, a = !!ARTIFACTS[id], problem = a ? artProblem(p, id) : wareProblem(p, id);
  showGoods(id, a ? p.arts.indexOf(id) : -1);
  if (problem) { toast(problem); sfx('deny'); return; }
  order(a ? 'art' : 'ware', id);
}
function sellArtifact(i) {
  const p = state.player, id = p.arts[i], s = storeAt(p); if (!id) return;
  if (!s || s.kind === 'tiger') { toast('You can sell artifacts only at the wagon of Madame Zora in the park.'); sfx('deny'); return; }
  order('unart', i, id); hideTip(); if (!el.shop.hidden) showGoods(id);
}
function updateGoods(p) {
  const s = storeAt(p), zora = ui.tab === 'zora', cheap = zora && s && s.kind === 'peddler', ids = cheap ? state.park.peddler.goods : zora ? ART_IDS : WARE_IDS, key = ui.tab + (cheap ? ids.join() : '');
  if (ui.goods !== key) {
    ui.goods = key; tileGoods = {}; el.shopGoods.innerHTML = ''; el.shopGoods.classList.toggle('market', !zora);
    for (const id of ids) {
      const it = ARTIFACTS[id] || WARES[id], b = button('tile' + (cheap ? ' sale' : ''), `<span class="ic">${svg(zora ? 'art-' + id : it.icon)}</span><span class="nm">${it.name}</span><span class="pr"></span>`, el.shopGoods, () => { buyGoods(id); canvas.focus(); });
      const show = () => showGoods(id, zora ? p.arts.indexOf(id) : -1); b.addEventListener('mouseenter', show); b.addEventListener('focus', show);
      tileGoods[id] = { root: b, price: b.querySelector('.pr') }; cache['gp' + id] = cache['gb' + id] = cache['go' + id] = undefined;
    }
    showGoods(ids[0], zora ? p.arts.indexOf(ids[0]) : -1);
  }
  const here = s && (s.kind === 'tiger') === !zora;
  set('goodsOk', key + here, () => {
    el.shopNote.textContent = here ? (cheap ? 'Everything is cheap here, but the Peddler leaves soon.' : zora ? 'You can buy now. You have two pockets for artifacts.' : 'You can buy now. Everything works at once.') : `${zora ? 'Madame Zora has a blue wagon' : 'The Blind Tiger is a small bar'} in the park. There are two of them. Walk there to buy.`;
    el.shopNote.classList.toggle('ok', !!here);
  });
  for (const id in tileGoods) {
    const t = tileGoods[id], own = zora && p.arts.includes(id), wait = zora ? 0 : Math.ceil(wareWait(p, id));
    set('gp' + id, own ? 'Yours' : wait ? `${wait} s` : String(zora ? artPrice(id, s) : WARES[id].cost), v => { t.price.textContent = v; });
    set('gb' + id, !(zora ? artProblem(p, id) : wareProblem(p, id)), v => t.root.classList.toggle('can', v)); set('go' + id, own, v => t.root.classList.toggle('own', v));
  }
}
let tileGoods = {};
function showItem(id, slot = -1) {
  const p = state.player, it = ITEMS[id]; shownItem = id; shownSlot = slot;
  const parts = it.from ? it.from.map(f => `<button type="button" class="part${p.items.includes(f) ? ' own' : ''}" data-id="${f}">${svg(f)}${ITEMS[f].name}</button>`).join('') : '';
  const into = it.from ? '' : UPGRADE_ORDER.filter(u => ITEMS[u].from.includes(id)).map(u => ITEMS[u].name).join(', ');
  el.shopInfo.innerHTML = `<div class="infoTop"><span class="ic">${svg(id)}</span><div><strong>${it.name}</strong><p>${it.text}</p></div></div>${it.effect ? `<p class="fx">${it.effect}</p>` : ''}${parts ? `<div class="from"><span>Made from</span>${parts}</div>` : `<p class="into">Used in: ${into}</p>`}${slot >= 0 ? `<button type="button" class="btn wide sell">Sell for ${sellPrice(id)}</button>` : ''}`;
  for (const b of el.shopInfo.querySelectorAll('.part')) b.addEventListener('click', () => { buy(b.dataset.id); showItem(id); });
  const s = el.shopInfo.querySelector('.sell'); if (s) s.addEventListener('click', () => { sell(slot); canvas.focus(); });
}
function buy(id) {
  const p = state.player, problem = buyProblem(p, id);
  if (problem) { toast(problem); sfx('deny'); return; }
  order('buy', id);
}
function sell(i) {
  const p = state.player, id = p.items[i];
  if (!id) return;
  if (!canShop(p)) { toast('You can sell only at home.'); sfx('deny'); return; }
  order('sell', i, id); hideTip(); if (!el.shop.hidden) showItem(id);
}
function updateShop(at, next) {
  const p = state.player, open = TABS.filter(t => t[2]()), here = storeAt(p);
  set('tabs', open.length + ui.tab + (here ? here.kind : at), () => {
    el.shopTabs.hidden = open.length < 2; el.shopTabs.innerHTML = '';
    for (const [id, name] of open) { const b = button('pill', name, el.shopTabs, () => { openTab(id); sfx('click'); canvas.focus(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-pressed', String(ui.tab === id)); }
    el.shopHome.hidden = ui.tab !== 'home'; el.shopGoods.hidden = ui.tab === 'home';
    el.shopTitle.textContent = ui.tab === 'home' ? 'Shop' : ui.tab === 'tiger' ? STORE.tiger.name : here && here.kind === 'peddler' ? STORE.peddler.name : STORE.zora.name;
  });
  if (ui.tab !== 'home') { updateGoods(p); return; }
  set('shopOk', at, v => { el.shopNote.textContent = v ? 'You can buy now. Two parts make one upgrade.' : `You can buy only at home. ${sticksOn() ? 'Tap Home' : 'Press B'} to go there.`; el.shopNote.classList.toggle('ok', v); });
  const goal = p.def.build.find(b => !has(p, b));
  set('quick', next ? next + priceOf(p, next).price : goal ? 'wait' + goal + Math.ceil(p.gold / 10) : 'done', () => {
    el.quickBuy.disabled = !next || !at;
    el.quickBuy.innerHTML = next ? `<span>Suggested${next !== goal && goal ? ` · part of ${ITEMS[goal].name}` : ''}</span><b>${svg(next)}${ITEMS[next].name}</b><em>${priceOf(p, next).price}</em>` : goal ? `<span>Save dollars for</span><b>${svg(goal)}${ITEMS[goal].name}</b><em>${priceOf(p, goal).price}</em>` : '<b>Your set is complete</b>';
  });
  el.quickBuy.dataset.id = next || '';
  for (const id in tiles) {
    const t = tiles[id];
    set('tp' + id, priceOf(p, id).price, v => { t.price.textContent = v; t.price.classList.toggle('cut', v < ITEMS[id].cost); });
    set('tb' + id, !buyProblem(p, id), v => t.root.classList.toggle('can', v)); set('to' + id, p.items.includes(id), v => t.root.classList.toggle('own', v));
  }
}
function toggleShop(force) {
  const open = force !== undefined ? force : el.shop.hidden;
  if (open === !el.shop.hidden) return;
  el.shop.hidden = !open; if (open) {
    const s = storeAt(state.player); ui.byStore = !!s;
    el.help.hidden = true; openTab(s ? (s.kind === 'tiger' ? 'tiger' : 'zora') : 'home');
  }
  sfx('click');
}
function toggleHelp(open) { el.help.hidden = !open; if (open) el.shop.hidden = true; }

/* ---------- score table ---------- */
const gradeOf = h => {
  const won = state.winner === h.team, m = Math.max(4, state.time / 60), mates = state.heroes.filter(o => o.team === h.team), total = mates.reduce((n, o) => n + o.kills, 0) || 1;
  const s = (h.kills * 2 + h.assists * 1.4 - h.deaths * 1.6) / m * 3.2 + (h.kills + h.assists) / total * 1.6 + h.lastHits / m * 0.28 + h.sum.hero / m / 260 + h.sum.build / m / 380 + h.sum.heal / m / 300 + (won ? 1.6 : 0);
  return { s, g: s > 9.5 ? 'S' : s > 7 ? 'A' : s > 4.7 ? 'B' : s > 2.6 ? 'C' : 'D' };
};
function scoreTable(end) {
  const p = state.player, best = end ? state.heroes.reduce((a, b) => (gradeOf(b).s > gradeOf(a).s ? b : a)) : null;
  const row = h => `<tr class="${h.team === DAWN ? 'dawn' : 'dusk'}${h === p ? ' me' : ''}${h.alive || end ? '' : ' dead'}"><td class="hero"><i>${faceOf(h.def.id, h.look)}</i><span><b>${h === p ? 'You' : nameOf(h)}</b><small>${h === best ? 'Best player' : `Level ${h.level}`}</small></span></td><td>${h.kills} / ${h.deaths} / ${h.assists}</td><td>${h.lastHits}</td><td>${num(h.sum.hero)}</td><td>${num(h.sum.build)}</td><td>${num(h.sum.heal)}</td><td>${num(h.sum.earned)}</td><td class="its">${h.items.map(i => `<i title="${ITEMS[i].name}" class="${ITEMS[i].from ? 'up' : ''}">${svg(i)}</i>`).join('')}${h.arts.map(i => `<i title="${ARTIFACTS[i].name}" class="art">${svg('art-' + i)}</i>`).join('')}</td></tr>`;
  return `<table class="score2${state.size > 3 ? ' many' : ''}"><thead><tr><th>Hero</th><th>Kills / Deaths / Assists</th><th>Last hits</th><th>Hero damage</th><th>Building damage</th><th>Healing</th><th>Dollars</th><th>Items</th></tr></thead>${[DAWN, DUSK].map(t => `<tbody>${state.heroes.filter(h => h.team === t).map(row).join('')}</tbody>`).join('')}</table>`;
}

/* =====================================================================
   Menu
   ===================================================================== */
function radio(box, ids, html, current, choose, cls) {
  box.innerHTML = '';
  for (const id of ids) {
    const b = button(cls || 'pill', html(id), box, () => { choose(id); sfx('click'); refreshMenu(); });
    b.dataset.id = id; b.setAttribute('role', 'radio'); b.addEventListener('mouseenter', () => sfx('hoverTick'));
  }
  box.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
    const all = [...box.children].filter(b => !b.disabled), n = all[(all.indexOf(document.activeElement) + d + all.length) % all.length]; if (n) { n.focus(); n.click(); } e.preventDefault();
  });
  box.current = current;
}
function buildMenu() {
  radio(el.sizePick, Object.keys(MODES), id => MODES[id].label, () => sel.type, id => { if (!net.role || fitsRoom(id)) sel.type = id; });
  radio(el.diffPick, Object.keys(DIFFS), id => DIFFS[id].label, () => sel.diff, id => { sel.diff = id; });
  radio(el.gadgetPick, GADGET_IDS, id => svg(GADGETS[id].icon) + `<span class="sr">${GADGETS[id].name}</span>`, myGadget, id => { sel.gadgets[sel.hero] = id; });
  radio(el.paintPick, Object.keys(PAINTS), id => `<span class="sr">${PAINTS[id].name}</span><i></i><i></i><i></i>`, myPaint, id => { if (PAINTS[id].level <= career.level) sel.paints[sel.hero] = id; else ui.lockedPaint = id; });
  radio(el.heroPick, HERO_IDS, id => `${faceOf(id)}<b>${HEROES[id].name}</b>`, () => sel.hero, id => { sel.hero = id; }, 'heroTab');
  refreshMenu();
}
const STAT_NAMES = ['Damage', 'Health', 'Control', 'Speed'];
function refreshMenu() {
  for (const box of [el.sizePick, el.diffPick, el.gadgetPick, el.paintPick, el.heroPick]) for (const b of box.children) { const on = b.dataset.id === box.current(); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  const d = HEROES[sel.hero], paint = PAINTS[myPaint()], look = Object.assign({}, d.look, paint.look), g = GADGETS[myGadget()], probe = menuHero();
  el.sizeNote.innerHTML = MODES[sel.type].note + (MODES[sel.type].night && career.night ? ` <b>Your best: wave ${career.night}.</b>` : ''); el.gadgetKey.textContent = keyName(4);
  el.controlBtn.innerHTML = `Controls: <b>${CONTROLS.find(c => c[0] === settings.control)[1]}</b>`;
  el.diffNote.textContent = DIFFS[sel.diff].note; el.gadgetNote.innerHTML = `<b>${g.name}.</b> ${g.desc(probe)} It opens at level ${UNLOCK.relic}.`;
  [...el.paintPick.children].forEach(b => { const q = PAINTS[b.dataset.id], l = Object.assign({}, d.look, q.look); b.classList.toggle('locked', q.level > career.level); [l.armor, l.cloth, l.accent].forEach((c, i) => { b.querySelectorAll('i')[i].style.background = c; }); });
  const locked = ui.lockedPaint && PAINTS[ui.lockedPaint]; ui.lockedPaint = null;
  el.paintNote.textContent = locked ? `${locked.name} unlocks at reputation level ${locked.level}. Play matches to get there.` : paint.name;
  const lookKey = sel.hero + myPaint();
  if (el.stage.dataset.key !== lookKey) {
    el.stage.dataset.key = lookKey; el.stage.style.setProperty('--hero', look.accent); el.startScreen.style.setProperty('--hero', look.accent);
    el.stage.innerHTML = `<div class="frame">${portrait(sel.hero, look)}<span class="scan"></span></div><div class="plateName"><b>${d.name}</b><span>${d.title}</span></div>`;
  }
  el.dossier.innerHTML = `<p class="tags"><span>${d.tag}</span><span>${career.heroWins[sel.hero] || 0} ${career.heroWins[sel.hero] === 1 ? 'win' : 'wins'}</span></p><p class="blurb">${d.blurb}</p>
    <dl class="bars">${d.bars.map((v, i) => `<dt>${STAT_NAMES[i]}</dt><dd aria-label="${v} of 5">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= v ? 'on' : ''}"></i>`).join('')}</dd>`).join('')}</dl>
    <ul class="skills"><li><span class="ic">${svg(d.passive.icon)}</span><div><b>${d.passive.name}</b> <em>level ${UNLOCK.talent}, always on</em><p>${d.passive.desc(probe)}</p></div></li>${d.abilities.map((a, i) => `<li class="${a.ult ? 'ult' : ''}"><span class="ic">${svg(a.icon)}</span><div><b>${a.name}</b> <kbd>${keyName(i)}</kbd> <em>level ${a.unlock}</em><p>${a.desc(probe)}</p></div></li>`).join('')}<li class="twin"><span class="ic">${svg('twin')}</span><div><b>Your Twin</b> <kbd>Space</kbd> <em>level ${UNLOCK.twin}</em><p>A copy of you repeats your last 5 seconds. Press again to swap places: it explodes.</p></div></li></ul>`;
  const need = repNeed(career.level);
  el.careerBtn.innerHTML = `<span>Reputation ${career.level}</span><b>${repName(career.level)}</b><i style="--k:${clamp(career.xp / need, 0, 1)}"></i>`;
  store.set('choice', { hero: sel.hero, diff: sel.diff, type: sel.type, gadgets: sel.gadgets, paints: sel.paints });
  refreshLobby();
}
const menuHero = () => { const b = HEROES[sel.hero].base; return { level: 1, spellPower: 0, maxHp: b.hp, maxMana: b.mana, dmg: b.dmg, mods: [], def: HEROES[sel.hero] }; };

/* ---------- settings and career ---------- */
function openCover(node, html) { node.innerHTML = `<div class="box">${html}<button type="button" class="primary done">Done</button></div>`; node.hidden = false; node.scrollTop = 0; const d = node.querySelector('.done'); d.addEventListener('click', () => { closeCover(node); sfx('click'); }); d.focus({ preventScroll: true }); }
function closeCover(node) { node.hidden = true; if (!el.pause.hidden) el.resumeBtn.focus(); }
function openSettings() {
  const q = [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];
  const check = (key, name, note) => `<label class="check"><input type="checkbox" data-key="${key}"${settings[key] ? ' checked' : ''}><span><b>${name}</b><small>${note}</small></span></label>`;
  openCover(el.settings, `<h2>Settings</h2><h3>Graphics</h3><div class="pills" id="qPick">${q.map(([id, n]) => `<button type="button" class="pill" data-id="${id}" aria-pressed="${settings.quality === id}">${n}</button>`).join('')}</div><p class="small">Auto lowers the quality if the game runs slowly.</p>
    <h3>Sound</h3><label class="range">Music<input type="range" min="0" max="1" step="0.05" data-key="music" value="${settings.music}"></label><label class="range">Effects<input type="range" min="0" max="1" step="0.05" data-key="sfx" value="${settings.sfx}"></label><label class="check"><input type="checkbox" id="muteBox"${audio.muted ? ' checked' : ''}><span><b>Mute everything</b><small>Key M</small></span></label>
    <h3>Game</h3><div class="pills" id="cPick">${CONTROLS.map(([id, , n]) => `<button type="button" class="pill" data-id="${id}" aria-pressed="${settings.control === id}">${n}</button>`).join('')}</div>${check('voice', 'Announcer voice', 'Your computer reads the big messages aloud.')}${check('instant', 'Instant abilities', 'Use an ability at once when you press the key, without holding to aim.')}${check('shake', 'Screen shake', 'The camera shakes when something explodes.')}${check('flashes', 'Flash effects', 'Bright flashes, lightning, and a moving picture when you are hit.')}`);
  const save = () => store.set('settings', settings);
  for (const b of el.settings.querySelectorAll('#qPick button')) b.addEventListener('click', () => { settings.quality = b.dataset.id; save(); applyQuality(); for (const o of b.parentNode.children) o.setAttribute('aria-pressed', String(o === b)); sfx('click'); });
  for (const b of el.settings.querySelectorAll('#cPick button')) b.addEventListener('click', () => { setControl(b.dataset.id); for (const o of b.parentNode.children) o.setAttribute('aria-pressed', String(o === b)); sfx('click'); });
  for (const i of el.settings.querySelectorAll('[data-key]')) i.addEventListener('input', () => { settings[i.dataset.key] = i.type === 'range' ? Number(i.value) : i.checked; save(); initAudio(); applyVolume(); });
  el.settings.querySelector('#muteBox').addEventListener('change', e => setMuted(e.target.checked));
}
function setControl(id) {
  releaseMouse(); ui.aim = -1; ui.amove = false; ui.marker = null;
  settings.control = id; store.set('settings', settings); ui.keys = {}; showSticks(); buildHelp(); refreshMenu();
  if (state.mode === 'play' && state.player) { const step = ui.coach, roads = ui.roads; stopSteer(); buildHud(); ui.coach = step; ui.roads = roads; showCoach(); }
}
function showSticks() { document.body.classList.toggle('sticks', sticksOn()); el.sticks.hidden = !sticksOn(); }
function buildHelp() {
  const keys = !sticksOn(), click = clicksOn(), k = (...a) => a.map(n => `<kbd>${n}</kbd>`).join('');
  el.helpList.innerHTML = [
    ...(click ? [[k('Right button'), 'walk, or attack the enemy under the pointer. Hold to keep walking'], [k('A'), 'then left button: walk and attack everything on the way'], [k('S'), 'stop, and do not attack']] : [
    keys ? [k('W', 'A', 'S', 'D'), 'walk'] : [k('Left side'), 'drag: walk'],
    keys ? [k('Left button'), 'attack toward the pointer. Hold to see the line, let go to shoot'] : [k('Right side'), 'drag to aim, let go to shoot. Tap: attack the best ghoul'],
    keys ? [k('Right button'), 'do not shoot'] : [k('Back to the middle'), 'do not shoot']]),
    [k(...[0, 1, 2, 3].map(keyName)), keys ? 'abilities. Hold to aim, let go to use' : 'abilities. Or drag their buttons to aim'], [k('Space'), 'your Twin repeats your last 5 seconds. Press again to swap places'],
    [k(keyName(4)), 'your relic'], [k(keyName(5)), 'flask: heal yourself'], [k('1', '2', '3'), 'sign a pact'],
    [k('B'), 'go home (stand still for 4 seconds)'], [k('P'), 'shop. It works at home, and at the shops in the park'], [k('Tab'), 'hold to see the score table'], [k('Wheel'), 'move the camera closer or farther'], [k('M'), 'sound on or off'], [k('Esc'), 'pause and menu'],
  ].filter(r => r[1]).map(r => `<li>${r[0]} ${r[1]}</li>`).join('');
}
function openCareer() {
  const need = repNeed(career.level);
  openCover(el.career, `<h2>${repName(career.level)}</h2><p class="small">Reputation level ${career.level}. ${num(career.xp)} of ${num(need)} points to the next level.</p><div class="meter"><i style="--k:${clamp(career.xp / need, 0, 1)}"></i></div>
    <p class="totals"><span><b>${career.matches}</b> ${career.matches === 1 ? 'match' : 'matches'}</span><span><b>${career.wins}</b> ${career.wins === 1 ? 'win' : 'wins'}</span><span><b>${career.kills}</b> ${career.kills === 1 ? 'kill' : 'kills'}</span><span><b>${Math.round(career.time / 60)}</b> minutes</span>${career.night ? `<span>best Night Shift: wave <b>${career.night}</b></span>` : ''}</p>
    <h3>Outfits</h3><p class="paintList">${Object.values(PAINTS).map(q => `<span class="${q.level <= career.level ? 'on' : ''}">${q.name}<small>${q.level <= career.level ? 'Unlocked' : 'Level ' + q.level}</small></span>`).join('')}</p>
    <h3>Achievements</h3><ul class="ach">${Object.entries(ACHIEVEMENTS).map(([id, a]) => `<li class="${career.ach[id] ? 'on' : ''}">${svg('star')}<span><b>${a.name}</b><small>${a.text}${id === 'everyone' && !career.ach[id] ? ` ${Object.keys(career.heroWins).length} of ${HERO_IDS.length} done.` : ''}</small></span></li>`).join('')}</ul>`);
}

/* =====================================================================
   Mouse and keys
   ===================================================================== */
const mouse = { sx: 0, sy: 0, down: false, seen: false, walk: false, button: 0, lastCmd: 0 };          // walk: the held button makes the hero walk
function mouseWorld() {
  const p = state.player;
  if (!mouse.seen) return p ? { x: p.x + Math.cos(p.facing) * 400, y: p.y + Math.sin(p.facing) * 400 } : { x: cam.x, y: cam.y };
  return { x: (mouse.sx - view.cw / 2) / view.scale + cam.x, y: (mouse.sy - view.ch / 2) / view.scale + cam.y };
}
const laserAim = () => (sticksOn() ? smartAim(state.player, { range: 750 }) : mouseWorld());
function trackPointer(e) { mouse.sx = e.clientX; mouse.sy = e.clientY; mouse.seen = true; }
function enemyAt(x, y) {
  let best = null, bd = Infinity;
  for (const u of state.units) {
    if (!u.alive || u.team === DAWN || u.hidden) continue;
    // Towers are drawn higher than the ground, so the top of a tower can be clicked too.
    const lift = u.kind === 'tower' ? 130 : 0, d = Math.min(Math.hypot(u.x - x, u.y - y), lift ? Math.hypot(px(u.x, lift) - x, py(u.y, lift) - y) : Infinity) - u.r - (u.kind === 'hero' ? 10 : 0);
    if (d < 14 && d < bd) { best = u; bd = d; }
  }
  return best;
}
/* ---------- controls like in Brawl Stars ----------
   Left stick: walk. Attack stick: drag to aim, let go to shoot. A short tap shoots at the best ghoul.
   Ability buttons work the same way: drag to aim and let go, or tap.
   With W A S D and a mouse: hold the left button (or the key of an ability) to aim, let go to use it. */
const ATTACK = 9, STICK_R = 62, DEAD = 0.25;          // ATTACK: the number of the basic attack in ui.aim. DEAD: a stick closer to its middle than this does nothing
const sticksOn = () => settings.control === 'sticks', clicksOn = () => settings.control === 'click';
const attackReady = () => state.mode === 'play' && !state.over && !ui.intro && !ui.paused && state.player && state.player.alive && !(ui.offer && !net.on);
ui.pull = null;           // the pulled attack stick or ability button: x, y from -1 to 1
// The place the player aims at now.
function aimPoint() {
  const p = state.player, q = ui.pull;
  if (!p || !sticksOn() && !q) return mouseWorld();
  if (!q) return { x: p.x + Math.cos(p.facing) * 300, y: p.y + Math.sin(p.facing) * 300 };
  const ai = ui.aim >= 0 && ui.aim < 4 ? p.def.abilities[ui.aim].ai : null, reach = ui.aim === ATTACK ? p.range : ai ? ai.range || ai.radius || 300 : GADGETS[p.gadget].range || 300;
  return { x: p.x + q.x * reach, y: p.y + q.y * reach };
}
function shoot(dx, dy, target) { const len = Math.hypot(dx, dy) || 1; order('fire', dx / len * 1000, dy / len * 1000, target ? target.id : 0); }
const protectedNote = t => toast(t.kind === 'beacon' ? 'The Beacon is protected. Destroy the last tower first.' : 'This tower is protected. Destroy one of the road towers first.');
// The mouse was released: a ghoul under the pointer gets the shot for sure. Everything else is a straight shot, so heroes must be aimed at.
function shootAt(w) {
  const p = state.player, t = enemyAt(w.x, w.y);
  if (t && t.invulnerable) protectedNote(t);
  shoot(w.x - p.x, w.y - p.y, t && canLock(t) && !t.invulnerable && canHit(p, t) ? t : null);
}
// A short tap on the attack stick: first a ghoul that one hit can finish, then the closest one. Never a hero.
function quickShot() {
  const p = state.player; let best = null, bs = Infinity;
  for (const u of state.units) {
    if (!u.alive || u.team === p.team || u.invulnerable || !canLock(u) || !sees(p.team, u) || !canHit(p, u)) continue;
    const v = dist(p, u) - u.r + (isSoft(u) ? 0 : 300) + (u.team === ROGUE && !u.angry ? 500 : 0) - (isSoft(u) && u.hp <= p.dmg ? 1000 : 0);
    if (v < bs) { bs = v; best = u; }
  }
  if (best) shoot(best.x - p.x, best.y - p.y, best); else shoot(Math.cos(p.facing), Math.sin(p.facing), null);
}

const stick = { move: null, attack: null };
const pullOf = (o, e) => { const dx = e.clientX - o.ox, dy = e.clientY - o.oy, len = Math.hypot(dx, dy), k = 1 / Math.max(STICK_R, len); return { x: dx * k, y: dy * k, len: Math.min(1, len / STICK_R) }; };
function showStick(name, o) {
  const n = el[name === 'move' ? 'stickMove' : 'stickAttack'];
  n.classList.toggle('on', !!o); n.style.left = o ? o.ox + 'px' : ''; n.style.top = o ? o.oy + 'px' : ''; n.style.right = n.style.bottom = o ? 'auto' : '';
  n.firstElementChild.style.transform = o ? `translate(${o.x * STICK_R}px, ${o.y * STICK_R}px)` : '';
}
function grabStick(e) {
  const name = e.clientX < window.innerWidth * 0.45 ? 'move' : 'attack';
  if (stick[name]) return;
  stick[name] = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0, len: 0, far: false };
  showStick(name, stick[name]);
}
function dragStick(e) {
  for (const name in stick) {
    const o = stick[name];
    if (!o || o.id !== e.pointerId) continue;
    Object.assign(o, pullOf(o, e)); if (o.len > DEAD) o.far = true;
    if (name === 'attack' && ui.aim !== ATTACK && o.len > DEAD && attackReady()) { ui.aim = ATTACK; ui.aimSince = 0; }
    if (name === 'attack') { if (o.len > DEAD) ui.pull = o; else if (ui.aim === ATTACK) { ui.aim = -1; ui.pull = null; } }
    showStick(name, o);
  }
}
function dropStick(e, cancel) {
  for (const name in stick) {
    const o = stick[name];
    if (!o || o.id !== e.pointerId) continue;
    stick[name] = null; showStick(name, null);
    if (name !== 'attack') continue;
    if (!cancel && attackReady()) { if (o.len > DEAD) shoot(o.x, o.y, null); else if (!o.far) quickShot(); }       // back in the middle: no shot
    if (ui.aim === ATTACK) ui.aim = -1;
    ui.pull = null;
  }
}
// An ability button: tap it, or drag it to aim and let go. Back to the middle: cancel.
function dragButton(b, i, tap) {
  let o = null;
  const end = () => { o = null; ui.pull = null; if (ui.aim === i) ui.aim = -1; };
  b.addEventListener('pointerdown', e => { if (e.button) return; hideTip(); o = { id: e.pointerId, ox: e.clientX, oy: e.clientY, len: 0, far: false }; try { b.setPointerCapture(e.pointerId); } catch (err) { /* not important */ } });
  b.addEventListener('pointermove', e => {
    if (!o || o.id !== e.pointerId || i > 4) return;
    Object.assign(o, pullOf(o, e)); if (o.len > DEAD) o.far = true;
    if (o.far && attackReady() && !NO_AIM.includes(slotKind(i))) { ui.aim = o.len > DEAD ? i : -1; ui.pull = o.len > DEAD ? o : null; }
  });
  b.addEventListener('pointerup', e => {
    if (!o || o.id !== e.pointerId) return;
    if (attackReady()) { if (o.far && i < 5 && !NO_AIM.includes(slotKind(i))) { if (o.len > DEAD) { ui.aim = i; ui.pull = o; useSlot(i); } } else tap(); }
    end(); canvas.focus();
  });
  b.addEventListener('pointercancel', end);
  b.addEventListener('click', e => { if (e.detail === 0) { tap(); canvas.focus(); } });          // Enter on the keyboard
}

/* ---------- walking: the left stick or W A S D ---------- */
ui.keys = {};
const STEER = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
const steering = { sent: '', at: 0 };
function handleSteer(now) {
  const p = state.player;
  if (clicksOn()) return;
  if (!p || !p.alive) { steering.sent = ''; return; }
  let x = 0, y = 0;
  if (!ui.paused) {
    for (const k in STEER) if (ui.keys[k]) { x += STEER[k][0]; y += STEER[k][1]; }
    const o = stick.move;
    if (o && o.len > 0.15) { x = o.x; y = o.y; }
  }
  const what = `${x.toFixed(1)},${y.toFixed(1)}`, moving = x || y, age = now - steering.at;
  // A guest sends this over the internet: at once when something changes (a stick changes all the time, so not more than 20 times per second), and again from time to time.
  if (net.role === 'guest' && (what === steering.sent ? age < (moving ? 400 : Infinity) : moving && steering.sent && steering.sent !== '0.0,0.0' && age < 50)) return;
  steering.sent = what; steering.at = now;
  order('steer', x, y);
}
function stopSteer() { steering.sent = ''; order('steer', 0, 0); }
function releaseMouse() { mouse.down = mouse.walk = false; ui.pull = null; if (ui.aim === ATTACK) ui.aim = -1; for (const name in stick) { stick[name] = null; showStick(name, null); } }
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch' && !sticksOn() && state.mode === 'play') { setControl('sticks'); toast('Left side: walk. Right side: drag to aim, let go to shoot.'); }
  if (clicksOn()) return;          // see mousedown below
  if (!attackReady() && !(sticksOn() && state.mode === 'play' && !ui.intro && !ui.paused)) return;
  e.preventDefault(); canvas.focus(); trackPointer(e);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not important */ }
  if (sticksOn()) { grabStick(e); return; }
  if (e.button !== 0) { ui.aim = -1; mouse.down = false; return; }                  // the right button cancels
  if (ui.aim >= 0) { fireAim(); return; }                                           // an ability is aimed with its key: the left button uses it
  mouse.down = true; ui.aim = ATTACK; ui.aimSince = performance.now();
});
window.addEventListener('pointermove', e => {
  trackPointer(e); dragStick(e);
  if (mouse.down && (e.buttons & 2)) { mouse.down = false; ui.aim = -1; }          // the right button while the left one is down: no pointerdown comes for it, only this event
});
canvas.addEventListener('pointerup', e => {
  if (clicksOn()) return;
  if (sticksOn()) { dropStick(e); return; }
  if (e.button !== 0) return;
  const go = mouse.down && ui.aim === ATTACK && attackReady();
  mouse.down = false; if (ui.aim === ATTACK) ui.aim = -1;
  if (go) { trackPointer(e); shootAt(mouseWorld()); }
});
canvas.addEventListener('pointercancel', e => { dropStick(e, true); releaseMouse(); });
/* ---------- right-click controls, like in Dota and LoL ----------
   Right button: walk, or attack the enemy under the pointer. A, then the left button: walk and attack everything on the way.
   These are mouse events, not pointer events: a pointer event does not come for the second button while the first one is down. */
function clickOrderAt(sweep) {
  const w = mouseWorld(), t = enemyAt(w.x, w.y), mark = (q, attack) => { ui.marker = { x: q.x, y: q.y, attack, at: performance.now() }; };
  ui.amove = false; mouse.walk = false;
  if (t && t.invulnerable) { protectedNote(t); sfx('deny'); return; }
  if (t) { order('attack', t.id); mark(t, true); return; }
  const g = groundPoint(w); order(sweep ? 'sweep' : 'go', g.x, g.y); mark(g, sweep); mouse.walk = !sweep;
}
// Hold the right button to keep walking toward the pointer.
function handleHeldMouse(now) {
  if (!mouse.walk || !clicksOn() || !attackReady() || now - mouse.lastCmd < 90) return;
  mouse.lastCmd = now; const g = groundPoint(mouseWorld()); order('go', g.x, g.y);
}
canvas.addEventListener('mousedown', e => {
  if (!clicksOn()) return;
  e.preventDefault(); canvas.focus(); trackPointer(e);
  if (!attackReady()) return;
  if (e.button === 2 || (e.button === 0 && e.ctrlKey)) { ui.aim = -1; mouse.button = e.button; mouse.lastCmd = performance.now(); clickOrderAt(false); }          // Ctrl + click is the right button on a Mac
  else if (e.button === 0) { if (ui.aim >= 0) fireAim(); else if (ui.amove) clickOrderAt(true); }
});
window.addEventListener('mouseup', e => { if (e.button === mouse.button) mouse.walk = false; });
window.addEventListener('contextmenu', e => { if (clicksOn() && state.mode === 'play' && !el.hud.hidden) e.preventDefault(); });          // the button can come up over a panel
window.addEventListener('blur', () => { releaseMouse(); ui.keys = {}; ui.aim = -1; el.board.hidden = true; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { if (state.mode !== 'play') return; e.preventDefault(); cam.zoom = clamp(cam.zoom * Math.exp(-e.deltaY * 0.0012), 0.78, 1.5); }, { passive: false });

const NO_AIM = ['buff', 'heal', 'shield', 'stealth'];
const slotKind = i => (i < 4 ? state.player.def.abilities[i].ai.kind : { blink: 'dash', emp: 'aoeSelf' }[state.player.gadget] || 'buff');
function useSlot(i) {
  const p = state.player, w = aimPoint();
  // A key pressed during a dash or a stun is remembered for a moment and used as soon as the hero is free.
  if (p.alive && (p.dash || stunned(p))) { ui.queued = { i, at: state.time }; return; }
  ui.queued = null;
  if (i < 4) order('cast', i, w.x, w.y); else order('gadget', w.x, w.y);
}
function useQueued() {
  const q = ui.queued, p = state.player;
  if (!q) return;
  if (!p || !p.alive || state.over || state.time < q.at || state.time > q.at + 0.6) { ui.queued = null; return; }
  if (!p.dash && !stunned(p)) { if (q.i === 6) { ui.queued = null; order('twin'); } else useSlot(q.i); }
}
function pressTwin() { const p = state.player; if (p.alive && stunned(p)) { ui.queued = { i: 6, at: state.time }; return; } order('twin'); }
function fireAim() { const i = ui.aim; ui.aim = -1; if (i >= 0) useSlot(i); }
const SLOTS = { aimed: { KeyQ: 0, KeyE: 1, KeyF: 2, KeyR: 3, ShiftLeft: 4 }, click: { KeyQ: 0, KeyW: 1, KeyE: 2, KeyR: 3, KeyD: 4 } };
const slotOf = code => (clicksOn() ? SLOTS.click : SLOTS.aimed)[code];

function setPaused(on) { ui.paused = on; el.pause.hidden = !on; el.pauseTitle.textContent = net.on ? 'Menu' : 'Paused'; el.pauseNote.hidden = !net.on; ui.aim = -1; ui.amove = false; releaseMouse(); if (on) { el.board.hidden = true; el.resumeBtn.focus(); } else canvas.focus(); }
window.addEventListener('keydown', e => {
  if (e.code === 'Escape' && !el.settings.hidden) { closeCover(el.settings); return; }
  if (e.code === 'Escape' && !el.career.hidden) { closeCover(el.career); return; }
  if (state.mode !== 'play' || e.metaKey || e.ctrlKey || e.altKey) return;
  const p = state.player, slot = slotOf(e.code);
  if (!clicksOn() && STEER[e.code] && !ui.paused) { ui.keys[e.code] = true; return; }
  if (e.code === 'Tab' && !ui.paused && !state.over) { e.preventDefault(); if (!e.repeat) { cache.board = undefined; el.board.hidden = false; } return; }
  if (e.code === 'Escape') {
    if (ui.aim >= 0 || ui.amove) { ui.aim = -1; ui.amove = false; mouse.down = false; } else if (!el.shop.hidden || !el.help.hidden) { toggleShop(false); toggleHelp(false); } else if (!state.over && !ui.intro) setPaused(!ui.paused);
    return;
  }
  if (e.repeat || state.over || ui.intro) return;
  if (e.code === 'KeyM') { setMuted(!audio.muted); toast(audio.muted ? 'Sound is off.' : 'Sound is on.'); return; }
  if (ui.paused || !p) return;
  if (ui.offer) { const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code]; if (n !== undefined) chooseMod(n); if (n !== undefined || !net.on) { if (e.code === 'Space') e.preventDefault(); return; } }
  if (e.code === 'KeyI' && ui.lastKey === 'KeyV') order('cheat');
  ui.lastKey = e.code;
  if (e.code === 'KeyP') { if (!shopKnown(p)) toast(`The shop opens at level ${UNLOCK.shop}.`); else toggleShop(); e.preventDefault(); return; }
  if (slot !== undefined) {
    e.preventDefault(); ui.amove = false;
    if (!p.alive) return;
    if (sticksOn()) { const a = smartAim(p, slot < 4 ? p.def.abilities[slot].ai : { range: 500 }); if (slot < 4) order('cast', slot, a.x, a.y); else order('gadget', a.x, a.y); return; }
    mouse.down = false;
    const ready = slot < 4 ? canCast(p, slot) : p.level >= UNLOCK.relic && p.gadgetCd <= 0;
    if (!ready || settings.instant || NO_AIM.includes(slotKind(slot))) { ui.aim = -1; useSlot(slot); } else ui.aim = slot;
  } else if (e.code === (clicksOn() ? 'KeyF' : 'KeyC')) order('stim');
  else if (e.code === 'Space') { e.preventDefault(); pressTwin(); }
  else if (e.code === 'KeyB') order('home');
  else if (clicksOn() && e.code === 'KeyA') { if (p.alive) { ui.aim = -1; ui.amove = true; } }
  else if (clicksOn() && e.code === 'KeyS') { mouse.walk = false; ui.amove = false; order('stop'); }
});
window.addEventListener('keyup', e => {
  if (e.code === 'Tab') el.board.hidden = true;
  if (STEER[e.code]) ui.keys[e.code] = false;
  if (ui.aim >= 0 && slotOf(e.code) === ui.aim && !ui.paused) fireAim();
});
// With joysticks there are no keys: a button goes home, and a tap on the score shows the table.
document.querySelector('.score').addEventListener('click', () => { if (sticksOn() && !state.over) { cache.board = undefined; el.board.hidden = !el.board.hidden; } });
window.addEventListener('pointerdown', e => { if (sticksOn() && !el.board.hidden && !e.target.closest('.score')) el.board.hidden = true; });
const press = (id, fn, stay) => el[id].addEventListener('click', () => { sfx('click'); fn(); if (!stay) canvas.focus(); });
press('shopBtn', () => toggleShop()); press('shopClose', () => toggleShop(false)); press('helpBtn', () => toggleHelp(el.help.hidden)); press('helpClose', () => toggleHelp(false));
press('homeBtn', () => { toggleShop(false); order('home'); }); press('menuBtn', () => setPaused(true), true); press('resumeBtn', () => setPaused(false)); press('pauseSettings', openSettings, true); press('settingsBtn', () => { initAudio(); openSettings(); }, true); press('careerBtn', openCareer, true); press('controlBtn', () => setControl(CONTROLS[(CONTROLS.findIndex(c => c[0] === settings.control) + 1) % CONTROLS.length][0]), true);
buildHelp(); showSticks();
el.quickBuy.addEventListener('click', () => { if (el.quickBuy.dataset.id) buy(el.quickBuy.dataset.id); canvas.focus(); });
