'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { io: ioc } = require('socket.io-client');
const { createServer } = require('../server');
const { validateNickname, cleanChat } = require('../server/lobby');
const CONST = require('../shared/constants');

function startServer(lobbyOpts) {
  return new Promise((resolve) => {
    const s = createServer({ lobby: Object.assign({ graceMs: 600, resultMs: 400, countdownMs: 100, matchMs: 60000, revealMs: 0, loadTimeoutMs: 500 }, lobbyOpts) });
    s.server.listen(0, '127.0.0.1', () => resolve(Object.assign(s, { url: `http://127.0.0.1:${s.server.address().port}` })));
  });
}
function stop(s, clients) {
  for (const c of clients) c.close();
  s.lobby.reset();
  s.io.close();
  return new Promise(r => s.server.close(() => r()));
}
// autoLoad: game:init 수신 시 로딩 완료 신호 전송 (실제 브라우저와 동일한 흐름)
function client(url, transports = ['websocket'], autoLoad = true) {
  return new Promise((resolve) => {
    const c = ioc(url, { transports, forceNew: true, reconnection: false });
    c.lastLobby = null;
    c.lobbyLog = [];
    c.toasts = [];
    c.on('lobby', (l) => { c.lastLobby = l; c.lobbyLog.push(l); });
    c.on('toast', (t) => c.toasts.push(t.key));
    if (autoLoad) c.on('game:init', () => c.emit('game:loaded'));
    c.on('connect', () => resolve(c));
  });
}
function emitAck(c, ev, data) { return new Promise(r => c.emit(ev, data, r)); }
function waitFor(c, ev, pred = () => true, ms = 3000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { c.off(ev, h); reject(new Error('timeout ' + ev)); }, ms);
    const h = (d) => { if (pred(d)) { clearTimeout(t); c.off(ev, h); resolve(d); } };
    c.on(ev, h);
  });
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function joinN(s, names) {
  const cs = [];
  for (const n of names) { const c = await client(s.url); const r = await emitAck(c, 'join', { nickname: n }); c.meId = r.id; c.token = r.token; cs.push(c); }
  await sleep(80);
  return cs;
}

test('닉네임 검증과 채팅 정제', () => {
  assert.strictEqual(validateNickname('  김대리 '), '김대리');
  assert.strictEqual(validateNickname('a'), null);
  assert.strictEqual(validateNickname('12345678901'), null);
  assert.strictEqual(validateNickname('<b>hi</b>'), null);
  assert.strictEqual(validateNickname('Dev01'), 'Dev01');
  assert.strictEqual(cleanChat('x'.repeat(150)).length, 100);
  assert.strictEqual(cleanChat('a\u0000b'), 'a b');
});

test('/health 응답 및 정적 파일', async () => {
  const s = await startServer();
  const j = await (await fetch(s.url + '/health')).json();
  assert.strictEqual(j.ok, true);
  const html = await (await fetch(s.url + '/')).text();
  assert.ok(html.includes('크레이지 집현동'));
  assert.strictEqual((await fetch(s.url + '/vendor/phaser.min.js')).status, 200);
  await stop(s, []);
});

test('6명 접속, 7번째 제한, 중복 닉네임/캐릭터 제한, 방장 위임, 인원별 모드', async () => {
  const s = await startServer();
  const cs = [];
  for (let i = 0; i < 6; i++) {
    const c = await client(s.url, i === 5 ? ['polling'] : ['websocket']); // 롱폴링 대체 연결도 확인
    const r = await emitAck(c, 'join', { nickname: '사원' + i });
    assert.ok(r.ok, JSON.stringify(r));
    cs.push(c);
  }
  const c7 = await client(s.url);
  assert.deepStrictEqual(await emitAck(c7, 'join', { nickname: '인턴' }), { ok: false, error: 'full' });
  c7.close();
  await sleep(100);
  const l = cs[0].lastLobby;
  assert.strictEqual(l.members.length, 6);
  assert.strictEqual(new Set(l.members.map(m => m.charId)).size, 6);
  assert.strictEqual(l.hostId, l.members[0].id);
  assert.deepStrictEqual(l.availableModes, ['solo', 'team33', 'team222']);
  assert.ok(l.members.every(m => m.ready === false), '최초 입장 시 맵 미선택 = 준비 중');

  cs[5].emit('leave'); await sleep(100);
  const c8 = await client(s.url);
  assert.deepStrictEqual(await emitAck(c8, 'join', { nickname: '사원0' }), { ok: false, error: 'dupNick' });
  cs[0].emit('lobby:char', { charId: cs[0].lastLobby.members[1].charId }); await sleep(100);
  assert.ok(cs[0].toasts.includes('dupChar'));
  assert.deepStrictEqual(cs[0].lastLobby.availableModes, ['solo']);
  const second = cs[0].lastLobby.members[1].id;
  cs[0].emit('leave'); await sleep(150);
  assert.strictEqual(cs[1].lastLobby.hostId, second);
  assert.ok(cs[1].toasts.includes('hostChanged'));
  await stop(s, [...cs, c8]);
});

test('비공개 맵 투표: 선택 즉시 준비 완료, 대체, 재클릭 취소, 다른 클라이언트에 투표 정보 미전송', async () => {
  const s = await startServer();
  const [a, b, c] = await joinN(s, ['방장', '대리', '과장']);
  b.lobbyLog = []; a.lobbyLog = []; c.lobbyLog = [];
  b.emit('lobby:vote', { mapId: 'dinner' }); await sleep(100);
  assert.strictEqual(b.lastLobby.myVote, 'dinner');
  assert.strictEqual(b.lastLobby.members.find(m => m.id === b.meId).ready, true, '선택 즉시 준비 완료');
  assert.strictEqual(a.lastLobby.members.find(m => m.id === b.meId).ready, true, '준비 상태 동기화');
  // 다른 클라이언트(방장 포함)가 받은 모든 데이터에 b의 투표 맵이 없어야 함
  for (const x of [a, c]) {
    for (const l of x.lobbyLog) {
      assert.strictEqual(l.myVote, null);
      assert.ok(!JSON.stringify(l).includes('dinner'), '투표 내용 비공개');
      for (const m of l.members) assert.deepStrictEqual(Object.keys(m).sort(), ['charId', 'connected', 'id', 'isHost', 'nick', 'ready', 'role', 'team']);
    }
  }
  b.emit('lobby:vote', { mapId: 'club' }); await sleep(80);
  assert.strictEqual(b.lastLobby.myVote, 'club', '다른 맵 선택 시 대체');
  b.emit('lobby:vote', { mapId: 'club' }); await sleep(80);
  assert.strictEqual(b.lastLobby.myVote, null, '재클릭 시 취소');
  assert.strictEqual(a.lastLobby.members.find(m => m.id === b.meId).ready, false, '취소 시 준비 중');
  // 캐릭터 변경해도 투표 유지
  b.emit('lobby:vote', { mapId: 'lunch' }); await sleep(60);
  const free = CONST.CHAR_IDS.find(id => !b.lastLobby.members.some(m => m.charId === id));
  b.emit('lobby:char', { charId: free }); await sleep(80);
  assert.strictEqual(b.lastLobby.myVote, 'lunch');
  assert.strictEqual(b.lastLobby.members.find(m => m.id === b.meId).charId, free);
  await stop(s, [a, b, c]);
});

test('전원 준비 없이 방장 시작, 최다 득표 맵 적용, 투표 마감, 대기실 복귀 시 초기화', async () => {
  const s = await startServer();
  const [a, b, c, d] = await joinN(s, ['가나', '다라', '마바', '사아']);
  b.emit('lobby:vote', { mapId: 'lunch' }); c.emit('lobby:vote', { mapId: 'lunch' }); d.emit('lobby:vote', { mapId: 'weekend' });
  await sleep(100);
  // 방장 미투표, 비방장의 시작 요청은 무시
  b.emit('lobby:start'); await sleep(100);
  assert.strictEqual(s.lobby.phase, 'lobby');
  const inits = [a, b, c, d].map(x => waitFor(x, 'game:init'));
  a.emit('lobby:start'); a.emit('lobby:start'); // 중복 시작 요청
  const got = await Promise.all(inits);
  assert.ok(got.every(g => g.mapId === 'lunch'), '모든 플레이어에게 동일 맵');
  assert.strictEqual(got[0].players.length, 4, '준비하지 않은 방장도 참가');
  assert.ok(!JSON.stringify(got[0]).includes('weekend'), '득표 정보 미공개');
  // 투표 마감 이후 변경 차단
  d.emit('lobby:vote', { mapId: 'club' }); await sleep(80);
  assert.strictEqual(s.lobby.member(d.meId).vote, 'weekend');
  assert.strictEqual(s.lobby.game.mapId, 'lunch');
  await waitFor(a, 'game:snap', x => x.ph === 'playing');
  // 종료 → 복귀 → 투표/준비 초기화
  const ret = waitFor(a, 'lobby:return', () => true, 4000);
  for (const id of [b.meId, c.meId, d.meId]) s.lobby.game.forfeit(id);
  await ret; await sleep(80);
  assert.ok(a.lastLobby.members.every(m => !m.ready));
  assert.strictEqual(b.lastLobby.myVote, null);
  await stop(s, [a, b, c, d]);
});

test('팀 인원 검증 후 시작 가능 / 불가능 시 안내, 강제 퇴장 후 모드 보정', async () => {
  const s = await startServer();
  const cs = await joinN(s, ['팀원0', '팀원1', '팀원2', '팀원3']);
  cs[0].emit('lobby:mode', { mode: 'team22' }); await sleep(100);
  const l = cs[0].lastLobby;
  const counts = {}; for (const m of l.members) counts[m.team] = (counts[m.team] || 0) + 1;
  assert.deepStrictEqual(counts, { A: 2, B: 2 });
  const other = l.members[1].team === 'A' ? 'B' : 'A';
  cs[1].emit('lobby:team', { team: other }); await sleep(80);
  assert.ok(cs[1].toasts.includes('teamMismatch'));
  // 강제 퇴장 → 3명 → 개인전으로 자동 변경
  const k = waitFor(cs[3], 'kicked');
  cs[0].emit('lobby:kick', { id: l.members[3].id });
  await k; await sleep(100);
  assert.strictEqual(cs[0].lastLobby.members.length, 3);
  assert.strictEqual(cs[0].lastLobby.mode, 'solo');
  const init = waitFor(cs[0], 'game:init');
  cs[0].emit('lobby:start');
  assert.strictEqual((await init).players.length, 3);
  await stop(s, cs);
});

test('경기 진행: 입력 반영, 서버 검증, 관전자, 재접속(토큰), 두 번째 경기 초기화', async () => {
  const s = await startServer();
  const a = await client(s.url), b = await client(s.url);
  await emitAck(a, 'join', { nickname: '방장님' });
  const rb = await emitAck(b, 'join', { nickname: '팀장님' });
  a.emit('lobby:vote', { mapId: 'club' });
  await sleep(80);
  const initP = waitFor(a, 'game:init');
  a.emit('lobby:start');
  const init = await initP;
  assert.strictEqual(init.mapId, 'club');
  assert.strictEqual(init.soloAI, false);
  assert.strictEqual(init.blocks.length, 13);
  const snap = await waitFor(a, 'game:snap', d => d.ph === 'playing');
  const meA = init.players.find(p => p.nick === '방장님').id;
  const startX = snap.p.find(p => p.id === meA).x;
  a.emit('input', { d: startX < 7 ? 4 : 3 });
  await sleep(300);
  a.emit('input', { d: 0 });
  const snap2 = await waitFor(a, 'game:snap');
  assert.notStrictEqual(snap2.p.find(p => p.id === meA).x, startX);
  a.emit('act', { type: 'place', power: 99 });
  await waitFor(a, 'game:ev', evs => evs.some(e => e.e === 'place'));
  assert.strictEqual(s.lobby.game.balloonAt.values().next().value.power, 1);
  // 다인 경기에서는 경기 종료(중단) 불가
  a.emit('game:abort'); await sleep(80);
  assert.ok(s.lobby.game);

  const c = await client(s.url);
  assert.strictEqual((await emitAck(c, 'join', { nickname: '관전러' })).role, 'spectator');
  await sleep(50);
  assert.ok(c.toasts.includes('spectateJoin'));

  b.close();
  await sleep(150);
  assert.strictEqual(s.lobby.game.byId.get(rb.id).connected, false);
  const thief = await client(s.url);
  assert.deepStrictEqual(await emitAck(thief, 'join', { nickname: '팀장님' }), { ok: false, error: 'dupNick' });
  assert.strictEqual((await emitAck(thief, 'resume', { token: 'wrong' })).ok, false);
  const b2 = await client(s.url);
  const initB = waitFor(b2, 'game:init');
  assert.ok((await emitAck(b2, 'resume', { token: rb.token })).ok);
  await initB;
  assert.strictEqual(s.lobby.game.byId.get(rb.id).connected, true);

  const endP = waitFor(a, 'game:end');
  s.lobby.game.forfeit(meA);
  const end = await endP;
  assert.deepStrictEqual(end.winnerIds, [rb.id]);
  await waitFor(a, 'lobby:return', () => true, 3000);
  await sleep(50);
  assert.ok(a.lastLobby.members.every(m => m.role === 'player' && !m.ready));

  const init2P = waitFor(a, 'game:init');
  a.emit('lobby:start');
  const init2 = await init2P;
  assert.strictEqual(init2.players.length, 3);
  const s2 = await waitFor(a, 'game:snap', d => d.ph === 'playing');
  assert.strictEqual(s2.b.length, 0, '이전 경기 물풍선 없음');
  assert.ok(s2.p.every(p => p.mb === 1 && p.pw === 1 && p.sp === 3), '능력치 초기화');
  await stop(s, [a, b2, c, thief]);
});

test('로딩 완료 확인: 응답 없는 클라이언트가 있어도 상한 시간 후 카운트다운 (무한 대기 방지)', async () => {
  const s = await startServer({ loadTimeoutMs: 400, revealMs: 0 });
  const a = await client(s.url);
  const silent = await client(s.url, ['websocket'], false);
  await emitAck(a, 'join', { nickname: '로딩A' });
  await emitAck(silent, 'join', { nickname: '로딩B' });
  await sleep(60);
  a.emit('lobby:start');
  await waitFor(a, 'game:init');
  await sleep(200);
  assert.strictEqual(s.lobby.game.phase, 'loading', '로딩 확인 대기');
  await sleep(350);
  assert.notStrictEqual(s.lobby.game.phase, 'loading', '상한 시간 후 진행');
  await stop(s, [a, silent]);
});

test('재접속 시간 초과 시 경기에서 탈락하고 슬롯 해제', async () => {
  const s = await startServer();
  const [a, b, c] = await joinN(s, ['가나다', '라마바', '사아자']);
  const initP = waitFor(a, 'game:init');
  a.emit('lobby:start');
  await initP;
  b.close();
  await sleep(900);
  assert.strictEqual(s.lobby.members.length, 2);
  assert.strictEqual(s.lobby.game.byId.get(b.meId).state, 'dead');
  await stop(s, [a, c]);
});

test('1인 플레이: AI 기본 3명, 1~5명 조절, 접속 인원 1명, 캐릭터 중복 없음, AI 이름, 맵 선정', async () => {
  const s = await startServer();
  const [a] = await joinN(s, ['혼자연습']);
  const l = a.lastLobby;
  assert.deepStrictEqual(l.availableModes, ['solo']);
  assert.strictEqual(l.botCount, 3);
  assert.strictEqual(l.members.length, 1, 'AI는 접속 인원에 미포함');
  a.emit('lobby:bots', { count: 9 }); await sleep(60);
  assert.strictEqual(a.lastLobby.botCount, 5);
  a.emit('lobby:bots', { count: 0 }); await sleep(60);
  assert.strictEqual(a.lastLobby.botCount, 1);
  a.emit('lobby:bots', { count: 3 });
  a.emit('lobby:vote', { mapId: 'dinner' });
  await sleep(60);
  const initP = waitFor(a, 'game:init');
  a.emit('lobby:start');
  const init = await initP;
  assert.strictEqual(init.mapId, 'dinner', '혼자 선택한 맵 선정');
  assert.strictEqual(init.soloAI, true);
  assert.strictEqual(init.players.length, 4);
  assert.deepStrictEqual(init.players.filter(p => p.isBot).map(p => p.nick), ['AI 1', 'AI 2', 'AI 3']);
  assert.strictEqual(new Set(init.players.map(p => p.charId)).size, 4, '캐릭터 중복 없음');
  // AI 이동 확인
  const s1 = await waitFor(a, 'game:snap', d => d.ph === 'playing');
  await sleep(1200);
  const s2 = await waitFor(a, 'game:snap');
  assert.ok(s2.p.filter(p => p.id.startsWith('bot')).some(p => { const o = s1.p.find(q => q.id === p.id); return o.x !== p.x || o.y !== p.y; }), 'AI 이동');
  // 사용자가 탈락해도 경기는 AI끼리 계속 (관전 가능)
  s.lobby.game.forfeit(a.meId);
  await sleep(100);
  assert.ok(s.lobby.game && s.lobby.game.phase === 'playing', '사용자 탈락 후 관전');
  // 경기 종료 버튼 → 정상 승리 처리 없이 대기실 복귀
  let ended = false; a.on('game:end', () => { ended = true; });
  const ab = waitFor(a, 'game:aborted');
  a.emit('game:abort');
  await ab; await sleep(80);
  assert.strictEqual(ended, false, '강제 종료는 결과 처리 안 함');
  assert.strictEqual(s.lobby.game, null);
  assert.strictEqual(s.lobby.loop, null);
  assert.strictEqual(s.lobby.bots.length, 0);
  assert.strictEqual(a.lastLobby.phase, 'lobby');
  await stop(s, [a]);
});

test('1인 → 2인 전환: AI 설정 미적용, AI 경기 중 입장 시 관전, 사용자 전원 이탈 시 AI 경기 즉시 종료', async () => {
  const s = await startServer({ graceMs: 5000 });
  const [a] = await joinN(s, ['솔로']);
  const initP = waitFor(a, 'game:init');
  a.emit('lobby:start');
  await initP;
  const b = await client(s.url);
  const rb = await emitAck(b, 'join', { nickname: '늦은사람' });
  assert.strictEqual(rb.role, 'spectator', 'AI 경기 중 입장 → 관전');
  assert.strictEqual(s.lobby.game.players.filter(p => p.isBot).length, 3, '진행 중 AI 유지');
  // 경기 종료 후 다음 경기는 실제 사용자끼리
  a.emit('game:abort');
  await waitFor(b, 'lobby:return');
  await sleep(80);
  assert.deepStrictEqual(b.lastLobby.availableModes, ['solo']);
  assert.strictEqual(b.lastLobby.members.length, 2);
  const i2 = waitFor(a, 'game:init');
  a.emit('lobby:start');
  const init2 = await i2;
  assert.strictEqual(init2.players.length, 2);
  assert.ok(init2.players.every(p => !p.isBot), '2인 이상이면 AI 미추가');
  assert.strictEqual(init2.soloAI, false);
  await stop(s, [a, b]);

  // 전원 이탈
  const s3 = await startServer({ graceMs: 5000 });
  const [x] = await joinN(s3, ['혼자']);
  const ip = waitFor(x, 'game:init'); x.emit('lobby:start'); await ip;
  await waitFor(x, 'game:snap', d => d.ph === 'playing');
  x.close();
  await sleep(150);
  assert.strictEqual(s3.lobby.game, null, 'AI 경기 즉시 종료');
  assert.strictEqual(s3.lobby.loop, null);
  await stop(s3, []);
});

test('채팅: 100자 제한, 빈도 제한, HTML 문자열 그대로 전달', async () => {
  const s = await startServer();
  const a = await client(s.url);
  await emitAck(a, 'join', { nickname: '수다쟁이' });
  const got = [];
  a.on('chat', m => { if (!m.sys) got.push(m); });
  a.emit('chat', { text: '<img src=x onerror=alert(1)>' + 'x'.repeat(200) });
  for (let i = 0; i < 10; i++) a.emit('chat', { text: 'spam' + i });
  await sleep(200);
  assert.ok(got[0].text.length <= 100);
  assert.ok(got[0].text.startsWith('<img'));
  assert.ok(got.length <= 4, '빈도 제한 ' + got.length);
  await stop(s, [a]);
});

test('이동형 구조물/보유 아이템 상태가 모든 클라이언트에 동일하게 동기화, 삭제된 선택 기능 무시', async () => {
  const s = await startServer();
  const [a, b] = await joinN(s, ['밀기왕', '구경꾼']);
  a.emit('lobby:vote', { mapId: 'weekend' }); await sleep(60);
  const initP = waitFor(a, 'game:init');
  a.emit('lobby:start');
  const init = await initP;
  assert.strictEqual(init.rideType, 'robovac'); assert.strictEqual(init.movableType, 'laundrybasket');
  assert.strictEqual(init.snap.mv.length, 3);
  await waitFor(a, 'game:snap', d => d.ph === 'playing');
  const g = s.lobby.game;
  // 서버에서 직접 구조물 이동 후 두 클라이언트 스냅샷 비교
  const p = g.byId.get(a.meId);
  for (const r of g.blocks) r.fill(null);
  p.x = 6; p.y = 3; g.byId.get(b.meId).x = 14; g.byId.get(b.meId).y = 12;
  a.emit('input', { d: 4 });
  const mv = await waitFor(a, 'game:ev', evs => evs.some(e => e.e === 'mmove'));
  a.emit('input', { d: 0 });
  const [sa, sb] = await Promise.all([waitFor(a, 'game:snap'), waitFor(b, 'game:snap')]);
  assert.ok(mv);
  assert.deepStrictEqual(sa.mv.slice().sort(), sb.mv.slice().sort());
  assert.ok(sa.mv.some(m => m[1] === 8 && m[2] === 3), '(7,3) → (8,3)');
  assert.ok('nd' in sa.p[0] && 'sh' in sa.p[0] && 'rd' in sa.p[0] && !('sl' in sa.p[0]));
  a.emit('act', { type: 'select', slot: 2 }); await sleep(60); // 제거된 기능: 무시
  await stop(s, [a, b]);
});
