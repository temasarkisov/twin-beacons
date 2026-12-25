'use strict';
/* =====================================================================
   Match flow: menu, intro, match, end
   ===================================================================== */
const DEMO_STEPS = 1900;       // about a minute, so the menu opens on a battle
function startDemo() {
  newMatch('demo', { type: 'team' });
  for (let i = 0; i < DEMO_STEPS; i++) update(1 / 30);
  if (state.over) return startDemo();
  Object.assign(state, { shake: 0, hurt: 0, slow: 0 }); state.fx.length = state.texts.length = state.shocks.length = 0;
  cam.zoom = 0.92; updateCamera(0, true); music.mood = 0;
}

let flow = 0;         // changes when a new screen starts, so old timers know they are too late
const later = (sec, fn) => { const id = flow; setTimeout(() => { if (id === flow) fn(); }, sec * 1000); };

// opts: only for a match with friends (see net.js)
function startPlay(opts) {
  initAudio(); flow++; sfx('click');
  newMatch('play', opts || { hero: sel.hero, diff: sel.diff, type: sel.type, gadget: myGadget(), paint: myPaint() });
  releaseMouse(); finale = null; ui.glitch = 0;
  el.startScreen.hidden = true; el.endScreen.hidden = true; el.pause.hidden = true; el.board.hidden = true; el.deathBanner.hidden = true; el.shop.hidden = true; el.help.hidden = true;
  el.hud.hidden = false; buildHud(); resize();
  cam.zoom = 1; cam.x = state.player.x; cam.y = state.player.y; music.mood = 1;
  // both teams on the screen
  const card = h => `<div class="vsCard" style="--hero:${h.look.accent}">${portrait(h.def.id, h.look)}<b>${h === state.player ? 'You' : nameOf(h)}</b><span>${h.def.title}</span></div>`, side = t => state.heroes.filter(h => h.team === t).map(card).join('');
  el.versus.innerHTML = `<div class="vs n${state.size}"><div class="vsSide dawn">${side(DAWN)}</div><strong>${state.night ? 'Night Shift' : 'VS'}</strong>${state.night ? '' : `<div class="vsSide dusk">${side(DUSK)}</div>`}</div>`;
  el.versus.hidden = false; el.versus.classList.remove('out'); ui.intro = true; sfx('announce');
  const go = () => {
    if (!ui.intro) return;
    ui.intro = false; el.versus.classList.add('out'); later(0.4, () => { el.versus.hidden = true; }); canvas.focus();
    announce('Get ready', state.night ? 'Stop the monsters on the road' : 'Take a road and make last hits on ghouls', '');
    if (state.night) later(4.5, () => toast('Monsters come down the road. Do not let them reach your Beacon.'));
  };
  el.versus.onclick = go; later(reducedMotion ? 1.4 : 2.6, go);
  canvas.focus();
}

function toMenu() {
  stopOnline();
  flow++; finale = null; ui.intro = false; ui.glitch = 0;
  for (const id of ['hud', 'pause', 'endScreen', 'versus', 'settings', 'career', 'board', 'offer']) el[id].hidden = true;
  el.startScreen.hidden = false; hideTip(); startDemo(); refreshMenu(); el.startBtn.focus();
}

/* ---------- the end: the Beacon explodes, then the result ---------- */
let finale = null;
function endMatch(winner, beacon) {
  state.over = true; state.winner = winner;
  finale = { t: 0, next: 0, b: beacon, done: false };
  sendEnd(winner, beacon);
  if (state.mode === 'demo') return;
  ui.cine = { x: beacon.x, y: beacon.y }; ui.aim = -1; ui.offer = null; el.offer.hidden = true; if (window.speechSynthesis) window.speechSynthesis.cancel(); el.board.hidden = true; toggleShop(false); toggleHelp(false); hideTip();
  el.hud.classList.add('off'); music.mood = 0;
}
function updateFinale(dt) {
  const f = finale, b = f.b, c = TEAM[b.team].main, was = f.t, demo = state.mode === 'demo';
  f.t += dt;
  if (f.t < 2.1) {
    f.next -= dt;
    if (f.next <= 0) { f.next = 0.17; fxExplode(b.x + rand(-100, 100), b.y + rand(-90, 90), rand(40, 80), Math.random() < 0.5 ? c : '#ffb070'); state.shake = Math.max(state.shake, 0.3); sfxAt('boom', b); if (!demo && !reducedMotion && settings.flashes) ui.glitch = 0.25 * f.t / 2.1; }
  } else if (was < 2.1) {
    ui.glitch = 0; state.shake = 1; sfx('boom2');
    for (let i = 0; i < 3; i++) fxRing(b.x, b.y, 40, 500 + i * 330, 0.9 + i * 0.3, i ? c : '#ffffff', 22 - i * 5);
    fxExplode(b.x, b.y, 260, c); fxDebris(b.x, b.y, 36, c); fxCrack(b.x, b.y, 380); fxPillar(b.x, b.y, '#ffffff'); state.fx.push({ type: 'flash', x: b.x, y: b.y, r: 900, life: 0.7, t: 0, color: c }); shockwave(b.x, b.y, 1.6);
    if (!demo) sfx(state.winner === DAWN ? 'win' : 'lose');
  } else if (f.t > 4.4 && !f.done) { f.done = true; if (demo) startDemo(); else showEnd(); }
}

function showEnd() {
  const p = state.player, night = state.night, won = state.winner === DAWN, grade = night ? { g: night.wave >= 15 ? 'S' : night.wave >= 11 ? 'A' : night.wave >= 7 ? 'B' : night.wave >= 4 ? 'C' : 'D' } : gradeOf(p), diff = DIFFS[state.diff], got = [];
  // achievements
  if (won) career.heroWins[p.def.id] = (career.heroWins[p.def.id] || 0) + 1;
  const f = state.flags, checks = {
    first: won, clean: won && p.deaths === 0, hard: won && (state.diff === 'hard' || state.diff === 'chrome'), team: won && state.size > 1, fast: won && state.time < 480,
    triple: f.triple, warden: f.warden, dark: f.dark, farm: f.farm || p.lastHits >= 80, everyone: HERO_IDS.every(id => career.heroWins[id]),
    twin: f.twin, gap: f.gap, unreal: f.unreal, dodge: f.dodge, truck: f.truck, rider: f.rider, altar: f.altar, coffin: f.coffin, artifact: f.artifact || p.arts.length >= ART_SLOTS, night10: !!night && night.wave >= 10, night20: !!night && night.wave >= 20,
  };
  for (const id in ACHIEVEMENTS) if (checks[id] && !career.ach[id]) { career.ach[id] = 1; got.push(id); }
  // reputation
  const best = state.size > 1 ? 'nightTeam' : 'night', record = night && night.wave > (career[best] || 0);          // with friends you have another record
  if (record) career[best] = night.wave;
  const rows = [night ? [`Reached wave ${night.wave}`, night.wave * 14] : [won ? 'Victory' : 'Match played', won ? 120 : 50], ['Kills and assists', p.kills * 7 + p.assists * 4], ['Last hits', Math.round(p.lastHits * 0.4)], [`Grade ${grade.g}`, { S: 60, A: 40, B: 25, C: 10, D: 0 }[grade.g]]];
  const base = rows.reduce((n, r) => n + r[1], 0);
  if (diff.rep !== 1) rows.push([`${diff.label} enemies`, Math.round(base * (diff.rep - 1))]);
  if (got.length) rows.push(['Achievements', got.length * 60]);
  const gain = rows.reduce((n, r) => n + r[1], 0), before = career.level;
  career.xp += gain; career.matches++; career.kills += p.kills; career.time += state.time; if (won) career.wins++;
  while (career.xp >= repNeed(career.level)) { career.xp -= repNeed(career.level); career.level++; }
  store.set('career', career);
  const paints = Object.values(PAINTS).filter(q => q.level > before && q.level <= career.level);

  el.hud.hidden = true; el.hud.classList.remove('off'); el.endScreen.hidden = false; el.endScreen.className = 'screen ' + (won ? 'won' : 'lost');
  el.endEyebrow.textContent = `${p.def.name}, ${p.def.title} · ${MODES[state.type].label} · ${diff.label} · ${fmtTime(state.time)}`;
  el.endTitle.textContent = el.endTitle.dataset.text = night ? `Wave ${night.wave}` : won ? 'Victory' : 'Defeat';
  const twin = p.sum.twin >= 1 ? ` Your Twin dealt ${num(p.sum.twin)} damage to heroes.` : '';
  el.endLede.textContent = night ? `The Beacon is dark. ${state.size > 1 ? 'Your team' : 'You'} reached wave ${night.wave} and destroyed ${night.kills} monsters.${record ? ' This is your new record!' : ` Your record${state.size > 1 ? ' with friends' : ''} is wave ${career[best]}.`}` : (won ? 'The enemy Beacon is dark. Tonight the Midnight Apple belongs to you.' : 'Your Beacon went dark. Try other upgrades, another hero, or easier enemies.') + twin;
  el.endTable.innerHTML = scoreTable(true);
  el.endCard.innerHTML = `<div class="frame" style="--hero:${p.look.accent}">${portrait(p.def.id, p.look)}<span class="scan"></span><div class="grade g${grade.g}"><small>Grade</small><b>${grade.g}</b></div></div>
    <h3>Reputation <em>+${gain}</em></h3><dl class="gain">${rows.filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${v > 0 ? '+' : ''}${v}</dd>`).join('')}</dl>
    <div class="meter"><i style="--k:${clamp(career.xp / repNeed(career.level), 0, 1)}"></i></div><p class="small">Level ${career.level}, ${repName(career.level)}${career.level > before ? ' <b class="up">Level up!</b>' : ''}</p>
    ${paints.map(q => `<p class="won2">${svg('star')}<span><b>New outfit: ${q.name}</b><small>Choose it in the menu.</small></span></p>`).join('')}${got.map(id => `<p class="won2">${svg('star')}<span><b>${ACHIEVEMENTS[id].name}</b><small>${ACHIEVEMENTS[id].text}</small></span></p>`).join('')}`;
  refreshLobby(); el.endScreen.scrollTop = 0; el.againBtn.focus({ preventScroll: true });
}

// A phone: the whole screen, on its side. An iPhone cannot do this from a page. There the game becomes full screen from the Home Screen.
function fillPhone() {
  if (!lowScreen.matches || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => { /* the game works without it */ });
}
const begin = () => { fillPhone(); if (net.role) startOnline(); else startPlay(); };
press('startBtn', begin, true); press('againBtn', begin, true); press('menuBackBtn', toMenu, true); press('leaveBtn', leaveMatch, true);

/* =====================================================================
   Quality
   ===================================================================== */
const pace = { sum: 0, n: 0, skip: 90, level: 'high', good: 0, tries: 0 };
function applyQuality(level) {
  pace.level = level || (settings.quality === 'auto' ? 'high' : settings.quality);
  quality = QUALITY[pace.level]; showPost(quality.post); pace.sum = pace.n = 0; pace.skip = 90; resize();
}
// Auto: if the game is slower than about 45 pictures per second for some time, use less effects.
// When it runs well again, try the better picture. It can try only twice, so the quality does not jump up and down.
function watchPace(ms) {
  if (settings.quality !== 'auto' || document.hidden || ms > 250) return;
  if (pace.skip > 0) { pace.skip--; return; }
  pace.sum += ms; pace.n++;
  if (pace.n < 150) return;
  const avg = pace.sum / pace.n; pace.sum = pace.n = 0; pace.avg = avg;
  if (avg > 22 && pace.level !== 'low') { pace.good = 0; applyQuality(pace.level === 'high' ? 'medium' : 'low'); }
  else if (avg < 18 && pace.level !== 'high' && ++pace.good >= 4 && pace.tries < 2) { pace.good = 0; pace.tries++; applyQuality(pace.level === 'low' ? 'medium' : 'high'); }
}

/* =====================================================================
   Loop
   ===================================================================== */
let lastFrame = performance.now(), moodAt = 0;
function updateMood(now) {
  if (now < moodAt || state.mode !== 'play' || state.over) return;
  moodAt = now + 500;
  const p = state.player, t = state.time, fight = p.alive && (t - p.lastHeroDamageAt < 5 || state.heroes.some(h => h.team === DUSK && h.alive && !h.hidden && dist(h, p) < 750));
  const danger = state.struct.some(s => s.beacon.hp < s.beacon.maxHp && t - s.beacon.lastDamagedAt < 8) || isBlackout();
  const hot = state.flow.rank >= 3;
  music.mood = hot || danger || (state.size > 1 && fight && state.heroes.filter(h => h.alive && dist(h, p) < 900).length >= 4) ? 3 : fight || (state.boss && dist(state.boss, p) < 700) ? 2 : 1;
}
function frame(now) {
  requestAnimationFrame(frame);
  const real = now - lastFrame; lastFrame = now; watchPace(real);
  const dt = clamp(real / 1000, 0.001, 0.05), play = state.mode === 'play';
  if ((net.on || !ui.paused) && !ui.intro) {      // a match with friends does not stop when you open the menu
    if (play) {
      watchOffer();
      if (!ui.offer || net.on) { handleSteer(now); handleHeldMouse(now); useQueued(); }
    }
    // a short slow motion when you defeat a hero, or a hero defeats you
    let speed = 1;
    if (state.slow > 0) { state.slow -= dt; speed = reducedMotion ? 1 : 0.35; }
    if (state.stop > 0) { state.stop -= dt; if (!reducedMotion) speed = 0.03; }      // a very short stop makes a hit feel heavy
    if (ui.offer) speed = 0.03;
    if (net.on) netStep(dt); else update(dt * speed);
    if (finale) updateFinale(dt);
  }
  if (play && mouse.seen && !state.over && !ui.paused) {
    // the mark shows which ghoul or building gets the shot for sure. Heroes never get it: you must aim. With right-click controls it is simply the enemy under the pointer
    const w = mouseWorld(), t = sticksOn() ? null : enemyAt(w.x, w.y), p = state.player; ui.hover = t && !t.invulnerable && p.alive && (clicksOn() || canLock(t) && canHit(p, t)) ? t : null;
    set('cursor', t || ui.amove ? 'attack' : 'move', v => { canvas.dataset.cursor = v; });
  } else ui.hover = null;
  updateJuice(dt); updateCamera(dt); render(dt); updateNews(now); updateMood(now);
  if (play && !el.hud.hidden) { drawMinimap(); updateHud(); }
}

initPost(el.fx);
buildMenu();
applyQuality();
startDemo();
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (document.hidden && !net.on && state.mode === 'play' && !state.over && !ui.intro && !ui.paused) setPaused(true); });
if (document.fonts) document.fonts.addEventListener('loadingdone', () => { for (const k in signSprites) delete signSprites[k]; for (const q of BOARDS) q.key = ''; });          // the fonts can come late: draw the signs again
requestAnimationFrame(frame);
joinFromLink();

// Small hook for testing in the browser console.
window.twinBeacons = { net, state, ui, cam, view, update, render, newMatch, startPlay, toMenu, showEnd, applyQuality, pace, post, settings, career, sel, HEROES, DIFFS, MODES, MODS, ITEMS, order, addMod, addFlow, chooseMod, setControl, stick, aimPoint, storm, cityHeat: () => cityHeat, SFX };
