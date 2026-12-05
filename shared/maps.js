/*
 * 크레이지 집현동 - 맵 정의 (15 x 13)
 *
 * 레이아웃 기호
 *   @ : 시작 지점 (항상 빈칸)
 *   _ : 항상 빈칸 (안전 공간)
 *   . : 파괴 가능 장애물 무작위 배치 후보
 *   영문자 : 고정 장애물 (같은 문자가 직사각형으로 붙어 있으면 하나의 큰 가구)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJ_MAPS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var MAPS = {
    office: {
      id: 'office',
      layout: [
        '@__..__@__..__@',
        '_.DD.K._.K.DD._',
        '_.....X_X....._',
        '.J.DD.....DD.J.',
        '._m_.K_m_K._m_.',
        '.DD.P..P..P.DD.',
        '.CC.P.....P.CC.',
        '.......J.......',
        '.DD.P.....P.DD.',
        '.CC.P..P..P.CC.',
        '_....K._.K...._',
        '_.DD..P_P..DD._',
        '@__..__@__..__@'
      ],
      legend: { D: 'desk', C: 'compdesk', P: 'partition', X: 'printer', K: 'cabinet', J: 'dispenser' },
      // 화분(몬스테라/스투키/둥근 관엽식물)은 전체 장애물의 약 5%가 되도록 낮은 가중치
      blocks: ['papers', 'paperbox', 'parcel', 'monstera', 'stuki', 'ficus'],
      blockWeights: [31, 30, 30, 3, 3, 3],
      gimmick: 'office'
    },
    lunch: {
      id: 'lunch',
      layout: [
        '@__..__@__..__@',
        '_.TT..W_W..TT._',
        '_......_......_',
        '.TT..SSSSS..TT.',
        '..._m_..._m_...',
        '.TT.TT...TT.TT.',
        '.......W.......',
        '.TT.TT...TT.TT.',
        '......_m_......',
        '.TT..SSSSS..TT.',
        '_......_......_',
        '_.TT..W_W..TT._',
        '@__..__@__..__@'
      ],
      legend: { T: 'diningtable', S: 'servingcounter', W: 'waterstation' },
      blocks: ['tray', 'lunchbox', 'foodbox'],
      gimmick: null
    },
    dinner: {
      id: 'dinner',
      layout: [
        '@__..__@__..__@',
        '_.GG..F_F..GG._',
        '_.GG..._...GG._',
        '...............',
        '....GG_m_GG....',
        '.F..GG...GG..F.',
        '.._m_....._m_..',
        '.GG....F....GG.',
        '.GG.........GG.',
        '....GG...GG....',
        '_...GG._.GG..._',
        '_.F...._....F._',
        '@__..__@__..__@'
      ],
      legend: { G: 'grilltable', F: 'fridge' },
      blocks: ['sojucrate', 'meatplate', 'stool'],
      gimmick: null
    },
    weekend: {
      id: 'weekend',
      layout: [
        '@__..__@__..__@',
        '_.BB..L_L..BB._',
        '_.BB.......BB._',
        '......_m_......',
        '.L..FFF.FFF..L.',
        '.L...........L.',
        '....TT...TT....',
        '....TT...TT....',
        '.L_m_....._m_L.',
        '.L..FFF.FFF..L.',
        '_......_......_',
        '_.SS..L_L..SS._',
        '@__..__@__..__@'
      ],
      legend: { B: 'bed', L: 'bookshelf', F: 'sofa', T: 'table', S: 'armchair' },
      blocks: ['cushion', 'basket', 'snack'],
      gimmick: 'weekend'
    },
    club: {
      id: 'club',
      layout: [
        '@__..__@__..__@',
        '_.K..R._.R..K._',
        '_.K..R._.R..K._',
        '......_m_......',
        '.RR.........RR.',
        '......DDD......',
        '.K....DDD....K.',
        '.._m_....._m_..',
        '.RR.........RR.',
        '....K.....K....',
        '_.K..R._.R..K._',
        '_.K..R._.R..K._',
        '@__..__@__..__@'
      ],
      legend: { K: 'speaker', R: 'bar', D: 'djbooth' },
      blocks: ['crate', 'gift', 'partyballoon'],
      gimmick: 'club'
    }
  };

  // 레이아웃을 해석하여 고정 장애물 격자와 가구 목록을 만든다.
  function parse(mapId) {
    var def = MAPS[mapId];
    var H = def.layout.length, W = def.layout[0].length;
    var walls = [];      // walls[y][x] = true/false
    var candidates = []; // 무작위 장애물 후보 칸
    var movables = [];   // 이동형 구조물 초기 위치 ('m')
    var seen = [];
    var furniture = [];
    var y, x;
    for (y = 0; y < H; y++) {
      walls.push([]); seen.push([]);
      for (x = 0; x < W; x++) {
        var ch = def.layout[y][x];
        walls[y].push(/[A-Z]/.test(ch));
        seen[y].push(false);
        if (ch === '.') candidates.push([x, y]);
        if (ch === 'm') movables.push([x, y]);
      }
    }
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        var c = def.layout[y][x];
        if (!/[A-Z]/.test(c) || seen[y][x]) continue;
        // 같은 문자로 이루어진 직사각형 범위 찾기
        var w = 1, h = 1;
        while (x + w < W && def.layout[y][x + w] === c && !seen[y][x + w]) w++;
        var ok = true;
        while (ok && y + h < H) {
          for (var k = 0; k < w; k++) if (def.layout[y + h][x + k] !== c || seen[y + h][x + k]) { ok = false; break; }
          if (ok) h++;
        }
        for (var yy = y; yy < y + h; yy++) for (var xx = x; xx < x + w; xx++) seen[yy][xx] = true;
        furniture.push({ type: def.legend[c], x: x, y: y, w: w, h: h });
      }
    }
    return { id: mapId, W: W, H: H, walls: walls, candidates: candidates, furniture: furniture, blockTypes: def.blocks, blockWeights: def.blockWeights || def.blocks.map(function () { return 1; }), gimmick: mapId, movables: movables };
  }

  // 시작 지점별 안전 공간: 시작칸 + 가로/세로로 2칸씩
  function safeCells(sx, sy, W, H) {
    var cells = [[sx, sy]];
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
      for (var i = 1; i <= 2; i++) {
        var x = sx + d[0] * i, y = sy + d[1] * i;
        if (x >= 0 && y >= 0 && x < W && y < H) cells.push([x, y]);
      }
    });
    return cells;
  }

  // 클럽 댄스플로어 패턴 (기믹 발동 시 번갈아 사용)
  function dancePatterns(parsed) {
    var a = [], b = [];
    for (var y = 3; y <= 9; y++) for (var x = 3; x <= 11; x++) {
      if (parsed.walls[y][x]) continue;
      if ((x + y) % 2 === 0) a.push([x, y]); else b.push([x, y]);
    }
    return [a, b];
  }

  // 가중치에 따라 파괴 가능 장애물 종류 선택
  function pickBlock(parsed, r) {
    var w = parsed.blockWeights, total = 0, i;
    for (i = 0; i < w.length; i++) total += w[i];
    var x = r * total;
    for (i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
    return 0;
  }

  return { MAPS: MAPS, parse: parse, safeCells: safeCells, dancePatterns: dancePatterns, pickBlock: pickBlock };
});
