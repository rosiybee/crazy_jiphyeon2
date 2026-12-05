'use strict';
// 아이템 생성, 획득, 사용 처리 (모두 서버 판정)
// 최종 7종: 물풍선·생수통·아메리카노(즉시 적용) / 압정(감금 중 Shift) / 안전모(자동 방어) / 실내화(자동 걷어차기) / 맵별 탈것(자동 탑승)
const CONFIG = require('../shared/config');
const CONST = require('../shared/constants');
const C = require('./collision');
const { moveBalloon } = require('./balloon');

function rollItem(rng) {
  const w = CONFIG.ITEM_WEIGHTS;
  let total = 0;
  for (const k in w) total += w[k];
  let r = rng() * total;
  for (const k in w) { r -= w[k]; if (r < 0) return k; }
  return 'balloon';
}

function spawnItem(g, x, y, type) {
  const k = C.key(g, x, y);
  if (g.items.has(k)) return null;
  const it = { id: ++g.seq, x, y, type, expireAt: g.now + CONFIG.ITEM_FIELD_MS };
  g.items.set(k, it);
  g.emit({ e: 'item', id: it.id, x, y, type });
  return it;
}

// 물줄기가 사라진 뒤 대기 중인 아이템 등장
function updatePendingItems(g) {
  if (!g.pendingItems.length) return;
  const rest = [];
  for (const p of g.pendingItems) {
    if (g.flames.has(p.k)) { rest.push(p); continue; }
    if (!g.isDanger(p.x, p.y) && !C.isSolid(g, p.x, p.y)) spawnItem(g, p.x, p.y, p.type);
  }
  g.pendingItems = rest;
}

function updateItemExpiry(g) {
  for (const [k, it] of g.items) {
    if (it.expireAt <= g.now) { g.items.delete(k); g.emit({ e: 'itemGone', id: it.id, x: it.x, y: it.y }); }
  }
}

function tryPickup(g, p) {
  const x = Math.round(p.x), y = Math.round(p.y);
  const k = C.key(g, x, y);
  const it = g.items.get(k);
  if (!it) return false;
  let ok = false;
  switch (it.type) {
    case 'balloon': if (p.maxBalloons < CONFIG.BALLOONS_MAX) { p.maxBalloons++; ok = true; } break;
    case 'water': if (p.power < CONFIG.POWER_MAX) { p.power++; ok = true; } break;
    case 'coffee':
      if (p.speed < CONFIG.SPEED_MAX - 1e-9) { p.speed = Math.min(CONFIG.SPEED_MAX, p.speed + CONFIG.SPEED_STEP); ok = true; }
      break;
    case 'helmet': if (!p.helmet) { p.helmet = true; ok = true; } break;
    case 'needle': if (p.needles < CONFIG.MAX_HELD) { p.needles++; ok = true; } break;
    case 'shoes': if (p.shoes < CONFIG.MAX_HELD) { p.shoes++; ok = true; } break;
    case 'ride': p.ride = true; ok = true; break; // 탑승 중 새 탈것 = 교체 (속도 중첩 없음)
  }
  if (!ok) return false;
  g.items.delete(k); // 같은 틱 중복 획득 방지: 즉시 제거
  g.emit({ e: 'pickup', id: it.id, pid: p.id, type: it.type, ride: it.type === 'ride' ? g.rideType : undefined, x, y });
  return true;
}

// 실내화: dir 방향으로 물풍선을 미끄러뜨린다. 이동 공간이 없으면 실패(미소모)
function kickBalloon(g, b, d) {
  let tx = b.x, ty = b.y;
  while (C.balloonCanEnter(g, tx + d[0], ty + d[1])) { tx += d[0]; ty += d[1]; }
  if (tx === b.x && ty === b.y) return false;
  const from = [b.x, b.y];
  moveBalloon(g, b, tx, ty); // 폭발 예정 시간 유지
  b.lastKick = g.now;
  g.emit({ e: 'bmove', id: b.id, from, to: [tx, ty], kind: 'kick' });
  return true;
}

// Shift: 압정만 사용 (감금 상태에서만, 실패 시 미소모)
function useItem(g, p) {
  if (g.phase !== 'playing' || p.state === 'dead') return false;
  if (p.state === 'trapped' && p.needles > 0) {
    p.needles--;
    p.state = 'alive';
    p.invUntil = Math.max(p.invUntil, g.now + CONFIG.RESCUE_INVINCIBLE_MS);
    g.emit({ e: 'escape', pid: p.id });
    g.emit({ e: 'use', pid: p.id, type: 'needle' });
    return true;
  }
  if (g.now - (p.lastFailMsg || -1e9) > 1500) {
    p.lastFailMsg = g.now;
    g.emit({ e: 'toast', toPid: p.id, key: 'itemUnusable' });
  }
  return false;
}

// 탈락 시 보유 압정/실내화 일부를 주변 빈칸에 드롭
function dropItemsOnDeath(g, p) {
  const owned = [];
  for (let i = 0; i < p.needles; i++) owned.push('needle');
  for (let i = 0; i < p.shoes; i++) owned.push('shoes');
  p.needles = 0; p.shoes = 0; p.ride = false;
  if (!owned.length) return;
  const n = Math.ceil(owned.length * CONFIG.DEATH_DROP_RATIO);
  const cx = Math.round(p.x), cy = Math.round(p.y);
  const cells = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = cx + dx, y = cy + dy;
    if (C.isSolid(g, x, y)) continue;
    const k = C.key(g, x, y);
    if (g.balloonAt.has(k) || g.items.has(k) || g.flames.has(k) || g.isDanger(x, y)) continue;
    cells.push([x, y, Math.abs(dx) + Math.abs(dy) + g.rng()]);
  }
  cells.sort((a, b) => a[2] - b[2]);
  for (let i = 0; i < n && i < cells.length; i++) spawnItem(g, cells[i][0], cells[i][1], owned[i]);
}

module.exports = { rollItem, spawnItem, updatePendingItems, updateItemExpiry, tryPickup, useItem, dropItemsOnDeath, kickBalloon, DIRS: CONST.DIRS };
