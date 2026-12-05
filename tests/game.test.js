'use strict';
const test = require('node:test');
const assert = require('node:assert');
const CONFIG = require('../shared/config');
const CONST = require('../shared/constants');
const MAPS = require('../shared/maps');
const { Game } = require('../server/game');
const Items = require('../server/items');
const { Bot } = require('../server/bot');
const C_isSolid = require('../server/collision').isSolid;

const TICK = 1000 / CONFIG.TICK_RATE;

function mk(opts = {}) {
  const n = opts.n || 2;
  const participants = [];
  for (let i = 0; i < n; i++) {
    participants.push({ id: 'p' + i, nick: 'p' + i, charId: CONST.CHAR_IDS[i], team: opts.teams ? opts.teams[i] : null, isBot: opts.bots ? opts.bots[i] : false });
  }
  const g = new Game({ mapId: opts.map || 'office', mode: opts.mode || 'solo', participants, seed: opts.seed || 7, blockDensity: opts.density != null ? opts.density : 0 });
  if (opts.play !== false) runUntil(g, () => g.phase === 'playing');
  g.takeEvents();
  return g;
}
function ticks(g, n) { for (let i = 0; i < n; i++) g.tick(); }
function runUntil(g, cond, max = 20000) { for (let i = 0; i < max && !cond(); i++) g.tick(); }
function ms(g, t) { ticks(g, Math.ceil(t / TICK)); }
function place(g, id) { g.queueAction(id, { type: 'place' }); g.tick(); }
function at(g, id, x, y) { const p = g.byId.get(id); p.x = x; p.y = y; return p; }
function clearGrid(g) { for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) g.blocks[y][x] = null; }

test('맵 레이아웃은 15x13이며 시작 안전 공간에 고정 장애물이 없다', () => {
  for (const id of CONST.MAP_IDS) {
    const m = MAPS.parse(id);
    assert.strictEqual(m.W, 15); assert.strictEqual(m.H, 13);
    for (const [sx, sy] of CONST.START_POSITIONS) {
      for (const [x, y] of MAPS.safeCells(sx, sy, 15, 13)) assert.ok(!m.walls[y][x], `${id} ${x},${y}`);
    }
  }
});

test('모든 빈칸이 서로 연결되어 있고 무작위 장애물이 시작 공간을 막지 않는다 (시드 200개)', () => {
  for (const id of CONST.MAP_IDS) {
    const m = MAPS.parse(id);
    // 고정 장애물만 고려한 연결성
    const seen = new Set(['0,0']); const q = [[0, 0]];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= 15 || ny >= 13 || m.walls[ny][nx] || seen.has(nx + ',' + ny)) continue; seen.add(nx + ',' + ny); q.push([nx, ny]); } }
    let open = 0; for (let y = 0; y < 13; y++) for (let x = 0; x < 15; x++) if (!m.walls[y][x]) open++;
    assert.strictEqual(seen.size, open, id + ' 연결성');
    for (let seed = 1; seed <= 200; seed++) {
      const g = new Game({ mapId: id, mode: 'solo', participants: [{ id: 'a', nick: 'a', charId: 'M01' }, { id: 'b', nick: 'b', charId: 'F01' }], seed });
      for (const [sx, sy] of CONST.START_POSITIONS) {
        const safe = MAPS.safeCells(sx, sy, 15, 13);
        assert.ok(safe.length >= 4);
        for (const [x, y] of safe) assert.strictEqual(g.blocks[y][x], null);
        // 시작 지점 + 최소 3칸 이상 이동 공간
        assert.ok(safe.length - 1 >= 3);
      }
    }
  }
});

test('카운트다운 중에는 이동과 공격이 금지된다', () => {
  const g = mk({ play: false });
  g.setInput('p0', 4);
  g.queueAction('p0', { type: 'place' });
  ticks(g, 30);
  assert.strictEqual(g.phase, 'countdown');
  assert.strictEqual(g.byId.get('p0').x, 0);
  assert.strictEqual(g.balloonAt.size, 0);
});

test('캐릭터 이동, 벽 충돌 및 맵 외부 이동 방지', () => {
  const g = mk();
  const p = g.byId.get('p0');
  g.setInput('p0', 3); ms(g, 1000);
  assert.ok(p.x >= -0.2 - 1e-9 && Math.round(p.x) === 0, '왼쪽 경계');
  g.setInput('p0', 1); ms(g, 1000);
  assert.ok(Math.round(p.y) === 0 && p.y >= -0.2 - 1e-9, '위쪽 경계');
  // 고정 장애물: 사무실 (2,1)은 책상 → (2,0)에서 아래로 이동 불가
  at(g, 'p0', 2, 0); g.setInput('p0', 2); ms(g, 1000);
  assert.ok(Math.round(p.y) === 0, '책상 충돌');
  // 속도: 초당 3칸
  at(g, 'p0', 7, 3); g.setInput('p0', 4); ms(g, 500);
  assert.ok(Math.abs(p.x - 8.5) < 0.15, '이동속도 ' + p.x);
  g.setInput('p0', 0);
});

test('좁은 통로에서 코너 보정이 동작한다', () => {
  const g = mk();
  const p = at(g, 'p0', 0.25, 0); // (0,0)에서 오른쪽으로 살짝 치우침
  // (0,1)은 열려 있고 (1,1)은 '.' (밀도 0이라 빈칸)
  g.setInput('p0', 2); ms(g, 600);
  assert.ok(p.y > 0.5, '아래로 진입');
  assert.ok(Math.abs(p.x - Math.round(p.x)) < 0.01, '격자 정렬');
});

test('물풍선 최대 설치 수와 동일 칸 중복 설치 방지', () => {
  const g = mk();
  at(g, 'p0', 7, 3);
  place(g, 'p0'); place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 1);
  g.byId.get('p0').maxBalloons = 2;
  place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 1, '같은 칸');
  at(g, 'p0', 8, 3); place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 2);
  at(g, 'p0', 9, 3); place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 2, '최대 2개');
});

test('설치 후 빠져나올 수 있고, 빠져나온 뒤에는 재진입할 수 없다', () => {
  const g = mk();
  const p = at(g, 'p0', 7, 3);
  place(g, 'p0');
  g.setInput('p0', 4); ms(g, 400);
  assert.ok(p.x > 7.8, '빠져나옴');
  g.setInput('p0', 3); ms(g, 600);
  assert.ok(p.x >= 7.8 - 1e-9 && p.x < 8.5, '재진입 차단 ' + p.x);
});

test('십자형 폭발, 고정 장애물 차단, 파괴 장애물 제거', () => {
  const g = mk();
  const p = g.byId.get('p0'); p.power = 3;
  at(g, 'p1', 14, 12);
  // 사무실 (3,3)~(4,3) 책상, (5,3) 빈칸. (6,3)에 장애물
  g.blocks[3][6] = 0; g.blocks[3][7] = 0;
  at(g, 'p0', 5, 3); place(g, 'p0');
  at(g, 'p0', 14, 0);
  ms(g, CONFIG.FUSE_MS + 50);
  const boom = g.takeEvents().find(e => e.e === 'boom');
  assert.ok(boom);
  const cells = boom.cells.map(c => c.join(','));
  assert.ok(cells.includes('5,3'));
  assert.ok(!cells.includes('4,3'), '책상에서 차단');
  assert.ok(cells.includes('6,3'), '파괴 장애물 칸 포함');
  assert.ok(!cells.includes('7,3'), '파괴 장애물 칸에서 종료');
  assert.ok(cells.includes('5,2') && cells.includes('5,1') === false, '(5,1) 캐비닛 차단');
  assert.strictEqual(g.blocks[3][6], null);
  assert.strictEqual(g.blocks[3][7], 0);
});

test('연쇄 폭발은 중복 없이 처리되고, 동시 폭발 결과는 순서와 무관하다', () => {
  const g = mk();
  at(g, 'p1', 14, 12);
  const p = g.byId.get('p0'); p.maxBalloons = 5; p.power = 2;
  at(g, 'p0', 7, 3); place(g, 'p0');
  ms(g, 1000);
  at(g, 'p0', 9, 3); place(g, 'p0');
  at(g, 'p0', 11, 3 + 0); // (11,3) 책상 → 설치 불가 위치이므로 이동
  at(g, 'p0', 0, 12);
  // 첫 폭발에서 (9,3)이 연쇄 폭발해야 함
  ms(g, 2100);
  const booms = g.takeEvents().filter(e => e.e === 'boom');
  assert.strictEqual(booms.length, 2);
  assert.strictEqual(new Set(booms.map(b => b.id)).size, 2);
  assert.strictEqual(g.balloonAt.size, 0);

  // 동시 폭발: 두 물풍선 사이의 파괴 장애물 하나는 한 번만 파괴되고 양쪽 모두 그 칸에서 멈춘다
  const g2 = mk();
  at(g2, 'p1', 14, 12);
  g2.byId.get('p0').maxBalloons = 2; g2.byId.get('p0').power = 3;
  g2.blocks[7][6] = 1;
  at(g2, 'p0', 5, 7); place(g2, 'p0');
  at(g2, 'p0', 8, 7); place(g2, 'p0');
  at(g2, 'p0', 0, 12);
  const [b1, b2] = [...g2.balloonAt.values()];
  b2.explodeAt = b1.explodeAt;
  ms(g2, CONFIG.FUSE_MS);
  const ev = g2.takeEvents();
  const blockEvents = ev.filter(e => e.e === 'block');
  assert.strictEqual(blockEvents.length, 1);
  const bs = ev.filter(e => e.e === 'boom');
  const c1 = bs.find(b => b.x === 5).cells.map(c => c.join(','));
  const c2 = bs.find(b => b.x === 8).cells.map(c => c.join(','));
  assert.ok(c1.includes('6,7') && !c1.includes('7,7'));
});

test('피격 시 감금, 재피격 시 감금시간 유지, 6초 후 자동 탈락', () => {
  const g = mk({ n: 3 });
  at(g, 'p1', 14, 12); at(g, 'p2', 14, 0);
  const p = at(g, 'p0', 7, 3);
  place(g, 'p0');
  ms(g, CONFIG.FUSE_MS + 50);
  assert.strictEqual(p.state, 'trapped');
  const end = p.trapEnd;
  p.x = 7; p.y = 3;
  g.byId.get('p0').state = 'trapped';
  // 다시 물줄기
  g.balloonAt.set(3 * 15 + 7, { id: 999, x: 7, y: 3, owner: 'p1', power: 1, explodeAt: g.now + TICK, passers: new Set(['p0']) });
  ms(g, 200);
  assert.strictEqual(p.trapEnd, end, '감금시간 초기화 금지');
  ms(g, CONFIG.TRAP_MS);
  assert.strictEqual(p.state, 'dead');
});

test('감금 중 이동속도는 20%이고 물풍선 설치 불가', () => {
  const g = mk();
  at(g, 'p1', 14, 12);
  const p = at(g, 'p0', 7, 3);
  p.state = 'trapped'; p.trapEnd = g.now + 6000;
  g.setInput('p0', 4); ms(g, 1000);
  assert.ok(Math.abs(p.x - 7.6) < 0.1, 'speed ' + p.x);
  place(g, 'p0');
  assert.strictEqual(g.balloonAt.size, 0);
});

test('상대방 접촉 시 즉시 탈락, 아군 접촉 시 구출 + 무적, 동시 발생 시 구출 우선', () => {
  const g = mk({ n: 2 });
  const a = at(g, 'p0', 7, 3); a.state = 'trapped'; a.trapEnd = g.now + 6000;
  at(g, 'p1', 7.3, 3);
  g.tick();
  assert.strictEqual(a.state, 'dead');
  assert.strictEqual(g.byId.get('p1').kills, 1);

  const t = mk({ n: 3, mode: 'team22', teams: ['A', 'A', 'B'] });
  const v = at(t, 'p0', 7, 3); v.state = 'trapped'; v.trapEnd = t.now + 6000;
  at(t, 'p1', 7.2, 3); at(t, 'p2', 6.8, 3);
  t.tick();
  assert.strictEqual(v.state, 'alive', '구출 우선');
  assert.ok(v.invUntil > t.now);
  assert.strictEqual(t.byId.get('p1').rescues, 1);
});

test('감금된 플레이어는 다른 감금 플레이어를 탈락시키거나 구출할 수 없다', () => {
  const g = mk({ n: 3 });
  at(g, 'p2', 14, 12);
  const a = at(g, 'p0', 7, 3); a.state = 'trapped'; a.trapEnd = g.now + 6000;
  const b = at(g, 'p1', 7.2, 3); b.state = 'trapped'; b.trapEnd = g.now + 6000;
  g.tick();
  assert.strictEqual(a.state, 'trapped'); assert.strictEqual(b.state, 'trapped');
});

test('무적 상태에서는 안전모가 소모되지 않고, 안전모는 피격 1회를 방어한다', () => {
  const g = mk();
  at(g, 'p1', 14, 12);
  const p = at(g, 'p0', 7, 3);
  p.helmet = true; p.invUntil = g.now + 10000;
  place(g, 'p0'); ms(g, CONFIG.FUSE_MS + 100);
  assert.strictEqual(p.state, 'alive'); assert.strictEqual(p.helmet, true);
  p.invUntil = 0;
  place(g, 'p0'); ms(g, CONFIG.FUSE_MS + 100);
  assert.strictEqual(p.state, 'alive'); assert.strictEqual(p.helmet, false);
  place(g, 'p0'); ms(g, CONFIG.FUSE_MS + 100);
  assert.strictEqual(p.state, 'trapped');
});

test('기존 필드 아이템은 물줄기에 닿으면 파괴된다', () => {
  const g = mk();
  at(g, 'p1', 14, 12);
  Items.spawnItem(g, 8, 3, 'coffee');
  at(g, 'p0', 7, 3); place(g, 'p0'); at(g, 'p0', 0, 12);
  ms(g, CONFIG.FUSE_MS + 50);
  assert.strictEqual(g.items.size, 0);
});

test('개인전 승리 / 무승부 / 제한시간 판정', () => {
  const g = mk({ n: 2 });
  g.eliminate(g.byId.get('p1'), null, 'test'); g.checkEnd();
  assert.strictEqual(g.phase, 'ended');
  assert.strictEqual(g.result.outcome, 'win');
  assert.deepStrictEqual(g.result.winnerIds, ['p0']);

  const d = mk({ n: 2 });
  d.eliminate(d.byId.get('p0'), null, 'x'); d.eliminate(d.byId.get('p1'), null, 'x'); d.checkEnd();
  assert.strictEqual(d.result.outcome, 'draw', '동시 탈락');
  assert.strictEqual(d.result.players[0].rank, 1); assert.strictEqual(d.result.players[1].rank, 1);

  const t = mk({ n: 3 });
  at(t, 'p0', 6, 4); at(t, 'p1', 8, 6); at(t, 'p2', 6, 8);
  t.now = t.matchEnd - TICK;
  t.tick();
  assert.strictEqual(t.result.outcome, 'draw', '시간 종료 복수 생존');
});

test('감금 상태도 생존자로 계산된다', () => {
  const g = mk({ n: 2 });
  const a = g.byId.get('p0'); a.state = 'trapped'; a.trapEnd = g.now + 6000;
  at(g, 'p1', 14, 12);
  g.tick();
  assert.strictEqual(g.phase, 'playing');
});

test('팀전 승패: 마지막 팀 승리, 시간 종료 시 생존자 많은 팀 승리, 동수 무승부', () => {
  const g = mk({ n: 4, mode: 'team22', teams: ['A', 'B', 'A', 'B'] });
  g.eliminate(g.byId.get('p1'), null, 'x'); g.checkEnd();
  assert.strictEqual(g.phase, 'playing');
  g.eliminate(g.byId.get('p3'), null, 'x'); g.checkEnd();
  assert.strictEqual(g.result.outcome, 'win'); assert.strictEqual(g.result.winnerTeam, 'A');

  const t = mk({ n: 4, mode: 'team22', teams: ['A', 'B', 'A', 'B'] });
  t.eliminate(t.byId.get('p1'), null, 'x');
  at(t, 'p0', 6, 4); at(t, 'p2', 8, 4); at(t, 'p3', 7, 4);
  t.now = t.matchEnd - TICK;
  t.tick();
  assert.strictEqual(t.result.outcome, 'win'); assert.strictEqual(t.result.winnerTeam, 'A');

  const d = mk({ n: 4, mode: 'team22', teams: ['A', 'B', 'A', 'B'] });
  at(d, 'p0', 6, 4); at(d, 'p1', 8, 4); at(d, 'p2', 6, 6); at(d, 'p3', 8, 6);
  d.now = d.matchEnd - TICK;
  d.tick();
  assert.strictEqual(d.result.outcome, 'draw');

  const s = mk({ n: 6, mode: 'team222', teams: ['A', 'A', 'B', 'B', 'C', 'C'] });
  for (const id of ['p2', 'p3', 'p4']) s.eliminate(s.byId.get(id), null, 'x');
  s.checkEnd(); assert.strictEqual(s.phase, 'playing');
  s.eliminate(s.byId.get('p5'), null, 'x'); s.checkEnd();
  assert.strictEqual(s.result.winnerTeam, 'A');
});

test('위험 구역: 외곽부터 4단계, 2초 전 경고, 감금/무적 무관 즉시 탈락', () => {
  const g = mk({ n: 2 });
  const p = at(g, 'p0', 0, 0); p.invUntil = 1e12; p.helmet = true;
  at(g, 'p1', 7, 6);
  g.now = g.matchEnd - 22100;
  g.tick(); assert.strictEqual(g.dangerWarn, 0);
  ms(g, 200); assert.strictEqual(g.dangerWarn, 1); assert.strictEqual(g.dangerLevel, 0);
  ms(g, 2000);
  assert.strictEqual(g.dangerLevel, 1);
  assert.strictEqual(p.state, 'dead');
  assert.strictEqual(g.result.outcome, 'win');
  const h = mk({ n: 3 }); at(h, 'p0', 7, 6); at(h, 'p1', 3, 3); at(h, 'p2', 8, 6);
  h.now = h.matchEnd - 5000 - TICK; h.tick();
  assert.strictEqual(h.dangerLevel, 4);
  assert.strictEqual(h.byId.get('p1').state, 'dead', 'ring 3');
  assert.notStrictEqual(h.byId.get('p0').state, 'dead');
});

test('경기 종료 후에는 이동/설치/기믹이 진행되지 않는다', () => {
  const g = mk({ n: 2 });
  g.eliminate(g.byId.get('p1'), null, 'x'); g.checkEnd();
  const p = g.byId.get('p0'); const x = p.x; const now = g.now;
  g.setInput('p0', 4); g.queueAction('p0', { type: 'place' }); ticks(g, 30);
  assert.strictEqual(p.x, x); assert.strictEqual(g.now, now); assert.strictEqual(g.balloonAt.size, 0);
});

test('AI: 경기를 진행하며 예외 없이 동작하고, 위험 구역 이전에 자폭하지 않는 편이다', () => {
  let ended = 0;
  for (let seed = 1; seed <= 6; seed++) {
    for (const map of CONST.MAP_IDS) {
      const participants = [0, 1, 2, 3].map(i => ({ id: 'b' + i, nick: 'b' + i, charId: CONST.CHAR_IDS[i], isBot: true }));
      const g = new Game({ mapId: map, mode: 'solo', participants, seed });
      const bots = participants.map(p => new Bot(p.id));
      let n = 0;
      while (g.phase !== 'ended' && n++ < 200 * 30) { for (const b of bots) b.update(g); g.tick(); }
      assert.strictEqual(g.phase, 'ended');
      ended++;
      // 장애물이 일부라도 파괴되었는지 (AI가 실제로 플레이)
      let blocks = 0; for (const row of g.blocks) for (const c of row) if (c !== null) blocks++;
      assert.ok(blocks < g.map.candidates.length * CONFIG.BLOCK_DENSITY, 'AI 장애물 파괴');
    }
  }
  assert.strictEqual(ended, CONST.MAP_IDS.length * 6);
});

test('팀전 시작 위치는 팀이 교차 배치된다', () => {
  const g = new Game({ mapId: 'office', mode: 'team22', seed: 1, participants: [
    { id: 'a', nick: 'a', charId: 'M01', team: 'A' }, { id: 'b', nick: 'b', charId: 'M02', team: 'A' },
    { id: 'c', nick: 'c', charId: 'M03', team: 'B' }, { id: 'd', nick: 'd', charId: 'F01', team: 'B' }] });
  const pos = g.players.map(p => p.sx + ',' + p.sy);
  assert.strictEqual(new Set(pos).size, 4);
  const a = g.byId.get('a'), b = g.byId.get('b');
  assert.ok(!(a.sx === b.sx && a.sy === b.sy));
});

test('집현동 화분: 전체 장애물의 약 5%, 파괴 가능 장애물 규칙 재사용', () => {
  const m = MAPS.parse('office');
  const plantIdx = ['monstera', 'stuki', 'ficus'].map(t => m.blockTypes.indexOf(t));
  assert.ok(plantIdx.every(i => i >= 0));
  let plants = 0, total = 0;
  const fixedCells = m.walls.flat().filter(Boolean).length;
  for (let seed = 1; seed <= 100; seed++) {
    const g = new Game({ mapId: 'office', mode: 'solo', seed, participants: [{ id: 'a', nick: 'a', charId: 'M01' }, { id: 'b', nick: 'b', charId: 'F01' }] });
    for (const row of g.blocks) for (const c of row) if (c !== null) { total++; if (plantIdx.includes(c)) plants++; }
    total += fixedCells;
  }
  const ratio = plants / total;
  assert.ok(ratio > 0.03 && ratio < 0.07, '화분 비율 ' + ratio.toFixed(3));
  // 화분도 물줄기에 파괴된다
  const g = mk({ map: 'office' });
  at(g, 'p1', 14, 12);
  g.blocks[3][6] = plantIdx[0];
  at(g, 'p0', 5, 3); place(g, 'p0'); at(g, 'p0', 0, 12);
  ms(g, CONFIG.FUSE_MS + 50);
  assert.strictEqual(g.blocks[3][6], null);
});

test('loading 단계에서는 시간이 흐르지 않고, beginCountdown 후 3초 카운트다운', () => {
  const g = new Game({ mapId: 'lunch', mode: 'solo', seed: 3, startPhase: 'loading', participants: [{ id: 'a', nick: 'a', charId: 'M01' }, { id: 'b', nick: 'b', charId: 'F01' }] });
  ticks(g, 100);
  assert.strictEqual(g.phase, 'loading'); assert.strictEqual(g.now, 0);
  assert.strictEqual(g.timeLeft(), CONFIG.MATCH_MS);
  g.beginCountdown();
  ms(g, CONFIG.COUNTDOWN_MS - 100); assert.strictEqual(g.phase, 'countdown');
  ms(g, 200); assert.strictEqual(g.phase, 'playing');
  assert.ok(Math.abs(g.timeLeft() - (CONFIG.MATCH_MS - 100)) < 100);
});

test('최다 득표 맵 결정: 최다/동률 무작위/랜덤/무투표/1인', () => {
  const { decideMap } = require('../server/lobby');
  assert.strictEqual(decideMap(['office', 'office', 'office', 'lunch', 'weekend']), 'office');
  const tie = new Set(); for (let i = 0; i < 200; i++) tie.add(decideMap(['office', 'office', 'dinner', 'dinner']));
  assert.deepStrictEqual([...tie].sort(), ['dinner', 'office']);
  const rnd = new Set(); for (let i = 0; i < 400; i++) rnd.add(decideMap(['office', 'club', 'random', 'random', 'random']));
  assert.deepStrictEqual([...rnd].sort(), [...CONST.MAP_IDS].sort(), '랜덤 → 실제 맵 5종');
  const none = new Set(); for (let i = 0; i < 400; i++) none.add(decideMap([null, null]));
  assert.deepStrictEqual([...none].sort(), [...CONST.MAP_IDS].sort());
  assert.strictEqual(decideMap([null, 'lunch']), 'lunch', '미투표 제외');
  assert.strictEqual(decideMap(['dinner']), 'dinner', '1인');
  assert.ok(CONST.MAP_IDS.includes(decideMap(['random'])));
  assert.ok(!decideMap(['random']).includes('random'));
});


// ===================== v4: 아이템 7종 / 탈것 / 실내화 / 이동형 구조물 / 후반전 기믹 =====================
function freeMap(g) { clearGrid(g); g.movables.clear(); }

test('아이템 7종만 등장, 확률 24/24/20/10/7/7/8 = 100%, 삭제 아이템 없음', () => {
  const w = CONFIG.ITEM_WEIGHTS;
  assert.deepStrictEqual(Object.keys(w).sort(), ['balloon', 'coffee', 'helmet', 'needle', 'ride', 'shoes', 'water']);
  assert.strictEqual(Object.values(w).reduce((a, b) => a + b, 0), 100);
  for (const gone of ['glove', 'energy', 'leave']) { assert.ok(!(gone in w)); assert.ok(!(gone in CONST.ITEMS)); }
  let s = 1; const rng = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const c = {}; for (let i = 0; i < 40000; i++) { const t = Items.rollItem(rng); c[t] = (c[t] || 0) + 1; }
  assert.ok(Math.abs(c.ride / 40000 - 0.08) < 0.01 && Math.abs(c.needle / 40000 - 0.10) < 0.01);
  assert.strictEqual(CONFIG.ITEM_DROP_CHANCE, 0.5);
});

test('아이템 생성(물줄기 소멸 후), 즉시 적용, 중복 획득 방지, 최대치, 필드 30초', () => {
  const g = mk(); at(g, 'p1', 14, 12);
  g.rng = () => 0;
  g.blocks[3][6] = 0;
  at(g, 'p0', 5, 3); place(g, 'p0'); at(g, 'p0', 0, 12);
  ms(g, CONFIG.FUSE_MS);
  assert.strictEqual(g.items.size, 0);
  ms(g, CONFIG.FLAME_MS + 100);
  assert.strictEqual(g.items.size, 1);
  at(g, 'p0', 6, 3); at(g, 'p1', 6, 3); g.tick();
  assert.strictEqual(g.byId.get('p0').maxBalloons + g.byId.get('p1').maxBalloons, 3);
  const p = g.byId.get('p0'); p.power = CONFIG.POWER_MAX;
  Items.spawnItem(g, 9, 6, 'water'); at(g, 'p0', 9, 6); at(g, 'p1', 14, 12); g.tick();
  assert.strictEqual(p.power, CONFIG.POWER_MAX); assert.strictEqual(g.items.size, 1);
  Items.spawnItem(g, 8, 6, 'needle'); at(g, 'p0', 8, 6); g.tick();
  assert.strictEqual(p.needles, 1, '압정 보유 수량');
  ms(g, CONFIG.ITEM_FIELD_MS + 100); assert.strictEqual(g.items.size, 0);
});

test('압정: 감금 중 Shift(use)로 탈출 + 1.5초 무적, 정상 상태에서는 소모되지 않음', () => {
  const g = mk(); at(g, 'p1', 14, 12);
  const p = at(g, 'p0', 7, 3); p.needles = 2;
  g.queueAction('p0', { type: 'use' }); g.tick();
  assert.strictEqual(p.needles, 2);
  p.state = 'trapped'; p.trapEnd = g.now + 6000;
  g.queueAction('p0', { type: 'use' }); g.tick();
  assert.strictEqual(p.state, 'alive'); assert.strictEqual(p.needles, 1);
  assert.ok(p.invUntil - g.now > 1300);
});

test('실내화: 설치 순간/물풍선 위에서는 미발동, 벗어났다 돌아오면 자동 걷어차기, 타이머 유지, 1개 소모', () => {
  const g = mk(); freeMap(g); at(g, 'p1', 14, 12);
  const p = at(g, 'p0', 3, 7); p.shoes = 2;
  place(g, 'p0');
  const b = [...g.balloonAt.values()][0]; const fuse = b.explodeAt;
  g.setInput('p0', 4); ms(g, 600); // 오른쪽으로 벗어남 (물풍선 위 → 통과 권한, 발동 안 함)
  assert.strictEqual(p.shoes, 2); assert.strictEqual(b.x, 3);
  g.setInput('p0', 3); ms(g, 500); // 다시 물풍선 쪽으로 → 왼쪽으로 걷어차기
  assert.strictEqual(p.shoes, 1, '1개 소모');
  assert.strictEqual(b.x, 0, '벽 직전까지 이동'); assert.strictEqual(b.explodeAt, fuse, '폭발 시간 유지');
  g.setInput('p0', 0);
});

test('실내화: 옆을 지나갈 때 미발동, 이동 공간이 없으면 미소모, 다른 플레이어 물풍선도 걷어참', () => {
  const g = mk(); freeMap(g); at(g, 'p1', 14, 12);
  const p = at(g, 'p0', 5, 7); p.shoes = 3;
  g.balloonAt.set(6 * 15 + 6, { id: 900, x: 6, y: 6, owner: 'p1', power: 1, explodeAt: g.now + 2900, passers: new Set() });
  g.setInput('p0', 4); ms(g, 600); g.setInput('p0', 0); // (6,7)을 지나감, 물풍선은 위쪽 칸
  assert.strictEqual(p.shoes, 3); assert.strictEqual(g.balloonAt.get(6 * 15 + 6).x, 6);
  at(g, 'p0', 6, 7); g.setInput('p0', 1); ms(g, 300); g.setInput('p0', 0); // 위로 → 남의 물풍선 걷어차기
  assert.strictEqual(p.shoes, 2);
  // 앞이 막힌 경우
  const g2 = mk(); freeMap(g2); at(g2, 'p1', 14, 12);
  const q = at(g2, 'p0', 1, 0); q.shoes = 1;
  g2.balloonAt.set(0, { id: 901, x: 0, y: 0, owner: 'p1', power: 1, explodeAt: g2.now + 2900, passers: new Set() });
  g2.setInput('p0', 3); ms(g2, 400);
  assert.strictEqual(q.shoes, 1, '실패 시 미소모');
});

test('탈것: 맵별 전용 종류, 즉시 탑승, 속도 30%(상한과 별도, 중첩 없음), 1회 방어 + 1.5초 무적, 안전모 동시 소모 없음', () => {
  for (const id of CONST.MAP_IDS) assert.strictEqual(new Game({ mapId: id, mode: 'solo', seed: 1, participants: [{ id: 'a', nick: 'a', charId: 'M01' }, { id: 'b', nick: 'b', charId: 'F01' }] }).rideType, CONST.RIDES[id]);
  assert.strictEqual(CONST.RIDES.dinner, 'sojubox');
  const g = mk({ map: 'dinner' }); freeMap(g); at(g, 'p1', 14, 12);
  const p = at(g, 'p0', 7, 6); p.speed = CONFIG.SPEED_MAX; p.helmet = true;
  Items.spawnItem(g, 7, 6, 'ride'); g.tick();
  assert.strictEqual(p.ride, true);
  assert.ok(Math.abs(g.speedOf(p) - CONFIG.SPEED_MAX * 1.3) < 1e-9, '최대 속도에도 30% 추가');
  Items.spawnItem(g, 7, 6, 'ride'); g.tick();
  assert.ok(Math.abs(g.speedOf(p) - CONFIG.SPEED_MAX * 1.3) < 1e-9, '중첩 없음(교체)');
  place(g, 'p0'); assert.strictEqual(g.balloonAt.size, 1, '탑승 중 설치 가능');
  ms(g, CONFIG.FUSE_MS + 100);
  assert.strictEqual(p.state, 'alive'); assert.strictEqual(p.ride, false); assert.strictEqual(p.helmet, true, '같은 폭발에서 안전모 미소모');
  assert.ok(Math.abs(g.speedOf(p) - CONFIG.SPEED_MAX) < 1e-9, '하차 후 속도 복귀');
});

test('탈것/안전모는 위험 구역 탈락을 막지 못한다', () => {
  const g = mk({ n: 2 });
  const p = at(g, 'p0', 0, 0); p.ride = true; p.helmet = true;
  at(g, 'p1', 7, 6);
  g.now = g.matchEnd - 20000 - TICK; g.tick();
  assert.strictEqual(p.state, 'dead');
});

test('이동형 구조물: 맵마다 3개, 시작 안전 공간 밖, 밀기(접촉 지연+0.4초 간격), 이동 후 진입 가능', () => {
  for (const id of CONST.MAP_IDS) {
    const m = MAPS.parse(id);
    assert.strictEqual(m.movables.length, 3, id);
    for (const [sx, sy] of CONST.START_POSITIONS) for (const [x, y] of MAPS.safeCells(sx, sy, 15, 13)) assert.ok(!m.movables.some(([mx, my]) => mx === x && my === y));
  }
  const g = mk({ map: 'office' }); clearGrid(g); at(g, 'p1', 14, 12);
  // 사무실 (7,4)의 구조물을 아래에서 위로 밀기: (7,5)는 파티션이라 옆에서 민다 → (6,4)에서 오른쪽으로
  const mv = g.movables.get(4 * 15 + 7); assert.ok(mv);
  const p = at(g, 'p0', 6, 4);
  g.setInput('p0', 4);
  ms(g, 150); assert.strictEqual(mv.x, 7, '접촉 직후에는 아직');
  ms(g, 200); assert.strictEqual(mv.x, 8, '한 칸 이동');
  ms(g, 250); assert.ok(p.x > 6.5, '빈 칸으로 진입');
  ms(g, 300); assert.strictEqual(mv.x, 8, '(9,4) 캐비닛에 막힘 → 연쇄 밀기/이동 없음');
  g.setInput('p0', 0);
});

test('이동형 구조물: 캐릭터/물풍선/아이템/다른 구조물/위험 구역으로 밀 수 없음, 물줄기 차단·파괴 불가', () => {
  const g = mk({ map: 'lunch' }); clearGrid(g);
  const mv = g.movables.get(4 * 15 + 4); assert.ok(mv);
  // (4,4) 구조물을 오른쪽 (5,4)로: 그 칸에 다른 캐릭터
  at(g, 'p1', 5, 4);
  const p = at(g, 'p0', 3, 4); g.setInput('p0', 4); ms(g, 700);
  assert.strictEqual(mv.x, 4, '캐릭터가 있는 칸 불가');
  at(g, 'p1', 14, 12);
  Items.spawnItem(g, 5, 4, 'coffee'); ms(g, 700);
  assert.strictEqual(mv.x, 4, '아이템이 있는 칸 불가');
  g.items.clear();
  g.balloonAt.set(4 * 15 + 5, { id: 950, x: 5, y: 4, owner: 'p1', power: 1, explodeAt: g.now + 99999, passers: new Set() });
  ms(g, 700); assert.strictEqual(mv.x, 4, '물풍선 칸 불가');
  g.balloonAt.clear();
  ms(g, 450); assert.strictEqual(mv.x, 5, '빈 칸이면 이동');
  g.setInput('p0', 0);
  // 물줄기 차단 + 파괴 불가
  at(g, 'p0', 7, 4); g.byId.get('p0').power = 4; place(g, 'p0'); at(g, 'p0', 14, 0);
  g.blocks[4][3] = 0;
  ms(g, CONFIG.FUSE_MS + 50);
  const boom = g.takeEvents().find(e => e.e === 'boom');
  const cells = boom.cells.map(c => c.join(','));
  assert.ok(cells.includes('6,4') && !cells.includes('5,4') && !cells.includes('4,4'), '구조물에서 차단');
  assert.ok(g.movables.get(4 * 15 + 5), '파괴되지 않음');
  assert.strictEqual(g.blocks[4][3], 0, '구조물 뒤 장애물 보호');
  // 위험 구역
  const d = mk({ map: 'club' }); clearGrid(d); d.movables.clear();
  d.movables.set(1 * 15 + 2, { id: 777, x: 2, y: 1, lastMove: -1 });
  d.dangerLevel = 1; // ring 0 활성
  at(d, 'p1', 7, 6);
  const q = at(d, 'p0', 2, 2); q.state = 'alive'; d.setInput('p0', 1);
  d.now = 0; // 위험 구역 갱신 없이 판정만
  for (let i = 0; i < 25; i++) { d.movePlayer(q); d.now += TICK; }
  assert.strictEqual(d.movables.get(1 * 15 + 2).y, 1, '위험 구역 안으로 밀 수 없음');
});

test('이동형 구조물: 두 플레이어가 같은 틱에 반대 방향으로 밀면 먼저 승인된 하나만 적용', () => {
  const g = mk({ map: 'weekend' }); clearGrid(g);
  const mv = g.movables.get(3 * 15 + 7);
  at(g, 'p0', 6, 3); at(g, 'p1', 8, 3);
  g.setInput('p0', 4); g.setInput('p1', 3);
  ms(g, 400);
  assert.ok(mv.x === 7, '양쪽에서 막혀 이동 불가(서로 캐릭터가 있는 칸)');
  const g2 = mk({ map: 'weekend' }); clearGrid(g2);
  const m2 = g2.movables.get(3 * 15 + 7);
  at(g2, 'p0', 6, 3); at(g2, 'p1', 7, 2); // 왼쪽→오른쪽, 위→아래 동시
  g2.setInput('p0', 4); g2.setInput('p1', 2);
  ms(g2, 260);
  const moved = (m2.x !== 7) + (m2.y !== 3);
  assert.strictEqual(moved, 1, '한 방향으로만 이동');
  assert.strictEqual(g2.movables.size, 3, '좌표 중복 없음');
});

test('위험 구역 활성화 시 폐쇄된 칸의 구조물 제거, 다음 경기에서 초기 위치 복원', () => {
  const g = mk({ map: 'office' });
  const before = [...g.movables.values()].map(m => [m.x, m.y]);
  g.movables.set(0 * 15 + 5, { id: 999, x: 5, y: 0, lastMove: -1 });
  at(g, 'p0', 7, 6); at(g, 'p1', 6, 6);
  g.now = g.matchEnd - 20000 - TICK; g.tick();
  assert.ok(!g.movables.has(5), 'ring 0 구조물 제거');
  const g2 = mk({ map: 'office' });
  assert.deepStrictEqual([...g2.movables.values()].map(m => [m.x, m.y]), before);
});

function lateGame(g) { g.now = g.matchEnd - CONFIG.GIMMICK_START_MS - TICK; g.takeEvents(); }
function addBalloon(g, x, y, id, fuse = 99999) { const b = { id, x, y, owner: 'p1', power: 1, explodeAt: g.now + fuse, passers: new Set() }; g.balloonAt.set(y * 15 + x, b); return b; }

test('특수 기믹은 종료 60초 전부터, 물풍선이 없으면 보류', () => {
  for (const map of CONST.MAP_IDS) {
    const g = mk({ map }); freeMap(g);
    at(g, 'p0', 6, 4); at(g, 'p1', 8, 4);
    ms(g, 100000);
    assert.strictEqual(g.gimmick.phase, 'off', map + ' 120초 동안 비활성');
    lateGame(g); ms(g, 5000);
    const evs = g.takeEvents().filter(e => e.e === 'gimmick');
    if (map === 'weekend') assert.ok(evs.some(e => e.phase === 'fire'), '청소기 3대 등장');
    else assert.strictEqual(evs.length, 0, map + ' 물풍선 없으면 보류');
  }
});

test('정수기 폭발: 분출 범위(상하좌우 3칸, 장애물 통과 불가) 물풍선만 즉시 폭발, 캐릭터 직접 피해 없음', () => {
  const g = mk({ map: 'office' }); freeMap(g);
  const p0 = at(g, 'p0', 7, 9); at(g, 'p1', 0, 12); // (7,9) 파티션... 캐릭터는 분출 칸 근처
  at(g, 'p0', 6, 7);
  lateGame(g);
  const inRange = addBalloon(g, 7, 6, 1);   // (7,7) 정수기 위쪽 1칸
  const far = addBalloon(g, 11, 7, 2);      // 오른쪽 4칸 → 범위 밖
  ms(g, 2200);
  const ev = g.takeEvents();
  assert.ok(ev.some(e => e.e === 'gimmick' && e.phase === 'fire'));
  assert.ok(ev.some(e => e.e === 'boom' && e.id === 1));
  assert.ok(g.balloonAt.has(7 * 15 + 11), '범위 밖 유지');
  assert.notStrictEqual(p0.state, 'trapped', '정수기 물줄기 자체는 피해 없음(캐릭터는 폭발 범위 밖)');
});

test('국물이 넘칩니다: 국물에 닿은 물풍선이 0.5초마다 1칸 이동, 타이머 유지, 장애물에서 정지', () => {
  const g = mk({ map: 'lunch' }); freeMap(g);
  at(g, 'p0', 0, 12); at(g, 'p1', 14, 12);
  lateGame(g);
  const b = addBalloon(g, 1, 4, 1, 60000); const fuse = b.explodeAt;
  g.rng = () => 0.99; // 오른쪽으로 긴 통로를 따라 흐르는 경로 선택
  ms(g, 2000 + 1100);
  const ev = g.takeEvents().filter(e => e.e === 'bmove' && e.kind === 'soup');
  assert.ok(ev.length >= 2, '이동 ' + ev.length);
  assert.strictEqual(b.explodeAt, fuse);
  ms(g, 5000);
  assert.ok(!C_isSolid(g, b.x, b.y));
});

test('불판 과열: 인접 물풍선 즉시 폭발, 과열 중 새로 설치한 인접 물풍선도 폭발', () => {
  const g = mk({ map: 'dinner' }); freeMap(g);
  at(g, 'p0', 6, 6); at(g, 'p1', 14, 12);
  lateGame(g);
  addBalloon(g, 3, 4, 1);  // (4,4) 불판 왼쪽 인접
  ms(g, 2100);
  let ev = g.takeEvents();
  assert.ok(ev.some(e => e.e === 'boom' && e.id === 1));
  assert.strictEqual(g.gimmick.phase, 'active');
  ms(g, 600); g.takeEvents();
  at(g, 'p0', 6, 4); place(g, 'p0'); // (6,4)는 (4,4) 불판 오른쪽 인접
  at(g, 'p0', 7, 9);
  g.tick();
  ev = g.takeEvents();
  assert.ok(ev.some(e => e.e === 'boom'), '과열 중 설치한 물풍선 즉시 폭발');
});

test('로봇청소기 출동: 3대, 물풍선을 밀어낸 직후 폭발, 구조물 미이동', () => {
  const g = mk({ map: 'weekend' }); freeMap(g);
  g.movables.set(3 * 15 + 7, { id: 600, x: 7, y: 3, lastMove: -1 });
  at(g, 'p0', 0, 12); at(g, 'p1', 14, 12);
  lateGame(g); ms(g, 2200);
  assert.strictEqual(g.gimmick.vacs.length, 3);
  addBalloon(g, 7, 6, 1, 60000);
  let boomed = false;
  for (let i = 0; i < 300 && !boomed; i++) { g.tick(); boomed = g.takeEvents().some(e => e.e === 'boom' && e.id === 1); }
  assert.ok(boomed, '밀려난 물풍선 폭발');
  assert.ok(g.movables.has(3 * 15 + 7), '구조물은 밀지 않음');
});

test('비트 드롭: 3초 경고 후 모든 물풍선 동시 폭발, 15초 간격', () => {
  const g = mk({ map: 'club' }); freeMap(g);
  at(g, 'p0', 0, 12); at(g, 'p1', 14, 12);
  lateGame(g);
  addBalloon(g, 3, 3, 1); addBalloon(g, 11, 9, 2); addBalloon(g, 5, 7, 3);
  ms(g, 2800);
  assert.strictEqual(g.balloonAt.size, 3, '경고 중');
  ms(g, 400);
  const ev = g.takeEvents();
  assert.ok(ev.some(e => e.e === 'gimmick' && e.phase === 'fire' && e.type === 'club'));
  assert.strictEqual(ev.filter(e => e.e === 'boom').length, 3);
  assert.strictEqual(g.gimmick.nextAt - g.now <= CONFIG.GIMMICKS.club.period, true);
});

test('기믹은 위험 구역 이후에도 유지되고, 경기 종료 시 중단', () => {
  const g = mk({ map: 'club' }); freeMap(g);
  at(g, 'p0', 6, 6); at(g, 'p1', 8, 6);
  g.now = g.matchEnd - 15000; g.takeEvents();
  addBalloon(g, 7, 5, 1);
  ms(g, 3500);
  assert.ok(g.takeEvents().some(e => e.e === 'gimmick' && e.phase === 'fire'), '위험 구역 중 작동');
  g.eliminate(g.byId.get('p1'), null, 'x'); g.checkEnd();
  const now = g.now; ms(g, 1000); assert.strictEqual(g.now, now);
});

test('탈락 시 압정/실내화 일부 드롭, 탈것 해제', () => {
  const g = mk({ n: 3 });
  const p = at(g, 'p0', 7, 3); p.needles = 2; p.shoes = 1; p.ride = true;
  g.eliminate(p, null, 'x');
  assert.strictEqual(g.items.size, 2);
  assert.strictEqual(p.ride, false);
});
