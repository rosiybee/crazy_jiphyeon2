/*
 * 크레이지 집현동 - 한국어 안내 문구
 * 모든 사용자 대상 문구는 이 파일에서 수정합니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJ_MSG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  return {
    title: '크레이지 집현동',
    titleEn: 'CRAZY JIPHYEON',
    subtitle: '오늘도 한 판?',
    nicknamePlaceholder: '닉네임을 입력해 주세요.',
    enter: '입장하기',
    emptySlot: '빈자리',
    host: '방장',
    notReady: '준비 중',
    ready: '준비 완료',
    mapSelect: '맵 선택',
    mapSelectHint: '플레이하고 싶은 맵을 선택해 주세요.',
    mapChosen: '이번 맵은 {map}입니다!',
    aiOpponents: 'AI 상대',
    aiSoloHint: '혼자서도 플레이할 수 있어요.',
    aiCount: '{n}명',
    abort: '경기 종료',
    abortConfirm: '경기를 종료하시겠어요?',
    abortDone: '경기를 종료했습니다.',
    returnLobby: '대기실로 돌아갑니다.',
    confirm: '확인',
    cancel: '취소',
    noGimmick: '특수 기믹 없음',
    gimmickTitle: '{map} 특수 기믹',
    gimmickNext: '다음 기믹까지 {n}초',
    random: '랜덤',
    gameMode: '게임 모드',
    team: '팀 선택',
    autoTeam: '자동 배정',
    start: '게임 시작',
    countdown: ['3', '2', '1', 'START!'],
    trapped: '물방울에 갇혔어요!',
    rescued: '팀원을 구출했어요!',
    escaped: '탈출 성공!',
    eliminated: '탈락',
    spectating: '관전 중',
    danger: '안전한 곳으로 이동하세요!',
    gameOver: '경기 종료',
    win: '승리!',
    lose: '패배',
    draw: '무승부',
    backToLobby: '{n}초 후 대기실로 돌아갑니다.',
    full: '현재 정원이 가득 찼어요.',
    dupNick: '이미 사용 중인 닉네임이에요.',
    badNick: '한글, 영문, 숫자 2~10자로 입력해 주세요.',
    disconnected: '서버 연결이 끊겼어요.',
    reconnecting: '다시 연결하는 중이에요.',
    reconnectFail: '대기실에 다시 입장해 주세요.',
    inProgress: '게임이 진행 중이에요.',
    spectateJoin: '이번 경기는 관전으로 참여해요.',
    loading: '게임을 준비하고 있어요.',
    connecting: '서버에 연결하는 중이에요.',
    connectSlow: '서버 연결이 지연되고 있어요.',
    retry: '다시 연결하기',
    hostChanged: '방장이 변경되었어요.',
    dupChar: '이미 선택된 캐릭터예요.',
    teamMismatch: '팀 인원을 확인해 주세요.',
    kicked: '방장에 의해 퇴장되었어요.',
    itemUnusable: '지금은 사용할 수 없어요.',
    settings: '설정',
    bgm: '배경음악',
    sfx: '효과음',
    graphics: '그래픽 설정',
    gfxNormal: '일반',
    gfxLow: '저사양',
    close: '닫기',
    leave: '나가기',
    kick: '강제 퇴장',
    mute: '음소거',
    players: '현재 접속 인원',
    chatPlaceholder: 'Enter로 채팅',
    reconnectingMember: '재접속 대기',
    you: '나',
    rank: '순위',
    kills: '탈락시킨 횟수',
    rescues: '구출 횟수',
    alive: '생존',
    survivors: '생존 인원',
    timeLeft: '남은 시간',
    balloonsLabel: '물풍선',
    powerLabel: '물줄기',
    speedLabel: '이동속도',
    helmetOn: '안전모 착용',
    teamWin: '{team}팀 승리!',
    controlsTitle: '조작 방법',
    controls: [
      ['방향키 / WASD', '이동 · 구조물 밀기'],
      ['Space', '물풍선 설치'],
      ['Shift', '감금 시 압정 사용'],
      ['Enter', '채팅'],
      ['Esc', '설정']
    ],
    pickup: '{name} 획득!',
    rideBreak: '탈것 파괴!',
    pushHint: '밀 수 있어요!',
    newMessage: '새 메시지 ↓',
    send: '전송',
    heldNeedle: '압정',
    heldShoes: '실내화',
    heldHelmet: '안전모',
    heldRide: '탈것',
    rides: { chair: '사무용 의자', cart: '배식 카트', sojubox: '소주박스', robovac: '로봇청소기', board: '네온 전동보드' },
    gimmickSoon: '특수 기믹까지 {n}초',
    gimmickOn: '특수 기믹 진행 중',
    hurryCommon: '종료 30초 전!',

    modes: {
      solo: '개인전',
      team22: '2:2 팀전',
      team33: '3:3 팀전',
      team222: '2:2:2 팀전'
    },
    soloAi: '개인전 · AI 대전',
    teamNames: { A: '레드', B: '블루', C: '그린' },

    maps: {
      office: {
        name: '집현동',
        desc: '오늘도 출근! 귀여운 미니어처 사무실',
        start: '업무를 시작합니다!',
        hurry: '퇴근 시간이 다가옵니다!',
        win: '칼퇴에 성공했습니다!',
        lose: '야근이 확정되었습니다!',
        draw: '무승부',
        gimmick: '정수기 폭발!'
      },
      lunch: {
        name: '점심시간',
        desc: '밝고 따뜻한 구내식당',
        start: '맛점하세요!',
        hurry: '점심시간이 끝나갑니다!',
        win: '오늘 점심은 꿀맛!',
        lose: '점심시간 종료!',
        draw: '무승부',
        gimmick: '국물이 넘칩니다!'
      },
      dinner: {
        name: '회식',
        desc: '지글지글 삼겹살 고깃집',
        start: '회식을 시작합니다!',
        hurry: '회식이 끝나갑니다!',
        win: '오늘 회식의 주인공!',
        lose: '먼저 들어가겠습니다!',
        draw: '무승부',
        gimmick: '불판 과열!'
      },
      weekend: {
        name: '주말',
        desc: '아무 걱정 없는 아늑한 우리 집',
        start: '주말을 즐겨볼까요?',
        hurry: '주말이 끝나갑니다!',
        win: '완벽한 주말입니다!',
        lose: '휴식에 실패했습니다!',
        draw: '무승부',
        gimmick: '로봇청소기 출동!'
      },
      club: {
        name: '불금',
        desc: '퇴근 후 신나는 파티 타임',
        start: '파티를 시작합니다!',
        hurry: '파티가 끝나갑니다!',
        win: '오늘 밤의 주인공!',
        lose: '파티에서 탈락했습니다!',
        draw: '무승부',
        gimmick: '비트 드롭!'
      }
    },

    items: {
      balloon: { name: '물풍선', desc: '동시 설치 수 +1' },
      water: { name: '생수통', desc: '물줄기 길이 +1' },
      coffee: { name: '아메리카노', desc: '이동속도 +0.5' },
      needle: { name: '압정', desc: '감금 중 Shift로 자력 탈출' },
      helmet: { name: '안전모', desc: '물줄기 1회 자동 방어' },
      shoes: { name: '실내화', desc: '물풍선 쪽으로 이동하면 자동 걷어차기' },
      ride: { name: '탈것', desc: '이동속도 30% 증가 · 1회 방어' }
    },

    format: function (s, params) {
      return String(s).replace(/\{(\w+)\}/g, function (_, k) {
        return params && params[k] != null ? params[k] : '';
      });
    }
  };
});
