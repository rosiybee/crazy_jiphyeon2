/*
 * 크레이지 집현동 - 절차적 2.5D 장난감 그래픽 (Canvas 2D)
 * 모든 그래픽은 최초 로딩 시 한 번 그려서 텍스처로 재사용한다.
 * 향후 PNG/WebP 에셋으로 교체할 때는 같은 키로 이미지를 등록하면 된다.
 * 광원: 화면 좌측 상단 / 그림자: 우측 하단
 */
(function (root) {
  'use strict';
  var R = 2; // 내부 해상도 배율 (선명도)
  var T = 48;

  // ---------- 공통 도우미 ----------
  function canvas(w, h, r) {
    r = r || R;
    var c = document.createElement('canvas');
    c.width = Math.ceil(w * r); c.height = Math.ceil(h * r);
    var ctx = c.getContext('2d');
    ctx.scale(r, r);
    c.logicalW = w; c.logicalH = h;
    return { c: c, ctx: ctx };
  }
  function hexToRgb(h) {
    if (h.indexOf('rgb') === 0) return h.replace(/[^\d,.]/g, '').split(',').slice(0, 3).map(Number);
    h = h.replace('#', '');
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  }
  function shade(hex, a) {
    var c = hexToRgb(hex);
    var t = a < 0 ? 0 : 255, p = Math.abs(a);
    return 'rgb(' + c.map(function (v) { return Math.round((t - v) * p + v); }).join(',') + ')';
  }
  function rgba(hex, a) { var c = hexToRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function ell(ctx, x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, Math.PI * 2); }
  function lin(ctx, x0, y0, x1, y1, stops) { var g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(function (s) { g.addColorStop(s[0], s[1]); }); return g; }
  function rad(ctx, x, y, r, stops, x0, y0) { var g = ctx.createRadialGradient(x0 != null ? x0 : x, y0 != null ? y0 : y, 0, x, y, r); stops.forEach(function (s) { g.addColorStop(s[0], s[1]); }); return g; }
  function fillWith(ctx, style) { ctx.fillStyle = style; ctx.fill(); }
  // 구 형태 (방사형 그라데이션 + 하이라이트 + 반사광)
  function sphere(ctx, x, y, r, base, opts) {
    opts = opts || {};
    ell(ctx, x, y, r, r * (opts.squash || 1));
    fillWith(ctx, rad(ctx, x, y, r * 1.05, [[0, shade(base, 0.55)], [0.45, base], [1, shade(base, -0.28)]], x - r * 0.42, y - r * 0.45));
    // 반사광
    ctx.save(); ell(ctx, x, y, r, r * (opts.squash || 1)); ctx.clip();
    ell(ctx, x + r * 0.35, y + r * 0.62, r * 0.65, r * 0.32, -0.4);
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill();
    ctx.restore();
    ell(ctx, x - r * 0.38, y - r * 0.42, r * 0.32, r * 0.2, -0.7);
    ctx.fillStyle = 'rgba(255,255,255,' + (opts.gloss != null ? opts.gloss : 0.6) + ')'; ctx.fill();
  }
  // 2.5D 상자: (x,y)~(x+w,y+d) 바닥 점유, 높이 h
  function box(ctx, x, y, w, d, h, top, front, r, opts) {
    opts = opts || {};
    r = r == null ? 6 : r;
    // 앞면
    rr(ctx, x, y + d - h - r, w, h + r, r);
    fillWith(ctx, lin(ctx, 0, y + d - h, 0, y + d, [[0, shade(front, 0.08)], [1, shade(front, -0.18)]]));
    // 윗면
    rr(ctx, x, y - h, w, d, r);
    fillWith(ctx, lin(ctx, x, y - h, x + w * 0.6, y + d - h, [[0, shade(top, 0.22)], [1, top]]));
    // 윗면 모서리 하이라이트
    ctx.save();
    rr(ctx, x + 1, y - h + 1, w - 2, d - 2, Math.max(1, r - 1));
    ctx.strokeStyle = 'rgba(255,255,255,' + (opts.rim != null ? opts.rim : 0.45) + ')'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
    // 앞면 상단 경계 음영
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    ctx.fillRect(x + r * 0.5, y + d - h, w - r, 1.5);
  }
  function softShadow(ctx, x, y, w, d, r, a) {
    ctx.save();
    if ('filter' in ctx) ctx.filter = 'blur(3px)';
    rr(ctx, x + 3, y + 4, w, d, r);
    ctx.fillStyle = 'rgba(40,30,60,' + (a || 0.16) + ')'; ctx.fill();
    ctx.restore();
  }
  function star(ctx, x, y, r1, r2, n) {
    ctx.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? r2 : r1, a = -Math.PI / 2 + i * Math.PI / n;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
  }
  function seeded(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // ======================================================================
  // 캐릭터 (둥글넓적한 찹쌀떡 얼굴 + 작은 몸, 단순한 마스코트 스타일)
  // 머리·얼굴 약 75~78% / 몸통·팔다리 약 22~25%. 발밑 기준점(y=60.8)은 모든 방향에서 동일.
  // ======================================================================
  var CH_W = 58, CH_H = 62, CX = 29;
  var SKIN = '#FFE3D2', SKIN_L = '#FFF3EA', SKIN_D = '#F2C2A8';
  var PANTS = '#4A4F63', SHOE = '#5E4034', INK = '#2E2420';
  var HAIR = { quiff: '#4A3127', crew: '#3F2B23', wave: '#56392A', medium: '#4E3328', ponytail: '#4A3026', bob: '#59392B' };
  var HEAD_Y = 27, HEAD_RX = 23.5, HEAD_RY = 19.2, CHEEK_DX = 8.5, CHEEK_Y = 35, CHEEK_R = 12;
  // 캐릭터별 눈매·눈썹·기본 입 (작은 차이로 개성 표현)
  var FACE = {
    M01: { erx: 3.0, ery: 3.4, tilt: 0, gap: 8.6, brow: 'flat', mouth: 'smile' },   // 둥글고 또렷 / 친근한 미소
    M02: { erx: 3.2, ery: 2.5, tilt: 0.13, gap: 8.9, brow: 'up', mouth: 'smirk' },   // 가로로 긴 눈, 올라간 눈매 / 장난스러운 미소
    M03: { erx: 3.5, ery: 3.9, tilt: 0, gap: 9.0, brow: 'round', mouth: 'grin' },   // 크고 동그란 눈 / 해맑은 웃음
    F01: { erx: 3.2, ery: 3.9, tilt: 0, gap: 8.7, brow: 'arch', mouth: 'calm' },    // 부드러운 타원 눈 / 차분한 미소
    F02: { erx: 3.2, ery: 3.5, tilt: 0.18, gap: 8.9, brow: 'arch', mouth: 'laugh' },// 살짝 올라간 눈매 / 발랄한 웃음
    F03: { erx: 3.3, ery: 3.3, tilt: -0.2, gap: 8.7, brow: 'soft', mouth: 'soft' }  // 살짝 처진 눈매 / 포근한 미소
  };
  var DEFAULT_FACE = FACE.M01;

  // ---------- 얼굴 ----------
  // eyes: [{x, y, side}] side: -1(화면 왼쪽 눈) / +1(오른쪽 눈)
  function drawEyes(ctx, eyes, expr, fc) {
    ctx.lineCap = 'round';
    eyes.forEach(function (e) {
      var x = e.x, y = e.y, rot = e.side < 0 ? fc.tilt : -fc.tilt;
      if (expr === 'blink') {
        ctx.beginPath(); ctx.moveTo(x - fc.erx, y + 0.4); ctx.quadraticCurveTo(x, y + 2.4, x + fc.erx, y + 0.4);
        ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
      } else if (expr === 'happy') {
        ctx.beginPath(); ctx.moveTo(x - fc.erx - 0.2, y + 1.3); ctx.quadraticCurveTo(x, y - 2.6, x + fc.erx + 0.2, y + 1.3);
        ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
      } else if (expr === 'surprised' || expr === 'puff') {
        var r = Math.max(fc.erx, fc.ery) * (expr === 'puff' ? 1.05 : 1.18);
        ell(ctx, x, y, r, r); ctx.fillStyle = INK; ctx.fill();
        ell(ctx, x - r * 0.35, y - r * 0.35, 1.0, 1.0); ctx.fillStyle = '#fff'; ctx.fill();
      } else if (expr === 'sad') {
        ell(ctx, x, y + 0.6, fc.erx * 0.8, fc.ery * 0.72, rot); ctx.fillStyle = INK; ctx.fill();
        ell(ctx, x - 0.8, y - 0.2, 0.75, 0.75); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(x + 0.6, y + 3.2); ctx.quadraticCurveTo(x + 2.2, y + 6, x + 0.6, y + 6.5); ctx.quadraticCurveTo(x - 1, y + 6, x + 0.6, y + 3.2);
        ctx.fillStyle = 'rgba(110,190,255,0.9)'; ctx.fill();
      } else {
        ell(ctx, x, y, fc.erx, fc.ery, rot); ctx.fillStyle = INK; ctx.fill();
        ell(ctx, x - fc.erx * 0.32, y - fc.ery * 0.36, 0.95, 0.95); ctx.fillStyle = '#fff'; ctx.fill();
        ell(ctx, x + fc.erx * 0.35, y + fc.ery * 0.35, 0.4, 0.4); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
      }
    });
  }
  function drawBrows(ctx, eyes, expr, fc, col) {
    ctx.lineCap = 'round'; ctx.strokeStyle = shade(col, -0.05); ctx.lineWidth = 1.25;
    eyes.forEach(function (e) {
      var s = e.side, y = e.y - fc.ery - 3.4 - (expr === 'surprised' || expr === 'puff' ? 1.4 : 0);
      var x0 = e.x - 2.2, x1 = e.x + 2.2; // 짧고 단순한 눈썹
      var inner = s < 0 ? x1 : x0, outer = s < 0 ? x0 : x1;
      ctx.beginPath();
      if (expr === 'sad') { ctx.moveTo(outer, y + 0.8); ctx.lineTo(inner, y - 0.8); } // 걱정
      else if (fc.brow === 'up') { ctx.moveTo(inner, y - 0.3); ctx.quadraticCurveTo(e.x, y - 0.6, outer, y - 1.3); }
      else if (fc.brow === 'soft') { ctx.moveTo(inner, y - 0.4); ctx.quadraticCurveTo(e.x, y - 0.9, outer, y + 0.6); }
      else if (fc.brow === 'round') { ctx.moveTo(x0 + 0.4, y + 0.3); ctx.quadraticCurveTo(e.x, y - 1.3, x1 - 0.4, y + 0.3); }
      else if (fc.brow === 'arch') { ctx.moveTo(x0, y + 0.5); ctx.quadraticCurveTo(e.x, y - 1, x1, y + 0.5); }
      else { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
      ctx.stroke();
    });
  }
  function drawMouth(ctx, x, y, expr, fc) {
    ctx.lineCap = 'round'; ctx.lineWidth = 1.2; ctx.strokeStyle = '#8B4A3A';
    var m = expr === 'happy' ? 'open' : expr === 'surprised' ? 'o' : expr === 'sad' ? 'frown' : expr === 'puff' ? 'wavy' : fc.mouth;
    ctx.beginPath();
    switch (m) {
      case 'open': case 'laugh': case 'grin': {
        var w = m === 'grin' ? 2.6 : m === 'laugh' ? 2.9 : 2.7, h = m === 'grin' ? 3.2 : 3.8;
        ctx.moveTo(x - w, y - 0.6); ctx.quadraticCurveTo(x, y + h + 0.6, x + w, y - 0.6); ctx.closePath();
        ctx.fillStyle = '#A04E4A'; ctx.fill();
        ell(ctx, x, y + h * 0.42, w * 0.45, h * 0.18 + 0.4); ctx.fillStyle = '#F28C96'; ctx.fill();
        return;
      }
      case 'o': ell(ctx, x, y + 0.6, 1.5, 1.8); ctx.fillStyle = '#8E3F3C'; ctx.fill(); return;
      case 'frown': ctx.moveTo(x - 2, y + 1.2); ctx.quadraticCurveTo(x, y - 1, x + 2, y + 1.2); break;
      case 'wavy': ctx.moveTo(x - 2.2, y + 0.5); ctx.quadraticCurveTo(x - 1.1, y - 0.6, x, y + 0.5); ctx.quadraticCurveTo(x + 1.1, y + 1.6, x + 2.2, y + 0.5); break;
      case 'smirk': ctx.moveTo(x - 2, y + 0.2); ctx.quadraticCurveTo(x + 0.4, y + 1.6, x + 2.4, y - 0.9); break;
      case 'calm': ctx.moveTo(x - 1.5, y); ctx.quadraticCurveTo(x, y + 1.2, x + 1.5, y); break;
      case 'soft': ctx.moveTo(x - 2.4, y - 0.2); ctx.quadraticCurveTo(x - 1.2, y + 1.4, x, y); ctx.quadraticCurveTo(x + 1.2, y + 1.4, x + 2.4, y - 0.2); break; // ω
      default: ctx.moveTo(x - 2, y - 0.3); ctx.quadraticCurveTo(x, y + 1.8, x + 2, y - 0.3);
    }
    ctx.stroke();
  }
  function blush(ctx, x, y, big) {
    var rx = big ? 5.2 : 4.2, ry = big ? 3.4 : 2.6;
    ell(ctx, x, y, rx, ry);
    ctx.fillStyle = rad(ctx, x, y, rx, [[0, 'rgba(255,155,140,' + (big ? 0.7 : 0.5) + ')'], [1, 'rgba(255,155,140,0)']]);
    ctx.fill();
  }
  // 가로로 넓은 둥근 얼굴 + 도톰한 볼살 + 짧고 둥근 턱 (같은 그라데이션으로 이음매 없이)
  function headPath(ctx, cx, puff) {
    var cr = CHEEK_R + (puff ? 1.2 : 0), dx = CHEEK_DX + (puff ? 0.8 : 0);
    ctx.beginPath();
    ctx.ellipse(cx, HEAD_Y, HEAD_RX, HEAD_RY, 0, 0, Math.PI * 2);
    ctx.moveTo(cx - dx + cr, CHEEK_Y); ctx.arc(cx - dx, CHEEK_Y, cr, 0, Math.PI * 2);
    ctx.moveTo(cx + dx + cr, CHEEK_Y); ctx.arc(cx + dx, CHEEK_Y, cr, 0, Math.PI * 2);
  }
  function headSkin(ctx, cx, puff) {
    headPath(ctx, cx, puff);
    fillWith(ctx, rad(ctx, cx, HEAD_Y + 3, 29, [[0, SKIN_L], [0.55, SKIN], [1, SKIN_D]], cx - 7, HEAD_Y - 8));
    ctx.save(); headPath(ctx, cx, puff); ctx.clip();
    ctx.fillStyle = lin(ctx, 0, 37, 0, 48, [[0, 'rgba(225,145,120,0)'], [1, 'rgba(225,145,120,0.22)']]);
    ctx.fillRect(cx - 26, 34, 52, 15);
    ctx.restore();
    ell(ctx, cx - 11, HEAD_Y + 1, 4.5, 2.6, -0.3); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  }
  function ear(ctx, x, y) {
    ell(ctx, x, y, 2.8, 3.2); fillWith(ctx, rad(ctx, x, y, 3.6, [[0, SKIN], [1, SKIN_D]], x - 1, y - 1));
    ell(ctx, x, y + 0.3, 1.1, 1.6); ctx.fillStyle = 'rgba(205,130,110,0.28)'; ctx.fill();
  }
  function hairFill(ctx, col) { return lin(ctx, 6, 2, 50, 48, [[0, shade(col, 0.22)], [0.5, col], [1, shade(col, -0.2)]]); }
  function gloss(ctx, x, y, w, rot) { ell(ctx, x, y, w || 5, 1.7, rot == null ? -0.4 : rot); ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fill(); }
  function clipHead(ctx, cx, ex) {
    ex = ex == null ? 1.2 : ex;
    ctx.save(); ctx.beginPath(); ctx.ellipse(cx, HEAD_Y - 0.6, HEAD_RX + ex, HEAD_RY + ex + 0.4, 0, 0, Math.PI * 2); ctx.clip();
  }
  function tieBand(ctx, x, y, w, h) { rr(ctx, x - w / 2, y - h / 2, w, h, Math.min(w, h) / 2); ctx.fillStyle = '#FF9DBB'; ctx.fill(); }

  // ---------- 헤어: 몸 뒤 레이어 ----------
  function hairBack(ctx, st, dir, col) {
    var f = hairFill(ctx, col), cx = CX;
    ctx.fillStyle = f;
    if (st === 'medium') { // 어깨에 닿는 중단발 (양옆으로 과하게 퍼지지 않게)
      ctx.beginPath();
      if (dir === 'side') {
        ctx.moveTo(cx - 20, 18); ctx.quadraticCurveTo(cx - 24, 38, cx - 20, 51); ctx.lineTo(cx - 16, 48.5); ctx.lineTo(cx - 12, 52);
        ctx.quadraticCurveTo(cx - 4, 50, cx + 2, 46); ctx.lineTo(cx + 3, 20); ctx.closePath();
      } else {
        ctx.moveTo(cx - 22, 22); ctx.quadraticCurveTo(cx - 23, 40, cx - 21, 51); ctx.lineTo(cx - 17.5, 48.5); ctx.lineTo(cx - 14, 52);
        ctx.lineTo(cx + 14, 52); ctx.lineTo(cx + 17.5, 48.5); ctx.lineTo(cx + 21, 51); ctx.quadraticCurveTo(cx + 23, 40, cx + 22, 22); ctx.closePath();
      }
      ctx.fill();
    } else if (st === 'bob') { // 둥근 단발: 턱선에서 안쪽으로 말림
      ctx.beginPath();
      if (dir === 'side') { ctx.moveTo(cx - 2, 8); ctx.quadraticCurveTo(cx - 27, 10, cx - 24, 36); ctx.quadraticCurveTo(cx - 22, 46, cx - 12, 46); ctx.lineTo(cx + 4, 44); ctx.lineTo(cx + 4, 14); ctx.closePath(); }
      else { ctx.ellipse(cx, 27, 25.5, 20.5, 0, Math.PI, 0); ctx.lineTo(cx + 25.5, 34); ctx.quadraticCurveTo(cx + 26, 46, cx + 16, 46); ctx.lineTo(cx - 16, 46); ctx.quadraticCurveTo(cx - 26, 46, cx - 25.5, 34); ctx.closePath(); }
      ctx.fill();
    } else if (st === 'ponytail') { // 머리 뒤쪽에 묶은 작은 다발 (정수리 올림머리 아님)
      if (dir === 'down') { // 정면: 오른쪽 뒤로 살짝 보이는 꼬리
        ctx.beginPath(); ctx.moveTo(cx + 19, 20); ctx.quadraticCurveTo(cx + 29, 26, cx + 26.5, 40); ctx.quadraticCurveTo(cx + 25, 44, cx + 22, 41); ctx.quadraticCurveTo(cx + 23, 30, cx + 17, 24); ctx.closePath(); ctx.fill();
      } else if (dir === 'side') { // 측면: 뒤통수 중간에서 아래로
        ctx.fillStyle = shade(col, -0.08);
        ctx.beginPath(); ctx.moveTo(cx - 18, 16); ctx.quadraticCurveTo(cx - 31, 22, cx - 27, 43); ctx.lineTo(cx - 24.5, 40.5); ctx.lineTo(cx - 22, 44); ctx.quadraticCurveTo(cx - 21, 30, cx - 14, 21); ctx.closePath(); ctx.fill();
        gloss(ctx, cx - 24, 28, 2.4, 1.3);
      }
    }
  }

  // ---------- 헤어: 얼굴 위 레이어 (간결한 곡선 + 몇 개의 머리 끝) ----------
  function hairFront(ctx, st, dir, col) {
    var f = hairFill(ctx, col), cx = CX;
    if (dir === 'up') {
      clipHead(ctx, cx, 1.3);
      var nape = { quiff: 37, crew: 34, wave: 38, medium: 48, ponytail: 38, bob: 46 }[st];
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(58, 0); ctx.lineTo(58, nape);
      if (st === 'crew') { ctx.quadraticCurveTo(cx + 10, nape + 4, cx, nape + 4); ctx.quadraticCurveTo(cx - 10, nape + 4, 0, nape); }
      else { // 뒷머리 끝을 몇 갈래로
        ctx.lineTo(cx + 15, nape + 3); ctx.lineTo(cx + 10, nape + 1); ctx.lineTo(cx + 5, nape + 4.5); ctx.lineTo(cx, nape + 2);
        ctx.lineTo(cx - 5, nape + 4.5); ctx.lineTo(cx - 10, nape + 1); ctx.lineTo(cx - 15, nape + 3); ctx.lineTo(0, nape);
      }
      ctx.closePath(); ctx.fillStyle = f; ctx.fill();
      ctx.restore();
      if (st === 'medium') { ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(cx - 21, 30); ctx.lineTo(cx + 21, 30); ctx.lineTo(cx + 21, 50); ctx.lineTo(cx + 17, 47.5); ctx.lineTo(cx + 13, 51); ctx.lineTo(cx - 13, 51); ctx.lineTo(cx - 17, 47.5); ctx.lineTo(cx - 21, 50); ctx.closePath(); ctx.fill(); }
      if (st === 'bob') { ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(cx - 25, 30); ctx.lineTo(cx + 25, 30); ctx.quadraticCurveTo(cx + 26, 46, cx + 16, 46); ctx.lineTo(cx - 16, 46); ctx.quadraticCurveTo(cx - 26, 46, cx - 25, 30); ctx.fill(); }
      if (st === 'ponytail') { // 뒤통수 중간에 묶은 꼬리 (정수리 올림머리 아님)
        ctx.fillStyle = shade(col, -0.14); ctx.beginPath(); ctx.moveTo(cx - 5, 20); ctx.quadraticCurveTo(cx - 10, 36, cx - 2, 51); ctx.lineTo(cx + 0.5, 47.5); ctx.lineTo(cx + 3, 51.5); ctx.quadraticCurveTo(cx + 10, 36, cx + 5, 20); ctx.closePath(); ctx.fill();
        ell(ctx, cx - 2.5, 32, 1.4, 6, 0.1); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
        tieBand(ctx, cx, 20, 9, 3.8);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 15, nape - 9); ctx.quadraticCurveTo(cx - 9, nape - 5, cx - 6, nape + 1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 14, nape - 10); ctx.quadraticCurveTo(cx + 9, nape - 5, cx + 7, nape + 1); ctx.stroke();
      if (st === 'quiff') { ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(cx - 12, 11); ctx.quadraticCurveTo(cx - 4, 4.5, cx + 7, 5.5); ctx.quadraticCurveTo(cx + 12, 7, cx + 13, 11); ctx.closePath(); ctx.fill(); }
      if (st === 'wave' || st === 'medium') { ctx.beginPath(); ctx.moveTo(st === 'wave' ? cx + 7 : cx + 3, 8); ctx.lineTo(st === 'wave' ? cx + 6 : cx + 2.5, 16); ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 0.9; ctx.stroke(); }
      gloss(ctx, cx - 9, 13);
      return;
    }
    if (dir === 'down') {
      clipHead(ctx, cx, st === 'crew' ? 0.7 : 1.3);
      ctx.beginPath();
      if (st === 'quiff') { // 앞머리가 위로 살짝 올라감 (이마 노출)
        ctx.moveTo(0, 32); ctx.lineTo(cx - 23.5, 30); ctx.quadraticCurveTo(cx - 22, 21, cx - 15, 17.6);
        ctx.lineTo(cx - 9, 18.2); ctx.lineTo(cx - 5, 14.6); ctx.lineTo(cx - 0.5, 17); ctx.lineTo(cx + 4.5, 13.8); ctx.lineTo(cx + 9, 16.8); ctx.lineTo(cx + 15, 17.4);
        ctx.quadraticCurveTo(cx + 22, 21, cx + 23.5, 30); ctx.lineTo(58, 32); ctx.lineTo(58, 0); ctx.lineTo(0, 0);
      } else if (st === 'crew') { // 짧고 단정, 자연스러운 헤어라인
        ctx.moveTo(0, 27); ctx.lineTo(cx - 23, 25); ctx.quadraticCurveTo(cx - 20, 18.8, cx - 12, 17.4);
        ctx.lineTo(cx - 7, 18.4); ctx.lineTo(cx - 3, 17); ctx.lineTo(cx + 2, 18.3); ctx.lineTo(cx + 6.5, 16.9); ctx.lineTo(cx + 12, 17.4);
        ctx.quadraticCurveTo(cx + 20, 18.8, cx + 23, 25); ctx.lineTo(58, 27); ctx.lineTo(58, 0); ctx.lineTo(0, 0);
      } else if (st === 'wave') { // 부드러운 가르마 + 자연스럽게 내려오는 앞머리
        ctx.moveTo(0, 33); ctx.lineTo(cx - 23.5, 31); ctx.quadraticCurveTo(cx - 22, 22, cx - 17, 21);
        ctx.lineTo(cx - 14, 25); ctx.quadraticCurveTo(cx - 12, 20, cx - 8, 19.5); ctx.lineTo(cx - 5.5, 23.5);
        ctx.quadraticCurveTo(cx - 3, 18.5, cx + 1, 18.5); ctx.lineTo(cx + 3, 21.5); ctx.quadraticCurveTo(cx + 5, 15, cx + 7.5, 13.5);
        ctx.quadraticCurveTo(cx + 15, 15.5, cx + 19, 20); ctx.lineTo(cx + 20.5, 25.5); ctx.quadraticCurveTo(cx + 23, 26, cx + 23.5, 31);
        ctx.lineTo(58, 33); ctx.lineTo(58, 0); ctx.lineTo(0, 0);
      } else if (st === 'medium') { // 앞머리 없는 가르마: 얼굴 양옆을 감쌈
        ctx.moveTo(0, 52); ctx.lineTo(0, 0); ctx.lineTo(58, 0); ctx.lineTo(58, 52); ctx.lineTo(cx + 20.5, 52);
        ctx.quadraticCurveTo(cx + 19.5, 27, cx + 3, 11); ctx.quadraticCurveTo(cx - 14, 15, cx - 18.5, 31); ctx.lineTo(cx - 20.5, 52);
      } else if (st === 'ponytail') { // 앞머리 + 옆은 단정히 넘김
        ctx.moveTo(0, 29); ctx.lineTo(cx - 23.5, 28); ctx.quadraticCurveTo(cx - 22, 21, cx - 17, 20.5);
        ctx.lineTo(cx - 13, 23.8); ctx.lineTo(cx - 9, 20.6); ctx.lineTo(cx - 4.5, 23.6); ctx.lineTo(cx, 20.4); ctx.lineTo(cx + 4.5, 23.6);
        ctx.lineTo(cx + 9, 20.6); ctx.lineTo(cx + 13, 23.8); ctx.lineTo(cx + 17, 20.5); ctx.quadraticCurveTo(cx + 22, 21, cx + 23.5, 28);
        ctx.lineTo(58, 29); ctx.lineTo(58, 0); ctx.lineTo(0, 0);
      } else { // bob: 둥근 앞머리 + 얼굴을 감싸는 옆머리
        ctx.moveTo(0, 46); ctx.lineTo(0, 0); ctx.lineTo(58, 0); ctx.lineTo(58, 46); ctx.lineTo(cx + 22.5, 46);
        ctx.quadraticCurveTo(cx + 20, 32, cx + 18.5, 22.5); ctx.lineTo(cx + 13.5, 23.8); ctx.lineTo(cx + 10, 21);
        ctx.lineTo(cx + 5, 24); ctx.lineTo(cx, 21.2); ctx.lineTo(cx - 5, 24); ctx.lineTo(cx - 10, 21); ctx.lineTo(cx - 13.5, 23.8);
        ctx.lineTo(cx - 18.5, 22.5); ctx.quadraticCurveTo(cx - 20, 32, cx - 22.5, 46);
      }
      ctx.closePath(); ctx.fillStyle = f; ctx.fill();
      ctx.restore();
      if (st === 'quiff') { // 낮고 둥근 볼륨 (뾰족하지 않게)
        ctx.beginPath(); ctx.moveTo(cx - 13, 11.5); ctx.quadraticCurveTo(cx - 8, 4.6, cx + 1, 4.8); ctx.quadraticCurveTo(cx + 9, 5, cx + 12.5, 9.5); ctx.quadraticCurveTo(cx, 8.5, cx - 13, 11.5);
        ctx.fillStyle = f; ctx.fill();
      }
      if (st === 'medium') { // 어깨에 닿는 옆머리 끝
        ctx.fillStyle = f;
        ctx.beginPath(); ctx.moveTo(cx - 22.5, 40); ctx.lineTo(cx - 17.5, 40); ctx.lineTo(cx - 17, 51); ctx.lineTo(cx - 19.6, 49); ctx.lineTo(cx - 22, 52.5); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx + 22.5, 40); ctx.lineTo(cx + 17.5, 40); ctx.lineTo(cx + 17, 51); ctx.lineTo(cx + 19.6, 49); ctx.lineTo(cx + 22, 52.5); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx + 3, 7.5); ctx.lineTo(cx + 3, 11.5); ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 0.9; ctx.stroke();
      }
      if (st === 'ponytail') tieBand(ctx, cx + 20.5, 21.5, 3.6, 6);
      gloss(ctx, cx - 9.5, 11.5);
      return;
    }
    // ---- side (오른쪽을 봄) ----
    clipHead(ctx, cx + 0.5, st === 'crew' ? 0.7 : 1.3);
    ctx.beginPath();
    if (st === 'quiff') {
      ctx.moveTo(58, 21); ctx.quadraticCurveTo(cx + 20, 15, cx + 15, 16.5); ctx.lineTo(cx + 11, 14.2); ctx.lineTo(cx + 8, 17);
      ctx.quadraticCurveTo(cx, 19, cx - 4, 26); ctx.quadraticCurveTo(cx - 8, 31, cx - 9.5, 39); ctx.lineTo(0, 39); ctx.lineTo(0, 0); ctx.lineTo(58, 0);
    } else if (st === 'crew') {
      ctx.moveTo(58, 20); ctx.quadraticCurveTo(cx + 20, 16.5, cx + 13, 17.4); ctx.lineTo(cx + 9, 18.6); ctx.lineTo(cx + 5, 17.6);
      ctx.quadraticCurveTo(cx - 1, 20, cx - 4, 25); ctx.quadraticCurveTo(cx - 7, 29, cx - 8.5, 35); ctx.lineTo(0, 35); ctx.lineTo(0, 0); ctx.lineTo(58, 0);
    } else if (st === 'wave') {
      ctx.moveTo(58, 25); ctx.quadraticCurveTo(cx + 23, 21, cx + 20, 23); ctx.lineTo(cx + 17.5, 26); ctx.quadraticCurveTo(cx + 15, 21, cx + 12, 20.5);
      ctx.lineTo(cx + 9.5, 23.5); ctx.quadraticCurveTo(cx + 6, 17, cx + 1, 20); ctx.quadraticCurveTo(cx - 6, 27, cx - 9.5, 39); ctx.lineTo(0, 39); ctx.lineTo(0, 0); ctx.lineTo(58, 0);
    } else if (st === 'medium') {
      ctx.moveTo(58, 17); ctx.quadraticCurveTo(cx + 15, 10, cx + 6, 15); ctx.quadraticCurveTo(cx, 22, cx - 1, 51); ctx.lineTo(0, 51); ctx.lineTo(0, 0); ctx.lineTo(58, 0);
    } else if (st === 'ponytail') {
      ctx.moveTo(58, 25); ctx.quadraticCurveTo(cx + 22, 20, cx + 17, 21); ctx.lineTo(cx + 14, 23.8); ctx.lineTo(cx + 11, 20.6);
      ctx.lineTo(cx + 7.5, 23.4); ctx.lineTo(cx + 3, 20); ctx.quadraticCurveTo(cx - 4, 25, cx - 8.5, 38); ctx.lineTo(0, 38); ctx.lineTo(0, 0); ctx.lineTo(58, 0);
    } else {
      ctx.moveTo(58, 25); ctx.quadraticCurveTo(cx + 22, 21, cx + 17, 22); ctx.lineTo(cx + 14, 24.2); ctx.lineTo(cx + 10.5, 21.4);
      ctx.lineTo(cx + 7, 24); ctx.lineTo(cx + 3, 21.5); ctx.quadraticCurveTo(cx, 30, cx - 1, 46); ctx.lineTo(0, 46); ctx.lineTo(0, 0); ctx.lineTo(58, 0);
    }
    ctx.closePath(); ctx.fillStyle = f; ctx.fill();
    ctx.restore();
    if (st === 'quiff') { ctx.beginPath(); ctx.moveTo(cx - 4, 9.5); ctx.quadraticCurveTo(cx + 6, 3.8, cx + 16, 7.5); ctx.quadraticCurveTo(cx + 13, 12, cx + 5, 11.5); ctx.closePath(); ctx.fillStyle = f; ctx.fill(); }
    if (st === 'medium') { ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(cx - 8, 40); ctx.lineTo(cx + 1, 40); ctx.lineTo(cx + 1.5, 50); ctx.lineTo(cx - 2, 48); ctx.lineTo(cx - 5, 52); ctx.lineTo(cx - 8, 49); ctx.closePath(); ctx.fill(); }
    if (st === 'ponytail') tieBand(ctx, cx - 16.5, 19, 4.4, 6.5);
    gloss(ctx, cx - 6, 12);
  }

  // ---------- 몸 (남녀 공통의 단순한 긴팔 상의 + 짙은 바지 + 둥근 신발) ----------
  function body(ctx, o) {
    var c = o.color, dir = o.dir, cx = CX;
    var lf = 0, rf = 0, sw = 0;
    if (o.frame === 'w1') { lf = -1.4; rf = 0.4; sw = 1; }
    if (o.frame === 'w2') { lf = 0.4; rf = -1.4; sw = -1; }
    function shoe(x, y, rx) {
      ell(ctx, x, y, rx, 2.2);
      fillWith(ctx, lin(ctx, 0, y - 2.2, 0, y + 2.2, [[0, shade(SHOE, 0.2)], [1, shade(SHOE, -0.15)]]));
    }
    function arm(x, y) {
      ell(ctx, x, y, 2.5, 3.1, 0.15);
      fillWith(ctx, lin(ctx, x - 3, y - 3, x + 3, y + 3, [[0, shade(c, 0.18)], [1, shade(c, -0.15)]]));
      ell(ctx, x - 0.2, y + 2.9, 1.9, 1.8);
      fillWith(ctx, rad(ctx, x, y + 2.9, 2.3, [[0, SKIN_L], [1, SKIN_D]], x - 0.6, y + 2.3));
    }
    if (dir === 'side') {
      shoe(cx - 1.8 + sw * 1.4, 58.6 + Math.min(0, lf), 3.9);
      shoe(cx + 2.2 - sw * 1.4, 58.6 + Math.min(0, rf), 3.9);
      rr(ctx, cx - 4.2, 53, 8.4, 4.4, 2); ctx.fillStyle = PANTS; ctx.fill();
    } else {
      shoe(cx - 3.9, 58.6 + lf, 3.4);
      shoe(cx + 3.9, 58.6 + rf, 3.4);
      rr(ctx, cx - 6.2, 53, 12.4, 4.4, 2); ctx.fillStyle = PANTS; ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(cx - 0.3, 54, 0.6, 3.4);
    }
    if (dir !== 'side') { arm(cx - 8.2, 48.6 + sw * 0.6); arm(cx + 8.2, 48.6 - sw * 0.6); }
    var tw = dir === 'side' ? 11.5 : 14.4, tx = cx - tw / 2;
    rr(ctx, tx, 45.5, tw, 9, 4.6);
    fillWith(ctx, lin(ctx, tx, 45.5, tx + tw, 54.5, [[0, shade(c, 0.22)], [0.55, c], [1, shade(c, -0.18)]]));
    if (dir === 'down') { ell(ctx, cx, 46.6, 2.6, 1.3); ctx.fillStyle = '#FFFFFF'; ctx.fill(); } // 작은 흰색 목 포인트
    if (dir === 'side') { ell(ctx, cx + 4.2, 46.6, 1.4, 1); ctx.fillStyle = '#FFFFFF'; ctx.fill(); arm(cx + sw * 1.4, 48.8); }
  }

  function head(ctx, o) {
    var st = o.hair || (o.gender === 'F' ? 'bob' : 'crew'), dir = o.dir, cx = CX;
    var col = HAIR[st], fc = FACE[o.id] || DEFAULT_FACE, expr = o.expr, puff = expr === 'puff';
    var earsVisible = st !== 'medium' && st !== 'bob';
    var ey = 33;
    if (dir === 'up') {
      hairBack(ctx, st, dir, col);
      if (earsVisible) { ear(ctx, cx - 23.2, 32); ear(ctx, cx + 23.2, 32); }
      headSkin(ctx, cx, false);
      hairFront(ctx, st, dir, col);
      return;
    }
    if (dir === 'down') {
      if (earsVisible) { ear(ctx, cx - 23.2, 32); ear(ctx, cx + 23.2, 32); }
      headSkin(ctx, cx, puff);
      hairFront(ctx, st, dir, col);
      blush(ctx, cx - 14, 38.5, puff); blush(ctx, cx + 14, 38.5, puff);
      var eyes = [{ x: cx - fc.gap, y: ey, side: -1 }, { x: cx + fc.gap, y: ey, side: 1 }];
      drawBrows(ctx, eyes, expr, fc, col);
      drawEyes(ctx, eyes, expr, fc);
      ell(ctx, cx, 36.6, 0.9, 0.65); ctx.fillStyle = 'rgba(220,145,120,0.7)'; ctx.fill(); // 아주 작은 코
      drawMouth(ctx, cx, 39.6, expr, fc);
      if (expr === 'surprised' || puff) {
        ctx.beginPath(); ctx.moveTo(cx + 17, 16); ctx.quadraticCurveTo(cx + 19.6, 20.2, cx + 17, 21.2); ctx.quadraticCurveTo(cx + 14.4, 20.2, cx + 17, 16);
        ctx.fillStyle = 'rgba(120,200,255,0.95)'; ctx.fill();
      }
    } else { // side
      headSkin(ctx, cx + 0.5, puff);
      hairFront(ctx, st, dir, col);
      if (earsVisible) ear(ctx, cx - 4, 32);
      blush(ctx, cx + 13.5, 38.5, puff);
      var se = [{ x: cx + 12, y: ey, side: -1 }];
      drawBrows(ctx, se, expr, fc, col);
      drawEyes(ctx, se, expr, fc);
      ell(ctx, cx + 20, 36.4, 0.9, 0.75); ctx.fillStyle = 'rgba(220,145,120,0.8)'; ctx.fill();
      drawMouth(ctx, cx + 16.2, 39.8, expr, fc);
      if (expr === 'surprised' || puff) {
        ctx.beginPath(); ctx.moveTo(cx + 3, 15); ctx.quadraticCurveTo(cx + 5.6, 19.2, cx + 3, 20.2); ctx.quadraticCurveTo(cx + 0.4, 19.2, cx + 3, 15);
        ctx.fillStyle = 'rgba(120,200,255,0.95)'; ctx.fill();
      }
    }
  }

  function drawCharacter(ctx, o) {
    var st = o.hair || (o.gender === 'F' ? 'bob' : 'crew');
    // 앞/옆 방향에서 뒷머리(중단발·단발·포니테일)는 몸 뒤에 그린다
    if (o.dir !== 'up') hairBack(ctx, st, o.dir, HAIR[st]);
    body(ctx, o);
    head(ctx, o);
  }

  function characterCanvas(charDef, dir, frame, expr, r) {
    var k = canvas(CH_W, CH_H, r);
    drawCharacter(k.ctx, { id: charDef.id, gender: charDef.gender, hair: charDef.hair, color: charDef.color, dir: dir, frame: frame || 'idle', expr: expr || 'normal' });
    return k.c;
  }

  // ======================================================================
  // 탈것 (캐릭터와 같은 58x62 좌표계, 발밑 기준점 동일) — back: 캐릭터 뒤 / front: 캐릭터 앞
  // ======================================================================
  var RIDE_LIFT = { chair: 7, cart: 6, sojubox: 2, robovac: 5, board: 4 };
  function wheel(ctx, x, y, r) { ell(ctx, x, y, r, r * 0.9); ctx.fillStyle = '#3A3F4D'; ctx.fill(); ell(ctx, x - r * 0.3, y - r * 0.3, r * 0.35, r * 0.3); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill(); }
  function drawRide(ctx, type, dir, layer) {
    var cx = CX, side = dir === 'side', up = dir === 'up';
    var hw = side ? 0.8 : 1; // 측면은 폭을 약간 줄임
    if (type === 'chair') {
      var seatC = '#3E4C6E';
      var backrest = function () { rr(ctx, side ? cx - 13 : cx - 9.5, side ? 33 : 35, side ? 6 : 19, 17, 6); fillWith(ctx, lin(ctx, 0, 33, 0, 52, [[0, shade(seatC, 0.2)], [1, shade(seatC, -0.1)]])); };
      if (layer === 'back') { if (!up) backrest(); return; }
      ell(ctx, cx, 59.6, 11 * hw, 2.4); ctx.fillStyle = '#9AA3B5'; ctx.fill();
      wheel(ctx, cx - 9 * hw, 60.2, 1.7); wheel(ctx, cx + 9 * hw, 60.2, 1.7); if (!side) { wheel(ctx, cx - 3.5, 61, 1.6); wheel(ctx, cx + 3.5, 61, 1.6); }
      ctx.fillStyle = '#B8C0CE'; ctx.fillRect(cx - 1.2, 55.5, 2.4, 4);
      rr(ctx, cx - 11 * hw, 51.5, 22 * hw, 5, 2.5); fillWith(ctx, lin(ctx, 0, 51.5, 0, 56.5, [[0, shade(seatC, 0.25)], [1, seatC]]));
      if (up) backrest();
    } else if (type === 'cart') {
      if (layer === 'back') { rr(ctx, cx - 12.5 * hw, 47.5, 25 * hw, 4.5, 2); ctx.fillStyle = '#AEB8C6'; ctx.fill(); return; }
      wheel(ctx, cx - 8.5 * hw, 60.4, 2); wheel(ctx, cx + 8.5 * hw, 60.4, 2);
      rr(ctx, cx - 12.5 * hw, 50, 25 * hw, 9.5, 3); fillWith(ctx, lin(ctx, 0, 50, 0, 59.5, [[0, '#F4F7FA'], [1, '#C3CCD8']]));
      rr(ctx, cx - 12.5 * hw, 54, 25 * hw, 2.4, 1); ctx.fillStyle = '#FFA52E'; ctx.fill();
      rr(ctx, cx - 11 * hw, 50.6, 22 * hw, 1.4, 0.7); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    } else if (type === 'sojubox') { // 바퀴 없는 초록색 플라스틱 박스, 캐릭터가 쏙 들어간 모습
      var g = '#4DB673', w = (side ? 22 : 27);
      if (layer === 'back') { rr(ctx, cx - w / 2, 44.5, w, 6, 2.5); ctx.fillStyle = shade(g, -0.3); ctx.fill(); return; }
      rr(ctx, cx - w / 2, 47.5, w, 13.3, 3); fillWith(ctx, lin(ctx, 0, 47.5, 0, 60.8, [[0, shade(g, 0.15)], [1, shade(g, -0.15)]]));
      ctx.fillStyle = shade(g, -0.32);
      for (var r = 0; r < 2; r++) for (var c = 0; c < (side ? 3 : 4); c++) rr(ctx, cx - w / 2 + 3.2 + c * ((w - 4) / (side ? 3 : 4)), 51.5 + r * 4.3, (w - 4) / (side ? 3 : 4) - 2.4, 2.6, 1.2), ctx.fill();
      rr(ctx, cx - w / 2, 47.5, w, 2.2, 1.1); ctx.fillStyle = shade(g, 0.35); ctx.fill();
      if (!up) { // 작은 손만 밖으로
        [cx - w / 2 + 3.5, cx + w / 2 - 3.5].forEach(function (hx, i) { if (side && i === 0) return; ell(ctx, hx, 47.6, 2.1, 1.9); fillWith(ctx, rad(ctx, hx, 47.6, 2.4, [[0, SKIN_L], [1, SKIN_D]], hx - 0.6, 47)); });
      }
    } else if (type === 'robovac') {
      if (layer === 'back') return;
      ell(ctx, cx, 58.6, 14 * hw, 4.4); ctx.fillStyle = '#8C96A8'; ctx.fill();
      ell(ctx, cx, 57.2, 14 * hw, 4.2); fillWith(ctx, rad(ctx, cx, 57, 15, [[0, '#FFFFFF'], [1, '#C9D0DC']], cx - 5, 55.5));
      ell(ctx, cx + 9 * hw, 57.2, 1.4, 1); ctx.fillStyle = '#4FC3F7'; ctx.fill(); // 탑승용: 파란 표시등
    } else if (type === 'board') {
      if (layer === 'back') { ell(ctx, cx, 60, 15 * hw, 3.6); ctx.fillStyle = rad(ctx, cx, 60, 15, [[0, 'rgba(255,110,220,0.45)'], [1, 'rgba(150,100,255,0)']]); ctx.fill(); return; }
      wheel(ctx, cx - 8 * hw, 60.6, 1.4); wheel(ctx, cx + 8 * hw, 60.6, 1.4);
      rr(ctx, cx - 12.5 * hw, 56.4, 25 * hw, 3.6, 1.8); fillWith(ctx, lin(ctx, cx - 12, 0, cx + 12, 0, [[0, '#7A4FD6'], [1, '#C04FC9']]));
      rr(ctx, cx - 11 * hw, 57.3, 22 * hw, 1, 0.5); ctx.fillStyle = '#FF9BEA'; ctx.fill();
    }
  }
  function rideCanvas(type, dir, layer) {
    var k = canvas(CH_W, CH_H);
    drawRide(k.ctx, type, dir, layer);
    return k.c;
  }
  // 아이템 아이콘용 미니 탈것
  function rideIcon(ctx, type, cx, cy) {
    ctx.save(); ctx.translate(cx - 29 * 0.62, cy - 56 * 0.62); ctx.scale(0.62, 0.62);
    drawRide(ctx, type, 'down', 'back'); drawRide(ctx, type, 'down', 'front');
    if (type === 'chair') { rr(ctx, CX - 9.5, 35, 19, 17, 6); ctx.fillStyle = '#4A5A80'; ctx.fill(); drawRide(ctx, type, 'down', 'front'); }
    ctx.restore();
  }

  // ---------- 기믹 연출 텍스처 ----------
  function sprayCanvas() { // 정수기 분출: 피해 물줄기와 구분되는 점선형 물보라
    var k = canvas(T, T), ctx = k.ctx;
    var rnd = seeded(21);
    for (var i = 0; i < 16; i++) { ell(ctx, 6 + rnd() * 36, 8 + rnd() * 32, 1.5 + rnd() * 2.6, 1.5 + rnd() * 2.6); ctx.fillStyle = 'rgba(120,205,255,' + (0.45 + rnd() * 0.4) + ')'; ctx.fill(); }
    rr(ctx, 4, 4, T - 8, T - 8, 10); ctx.strokeStyle = 'rgba(120,205,255,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    return k.c;
  }
  function soupCanvas() {
    var k = canvas(T, T), ctx = k.ctx;
    rr(ctx, 2, 2, T - 4, T - 4, 10); ctx.fillStyle = 'rgba(240,190,110,0.38)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,0.6)'; ctx.lineWidth = 1.4;
    for (var i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(8, 14 + i * 10); ctx.quadraticCurveTo(24, 10 + i * 10, 40, 14 + i * 10); ctx.stroke(); }
    return k.c;
  }
  function chevronCanvas() {
    var k = canvas(T, T), ctx = k.ctx;
    ctx.strokeStyle = 'rgba(170,110,40,0.75)'; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(18, 14); ctx.lineTo(28, 24); ctx.lineTo(18, 34); ctx.stroke();
    return k.c;
  }
  function heatCanvas() {
    var k = canvas(T, T), ctx = k.ctx;
    rr(ctx, 3, 3, T - 6, T - 6, 8); ctx.strokeStyle = 'rgba(255,90,40,0.85)'; ctx.lineWidth = 2.4; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    rr(ctx, 3, 3, T - 6, T - 6, 8); ctx.fillStyle = 'rgba(255,120,60,0.16)'; ctx.fill();
    return k.c;
  }
  function glowCanvas(color) {
    var k = canvas(96, 96), ctx = k.ctx;
    ell(ctx, 48, 48, 46, 40); ctx.fillStyle = rad(ctx, 48, 48, 46, [[0, rgba(color, 0.75)], [0.6, rgba(color, 0.35)], [1, rgba(color, 0)]]); ctx.fill();
    return k.c;
  }

  // ======================================================================
  // 물풍선 / 물줄기 / 감금 물방울
  // ======================================================================
  function balloonCanvas() {
    var k = canvas(44, 46), ctx = k.ctx;
    var cx = 22, cy = 26, r = 16.5;
    ell(ctx, cx, cy, r, r * 0.97);
    fillWith(ctx, rad(ctx, cx, cy, r * 1.05, [[0, 'rgba(235,250,255,0.96)'], [0.35, 'rgba(140,220,255,0.88)'], [0.8, 'rgba(50,170,240,0.9)'], [1, 'rgba(30,130,215,0.95)']], cx - 6, cy - 7));
    // 내부 반사광
    ctx.save(); ell(ctx, cx, cy, r, r * 0.97); ctx.clip();
    ell(ctx, cx + 5, cy + 9, 11, 5, -0.5); ctx.fillStyle = 'rgba(200,245,255,0.35)'; ctx.fill();
    ctx.restore();
    ell(ctx, cx - 6.5, cy - 7, 5.5, 3.4, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    ell(ctx, cx + 1, cy - 11.5, 1.6, 1.1); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
    // 매듭
    ctx.beginPath(); ctx.moveTo(cx - 3, cy - r + 1.5); ctx.quadraticCurveTo(cx, cy - r - 4, cx + 3, cy - r + 1.5); ctx.closePath();
    fillWith(ctx, lin(ctx, 0, cy - r - 4, 0, cy - r + 2, [[0, '#7FD3FF'], [1, '#2E9BE0']]));
    ell(ctx, cx, cy - r - 3.6, 2, 1.4); ctx.fillStyle = '#40A8EA'; ctx.fill();
    return k.c;
  }

  function flameCanvas(kind) {
    var k = canvas(T, T), ctx = k.ctx;
    var core = 'rgba(255,255,255,0.95)';
    if (kind === 'center') {
      ell(ctx, 24, 24, 21, 21);
      fillWith(ctx, rad(ctx, 24, 24, 22, [[0, core], [0.35, 'rgba(190,240,255,0.95)'], [0.75, 'rgba(70,190,250,0.85)'], [1, 'rgba(60,170,245,0)']]));
      for (var i = 0; i < 8; i++) {
        var a = i * Math.PI / 4 + 0.3;
        ell(ctx, 24 + Math.cos(a) * 15, 24 + Math.sin(a) * 15, 4.5, 4.5);
        ctx.fillStyle = 'rgba(210,245,255,0.8)'; ctx.fill();
      }
      ell(ctx, 18, 18, 4, 2.6, -0.6); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    } else {
      var tip = kind === 'tip';
      ctx.beginPath();
      if (tip) { ctx.moveTo(0, 9); ctx.lineTo(26, 9); ctx.quadraticCurveTo(46, 9, 46, 24); ctx.quadraticCurveTo(46, 39, 26, 39); ctx.lineTo(0, 39); ctx.closePath(); }
      else rr(ctx, -6, 9, 60, 30, 13);
      fillWith(ctx, lin(ctx, 0, 9, 0, 39, [[0, 'rgba(90,195,250,0.75)'], [0.3, 'rgba(180,238,255,0.92)'], [0.5, core], [0.7, 'rgba(180,238,255,0.92)'], [1, 'rgba(70,175,240,0.8)']]));
      // 거품
      var rnd = seeded(kind === 'tip' ? 7 : 3);
      for (var j = 0; j < 7; j++) {
        ell(ctx, rnd() * 44 + 2, 12 + rnd() * 24, 1.2 + rnd() * 2.2, 1.2 + rnd() * 2.2);
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(0, 14, tip ? 30 : 48, 2);
    }
    return k.c;
  }

  function bubbleCanvas() {
    var k = canvas(64, 64), ctx = k.ctx;
    ell(ctx, 32, 32, 29, 29);
    fillWith(ctx, rad(ctx, 32, 32, 30, [[0, 'rgba(220,248,255,0.12)'], [0.75, 'rgba(150,225,255,0.3)'], [0.95, 'rgba(90,195,250,0.6)'], [1, 'rgba(255,255,255,0.8)']], 24, 22));
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
    ell(ctx, 20, 18, 8, 4.5, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
    ell(ctx, 45, 47, 5, 2.2, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fill();
    ell(ctx, 30, 9, 1.8, 1.2); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    return k.c;
  }

  // ======================================================================
  // 아이템 (공통 토큰 + 장난감 오브젝트)
  // ======================================================================
  var ITEM_TINT = { balloon: '#BFE8FF', water: '#C9F1FF', coffee: '#F5DEC4', needle: '#FFD1D6', helmet: '#FFF0B8', shoes: '#D7E6FF', ride: '#E7DDFF' };

  function drawItemObject(ctx, type, cx, cy) {
    if (type.indexOf('ride_') === 0) { rideIcon(ctx, type.slice(5), cx, cy + 2); return; }
    switch (type) {
      case 'balloon': {
        ell(ctx, cx, cy + 1, 9.5, 9.3);
        fillWith(ctx, rad(ctx, cx, cy + 1, 10, [[0, 'rgba(240,252,255,1)'], [0.4, '#8FDAFF'], [1, '#2491DB']], cx - 3.5, cy - 3));
        ell(ctx, cx - 3.6, cy - 2.6, 3, 1.9, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx - 2, cy - 7.8); ctx.quadraticCurveTo(cx, cy - 11, cx + 2, cy - 7.8); ctx.fillStyle = '#3BA3E6'; ctx.fill();
        ell(ctx, cx + 7, cy + 6.5, 4.2, 4.2); ctx.fillStyle = '#FF8A3D'; ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillRect(cx + 4.8, cy + 6, 4.4, 1.2); ctx.fillRect(cx + 6.4, cy + 4.3, 1.2, 4.4);
        break;
      }
      case 'water': {
        rr(ctx, cx - 7.5, cy - 6, 15, 16, 5);
        fillWith(ctx, lin(ctx, cx - 8, 0, cx + 8, 0, [[0, 'rgba(160,225,255,0.95)'], [0.4, 'rgba(225,248,255,0.95)'], [1, 'rgba(90,180,240,0.95)']]));
        ctx.save(); rr(ctx, cx - 7.5, cy - 6, 15, 16, 5); ctx.clip();
        ctx.beginPath(); ctx.moveTo(cx - 8, cy - 1); ctx.quadraticCurveTo(cx - 3, cy - 3, cx, cy - 1); ctx.quadraticCurveTo(cx + 4, cy + 1, cx + 8, cy - 1); ctx.lineTo(cx + 8, cy + 11); ctx.lineTo(cx - 8, cy + 11); ctx.closePath();
        ctx.fillStyle = 'rgba(40,150,230,0.55)'; ctx.fill(); ctx.restore();
        rr(ctx, cx - 3.5, cy - 10.5, 7, 5, 1.5); ctx.fillStyle = '#2E86DE'; ctx.fill();
        rr(ctx, cx - 4.5, cy - 7, 9, 2, 1); ctx.fillStyle = '#1F6DBA'; ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(cx - 5.5, cy - 4, 1.8, 11);
        break;
      }
      case 'coffee': {
        ctx.beginPath(); ctx.moveTo(cx - 7, cy - 5); ctx.lineTo(cx + 7, cy - 5); ctx.lineTo(cx + 5.2, cy + 10); ctx.lineTo(cx - 5.2, cy + 10); ctx.closePath();
        fillWith(ctx, lin(ctx, cx - 7, 0, cx + 7, 0, [[0, '#FFFFFF'], [1, '#E3DDD6']]));
        ctx.beginPath(); ctx.moveTo(cx - 6.6, cy - 0.5); ctx.lineTo(cx + 6.6, cy - 0.5); ctx.lineTo(cx + 6, cy + 5); ctx.lineTo(cx - 6, cy + 5); ctx.closePath();
        ctx.fillStyle = '#A8693F'; ctx.fill();
        ell(ctx, cx, cy + 2.2, 2, 1.4); ctx.fillStyle = '#F4E2C8'; ctx.fill();
        rr(ctx, cx - 8, cy - 8, 16, 3.6, 1.8); ctx.fillStyle = '#5B3A29'; ctx.fill();
        rr(ctx, cx - 5, cy - 9.8, 10, 2.4, 1.2); ctx.fillStyle = '#6E4732'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx - 2, cy - 11.5); ctx.quadraticCurveTo(cx - 4, cy - 14, cx - 2, cy - 16); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + 2.2, cy - 11.5); ctx.quadraticCurveTo(cx + 0.2, cy - 14, cx + 2.2, cy - 16); ctx.stroke();
        break;
      }
      case 'needle': {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.6);
        rr(ctx, -0.9, 2, 1.8, 11, 0.9); fillWith(ctx, lin(ctx, -1, 0, 1, 0, [[0, '#F4F7FA'], [1, '#8E99A6']]));
        rr(ctx, -4, -1, 8, 4, 1.5); ctx.fillStyle = '#E0434E'; ctx.fill();
        ctx.restore();
        sphere(ctx, cx - 1.5, cy - 3, 7.5, '#F0505C');
        break;
      }
      case 'helmet': {
        ell(ctx, cx, cy + 6, 13, 3.6); fillWith(ctx, lin(ctx, 0, cy + 2, 0, cy + 10, [[0, '#FFD54A'], [1, '#E3A815']]));
        ctx.beginPath(); ctx.moveTo(cx - 10, cy + 5); ctx.quadraticCurveTo(cx - 10, cy - 10, cx, cy - 10); ctx.quadraticCurveTo(cx + 10, cy - 10, cx + 10, cy + 5); ctx.closePath();
        fillWith(ctx, rad(ctx, cx, cy, 14, [[0, '#FFF3B5'], [0.45, '#FFD230'], [1, '#E09E10']], cx - 4, cy - 6));
        rr(ctx, cx - 1.8, cy - 10, 3.6, 15, 1.6); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
        ell(ctx, cx - 5, cy - 4, 2.6, 1.6, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
        break;
      }
      case 'shoes': {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.35);
        ell(ctx, 0, 1, 7, 11.5); fillWith(ctx, lin(ctx, -7, 0, 7, 0, [[0, '#FFFFFF'], [1, '#D9DEE6']]));
        ell(ctx, 0, 1.5, 5, 9); ctx.fillStyle = '#F2F4F8'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(-6.6, -5); ctx.quadraticCurveTo(0, -12, 6.6, -5); ctx.lineTo(6.2, 0); ctx.quadraticCurveTo(0, -4, -6.2, 0); ctx.closePath();
        fillWith(ctx, lin(ctx, 0, -10, 0, 0, [[0, '#5A8DEE'], [1, '#2F62C8']]));
        ell(ctx, -2, -6, 2, 1, -0.3); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
        ctx.restore();
        break;
      }
    }
  }

  function itemCanvas(type) {
    var k = canvas(40, 42), ctx = k.ctx;
    ell(ctx, 21, 37, 12, 3.4); ctx.fillStyle = 'rgba(40,30,60,0.18)'; ctx.fill();
    var tint = ITEM_TINT[type.indexOf('ride_') === 0 ? 'ride' : type] || '#FFFFFF';
    ell(ctx, 20, 19, 17, 17);
    fillWith(ctx, rad(ctx, 20, 19, 18, [[0, '#FFFFFF'], [0.55, tint], [1, shade(tint, -0.18)]], 14, 12));
    ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    drawItemObject(ctx, type, 20, 20);
    ell(ctx, 12.5, 10.5, 4.5, 2.4, -0.7); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
    return k.c;
  }

  // ======================================================================
  // 가구 / 장애물
  // ======================================================================
  var FURN_H = {
    desk: 18, compdesk: 18, partition: 34, printer: 30, cabinet: 34,
    bed: 12, bookshelf: 46, sofa: 18, table: 16, armchair: 18,
    speaker: 42, bar: 26, djbooth: 24, dispenser: 26,
    diningtable: 16, servingcounter: 22, waterstation: 30,
    grilltable: 16, fridge: 44
  };
  var EXTRA = 30; // 위쪽 소품 여유 공간

  function monitor(ctx, x, y, w, screen) {
    rr(ctx, x + w / 2 - 2, y - 2, 4, 6, 1); ctx.fillStyle = '#CBD2DA'; ctx.fill();
    ell(ctx, x + w / 2, y + 4.5, 6, 1.8); ctx.fillStyle = '#B8C0CA'; ctx.fill();
    rr(ctx, x, y - 17, w, 15, 2.5); ctx.fillStyle = '#3A4150'; ctx.fill();
    rr(ctx, x + 1.6, y - 15.4, w - 3.2, 11.8, 1.6);
    fillWith(ctx, lin(ctx, x, y - 15, x + w, y - 4, [[0, shade(screen, 0.35)], [1, screen]]));
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x + 3, y - 13.5, w * 0.35, 1.4); ctx.fillRect(x + 3, y - 11, w * 0.5, 1.2);
  }
  function plant(ctx, x, y, s) {
    s = s || 1;
    rr(ctx, x - 5 * s, y - 7 * s, 10 * s, 8 * s, 2.5 * s); fillWith(ctx, lin(ctx, x - 5 * s, 0, x + 5 * s, 0, [[0, '#F7F3EC'], [1, '#D9D0C2']]));
    [[-4, -12, 5], [3.5, -13, 5.2], [0, -17, 5.5], [-1, -10, 4]].forEach(function (l) {
      ell(ctx, x + l[0] * s, y + l[1] * s, l[2] * s, l[2] * s * 0.85);
      fillWith(ctx, rad(ctx, x + l[0] * s, y + l[1] * s, l[2] * s, [[0, '#8EE08A'], [1, '#3DA55A']], x + (l[0] - 1.5) * s, y + (l[1] - 1.5) * s));
    });
  }
  function mug(ctx, x, y, c) {
    rr(ctx, x - 3, y - 6, 6, 6.5, 1.6); ctx.fillStyle = c || '#FFFFFF'; ctx.fill();
    ctx.beginPath(); ctx.arc(x + 3.4, y - 3, 1.8, -1.2, 1.2); ctx.strokeStyle = c || '#FFFFFF'; ctx.lineWidth = 1.2; ctx.stroke();
    ell(ctx, x, y - 6, 3, 1); ctx.fillStyle = '#8A5A3C'; ctx.fill();
  }

  var FURN = {
    dispenser: function (ctx, W, D, H) { // 사무실 정수기
      box(ctx, 9, 6, W - 18, D - 8, H, '#F7FAFD', '#D7E2EE', 6);
      rr(ctx, 14, D - 2 - H + 6, 9, 5, 2); ctx.fillStyle = '#5AB8E6'; ctx.fill();
      rr(ctx, W - 23, D - 2 - H + 6, 9, 5, 2); ctx.fillStyle = '#FF8A5B'; ctx.fill();
      rr(ctx, 15, D - 2 - H + 18, W - 30, 4, 2); ctx.fillStyle = '#B9C6D6'; ctx.fill();
      rr(ctx, 13, -H - 20, W - 26, 26, 10);
      fillWith(ctx, lin(ctx, 13, 0, W - 13, 0, [[0, 'rgba(120,205,255,0.95)'], [0.45, 'rgba(225,248,255,0.95)'], [1, 'rgba(60,165,235,0.95)']]));
      ctx.save(); rr(ctx, 13, -H - 20, W - 26, 26, 10); ctx.clip(); ctx.fillStyle = 'rgba(40,150,230,0.35)'; ctx.fillRect(13, -H - 8, W - 26, 16); ctx.restore();
      rr(ctx, W / 2 - 4, -H - 24, 8, 5, 2); ctx.fillStyle = '#2E86DE'; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(16, -H - 16, 2, 16);
    },
    // ---------- 점심시간 ----------
    diningtable: function (ctx, W, D, H, opt) {
      box(ctx, 2, 4, W - 4, D - 6, H, '#FFF3DC', '#F2C9A0', 7);
      rr(ctx, 6, D - 2 - H + 3, W - 12, 3, 1.5); ctx.fillStyle = 'rgba(255,165,80,0.35)'; ctx.fill();
      var n = Math.round(W / T);
      for (var i = 0; i < n; i++) {
        var bx = i * T + 6, by = 8 - H;
        // 식판 위 밥·국·반찬
        rr(ctx, bx, by + 2, 36, 26, 5); ctx.fillStyle = '#E9EEF3'; ctx.fill();
        ell(ctx, bx + 9, by + 11, 6, 5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
        ell(ctx, bx + 9, by + 10, 4.6, 3.4); ctx.fillStyle = '#FFFDF6'; ctx.fill();
        ell(ctx, bx + 25, by + 11, 6, 5); ctx.fillStyle = '#C9773C'; ctx.fill();
        ell(ctx, bx + 25, by + 10.5, 4.4, 3.4); ctx.fillStyle = '#E8A05E'; ctx.fill();
        ell(ctx, bx + 7, by + 22, 3.6, 2.6); ctx.fillStyle = '#8ED16A'; ctx.fill();
        ell(ctx, bx + 16, by + 22, 3.6, 2.6); ctx.fillStyle = '#F2725B'; ctx.fill();
        ell(ctx, bx + 25, by + 22, 3.6, 2.6); ctx.fillStyle = '#FFD45C'; ctx.fill();
        ctx.fillStyle = '#B9C2CE'; ctx.fillRect(bx + 37, by + 4, 1.4, 20); ctx.fillRect(bx + 39.5, by + 4, 1.4, 20);
      }
    },
    servingcounter: function (ctx, W, D, H) {
      box(ctx, 0, 6, W, D - 6, H, '#E6ECF2', '#C9D3DE', 6);
      rr(ctx, 4, D - H + 4, W - 8, 4, 2); ctx.fillStyle = '#FFA52E'; ctx.fill();
      var cols = ['#FF8A5B', '#8ED16A', '#FFD45C', '#F2725B', '#C9773C'];
      var n = Math.round(W / T);
      for (var i = 0; i < n; i++) {
        var x = i * T + 6, y = 10 - H;
        rr(ctx, x, y, 36, 22, 4); ctx.fillStyle = '#9AA6B4'; ctx.fill();
        rr(ctx, x + 2, y + 2, 32, 18, 3); ctx.fillStyle = cols[i % cols.length]; ctx.fill();
        for (var k = 0; k < 5; k++) { ell(ctx, x + 7 + k * 6, y + 9 + (k % 2) * 4, 2.4, 2); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill(); }
      }
      // 투명 가림막
      rr(ctx, 2, -H - 16, W - 4, 12, 3); ctx.fillStyle = 'rgba(200,235,255,0.35)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1; ctx.stroke();
    },
    waterstation: function (ctx, W, D, H) {
      box(ctx, 8, 6, W - 16, D - 8, H, '#F5F8FB', '#D6E0EA', 6);
      rr(ctx, 13, -H - 14, W - 26, 22, 8);
      fillWith(ctx, lin(ctx, 13, 0, W - 13, 0, [[0, 'rgba(140,215,255,0.9)'], [0.4, 'rgba(225,248,255,0.95)'], [1, 'rgba(80,180,240,0.9)']]));
      rr(ctx, W / 2 - 4, -H - 18, 8, 5, 2); ctx.fillStyle = '#2E86DE'; ctx.fill();
      rr(ctx, 14, D - 2 - H + 8, 8, 6, 2); ctx.fillStyle = '#5AB8E6'; ctx.fill();
      rr(ctx, W - 22, D - 2 - H + 8, 8, 6, 2); ctx.fillStyle = '#FF8A5B'; ctx.fill();
      for (var i = 0; i < 3; i++) { rr(ctx, 12 + i * 8, 12 - H, 6, 7, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill(); }
    },
    // ---------- 회식 ----------
    grilltable: function (ctx, W, D, H) {
      ell(ctx, W / 2, D / 2 + 10, W / 2 - 5, D / 2 - 9); ctx.fillStyle = '#5A3523'; ctx.fill();
      rr(ctx, W / 2 - 6, D / 2 - H + 6, 12, H + 6, 3); ctx.fillStyle = '#4A2B1C'; ctx.fill();
      ell(ctx, W / 2, D / 2 - H, W / 2 - 3, D / 2 - 5);
      fillWith(ctx, rad(ctx, W / 2, D / 2 - H, W / 2, [[0, '#B67A4E'], [1, '#7A4A2E']], W / 3, D / 3 - H));
      ell(ctx, W / 2, D / 2 - H, W / 2 - 3, D / 2 - 5); ctx.strokeStyle = 'rgba(255,220,170,0.4)'; ctx.lineWidth = 1.2; ctx.stroke();
      // 불판
      var gx = W / 2, gy = D / 2 - H;
      ell(ctx, gx, gy, 19, 15); fillWith(ctx, rad(ctx, gx, gy, 19, [[0, '#5B5F6B'], [1, '#2B2D35']]));
      ell(ctx, gx, gy, 19, 15); ctx.strokeStyle = '#9AA0AE'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.save(); ell(ctx, gx, gy, 18, 14); ctx.clip();
      ctx.strokeStyle = 'rgba(160,165,180,0.45)'; ctx.lineWidth = 0.8;
      for (var i = -18; i <= 18; i += 4) { ctx.beginPath(); ctx.moveTo(gx + i, gy - 15); ctx.lineTo(gx + i, gy + 15); ctx.stroke(); }
      ctx.restore();
      // 삼겹살
      [[-8, -3, 0.4], [0, -6, -0.2], [7, 2, 0.3], [-3, 5, -0.4]].forEach(function (m) {
        ctx.save(); ctx.translate(gx + m[0], gy + m[1]); ctx.rotate(m[2]);
        rr(ctx, -6, -2.2, 12, 4.4, 2); fillWith(ctx, lin(ctx, 0, -2, 0, 2, [[0, '#F7B9A6'], [0.5, '#FFE6DA'], [1, '#C9775A']]));
        ctx.restore();
      });
      // 상추, 접시, 병, 잔 (브랜드 없음)
      ell(ctx, gx - 30, gy + 10, 7, 5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ell(ctx, gx - 31, gy + 9, 5, 3.4); ctx.fillStyle = '#7CCB5B'; ctx.fill();
      ell(ctx, gx - 29, gy + 10, 3.6, 2.4); ctx.fillStyle = '#A6E07E'; ctx.fill();
      ell(ctx, gx + 30, gy - 10, 6, 4.4); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ell(ctx, gx + 30, gy - 10, 3.4, 2.2); ctx.fillStyle = '#E8B84A'; ctx.fill();
      rr(ctx, gx + 26, gy + 2, 6, 16, 2.5); ctx.fillStyle = 'rgba(70,170,90,0.85)'; ctx.fill();
      rr(ctx, gx + 27.5, gy - 1, 3, 4, 1); ctx.fillStyle = '#2E8A4E'; ctx.fill();
      rr(ctx, gx - 34, gy - 12, 7, 10, 2); ctx.fillStyle = 'rgba(255,215,90,0.85)'; ctx.fill();
      rr(ctx, gx - 34, gy - 13, 7, 3, 1.5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    },
    fridge: function (ctx, W, D, H) {
      box(ctx, 4, 4, W - 8, D - 6, H, '#E9EEF3', '#C8D0DA', 6);
      var fy = D - 2 - H;
      rr(ctx, 8, fy + 4, W - 16, H - 8, 4); ctx.fillStyle = 'rgba(160,215,240,0.45)'; ctx.fill();
      for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++) {
        rr(ctx, 11 + c * 7, fy + 7 + r * 12, 4, 10, 1.5); ctx.fillStyle = r === 1 ? 'rgba(255,200,70,0.9)' : 'rgba(60,165,90,0.9)'; ctx.fill();
      }
      rr(ctx, W - 13, fy + 10, 2.4, 14, 1.2); ctx.fillStyle = '#9AA6B4'; ctx.fill();
      rr(ctx, 8, -H + 6, W - 16, 6, 2); ctx.fillStyle = '#E8564F'; ctx.fill();
    },
    desk: function (ctx, W, D, H, opt) {
      box(ctx, 0, 0, W, D, H, '#EED6AE', '#E8E2D6', 6);
      // 앞판 (모데스티 패널)
      rr(ctx, 6, D - H + 3, W - 12, H - 6, 3); ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fill();
      var n = Math.round(W / T);
      for (var i = 0; i < n; i++) {
        var bx = i * T;
        monitor(ctx, bx + 10, 8 - H + 6, 28, i % 2 ? '#7FD6C2' : '#86C6F0');
        rr(ctx, bx + 13, 24 - H + 2, 22, 6, 2); ctx.fillStyle = '#FAFBFC'; ctx.fill();
        ctx.fillStyle = '#D5DBE2'; for (var k = 0; k < 4; k++) ctx.fillRect(bx + 15 + k * 5, 26 - H + 2, 3.5, 1.2);
        if ((i + (opt.seed || 0)) % 2 === 0) mug(ctx, bx + 40, 30 - H + 4, '#FFFFFF');
        else { rr(ctx, bx + 37, 22 - H + 4, 7, 7, 1); ctx.fillStyle = '#FFE066'; ctx.fill(); }
        // 포스트잇
        rr(ctx, bx + 30, -H - 8, 5, 5, 0.8); ctx.fillStyle = i % 2 ? '#FFB3C7' : '#FFE873'; ctx.fill();
      }
    },
    compdesk: function (ctx, W, D, H) {
      box(ctx, 0, 0, W, D, H, '#E3E8EF', '#C9D1DC', 6);
      var n = Math.round(W / T);
      for (var i = 0; i < n; i++) {
        var bx = i * T;
        monitor(ctx, bx + 6, 10 - H + 4, 36, i % 2 ? '#8ED8C8' : '#9AD0F5');
        rr(ctx, bx + 12, 24 - H + 4, 24, 6, 2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
        ell(ctx, bx + 41, 28 - H + 3, 2.6, 3.2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      }
      // 본체
      rr(ctx, W - 20, D - H - 2, 14, H + 1, 3); ctx.fillStyle = '#5A6476'; ctx.fill();
      ell(ctx, W - 13, D - H + 3, 1.5, 1.5); ctx.fillStyle = '#7CF2C3'; ctx.fill();
    },
    partition: function (ctx, W, D, H) {
      box(ctx, 0, 0, W, D, H, '#F3F1EA', '#86D2BE', 5);
      rr(ctx, 4, D - H + 2, W - 8, H - 6, 3);
      fillWith(ctx, lin(ctx, 0, D - H, 0, D, [[0, '#9FE0CE'], [1, '#6FC2AC']]));
      // 패브릭 결
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (var y = D - H + 5; y < D - 4; y += 4) ctx.fillRect(6, y, W - 12, 1);
      // 윗면 패브릭
      rr(ctx, 4, -H + 4, W - 8, D - 8, 3); ctx.fillStyle = '#A7E3D3'; ctx.fill();
      // 포스트잇
      var cols = ['#FFE873', '#FFB3C7', '#A8DBFF'];
      for (var i = 0; i < Math.round(W / T) * 2; i++) {
        ctx.save(); ctx.translate(10 + i * 18, D - H + 8 + (i % 2) * 6); ctx.rotate((i % 3 - 1) * 0.12);
        rr(ctx, 0, 0, 8, 8, 1); ctx.fillStyle = cols[i % 3]; ctx.fill(); ctx.restore();
      }
    },
    printer: function (ctx, W, D, H) {
      box(ctx, 2, 2, W - 4, D - 4, H, '#F2F4F7', '#D7DCE3', 7);
      rr(ctx, 6, -H + 6, W - 12, D - 16, 4); ctx.fillStyle = '#BFC7D2'; ctx.fill();
      rr(ctx, 8, -H + 8, W - 16, D - 20, 3); ctx.fillStyle = '#5D6B80'; ctx.fill();
      rr(ctx, 30, D - 4 - H + 2, 12, 7, 2); ctx.fillStyle = '#2F3B4C'; ctx.fill();
      ell(ctx, 34, D - 4 - H + 5.5, 1.4, 1.4); ctx.fillStyle = '#6CF28F'; ctx.fill();
      rr(ctx, 8, D - H + 6, W - 26, 6, 1.5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(8, D - 6, W - 16, 1.4); ctx.fillRect(8, D - 11, W - 16, 1.2);
    },
    cabinet: function (ctx, W, D, H) {
      box(ctx, 3, 4, W - 6, D - 6, H, '#DDE2E9', '#C4CCD7', 5);
      for (var i = 0; i < 3; i++) {
        var y = D - 2 - H + 3 + i * (H - 4) / 3;
        rr(ctx, 6, y, W - 12, (H - 4) / 3 - 2, 2); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill();
        rr(ctx, W / 2 - 5, y + 3, 10, 2.4, 1.2); ctx.fillStyle = '#8D98A8'; ctx.fill();
      }
      plant(ctx, W / 2, 16 - H, 1);
    },
    bed: function (ctx, W, D, H) {
      // 헤드보드
      box(ctx, 0, 0, W, 10, H + 16, '#D9A877', '#C48F5E', 5);
      box(ctx, 0, 8, W, D - 8, H, '#C99566', '#B9824F', 6);
      // 매트리스 + 이불
      rr(ctx, 4, 10 - H - 2, W - 8, D - 14, 8); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      rr(ctx, 3, 10 - H + 22, W - 6, D - 36, 9);
      fillWith(ctx, lin(ctx, 0, 30 - H, 0, D - H, [[0, '#FFC9A8'], [1, '#F6A985']]));
      rr(ctx, 3, 10 - H + 22, W - 6, 7, 4); ctx.fillStyle = '#FFE1CF'; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      for (var i = 0; i < 4; i++) ell(ctx, 16 + i * 22, 58 - H + (i % 2) * 10, 3, 3), ctx.fill();
      // 베개
      for (var p = 0; p < 2; p++) { rr(ctx, 8 + p * (W / 2 - 4), 12 - H, W / 2 - 12, 14, 7); fillWith(ctx, lin(ctx, 0, 12 - H, 0, 26 - H, [[0, '#FFFFFF'], [1, '#E6E9F2']])); }
      // 잠자는 고양이
      var cx = W - 26, cy = D - H - 12;
      ell(ctx, cx, cy, 11, 8); fillWith(ctx, rad(ctx, cx, cy, 12, [[0, '#FFE2B8'], [1, '#F0A85A']], cx - 3, cy - 3));
      ell(ctx, cx - 8, cy - 2, 6, 5.4); fillWith(ctx, rad(ctx, cx - 8, cy - 2, 6, [[0, '#FFE6C4'], [1, '#F0A85A']], cx - 10, cy - 4));
      ctx.fillStyle = '#F0A85A';
      ctx.beginPath(); ctx.moveTo(cx - 13, cy - 5); ctx.lineTo(cx - 12, cy - 10); ctx.lineTo(cx - 9, cy - 6.5); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx - 7, cy - 6.5); ctx.lineTo(cx - 4.5, cy - 10); ctx.lineTo(cx - 3.5, cy - 5); ctx.fill();
      ctx.strokeStyle = '#6B4430'; ctx.lineWidth = 0.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 11, cy - 2); ctx.quadraticCurveTo(cx - 10, cy - 1, cx - 9, cy - 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 7, cy - 2); ctx.quadraticCurveTo(cx - 6, cy - 1, cx - 5, cy - 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 9, cy + 3); ctx.quadraticCurveTo(cx + 14, cy + 6, cx + 8, cy + 7); ctx.strokeStyle = '#E39445'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = '#7F8FB5'; ctx.font = 'bold 6px sans-serif'; ctx.fillText('z', cx + 4, cy - 10); ctx.font = 'bold 4.5px sans-serif'; ctx.fillText('z', cx + 9, cy - 14);
    },
    bookshelf: function (ctx, W, D, H, opt) {
      box(ctx, 3, 6, W - 6, D - 8, H, '#D9AE7E', '#C99A68', 4);
      var rows = 3, fh = (H - 6) / rows, cols = ['#F28B82', '#7FB3F5', '#FFD36E', '#8FD694', '#C3A6F2', '#FF9DBB'];
      var rnd = seeded((opt.seed || 1) * 31 + W);
      for (var r = 0; r < rows; r++) {
        var y = D - 2 - H + 3 + r * fh;
        rr(ctx, 6, y, W - 12, fh - 2.5, 1.5); ctx.fillStyle = '#9C6E45'; ctx.fill();
        var x = 7.5;
        while (x < W - 10) {
          var bw = 3 + rnd() * 3, bh = fh - 5 - rnd() * 4;
          rr(ctx, x, y + fh - 3 - bh, bw, bh, 0.8); ctx.fillStyle = cols[Math.floor(rnd() * cols.length)]; ctx.fill();
          x += bw + 0.8;
        }
      }
      if (D > T) { // 곰인형 + 책 더미 + 화분
        rr(ctx, 10, 52 - H, 22, 5, 1.5); ctx.fillStyle = '#7FB3F5'; ctx.fill();
        rr(ctx, 12, 47 - H, 19, 5, 1.5); ctx.fillStyle = '#F28B82'; ctx.fill();
        rr(ctx, 11, 42 - H, 20, 5, 1.5); ctx.fillStyle = '#FFD36E'; ctx.fill();
        plant(ctx, W / 2, 84 - H, 0.9);
        var bx = W / 2, by = 30 - H;
        ell(ctx, bx, by, 7, 6.5); fillWith(ctx, rad(ctx, bx, by, 8, [[0, '#E8C29B'], [1, '#B8875A']], bx - 2, by - 2));
        ell(ctx, bx, by - 8, 5.6, 5.2); fillWith(ctx, rad(ctx, bx, by - 8, 6, [[0, '#EBC7A2'], [1, '#B8875A']], bx - 2, by - 10));
        ell(ctx, bx - 4.5, by - 12, 2, 2); ell(ctx, bx + 4.5, by - 12, 2, 2); ctx.fillStyle = '#B8875A'; ell(ctx, bx - 4.5, by - 12, 2, 2); ctx.fill(); ell(ctx, bx + 4.5, by - 12, 2, 2); ctx.fill();
        ctx.fillStyle = INK; ell(ctx, bx - 2, by - 8.5, 0.8, 0.9); ctx.fill(); ell(ctx, bx + 2, by - 8.5, 0.8, 0.9); ctx.fill();
        ell(ctx, bx, by - 6.5, 1.6, 1.1); ctx.fillStyle = '#F4DCC4'; ctx.fill();
        ell(ctx, bx + 3, by - 15, 2.5, 1.6); ctx.fillStyle = '#FF8FB1'; ctx.fill();
      } else { // 스탠드 조명
        var lx = W / 2, ly = 26 - H;
        ell(ctx, lx, ly + 2, 6, 2); ctx.fillStyle = '#B98A5E'; ctx.fill();
        ctx.fillStyle = '#C9A074'; ctx.fillRect(lx - 0.8, ly - 14, 1.6, 16);
        ctx.beginPath(); ctx.moveTo(lx - 8, ly - 12); ctx.lineTo(lx + 8, ly - 12); ctx.lineTo(lx + 5, ly - 22); ctx.lineTo(lx - 5, ly - 22); ctx.closePath();
        fillWith(ctx, lin(ctx, 0, ly - 22, 0, ly - 12, [[0, '#FFF6D6'], [1, '#FFD98A']]));
        ell(ctx, lx, ly - 10, 10, 4); ctx.fillStyle = 'rgba(255,230,140,0.35)'; ctx.fill();
      }
    },
    sofa: function (ctx, W, D, H) {
      var c = '#F7B59A';
      box(ctx, 0, 0, W, 16, H + 16, shade(c, 0.05), shade(c, -0.1), 8);
      box(ctx, 2, 10, W - 4, D - 10, H, shade(c, 0.12), shade(c, -0.12), 8);
      var n = Math.round(W / T);
      for (var i = 0; i < n; i++) {
        rr(ctx, 9 + i * (W - 18) / n, 14 - H, (W - 18) / n - 2, D - 26, 6);
        fillWith(ctx, lin(ctx, 0, 14 - H, 0, D - 12 - H, [[0, '#FFD8C6'], [1, '#F7B59A']]));
      }
      box(ctx, -1, 8, 10, D - 10, H + 6, shade(c, 0.1), shade(c, -0.15), 5);
      box(ctx, W - 9, 8, 10, D - 10, H + 6, shade(c, 0.1), shade(c, -0.15), 5);
      rr(ctx, 14, 2 - H - 8, 14, 13, 5); ctx.fillStyle = '#FFF0B3'; ctx.fill();
      rr(ctx, W - 30, 2 - H - 6, 13, 12, 5); ctx.fillStyle = '#B9E3F5'; ctx.fill();
    },
    armchair: function (ctx, W, D, H) {
      var c = '#F3E4C8';
      box(ctx, 0, 0, W, 16, H + 14, shade(c, 0.05), shade(c, -0.12), 8);
      box(ctx, 2, 10, W - 4, D - 10, H, shade(c, 0.12), shade(c, -0.12), 8);
      rr(ctx, 10, 14 - H, W - 20, D - 26, 6); ctx.fillStyle = '#FFF6E6'; ctx.fill();
      box(ctx, -1, 8, 10, D - 10, H + 5, shade(c, 0.1), shade(c, -0.15), 5);
      box(ctx, W - 9, 8, 10, D - 10, H + 5, shade(c, 0.1), shade(c, -0.15), 5);
      rr(ctx, W / 2 - 8, 2 - H - 6, 16, 12, 5); ctx.fillStyle = '#FFB7C9'; ctx.fill();
    },
    table: function (ctx, W, D, H) {
      ell(ctx, W / 2, D / 2 + 8, W / 2 - 6, D / 2 - 8); ctx.fillStyle = '#B9875A'; ctx.fill();
      rr(ctx, W / 2 - 5, D / 2 - H + 6, 10, H + 6, 3); ctx.fillStyle = '#A8774C'; ctx.fill();
      ell(ctx, W / 2, D / 2 - H, W / 2 - 3, D / 2 - 5);
      fillWith(ctx, rad(ctx, W / 2, D / 2 - H, W / 2, [[0, '#F2D2A6'], [1, '#D9A973']], W / 3, D / 3 - H));
      ell(ctx, W / 2, D / 2 - H, W / 2 - 3, D / 2 - 5); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.2; ctx.stroke();
      // 접시와 머그잔
      ell(ctx, W / 2, D / 2 - H, 11, 8); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ell(ctx, W / 2 - 3, D / 2 - H - 1, 3.5, 3); ctx.fillStyle = '#F26D6D'; ctx.fill();
      ell(ctx, W / 2 + 3, D / 2 - H + 1, 3.5, 3); ctx.fillStyle = '#FFC14D'; ctx.fill();
      mug(ctx, W / 2 - 22, D / 2 - H + 2, '#FFE3EC');
      mug(ctx, W / 2 + 22, D / 2 - H - 6, '#DDF1FF');
    },
    speaker: function (ctx, W, D, H, opt) {
      box(ctx, 4, 4, W - 8, D - 6, H, '#4B3F6B', '#2E2647', 6);
      var fy = D - 2 - H, fh = H - 2;
      var neon = (opt.seed || 0) % 2 ? '#FF4FD8' : '#3FE6FF';
      var n = D > T ? 2 : 1;
      for (var i = 0; i < n + 1; i++) {
        var cy = fy + 6 + (i + 0.5) * (fh - 10) / (n + 1), r = i === 0 ? 6 : 9;
        ell(ctx, W / 2, cy, r + 2, r + 2); ctx.fillStyle = neon; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
        ell(ctx, W / 2, cy, r, r); fillWith(ctx, rad(ctx, W / 2, cy, r, [[0, '#6A6390'], [0.5, '#2B2440'], [1, '#14111F']], W / 2 - 2, cy - 2));
        ell(ctx, W / 2, cy, r * 0.3, r * 0.3); ctx.fillStyle = '#57507A'; ctx.fill();
      }
      rr(ctx, 7, 6 - H, W - 14, D - 12, 4); ctx.strokeStyle = rgba(neon, 0.6); ctx.lineWidth = 1.2; ctx.stroke();
      // 윗면 우퍼
      for (var t = 0; t < Math.round(D / T); t++) {
        var ty = 6 - H + (D - 12) * (t + 0.5) / Math.round(D / T);
        ell(ctx, W / 2, ty, 13, 13); ctx.fillStyle = rgba(neon, 0.75); ctx.fill();
        ell(ctx, W / 2, ty, 11, 11); fillWith(ctx, rad(ctx, W / 2, ty, 11, [[0, '#6A6390'], [0.55, '#2B2440'], [1, '#14111F']], W / 2 - 3, ty - 3));
        ell(ctx, W / 2, ty, 3.5, 3.5); ctx.fillStyle = '#57507A'; ctx.fill();
        ell(ctx, W / 2 - 4, ty - 5, 3, 1.5, -0.6); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill();
      }
    },
    bar: function (ctx, W, D, H) {
      box(ctx, 3, 3, W - 6, D - 4, H, '#5A3D86', '#3E2A61', 7);
      rr(ctx, 3, D - 1 - H, W - 6, 3, 1.5); ctx.fillStyle = '#FF63D8'; ctx.fill();
      rr(ctx, 6, D - H + 6, W - 12, 2, 1); ctx.fillStyle = 'rgba(63,230,255,0.7)'; ctx.fill();
      var cols = ['#FF7AC6', '#5FE3FF', '#FFE66B', '#9DFF7A'];
      var n = Math.max(2, Math.round((W + D) / 30));
      for (var i = 0; i < n; i++) {
        var gx = 12 + (i % 2 ? W - 26 : 0) * (W > D ? 0 : 1) + (W > D ? i * (W - 24) / (n - 1) : 0), gy = (W > D ? 12 : 10 + i * (D - 22) / (n - 1)) - H;
        if (W <= D) gx = i % 2 ? W - 16 : 14;
        rr(ctx, gx - 3, gy - 6, 6, 9, 2); ctx.fillStyle = rgba('#FFFFFF', 0.55); ctx.fill();
        rr(ctx, gx - 2.4, gy - 3, 4.8, 5.5, 1.5); ctx.fillStyle = cols[i % 4]; ctx.fill();
        ctx.strokeStyle = cols[(i + 1) % 4]; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(gx + 1, gy - 3); ctx.lineTo(gx + 3, gy - 10); ctx.stroke();
      }
    },
    djbooth: function (ctx, W, D, H) {
      box(ctx, 0, 6, W, D - 6, H, '#3A2E5C', '#241B3D', 8);
      // 앞면 네온 로고
      rr(ctx, 14, D - H + 4, W - 28, H - 10, 5); fillWith(ctx, lin(ctx, 14, 0, W - 14, 0, [[0, '#FF4FD8'], [0.5, '#8F6BFF'], [1, '#3FE6FF']]));
      ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('DJ  JIPHYEON', W / 2, D - H / 2 - 1);
      // 턴테이블 + 믹서 + 노트북
      [W * 0.22, W * 0.78].forEach(function (x) {
        var y = D / 2 - H + 4;
        rr(ctx, x - 17, y - 15, 34, 30, 5); ctx.fillStyle = '#5A4C80'; ctx.fill();
        ell(ctx, x, y, 12, 12); fillWith(ctx, rad(ctx, x, y, 12, [[0, '#3A3A4A'], [1, '#111118']]));
        ell(ctx, x, y, 4, 4); ctx.fillStyle = x < W / 2 ? '#FF6BCB' : '#5FE3FF'; ctx.fill();
        ell(ctx, x - 4, y - 5, 3, 1.4, -0.6); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill();
      });
      var mx = W / 2, my = D / 2 - H + 4;
      rr(ctx, mx - 13, my - 14, 26, 28, 4); ctx.fillStyle = '#2B2244'; ctx.fill();
      for (var i = 0; i < 6; i++) { ell(ctx, mx - 7 + (i % 3) * 7, my - 7 + Math.floor(i / 3) * 8, 2, 2); ctx.fillStyle = ['#FFE66B', '#5FE3FF', '#FF6BCB'][i % 3]; ctx.fill(); }
      rr(ctx, mx - 9, my + 5, 18, 3, 1.5); ctx.fillStyle = '#9DFF7A'; ctx.fill();
      rr(ctx, mx - 14, -H - 6, 28, 16, 3); ctx.fillStyle = '#C9D0DC'; ctx.fill();
      rr(ctx, mx - 12, -H - 4.5, 24, 12, 2); fillWith(ctx, lin(ctx, 0, -H - 4, 0, -H + 8, [[0, '#B8F3FF'], [1, '#6F7DFF']]));
    }
  };

  function furnitureCanvas(type, w, h, seed) {
    var W = w * T, D = h * T, H = FURN_H[type] || 20;
    var k = canvas(W + 10, EXTRA + H + D + 8), ctx = k.ctx;
    ctx.translate(3, EXTRA + H);
    softShadow(ctx, 0, 0, W, D, 10, 0.2);
    FURN[type](ctx, W, D, H, { seed: seed || 0 });
    k.c.footX = 3; k.c.footY = EXTRA + H + D; // 바닥 점유 영역 좌하단 (논리 좌표)
    return k.c;
  }

  // ---------- 파괴 가능 장애물 ----------
  var BLOCK_H = 17;
  function pot(ctx) {
    ell(ctx, 24, 40, 11, 4); ctx.fillStyle = '#B9744A'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(14, 24); ctx.lineTo(34, 24); ctx.lineTo(31.5, 40); ctx.lineTo(16.5, 40); ctx.closePath();
    fillWith(ctx, lin(ctx, 14, 0, 34, 0, [[0, '#F7F1E8'], [0.6, '#E9DCCB'], [1, '#CDBBA4']]));
    ell(ctx, 24, 24, 10, 3.2); ctx.fillStyle = '#8A5A3A'; ctx.fill();
    ctx.fillStyle = 'rgba(120,200,180,0.55)'; ctx.fillRect(15, 29, 18, 2.4);
  }
  function leafMonstera(ctx, x, y, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ell(ctx, 0, 0, 7, 5.5); fillWith(ctx, rad(ctx, 0, 0, 7, [[0, '#86D97A'], [1, '#2E8B4E']], -2, -2));
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.stroke();
    ctx.fillStyle = '#F3EEFF'; ctx.globalCompositeOperation = 'destination-out';
    ell(ctx, -2.5, 3.6, 1, 1.8); ctx.fill(); ell(ctx, 2.5, -3.6, 1, 1.8); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
  var BLOCKS = {
    // ---------- 이동형 구조물 (밀 수 있음, 파괴 불가) ----------
    drawer: function (ctx) {
      [12, 36].forEach(function (x) { wheel(ctx, x, 44, 2.6); });
      box(ctx, 8, 8, 32, 32, BLOCK_H + 6, '#E4ECF5', '#B9C8DA', 5);
      for (var i = 0; i < 3; i++) { var y = 40 - BLOCK_H - 6 + 3 + i * 7.6; rr(ctx, 11, y, 26, 6.2, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill(); rr(ctx, 20, y + 2.4, 8, 1.6, 0.8); ctx.fillStyle = '#7F8EA6'; ctx.fill(); }
      rr(ctx, 13, 8 - BLOCK_H - 6 + 4, 22, 3, 1.5); ctx.fillStyle = '#9AAAC2'; ctx.fill();
    },
    ingredientbox: function (ctx) {
      box(ctx, 7, 9, 34, 33, BLOCK_H, '#E2B27A', '#C98E52', 4);
      ctx.fillStyle = 'rgba(120,70,30,0.25)'; ctx.fillRect(7, 42 - BLOCK_H + 6, 34, 1.6);
      rr(ctx, 18, 42 - BLOCK_H + 9, 12, 3.6, 1.8); ctx.fillStyle = '#7A4A26'; ctx.fill();
      ell(ctx, 16, 9 - BLOCK_H + 9, 6, 5); ctx.fillStyle = '#9BE07D'; ctx.fill();
      ctx.save(); ctx.translate(30, 9 - BLOCK_H + 10); ctx.rotate(0.7); rr(ctx, -2, -7, 4, 14, 2); ctx.fillStyle = '#FF8A3D'; ctx.fill(); ctx.restore();
      ell(ctx, 24, 9 - BLOCK_H + 20, 5, 4); ctx.fillStyle = '#F25C5C'; ctx.fill();
    },
    beercrate: function (ctx) { // 노란 빈 맥주박스 (초록 소주박스와 구분)
      box(ctx, 5, 8, 38, 35, BLOCK_H - 2, '#FFC93C', '#E8A317', 4);
      ctx.save(); rr(ctx, 9, 12 - BLOCK_H + 2, 30, 26, 3); ctx.fillStyle = '#C98A10'; ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#FFD86B'; ctx.lineWidth = 1.6;
      for (var i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(9 + i * 10, 12 - BLOCK_H + 2); ctx.lineTo(9 + i * 10, 38 - BLOCK_H + 2); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(9, 25 - BLOCK_H + 2); ctx.lineTo(39, 25 - BLOCK_H + 2); ctx.stroke();
      rr(ctx, 17, 43 - BLOCK_H + 4, 14, 4, 2); ctx.fillStyle = '#B97A08'; ctx.fill();
    },
    laundrybasket: function (ctx) { // 파스텔 블루 플라스틱 바구니 (고리버들 장애물과 구분)
      ctx.beginPath(); ctx.moveTo(7, 6 - BLOCK_H); ctx.lineTo(41, 6 - BLOCK_H); ctx.quadraticCurveTo(43, 6 - BLOCK_H, 42, 10 - BLOCK_H); ctx.lineTo(39, 42); ctx.quadraticCurveTo(38.5, 44, 36, 44); ctx.lineTo(12, 44); ctx.quadraticCurveTo(9.5, 44, 9, 42); ctx.lineTo(6, 10 - BLOCK_H); ctx.quadraticCurveTo(5, 6 - BLOCK_H, 7, 6 - BLOCK_H); ctx.closePath();
      fillWith(ctx, lin(ctx, 0, 0, 48, 0, [[0, '#BFE3FF'], [1, '#7EC3F2']]));
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++) rr(ctx, 11.5 + c * 7, 14 - BLOCK_H + 8 + r * 9, 4, 5, 2), ctx.fill();
      rr(ctx, 5, 3 - BLOCK_H, 38, 5, 2.5); ctx.fillStyle = '#5FAEE6'; ctx.fill();
      ell(ctx, 18, 3 - BLOCK_H, 6, 3); ctx.fillStyle = '#FFD1DC'; ctx.fill();
    },
    mobilespeaker: function (ctx) {
      ell(ctx, 24, 40, 15, 5); ctx.fillStyle = '#2A2440'; ctx.fill();
      rr(ctx, 9, 4 - BLOCK_H, 30, 38 + BLOCK_H, 13); fillWith(ctx, lin(ctx, 9, 0, 39, 0, [[0, '#4E4670'], [1, '#221D36']]));
      ell(ctx, 24, 28, 9, 9); ctx.fillStyle = '#FF63D8'; ctx.fill();
      ell(ctx, 24, 28, 7.5, 7.5); fillWith(ctx, rad(ctx, 24, 28, 8, [[0, '#615A85'], [1, '#14111F']], 22, 26));
      ell(ctx, 24, 10 - BLOCK_H + 10, 5, 5); ctx.fillStyle = '#14111F'; ctx.fill();
      rr(ctx, 15, 1 - BLOCK_H, 18, 4, 2); ctx.fillStyle = '#8E86B8'; ctx.fill();
    },
    // ---------- 집현동 화분 (작은 크기) ----------
    monstera: function (ctx) { pot(ctx); [[-8, -14, -0.6], [7, -16, 0.5], [0, -22, 0], [-4, -8, -0.3], [9, -8, 0.4]].forEach(function (l) { leafMonstera(ctx, 24 + l[0], 22 + l[1], l[2]); }); },
    stuki: function (ctx) { pot(ctx); [[-6, 14, -0.12], [-1.5, 19, -0.04], [3, 17, 0.08], [7, 13, 0.16]].forEach(function (l) {
        ctx.save(); ctx.translate(24 + l[0], 20); ctx.rotate(l[2]);
        rr(ctx, -2.2, -l[1], 4.4, l[1] + 2, 2.2); fillWith(ctx, lin(ctx, -2, 0, 2, 0, [[0, '#9BDB7E'], [1, '#3F9B57']]));
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (var k = 0; k < 3; k++) ctx.fillRect(-1.6, -l[1] + 4 + k * 5, 3.2, 0.8);
        ctx.restore(); }); },
    ficus: function (ctx) { pot(ctx); [[-6, -10, 7], [6, -11, 7], [0, -17, 8], [0, -7, 6]].forEach(function (b) {
        ell(ctx, 24 + b[0], 22 + b[1], b[2], b[2] * 0.9); fillWith(ctx, rad(ctx, 24 + b[0], 22 + b[1], b[2], [[0, '#A7E68A'], [1, '#3E9D56']], 22 + b[0], 19 + b[1])); }); },
    // ---------- 점심시간 ----------
    tray: function (ctx) {
      for (var i = 0; i < 3; i++) { rr(ctx, 6, 30 - i * 5, 36, 12, 3); ctx.fillStyle = i % 2 ? '#C9D3DE' : '#E3E9EF'; ctx.fill(); }
      rr(ctx, 5, -2, 38, 26, 5); fillWith(ctx, lin(ctx, 0, -2, 0, 24, [[0, '#F2F5F8'], [1, '#C9D3DE']]));
      ell(ctx, 14, 6, 5, 4); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ell(ctx, 30, 6, 5, 4); ctx.fillStyle = '#E8A05E'; ctx.fill();
      ell(ctx, 13, 16, 3.4, 2.6); ctx.fillStyle = '#8ED16A'; ctx.fill();
      ell(ctx, 24, 16, 3.4, 2.6); ctx.fillStyle = '#F2725B'; ctx.fill();
      ell(ctx, 34, 16, 3.4, 2.6); ctx.fillStyle = '#FFD45C'; ctx.fill();
    },
    lunchbox: function (ctx) {
      box(ctx, 6, 8, 36, 34, BLOCK_H, '#FFB86B', '#F08A3E', 6);
      ctx.fillStyle = '#FFE7A8'; ctx.fillRect(21, 8 - BLOCK_H, 6, 34); ctx.fillRect(6, 22 - BLOCK_H, 36, 6);
      ell(ctx, 18, 22 - BLOCK_H, 5, 3.5, -0.6); ctx.fill(); ell(ctx, 30, 22 - BLOCK_H, 5, 3.5, 0.6); ctx.fill();
      ell(ctx, 24, 25 - BLOCK_H, 3, 3); ctx.fillStyle = '#FFD45C'; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; for (var i = 0; i < 4; i++) { ell(ctx, 11 + (i % 2) * 26, 13 - BLOCK_H + Math.floor(i / 2) * 22, 1.5, 1.5); ctx.fill(); }
    },
    foodbox: function (ctx) {
      box(ctx, 4, 6, 40, 38, BLOCK_H, '#F1D3A2', '#D9AE73', 4);
      ell(ctx, 24, 44 - BLOCK_H / 2, 6, 5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ell(ctx, 24, 44 - BLOCK_H / 2 - 1, 4.4, 3); ctx.fillStyle = '#FFF7E6'; ctx.fill();
      ctx.fillStyle = 'rgba(255,165,46,0.6)'; ctx.fillRect(4, 18 - BLOCK_H, 40, 4);
    },
    // ---------- 회식 ----------
    sojucrate: function (ctx) {
      box(ctx, 4, 6, 40, 38, BLOCK_H - 4, '#5FC08A', '#3D9A68', 4);
      for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) {
        var x = 11 + i * 13, y = 10 - BLOCK_H + 4 + j * 11;
        ell(ctx, x, y, 4, 4); ctx.fillStyle = 'rgba(70,170,100,0.9)'; ctx.fill();
        ell(ctx, x, y, 2.2, 2.2); ctx.fillStyle = '#2E7A4A'; ctx.fill();
        ell(ctx, x - 1.2, y - 1.4, 1.2, 0.9); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (var k = 0; k < 3; k++) ctx.fillRect(8 + k * 12, 44 - BLOCK_H + 7, 8, 6);
    },
    meatplate: function (ctx) {
      for (var i = 0; i < 3; i++) { ell(ctx, 24, 36 - i * 5, 18, 7); ctx.fillStyle = i % 2 ? '#E6E9EF' : '#FFFFFF'; ctx.fill(); }
      ell(ctx, 24, 16, 19, 12); fillWith(ctx, rad(ctx, 24, 16, 19, [[0, '#FFFFFF'], [1, '#DDE2EA']]));
      [[-7, -2, 0.3], [3, -4, -0.2], [-1, 4, 0.1], [8, 3, 0.4]].forEach(function (m) {
        ctx.save(); ctx.translate(24 + m[0], 16 + m[1]); ctx.rotate(m[2]);
        rr(ctx, -6.5, -2.4, 13, 4.8, 2); fillWith(ctx, lin(ctx, 0, -2.4, 0, 2.4, [[0, '#F7A8A0'], [0.5, '#FFE3DA'], [1, '#E07D72']]));
        ctx.restore();
      });
      ell(ctx, 13, 9, 4, 2.6, -0.4); ctx.fillStyle = '#7CCB5B'; ctx.fill();
    },
    stool: function (ctx) {
      rr(ctx, 13, 12, 3, 30, 1.5); ctx.fillStyle = '#9C6236'; ctx.fill();
      rr(ctx, 32, 12, 3, 30, 1.5); ctx.fill();
      rr(ctx, 22.5, 16, 3, 28, 1.5); ctx.fillStyle = '#7F4D2A'; ctx.fill();
      ell(ctx, 24, 14, 15, 5.5); ctx.fillStyle = '#A0602F'; ctx.fill();
      ell(ctx, 24, 11, 15, 9); fillWith(ctx, rad(ctx, 24, 11, 16, [[0, '#FF8A5B'], [1, '#D9502E']], 19, 7));
      ell(ctx, 19, 8, 5, 2.4, -0.3); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
    },
    papers: function (ctx) {
      for (var i = 0; i < 6; i++) {
        var y = 40 - i * 4.2, o = (i % 3 - 1) * 1.6;
        rr(ctx, 6 + o, y - 26, 36, 26, 3); ctx.fillStyle = i % 2 ? '#F6F7FA' : '#FFFFFF'; ctx.fill();
        ctx.fillStyle = 'rgba(120,130,150,0.18)'; ctx.fillRect(6 + o, y - 1.6, 36, 1.6);
      }
      rr(ctx, 9, -8, 30, 24, 2.5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.fillStyle = '#CDD5E0'; for (var j = 0; j < 4; j++) ctx.fillRect(13, -3 + j * 4.2, j === 3 ? 12 : 22, 1.3);
      rr(ctx, 30, -10, 4, 8, 1.5); ctx.fillStyle = '#4C8DF6'; ctx.fill();
    },
    paperbox: function (ctx) {
      box(ctx, 4, 6, 40, 38, BLOCK_H, '#FFFFFF', '#E8ECF2', 4);
      rr(ctx, 4, 6 - BLOCK_H + 14, 40, 4, 0); ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.fill();
      rr(ctx, 12, 44 - BLOCK_H + 4, 24, 12, 2); ctx.fillStyle = '#5AA9F0'; ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('A4', 24, 44 - BLOCK_H + 10.5);
    },
    parcel: function (ctx) {
      box(ctx, 4, 6, 40, 38, BLOCK_H, '#E6B97E', '#D19E5E', 4);
      ctx.fillStyle = 'rgba(255,240,200,0.6)'; ctx.fillRect(21, 6 - BLOCK_H, 6, 38); ctx.fillRect(21, 44 - BLOCK_H, 6, BLOCK_H);
      rr(ctx, 8, 44 - BLOCK_H + 5, 10, 7, 1); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.fillStyle = '#9AA6B8'; ctx.fillRect(9.5, 44 - BLOCK_H + 7, 7, 0.9); ctx.fillRect(9.5, 44 - BLOCK_H + 9, 5, 0.9);
    },
    cushion: function (ctx) {
      var c = '#FFB8C8';
      ctx.beginPath(); ctx.moveTo(6, 6 - 10); ctx.quadraticCurveTo(24, 0 - 10, 42, 6 - 10); ctx.quadraticCurveTo(48, 22, 42, 42); ctx.quadraticCurveTo(24, 48, 6, 42); ctx.quadraticCurveTo(0, 22, 6, -4); ctx.closePath();
      fillWith(ctx, rad(ctx, 24, 20, 30, [[0, '#FFE6EC'], [0.6, c], [1, shade(c, -0.18)]], 16, 10));
      ell(ctx, 24, 20, 2.4, 2.4); ctx.fillStyle = shade(c, -0.25); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(10, -1); ctx.quadraticCurveTo(24, -5, 38, -1); ctx.stroke(); ctx.setLineDash([]);
      ell(ctx, 14, 6, 5, 3, -0.6); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
    },
    basket: function (ctx) {
      ctx.beginPath(); ctx.moveTo(5, 4 - BLOCK_H); ctx.lineTo(43, 4 - BLOCK_H); ctx.lineTo(40, 44); ctx.lineTo(8, 44); ctx.closePath();
      fillWith(ctx, lin(ctx, 0, 0, 48, 0, [[0, '#F1D29B'], [1, '#D3A865']]));
      ctx.strokeStyle = 'rgba(140,95,40,0.35)'; ctx.lineWidth = 1;
      for (var y = 8 - BLOCK_H; y < 44; y += 5) { ctx.beginPath(); ctx.moveTo(6, y); ctx.lineTo(42, y); ctx.stroke(); }
      // 옷
      ell(ctx, 18, 6 - BLOCK_H, 11, 7); ctx.fillStyle = '#9FD4FF'; ctx.fill();
      ell(ctx, 31, 4 - BLOCK_H, 10, 6.5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ell(ctx, 25, 9 - BLOCK_H, 8, 5); ctx.fillStyle = '#FFC0D0'; ctx.fill();
      rr(ctx, 4, 2 - BLOCK_H, 40, 5, 2.5); ctx.fillStyle = '#C99A55'; ctx.fill();
    },
    snack: function (ctx) {
      box(ctx, 5, 6, 38, 38, BLOCK_H, '#FFDF6B', '#FF8A5B', 5);
      star(ctx, 24, 44 - BLOCK_H / 2, 7, 3.2, 5); ctx.fillStyle = '#FFF4A8'; ctx.fill();
      ctx.save(); rr(ctx, 5, 6 - BLOCK_H, 38, 38, 5); ctx.clip();
      for (var i = 0; i < 5; i++) { ell(ctx, 10 + i * 8, 8 - BLOCK_H + (i % 2) * 18, 3, 3); ctx.fillStyle = ['#FF7D7D', '#7DC8FF', '#9BE07D'][i % 3]; ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = '#C84B3A'; ctx.font = 'bold 7px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('SNACK', 24, 6 - BLOCK_H + 24);
    },
    crate: function (ctx) {
      box(ctx, 4, 6, 40, 38, BLOCK_H - 4, '#4FB3F0', '#2E86D1', 4);
      for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) {
        var x = 11 + i * 13, y = 10 - BLOCK_H + 4 + j * 11;
        ell(ctx, x, y, 4, 4); ctx.fillStyle = ['#9BFF7A', '#FFE66B', '#FF7AC6'][(i + j) % 3]; ctx.fill();
        ell(ctx, x - 1.2, y - 1.2, 1.3, 1.1); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (var k = 0; k < 3; k++) ctx.fillRect(8 + k * 12, 44 - BLOCK_H + 8, 8, 6);
    },
    gift: function (ctx) {
      box(ctx, 5, 6, 38, 38, BLOCK_H, '#FF8FC8', '#E85FA6', 5);
      ctx.fillStyle = '#FFE66B';
      ctx.fillRect(21, 6 - BLOCK_H, 6, 38); ctx.fillRect(5, 22 - BLOCK_H, 38, 6); ctx.fillRect(21, 44 - BLOCK_H, 6, BLOCK_H);
      ell(ctx, 18, 22 - BLOCK_H, 6, 4, -0.5); ctx.fill(); ell(ctx, 30, 22 - BLOCK_H, 6, 4, 0.5); ctx.fill();
      ell(ctx, 24, 25 - BLOCK_H, 3, 3); ctx.fillStyle = '#FFC93C'; ctx.fill();
      for (var i = 0; i < 4; i++) { ell(ctx, 10 + (i % 2) * 28, 12 - BLOCK_H + Math.floor(i / 2) * 26, 1.6, 1.6); ctx.fillStyle = '#FFFFFF'; ctx.fill(); }
    },
    partyballoon: function (ctx) {
      rr(ctx, 16, 32, 16, 10, 3); fillWith(ctx, lin(ctx, 0, 32, 0, 42, [[0, '#B794FF'], [1, '#7C5BD6']]));
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 0.8;
      [[14, -6], [24, -14], [34, -6]].forEach(function (b) { ctx.beginPath(); ctx.moveTo(24, 33); ctx.quadraticCurveTo(b[0], 18, b[0], b[1] + 11); ctx.stroke(); });
      sphere(ctx, 14, -6, 10, '#FF6FB5'); sphere(ctx, 34, -6, 10, '#5FD3FF'); sphere(ctx, 24, -14, 10.5, '#FFD84D');
    }
  };
  function blockCanvas(type) {
    var k = canvas(T + 10, EXTRA + BLOCK_H + T + 8), ctx = k.ctx;
    ctx.translate(3, EXTRA + BLOCK_H);
    softShadow(ctx, 4, 6, 40, 38, 8, 0.18);
    BLOCKS[type](ctx);
    k.c.footX = 3; k.c.footY = EXTRA + BLOCK_H + T;
    return k.c;
  }

  // ======================================================================
  // 바닥 / 무대 배경
  // ======================================================================
  var MAP_THEME = {
    office: { frame: '#D9C3A0', frameD: '#B79C73', bg1: '#EEF5F1', bg2: '#DCEAE3' },
    weekend: { frame: '#C98F5F', frameD: '#A06A3E', bg1: '#FFF3E2', bg2: '#FBE3C8' },
    lunch: { frame: '#F2B266', frameD: '#D48A3C', bg1: '#FFFAEC', bg2: '#F3F7DF' },
    dinner: { frame: '#7A4A2E', frameD: '#55301C', bg1: '#5A3A2A', bg2: '#2E1D16' },
    club: { frame: '#5B3FA0', frameD: '#3A2670', bg1: '#2C1E5A', bg2: '#161033' }
  };

  function floorCanvas(mapId, W, H) {
    var k = canvas(W * T, H * T, 1), ctx = k.ctx;
    var x, y;
    if (mapId === 'office') {
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#D9DEE4' : '#D1D7DE';
        ctx.fillRect(x * T, y * T, T, T);
        ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x * T, y * T, T, 1.5); ctx.fillRect(x * T, y * T, 1.5, T);
        ctx.fillStyle = 'rgba(80,95,115,0.08)'; ctx.fillRect(x * T, y * T + T - 1.5, T, 1.5);
      }
      var rnd = seeded(11);
      for (var i = 0; i < 900; i++) { ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(90,100,120,0.08)'; ctx.fillRect(rnd() * W * T, rnd() * H * T, 1.4, 1.4); }
      // 민트 통로 라인
      ctx.fillStyle = 'rgba(120,210,190,0.25)';
      ctx.fillRect(7 * T + 18, 0, 12, H * T); ctx.fillRect(0, 7 * T + 18 - T, W * T, 0);
    } else if (mapId === 'weekend') {
      var r2 = seeded(5);
      for (y = 0; y < H * 2; y++) {
        var off = (y % 3) * 40;
        for (x = -off; x < W * T; x += 120) {
          var tone = 0.92 + r2() * 0.1;
          ctx.fillStyle = 'rgb(' + Math.round(236 * tone) + ',' + Math.round(200 * tone) + ',' + Math.round(150 * tone) + ')';
          ctx.fillRect(x, y * 24, 120, 24);
          ctx.fillStyle = 'rgba(150,100,55,0.18)'; ctx.fillRect(x, y * 24, 1.5, 24);
          ctx.strokeStyle = 'rgba(160,110,60,0.12)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x + 8, y * 24 + 8 + r2() * 8); ctx.quadraticCurveTo(x + 60, y * 24 + r2() * 24, x + 112, y * 24 + 8 + r2() * 8); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(140,95,50,0.2)'; ctx.fillRect(0, y * 24 + 23, W * T, 1);
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, y * 24, W * T, 1);
      }
      // 러그
      ctx.save();
      rr(ctx, 3.2 * T, 5.1 * T, 8.6 * T, 3.8 * T, 70);
      ctx.fillStyle = '#FBE6D2'; ctx.fill();
      ctx.lineWidth = 8; ctx.strokeStyle = '#F4BFA0'; ctx.stroke();
      rr(ctx, 3.6 * T, 5.5 * T, 7.8 * T, 3 * T, 56); ctx.lineWidth = 3; ctx.strokeStyle = '#FFFFFF'; ctx.setLineDash([8, 8]); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      // 슬리퍼
      [[7, 10, 0.2], [0, 6, -0.3]].forEach(function (s) {
        for (var j = 0; j < 2; j++) {
          ctx.save(); ctx.translate(s[0] * T + 17 + j * 13, s[1] * T + 24 + j * 2); ctx.rotate(s[2]);
          ell(ctx, 0, 0, 5.5, 10); ctx.fillStyle = '#FFFFFF'; ctx.fill();
          ctx.beginPath(); ctx.ellipse(0, -3, 5.5, 5, 0, Math.PI, 0); ctx.fillStyle = '#FFB0C4'; ctx.fill();
          ctx.restore();
        }
      });
    } else if (mapId === 'lunch') {
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#FFF6E2' : '#FBEFD4';
        ctx.fillRect(x * T, y * T, T, T);
        ctx.fillStyle = 'rgba(240,170,90,0.22)'; ctx.fillRect(x * T, y * T + T - 2, T, 2); ctx.fillRect(x * T + T - 2, y * T, 2, T);
        ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(x * T + 3, y * T + 3, T - 10, 2);
        if ((x * 7 + y * 3) % 11 === 0) { rr(ctx, x * T + 18, y * T + 18, 12, 12, 3); ctx.fillStyle = 'rgba(160,215,110,0.3)'; ctx.fill(); }
      }
    } else if (mapId === 'dinner') {
      var r5 = seeded(17);
      for (y = 0; y < H * 2; y++) {
        var off2 = (y % 2) * 60;
        for (x = -off2; x < W * T; x += 120) {
          var tn = 0.9 + r5() * 0.12;
          ctx.fillStyle = 'rgb(' + Math.round(150 * tn) + ',' + Math.round(98 * tn) + ',' + Math.round(66 * tn) + ')';
          ctx.fillRect(x, y * 24, 120, 24);
          ctx.fillStyle = 'rgba(40,20,10,0.25)'; ctx.fillRect(x, y * 24, 1.5, 24);
        }
        ctx.fillStyle = 'rgba(40,20,10,0.3)'; ctx.fillRect(0, y * 24 + 23, W * T, 1);
        ctx.fillStyle = 'rgba(255,210,150,0.1)'; ctx.fillRect(0, y * 24, W * T, 1);
      }
      // 따뜻한 조명 웅덩이
      [[3, 3], [11, 3], [7, 6], [3, 9], [11, 9]].forEach(function (c) {
        ell(ctx, c[0] * T, c[1] * T, 150, 110); ctx.fillStyle = rad(ctx, c[0] * T, c[1] * T, 150, [[0, 'rgba(255,190,90,0.22)'], [1, 'rgba(255,190,90,0)']]); ctx.fill();
      });
    } else {
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        var dance = x >= 3 && x <= 11 && y >= 3 && y <= 9;
        ctx.fillStyle = dance ? ((x + y) % 2 ? '#4E3A8C' : '#5B4399') : ((x + y) % 2 ? '#3E2F74' : '#46357F');
        ctx.fillRect(x * T, y * T, T, T);
        rr(ctx, x * T + 3, y * T + 3, T - 6, T - 6, 6);
        ctx.strokeStyle = dance ? 'rgba(255,120,230,0.35)' : 'rgba(110,200,255,0.18)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x * T + 4, y * T + 4, T - 8, 6);
      }
      var r3 = seeded(9);
      for (var s = 0; s < 80; s++) { ctx.fillStyle = 'rgba(255,255,255,' + (0.1 + r3() * 0.25) + ')'; ctx.fillRect(r3() * W * T, r3() * H * T, 1.5, 1.5); }
    }
    return k.c;
  }

  var MX = 280, MY = 86, MW = 15 * T, MH = 13 * T;
  function stageCanvas(mapId) {
    var k = canvas(1280, 800, 1), ctx = k.ctx;
    var th = MAP_THEME[mapId];
    ctx.fillStyle = lin(ctx, 0, 0, 0, 800, [[0, th.bg1], [1, th.bg2]]); ctx.fillRect(0, 0, 1280, 800);
    var i;
    if (mapId === 'office') {
      // 창문
      [[30, 470], [1030, 470]].forEach(function (p) {
        rr(ctx, p[0], p[1], 220, 170, 14); ctx.fillStyle = '#FFFFFF'; ctx.fill();
        rr(ctx, p[0] + 10, p[1] + 10, 200, 150, 8); ctx.fillStyle = lin(ctx, 0, p[1], 0, p[1] + 160, [[0, '#BDE6FF'], [1, '#E9F7FF']]); ctx.fill();
        ctx.fillStyle = 'rgba(150,180,210,0.5)';
        [[20, 60], [55, 90], [95, 50], [140, 80], [175, 65]].forEach(function (b) { rr(ctx, p[0] + b[0], p[1] + 160 - b[1], 28, b[1], 3); ctx.fill(); });
        ctx.fillStyle = '#FFFFFF'; ctx.fillRect(p[0] + 108, p[1] + 10, 4, 150);
        ell(ctx, p[0] + 60, p[1] + 45, 18, 8); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
      });
      // 시계
      ell(ctx, 640, 40, 0, 0);
      ctx.fillStyle = 'rgba(64,173,141,0.12)'; ctx.fillRect(0, 740, 1280, 60);
      for (i = 0; i < 12; i++) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(i * 110, 0, 2, 800); }
    } else if (mapId === 'weekend') {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (i = 0; i < 1280; i += 36) ctx.fillRect(i, 0, 14, 800);
      [[40, 450], [1040, 450]].forEach(function (p, j) {
        rr(ctx, p[0], p[1], 200, 160, 14); ctx.fillStyle = '#FFFFFF'; ctx.fill();
        rr(ctx, p[0] + 10, p[1] + 10, 180, 140, 8); ctx.fillStyle = lin(ctx, 0, p[1], 0, p[1] + 150, [[0, '#FFE7B0'], [1, '#BFE5FF']]); ctx.fill();
        ell(ctx, p[0] + 140, p[1] + 50, 18, 18); ctx.fillStyle = '#FFD45E'; ctx.fill();
        ctx.fillStyle = '#F7B59A';
        ctx.beginPath(); ctx.moveTo(p[0] - 8, p[1] - 6); ctx.quadraticCurveTo(p[0] + 40, p[1] + 60, p[0] + 10, p[1] + 175); ctx.lineTo(p[0] - 8, p[1] + 175); ctx.fill();
        ctx.beginPath(); ctx.moveTo(p[0] + 208, p[1] - 6); ctx.quadraticCurveTo(p[0] + 160, p[1] + 60, p[0] + 190, p[1] + 175); ctx.lineTo(p[0] + 208, p[1] + 175); ctx.fill();
        rr(ctx, p[0] + 120, p[1] - 70, 50, 56, 6); ctx.fillStyle = '#FFFFFF'; ctx.fill();
        rr(ctx, p[0] + 125, p[1] - 65, 40, 46, 3); ctx.fillStyle = j ? '#CFE8C4' : '#F9D2DA'; ctx.fill();
      });
    } else if (mapId === 'lunch') {
      // 메뉴판 + 창문
      [[34, 440], [1036, 440]].forEach(function (p, j) {
        rr(ctx, p[0], p[1], 210, 190, 16); ctx.fillStyle = j ? '#FFFFFF' : '#4E6B4A'; ctx.fill();
        if (j) {
          rr(ctx, p[0] + 10, p[1] + 10, 190, 170, 10); ctx.fillStyle = lin(ctx, 0, p[1], 0, p[1] + 180, [[0, '#BFE8FF'], [1, '#EFFBE0']]); ctx.fill();
          ell(ctx, p[0] + 150, p[1] + 50, 20, 20); ctx.fillStyle = '#FFD45C'; ctx.fill();
          ctx.fillStyle = '#A6E07E'; ell(ctx, p[0] + 60, p[1] + 170, 60, 26); ctx.fill();
        } else {
          ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('오늘의 메뉴', p[0] + 105, p[1] + 40);
          ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#FFE7A8';
          ['쌀밥 · 된장국', '제육볶음', '계란말이', '김치 · 샐러드'].forEach(function (t, i) { ctx.fillText(t, p[0] + 105, p[1] + 78 + i * 26); });
        }
      });
      ctx.fillStyle = 'rgba(255,165,46,0.12)';
      for (i = 0; i < 1280; i += 64) ctx.fillRect(i, 0, 32, 800);
    } else if (mapId === 'dinner') {
      // 따뜻한 등, 환풍기 (벽 장식: 이동 공간과 캐릭터를 가리지 않음)
      for (i = 0; i < 1280; i += 46) { ctx.fillStyle = 'rgba(255,200,140,0.05)'; ctx.fillRect(i, 0, 2, 800); }
      [[140, 470], [1140, 470]].forEach(function (p) {
        ell(ctx, p[0], p[1], 66, 66); ctx.fillStyle = '#C9D0DA'; ctx.fill();
        ell(ctx, p[0], p[1], 58, 58); ctx.fillStyle = '#5B6270'; ctx.fill();
        for (var k = 0; k < 4; k++) { ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(k * Math.PI / 2 + 0.3); ell(ctx, 0, -26, 12, 24); ctx.fillStyle = '#AEB6C3'; ctx.fill(); ctx.restore(); }
        ell(ctx, p[0], p[1], 9, 9); ctx.fillStyle = '#E9EEF3'; ctx.fill();
      });
      [[70, 640], [210, 640], [1070, 640], [1210, 640]].forEach(function (p) {
        ctx.fillStyle = '#3A2418'; ctx.fillRect(p[0] - 1, p[1] - 80, 2, 50);
        ell(ctx, p[0], p[1] - 22, 24, 24); ctx.fillStyle = rad(ctx, p[0], p[1] - 22, 70, [[0, 'rgba(255,190,90,0.5)'], [1, 'rgba(255,190,90,0)']]); ctx.fill();
        ell(ctx, p[0], p[1] - 24, 14, 16); fillWith(ctx, lin(ctx, 0, p[1] - 40, 0, p[1] - 8, [[0, '#FFCF7A'], [1, '#E8743A']]));
      });
      ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#FFCF7A';
      ctx.fillText('삼겹살 · 목살', 140, 600); ctx.fillText('오늘도 수고했어요', 1140, 600);
    } else {
      // 네온 사인 + 조명
      ctx.save();
      for (i = 0; i < 6; i++) {
        ctx.beginPath(); ctx.moveTo(200 + i * 180, 0); ctx.lineTo(120 + i * 180, 800); ctx.lineTo(300 + i * 180, 800); ctx.closePath();
        ctx.fillStyle = ['rgba(255,80,220,0.06)', 'rgba(80,220,255,0.06)'][i % 2]; ctx.fill();
      }
      function neonText(t, x, y, col, size) {
        ctx.font = 'bold ' + size + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.fillStyle = col; ctx.fillText(t, x, y);
        ctx.shadowBlur = 6; ctx.fillStyle = '#FFFFFF'; ctx.globalAlpha = 0.7; ctx.fillText(t, x, y); ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      }
      neonText('불금', 140, 520, '#FF4FD8', 64);
      neonText('PARTY', 140, 590, '#3FE6FF', 34);
      neonText('TGIF', 1140, 520, '#FFE66B', 52);
      neonText('♪ ♫', 1140, 590, '#9DFF7A', 40);
      var r = seeded(3);
      for (i = 0; i < 70; i++) { ctx.fillStyle = 'rgba(255,255,255,' + r() * 0.6 + ')'; ctx.fillRect(r() * 1280, r() * 800, 2, 2); }
      ctx.restore();
    }
    // 디오라마 받침대
    ctx.save();
    ctx.shadowColor = 'rgba(30,20,50,0.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    rr(ctx, MX - 12, MY - 12, MW + 24, MH + 24, 18); ctx.fillStyle = th.frame; ctx.fill();
    ctx.restore();
    rr(ctx, MX - 12, MY + MH - 4, MW + 24, 28, 14); ctx.fillStyle = th.frameD; ctx.fill();
    rr(ctx, MX - 12, MY - 12, MW + 24, MH + 20, 18); ctx.fillStyle = th.frame; ctx.fill();
    rr(ctx, MX - 11, MY - 11, MW + 22, MH + 18, 17); ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(MX - 2, MY - 2, MW + 4, MH + 4);
    return k.c;
  }

  // ---------- 효과 텍스처 ----------
  function fxCanvas(type, color) {
    var k = canvas(16, 16), ctx = k.ctx;
    if (color && (type === 'star' || type === 'confetti' || type === 'food')) {
      if (type === 'star') star(ctx, 8, 8, 7, 3, 5); else if (type === 'food') ell(ctx, 8, 8, 4, 3.4); else rr(ctx, 3, 5, 10, 6, 1.5);
      ctx.fillStyle = color; ctx.fill();
      return k.c;
    }
    if (type === 'paper') { ctx.save(); ctx.translate(8, 8); ctx.rotate(0.3); rr(ctx, -5, -6.5, 10, 13, 1); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.fillStyle = '#C8D0DC'; ctx.fillRect(-3, -3, 6, 1); ctx.fillRect(-3, 0, 6, 1); ctx.restore(); }
    else if (type === 'feather') { ell(ctx, 8, 8, 6, 5); fillWith(ctx, rad(ctx, 8, 8, 6, [[0, '#FFFFFF'], [1, 'rgba(255,240,245,0.4)']])); }
    else if (type === 'star') { star(ctx, 8, 8, 7, 3, 5); ctx.fillStyle = '#FFE66B'; ctx.fill(); }
    else if (type === 'confetti') { rr(ctx, 3, 5, 10, 6, 1.5); ctx.fillStyle = '#FFFFFF'; ctx.fill(); }
    else if (type === 'drop') { ell(ctx, 8, 8, 5, 5); fillWith(ctx, rad(ctx, 8, 8, 5, [[0, '#FFFFFF'], [0.5, '#BFEFFF'], [1, 'rgba(80,190,250,0.6)']], 6.5, 6.5)); }
    else if (type === 'leaf') { ctx.save(); ctx.translate(8, 8); ctx.rotate(0.6); ell(ctx, 0, 0, 6, 3.4); ctx.fillStyle = '#5DBB63'; ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(-5, -0.3, 10, 0.6); ctx.restore(); }
    else if (type === 'soil') { ell(ctx, 8, 8, 3.5, 3); ctx.fillStyle = '#8A5A3A'; ctx.fill(); }
    else if (type === 'shard') { ctx.beginPath(); ctx.moveTo(3, 4); ctx.lineTo(13, 6); ctx.lineTo(7, 13); ctx.closePath(); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.strokeStyle = 'rgba(150,160,180,0.5)'; ctx.lineWidth = 0.6; ctx.stroke(); }
    else if (type === 'puff') { ell(ctx, 8, 8, 7, 7); fillWith(ctx, rad(ctx, 8, 8, 7, [[0, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']])); }
    else if (type === 'spark') { ell(ctx, 8, 8, 7, 7); fillWith(ctx, rad(ctx, 8, 8, 7, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']])); }
    return k.c;
  }
  function shadowCanvas() {
    var k = canvas(40, 14), ctx = k.ctx;
    ell(ctx, 20, 7, 18, 6); fillWith(ctx, rad(ctx, 20, 7, 18, [[0, 'rgba(30,20,50,0.38)'], [1, 'rgba(30,20,50,0)']]));
    return k.c;
  }
  function ringCanvas(color) {
    color = color || '#FFFFFF';
    var k = canvas(48, 20), ctx = k.ctx;
    ell(ctx, 24, 10, 20, 7.5); ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ell(ctx, 24, 10, 20, 7.5); ctx.lineWidth = 2.6; ctx.strokeStyle = color; ctx.stroke();
    ell(ctx, 24, 10, 20, 7.5); ctx.fillStyle = rgba(color, 0.28); ctx.fill();
    return k.c;
  }
  function arrowCanvas() {
    var k = canvas(18, 16), ctx = k.ctx;
    ctx.beginPath(); ctx.moveTo(2, 3); ctx.lineTo(16, 3); ctx.lineTo(9, 13); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
    ctx.fillStyle = lin(ctx, 0, 3, 0, 13, [[0, '#FFE45C'], [1, '#FF9F1C']]); ctx.fill();
    return k.c;
  }
  function dangerCanvas(active) {
    var k = canvas(T, T), ctx = k.ctx;
    ctx.save(); rr(ctx, 1, 1, T - 2, T - 2, 6); ctx.clip();
    ctx.fillStyle = active ? 'rgba(255,70,70,0.55)' : 'rgba(255,170,40,0.22)'; ctx.fillRect(0, 0, T, T);
    ctx.strokeStyle = active ? 'rgba(130,0,20,0.35)' : 'rgba(255,140,0,0.55)'; ctx.lineWidth = 5;
    for (var i = -T; i < T * 2; i += 14) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + T, T); ctx.stroke(); }
    ctx.restore();
    rr(ctx, 1.5, 1.5, T - 3, T - 3, 6); ctx.lineWidth = 2.5; ctx.strokeStyle = active ? 'rgba(200,20,40,0.9)' : 'rgba(255,150,0,0.95)'; ctx.stroke();
    return k.c;
  }
  function litCanvas(color) {
    color = color || '#FFFFFF';
    var k = canvas(T, T), ctx = k.ctx;
    rr(ctx, 3, 3, T - 6, T - 6, 7); fillWith(ctx, rad(ctx, 24, 24, 30, [[0, 'rgba(255,255,255,0.95)'], [0.45, rgba(color, 0.85)], [1, rgba(color, 0.45)]]));
    rr(ctx, 3, 3, T - 6, T - 6, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.stroke();
    return k.c;
  }
  function vacuumCanvas(gimmick) {
    var k = canvas(44, 34), ctx = k.ctx;
    ell(ctx, 23, 24, 18, 7); ctx.fillStyle = 'rgba(30,20,50,0.25)'; ctx.fill();
    ell(ctx, 22, 20, 18, 9); ctx.fillStyle = '#9AA4B5'; ctx.fill();
    ell(ctx, 22, 16, 18, 9.5); fillWith(ctx, rad(ctx, 22, 16, 20, [[0, '#FFFFFF'], [0.7, '#E8ECF3'], [1, '#C5CCD8']], 16, 11));
    ell(ctx, 22, 15, 7, 3.6); ctx.fillStyle = '#3B4456'; ctx.fill();
    ell(ctx, 22, 15, 2.2, 1.4); ctx.fillStyle = gimmick ? '#FF3B3B' : '#5FE3FF'; ctx.fill();
    if (gimmick) { ell(ctx, 22, 9, 3.2, 3.2); ctx.fillStyle = '#FF4D4D'; ctx.fill(); ell(ctx, 21, 8.2, 1, 0.8); ctx.fillStyle = '#FFFFFF'; ctx.fill(); }
    ell(ctx, 14, 12, 4, 1.6, -0.3); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    return k.c;
  }
  function mirrorBallCanvas() {
    var k = canvas(60, 74), ctx = k.ctx;
    ctx.fillStyle = '#C9D0DC'; ctx.fillRect(29, 0, 2, 16);
    ell(ctx, 30, 44, 26, 26); ctx.fillStyle = '#B9C2D3'; ctx.fill();
    ctx.save(); ell(ctx, 30, 44, 26, 26); ctx.clip();
    var r = seeded(4);
    for (var y = 18; y < 72; y += 5) for (var x = 4; x < 58; x += 5) {
      ctx.fillStyle = 'hsl(' + Math.floor(r() * 360) + ',60%,' + (65 + r() * 30) + '%)'; ctx.fillRect(x, y, 4.2, 4.2);
    }
    ell(ctx, 30, 44, 26, 26); fillWith(ctx, rad(ctx, 30, 44, 28, [[0, 'rgba(255,255,255,0.5)'], [0.6, 'rgba(255,255,255,0)'], [1, 'rgba(40,20,80,0.45)']], 20, 34));
    ctx.restore();
    return k.c;
  }
  function paperSheetCanvas() {
    var k = canvas(22, 26), ctx = k.ctx;
    rr(ctx, 2, 2, 18, 22, 2); ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
    ctx.strokeStyle = 'rgba(130,140,160,0.4)'; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.fillStyle = '#C8D0DC'; for (var i = 0; i < 5; i++) ctx.fillRect(5, 6 + i * 3.4, i === 4 ? 7 : 12, 1);
    return k.c;
  }

  // ---------- 맵 썸네일 (실제 맵을 축소) ----------
  function mapPreview(mapId, width) {
    var maps = root.CJ_MAPS;
    var m = maps.parse(mapId);
    var full = document.createElement('canvas');
    full.width = m.W * T + 24; full.height = m.H * T + 24 + EXTRA;
    var ctx = full.getContext('2d');
    var th = MAP_THEME[mapId];
    ctx.fillStyle = th.frame; rr(ctx, 0, EXTRA - 12, full.width, full.height - EXTRA + 12, 18); ctx.fill();
    ctx.drawImage(floorCanvas(mapId, m.W, m.H), 12, EXTRA);
    var rnd = seeded(mapId.length * 13);
    var items = [];
    m.candidates.forEach(function (c) {
      var safe = false;
      root.CJ_CONST.START_POSITIONS.forEach(function (s) { maps.safeCells(s[0], s[1], m.W, m.H).forEach(function (q) { if (q[0] === c[0] && q[1] === c[1]) safe = true; }); });
      if (!safe && rnd() < 0.55) items.push({ y: c[1] + 1, draw: function () { var b = cachedBlock(m.blockTypes[maps.pickBlock(m, rnd())]); ctx.drawImage(b, 12 + c[0] * T - b.footX, EXTRA + (c[1] + 1) * T - b.footY, b.logicalW, b.logicalH); } });
    });
    m.furniture.forEach(function (f, i) {
      items.push({ y: f.y + f.h, draw: function () { var fc = furnitureCanvas(f.type, f.w, f.h, i); ctx.drawImage(fc, 12 + f.x * T - fc.footX, EXTRA + (f.y + f.h) * T - fc.footY, fc.logicalW, fc.logicalH); } });
    });
    items.sort(function (a, b) { return a.y - b.y; }).forEach(function (it) { it.draw(); });
    var out = document.createElement('canvas');
    var h = Math.round(width * full.height / full.width);
    out.width = width * 2; out.height = h * 2;
    var o = out.getContext('2d');
    o.imageSmoothingQuality = 'high';
    o.drawImage(full, 0, 0, out.width, out.height);
    return out;
  }
  var blockCache = {};
  function cachedBlock(t) { return blockCache[t] || (blockCache[t] = blockCanvas(t)); }

  root.CJ_ART = {
    R: R, T: T, MX: MX, MY: MY, CH_W: CH_W, CH_H: CH_H, EXTRA: EXTRA,
    FURN_H: FURN_H, BLOCK_H: BLOCK_H, MAP_THEME: MAP_THEME,
    characterCanvas: characterCanvas, rideCanvas: rideCanvas, RIDE_LIFT: RIDE_LIFT,
    sprayCanvas: sprayCanvas, soupCanvas: soupCanvas, chevronCanvas: chevronCanvas, heatCanvas: heatCanvas, glowCanvas: glowCanvas,
    balloonCanvas: balloonCanvas, flameCanvas: flameCanvas, bubbleCanvas: bubbleCanvas,
    itemCanvas: itemCanvas, furnitureCanvas: furnitureCanvas, blockCanvas: cachedBlock,
    floorCanvas: floorCanvas, stageCanvas: stageCanvas,
    fxCanvas: fxCanvas, shadowCanvas: shadowCanvas, ringCanvas: ringCanvas, arrowCanvas: arrowCanvas,
    dangerCanvas: dangerCanvas, litCanvas: litCanvas, vacuumCanvas: vacuumCanvas,
    mirrorBallCanvas: mirrorBallCanvas, paperSheetCanvas: paperSheetCanvas, mapPreview: mapPreview
  };
})(typeof self !== 'undefined' ? self : this);
