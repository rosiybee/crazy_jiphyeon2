/*
 * 크레이지 집현동 - 격자 이동 및 코너 보정 (서버 판정 + 클라이언트 예측 공용)
 * 좌표계: 칸 (i, j)의 중심이 (i, j). 캐릭터 위치는 발밑 중심.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJ_MOVE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var DIRV = { 1: [0, -1], 2: [0, 1], 3: [-1, 0], 4: [1, 0] };
  var EPS = 0.001;
  var ASSIST = 0.18; // 코너 보정이 동작하는 최소 오프셋

  /**
   * pos: {x, y}, dir: 1~4, dist: 이동 거리(칸), half: 충돌 반경(0.3)
   * blocked(cx, cy): 해당 칸이 막혀 있으면 true (맵 외부 포함)
   */
  function step(pos, dir, dist, half, blocked) {
    var d = DIRV[dir];
    if (!d || dist <= 0) return pos;
    var horiz = d[0] !== 0;
    var s = horiz ? d[0] : d[1];
    var x = pos.x, y = pos.y;
    var along = horiz ? x : y;
    var perp = horiz ? y : x;
    var ca = Math.round(along), cp = Math.round(perp);
    var off = perp - cp;
    var limitGap = 0.5 - half;
    function isBlocked(a, p) { return horiz ? blocked(a, p) : blocked(p, a); }

    if (Math.abs(off) > EPS) {
      if (!isBlocked(ca + s, cp)) {
        // 진행 방향이 열려 있으면 격자 중앙으로 먼저 정렬
        var a1 = Math.min(Math.abs(off), dist);
        perp -= Math.sign(off) * a1;
        dist -= a1;
      } else {
        // 코너 보정: 오프셋 방향의 옆 줄이 열려 있으면 그쪽으로 미끄러짐
        var np = cp + Math.sign(off);
        if (Math.abs(off) >= ASSIST && !isBlocked(ca + s, np) && !isBlocked(ca, np)) {
          var room = 1 - Math.abs(off);
          var a2 = Math.min(room, dist);
          perp += Math.sign(off) * a2;
          dist -= a2;
        }
      }
    } else {
      perp = cp;
    }

    if (dist > 0) {
      ca = Math.round(along);
      cp = Math.round(perp);
      var offP = Math.abs(perp - cp);
      // 정렬되지 않은 상태에서는 걸쳐 있는 양쪽 줄을 모두 검사
      var blockedAhead = isBlocked(ca + s, cp) ||
        (offP > EPS + (0.5 - half) && isBlocked(ca + s, cp + Math.sign(perp - cp)));
      var na = along + s * dist;
      if (blockedAhead) {
        var lim = ca + s * limitGap;
        if (s > 0) na = Math.min(na, Math.max(along, lim));
        else na = Math.max(na, Math.min(along, lim));
      }
      // 한 틱에 두 칸을 건너뛰지 않도록 다음 칸 경계 검사
      var nca = Math.round(na);
      if (nca !== ca && isBlocked(nca, cp)) na = ca + s * limitGap;
      along = na;
    }

    if (horiz) return { x: along, y: perp };
    return { x: perp, y: along };
  }

  function cellOf(v) { return Math.round(v); }

  // 캐릭터 충돌 박스가 칸 (cx, cy)와 겹치는지
  function overlapsCell(x, y, half, cx, cy) {
    return Math.abs(x - cx) < 0.5 + half - EPS && Math.abs(y - cy) < 0.5 + half - EPS;
  }

  return { step: step, cellOf: cellOf, overlapsCell: overlapsCell, DIRV: DIRV };
});
