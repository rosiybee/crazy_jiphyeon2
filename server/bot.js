'use strict';
// 규칙 기반 AI (연습 모드). 일반 플레이어와 동일한 입력 경로를 사용한다.
const CONFIG = require('../shared/config');
const C = require('./collision');
const { DIRS4 } = require('./balloon');

const DIR_CODE = [1, 2, 3, 4]; // DIRS4 순서: 상 하 좌 우

function blastCells(g, x, y, power) {
  const cells = [[x, y]];
  for (const [dx, dy] of DIRS4) {
    for (let i = 1; i <= power; i++) {
      const cx = x + dx * i, cy = y + dy * i;
      if (!C.inBounds(g, cx, cy) || g.walls[cy][cx] || C.movableAt(g, cx, cy)) break;
      cells.push([cx, cy]);
      if (g.blocks[cy][cx] !== null || g.balloonAt.has(C.key(g, cx, cy))) break;
    }
  }
  return cells;
}

// 각 칸에 물줄기가 도달하기까지 남은 시간(ms). Infinity = 안전
function dangerMap(g, extra) {
  const N = g.W * g.H;
  const d = new Float64Array(N).fill(Infinity);
  const list = [];
  for (const b of g.balloonAt.values()) list.push({ x: b.x, y: b.y, power: b.power, t: Math.max(0, b.explodeAt - g.now) });
  if (extra) list.push(extra);
  const at = new Map(list.map(b => [C.key(g, b.x, b.y), b]));
  // 연쇄 폭발 근사: 몇 차례 전파
  for (let pass = 0; pass < 3; pass++) {
    for (const b of list) {
      for (const [x, y] of blastCells(g, b.x, b.y, b.power)) {
        const o = at.get(C.key(g, x, y));
        if (o && o.t > b.t) o.t = b.t;
      }
    }
  }
  for (const b of list) for (const [x, y] of blastCells(g, b.x, b.y, b.power)) {
    const k = C.key(g, x, y);
    if (b.t < d[k]) d[k] = b.t;
  }
  for (const k of g.flames.keys()) d[k] = 0;
  // 위험 구역(경고 포함)
  if (g.dangerWarn) {
    for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) if (g.ring(x, y) < g.dangerWarn) d[C.key(g, x, y)] = -1;
  }
  return d;
}

function bfs(g, sx, sy, passable) {
  const N = g.W * g.H;
  const prev = new Int32Array(N).fill(-2);
  const dist = new Int32Array(N).fill(-1);
  const start = C.key(g, sx, sy);
  const q = [start];
  prev[start] = -1; dist[start] = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const k = q[qi];
    const x = k % g.W, y = (k / g.W) | 0;
    for (const [dx, dy] of DIRS4) {
      const nx = x + dx, ny = y + dy;
      if (!C.inBounds(g, nx, ny)) continue;
      const nk = C.key(g, nx, ny);
      if (prev[nk] !== -2) continue;
      if (!passable(nx, ny, nk, dist[k] + 1)) continue;
      prev[nk] = k; dist[nk] = dist[k] + 1;
      q.push(nk);
    }
  }
  return { prev, dist, order: q };
}

function pathTo(prev, start, goal) {
  const path = [];
  let k = goal;
  while (k !== start && k >= 0) { path.push(k); k = prev[k]; }
  return path.reverse();
}

class Bot {
  constructor(id) {
    this.id = id;
    this.nextThink = 0;
    this.path = [];
    this.wait = 0;
  }

  update(g) {
    const p = g.byId.get(this.id);
    if (!p || p.state === 'dead' || g.phase !== 'playing') { if (p) p.dir = 0; return; }
    if (g.now >= this.nextThink) {
      this.nextThink = g.now + CONFIG.BOT_THINK_MS + Math.floor(g.rng() * 60);
      this.think(g, p);
    }
    this.follow(g, p);
  }

  follow(g, p) {
    while (this.path.length) {
      const k = this.path[0];
      const tx = k % g.W, ty = (k / g.W) | 0;
      const dx = tx - p.x, dy = ty - p.y;
      if (Math.abs(dx) < 0.06 && Math.abs(dy) < 0.06) { this.path.shift(); continue; }
      if (Math.abs(dx) >= 0.06 && Math.abs(dy) < 0.5) { p.dir = dx > 0 ? 4 : 3; return; }
      p.dir = dy > 0 ? 2 : 1;
      return;
    }
    p.dir = 0;
  }

  isEnemy(g, p, q) { return q !== p && q.state !== 'dead' && !g.isAlly(p, q); }

  think(g, p) {
    const cx = Math.round(p.x), cy = Math.round(p.y);
    const start = C.key(g, cx, cy);
    const danger = dangerMap(g);
    const speed = Math.max(0.5, g.speedOf(p));
    const msPerCell = 1000 / speed;

    if (p.state === 'trapped') {
      if (p.needles > 0) g.queueAction(p.id, { type: 'use' }); // 압정 (Shift)
      this.path = [];
      return;
    }

    const walk = (x, y, k, steps) => {
      if (C.isSolid(g, x, y)) return false;
      if (g.balloonAt.has(k) && k !== start) return false;
      const t = danger[k];
      if (t < 0) return false;
      if (t !== Infinity && t < steps * msPerCell + 350) return false;
      return true;
    };

    // 1) 위험하면 가장 가까운 안전한 칸으로 회피
    if (danger[start] !== Infinity) {
      const r = bfs(g, cx, cy, walk);
      let best = -1;
      for (const k of r.order) if (danger[k] === Infinity) { best = k; break; }
      this.path = best >= 0 ? pathTo(r.prev, start, best) : [];
      return;
    }

    const safeWalk = (x, y, k) => !C.isSolid(g, x, y) && !(g.balloonAt.has(k) && k !== start) && danger[k] === Infinity;
    const r = bfs(g, cx, cy, safeWalk);

    // 2) 물풍선 설치 판단
    let active = 0;
    for (const b of g.balloonAt.values()) if (b.owner === p.id) active++;
    if (active < p.maxBalloons && !g.balloonAt.has(start)) {
      const blast = blastCells(g, cx, cy, p.power);
      const hitsBlock = blast.some(([x, y]) => g.blocks[y][x] !== null);
      const hitsEnemy = g.players.some(q => this.isEnemy(g, p, q) && blast.some(([x, y]) => Math.abs(q.x - x) < 0.6 && Math.abs(q.y - y) < 0.6));
      if ((hitsBlock && g.rng() < 0.55) || (hitsEnemy && g.rng() < 0.8)) {
        const d2 = dangerMap(g, { x: cx, y: cy, power: p.power, t: CONFIG.FUSE_MS });
        const walk2 = (x, y, k, steps) => {
          if (C.isSolid(g, x, y) || g.balloonAt.has(k) || d2[k] < 0) return false;
          const t = d2[k];
          return t === Infinity || t > steps * msPerCell + 400;
        };
        const r2 = bfs(g, cx, cy, walk2);
        let esc = -1;
        for (const k of r2.order) if (d2[k] === Infinity) { esc = k; break; }
        if (esc >= 0 && r2.dist[esc] * msPerCell < CONFIG.FUSE_MS - 700) {
          g.queueAction(p.id, { type: 'place' });
          this.path = pathTo(r2.prev, start, esc);
          return;
        }
      }
    }

    // 3) 가까운 아이템
    let goal = -1;
    for (const k of r.order) {
      if (r.dist[k] > 7) break;
      if (g.items.has(k)) { goal = k; break; }
    }
    // 4) 장애물 옆 또는 상대방 근처로 이동
    if (goal < 0) {
      const enemies = g.players.filter(q => this.isEnemy(g, p, q));
      let bestScore = -Infinity;
      for (const k of r.order) {
        if (k === start) continue;
        const x = k % g.W, y = (k / g.W) | 0;
        let s = -r.dist[k] * 0.6;
        for (const [dx, dy] of DIRS4) {
          const nx = x + dx, ny = y + dy;
          if (C.inBounds(g, nx, ny) && g.blocks[ny][nx] !== null) s += 2;
        }
        for (const q of enemies) {
          const md = Math.abs(q.x - x) + Math.abs(q.y - y);
          s += Math.max(0, 6 - md) * (q.state === 'trapped' ? 2.5 : 0.8);
        }
        s += g.rng() * 1.2;
        if (s > bestScore) { bestScore = s; goal = k; }
      }
    }
    this.path = goal >= 0 ? pathTo(r.prev, start, goal).slice(0, 6) : [];
    // 갈 곳이 마땅치 않으면 인접한 이동형 구조물을 유효한 공간으로 밀어 길을 만든다
    if (this.path.length <= 1 && g.rng() < 0.5) {
      for (const [dx, dy] of DIRS4) {
        const mx = cx + dx, my = cy + dy;
        if (C.movableAt(g, mx, my) && g.canPushTo(mx + dx, my + dy) && danger[C.key(g, mx, my)] === Infinity) { this.path = [C.key(g, mx, my)]; break; }
      }
    }
  }
}

module.exports = { Bot, dangerMap, blastCells };
