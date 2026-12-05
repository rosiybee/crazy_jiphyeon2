/*
 * 크레이지 집현동 - 공통 상수 (캐릭터, 맵, 게임 모드, 아이템 정의)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJ_CONST = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var CHARACTERS = [
    // hair: quiff(앞머리 세운 볼륨) / crew(크루컷) / wave(가르마+웨이브) / medium(가르마 중단발) / ponytail(앞머리+높은 포니테일) / bob(앞머리+둥근 단발)
    { id: 'M01', gender: 'M', color: '#315CAA', name: '네이비 블루', hair: 'quiff' },
    { id: 'M02', gender: 'M', color: '#40AD8D', name: '민트 그린', hair: 'crew' },
    { id: 'M03', gender: 'M', color: '#E3AD32', name: '머스타드 옐로', hair: 'wave' },
    { id: 'F01', gender: 'F', color: '#E9849C', name: '코랄 핑크', hair: 'medium' },
    { id: 'F02', gender: 'F', color: '#9675CF', name: '라벤더 퍼플', hair: 'ponytail' },
    { id: 'F03', gender: 'F', color: '#B64354', name: '와인 레드', hair: 'bob' }
  ];

  var MODES = {
    solo:     { id: 'solo', teams: 0, min: 2, max: 6 },
    team22:   { id: 'team22', teams: 2, perTeam: 2, exact: 4 },
    team33:   { id: 'team33', teams: 2, perTeam: 3, exact: 6 },
    team222:  { id: 'team222', teams: 3, perTeam: 2, exact: 6 }
  };

  // 인원별 가능한 게임 모드 (1명이면 개인전 + AI 상대)
  function modesForCount(n) {
    if (n <= 1) return ['solo'];
    if (n === 4) return ['solo', 'team22'];
    if (n === 6) return ['solo', 'team33', 'team222'];
    return ['solo'];
  }

  var TEAM_IDS = ['A', 'B', 'C'];
  var TEAM_COLORS = { A: '#FF6B6B', B: '#4DA3FF', C: '#5BD16E' };

  var START_POSITIONS = [
    [0, 0], [14, 12], [14, 0], [0, 12], [7, 0], [7, 12]
  ];

  var ITEMS = {
    balloon: { kind: 'upgrade' },  // 즉시 적용
    water:   { kind: 'upgrade' },
    coffee:  { kind: 'upgrade' },
    helmet:  { kind: 'auto' },     // 피격 시 자동 방어
    needle:  { kind: 'held' },     // 감금 중 Shift
    shoes:   { kind: 'held' },     // 물풍선 방향으로 이동 시 자동 걷어차기
    ride:    { kind: 'ride' }      // 맵별 전용 탈것, 획득 즉시 자동 탑승
  };

  // 맵별 전용 탈것 / 이동형 구조물 (능력치 동일, 외형·이름만 다름)
  var RIDES = { office: 'chair', lunch: 'cart', dinner: 'sojubox', weekend: 'robovac', club: 'board' };
  var MOVABLES = { office: 'drawer', lunch: 'ingredientbox', dinner: 'beercrate', weekend: 'laundrybasket', club: 'mobilespeaker' };

  var DIRS = {
    0: [0, 0],
    1: [0, -1], // up
    2: [0, 1],  // down
    3: [-1, 0], // left
    4: [1, 0]   // right
  };

  var BOT_NAMES = ['AI 1', 'AI 2', 'AI 3', 'AI 4', 'AI 5'];

  return {
    CHARACTERS: CHARACTERS,
    CHAR_IDS: CHARACTERS.map(function (c) { return c.id; }),
    MODES: MODES,
    modesForCount: modesForCount,
    TEAM_IDS: TEAM_IDS,
    TEAM_COLORS: TEAM_COLORS,
    START_POSITIONS: START_POSITIONS,
    ITEMS: ITEMS,
    RIDES: RIDES,
    MOVABLES: MOVABLES,
    DIRS: DIRS,
    BOT_NAMES: BOT_NAMES,
    MAP_IDS: ['office', 'lunch', 'dinner', 'weekend', 'club'],
    VOTE_IDS: ['office', 'lunch', 'dinner', 'weekend', 'club', 'random']
  };
});
