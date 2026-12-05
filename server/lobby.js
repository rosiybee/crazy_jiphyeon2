'use strict';
// 단일 공용 대기실 + 비공개 맵 투표 + 경기 진행/동기화/재접속 관리
const crypto = require('crypto');
const CONFIG = require('../shared/config');
const CONST = require('../shared/constants');
const { Game } = require('./game');
const { Bot } = require('./bot');

const NICK_RE = /^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]{2,10}$/;

function validateNickname(raw) {
  if (typeof raw !== 'string') return null;
  const n = raw.trim();
  return NICK_RE.test(n) ? n : null;
}

function cleanChat(raw) {
  if (typeof raw !== 'string') return '';
  // 제어문자 제거, 최대 100자. HTML은 클라이언트에서 textContent로만 표시한다.
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, CONFIG.CHAT_MAX);
}

/*
 * 최다 득표 맵 결정 (경기 시작 시 1회)
 * votes: 참가 실제 플레이어의 투표 배열 (null = 미투표, 집계 제외)
 * 1) 최다 득표 항목 선정, 2) 동률이면 동일 확률 무작위, 3) 랜덤 선정 시 실제 맵 5종 중 무작위, 4) 투표 없으면 실제 맵 5종 중 무작위
 */
function decideMap(votes, rng = Math.random) {
  const counts = {};
  for (const v of votes) if (v && CONST.VOTE_IDS.includes(v)) counts[v] = (counts[v] || 0) + 1;
  const pickAny = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];
  const keys = Object.keys(counts);
  if (!keys.length) return pickAny(CONST.MAP_IDS);
  const max = Math.max(...keys.map(k => counts[k]));
  const top = keys.filter(k => counts[k] === max).sort();
  const chosen = pickAny(top);
  return chosen === 'random' ? pickAny(CONST.MAP_IDS) : chosen;
}

class Bucket {
  constructor({ capacity, perSec }) { this.cap = capacity; this.rate = perSec; this.tokens = capacity; this.t = Date.now(); }
  take() {
    const now = Date.now();
    this.tokens = Math.min(this.cap, this.tokens + (now - this.t) / 1000 * this.rate);
    this.t = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

class Lobby {
  constructor(io, opts = {}) {
    this.io = io;
    this.graceMs = opts.graceMs != null ? opts.graceMs : CONFIG.RECONNECT_GRACE_MS;
    this.resultMs = opts.resultMs != null ? opts.resultMs : CONFIG.RESULT_MS;
    this.revealMs = opts.revealMs != null ? opts.revealMs : CONFIG.REVEAL_MS;
    this.loadTimeoutMs = opts.loadTimeoutMs != null ? opts.loadTimeoutMs : CONFIG.LOAD_TIMEOUT_MS;
    this.countdownMs = opts.countdownMs;
    this.matchMs = opts.matchMs;
    this.blockDensity = opts.blockDensity;
    this.rng = opts.rng || Math.random;
    this.reset();
    io.on('connection', (s) => this.onConnection(s));
  }

  reset() {
    this.stopLoop();
    if (this.resultTimer) clearInterval(this.resultTimer);
    this.resultTimer = null;
    this.members = [];
    this.hostId = null;
    this.phase = 'lobby';
    this.mode = 'solo';
    this.botCount = CONFIG.DEFAULT_BOTS;
    this.chatLog = [];
    this.game = null;
    this.bots = [];
    this.loaded = null;
    this.joinSeq = 0;
    this.lastResult = null;
    this.lastMapId = null;
  }

  // ---------- 조회 ----------
  member(id) { return this.members.find(m => m.id === id); }
  players() { return this.members.filter(m => m.role === 'player'); }
  availableModes() { return CONST.modesForCount(this.players().length); }

  // 각 클라이언트에는 본인의 투표만 전달하고, 다른 플레이어는 준비 상태만 전달한다.
  lobbyState(forId) {
    const me = forId ? this.member(forId) : null;
    return {
      phase: this.phase,
      hostId: this.hostId,
      mode: this.mode,
      botCount: this.botCount,
      availableModes: this.availableModes(),
      max: CONFIG.MAX_MEMBERS,
      myVote: me ? me.vote : null,
      members: this.members.map(m => ({
        id: m.id, nick: m.nick, charId: m.charId, team: m.team, ready: !!m.vote,
        connected: m.connected, role: m.role, isHost: m.id === this.hostId
      }))
    };
  }

  broadcastLobby() {
    for (const m of this.members) if (m.socket) m.socket.emit('lobby', this.lobbyState(m.id));
  }

  toast(m, key, params) { if (m && m.socket) m.socket.emit('toast', { key, params }); }
  toastAll(key, params) { this.io.to('members').emit('toast', { key, params }); }

  systemChat(text) {
    const msg = { sys: true, text, t: Date.now() };
    this.chatLog.push(msg);
    if (this.chatLog.length > 30) this.chatLog.shift();
    this.io.to('members').emit('chat', msg);
  }

  // ---------- 연결 ----------
  onConnection(socket) {
    socket.data.memberId = null;
    const lobbyBucket = new Bucket(CONFIG.RATE.lobby);
    const inputBucket = new Bucket(CONFIG.RATE.input);
    const actionBucket = new Bucket(CONFIG.RATE.action);
    const chatBucket = new Bucket(CONFIG.RATE.chat);
    const me = () => {
      const m = socket.data.memberId && this.member(socket.data.memberId);
      return m && m.socket === socket ? m : null;
    };
    const ack = (cb, v) => { if (typeof cb === 'function') cb(v); };

    socket.on('join', (data, cb) => {
      if (!lobbyBucket.take()) return ack(cb, { ok: false, error: 'rate' });
      if (me()) return ack(cb, { ok: true, id: socket.data.memberId });
      ack(cb, this.join(socket, data && data.nickname));
    });
    socket.on('resume', (data, cb) => {
      if (!lobbyBucket.take()) return ack(cb, { ok: false, error: 'rate' });
      ack(cb, this.resume(socket, data && data.token));
    });
    socket.on('leave', () => { const m = me(); if (m) { this.removeMember(m, 'leave'); socket.leave('members'); socket.data.memberId = null; } });
    socket.on('disconnect', () => { const m = me(); if (m) this.onDisconnect(m); });

    const lobbyAction = (name, fn) => socket.on(name, (data) => {
      const m = me();
      if (!m || !lobbyBucket.take()) return;
      fn(m, data || {});
    });
    lobbyAction('lobby:char', (m, d) => this.setChar(m, d.charId));
    lobbyAction('lobby:vote', (m, d) => this.vote(m, d.mapId));
    lobbyAction('lobby:mode', (m, d) => this.setMode(m, d.mode));
    lobbyAction('lobby:team', (m, d) => this.setTeam(m, d.team));
    lobbyAction('lobby:autoTeam', (m) => this.autoTeam(m));
    lobbyAction('lobby:bots', (m, d) => this.setBots(m, d.count));
    lobbyAction('lobby:kick', (m, d) => this.kick(m, d.id));
    lobbyAction('lobby:start', (m) => this.start(m));
    lobbyAction('sync', (m) => { if (this.game) socket.emit('game:init', this.gameInit()); });
    lobbyAction('game:loaded', (m) => this.onLoaded(m));
    lobbyAction('game:abort', (m) => this.requestAbort(m));

    socket.on('chat', (data) => {
      const m = me();
      if (!m || !chatBucket.take()) return;
      const text = cleanChat(data && data.text);
      if (!text) return;
      const msg = { id: m.id, nick: m.nick, text, t: Date.now() };
      this.chatLog.push(msg);
      if (this.chatLog.length > 30) this.chatLog.shift();
      this.io.to('members').emit('chat', msg);
    });

    socket.on('input', (data) => {
      const m = me();
      if (!m || !this.game || !inputBucket.take()) return;
      this.game.setInput(m.id, data && data.d);
    });
    socket.on('act', (data) => {
      const m = me();
      if (!m || !this.game || !data || !actionBucket.take()) return;
      if (data.type === 'place' || data.type === 'use') this.game.queueAction(m.id, { type: data.type });
      else if (data.type === 'select') this.game.queueAction(m.id, { type: 'select', slot: data.slot | 0 });
    });
  }

  bindSocket(m, socket) {
    m.socket = socket;
    m.connected = true;
    socket.data.memberId = m.id;
    socket.join('members');
    if (m.timer) { clearTimeout(m.timer); m.timer = null; }
  }

  join(socket, rawNick) {
    const nick = validateNickname(rawNick);
    if (!nick) return { ok: false, error: 'badNick' };
    if (this.members.length >= CONFIG.MAX_MEMBERS) return { ok: false, error: 'full' };
    if (this.members.some(m => m.nick.toLowerCase() === nick.toLowerCase())) return { ok: false, error: 'dupNick' };
    const used = new Set(this.members.map(m => m.charId));
    const charId = CONST.CHAR_IDS.find(c => !used.has(c));
    const m = {
      id: 'u' + crypto.randomBytes(6).toString('hex'),
      token: crypto.randomBytes(24).toString('hex'),
      nick, charId, team: null, vote: null, // 최초 입장 시 맵 미선택 = 준비 중
      role: this.phase === 'lobby' ? 'player' : 'spectator',
      connected: true, socket: null, timer: null, order: ++this.joinSeq
    };
    this.members.push(m);
    this.bindSocket(m, socket);
    if (!this.hostId) this.hostId = m.id;
    if (m.role === 'player') this.onPlayersChanged();
    socket.emit('chat:history', this.chatLog);
    this.systemChat(`${nick} 님이 입장했어요.`);
    this.broadcastLobby();
    if (this.game) {
      socket.emit('game:init', this.gameInit());
      this.toast(m, 'spectateJoin');
    } else if (this.phase === 'result' && this.lastResult) {
      socket.emit('game:end', this.lastResult);
    }
    return { ok: true, id: m.id, token: m.token, role: m.role };
  }

  resume(socket, token) {
    if (typeof token !== 'string') return { ok: false };
    const m = this.members.find(x => x.token === token);
    if (!m) return { ok: false, error: 'reconnectFail' };
    if (m.socket && m.socket !== socket) {
      const old = m.socket;
      old.data.memberId = null;
      old.leave('members');
      old.disconnect(true);
    }
    this.bindSocket(m, socket);
    if (this.game) this.game.setConnected(m.id, true);
    socket.emit('chat:history', this.chatLog);
    this.broadcastLobby();
    if (this.game) socket.emit('game:init', this.gameInit());
    else if (this.phase === 'result' && this.lastResult) socket.emit('game:end', this.lastResult);
    return { ok: true, id: m.id, token: m.token, role: m.role, nick: m.nick };
  }

  onDisconnect(m) {
    m.connected = false;
    m.socket = null;
    if (this.game) this.game.setConnected(m.id, false);
    // 대기실에서 방장이 끊기면 다음 접속자에게 위임
    if (this.phase === 'lobby' && this.hostId === m.id) this.transferHost(m.id);
    m.timer = setTimeout(() => this.removeMember(m, 'timeout'), this.graceMs);
    // 실제 사용자가 모두 접속을 끊으면 남은 AI 경기는 즉시 종료하고 정리
    if (this.game && this.bots.length && !this.members.some(x => x.connected)) this.abortGame('empty');
    this.broadcastLobby();
  }

  transferHost(excludeId) {
    const cands = this.members.filter(x => x.id !== excludeId).sort((a, b) => a.order - b.order);
    const next = cands.find(x => x.connected) || cands[0];
    const prev = this.hostId;
    this.hostId = next ? next.id : null;
    if (this.hostId && this.hostId !== prev) this.toastAll('hostChanged');
  }

  removeMember(m, reason) {
    const idx = this.members.indexOf(m);
    if (idx < 0) return;
    if (m.timer) clearTimeout(m.timer);
    this.members.splice(idx, 1); // 퇴장한 플레이어의 투표는 함께 제외됨
    if (this.game && this.game.byId.has(m.id)) this.game.forfeit(m.id);
    if (reason !== 'kick') this.systemChat(`${m.nick} 님이 나갔어요.`);
    if (!this.members.length) { this.reset(); return; }
    if (this.hostId === m.id) this.transferHost(m.id);
    if (this.game && this.bots.length && !this.members.some(x => x.connected)) this.abortGame('empty');
    if (m.role === 'player' && this.phase === 'lobby') this.onPlayersChanged();
    this.broadcastLobby();
  }

  // 인원 변경 시 게임 모드/팀 보정 (불가능한 모드는 개인전으로)
  onPlayersChanged() {
    const avail = this.availableModes();
    if (!avail.includes(this.mode)) this.mode = 'solo';
    this.fixTeams();
  }

  fixTeams() {
    const def = CONST.MODES[this.mode];
    const ps = this.players();
    if (!def.teams) { for (const m of ps) m.team = null; return; }
    const ids = CONST.TEAM_IDS.slice(0, def.teams);
    for (const m of ps) {
      if (!ids.includes(m.team)) {
        const counts = ids.map(t => ps.filter(x => x.team === t).length);
        m.team = ids[counts.indexOf(Math.min(...counts))];
      }
    }
  }

  isHost(m) { return m.id === this.hostId; }
  inLobby(m) { return this.phase === 'lobby' && m.role === 'player'; }

  // 캐릭터를 바꿔도 맵 투표는 유지
  setChar(m, charId) {
    if (!this.inLobby(m) || !CONST.CHAR_IDS.includes(charId)) return;
    if (this.members.some(x => x !== m && x.charId === charId)) return this.toast(m, 'dupChar');
    m.charId = charId;
    this.broadcastLobby();
  }

  // 맵 선택 = 비공개 투표 + 자동 준비 완료. 같은 맵을 다시 누르면 취소(준비 중)
  vote(m, mapId) {
    if (!this.inLobby(m)) return; // 투표 마감 이후(경기 시작 후)에는 무시
    if (!CONST.VOTE_IDS.includes(mapId)) return;
    m.vote = m.vote === mapId ? null : mapId;
    this.broadcastLobby();
  }

  setMode(m, mode) {
    if (!this.inLobby(m) || !this.isHost(m)) return;
    if (!this.availableModes().includes(mode) || mode === this.mode) return;
    this.mode = mode;
    for (const x of this.members) x.team = null;
    this.fixTeams();
    this.broadcastLobby();
  }

  setTeam(m, team) {
    if (!this.inLobby(m)) return;
    const def = CONST.MODES[this.mode];
    if (!def.teams || !CONST.TEAM_IDS.slice(0, def.teams).includes(team)) return;
    if (m.team === team) return;
    const n = this.players().filter(x => x.team === team).length;
    if (n >= def.perTeam) return this.toast(m, 'teamMismatch');
    m.team = team;
    this.broadcastLobby();
  }

  autoTeam(m) {
    if (!this.inLobby(m) || !this.isHost(m)) return;
    const def = CONST.MODES[this.mode];
    if (!def.teams) return;
    const ps = this.players().slice();
    for (let i = ps.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ps[i], ps[j]] = [ps[j], ps[i]]; }
    ps.forEach((x, i) => { x.team = CONST.TEAM_IDS[i % def.teams]; });
    this.broadcastLobby();
  }

  setBots(m, count) {
    if (!this.inLobby(m) || !this.isHost(m)) return;
    this.botCount = Math.max(1, Math.min(CONFIG.MAX_BOTS, count | 0));
    this.broadcastLobby();
  }

  kick(m, id) {
    if (!this.inLobby(m) || !this.isHost(m) || id === m.id) return;
    const t = this.member(id);
    if (!t) return;
    if (t.socket) {
      t.socket.emit('kicked');
      t.socket.leave('members');
      t.socket.data.memberId = null;
    }
    this.removeMember(t, 'kick');
    this.systemChat(`${t.nick} 님이 퇴장되었어요.`);
  }

  // 전원 준비는 필수가 아니다. 인원/모드/팀 구성만 검증한다.
  canStart() {
    const ps = this.players();
    const n = ps.length;
    if (n < 1) return 'teamMismatch';
    if (!this.availableModes().includes(this.mode)) return 'teamMismatch';
    const def = CONST.MODES[this.mode];
    if (def.teams) {
      if (n !== def.exact) return 'teamMismatch';
      for (const t of CONST.TEAM_IDS.slice(0, def.teams)) {
        if (ps.filter(x => x.team === t).length !== def.perTeam) return 'teamMismatch';
      }
    }
    return null;
  }

  start(m) {
    if (!this.inLobby(m) || !this.isHost(m) || this.game) return; // 중복 시작 요청 차단
    const err = this.canStart();
    if (err) return this.toast(m, err);
    const humans = this.players();
    // 투표 마감 및 최종 맵 결정 (참가 실제 플레이어 투표만 집계, 1회)
    const mapId = decideMap(humans.map(x => x.vote), this.rng);
    const participants = humans.map(x => ({ id: x.id, nick: x.nick, charId: x.charId, team: x.team }));
    this.bots = [];
    if (humans.length === 1) {
      // 1인 플레이: 남은 캐릭터를 중복 없이 AI에게 배정 (전체 참가자 최대 6명)
      const used = new Set(this.members.map(x => x.charId));
      const free = CONST.CHAR_IDS.filter(c => !used.has(c));
      const n = Math.min(this.botCount, CONFIG.MAX_PARTICIPANTS - participants.length, free.length);
      for (let i = 0; i < n; i++) {
        const id = 'bot' + (i + 1);
        participants.push({ id, nick: CONST.BOT_NAMES[i], charId: free[i], team: null, isBot: true });
        this.bots.push(new Bot(id));
      }
    }
    this.game = new Game({ mapId, mode: this.mode, participants, blockDensity: this.blockDensity, startPhase: 'loading', countdownMs: this.countdownMs, matchMs: this.matchMs });
    for (const x of this.members) if (!x.connected) this.game.setConnected(x.id, false);
    this.lastMapId = mapId;
    this.phase = 'game';
    this.loaded = new Set();
    this.loadStart = Date.now();
    this.broadcastLobby();
    this.io.to('members').emit('game:init', this.gameInit());
    this.startLoop();
  }

  onLoaded(m) {
    if (this.game && this.loaded) this.loaded.add(m.id);
  }

  // 참가 클라이언트 로딩 확인 (AI 제외). 맵 공개 최소 시간과 무한 대기 방지 상한 적용
  checkLoading() {
    const g = this.game;
    if (!g || g.phase !== 'loading') return;
    const el = Date.now() - this.loadStart;
    const waiting = g.players.filter(p => !p.isBot && p.connected && !this.loaded.has(p.id));
    if ((el >= this.revealMs && !waiting.length) || el >= this.loadTimeoutMs) g.beginCountdown();
  }

  gameInit() {
    const solo = this.game.players.filter(p => !p.isBot).length === 1 && this.bots.length > 0;
    return Object.assign(this.game.fullState(), { serverNow: Date.now(), soloAI: solo });
  }

  // 1인 AI 경기에서만 '경기 종료' 허용. 정상 승리로 처리하지 않는다.
  requestAbort(m) {
    const g = this.game;
    if (!g || !this.bots.length || this.phase !== 'game') return;
    const p = g.byId.get(m.id);
    if (!p || p.isBot) return;
    this.abortGame('user');
  }

  abortGame(reason) {
    if (!this.game) return;
    this.stopLoop();
    this.io.to('members').emit('game:aborted', { reason });
    this.backToLobby();
  }

  // ---------- 경기 루프 (시뮬레이션 30Hz / 전송 20Hz 분리) ----------
  startLoop() {
    const g = this.game;
    const dt = g.dt;
    let last = process.hrtime.bigint();
    let acc = 0, snapAcc = 0;
    const snapMs = 1000 / CONFIG.SNAPSHOT_RATE;
    this.loop = setInterval(() => {
      if (this.game !== g) return;
      this.checkLoading();
      const now = process.hrtime.bigint();
      let el = Number(now - last) / 1e6;
      last = now;
      if (el > 250) el = 250; // 서버 지연 시 폭주 방지
      acc += el; snapAcc += el;
      let n = 0;
      while (acc >= dt && n < 6) {
        for (const b of this.bots) b.update(g);
        g.tick();
        acc -= dt; n++;
        this.flushEvents();
        if (g.phase === 'ended') break;
      }
      if (snapAcc >= snapMs || g.phase === 'ended') {
        snapAcc = snapAcc % snapMs;
        this.io.to('members').volatile.emit('game:snap', g.snapshot());
      }
      if (g.phase === 'ended') this.onGameEnd();
    }, Math.floor(dt / 2));
  }

  stopLoop() {
    if (this.loop) clearInterval(this.loop);
    this.loop = null;
  }

  flushEvents() {
    const evs = this.game.takeEvents();
    if (!evs.length) return;
    const pub = [];
    for (const e of evs) {
      if (e.toPid) { const m = this.member(e.toPid); this.toast(m, e.key); } // 개인 안내 (bmove/mmove의 to 필드와 구분)
      else pub.push(e);
    }
    if (pub.length) this.io.to('members').emit('game:ev', pub);
  }

  onGameEnd() {
    this.stopLoop();
    const g = this.game;
    this.io.to('members').emit('game:snap', g.snapshot());
    this.phase = 'result';
    const endsAt = Date.now() + this.resultMs;
    this.lastResult = Object.assign({}, g.result, { ms: this.resultMs, endsAt });
    this.io.to('members').emit('game:end', this.lastResult);
    // 남은 시간은 서버 기준으로 갱신
    this.resultTimer = setInterval(() => {
      const left = Math.max(0, endsAt - Date.now());
      this.io.to('members').emit('result:tick', { left });
      if (left <= 0) this.backToLobby();
    }, Math.min(1000, this.resultMs));
  }

  backToLobby() {
    this.stopLoop();
    if (this.resultTimer) clearInterval(this.resultTimer);
    this.resultTimer = null;
    this.game = null;
    this.bots = [];
    this.loaded = null;
    this.lastResult = null;
    this.phase = 'lobby';
    // 모든 맵 투표 및 준비 상태 초기화
    for (const m of this.members) { m.vote = null; m.role = 'player'; }
    // 경기 중 들어온 관전자에게 캐릭터 중복이 없도록 보정
    const used = new Set();
    for (const m of this.members.slice().sort((a, b) => a.order - b.order)) {
      if (used.has(m.charId)) m.charId = CONST.CHAR_IDS.find(c => !used.has(c));
      used.add(m.charId);
    }
    this.onPlayersChanged();
    if (!this.member(this.hostId)) this.transferHost(null);
    this.io.to('members').emit('lobby:return');
    this.broadcastLobby();
  }
}

module.exports = { Lobby, validateNickname, cleanChat, decideMap };
