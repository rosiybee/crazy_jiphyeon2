'use strict';
// 한 경기의 서버 권위 시뮬레이션
const CONFIG = require('../shared/config');
const CONST = require('../shared/constants');
const MAPS = require('../shared/maps');
const MOVE = require('../shared/movement');
const C = require('./collision');
const Balloon = require('./balloon');
const Items = require('./items');
const Gimmicks = require('./gimmicks');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 인원 수에 따라 서로 멀리 떨어진 시작 위치 선택
function pickStarts(n) {
  const order = {
    1: [0], 2: [0, 1], 3: [0, 1, 4], 4: [0, 1, 2, 3], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5]
  }[n] || [0, 1, 2, 3, 4, 5];
  return order.map(i => CONST.START_POSITIONS[i]);
}

// 팀전 시작 위치: 같은 팀이 한쪽에 모이지 않도록 교차 배치
function assignStarts(participants, mode) {
  const n = participants.length;
  const starts = pickStarts(n);
  const modeDef = CONST.MODES[mode];
  if (!modeDef || !modeDef.teams) return participants.map((p, i) => starts[i]);
  // 팀별로 번갈아 꺼내기
  const byTeam = {};
  participants.forEach((p, i) => { (byTeam[p.team] = byTeam[p.team] || []).push(i); });
  const teams = Object.keys(byTeam).sort();
  const order = [];
  let added = true;
  while (added) {
    added = false;
    for (const t of teams) { const i = byTeam[t].shift(); if (i !== undefined) { order.push(i); added = true; } }
  }
  const res = new Array(n);
  order.forEach((pi, si) => { res[pi] = starts[si]; });
  return res;
}

class Game {
  constructor(opts) {
    this.mapId = opts.mapId;
    this.mode = opts.mode;
    this.teamMode = !!(CONST.MODES[this.mode] && CONST.MODES[this.mode].teams);
    this.seed = opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31);
    this.rng = mulberry32(this.seed);
    this.map = MAPS.parse(this.mapId);
    this.W = this.map.W; this.H = this.map.H;
    this.walls = this.map.walls;
    this.dt = 1000 / CONFIG.TICK_RATE;
    this.now = 0;
    this.seq = 0;
    this.events = [];
    this.balloonAt = new Map();
    this.flames = new Map();
    this.items = new Map();
    this.pendingItems = [];
    // 'loading': 클라이언트 로딩 완료를 기다리는 단계 (시간이 흐르지 않음)
    this.phase = opts.startPhase === 'loading' ? 'loading' : 'countdown';
    this.countdownLen = opts.countdownMs != null ? opts.countdownMs : CONFIG.COUNTDOWN_MS;
    this.countdownEnd = this.countdownLen;
    this.matchEnd = this.countdownEnd + (opts.matchMs != null ? opts.matchMs : CONFIG.MATCH_MS);
    this.hurrySent = false;
    this.dangerLevel = 0;
    this.dangerWarn = 0;
    this.result = null;

    this.rideType = CONST.RIDES[this.mapId];
    this.movableType = CONST.MOVABLES[this.mapId];
    // 이동형 구조물 (경기마다 초기 위치에서 시작)
    this.movables = new Map();
    for (const [x, y] of this.map.movables) { const id = ++this.seq; this.movables.set(y * this.W + x, { id, x, y, lastMove: -1 }); }

    const starts = assignStarts(opts.participants, this.mode);
    this.players = opts.participants.map((pp, i) => this.makePlayer(pp, starts[i]));
    this.byId = new Map(this.players.map(p => [p.id, p]));
    this.generateBlocks(opts.blockDensity != null ? opts.blockDensity : CONFIG.BLOCK_DENSITY);
    this.gimmick = Gimmicks.createGimmick(this);
  }

  makePlayer(pp, start) {
    return {
      id: pp.id, nick: pp.nick, charId: pp.charId, team: pp.team || null, isBot: !!pp.isBot,
      x: start[0], y: start[1], sx: start[0], sy: start[1],
      dir: 0, facing: 2, state: 'alive', connected: true,
      maxBalloons: CONFIG.BALLOONS_START, power: CONFIG.POWER_START, speed: CONFIG.SPEED_START,
      helmet: false, needles: 0, shoes: 0, ride: false,
      pushKey: null, pushSince: 0, pushNext: 0, bumped: false,
      trapEnd: 0, trapBy: null, invUntil: 0, graceUntil: 0,
      kills: 0, rescues: 0, elimAt: null, actions: []
    };
  }

  // 파괴 가능 장애물 무작위 배치 (시작 지점 안전 공간 확보)
  generateBlocks(density) {
    const safe = new Set();
    for (const [sx, sy] of CONST.START_POSITIONS) {
      for (const [x, y] of MAPS.safeCells(sx, sy, this.W, this.H)) safe.add(y * this.W + x);
    }
    this.blocks = [];
    for (let y = 0; y < this.H; y++) { this.blocks.push(new Array(this.W).fill(null)); }
    for (const [x, y] of this.map.candidates) {
      if (safe.has(y * this.W + x)) continue;
      if (this.rng() < density) this.blocks[y][x] = MAPS.pickBlock(this.map, this.rng());
    }
  }

  // 로딩 완료 후 3초 카운트다운 시작
  beginCountdown() {
    if (this.phase !== 'loading') return;
    const matchLen = this.matchEnd - this.countdownEnd;
    this.countdownEnd = this.now + this.countdownLen;
    this.matchEnd = this.countdownEnd + matchLen;
    this.phase = 'countdown';
  }

  emit(ev) { this.events.push(ev); }
  takeEvents() { const e = this.events; this.events = []; return e; }

  rollItem() { return Items.rollItem(this.rng); }

  ring(x, y) { return Math.min(x, y, this.W - 1 - x, this.H - 1 - y); }
  isDanger(x, y) { return this.ring(x, y) < this.dangerLevel; }

  isAlly(a, b) { return this.teamMode && a.team && a.team === b.team; }

  timeLeft() {
    if (this.phase === 'countdown' || this.phase === 'loading') return this.matchEnd - this.countdownEnd;
    return Math.max(0, this.matchEnd - this.now);
  }

  // ---------- 입력 ----------
  setInput(id, dir) {
    const p = this.byId.get(id);
    if (!p) return;
    dir = dir | 0;
    if (dir < 0 || dir > 4) dir = 0;
    p.dir = dir;
  }

  queueAction(id, action) {
    const p = this.byId.get(id);
    if (!p || p.actions.length > 8) return;
    p.actions.push(action);
  }

  setConnected(id, on) {
    const p = this.byId.get(id);
    if (!p) return;
    p.connected = on;
    if (!on) { p.dir = 0; p.actions.length = 0; }
  }

  // 30초 초과 미접속 → 탈락
  forfeit(id) {
    const p = this.byId.get(id);
    if (p && p.state !== 'dead' && this.phase !== 'ended') {
      this.eliminate(p, null, 'leave');
      this.checkEnd();
    }
  }

  // ---------- 메인 틱 ----------
  tick() {
    if (this.phase === 'ended' || this.phase === 'loading') return;
    this.now += this.dt;

    if (this.phase === 'countdown') {
      if (this.now >= this.countdownEnd) {
        this.phase = 'playing';
        Gimmicks.startGimmick(this);
        this.emit({ e: 'start' });
      }
      for (const p of this.players) p.actions.length = 0;
      return;
    }

    // 1. 행동 처리 (설치/아이템)
    for (const p of this.players) {
      if (p.state === 'dead') { p.actions.length = 0; continue; }
      for (const a of p.actions) {
        if (a.type === 'place') Balloon.placeBalloon(this, p);
        else if (a.type === 'use') Items.useItem(this, p); // Shift: 압정
      }
      p.actions.length = 0;
    }

    // 2. 이동
    for (const p of this.players) this.movePlayer(p);

    // 3. 물풍선 통과 권한 갱신 (한 번 빠져나오면 재진입 불가)
    for (const b of this.balloonAt.values()) {
      for (const id of b.passers) {
        const p = this.byId.get(id);
        if (!p || p.state === 'dead' || !MOVE.overlapsCell(p.x, p.y, C.HALF, b.x, b.y)) b.passers.delete(id);
      }
    }

    // 4. 기믹
    Gimmicks.updateGimmick(this);

    // 5. 폭발 / 물줄기 / 아이템
    Balloon.updateFlames(this);
    Balloon.processExplosions(this);
    Items.updatePendingItems(this);
    Items.updateItemExpiry(this);
    for (const p of this.players) if (p.state === 'alive') Items.tryPickup(this, p);

    // 6. 피격
    for (const p of this.players) {
      if (p.state === 'dead') continue;
      const f = this.flames.get(C.key(this, Math.round(p.x), Math.round(p.y)));
      if (f) this.hit(p, f.owner);
    }

    // 7. 위험 구역
    this.updateDanger();

    // 8. 접촉 판정 (구출 우선) 및 감금 시간 경과
    this.resolveContacts();

    // 9. 종료 임박 안내
    if (!this.hurrySent && this.timeLeft() <= CONFIG.HURRY_MS) {
      this.hurrySent = true;
      this.emit({ e: 'hurry' });
    }

    // 10. 승패 판정 (같은 틱의 모든 판정 이후)
    this.checkEnd();
  }

  // 기본 이동속도(아메리카노 반영, 상한 5) × 탈것 배율(상한과 별도, 중첩 없음)
  speedOf(p) {
    if (p.state === 'trapped') return p.speed * CONFIG.TRAP_SPEED_RATIO;
    return p.speed * (p.ride ? CONFIG.RIDE_BOOST : 1);
  }

  movePlayer(p) {
    if (p.state === 'dead' || !p.connected || !p.dir) { p.pushKey = null; return; }
    p.facing = p.dir;
    const dist = this.speedOf(p) * this.dt / 1000;
    const np = MOVE.step(p, p.dir, dist, C.HALF, C.blockedFor(this, p));
    p.x = Math.round(np.x * 1000) / 1000;
    p.y = Math.round(np.y * 1000) / 1000;
    if (p.state === 'alive') this.contact(p);
  }

  // 진행 방향 바로 앞 칸과의 접촉: 실내화 자동 걷어차기 / 이동형 구조물 밀기
  contact(p) {
    const d = CONST.DIRS[p.dir];
    const horiz = d[0] !== 0;
    const cx = Math.round(p.x), cy = Math.round(p.y);
    const tx = cx + d[0], ty = cy + d[1];
    const along = horiz ? (tx - p.x) * d[0] : (ty - p.y) * d[1];
    const perp = horiz ? Math.abs(p.y - cy) : Math.abs(p.x - cx);
    if (along > CONFIG.KICK_REACH || perp > CONFIG.ALIGN_TOL || !C.inBounds(this, tx, ty)) { p.pushKey = null; return; }
    const k = C.key(this, tx, ty);
    // 실내화: 막혀 있는 물풍선(설치 직후 자기 물풍선 위에서는 통과 권한이 있어 발동하지 않음)
    const b = this.balloonAt.get(k);
    if (b && !b.passers.has(p.id) && p.shoes > 0 && b.lastKick !== this.now) {
      if (Items.kickBalloon(this, b, d)) { p.shoes--; this.emit({ e: 'use', pid: p.id, type: 'shoes' }); }
      return;
    }
    const m = this.movables.get(k);
    if (!m) { p.pushKey = null; return; }
    if (p.pushKey !== k) { p.pushKey = k; p.pushSince = this.now; p.bumped = false; return; }
    if (this.now - p.pushSince < CONFIG.PUSH_DELAY_MS || this.now < p.pushNext) return;
    if (m.lastMove === this.now) return; // 같은 틱에 먼저 승인된 이동만 적용
    const nx = tx + d[0], ny = ty + d[1];
    if (this.canPushTo(nx, ny)) {
      this.movables.delete(k);
      m.x = nx; m.y = ny; m.lastMove = this.now;
      this.movables.set(C.key(this, nx, ny), m);
      p.pushNext = this.now + CONFIG.PUSH_INTERVAL_MS;
      p.pushKey = null;
      this.emit({ e: 'mmove', id: m.id, from: [tx, ty], to: [nx, ny], by: p.id });
    } else if (!p.bumped) {
      p.bumped = true;
      this.emit({ e: 'mbump', id: m.id });
    }
  }

  // 구조물을 밀어 넣을 수 있는 칸 (연쇄 밀기 불가, 캐릭터/물풍선/아이템/위험 구역 불가)
  canPushTo(x, y) {
    if (C.isSolid(this, x, y)) return false;
    const k = C.key(this, x, y);
    if (this.balloonAt.has(k) || this.items.has(k) || this.isDanger(x, y)) return false;
    if (C.overlappingPlayers(this, x, y).size) return false;
    return true;
  }

  hit(p, owner) {
    if (p.state !== 'alive') return; // 감금 중 재피격 시 시간 초기화 금지
    if (this.now < p.invUntil || this.now < p.graceUntil) return; // 무적이면 탈것/안전모 미소모
    if (p.ride) { // 탈것 방어 우선 → 파괴 후 1.5초 무적 (같은 폭발에서 안전모 동시 소모 방지)
      p.ride = false;
      p.invUntil = this.now + CONFIG.RIDE_BREAK_INV_MS;
      this.emit({ e: 'rideBreak', pid: p.id, x: p.x, y: p.y });
      return;
    }
    if (p.helmet) {
      p.helmet = false;
      p.graceUntil = this.now + CONFIG.HELMET_GRACE_MS;
      this.emit({ e: 'helmet', pid: p.id });
      return;
    }
    p.state = 'trapped';
    p.trapEnd = this.now + CONFIG.TRAP_MS;
    p.trapBy = owner;
    p.dir = p.dir; // 감금 중에도 느리게 이동 가능
    this.emit({ e: 'trap', pid: p.id });
  }

  eliminate(p, killer, reason) {
    if (p.state === 'dead') return;
    p.state = 'dead';
    p.elimAt = this.now;
    Items.dropItemsOnDeath(this, p);
    if (killer && killer !== p && !this.isAlly(killer, p)) killer.kills++;
    this.emit({ e: 'elim', pid: p.id, by: killer ? killer.id : null, reason, x: p.x, y: p.y });
  }

  updateDanger() {
    const left = this.timeLeft();
    const steps = CONFIG.DANGER_STEPS_MS;
    let lvl = 0, warn = 0;
    for (let i = 0; i < steps.length; i++) {
      if (left <= steps[i]) lvl = i + 1;
      if (left <= steps[i] + CONFIG.DANGER_WARN_MS) warn = i + 1;
    }
    if (warn > this.dangerWarn) { this.dangerWarn = warn; this.emit({ e: 'dangerWarn', lvl: warn }); }
    if (lvl > this.dangerLevel) {
      this.dangerLevel = lvl;
      this.emit({ e: 'danger', lvl });
      for (const [k, it] of this.items) if (this.isDanger(it.x, it.y)) { this.items.delete(k); this.emit({ e: 'itemGone', id: it.id, x: it.x, y: it.y }); }
      // 폐쇄된 칸의 이동형 구조물 제거 (위험 구역 축소를 막지 않음)
      for (const [k, m] of this.movables) if (this.isDanger(m.x, m.y)) { this.movables.delete(k); this.emit({ e: 'mgone', id: m.id }); }
    }
    if (!this.dangerLevel) return;
    for (const p of this.players) {
      if (p.state === 'dead') continue;
      // 감금/안전모/무적과 관계없이 즉시 탈락
      if (this.isDanger(Math.round(p.x), Math.round(p.y))) this.eliminate(p, null, 'danger');
    }
  }

  resolveContacts() {
    const trapped = this.players.filter(p => p.state === 'trapped');
    if (!trapped.length) return;
    const actives = this.players.filter(p => p.state === 'alive');
    const decisions = [];
    for (const t of trapped) {
      let rescuer = null, killer = null;
      for (const a of actives) {
        if (Math.abs(a.x - t.x) >= CONFIG.CONTACT_DIST || Math.abs(a.y - t.y) >= CONFIG.CONTACT_DIST) continue;
        if (this.isAlly(a, t)) { rescuer = rescuer || a; } else { killer = killer || a; }
      }
      if (rescuer) decisions.push(['rescue', t, rescuer]);      // 아군 구출 우선
      else if (killer) decisions.push(['kill', t, killer]);
      else if (this.now >= t.trapEnd) decisions.push(['timeout', t, null]);
    }
    for (const [kind, t, other] of decisions) {
      if (kind === 'rescue') {
        t.state = 'alive';
        t.invUntil = Math.max(t.invUntil, this.now + CONFIG.RESCUE_INVINCIBLE_MS);
        other.rescues++;
        this.emit({ e: 'rescue', pid: t.id, by: other.id });
      } else if (kind === 'kill') {
        this.eliminate(t, other, 'pop');
      } else {
        const owner = this.byId.get(t.trapBy);
        this.eliminate(t, owner && owner !== t && !this.isAlly(owner, t) ? owner : null, 'timeout');
      }
    }
  }

  checkEnd() {
    if (this.phase === 'ended') return;
    const alive = this.players.filter(p => p.state !== 'dead'); // 감금 상태도 생존자
    const timeUp = this.phase === 'playing' && this.now >= this.matchEnd;

    if (this.teamMode) {
      const teams = [...new Set(alive.map(p => p.team))];
      if (teams.length === 0) return this.finish('draw', [], null);
      if (teams.length === 1) return this.finish('win', alive.map(p => p.id), teams[0]);
      if (timeUp) {
        const counts = {};
        for (const p of alive) counts[p.team] = (counts[p.team] || 0) + 1;
        const max = Math.max(...Object.values(counts));
        const top = Object.keys(counts).filter(t => counts[t] === max);
        if (top.length === 1) return this.finish('win', alive.filter(p => p.team === top[0]).map(p => p.id), top[0]);
        return this.finish('draw', [], null);
      }
    } else {
      if (alive.length === 0) return this.finish('draw', [], null);
      if (alive.length === 1 && this.players.length > 1) return this.finish('win', [alive[0].id], null);
      if (timeUp) {
        if (alive.length === 1) return this.finish('win', [alive[0].id], null);
        return this.finish('draw', [], null);
      }
    }
  }

  finish(outcome, winnerIds, winnerTeam) {
    this.phase = 'ended';
    const ranks = this.computeRanks(outcome, winnerIds);
    this.result = {
      outcome, winnerIds, winnerTeam, mapId: this.mapId, mode: this.mode,
      players: this.players.map(p => ({
        id: p.id, nick: p.nick, charId: p.charId, team: p.team, isBot: p.isBot,
        rank: ranks.get(p.id), kills: p.kills, rescues: p.rescues, alive: p.state !== 'dead'
      })).sort((a, b) => a.rank - b.rank)
    };
    this.emit({ e: 'end' });
  }

  computeRanks(outcome, winnerIds) {
    const ranks = new Map();
    const win = new Set(winnerIds);
    const score = p => win.has(p.id) ? Infinity : (p.state !== 'dead' ? this.now + 1 : p.elimAt);
    if (this.teamMode) {
      // 팀 단위 순위: 승리팀 → 생존자 수 → 마지막 탈락 시각
      const teams = {};
      for (const p of this.players) {
        const t = teams[p.team] = teams[p.team] || { alive: 0, last: -1, win: false };
        if (p.state !== 'dead') t.alive++;
        t.last = Math.max(t.last, score(p));
        if (win.has(p.id)) t.win = true;
      }
      const key = t => (t.win ? 1e15 : 0) + t.alive * 1e9 + t.last;
      for (const p of this.players) {
        const mine = key(teams[p.team]);
        let r = 1;
        for (const k in teams) if (key(teams[k]) > mine) r++;
        ranks.set(p.id, r);
      }
      return ranks;
    }
    for (const p of this.players) {
      const s = score(p);
      let r = 1;
      for (const q of this.players) if (score(q) > s) r++; // 동시 탈락은 공동 순위
      ranks.set(p.id, r);
    }
    return ranks;
  }

  // ---------- 직렬화 ----------
  playerState(p) {
    return {
      id: p.id,
      x: p.x, y: p.y, f: p.facing, s: p.state,
      tl: p.state === 'trapped' ? Math.max(0, p.trapEnd - this.now) : 0,
      inv: this.now < p.invUntil ? 1 : 0,
      hm: p.helmet ? 1 : 0,
      rd: p.ride ? 1 : 0, nd: p.needles, sh: p.shoes,
      mb: p.maxBalloons, pw: p.power, sp: p.speed, ms: Math.round(this.speedOf(p) * 100) / 100,
      cn: p.connected ? 1 : 0
    };
  }

  snapshot() {
    const balloons = [];
    for (const b of this.balloonAt.values()) balloons.push([b.id, b.x, b.y, Math.max(0, b.explodeAt - this.now), b.owner]);
    const items = [];
    for (const it of this.items.values()) items.push([it.id, it.x, it.y, it.type]);
    return {
      t: this.now,
      ph: this.phase,
      cd: this.phase === 'countdown' ? Math.max(0, this.countdownEnd - this.now) : 0,
      tl: this.timeLeft(),
      p: this.players.map(p => this.playerState(p)),
      b: balloons,
      it: items,
      g: Gimmicks.gimmickSnapshot(this),
      mv: [...this.movables.values()].map(m => [m.id, m.x, m.y]),
      dl: this.dangerLevel,
      dw: this.dangerWarn
    };
  }

  // 경기 시작/재동기화용 전체 상태 (고정 맵 정보 포함)
  fullState() {
    const flames = [];
    for (const [k, f] of this.flames) flames.push([k % this.W, Math.floor(k / this.W), Math.max(0, f.until - this.now)]);
    return {
      mapId: this.mapId, mode: this.mode, seed: this.seed, rideType: this.rideType, movableType: this.movableType,
      W: this.W, H: this.H,
      blocks: this.blocks,
      players: this.players.map(p => ({ id: p.id, nick: p.nick, charId: p.charId, team: p.team, isBot: p.isBot, kills: p.kills })),
      flames,
      snap: this.snapshot()
    };
  }
}

module.exports = { Game, mulberry32, pickStarts, assignStarts };
