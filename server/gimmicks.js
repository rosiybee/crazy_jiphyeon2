'use strict';
/*
 * 맵별 후반전 특수 기믹 (종료 60초 전부터, 서버 판정)
 *  - 집현동: 정수기 폭발!   (정수기 상하좌우 3칸 분출 범위의 물풍선 즉시 폭발)
 *  - 점심시간: 국물이 넘칩니다! (국물 흐름 방향으로 0.5초마다 1칸 이동, 타이머 유지)
 *  - 회식: 불판 과열!       (과열 5초 동안 불판 인접 칸의 물풍선 즉시 폭발)
 *  - 주말: 로봇청소기 출동! (3대가 물풍선을 찾아 1칸 밀고 즉시 폭발)
 *  - 불금: 비트 드롭!       (맵 전체 물풍선 동시 폭발 + 화면 흔들림)
 * 공통: 실제 설치된 물풍선 위치 기준으로 대상 선정, 유효 대상이 없으면 보류 후 재탐색.
 * 기믹 자체는 캐릭터에게 피해를 주지 않으며 피해는 기존 물풍선 폭발 판정으로만 발생한다.
 */
const CONFIG = require('../shared/config');
const C = require('./collision');
const { moveBalloon, DIRS4 } = require('./balloon');

function createGimmick(g) {
  const type = g.map.gimmick || null;
  const gm = { type, cfg: type ? CONFIG.GIMMICKS[type] : null, phase: 'off', nextAt: 0, phaseEnd: 0, data: null, fires: 0 };
  if (type === 'office') gm.dispensers = g.map.furniture.filter(f => f.type === 'dispenser');
  if (type === 'lunch') gm.counters = g.map.furniture.filter(f => f.type === 'servingcounter');
  if (type === 'dinner') gm.grills = g.map.furniture.filter(f => f.type === 'grilltable');
  return gm;
}

function startGimmick(g) { g.gimmick.phase = g.gimmick.type ? 'off' : 'none'; }

// 대상 후보 물풍선: 위험 구역/폐쇄된 칸 제외
function liveBalloons(g) {
  const out = [];
  for (const b of g.balloonAt.values()) if (!g.isDanger(b.x, b.y) && b.explodeAt > g.now) out.push(b);
  return out;
}
function explodeNow(g, b) { if (b.explodeAt > g.now) b.explodeAt = g.now; }
function pick(g, arr) { return arr[Math.floor(g.rng() * arr.length) % arr.length]; }

// ---------- 집현동: 정수기 ----------
function sprayCells(g, d, range) {
  const cells = [];
  for (const [dx, dy] of DIRS4) {
    for (let i = 1; i <= range; i++) {
      const x = d.x + dx * i, y = d.y + dy * i;
      if (C.isSolid(g, x, y)) break; // 장애물·이동형 구조물 통과 불가
      cells.push([x, y]);
    }
  }
  return cells;
}

// ---------- 회식: 불판 인접 칸 ----------
function grillAdjacent(g, f) {
  const cells = [];
  for (let x = f.x; x < f.x + f.w; x++) { cells.push([x, f.y - 1], [x, f.y + f.h]); }
  for (let y = f.y; y < f.y + f.h; y++) { cells.push([f.x - 1, y], [f.x + f.w, y]); }
  return cells.filter(([x, y]) => C.inBounds(g, x, y) && !g.walls[y][x]);
}
function balloonsIn(g, cells) {
  const out = [];
  for (const [x, y] of cells) { const b = g.balloonAt.get(C.key(g, x, y)); if (b && b.explodeAt > g.now) out.push(b); }
  return out;
}

// ---------- 점심시간: 국물 흐름 경로 ----------
function soupLane(g, b, d, cfg) {
  const lane = [[b.x, b.y]];
  for (let i = 1; i <= cfg.up; i++) { const x = b.x - d[0] * i, y = b.y - d[1] * i; if (C.isSolid(g, x, y)) break; lane.unshift([x, y]); }
  for (let i = 1; i <= cfg.down; i++) { const x = b.x + d[0] * i, y = b.y + d[1] * i; if (C.isSolid(g, x, y)) break; lane.push([x, y]); }
  return lane;
}

// ---------- 주말: 기믹용 로봇청소기 ----------
function vacuumStep(g, v, claimed) {
  const W = g.W, start = C.key(g, v.x, v.y);
  const prev = new Map([[start, -1]]);
  const q = [start];
  let found = null;
  for (let qi = 0; qi < q.length && !found; qi++) {
    const k = q[qi], x = k % W, y = (k / W) | 0;
    for (const [dx, dy] of DIRS4) {
      const nx = x + dx, ny = y + dy;
      if (!C.inBounds(g, nx, ny)) continue;
      const nk = C.key(g, nx, ny);
      if (prev.has(nk)) continue;
      const b = g.balloonAt.get(nk);
      if (b && b.explodeAt > g.now && !g.isDanger(nx, ny) && !claimed.has(b.id)) { prev.set(nk, k); found = { b, k: nk }; break; }
      if (C.isSolid(g, nx, ny) || b || g.isDanger(nx, ny)) continue; // 구조물은 밀지 않고 우회
      prev.set(nk, k); q.push(nk);
    }
  }
  if (found) {
    claimed.add(found.b.id);
    // 경로 역추적: 첫 걸음
    let k = found.k, before = prev.get(k);
    if (before === start) {
      // 인접: 진행 방향으로 1칸 밀고 즉시 폭발 (밀 공간이 없으면 그 자리에서 폭발)
      const dx = found.b.x - v.x, dy = found.b.y - v.y;
      v.dir = DIRS4.findIndex(d => d[0] === dx && d[1] === dy);
      const tx = found.b.x + dx, ty = found.b.y + dy;
      if (C.balloonCanEnter(g, tx, ty)) {
        const from = [found.b.x, found.b.y];
        moveBalloon(g, found.b, tx, ty);
        g.emit({ e: 'bmove', id: found.b.id, from, to: [tx, ty], kind: 'push' });
      }
      explodeNow(g, found.b);
      return;
    }
    while (prev.get(k) !== start) k = prev.get(k);
    const nx = k % W, ny = (k / W) | 0;
    v.dir = DIRS4.findIndex(d => d[0] === nx - v.x && d[1] === ny - v.y);
    v.x = nx; v.y = ny;
    return;
  }
  // 물풍선이 없으면 천천히 배회하거나 대기
  if (g.rng() < 0.5) return;
  const opts = DIRS4.map((d, i) => [d, i]).filter(([d]) => !C.isSolid(g, v.x + d[0], v.y + d[1]) && !g.balloonAt.has(C.key(g, v.x + d[0], v.y + d[1])) && !g.isDanger(v.x + d[0], v.y + d[1]));
  if (!opts.length) return;
  const [d, i] = pick(g, opts);
  v.x += d[0]; v.y += d[1]; v.dir = i;
}

function spawnVacuums(g, n) {
  const free = [];
  for (let y = 1; y < g.H - 1; y++) for (let x = 1; x < g.W - 1; x++) {
    if (!C.isSolid(g, x, y) && !g.balloonAt.has(C.key(g, x, y)) && !g.isDanger(x, y)) free.push([x, y]);
  }
  const out = [];
  // 서로 떨어진 위치 선택
  for (let i = 0; i < n && free.length; i++) {
    let best = null, bestD = -1;
    for (let t = 0; t < 12; t++) {
      const c = pick(g, free);
      const dmin = out.length ? Math.min(...out.map(o => Math.abs(o.x - c[0]) + Math.abs(o.y - c[1]))) : 99;
      if (dmin > bestD) { bestD = dmin; best = c; }
    }
    out.push({ x: best[0], y: best[1], dir: 1 });
  }
  return out;
}

function updateGimmick(g) {
  const gm = g.gimmick;
  if (!gm.type || g.phase !== 'playing') return;
  const cfg = gm.cfg;
  const now = g.now;

  if (gm.phase === 'off') {
    if (g.timeLeft() > CONFIG.GIMMICK_START_MS) return;
    gm.phase = 'idle'; gm.nextAt = now;
    if (gm.type === 'weekend') { // 등장 직전 짧은 경고 후 3대 등장
      gm.data = { spawns: spawnVacuums(g, cfg.count) };
      gm.phase = 'warn'; gm.phaseEnd = now + cfg.warn;
      g.emit({ e: 'gimmick', phase: 'warn', type: gm.type });
      return;
    }
  }

  switch (gm.type) {
    case 'office': {
      if (gm.phase === 'idle' && now >= gm.nextAt) {
        const cand = gm.dispensers.map(d => ({ d, cells: sprayCells(g, d, cfg.range) })).filter(c => balloonsIn(g, c.cells).some(b => !g.isDanger(b.x, b.y)));
        if (!cand.length) { gm.nextAt = now + CONFIG.GIMMICK_RETRY_MS; return; }
        const c = pick(g, cand);
        gm.data = { jx: c.d.x, jy: c.d.y, cells: c.cells };
        gm.target = c.d;
        gm.phase = 'warn'; gm.phaseEnd = now + cfg.warn;
        g.emit({ e: 'gimmick', phase: 'warn', type: gm.type });
      } else if (gm.phase === 'warn' && now >= gm.phaseEnd) {
        const cells = sprayCells(g, gm.target, cfg.range); // 발동 직전 최신 맵 상태로 재확인
        for (const b of balloonsIn(g, cells)) explodeNow(g, b);
        g.emit({ e: 'gimmick', phase: 'fire', type: gm.type, jx: gm.target.x, jy: gm.target.y, cells });
        gm.fires++; gm.phase = 'idle'; gm.data = null; gm.nextAt = now + cfg.period - cfg.warn;
      }
      break;
    }
    case 'lunch': {
      if (gm.phase === 'idle' && now >= gm.nextAt) {
        const opts = [];
        for (const b of liveBalloons(g)) DIRS4.forEach((d) => { if (C.balloonCanEnter(g, b.x + d[0], b.y + d[1])) opts.push([b, d]); });
        if (!opts.length) { gm.nextAt = now + CONFIG.GIMMICK_RETRY_MS; return; }
        const [b, d] = pick(g, opts);
        const cells = soupLane(g, b, d, cfg);
        let src = gm.counters[0];
        for (const c of gm.counters) if (Math.abs(c.y - b.y) < Math.abs(src.y - b.y)) src = c;
        gm.data = { cells, dir: DIRS4.indexOf(d), sx: src ? src.x + (src.w >> 1) : 7, sy: src ? src.y : 3 };
        gm.d = d; gm.laneSet = new Set(cells.map(([x, y]) => C.key(g, x, y)));
        gm.phase = 'warn'; gm.phaseEnd = now + cfg.warn;
        g.emit({ e: 'gimmick', phase: 'warn', type: gm.type });
      } else if (gm.phase === 'warn' && now >= gm.phaseEnd) {
        gm.phase = 'active'; gm.fireAt = now; gm.phaseEnd = now + cfg.duration; gm.nextStep = now + cfg.stepMs;
        g.emit({ e: 'gimmick', phase: 'fire', type: gm.type });
      } else if (gm.phase === 'active') {
        if (now >= gm.nextStep) {
          gm.nextStep += cfg.stepMs;
          // 하류부터 처리해 같은 칸 중복 이동 방지
          const cells = gm.data.cells.slice().reverse();
          const moved = new Set();
          for (const [x, y] of cells) {
            const b = g.balloonAt.get(C.key(g, x, y));
            if (!b || moved.has(b.id) || b.explodeAt <= now) continue;
            const nx = x + gm.d[0], ny = y + gm.d[1];
            if (!gm.laneSet.has(C.key(g, nx, ny)) || !C.balloonCanEnter(g, nx, ny)) continue;
            moveBalloon(g, b, nx, ny); moved.add(b.id);
            g.emit({ e: 'bmove', id: b.id, from: [x, y], to: [nx, ny], kind: 'soup' });
          }
        }
        if (now >= gm.phaseEnd) { gm.phase = 'idle'; gm.data = null; gm.nextAt = gm.fireAt + cfg.period - cfg.warn; g.emit({ e: 'gimmick', phase: 'end', type: gm.type }); }
      }
      break;
    }
    case 'dinner': {
      if (gm.phase === 'idle' && now >= gm.nextAt) {
        const cand = gm.grills.filter(f => balloonsIn(g, grillAdjacent(g, f)).some(b => !g.isDanger(b.x, b.y)));
        if (!cand.length) { gm.nextAt = now + CONFIG.GIMMICK_RETRY_MS; return; }
        const f = pick(g, cand);
        gm.target = f;
        gm.data = { gx: f.x, gy: f.y, gw: f.w, gh: f.h, cells: grillAdjacent(g, f) };
        gm.phase = 'warn'; gm.phaseEnd = now + cfg.warn;
        g.emit({ e: 'gimmick', phase: 'warn', type: gm.type });
      } else if (gm.phase === 'warn' && now >= gm.phaseEnd) {
        gm.phase = 'active'; gm.fireAt = now; gm.phaseEnd = now + cfg.duration;
        g.emit({ e: 'gimmick', phase: 'fire', type: gm.type });
      }
      if (gm.phase === 'active') {
        // 과열 중: 인접 칸에 있거나 새로 설치/이동해 온 물풍선 즉시 폭발
        for (const b of balloonsIn(g, grillAdjacent(g, gm.target))) explodeNow(g, b);
        if (now >= gm.phaseEnd) { gm.phase = 'idle'; gm.data = null; gm.nextAt = gm.fireAt + cfg.period - cfg.warn; g.emit({ e: 'gimmick', phase: 'end', type: gm.type }); }
      }
      break;
    }
    case 'weekend': {
      if (gm.phase === 'warn' && now >= gm.phaseEnd) {
        gm.phase = 'active';
        gm.vacs = gm.data.spawns;
        gm.nextStep = now + cfg.stepMs;
        g.emit({ e: 'gimmick', phase: 'fire', type: gm.type });
      } else if (gm.phase === 'active' && now >= gm.nextStep) {
        gm.nextStep += cfg.stepMs;
        const claimed = new Set(); // 가능하면 서로 다른 물풍선을 목표로
        for (const v of gm.vacs) vacuumStep(g, v, claimed);
      }
      break;
    }
    case 'club': {
      if (gm.phase === 'idle' && now >= gm.nextAt) {
        if (!liveBalloons(g).length) { gm.nextAt = now + CONFIG.GIMMICK_RETRY_MS; return; } // 물풍선이 없으면 보류
        gm.phase = 'warn'; gm.phaseEnd = now + cfg.warn;
        g.emit({ e: 'gimmick', phase: 'warn', type: gm.type });
      } else if (gm.phase === 'warn' && now >= gm.phaseEnd) {
        let n = 0;
        for (const b of g.balloonAt.values()) { explodeNow(g, b); n++; }
        g.emit({ e: 'gimmick', phase: 'fire', type: gm.type, n });
        gm.fires++; gm.phase = 'idle'; gm.nextAt = now + cfg.period - cfg.warn;
      }
      break;
    }
  }
}

function gimmickSnapshot(g) {
  const gm = g.gimmick;
  if (!gm.type) return null;
  const s = { type: gm.type, phase: gm.phase };
  if (gm.phase === 'off') s.left = Math.max(0, g.timeLeft() - CONFIG.GIMMICK_START_MS);
  else if (gm.phase === 'warn' || gm.phase === 'active') s.left = Math.max(0, gm.phaseEnd - g.now);
  if ((gm.phase === 'warn' || gm.phase === 'active') && gm.data) {
    if (gm.type === 'office') { s.jx = gm.data.jx; s.jy = gm.data.jy; s.cells = gm.data.cells; }
    if (gm.type === 'lunch') { s.cells = gm.data.cells; s.dir = gm.data.dir; s.sx = gm.data.sx; s.sy = gm.data.sy; }
    if (gm.type === 'dinner') { s.gx = gm.data.gx; s.gy = gm.data.gy; s.gw = gm.data.gw; s.gh = gm.data.gh; s.cells = gm.data.cells; }
    if (gm.type === 'weekend' && gm.phase === 'warn') s.vacs = gm.data.spawns.map(v => [v.x, v.y, v.dir]);
  }
  if (gm.type === 'weekend' && gm.phase === 'active') s.vacs = gm.vacs.map(v => [v.x, v.y, v.dir]);
  return s;
}

module.exports = { createGimmick, startGimmick, updateGimmick, gimmickSnapshot, sprayCells, grillAdjacent };
