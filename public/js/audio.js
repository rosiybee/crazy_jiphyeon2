/*
 * 크레이지 집현동 - Web Audio API 자체 제작 배경음악 및 효과음
 * 외부 음원 없이 신시사이저로 실시간 생성한다. 오류가 발생해도 게임은 계속 실행된다.
 */
(function (root) {
  'use strict';
  var ctx = null, master = null, bgmBus = null, sfxBus = null, noiseBuf = null;
  var settings = { bgm: 0.55, sfx: 0.75, bgmMute: false, sfxMute: false };
  var current = null, hurry = false, schedTimer = null, nextTime = 0, stepIdx = 0;
  var lastSfx = {};

  var NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function f(n) { // 'C5' → Hz
    var m = /^([A-G]#?)(\d)$/.exec(n);
    if (!m) return 440;
    return 440 * Math.pow(2, (NOTE[m[1]] + (+m[2] + 1) * 12 - 69) / 12);
  }

  function ensure() {
    if (ctx) return true;
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createDynamicsCompressor();
      master.threshold.value = -14; master.ratio.value = 4;
      master.connect(ctx.destination);
      bgmBus = ctx.createGain(); bgmBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      applyVolumes();
      return true;
    } catch (e) { ctx = null; return false; }
  }
  function applyVolumes() {
    if (!ctx) return;
    bgmBus.gain.value = settings.bgmMute ? 0 : settings.bgm * 0.5;
    sfxBus.gain.value = settings.sfxMute ? 0 : settings.sfx * 0.8;
  }

  // ---------- 악기 ----------
  function env(g, t, a, peak, dec, sus) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus || 0.0001), t + a + dec);
  }
  function osc(type, freq, t, dur, vol, bus, opts) {
    opts = opts || {};
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t + dur);
    if (opts.detune) o.detune.value = opts.detune;
    env(g, t, opts.a || 0.005, vol, dur);
    var node = g;
    if (opts.lp) { var fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = opts.lp; g.connect(fl); node = fl; }
    o.connect(g); node.connect(bus || bgmBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(t, dur, vol, type, freq, bus, sweep) {
    var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(freq, t);
    if (sweep) fl.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    env(g, t, 0.003, vol, dur);
    s.connect(fl); fl.connect(g); g.connect(bus || bgmBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  var I = {
    xylo: function (t, n, v) { osc('sine', f(n), t, 0.35, v || 0.22); osc('sine', f(n) * 4, t, 0.08, (v || 0.22) * 0.25); },
    pizz: function (t, n, v) { osc('triangle', f(n), t, 0.16, v || 0.25, null, { lp: 1400 }); },
    keys: function (t, n, v, d) { osc('sine', f(n), t, d || 0.9, v || 0.09, null, { a: 0.02 }); osc('triangle', f(n) * 2, t, (d || 0.9) * 0.5, (v || 0.09) * 0.3, null, { a: 0.02, lp: 1800 }); },
    bass: function (t, n, v, d) { osc('sawtooth', f(n), t, d || 0.18, v || 0.16, null, { lp: 520 }); },
    sub: function (t, n, v, d) { osc('sine', f(n), t, d || 0.3, v || 0.22); },
    stab: function (t, n, v) { osc('square', f(n), t, 0.12, v || 0.05, null, { lp: 2400 }); },
    kick: function (t, v) { osc('sine', 150, t, 0.22, v || 0.5, null, { slide: 45 }); },
    hat: function (t, v, open) { noise(t, open ? 0.12 : 0.035, v || 0.06, 'highpass', 7500); },
    clap: function (t, v) { noise(t, 0.14, v || 0.14, 'bandpass', 1600); },
    snare: function (t, v) { noise(t, 0.16, v || 0.08, 'bandpass', 2400); },
    block: function (t, v) { osc('sine', 1700, t, 0.04, v || 0.08); }
  };

  // ---------- 배경음악 (자체 제작 패턴) ----------
  var SONGS = {
    lobby: {
      bpm: 118,
      chords: [['C4', 'E4', 'G4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4']],
      mel: ['E5', null, 'G5', null, 'A5', 'G5', null, 'E5', 'C5', null, 'D5', null, 'E5', null, null, null,
            'C5', null, 'E5', null, 'A5', null, 'G5', 'E5', 'D5', null, 'C5', null, 'D5', null, null, null],
      step: function (i, t, b) {
        var bar = Math.floor(i / 16) % 4, s = i % 16, ch = this.chords[bar];
        if (s % 4 === 0) I.pizz(t, ch[0].replace(/\d/, function (d) { return d - 1; }), 0.22);
        if (s === 6 || s === 14) I.pizz(t, ch[2], 0.12);
        var m = this.mel[i % 32]; if (m) I.xylo(t, m, 0.15);
        if (s % 4 === 2) I.hat(t, 0.025);
      }
    },
    office: {
      bpm: 132,
      chords: [['F3', 'A3', 'C4'], ['D3', 'F3', 'A3'], ['A#2', 'D3', 'F3'], ['C3', 'E3', 'G3']],
      mel: ['C6', null, 'A5', null, 'F5', null, 'A5', 'C6', 'D6', null, 'C6', null, 'A5', null, null, null,
            'A#5', null, 'A5', null, 'G5', null, 'F5', null, 'E5', 'F5', 'G5', null, 'C5', null, null, null],
      step: function (i, t) {
        var bar = Math.floor(i / 16) % 4, s = i % 16, ch = this.chords[bar];
        if (s % 4 === 0) I.pizz(t, ch[0], 0.26);
        if (s % 4 === 2) I.pizz(t, ch[1].replace(/\d/, function (d) { return +d + 1; }), 0.12);
        var m = this.mel[i % 32]; if (m) I.xylo(t, m, 0.16);
        if (s === 4 || s === 12) I.block(t, 0.06);
        if (hurry && s % 2 === 1) I.block(t, 0.03);
      }
    },
    lunch: { // 경쾌한 어쿠스틱
      bpm: 104,
      chords: [['G3', 'B3', 'D4', 'G4'], ['E3', 'G3', 'B3', 'E4'], ['C3', 'E3', 'G3', 'C4'], ['D3', 'F#3', 'A3', 'D4']],
      mel: ['B4', null, 'D5', null, 'E5', 'D5', null, 'B4', 'A4', null, 'G4', null, 'A4', null, null, null,
            'G4', null, 'B4', null, 'D5', null, 'E5', 'G5', 'F#5', null, 'D5', null, 'E5', null, null, null],
      step: function (i, t) {
        var bar = Math.floor(i / 16) % 4, s = i % 16, ch = this.chords[bar];
        if (s % 2 === 0) osc('triangle', f(ch[(s / 2) % 4]), t, 0.32, 0.12, null, { lp: 2200 }); // 기타 아르페지오
        if (s === 0 || s === 8) I.sub(t, ch[0].replace(/\d/, function (d) { return d - 1; }), 0.16, 0.4);
        var m = this.mel[i % 32]; if (m) osc('sine', f(m), t, 0.28, 0.1, null, { a: 0.01 });
        if (s % 2 === 1) noise(t, 0.05, 0.025, 'highpass', 6000); // 셰이커
        if (s === 4 || s === 12) I.block(t, 0.04);
        if (hurry && s % 4 === 2) I.hat(t, 0.03);
      }
    },
    dinner: { // 흥겨운 레트로
      bpm: 128,
      chords: [['A2', 'C4', 'E4'], ['D3', 'F4', 'A4'], ['E3', 'G#4', 'B4'], ['A2', 'C4', 'E4']],
      mel: ['E5', null, 'E5', 'D5', 'C5', null, 'A4', null, 'B4', null, 'C5', null, 'B4', null, 'A4', null,
            'F5', null, 'E5', 'D5', 'C5', null, 'D5', null, 'E5', null, null, 'G#4', 'B4', null, 'A4', null],
      step: function (i, t) {
        var bar = Math.floor(i / 16) % 4, s = i % 16, ch = this.chords[bar];
        if (s % 4 === 0) { I.kick(t, 0.32); I.bass(t, ch[0], 0.15, 0.16); }
        if (s % 4 === 2) I.bass(t, ch[0].replace(/\d/, function (d) { return +d + 1; }), 0.12, 0.12);
        if (s === 4 || s === 12) I.snare(t, 0.09);
        if (s % 4 === 2) { I.stab(t, ch[1], 0.035); I.stab(t, ch[2], 0.035); }
        var m = this.mel[i % 32]; if (m) osc('square', f(m), t, 0.14, 0.035, null, { lp: 1800 });
        if (s % 2 === 0) I.hat(t, 0.025);
        if (hurry && s % 2 === 1) I.hat(t, 0.02);
      }
    },
    weekend: {
      bpm: 78,
      chords: [['C4', 'E4', 'G4', 'B4'], ['A3', 'C4', 'E4', 'G4'], ['D4', 'F4', 'A4', 'C5'], ['G3', 'B3', 'D4', 'F4']],
      step: function (i, t) {
        var bar = Math.floor(i / 16) % 4, s = i % 16, ch = this.chords[bar];
        var sw = (s % 2 === 1) ? 0.04 : 0; // 스윙
        if (s === 0 || s === 10) ch.forEach(function (n, k) { I.keys(t + k * 0.012, n, 0.06, 1.4); });
        if (s === 0) I.sub(t, ch[0].replace(/\d/, function (d) { return d - 2; }), 0.2, 0.6);
        if (s === 8) I.sub(t, ch[2].replace(/\d/, function (d) { return d - 2; }), 0.16, 0.5);
        if (s === 0 || s === 7 || s === 10) I.kick(t + sw, 0.22);
        if (s === 4 || s === 12) I.snare(t + sw, 0.05);
        if (s % 2 === 0) I.hat(t + sw, 0.018);
        if (s === 14 && bar % 2) I.keys(t, ch[3].replace(/\d/, function (d) { return +d + 1; }), 0.05, 0.6);
        if (hurry && s % 4 === 3) I.hat(t, 0.03);
      }
    },
    club: {
      bpm: 120,
      chords: [['A2', 'C4', 'E4'], ['F2', 'A3', 'C4'], ['C3', 'E4', 'G4'], ['G2', 'B3', 'D4']],
      step: function (i, t) {
        var bar = Math.floor(i / 16) % 4, s = i % 16, ch = this.chords[bar];
        if (s % 4 === 0) I.kick(t, 0.45);
        if (s % 4 === 2) I.hat(t, 0.06, true);
        if (s === 4 || s === 12) I.clap(t, 0.11);
        if (s % 2 === 0) I.bass(t, s % 4 === 0 ? ch[0] : ch[0].replace(/\d/, function (d) { return +d + 1; }), 0.14, 0.14);
        if (s === 3 || s === 6 || s === 11) { I.stab(t, ch[1], 0.04); I.stab(t, ch[2], 0.04); }
        if (hurry) I.hat(t, 0.025);
      }
    }
  };

  function scheduler() {
    if (!ctx || !current) return;
    var song = SONGS[current];
    var spb = 60 / (song.bpm * (hurry ? 1.12 : 1)) / 4;
    while (nextTime < ctx.currentTime + 0.25) {
      try { song.step(stepIdx, nextTime); } catch (e) { /* 무시 */ }
      stepIdx++;
      nextTime += spb;
    }
  }

  function playBgm(name) {
    if (current === name) return;
    current = name; hurry = false; stepIdx = 0;
    if (!ensure()) return;
    nextTime = ctx.currentTime + 0.1;
    if (!schedTimer) schedTimer = setInterval(scheduler, 60);
  }
  function stopBgm() { current = null; }
  function setHurry(on) { hurry = !!on; }

  // ---------- 효과음 ----------
  function sfx(name) {
    if (!ctx || settings.sfxMute) return;
    try {
      var t = ctx.currentTime, B = sfxBus;
      // 동일 효과음 과도한 중첩 방지
      var gap = { boom: 0.07, block: 0.05, place: 0.03, pickup: 0.05 }[name] || 0.02;
      if (lastSfx[name] && t - lastSfx[name] < gap) return;
      lastSfx[name] = t;
      switch (name) {
        case 'click': osc('sine', 880, t, 0.07, 0.15, B, { slide: 1320 }); break;
        case 'place': osc('sine', 260, t, 0.12, 0.3, B, { slide: 520 }); noise(t, 0.05, 0.05, 'lowpass', 1200, B); break;
        case 'boom':
          noise(t, 0.45, 0.35, 'lowpass', 3200, B, 300);
          osc('sine', 130, t, 0.3, 0.35, B, { slide: 50 });
          noise(t + 0.05, 0.3, 0.08, 'highpass', 5000, B);
          break;
        case 'block': noise(t, 0.12, 0.16, 'bandpass', 2600, B); osc('triangle', 520, t, 0.06, 0.08, B, { slide: 300 }); break;
        case 'pickup': ['C6', 'E6', 'G6'].forEach(function (n, k) { osc('sine', f(n), t + k * 0.05, 0.12, 0.14, B); }); break;
        case 'trap': osc('sine', 420, t, 0.35, 0.22, B, { slide: 220 }); osc('sine', 840, t + 0.05, 0.2, 0.08, B, { slide: 500 }); break;
        case 'rescue': ['G5', 'C6', 'E6', 'G6'].forEach(function (n, k) { osc('triangle', f(n), t + k * 0.06, 0.18, 0.13, B); }); break;
        case 'escape': ['E5', 'A5', 'C#6'].forEach(function (n, k) { osc('sine', f(n), t + k * 0.05, 0.15, 0.14, B); }); break;
        case 'elim': osc('sine', 700, t, 0.12, 0.2, B, { slide: 1400 }); noise(t, 0.15, 0.12, 'highpass', 3000, B); osc('triangle', 330, t + 0.12, 0.4, 0.12, B, { slide: 160 }); break;
        case 'count': osc('sine', 660, t, 0.18, 0.2, B); break;
        case 'go': osc('sine', 990, t, 0.35, 0.22, B); osc('sine', 1320, t, 0.35, 0.08, B); break;
        case 'warn': osc('triangle', 520, t, 0.16, 0.13, B); osc('triangle', 440, t + 0.18, 0.16, 0.13, B); break;
        case 'win': ['C5', 'E5', 'G5', 'C6', 'E6'].forEach(function (n, k) { osc('triangle', f(n), t + k * 0.09, 0.3, 0.15, B); }); break;
        case 'lose': ['G4', 'F#4', 'F4', 'E4'].forEach(function (n, k) { osc('sawtooth', f(n), t + k * 0.18, 0.25, 0.07, B, { lp: 900 }); }); break;
        case 'draw': ['E5', 'C5', 'E5'].forEach(function (n, k) { osc('sine', f(n), t + k * 0.12, 0.2, 0.12, B); }); break;
        case 'helmet': osc('square', 900, t, 0.08, 0.06, B, { lp: 3000 }); osc('sine', 1800, t, 0.2, 0.08, B); break;
        case 'use': osc('sine', 600, t, 0.1, 0.12, B, { slide: 900 }); break;
        case 'fail': osc('sine', 300, t, 0.1, 0.1, B, { slide: 220 }); break;
        case 'kick': noise(t, 0.08, 0.12, 'lowpass', 900, B); osc('sine', 200, t, 0.1, 0.12, B, { slide: 400 }); break;
        case 'beat': // 비트 드롭: 강렬한 베이스
          osc('sine', 110, t, 0.9, 0.6, B, { slide: 32 }); osc('sawtooth', 55, t, 0.5, 0.12, B, { lp: 300 }); noise(t, 0.35, 0.25, 'lowpass', 900, B, 120);
          break;
        case 'spray': noise(t, 0.5, 0.18, 'bandpass', 2400, B, 900); break;
        case 'sizzle': noise(t, 0.6, 0.1, 'highpass', 4000, B); noise(t + 0.1, 0.4, 0.06, 'bandpass', 3000, B); break;
        case 'soup': osc('sine', 300, t, 0.15, 0.1, B, { slide: 500 }); osc('sine', 260, t + 0.15, 0.15, 0.1, B, { slide: 420 }); break;
        case 'push': noise(t, 0.08, 0.1, 'lowpass', 600, B); osc('triangle', 140, t, 0.08, 0.1, B, { slide: 110 }); break;
        case 'gimmick_office': for (var i = 0; i < 6; i++) osc('square', 90 + (i % 2) * 20, t + i * 0.06, 0.06, 0.05, B, { lp: 800 }); break;
        case 'gimmick_weekend': noise(t, 0.6, 0.06, 'bandpass', 800, B, 1400); osc('sine', 660, t, 0.1, 0.1, B); osc('sine', 880, t + 0.12, 0.1, 0.1, B); break;
        case 'gimmick_club': osc('sawtooth', 220, t, 0.5, 0.08, B, { slide: 880, lp: 2500 }); break;
      }
    } catch (e) { /* 오디오 오류는 무시 */ }
  }

  // 비트 드롭 경고: 배경음악 볼륨을 서서히 낮췄다가 복귀
  function duck(ms) {
    if (!ctx || settings.bgmMute) return;
    try {
      var g = bgmBus.gain, t = ctx.currentTime, base = settings.bgm * 0.5;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(base * 0.25, t + ms / 1000 * 0.8);
      g.linearRampToValueAtTime(base, t + ms / 1000 + 0.6);
    } catch (e) { /* 무시 */ }
  }

  function unlock() {
    if (!ensure()) return;
    try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* 무시 */ }
    if (current && !schedTimer) { nextTime = ctx.currentTime + 0.1; schedTimer = setInterval(scheduler, 60); }
  }

  function load() {
    try { var s = JSON.parse(localStorage.getItem('cj_audio') || '{}'); for (var k in s) if (k in settings) settings[k] = s[k]; } catch (e) { /* 무시 */ }
  }
  function save() { try { localStorage.setItem('cj_audio', JSON.stringify(settings)); } catch (e) { /* 무시 */ } }
  function set(k, v) { settings[k] = v; applyVolumes(); save(); }
  load();

  root.CJ_AUDIO = { duck: duck, unlock: unlock, playBgm: playBgm, stopBgm: stopBgm, setHurry: setHurry, sfx: sfx, settings: settings, set: set };
})(typeof self !== 'undefined' ? self : this);
