'use strict';
/* =====================================================================
   Sound and music. Everything is made by a small synth in the browser, there are no sound files.
   ===================================================================== */
const settings = Object.assign({ quality: 'auto', music: 0.5, sfx: 0.8, shake: true, flashes: true, instant: false, voice: true, control: 'keys' }, store.get('settings', {}));
if (!['keys', 'click', 'sticks'].includes(settings.control)) settings.control = 'keys';          // an older version saved 'mouse'
// A phone or a tablet without a mouse: only the joysticks work there.
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) settings.control = 'sticks';
const audio = { ctx: null, last: {}, kicks: [], muted: store.get('muted', false) === true };

function initAudio() {
  if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {}); return; }
  try {
    if (window.speechSynthesis) window.speechSynthesis.getVoices();       // the browser loads the list of voices after the first question
    const c = audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(c.destination);
    audio.master = c.createGain(); audio.master.connect(comp);
    audio.sfx = c.createGain(); audio.sfx.connect(audio.master);
    audio.music = c.createGain(); audio.filter = c.createBiquadFilter(); audio.filter.type = 'lowpass'; audio.filter.frequency.value = 9000; audio.music.connect(audio.filter); audio.filter.connect(audio.master);
    audio.duck = c.createGain(); audio.duck.connect(audio.music);
    // white noise and an echo of a big empty street
    audio.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const n = audio.noise.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    const len = Math.floor(c.sampleRate * 1.7), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    audio.room = c.createConvolver(); audio.room.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.32; audio.room.connect(wet); wet.connect(audio.master);
    audio.hall = c.createConvolver(); audio.hall.buffer = ir; const wet2 = c.createGain(); wet2.gain.value = 0.3; audio.hall.connect(wet2); wet2.connect(audio.duck);      // a smoky club, only for the music
    audio.layers = {};
    for (const k of ['pad', 'bass', 'drums', 'arp', 'lead']) { const g = c.createGain(); g.gain.value = 0; g.connect(k === 'drums' ? audio.music : audio.duck); audio.layers[k] = g; }
    const delay = c.createDelay(1.5), fb = c.createGain(), send = c.createGain(); delay.delayTime.value = 60 / BPM * 2 / 3; fb.gain.value = 0.26; send.gain.value = 0.26; for (const k of ['pad', 'arp', 'lead', 'drums']) { const w = c.createGain(); w.gain.value = k === 'drums' ? 0.12 : 0.55; audio.layers[k].connect(w); w.connect(audio.hall); } audio.layers.arp.connect(send); audio.layers.lead.connect(send); send.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(audio.duck);
    audio.step = 0; audio.next = c.currentTime + 0.1;
    setInterval(musicTick, 40);
    applyVolume();
  } catch (e) { audio.ctx = null; }
}
function applyVolume() {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  audio.master.gain.setTargetAtTime(audio.muted ? 0 : 0.8, t, 0.05); audio.sfx.gain.setTargetAtTime(settings.sfx * 0.6, t, 0.05); audio.music.gain.setTargetAtTime(settings.music * 0.55, t, 0.1);
}
function setMuted(m) { audio.muted = m; store.set('muted', m); applyVolume(); }

/* ---------- building blocks ---------- */
let sfxPan = 0, sfxGain = 1;
function out(vol, wet) {
  const c = audio.ctx, g = c.createGain(); g.gain.value = 0; let last = g;
  if (c.createStereoPanner && sfxPan) { const p = c.createStereoPanner(); p.pan.value = sfxPan; g.connect(p); last = p; }
  last.connect(audio.sfx); if (wet) { const w = c.createGain(); w.gain.value = wet; last.connect(w); w.connect(audio.room); }
  return g;
}
function env(g, t, vol, attack, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * sfxGain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); }
function tone(freq, dur, type, vol, slideTo, delay, o = {}) {
  const c = audio.ctx, t = c.currentTime + (delay || 0), s = c.createOscillator(), g = out(vol, o.wet);
  s.type = type; s.frequency.setValueAtTime(freq, t); if (slideTo) s.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  let node = s;
  if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur); f.Q.value = o.q || 4; s.connect(f); node = f; }
  node.connect(g); env(g, t, vol, o.attack || 0.004, dur); s.start(t); s.stop(t + dur + 0.05);
}
function hiss(dur, vol, freq, to, delay, o = {}) {
  const c = audio.ctx, t = c.currentTime + (delay || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = out(vol, o.wet);
  s.buffer = audio.noise; s.loop = true; f.type = o.type || 'bandpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(f); f.connect(g); env(g, t, vol, o.attack || 0.003, dur); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
const boomSound = k => { tone(120, 0.5 * k, 'sine', 0.75, 30, 0, { wet: 0.4 }); tone(70, 0.4 * k, 'square', 0.2, 28, 0, { lp: 400 }); hiss(0.5 * k, 0.5, 1800, 120, 0, { type: 'lowpass', wet: 0.6 }); };
const NOTES = [62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91];      // D minor, the same key as the music
const rankSound = n => [0, 3, 7, 12].slice(0, n + 1).forEach((q, i) => brass(hz(62 + n * 2 + q), 0.4, 0.13, i * 0.05));
// A bell: a few pure tones that do not fit together perfectly. Big ones are low and long.
const bell = (f, dur, vol, delay = 0) => [[1, 1], [2, 0.6], [2.76, 0.42], [5.4, 0.2]].forEach(([k, v]) => tone(f * k, dur / Math.sqrt(k), 'sine', vol * v, null, delay, { wet: 0.8 }));
// A vibraphone (metal bars that sing) and a short brass note, like in a jazz band.
const vibes = (f, dur, vol, delay = 0) => { tone(f, dur, 'sine', vol, null, delay, { wet: 0.5 }); tone(f * 4, dur * 0.3, 'sine', vol * 0.35, null, delay, { wet: 0.5 }); };
function brass(f, dur, vol, delay = 0) { tone(f * 0.97, dur, 'sawtooth', vol, f, delay, { lp: 700, lpTo: 2400, q: 1.5, attack: 0.03, wet: 0.5 }); }
// Bagpipes: long notes without a pause, and two low notes under them. An old Scottish melody: [note, length in eighths]
const PIPE_TUNE = [[62, 2], [62, 1.5], [64, .5], [66, 1.5], [62, .5], [66, 1.5], [69, .5], [74, 2], [74, 1.5], [73, .5], [74, 1.5], [69, .5], [66, 1.5], [62, .5], [67, 2], [71, 1.5], [67, .5], [66, 2], [69, 1.5], [66, .5], [64, 1.5], [66, .5], [64, 1.5], [62, .5], [62, 3]];
function pipe(note, at, dur, vol) {
  const c = audio.ctx, t = c.currentTime + at, s = c.createOscillator(), f = c.createBiquadFilter(), g = out(vol, 0.3), v = vol * sfxGain;
  s.type = 'sawtooth'; s.frequency.value = hz(note); f.type = 'bandpass'; f.frequency.value = Math.max(700, hz(note) * 2.2); f.Q.value = 0.8;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.03); g.gain.setValueAtTime(v, t + dur - 0.02); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02);
  s.connect(f); f.connect(g); s.start(t); s.stop(t + dur + 0.05);
}
const SFX = {
  shoot: () => { hiss(0.09, 0.3, 2600, 500, 0, { type: 'lowpass', wet: 0.2 }); tone(210, 0.08, 'sine', 0.3, 70); },
  bow: () => { tone(1300, 0.1, 'sawtooth', 0.1, 260, 0, { lp: 3800 }); hiss(0.07, 0.14, 5200, 1800); },
  pew: () => { tone(980, 0.1, 'sine', 0.07, 430); hiss(0.05, 0.05, 2600, 1200); },
  hit: () => { hiss(0.08, 0.32, 900, 300, 0, { type: 'lowpass' }); tone(180, 0.09, 'square', 0.2, 60, 0, { lp: 900 }); },
  swing: () => hiss(0.12, 0.12, 900, 2600, 0, { q: 1.5 }),
  slice: () => { hiss(0.13, 0.26, 2600, 7600, 0, { q: 2.5 }); tone(2400, 0.08, 'triangle', 0.05, 900); },
  crit: () => { hiss(0.14, 0.4, 3000, 600); tone(320, 0.16, 'square', 0.24, 60, 0, { lp: 1600 }); tone(1900, 0.09, 'triangle', 0.12, 700); },
  rail: () => { hiss(0.3, 0.42, 3400, 260, 0, { type: 'lowpass', wet: 0.5 }); tone(160, 0.2, 'sine', 0.5, 45); tone(1900, 0.2, 'triangle', 0.09, 700, 0, { wet: 0.5 }); },
  cast: () => { tone(330, 0.3, 'triangle', 0.16, 660, 0, { attack: 0.05, wet: 0.6 }); tone(495, 0.3, 'sine', 0.12, 990, 0.04, { attack: 0.05, wet: 0.6 }); hiss(0.24, 0.1, 900, 3400, 0, { attack: 0.08 }); },
  charge: () => { tone(90, 0.7, 'sawtooth', 0.2, 520, 0, { lp: 500, lpTo: 3200, attack: 0.3, wet: 0.4 }); },
  throw: () => { hiss(0.16, 0.2, 900, 2600); tone(420, 0.12, 'square', 0.07, 760, 0, { lp: 1800 }); },
  dash: () => hiss(0.24, 0.42, 700, 4200, 0, { q: 1.4, wet: 0.3 }),
  buff: () => { tone(440, 0.16, 'triangle', 0.18, 660, 0, { wet: 0.4 }); tone(660, 0.22, 'triangle', 0.16, 990, 0.07, { wet: 0.4 }); },
  bigheal: () => [440, 554, 659, 880].forEach((f, i) => tone(f, 0.6, 'triangle', 0.15, f * 1.01, i * 0.06, { wet: 0.8 })),
  cloak: () => { tone(900, 0.5, 'sine', 0.16, 110, 0, { wet: 0.8 }); hiss(0.45, 0.14, 5000, 500, 0, { q: 3 }); },
  execute: () => { hiss(0.2, 0.4, 7000, 1200, 0, { wet: 0.5 }); tone(1100, 0.3, 'sawtooth', 0.22, 70, 0.05, { lp: 3000, wet: 0.5 }); boomSound(0.6); },
  zap: () => { for (let i = 0; i < 4; i++) { tone(1800 - i * 260, 0.07, 'sawtooth', 0.12, 300, i * 0.045, { lp: 5200 }); hiss(0.05, 0.22, 5200 - i * 700, null, i * 0.045, { q: 2 }); } },
  ice: () => { [1760, 2349, 3136].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, f * 0.7, i * 0.03, { wet: 0.7 })); hiss(0.24, 0.26, 6000, 1500); },
  wave: () => { hiss(0.9, 0.5, 400, 1800, 0, { type: 'lowpass', attack: 0.1, wet: 0.6 }); tone(80, 0.8, 'sine', 0.4, 45); },
  // Efim: a paper plane, a start from the street, and a jet that comes, passes and goes away
  paper: () => { hiss(0.34, 0.22, 1400, 4600, 0, { q: 1.6, attack: 0.05 }); tone(740, 0.2, 'triangle', 0.08, 1180, 0, { wet: 0.4 }); },
  takeoff: () => { hiss(0.6, 0.45, 300, 3600, 0, { type: 'lowpass', attack: 0.12, wet: 0.4 }); tone(120, 0.6, 'sawtooth', 0.16, 620, 0, { lp: 600, lpTo: 3000, attack: 0.1 }); },
  jet: () => { hiss(0.5, 0.6, 300, 2600, 0, { type: 'lowpass', attack: 0.4, wet: 0.5 }); hiss(1.3, 0.75, 2600, 160, 0.42, { type: 'lowpass', attack: 0.05, wet: 0.7 }); tone(1500, 0.5, 'sawtooth', 0.07, 1750, 0, { lp: 3200, attack: 0.35 }); tone(1500, 1.1, 'sawtooth', 0.08, 640, 0.45, { lp: 3000, lpTo: 700, wet: 0.5 }); tone(58, 1.6, 'sine', 0.55, 34, 0.15, { attack: 0.3 }); },
  // Ilya: a kiss, a slide on smooth shoes, the classic whistle, a very big hammer, and a broken heart
  kiss: () => { tone(420, 0.09, 'sine', 0.26, 1500, 0, { wet: 0.2 }); hiss(0.05, 0.24, 4200, 7000, 0.07, { q: 2 }); tone(880, 0.16, 'triangle', 0.09, 1320, 0.1, { wet: 0.4 }); },
  slide: () => { tone(1500, 0.36, 'sine', 0.12, 480, 0, { wet: 0.3 }); hiss(0.34, 0.2, 5200, 2200, 0, { q: 3 }); },
  whistle: () => { tone(880, 0.2, 'sine', 0.17, 1950, 0, { attack: 0.03, wet: 0.4 }); tone(880, 0.16, 'sine', 0.17, 1650, 0.3, { attack: 0.03, wet: 0.4 }); tone(1650, 0.32, 'sine', 0.17, 620, 0.45, { attack: 0.02, wet: 0.4 }); },
  bonk: () => { tone(190, 0.34, 'sine', 0.6, 62); tone(620, 0.12, 'square', 0.13, 240, 0, { lp: 1800 }); hiss(0.1, 0.35, 900, 200, 0, { type: 'lowpass' }); [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.26, 'triangle', 0.09, null, 0.14 + i * 0.07, { wet: 0.5 })); },
  heartbreak: () => { [659, 622, 587, 440].forEach((f, i) => tone(f, i === 3 ? 0.55 : 0.2, 'triangle', 0.13, f * 0.95, i * 0.17, { wet: 0.4 })); hiss(0.12, 0.2, 5200, 2400, 0, { q: 2 }); },
  laser: () => { tone(60, 3.9, 'sawtooth', 0.24, 85, 0.35, { lp: 700, attack: 0.3, wet: 0.5 }); tone(1500, 0.45, 'sine', 0.16, 180); hiss(3.4, 0.17, 1700, 900, 0.5, { attack: 0.2 }); },
  build: () => { [500, 700, 950].forEach((f, i) => tone(f, 0.07, 'square', 0.1, null, i * 0.07, { lp: 2600 })); hiss(0.1, 0.2, 2500, null, 0.2); },
  boom: () => boomSound(0.7), boom2: () => { boomSound(1.5); hiss(1.5, 0.3, 500, 60, 0.1, { type: 'lowpass', wet: 0.9 }); }, stomp: () => { tone(90, 0.24, 'sine', 0.55, 32); hiss(0.14, 0.3, 600, 150, 0, { type: 'lowpass' }); },
  pop: () => { hiss(0.13, 0.16, 1500, 280); tone(300, 0.1, 'square', 0.07, 70, 0, { lp: 1200 }); },
  tower: () => { tone(520, 0.24, 'triangle', 0.2, 110, 0, { wet: 0.5 }); hiss(0.14, 0.2, 1900, 400); },
  hurt: () => { tone(150, 0.12, 'square', 0.16, 70, 0, { lp: 700 }); },
  coin: () => { tone(2637, 0.09, 'sine', 0.09); tone(3520, 0.24, 'sine', 0.08, null, 0.05, { wet: 0.2 }); },
  buy: () => { hiss(0.04, 0.26, 2400); hiss(0.05, 0.24, 1500, null, 0.07); bell(2093, 0.7, 0.09, 0.13); }, click: () => { hiss(0.025, 0.24, 2900, 1500); tone(240, 0.03, 'triangle', 0.12, 120); }, hoverTick: () => hiss(0.014, 0.08, 3800),
  deny: () => { tone(147, 0.16, 'triangle', 0.22, null, 0, { wet: 0.2 }); tone(139, 0.24, 'triangle', 0.22, null, 0.1, { wet: 0.2 }); },
  level: () => [587, 698, 880, 988, 1175].forEach((f, i) => vibes(f, 0.6, 0.14, i * 0.07)),
  power: () => [440, 587, 698, 880].forEach((f, i) => vibes(f, 0.4, 0.13, i * 0.05)),
  stim: () => { hiss(0.05, 0.3, 2600, 900); tone(420, 0.09, 'sine', 0.2, 620, 0.09); tone(380, 0.09, 'sine', 0.2, 580, 0.21); tone(620, 0.3, 'triangle', 0.1, 930, 0.32, { wet: 0.4 }); }, gadget: () => { bell(784, 0.7, 0.12); hiss(0.22, 0.14, 1200, 5200, 0, { attack: 0.06, wet: 0.4 }); },
  kill: () => { boomSound(0.5); [294, 349, 440, 587].forEach(f => brass(f, 0.42, 0.09, 0.06)); },
  lose: () => { [294, 277, 262, 247].forEach((f, i) => brass(f, i === 3 ? 1 : 0.3, 0.15, i * 0.26)); }, revive: () => { tone(80, 0.5, 'sine', 0.5, 320); tone(523, 0.5, 'triangle', 0.18, 1047, 0.12, { wet: 0.7 }); }, recall: () => tone(240, 0.5, 'sine', 0.2, 960, 0, { wet: 0.7 }),
  alarm: () => { for (let i = 0; i < 3; i++) bell(i % 2 ? 392 : 440, 1.1, 0.13, i * 0.42); },
  powerdown: () => { tone(330, 1.6, 'triangle', 0.3, 30, 0, { wet: 0.6 }); hiss(0.5, 0.26, 2400, 200); bell(98, 3, 0.22, 0.15); }, powerup: () => tone(50, 0.9, 'sawtooth', 0.2, 440, 0, { lp: 200, lpTo: 3200, attack: 0.2, wet: 0.5 }),
  announce: () => { bell(110, 2.4, 0.24); tone(73, 1, 'triangle', 0.24, 72, 0, { wet: 0.7 }); },
  // the Twin: a cold breath, then a small bell
  twin: () => { tone(220, 0.5, 'sine', 0.2, 880, 0, { attack: 0.2, wet: 0.8 }); tone(224, 0.5, 'sine', 0.16, 900, 0.03, { attack: 0.2, wet: 0.8 }); hiss(0.5, 0.2, 500, 3800, 0, { attack: 0.34, q: 2, wet: 0.6 }); vibes(1175, 0.6, 0.12, 0.42); },
  swap: () => { tone(1200, 0.24, 'sine', 0.2, 240, 0, { wet: 0.7 }); tone(240, 0.28, 'sine', 0.2, 1200, 0.06, { wet: 0.7 }); hiss(0.22, 0.3, 4200, 700, 0, { q: 2, wet: 0.4 }); },
  close: () => { hiss(0.5, 0.32, 6000, 300, 0, { q: 1.5, wet: 0.8 }); tone(70, 0.6, 'sine', 0.6, 36); vibes(1175, 0.7, 0.13, 0.06); },
  // last hits play a melody that goes up while the chain goes on
  note: n => { const f = hz(NOTES[Math.min(NOTES.length - 1, (n || 1) - 1)]); vibes(f, 0.42, 0.16); if (n > 4) vibes(f * 1.5, 0.34, 0.07, 0.05); },
  rank1: () => rankSound(1), rank2: () => rankSound(2), rank3: () => rankSound(3), rank4: () => { rankSound(4); hiss(1, 0.24, 9000, 2000, 0, { wet: 0.9 }); },
  mod: () => { [294, 349, 440, 554].forEach(f => brass(f, 0.7, 0.07)); vibes(1175, 0.9, 0.1, 0.1); },
  offer: () => { tone(440, 0.9, 'sine', 0.16, 880, 0, { attack: 0.25, wet: 0.9 }); tone(446, 0.9, 'sine', 0.12, 874, 0.04, { attack: 0.25, wet: 0.9 }); bell(220, 1.4, 0.1, 0.1); },
  myKill: () => { boomSound(1.1); if (audio.duck) { const t = audio.ctx.currentTime; audio.duck.gain.cancelScheduledValues(t); audio.duck.gain.setValueAtTime(0.08, t); audio.duck.gain.linearRampToValueAtTime(1, t + 1.1); } [294, 349, 440, 587, 698].forEach((f, i) => brass(f, 0.75, 0.1, 0.05 + i * 0.03)); },
  // the park: a very big old bell, a horse, a dog in the night, a small jazz band, and an old lid
  toll: () => { bell(147, 2.6, 0.3); hiss(0.05, 0.2, 2400, 900); },
  gallop: () => { for (let i = 0; i < 4; i++) for (const [d, v] of [[0, 0.4], [0.09, 0.3], [0.17, 0.42]]) { tone(130, 0.08, 'sine', v, 55, i * 0.34 + d); hiss(0.05, v * 0.5, 900, 300, i * 0.34 + d, { type: 'lowpass' }); } tone(700, 0.7, 'sawtooth', 0.06, 380, 0.2, { lp: 1900, attack: 0.08, wet: 0.7 }); },
  howl: () => { for (const [f, d] of [[1, 0], [1.26, 0.35]]) { tone(230 * f, 0.6, 'triangle', 0.17, 470 * f, d, { attack: 0.2, wet: 0.9 }); tone(470 * f, 1.3, 'triangle', 0.17, 300 * f, d + 0.5, { attack: 0.1, wet: 0.9 }); } },
  parade: () => { [[62, 0], [65, 0.2], [69, 0.4], [68, 0.6], [69, 0.7], [74, 1], [69, 1.3], [65, 1.5]].forEach(([n, d]) => { brass(hz(n), 0.26, 0.13, d); brass(hz(n - 5), 0.24, 0.07, d); }); for (let i = 0; i < 9; i++) { hiss(0.05, i % 2 ? 0.3 : 0.12, 5200, 2600, i * 0.2); if (!(i % 2)) tone(82, 0.14, 'sine', 0.4, 45, i * 0.2); } },
  coffin: () => { tone(210, 0.6, 'sawtooth', 0.09, 340, 0, { lp: 900, attack: 0.1, wet: 0.4 }); hiss(0.2, 0.4, 700, 200, 0.55, { type: 'lowpass' }); [2093, 2637, 3136, 2637, 3520].forEach((f, i) => tone(f, 0.2, 'sine', 0.08, null, 0.6 + i * 0.07, { wet: 0.3 })); },
  honk: () => { for (const d of [0, 0.17]) { tone(392, 0.15, 'square', 0.13, null, d, { lp: 2200 }); tone(494, 0.15, 'square', 0.13, null, d, { lp: 2200 }); } hiss(0.35, 0.26, 500, 1900, 0, { wet: 0.2 }); },
  soda: () => { hiss(0.05, 0.4, 3200, 6000); hiss(0.5, 0.2, 7000, 4000, 0.06); tone(330, 0.14, 'triangle', 0.16, 660, 0.12); tone(440, 0.16, 'triangle', 0.16, 880, 0.24); },
  splat: () => { hiss(0.2, 0.5, 900, 160, 0, { type: 'lowpass', wet: 0.2 }); tone(210, 0.16, 'sine', 0.45, 60); tone(700, 0.07, 'triangle', 0.1, 240, 0.03); },
  bagpipes: () => {
    const e = 0.165; let at = 0.15;
    for (const [n, len] of PIPE_TUNE) { pipe(n + 12, at, len * e, 0.3); at += len * e; }
    for (const n of [38, 50, 57]) pipe(n, 0, at + 0.1, 0.12);
    const t = audio.ctx.currentTime, g = audio.music.gain; g.setTargetAtTime(settings.music * 0.06, t, 0.1); g.setTargetAtTime(settings.music * 0.55, t + at, 0.4);        // the music waits
    tone(130, 0.7, 'sawtooth', 0.22, 92, 0.9, { lp: 700, attack: 0.12 }); tone(116, 0.8, 'sawtooth', 0.22, 80, 2.6, { lp: 650, attack: 0.12 });      // moo
  },
  tick: () => { hiss(0.02, 0.3, 3200, 2000); tone(820, 0.03, 'triangle', 0.1); },
  bell: () => { for (let i = 0; i < 9; i++) tone(i % 2 ? 1108 : 1396, 0.2, 'triangle', 0.17, null, i * 0.36, { wet: 0.5 }); },
  train: () => { hiss(1.5, 0.75, 260, 1500, 0, { type: 'lowpass', attack: 0.35, wet: 0.5 }); tone(52, 1.5, 'sawtooth', 0.42, 40, 0, { lp: 420, attack: 0.3 }); for (let i = 0; i < 7; i++) hiss(0.07, 0.35, 700, 200, 0.3 + i * 0.13, { type: 'lowpass' }); for (const f of [440, 554, 659, 831]) tone(f * 0.94, 1.1, 'triangle', 0.1, f, 0, { attack: 0.12, wet: 0.9 }); hiss(1.1, 0.12, 2600, 2200, 0, { attack: 0.1 });  /* the steam whistle */ },
  trainHit: () => { boomSound(0.9); hiss(0.2, 0.5, 4000, 500); },
  thunder: () => { hiss(2.6, 0.34, 340, 50, 0, { type: 'lowpass', attack: 0.06, wet: 1 }); tone(46, 1.6, 'sine', 0.3, 28, 0.05, { wet: 0.6 }); },
  win: () => [[392, 0], [494, 0.14], [587, 0.28], [784, 0.42], [988, 0.62]].forEach(([f, d]) => { tone(f, 0.9, 'sawtooth', 0.14, null, d, { lp: 3600, wet: 0.8 }); tone(f / 2, 0.9, 'triangle', 0.14, null, d); }),
};
const QUIET = { hit: 90, shoot: 60, bow: 60, pew: 80, tower: 90, pop: 60, slice: 70, hurt: 140, stomp: 200, boom: 80 };
function sfx(name, arg) {
  if (!audio.ctx || audio.muted || settings.sfx <= 0 || (state.mode !== 'play' && !['click', 'hoverTick', 'win', 'lose'].includes(name))) return;
  const now = performance.now();
  if (now - (audio.last[name] || 0) < (QUIET[name] || 45)) return;
  audio.last[name] = now;
  try { SFX[name](arg); } catch (e) { /* sound is optional */ }
}
// Sound from a place in the city: quieter when it is far, and from the left or the right.
function sfxAt(name, pos) {
  const d = Math.abs(pos.x - cam.x) / (view.w / 2);
  if (d > 1.25) return;
  sfxPan = clamp((pos.x - cam.x) / (view.w / 2), -1, 1) * 0.7; sfxGain = clamp(1.15 - d * 0.75, 0.15, 1);
  sfx(name);
  sfxPan = 0; sfxGain = 1;
}

/* ---------- the announcer: the voice of your computer, if it has one ---------- */
const voicePick = { v: null, at: 0 };
function say(text) {
  if (!settings.voice || audio.muted || settings.sfx <= 0 || state.mode !== 'play' || !window.speechSynthesis) return;
  const s = window.speechSynthesis;
  if (!voicePick.v) {        // only voices that live on this computer, so no text goes to the internet
    const all = s.getVoices().filter(v => v.localService && /^en/i.test(v.lang));
    voicePick.v = ['Samantha', 'Ava', 'Allison', 'Zira', 'Karen', 'Moira', 'Daniel'].map(n => all.find(v => v.name.includes(n))).find(Boolean) || all[0];
    if (!voicePick.v) return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voicePick.v; u.lang = voicePick.v.lang; u.pitch = 0.6; u.rate = 1.08; u.volume = clamp(settings.sfx * 0.85, 0, 1);
  s.cancel(); s.speak(u);
}

// How strong the beat of the music is right now: 1 on the beat, then it goes down to 0. The city lights follow it.
function beat() {
  const c = audio.ctx, len = 60 / BPM;
  if (!c || c.state !== 'running' || audio.muted || settings.music <= 0) return Math.exp(-((clock() / len) % 1) * 3.4) * 0.6;
  const now = c.currentTime, k = audio.kicks;
  while (k.length > 1 && k[1] <= now) k.shift();
  return k.length && k[0] <= now ? Math.exp(-(now - k[0]) / len * 3.4) : 0;
}

/* =====================================================================
   Music: a small jazz band in D minor. More players join when the match gets hot.
   pad: singing saw, bass: double bass, drums: brushes, arp: vibraphone and piano, lead: trumpet
   ===================================================================== */
const BPM = 112;
const CHORDS = [[38, [0, 3, 7, 9]], [38, [0, 3, 7, 9]], [43, [0, 3, 7, 10]], [33, [0, 4, 7, 10]], [38, [0, 3, 7, 9]], [34, [0, 4, 7, 10]], [40, [0, 3, 6, 10]], [33, [0, 4, 7, 10]]];     // Dm6 Dm6 Gm7 A7 | Dm6 Bb7 Em7b5 A7
const hz = n => 440 * Math.pow(2, (n - 69) / 12);
const music = { mood: 0 };        // 0 menu, 1 calm, 2 fight, 3 very hot
const MOODS = [{ pad: 0.34, bass: 0.6, drums: 0.4, arp: 0.42, lead: 0.42 }, { pad: 0.3, bass: 0.66, drums: 0.5, arp: 0.34, lead: 0.12 }, { pad: 0.22, bass: 0.82, drums: 0.85, arp: 0.44, lead: 0.4 }, { pad: 0.26, bass: 0.9, drums: 1, arp: 0.5, lead: 0.62 }];
// One note of the band. o: type, attack, lp (how bright), shake (how much the note moves up and down), q
function play(layer, freq, t, dur, vol, o = {}) {
  const c = audio.ctx, s = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), a = o.attack || 0.006;
  s.type = o.type || 'triangle'; s.frequency.setValueAtTime(freq * (o.bend || 1), t); if (o.bend) s.frequency.exponentialRampToValueAtTime(freq, t + 0.09);
  if (o.shake) { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = 5.4; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(freq * o.shake, t + dur * 0.6); l.connect(d); d.connect(s.frequency); l.start(t); l.stop(t + dur + 0.05); }
  f.type = o.filter || 'lowpass'; f.frequency.value = o.lp || 2400; f.Q.value = o.q || 0.7;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); if (o.hold) g.gain.setValueAtTime(vol, t + Math.max(a, dur * o.hold)); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
  s.connect(f); f.connect(g); g.connect(audio.layers[layer]); s.start(t); s.stop(t + dur + 0.05);
}
function drum(kind, t, vol) {
  const c = audio.ctx, g = c.createGain(); g.connect(audio.layers.drums);
  if (kind === 'kick') { const s = c.createOscillator(); s.frequency.setValueAtTime(96, t); s.frequency.exponentialRampToValueAtTime(44, t + 0.1); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24); s.connect(g); s.start(t); s.stop(t + 0.26); return; }
  const s = c.createBufferSource(), f = c.createBiquadFilter(), brush = kind === 'brush', d = brush ? 0.26 : kind === 'ride' ? 0.3 : 0.05; s.buffer = audio.noise; f.type = brush ? 'bandpass' : 'highpass'; f.frequency.value = brush ? 2600 : 8200; f.Q.value = 0.6;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (brush ? 0.035 : 0.002)); g.gain.exponentialRampToValueAtTime(0.001, t + d); s.connect(f); f.connect(g); s.start(t, Math.random() * 0.4); s.stop(t + d + 0.02);
}
// The trumpet: [step, note, length in beats]. A bar has 12 steps, three for each beat. That makes the swing.
const LEAD = [[3, 69, .6], [5, 72, .3], [6, 74, 2.2], [15, 77, .6], [17, 76, .3], [18, 74, .6], [20, 72, .3], [21, 69, 1.2], [27, 70, .6], [29, 74, .3], [30, 77, 1.6], [39, 76, .6], [41, 73, .3], [42, 69, 1.8], [51, 69, .6], [53, 72, .3], [54, 74, .6], [56, 77, .3], [57, 81, 1.6], [66, 80, .6], [68, 77, .3], [69, 74, 1], [75, 76, .6], [77, 74, .3], [78, 70, 1], [84, 73, .6], [86, 69, .3], [87, 74, 2.4]];
function musicTick() {
  const c = audio.ctx;
  if (!c || c.state !== 'running') return;
  const now = c.currentTime, L = MOODS[music.mood], beat = 60 / BPM, step = beat / 3;
  for (const k in L) audio.layers[k].gain.setTargetAtTime(L[k], now, 0.9);
  audio.filter.frequency.setTargetAtTime(state.mode === 'play' && (isBlackout() || ui.paused || (state.player && !state.player.alive)) ? 420 : 7600, now, 0.35);
  if (audio.next < now - 0.4) audio.next = now + 0.05;          // the tab was asleep
  if (audio.muted || settings.music <= 0) { audio.next = now + 0.05; return; }
  while (audio.next < now + 0.14) {
    const i = audio.step, t = audio.next, s = i % 12, bar = Math.floor(i / 12) % CHORDS.length, [root, tones] = CHORDS[bar], next = CHORDS[(bar + 1) % CHORDS.length][0], hot = music.mood >= 2;
    if (s === 0) for (const [k, n] of [tones[1], tones[3]].entries()) play('pad', hz(root + 36 + n), t, beat * 4.2, 0.09, { type: 'sine', attack: beat * 1.2, hold: 0.6, shake: 0.007, lp: 3000, bend: k ? 0.97 : 1.03 });
    if (s % 3 === 0) {          // the bass walks to the next chord
      const b = s / 3, n = b === 0 ? root : b === 1 ? root + tones[1] : b === 2 ? root + tones[2] : next + (next > root ? -1 : 1); play('bass', hz(n), t, beat * 0.95, 0.62, { lp: 620, q: 1.2 }); play('bass', hz(n + 12), t, beat * 0.3, 0.1, { lp: 1600 });
      audio.kicks.push(t); if (audio.kicks.length > 8) audio.kicks.shift(); drum('kick', t, b % 2 ? 0.26 : hot ? 0.7 : 0.4);
      if (b % 2) drum('brush', t, hot ? 0.36 : 0.24);
      drum('ride', t, b % 2 ? 0.13 : 0.09);
    }
    if (s === 5 || s === 11) drum('ride', t, 0.08); if (hot && s % 3 === 2) { play('bass', hz(root + (s > 6 ? tones[2] : 12)), t, step * 0.9, 0.2, { lp: 700 }); drum('hat', t, 0.1); } if (music.mood === 3 && s % 3 === 1) drum('hat', t, 0.07);
    if (s === 0 || s === 5 || (hot && s === 8)) for (const n of tones.slice(1)) { const long = s === 0 ? 1.1 : 0.4; play('arp', hz(root + 24 + n), t, beat * long, 0.085, { lp: 1500 }); play('arp', hz(root + 36 + n), t, beat * long * 0.5, 0.025, { lp: 2600 }); }      // piano
    if (bar % 2 && (s === 6 || s === 8 || s === 9 || s === 11)) { const n = root + 36 + tones[[0, 0, 0, 0, 0, 0, 1, 0, 2, 3, 0, 2][s]]; play('arp', hz(n), t, beat * 1.6, 0.12, { type: 'sine' }); play('arp', hz(n) * 4, t, beat * 0.4, 0.03, { type: 'sine', lp: 6000 }); }      // vibraphone
    const turn = Math.floor(i / 96) % 2; if (turn === 0 || music.mood === 3) for (const [at, n, len] of LEAD) if (at === i % 96) play('lead', hz(n), t, beat * len + 0.12, 0.2, { type: 'sawtooth', filter: 'bandpass', lp: 1500, q: 1.1, attack: 0.035, hold: 0.6, shake: 0.009, bend: 0.97 });
    audio.step++; audio.next += step;
  }
}
