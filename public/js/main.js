/*
 * 크레이지 집현동 - 클라이언트 앱 (화면 전환, 접속/재접속, 대기실, HUD, 입력, 설정)
 */
(function () {
  'use strict';
  var MSG = window.CJ_MSG, CONST = window.CJ_CONST, CFG = window.CJ_CONFIG, ART = window.CJ_ART, AU = window.CJ_AUDIO, GAME = window.CJ_GAME;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  var state = {
    screen: 'entry', myId: null, lobby: null, game: null, snap: null, result: null,
    spectating: false, gfx: 'normal', resultLeft: 0, connected: false
  };
  var TOKEN_KEY = 'cj_token';

  // ---------------- 스테이지 축소 (종횡비 유지) ----------------
  function fit() {
    var s = Math.min(window.innerWidth / 1280, window.innerHeight / 800);
    var st = $('#stage');
    st.style.transform = 'scale(' + s + ')';
    st.style.left = Math.round((window.innerWidth - 1280 * s) / 2) + 'px';
    st.style.top = Math.round((window.innerHeight - 800 * s) / 2) + 'px';
  }
  window.addEventListener('resize', fit);

  // ---------------- 공통 문구 ----------------
  $$('[data-msg]').forEach(function (e) { var v = MSG[e.getAttribute('data-msg')]; if (typeof v === 'string') e.textContent = v; });
  $('#nick-input').placeholder = MSG.nicknamePlaceholder;
  $$('[data-chat-input]').forEach(function (i) { i.placeholder = MSG.chatPlaceholder; });

  // 최초 접속 화면과 대기실에 동일한 SVG 로고
  window.CJ_LOGO.mount($('#logo-big')); window.CJ_LOGO.mount($('#logo-small'));

  var charCanvasCache = {};
  function charCanvas(id, dir, expr) {
    var k = id + dir + expr;
    if (!charCanvasCache[k]) {
      var def = CONST.CHARACTERS.find(function (c) { return c.id === id; });
      charCanvasCache[k] = def ? ART.characterCanvas(def, dir || 'down', 'idle', expr || 'normal') : document.createElement('canvas');
    }
    var src = charCanvasCache[k], c = document.createElement('canvas');
    c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }
  var itemCanvasCache = {};
  function itemCanvas(t) {
    var src = itemCanvasCache[t] || (itemCanvasCache[t] = ART.itemCanvas(t));
    var c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); return c;
  }

  // 최초 화면 캐릭터 6종 + 조작 안내
  CONST.CHARACTERS.forEach(function (c, i) { $('#entry-chars').appendChild(charCanvas(c.id, 'down', i % 3 === 1 ? 'happy' : 'normal')); });
  MSG.controls.forEach(function (c) {
    var d = el('div'); d.appendChild(el('kbd', null, c[0])); d.appendChild(el('span', null, c[1])); $('#help-grid').appendChild(d);
    var k = el('kbd', null, c[0]); $('#hud-keys').appendChild(k); $('#hud-keys').appendChild(el('span', null, c[1]));
  });

  // ---------------- 토스트 / 안내 ----------------
  var toastLast = {};
  function toast(key, params) {
    var text = MSG[key] ? MSG.format(MSG[key], params) : key;
    var now = Date.now();
    if (toastLast[text] && now - toastLast[text] < 1500) return; // 도배 방지
    toastLast[text] = now;
    var box = $('#toasts');
    while (box.children.length >= 3) box.removeChild(box.firstChild);
    var t = el('div', 'toast', text);
    box.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2200);
  }
  var annTimer = null;
  function announce(big, mid, kind, midKind) {
    var a = $('#announce');
    a.innerHTML = '';
    if (big) a.appendChild(el('div', 'big', big));
    if (big && mid) a.appendChild(el('br'));
    if (mid) a.appendChild(el('div', 'mid ' + (midKind || kind || ''), mid));
    clearTimeout(annTimer);
    annTimer = setTimeout(function () { a.innerHTML = ''; }, big && !mid ? 800 : 1700);
  }

  var topTimer = null, lastTop = { t: '', at: 0 };
  var MAP_COLOR = { office: '#2E9CCB', lunch: '#F08A3E', dinner: '#D9502E', weekend: '#E87A9A', club: '#9B4FE0' };
  function announceTop(text, mapId) {
    var now = Date.now();
    if (lastTop.t === text && now - lastTop.at < 3000) return; // 같은 문구 연속 중복 방지
    lastTop = { t: text, at: now };
    var a = $('#announce-top'); a.innerHTML = '';
    var d = el('div', null, text); d.style.setProperty('--c', MAP_COLOR[mapId] || '#59358F'); a.appendChild(d);
    clearTimeout(topTimer); topTimer = setTimeout(function () { a.innerHTML = ''; }, 1500);
  }

  // ---------------- 화면 전환 ----------------
  function show(screen) {
    state.screen = screen;
    ['entry', 'lobby', 'game'].forEach(function (s) { $('#screen-' + s).classList.toggle('hidden', s !== screen); });
    if (screen === 'game') GAME.wake(); else GAME.sleep();
    if (screen === 'entry') { AU.playBgm('lobby'); setTimeout(function () { $('#nick-input').focus(); }, 50); }
    if (screen === 'lobby') { AU.playBgm('lobby'); AU.setHurry(false); }
  }

  // ---------------- 오디오 / 그래픽 설정 ----------------
  function refreshAudioUI() {
    var s = AU.settings;
    $('#entry-bgm').textContent = '♪ ' + MSG.bgm; $('#entry-bgm').classList.toggle('off', s.bgmMute);
    $('#entry-sfx').textContent = '♬ ' + MSG.sfx; $('#entry-sfx').classList.toggle('off', s.sfxMute);
    $('#set-bgm').value = Math.round(s.bgm * 100); $('#set-sfx').value = Math.round(s.sfx * 100);
    $('#set-bgm-mute').checked = s.bgmMute; $('#set-sfx-mute').checked = s.sfxMute;
    $$('[data-gfx]').forEach(function (b) { b.classList.toggle('sel', b.getAttribute('data-gfx') === state.gfx); });
  }
  $('#entry-bgm').onclick = function () { AU.unlock(); AU.set('bgmMute', !AU.settings.bgmMute); refreshAudioUI(); };
  $('#entry-sfx').onclick = function () { AU.unlock(); AU.set('sfxMute', !AU.settings.sfxMute); refreshAudioUI(); AU.sfx('click'); };
  $('#set-bgm').oninput = function () { AU.set('bgm', this.value / 100); };
  $('#set-sfx').oninput = function () { AU.set('sfx', this.value / 100); };
  $('#set-bgm-mute').onchange = function () { AU.set('bgmMute', this.checked); };
  $('#set-sfx-mute').onchange = function () { AU.set('sfxMute', this.checked); };
  $$('[data-gfx]').forEach(function (b) {
    b.onclick = function () { state.gfx = b.getAttribute('data-gfx'); GAME.setGfx(state.gfx); try { localStorage.setItem('cj_gfx', state.gfx); } catch (e) { /* 무시 */ } refreshAudioUI(); };
  });
  try { state.gfx = localStorage.getItem('cj_gfx') || 'normal'; } catch (e) { /* 무시 */ }
  GAME.setGfx(state.gfx);

  function toggleSettings(open) {
    var m = $('#settings');
    if (open == null) open = m.classList.contains('hidden');
    m.classList.toggle('hidden', !open);
    refreshAudioUI();
  }
  document.addEventListener('click', function (e) {
    AU.unlock(); // 브라우저 자동재생 제한: 최초 클릭 후 활성화
    var t = e.target.closest('[data-action]');
    if (!t) { if (e.target.closest('button')) AU.sfx('click'); return; }
    AU.sfx('click');
    var a = t.getAttribute('data-action');
    if (a === 'settings') toggleSettings(true);
    if (a === 'close-settings') toggleSettings(false);
    if (a === 'leave') leave();
    if (a === 'abort') $('#confirm-abort').classList.remove('hidden');
    if (a === 'abort-no') $('#confirm-abort').classList.add('hidden');
    if (a === 'abort-yes') { $('#confirm-abort').classList.add('hidden'); socket.emit('game:abort'); }
  });

  // ---------------- 소켓 ----------------
  var socket = io({ transports: ['websocket', 'polling'], reconnectionDelay: 800, reconnectionDelayMax: 4000, timeout: 10000 });
  var everConnected = false, slowTimer = null;
  function connectOverlay(text, retry) {
    $('#connect').classList.toggle('hidden', !text);
    $('#connect-text').textContent = text || '';
    $('#connect-retry').classList.toggle('hidden', !retry);
  }
  function startConnecting() {
    connectOverlay(everConnected ? MSG.reconnecting : MSG.connecting, false);
    clearTimeout(slowTimer);
    // 무료 서버 절전 해제 대기 등 연결 지연 안내
    slowTimer = setTimeout(function () { if (!socket.connected) connectOverlay(MSG.connectSlow, true); }, 6000);
  }
  $('#connect-retry').onclick = function () { startConnecting(); socket.connect(); };
  startConnecting();

  socket.on('connect', function () {
    clearTimeout(slowTimer);
    state.connected = true;
    var token = sessionStorage.getItem(TOKEN_KEY);
    if (token) {
      socket.emit('resume', { token: token }, function (r) {
        connectOverlay(null);
        if (r && r.ok) { state.myId = r.id; if (state.screen === 'entry') show('lobby'); refreshLobby(); }
        else {
          sessionStorage.removeItem(TOKEN_KEY);
          state.myId = null; state.game = null; GAME.clear();
          show('entry');
          if (everConnected || token) $('#entry-error').textContent = MSG.reconnectFail;
        }
        everConnected = true;
      });
    } else {
      connectOverlay(null);
      everConnected = true;
      if (state.screen !== 'entry') show('entry');
    }
  });
  socket.on('disconnect', function (reason) {
    state.connected = false;
    if (reason === 'io client disconnect') return;
    toast('disconnected');
    startConnecting();
  });
  socket.io.on('reconnect_failed', function () { connectOverlay(MSG.disconnected, true); });

  $('#entry-form').onsubmit = function (e) {
    e.preventDefault();
    AU.unlock();
    var nick = $('#nick-input').value.trim();
    if (!/^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]{2,10}$/.test(nick)) { $('#entry-error').textContent = MSG.badNick; return; }
    if (!socket.connected) { startConnecting(); return; }
    socket.emit('join', { nickname: nick }, function (r) {
      if (!r || !r.ok) { $('#entry-error').textContent = MSG[r && r.error] || MSG.disconnected; return; }
      $('#entry-error').textContent = '';
      state.myId = r.id;
      sessionStorage.setItem(TOKEN_KEY, r.token);
      if (state.screen === 'entry') show('lobby');
      refreshLobby();
    });
  };

  function leave() {
    socket.emit('leave');
    sessionStorage.removeItem(TOKEN_KEY);
    state.myId = null; state.game = null; state.lobby = null;
    GAME.clear();
    toggleSettings(false);
    $('#result').classList.add('hidden');
    show('entry');
  }

  socket.on('kicked', function () {
    sessionStorage.removeItem(TOKEN_KEY);
    state.myId = null; state.game = null; GAME.clear();
    show('entry');
    $('#entry-error').textContent = MSG.kicked;
  });
  socket.on('toast', function (t) { toast(t.key, t.params); if (t.key === 'itemUnusable') AU.sfx('fail'); });

  // ---------------- 채팅 ----------------
  var CHAT_MAX_DOM = 80; // 최근 메시지만 렌더링 (DOM 부하 방지)
  function charColorOf(id) {
    var pools = [];
    if (state.lobby) pools = pools.concat(state.lobby.members);
    if (state.game) pools = pools.concat(state.game.players);
    var m = pools.find(function (x) { return x.id === id; });
    var c = m && CONST.CHARACTERS.find(function (ch) { return ch.id === m.charId; });
    return c ? c.color : '#59358F';
  }
  function nearBottom(log) { return log.scrollHeight - log.scrollTop - log.clientHeight < 30; }
  function addChat(m) {
    [['#lobby-chat-log', '#lobby-new-msg'], ['#game-chat-log', '#game-new-msg']].forEach(function (pair) {
      var log = $(pair[0]), badge = $(pair[1]);
      var stick = nearBottom(log);
      var line = el('div', m.sys ? 'sys' : (m.id === state.myId ? 'mine' : null));
      if (m.sys) line.textContent = m.text;
      else {
        var b = el('span', 'nick' + (m.id === state.myId ? ' me' : ''), m.nick); // textContent로만 표시 (스크립트 실행 방지)
        b.style.color = charColorOf(m.id);
        line.appendChild(b); line.appendChild(document.createTextNode(m.text));
      }
      log.appendChild(line);
      while (log.children.length > CHAT_MAX_DOM) log.removeChild(log.firstChild);
      if (stick || m.id === state.myId) { log.scrollTop = log.scrollHeight; badge.classList.add('hidden'); }
      else badge.classList.remove('hidden'); // 이전 채팅을 읽는 중이면 강제로 내리지 않음
    });
  }
  [['#lobby-chat-log', '#lobby-new-msg'], ['#game-chat-log', '#game-new-msg']].forEach(function (pair) {
    var log = $(pair[0]), badge = $(pair[1]);
    log.addEventListener('scroll', function () { if (nearBottom(log)) badge.classList.add('hidden'); });
    badge.onclick = function () { log.scrollTop = log.scrollHeight; badge.classList.add('hidden'); };
  });
  socket.on('chat:history', function (list) { $('#lobby-chat-log').innerHTML = ''; $('#game-chat-log').innerHTML = ''; (list || []).forEach(addChat); });
  socket.on('chat', addChat);
  var composeEnterAt = 0;
  $$('[data-chat]').forEach(function (f) {
    var input = f.querySelector('input');
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) composeEnterAt = performance.now(); // 한글 조합 확정용 Enter
    });
    f.onsubmit = function (e) {
      e.preventDefault();
      if (performance.now() - composeEnterAt < 40) return; // 조합 중 Enter로 잘못 전송되지 않도록
      var text = input.value.trim().slice(0, CFG.CHAT_MAX);
      if (text) socket.emit('chat', { text: text });
      input.value = '';
      if (state.screen === 'game') input.blur(); // 전송 후 게임 조작으로 복귀
    };
  });

  // ---------------- 대기실 ----------------
  var mapThumbs = {};
  function buildLobbyStatic() {
    // 캐릭터 선택 버튼
    CONST.CHARACTERS.forEach(function (c) {
      var b = el('button', 'char-btn'); b.dataset.id = c.id;
      b.appendChild(charCanvas(c.id, 'down', 'normal'));
      var sw = el('i', 'swatch'); sw.style.background = c.color; b.appendChild(sw);
      b.appendChild(el('div', 'owner'));
      b.onclick = function () { socket.emit('lobby:char', { charId: c.id }); };
      $('#char-pick').appendChild(b);
    });
    // 맵 썸네일 (실제 맵 축소)
    CONST.VOTE_IDS.forEach(function (id) {
      var b = el('button', 'map-btn'); b.dataset.id = id;
      if (id === 'random') { b.appendChild(el('div', 'rand', '?')); b.appendChild(el('span', null, MSG.random)); }
      else {
        try { mapThumbs[id] = ART.mapPreview(id, 140); b.appendChild(mapThumbs[id]); } catch (e) { b.appendChild(el('div', 'rand', '?')); }
        b.appendChild(el('span', null, MSG.maps[id].name));
      }
      b.onclick = function () { socket.emit('lobby:vote', { mapId: id }); }; // 선택 = 비공개 투표 + 준비 완료, 재클릭 = 취소
      $('#map-pick').appendChild(b);
    });
    ['solo', 'team22', 'team33', 'team222'].forEach(function (m) {
      var b = el('button', 'mode-btn', MSG.modes[m]); b.dataset.id = m;
      b.onclick = function () { socket.emit('lobby:mode', { mode: m }); };
      $('#mode-pick').appendChild(b);
    });
  }
  buildLobbyStatic();

  // 대기실 상태가 입장 응답보다 먼저 도착하는 경우를 위해 저장된 상태로 다시 그린다
  function refreshLobby() {
    var l = state.lobby;
    if (!l || !state.myId) return;
    var me = l.members.find(function (m) { return m.id === state.myId; });
    if (me) renderLobby(l, me);
  }
  socket.on('lobby', function (l) {
    var prevHost = state.lobby && state.lobby.hostId;
    state.lobby = l;
    if (!state.myId) return;
    var me = l.members.find(function (m) { return m.id === state.myId; });
    if (!me) return;
    if (l.phase === 'lobby' && state.screen === 'game') { returnToLobby(); return; } // 재접속 대기 중 경기가 끝난 경우 포함
    if (state.screen === 'entry') show('lobby');
    renderLobby(l, me);
  });

  function renderLobby(l, me) {
    var players = l.members.filter(function (m) { return m.role === 'player'; });
    $('#lobby-count').textContent = MSG.players + ' ' + l.members.length + ' / ' + l.max; // AI는 접속 인원에 미포함
    var isHost = l.hostId === state.myId;
    // 플레이어 슬롯 6개
    var slots = $('#slots'); slots.innerHTML = '';
    for (var i = 0; i < 6; i++) {
      var m = l.members[i];
      if (!m) { var e = el('div', 'slot empty'); e.appendChild(el('div', 'plus', '+')); e.appendChild(el('div', null, MSG.emptySlot)); slots.appendChild(e); continue; }
      var d = el('div', 'slot' + (m.id === state.myId ? ' me' : ''));
      var cdef = CONST.CHARACTERS.find(function (c) { return c.id === m.charId; });
      if (cdef && m.id !== state.myId) d.style.setProperty('--tint', mix(cdef.color, 0.84));
      var cv = charCanvas(m.charId, 'down', m.ready ? 'happy' : 'normal'); cv.className = 'slot-char'; d.appendChild(cv);
      d.appendChild(el('div', 'slot-nick', m.nick));
      var stTxt = !m.connected ? MSG.reconnectingMember : m.role === 'spectator' ? MSG.spectating : (m.ready ? MSG.ready : MSG.notReady);
      d.appendChild(el('div', 'slot-state' + (!m.connected ? ' off' : m.ready ? ' ready' : ''), stTxt));
      if (m.isHost) d.appendChild(el('div', 'badge-host', MSG.host));
      if (m.id === state.myId) d.appendChild(el('div', 'badge-me', MSG.you));
      if (m.team) { var tb = el('div', 'badge-team'); tb.style.background = CONST.TEAM_COLORS[m.team]; d.appendChild(tb); }
      if (isHost && m.id !== state.myId && l.phase === 'lobby') {
        (function (id) { var k = el('button', 'kick', MSG.kick); k.onclick = function () { socket.emit('lobby:kick', { id: id }); }; d.appendChild(k); })(m.id);
      }
      slots.appendChild(d);
    }
    // 캐릭터 선택 (투표 후에도 변경 가능, 투표 유지)
    $$('.char-btn').forEach(function (b) {
      var owner = l.members.find(function (m) { return m.charId === b.dataset.id; });
      var wasSel = b.classList.contains('sel');
      b.classList.toggle('sel', !!owner && owner.id === state.myId);
      b.classList.toggle('taken', !!owner && owner.id !== state.myId);
      b.querySelector('.owner').textContent = owner && owner.id !== state.myId ? owner.nick : '';
      if (!wasSel && b.classList.contains('sel') && renderLobby.once) AU.sfx('pickup');
    });
    renderLobby.once = true;
    // 맵 카드: 본인이 선택한 맵만 강조 (다른 사람 선택은 표시하지 않음)
    $$('.map-btn').forEach(function (b) { b.classList.toggle('sel', b.dataset.id === l.myVote); b.disabled = l.phase !== 'lobby'; });
    // 게임 모드
    $$('.mode-btn').forEach(function (b) {
      var ok = l.availableModes.indexOf(b.dataset.id) >= 0;
      b.disabled = !ok || !isHost;
      b.classList.toggle('sel', b.dataset.id === l.mode);
    });
    // 팀
    var def = CONST.MODES[l.mode];
    var tp = $('#team-pick'); tp.innerHTML = '';
    tp.classList.toggle('hidden', !def.teams);
    var teamOk = true;
    if (def.teams) {
      tp.appendChild(el('span', null, MSG.team));
      CONST.TEAM_IDS.slice(0, def.teams).forEach(function (t) {
        var n = players.filter(function (m) { return m.team === t; }).length;
        if (n !== def.perTeam) teamOk = false;
        var b = el('button', 'team-btn' + (me.team === t ? ' sel' : ''), MSG.teamNames[t] + ' ' + n + '/' + def.perTeam);
        b.style.background = CONST.TEAM_COLORS[t];
        b.onclick = function () { socket.emit('lobby:team', { team: t }); };
        tp.appendChild(b);
      });
      if (isHost) { var ab = el('button', 'btn btn-soft btn-sm', MSG.autoTeam); ab.onclick = function () { socket.emit('lobby:autoTeam'); }; tp.appendChild(ab); }
    }
    // AI 상대 (실제 접속자가 1명일 때만)
    var bp = $('#bot-pick'); bp.innerHTML = '';
    var solo = players.length === 1;
    bp.classList.toggle('hidden', !solo);
    if (solo) {
      bp.appendChild(el('span', 'bp-label', MSG.aiOpponents));
      bp.appendChild(el('span', 'bp-hint', MSG.aiSoloHint));
      var minus = el('button', 'btn btn-soft bp-step', '−'), plus = el('button', 'btn btn-soft bp-step', '+');
      minus.disabled = !isHost || l.botCount <= 1; plus.disabled = !isHost || l.botCount >= CFG.MAX_BOTS;
      minus.onclick = function () { socket.emit('lobby:bots', { count: l.botCount - 1 }); };
      plus.onclick = function () { socket.emit('lobby:bots', { count: l.botCount + 1 }); };
      bp.appendChild(minus); bp.appendChild(el('span', 'bp-num', MSG.format(MSG.aiCount, { n: l.botCount }))); bp.appendChild(plus);
    }
    // 방장: 게임 시작 (전원 준비 불필요) / 나머지: 본인 준비 상태
    var mb = $('#main-btn'), ms = $('#my-status');
    var readyN = players.filter(function (m) { return m.ready; }).length;
    if (isHost) {
      mb.classList.remove('hidden'); ms.classList.add('hidden');
      mb.textContent = MSG.start;
      mb.disabled = l.phase !== 'lobby' || !teamOk;
      mb.onclick = function () { socket.emit('lobby:start'); };
    } else {
      mb.classList.add('hidden'); ms.classList.remove('hidden');
      ms.textContent = me.ready ? MSG.ready : MSG.notReady;
      ms.classList.toggle('ready', !!me.ready);
    }
    $('#lobby-hint').textContent = l.phase !== 'lobby' ? MSG.inProgress
      : (def.teams && !teamOk) ? MSG.teamMismatch
      : (!me.ready ? MSG.mapSelectHint : (MSG.ready + ' ' + readyN + ' / ' + players.length));
  }
  function mix(hex, k) {
    var c = hex.replace('#', ''), r = parseInt(c.substr(0, 2), 16), g = parseInt(c.substr(2, 2), 16), b = parseInt(c.substr(4, 2), 16);
    return 'rgb(' + Math.round(r + (255 - r) * k) + ',' + Math.round(g + (255 - g) * k) + ',' + Math.round(b + (255 - b) * k) + ')';
  }
  var prevHostWas = null;

  // ---------------- 게임 ----------------
  socket.on('game:init', function (init) {
    state.game = init;
    state.result = null;
    var mine = init.players.find(function (p) { return p.id === state.myId; });
    state.spectating = !mine || (init.snap.p.find(function (p) { return p.id === state.myId; }) || {}).s === 'dead';
    $('#result').classList.add('hidden');
    $('#spectate-badge').classList.toggle('hidden', !state.spectating);
    $('#hud-time').classList.remove('hurry');
    show('game');
    var rv = $('#reveal');
    if (init.snap.ph === 'loading') {
      // 선정된 맵의 썸네일과 이름을 짧게 표시 (득표 정보는 공개하지 않음)
      rv.innerHTML = '';
      var box = el('div', 'reveal-box');
      try { box.appendChild(ART.mapPreview(init.mapId, 400)); } catch (e) { /* 무시 */ }
      box.appendChild(el('div', 'rv-title', MSG.format(MSG.mapChosen, { map: MSG.maps[init.mapId].name })));
      box.appendChild(el('div', 'rv-sub', MSG.loading));
      rv.appendChild(box);
      rv.classList.remove('hidden');
    } else rv.classList.add('hidden');
    $('#abort-btn').textContent = MSG.abort;
    $('#abort-btn').classList.toggle('hidden', !(init.soloAI && mine));
    GAME.setup(init, state.myId, function () { socket.emit('game:loaded'); });
    AU.playBgm(init.mapId);
    AU.setHurry(init.snap.tl <= CFG.HURRY_MS && init.snap.ph === 'playing');
    $('#hud-map').textContent = MSG.maps[init.mapId].name;
    $('#hud-mode').textContent = init.soloAI ? MSG.soloAi : MSG.modes[init.mode];
    buildPlayerCards(init);
    updateHud(init.snap);
  });
  socket.on('game:snap', function (s) {
    state.snap = s;
    if (s.ph !== 'loading') $('#reveal').classList.add('hidden');
    GAME.snap(s); updateHud(s);
  });
  socket.on('game:aborted', function () {
    toast('abortDone'); toast('returnLobby');
    $('#confirm-abort').classList.add('hidden');
    returnToLobby();
  });
  socket.on('game:ev', function (evs) { GAME.events(evs); });

  var cards = {};
  function buildPlayerCards(init) {
    var box = $('#hud-players'); box.innerHTML = ''; cards = {};
    init.players.forEach(function (p) {
      var c = el('div', 'pcard' + (p.id === state.myId ? ' me' : ''));
      c.appendChild(charCanvas(p.charId, 'down', 'normal'));
      if (p.team) { var td = el('i', 'team-dot'); td.style.background = CONST.TEAM_COLORS[p.team]; c.appendChild(td); }
      var info = el('div'); info.appendChild(el('div', 'pn', p.nick)); var ps = el('div', 'ps'); info.appendChild(ps); c.appendChild(info);
      var pk = el('div', 'pk'); c.appendChild(pk);
      box.appendChild(c);
      cards[p.id] = { el: c, ps: ps, pk: pk, last: '' };
    });
  }

  var lastSlotsKey = '', lastStatsKey = '';
  function updateHud(s) {
    if (!s || !state.game) return;
    var t = Math.ceil(s.tl / 1000);
    $('#hud-time').textContent = Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2);
    $('#hud-time').classList.toggle('hurry', s.ph === 'playing' && s.tl <= CFG.HURRY_MS);
    var alive = s.p.filter(function (p) { return p.s !== 'dead'; }).length;
    $('#hud-alive').textContent = MSG.survivors + ' ' + alive + '/' + s.p.length;
    s.p.forEach(function (p) {
      var c = cards[p.id]; if (!c) return;
      var txt = p.s === 'dead' ? MSG.eliminated : p.s === 'trapped' ? '물방울!' : !p.cn ? MSG.reconnectingMember : '';
      var key = p.s + txt + p.cn;
      if (key !== c.last) {
        c.last = key;
        c.el.classList.toggle('dead', p.s === 'dead'); c.el.classList.toggle('trapped', p.s === 'trapped');
        c.ps.textContent = txt;
      }
    });
    var me = s.p.find(function (p) { return p.id === state.myId; });
    if (me && me.s === 'dead' && !state.spectating) { state.spectating = true; $('#spectate-badge').classList.remove('hidden'); }
    if (me) {
      var used = s.b.filter(function (b) { return b[4] === me.id; }).length;
      var sk = [me.mb - used, me.mb, me.pw, me.sp].join('|');
      if (sk !== lastStatsKey) {
        lastStatsKey = sk;
        var st = $('#hud-stats'); st.innerHTML = '';
        [['balloon', (me.mb - used) + '/' + me.mb, MSG.balloonsLabel], ['water', me.pw, MSG.powerLabel], ['coffee', me.sp.toFixed(1), MSG.speedLabel]].forEach(function (x) {
          var d = el('div', 'stat'); d.appendChild(itemCanvas(x[0])); d.appendChild(document.createTextNode(x[1])); d.appendChild(el('small', null, x[2])); st.appendChild(d);
        });
      }
      var hk = [me.nd, me.hm, me.sh, me.rd].join('|');
      if (hk !== lastSlotsKey) {
        lastSlotsKey = hk;
        var box = $('#hud-held'); box.innerHTML = '';
        var ride = CONST.RIDES[state.game.mapId];
        [['needle', me.nd, MSG.heldNeedle, true], ['helmet', me.hm, MSG.heldHelmet], ['shoes', me.sh, MSG.heldShoes], ['ride_' + ride, me.rd, MSG.rides[ride]]].forEach(function (x) {
          var d = el('div', 'held' + (x[1] ? '' : ' off'));
          d.appendChild(itemCanvas(x[0]));
          d.appendChild(el('small', null, x[2]));
          if ((x[0] === 'needle' || x[0] === 'shoes') && x[1] > 1) d.appendChild(el('span', 'cnt', '×' + x[1]));
          if (x[3]) d.appendChild(el('kbd', null, 'Shift'));
          box.appendChild(d);
        });
      }
    } else if (lastSlotsKey !== 'spec') {
      lastSlotsKey = 'spec'; lastStatsKey = '';
      $('#hud-stats').innerHTML = ''; $('#hud-held').innerHTML = '';
      $('#hud-stats').appendChild(el('div', 'stat', MSG.spectating));
    }
    // 기믹 상태
    var g = s.g, M = MSG.maps[state.game.mapId];
    var gm = $('#hud-gimmick');
    if (g) {
      var on = g.phase !== 'off';
      var key2 = (on ? 'on' : Math.ceil((g.left || 0) / 1000)) + '|' + (s.dl || s.dw ? 1 : 0);
      if (gm.dataset.k !== key2) {
        gm.dataset.k = key2; gm.innerHTML = '';
        gm.appendChild(el('div', 'gm-title', MSG.format(MSG.gimmickTitle, { map: M.name })));
        gm.appendChild(el('div', 'gm-state', on ? M.gimmick : MSG.format(MSG.gimmickSoon, { n: Math.ceil((g.left || 0) / 1000) })));
        var bar = el('div', 'gm-bar'), fill = el('i');
        fill.style.width = (on ? 100 : Math.max(0, 100 - (g.left || 0) / (CFG.MATCH_MS - CFG.GIMMICK_START_MS) * 100)) + '%';
        bar.appendChild(fill); gm.appendChild(bar);
        if (on) gm.appendChild(el('div', 'gm-title', MSG.gimmickOn));
        if (s.dl || s.dw) gm.appendChild(el('div', 'gm-title', '⚠ ' + MSG.danger));
      }
    }
  }

  socket.on('game:end', function (r) {
    state.result = r;
    GAME.end(r);
    var me = r.players.find(function (p) { return p.id === state.myId; });
    var M = MSG.maps[r.mapId];
    var outcome = r.outcome === 'draw' ? 'draw' : (me && r.winnerIds.indexOf(me.id) >= 0 ? 'win' : (me ? 'lose' : 'spec'));
    AU.setHurry(false);
    AU.sfx(outcome === 'win' ? 'win' : outcome === 'lose' ? 'lose' : 'draw');
    var box = el('div', 'result-box theme-' + r.mapId);
    var main = outcome === 'win' ? MSG.win : outcome === 'lose' ? MSG.lose : outcome === 'draw' ? MSG.draw : (r.winnerTeam ? MSG.format(MSG.teamWin, { team: MSG.teamNames[r.winnerTeam] }) : MSG.gameOver);
    box.appendChild(el('div', 'result-main', main));
    // 무승부는 모든 맵에서 '무승부'만 표시
    if (outcome === 'win') box.appendChild(el('div', 'result-sub', M.win));
    if (outcome === 'lose') box.appendChild(el('div', 'result-sub', M.lose));
    if (outcome === 'spec' && r.outcome !== 'draw' && !r.winnerTeam) {
      var wn = r.players.filter(function (p) { return r.winnerIds.indexOf(p.id) >= 0; }).map(function (p) { return p.nick; }).join(', ');
      box.appendChild(el('div', 'result-sub', wn + ' ' + MSG.win));
    }
    var team = !!CONST.MODES[r.mode].teams;
    var table = el('table', 'result-table');
    var hr = el('tr');
    [MSG.rank, '', '닉네임', MSG.kills].concat(team ? [MSG.rescues] : []).forEach(function (h) { hr.appendChild(el('th', null, h)); });
    table.appendChild(hr);
    r.players.forEach(function (p) {
      var tr = el('tr', p.id === state.myId ? 'me' : null);
      tr.appendChild(el('td', null, p.rank + '위'));
      var tdc = el('td'); tdc.appendChild(charCanvas(p.charId, 'down', r.winnerIds.indexOf(p.id) >= 0 ? 'happy' : (p.alive ? 'normal' : 'sad'))); tr.appendChild(tdc);
      var tn = el('td', null, p.nick + (p.team ? ' · ' + MSG.teamNames[p.team] : '')); tr.appendChild(tn);
      tr.appendChild(el('td', null, String(p.kills)));
      if (team) tr.appendChild(el('td', null, String(p.rescues)));
      table.appendChild(tr);
    });
    box.appendChild(table);
    var foot = el('div', 'result-foot', MSG.format(MSG.backToLobby, { n: Math.ceil(r.ms / 1000) }));
    box.appendChild(foot);
    var res = $('#result'); res.innerHTML = ''; res.appendChild(box);
    setTimeout(function () { if (state.result === r) res.classList.remove('hidden'); }, 900);
    state.resultFoot = foot;
  });
  socket.on('result:tick', function (d) {
    if (state.resultFoot) state.resultFoot.textContent = MSG.format(MSG.backToLobby, { n: Math.ceil(d.left / 1000) });
  });
  socket.on('lobby:return', returnToLobby);
  function returnToLobby() {
    $('#reveal').classList.add('hidden'); $('#abort-btn').classList.add('hidden');
    state.result = null; state.game = null; state.spectating = false; state.resultFoot = null;
    $('#result').classList.add('hidden');
    GAME.clear();
    lastSlotsKey = ''; lastStatsKey = '';
    show('lobby');
    refreshLobby();
  }

  // ---------------- 입력 ----------------
  var held = []; // 누른 순서 (가장 최근 방향 우선)
  var KEYMAP = { ArrowUp: 1, KeyW: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3, ArrowRight: 4, KeyD: 4 };
  function chatFocused() { var a = document.activeElement; return a && a.tagName === 'INPUT'; }
  function inGame() { return state.screen === 'game' && state.game && !state.result; }
  window.addEventListener('keydown', function (e) {
    AU.unlock();
    if (e.code === 'Escape') {
      if (chatFocused()) { document.activeElement.value = ''; document.activeElement.blur(); return; } // 채팅 입력 취소
      if (state.screen !== 'entry') toggleSettings();
      return;
    }
    if (state.screen !== 'game') return;
    if (e.code === 'Enter') {
      var gi = $('.hud-chat input');
      if (!chatFocused()) { e.preventDefault(); held = []; gi.focus(); } // 이동 입력 초기화 후 채팅
      return;
    }
    if (chatFocused()) return; // 채팅 입력 중 이동/공격 차단
    var d = KEYMAP[e.code];
    if (d) { e.preventDefault(); held = held.filter(function (x) { return x !== d; }); held.push(d); return; }
    if (!inGame()) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) socket.emit('act', { type: 'place' }); return; } // 길게 눌러도 연속 설치되지 않음
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) { socket.emit('act', { type: 'use' }); return; } // 압정 (감금 시)
  });
  window.addEventListener('keyup', function (e) {
    var d = KEYMAP[e.code];
    if (d) held = held.filter(function (x) { return x !== d; });
  });
  // 포커스를 잃으면 이동 입력 초기화
  window.addEventListener('blur', function () { held = []; });
  document.addEventListener('visibilitychange', function () {
    held = [];
    if (!document.hidden && state.screen === 'game' && socket.connected) socket.emit('sync'); // 브라우저 복귀 시 전체 동기화
  });

  GAME.boot('phaser-root', {
    inputDir: function () { return held.length ? held[held.length - 1] : 0; },
    canControl: function () { return !chatFocused() && inGame(); },
    send: function (ev, data) { if (socket.connected) socket.emit(ev, data); },
    announce: announce,
    announceTop: announceTop,
    onSpectate: function () { state.spectating = true; $('#spectate-badge').classList.remove('hidden'); },
    onHurry: function () { $('#hud-time').classList.add('hurry'); }
  });

  fit();
  refreshAudioUI();
  show('entry');
})();
