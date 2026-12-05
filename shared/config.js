/*
 * 크레이지 집현동 - 공통 설정 파일
 * 능력치, 아이템 확률, 경기 시간, 기믹 주기 등 모든 밸런스 수치를 이곳에서 변경합니다.
 * 서버(Node.js)와 브라우저 양쪽에서 동일하게 사용됩니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJ_CONFIG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  return {
    // ---- 서버/네트워크 ----
    MAX_MEMBERS: 6,            // 참가자 + 관전자 + 재접속 예약 슬롯 합계 상한
    MAX_PARTICIPANTS: 6,       // 경기 참가 캐릭터 상한 (AI 포함)
    TICK_RATE: 30,             // 서버 시뮬레이션 초당 횟수
    SNAPSHOT_RATE: 20,         // 서버 상태 전송 초당 횟수
    RECONNECT_GRACE_MS: 30000, // 재접속 허용 시간
    INTERP_DELAY_MS: 100,      // 다른 캐릭터 위치 보간 지연

    // ---- 맵 ----
    MAP_W: 15,
    MAP_H: 13,
    TILE: 48,
    BLOCK_DENSITY: 0.62,       // 파괴 가능 장애물 무작위 배치 확률

    // ---- 기본 능력치 ----
    BALLOONS_START: 1,
    BALLOONS_MAX: 5,
    POWER_START: 1,
    POWER_MAX: 7,
    SPEED_START: 3.0,          // 칸/초
    SPEED_MAX: 5.0,
    SPEED_STEP: 0.5,

    // ---- 물풍선 ----
    FUSE_MS: 3000,
    FLAME_MS: 500,
    TRAP_MS: 6000,
    TRAP_SPEED_RATIO: 0.2,
    RESCUE_INVINCIBLE_MS: 1500,
    HELMET_GRACE_MS: 600,      // 안전모 방어 직후 같은 물줄기에 재피격되지 않도록 하는 짧은 보호시간
    HITBOX: 0.6,               // 캐릭터 실제 충돌 범위 (타일 단위)
    CONTACT_DIST: 0.6,         // 구출/탈락 접촉 판정 거리

    // ---- 경기 ----
    COUNTDOWN_MS: 3000,
    MATCH_MS: 180000,
    HURRY_MS: 30000,           // 종료 임박 안내 시점 (남은 시간)
    RESULT_MS: 5000,
    DANGER_STEPS_MS: [20000, 15000, 10000, 5000], // 남은 시간 기준 위험 구역 단계
    DANGER_WARN_MS: 2000,

    // ---- 아이템 (최종 7종) ----
    ITEM_DROP_CHANCE: 0.5,
    ITEM_FIELD_MS: 30000,
    ITEM_WEIGHTS: {
      balloon: 24,
      water: 24,
      coffee: 20,
      needle: 10,
      helmet: 7,
      shoes: 7,
      ride: 8           // 맵별 전용 탈것 (공통 아이템 유형)
    },
    MAX_HELD: 9,        // 압정/실내화 최대 보유 수량
    DEATH_DROP_RATIO: 0.5,
    RIDE_BOOST: 1.3,    // 탈것 이동속도 배율 (기본 이동속도 상한과 별도)
    RIDE_BREAK_INV_MS: 1500,
    KICK_REACH: 0.85,   // 물풍선/구조물에 '닿았다'고 보는 진행축 거리
    ALIGN_TOL: 0.3,     // 진행 방향 정렬 허용 오차

    // ---- 이동형 구조물 ----
    PUSH_DELAY_MS: 200,     // 접촉 후 첫 밀기까지
    PUSH_INTERVAL_MS: 400,  // 연속 밀기 간격

    // ---- 후반전 특수 기믹 (종료 60초 전부터) ----
    GIMMICK_START_MS: 60000,
    GIMMICK_RETRY_MS: 1000, // 유효 대상이 없을 때 재탐색 간격
    GIMMICKS: {
      office:  { period: 10000, warn: 2000, range: 3 },                 // 정수기 폭발
      lunch:   { period: 10000, warn: 2000, duration: 5000, stepMs: 500, up: 4, down: 7 }, // 국물이 넘칩니다
      dinner:  { period: 10000, warn: 2000, duration: 5000 },           // 불판 과열
      weekend: { warn: 2000, count: 3, stepMs: 400 },                   // 로봇청소기 출동
      club:    { period: 15000, warn: 3000, shakeMs: 400 }              // 비트 드롭
    },

    // ---- 경기 시작 연출 ----
    REVEAL_MS: 1600,           // 선정된 맵 표시 최소 시간
    LOAD_TIMEOUT_MS: 8000,     // 클라이언트 로딩 완료 대기 상한 (무한 대기 방지)

    // ---- AI ----
    BOT_THINK_MS: 150,         // AI 경로 탐색 주기
    MAX_BOTS: 5,
    DEFAULT_BOTS: 3,           // 1인 플레이 기본 AI 상대 수

    // ---- 빈도 제한 ----
    RATE: {
      input: { capacity: 40, perSec: 40 },
      action: { capacity: 12, perSec: 8 },
      chat: { capacity: 4, perSec: 1 },
      lobby: { capacity: 15, perSec: 6 }
    },
    CHAT_MAX: 100
  };
});
