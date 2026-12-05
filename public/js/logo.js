/*
 * 크레이지 집현동 - 게임 로고 (SVG)
 * 최초 접속 화면과 대기실에서 동일한 로고를 사용한다.
 * 구성: 물방울 마스코트(왼쪽) + 크레이지(라벤더/흰색) + 집현동(골드→오렌지) + 물 튀김(오른쪽) + 영문 리본(하단)
 */
(function (root) {
  'use strict';
  var C = { purple: '#59358F', deep: '#392066', lav: '#F1E9FF', gold: '#FFD45C', orange: '#FFA52E', blue: '#53C8F5', white: '#FFFFFF' };
  var FONT = "'Jua','BM JUA','Cafe24 Ssurround','Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
  var seq = 0;

  function svg(opts) {
    opts = opts || {};
    var id = 'cjlogo' + (++seq);
    var t1 = '크레이지', t2 = '집현동';
    // 두께감: 딥 퍼플을 아래로 여러 번 겹쳐 입체 두께를 만든다
    // textLength로 글자 폭을 고정해 설치된 글꼴과 관계없이 겹치지 않게 한다
    function layered(text, x, y, size, fill, len) {
      var extra = ' textLength="' + len + '" lengthAdjust="spacingAndGlyphs"';
      var out = '';
      for (var d = 9; d >= 1; d -= 2) {
        out += '<text x="' + x + '" y="' + (y + d) + '" font-size="' + size + '" fill="' + C.deep + '" stroke="' + C.deep + '" stroke-width="14" stroke-linejoin="round"' + extra + '>' + text + '</text>';
      }
      out += '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="' + fill + '" stroke="' + C.deep + '" stroke-width="12" stroke-linejoin="round" paint-order="stroke"' + extra + '>' + text + '</text>';
      return out;
    }
    var common = ' font-family="' + FONT + '" font-weight="900" text-anchor="middle" letter-spacing="1"';
    var s = '' +
      '<svg class="cj-logo-svg" viewBox="0 0 800 250" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="크레이지 집현동 CRAZY JIPHYEON">' +
      '<defs>' +
      '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE98A"/><stop offset="0.45" stop-color="' + C.gold + '"/><stop offset="1" stop-color="' + C.orange + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + C.white + '"/><stop offset="1" stop-color="' + C.lav + '"/></linearGradient>' +
      '<radialGradient id="' + id + 'd" cx="0.38" cy="0.35" r="0.75"><stop offset="0" stop-color="#E4F8FF"/><stop offset="0.45" stop-color="#8FDCFA"/><stop offset="1" stop-color="#2FA6DD"/></radialGradient>' +
      '<linearGradient id="' + id + 'r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7A52B8"/><stop offset="1" stop-color="' + C.purple + '"/></linearGradient>' +
      '<clipPath id="' + id + 'c"><rect x="0" y="0" width="800" height="72"/></clipPath>' +
      '<filter id="' + id + 's" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="8" stdDeviation="7" flood-color="#392066" flood-opacity="0.28"/></filter>' +
      '</defs>' +
      '<g filter="url(#' + id + 's)">' +
      // 물방울 마스코트
      '<g transform="translate(66 92) rotate(-8)">' +
      '<path d="M0 -58 C 14 -38 40 -14 40 12 C 40 36 22 52 0 52 C -22 52 -40 36 -40 12 C -40 -14 -14 -38 0 -58 Z" fill="url(#' + id + 'd)" stroke="' + C.deep + '" stroke-width="5" stroke-linejoin="round"/>' +
      '<ellipse cx="-16" cy="-6" rx="9" ry="14" fill="#FFFFFF" opacity="0.75" transform="rotate(25 -16 -6)"/>' +
      '<circle cx="-11" cy="16" r="4.6" fill="#2C221F"/><circle cx="13" cy="16" r="4.6" fill="#2C221F"/>' +
      '<circle cx="-12.5" cy="14.4" r="1.6" fill="#fff"/><circle cx="11.5" cy="14.4" r="1.6" fill="#fff"/>' +
      '<ellipse cx="-20" cy="27" rx="6" ry="3.6" fill="#FF9DB0" opacity="0.6"/><ellipse cx="22" cy="27" rx="6" ry="3.6" fill="#FF9DB0" opacity="0.6"/>' +
      '<path d="M -5 26 Q 1 32 7 26" fill="none" stroke="#2C221F" stroke-width="2.6" stroke-linecap="round"/>' +
      '</g>' +
      // 크레이지
      '<g' + common + '>' + layered(t1, 290, 104, 80, 'url(#' + id + 'w)', 296) + '</g>' +
      // 집현동
      '<g' + common + '>' + layered(t2, 606, 112, 94, 'url(#' + id + 'g)', 270) +
      '<text x="606" y="112" font-size="94" textLength="270" lengthAdjust="spacingAndGlyphs" fill="#FFFFFF" opacity="0.38" clip-path="url(#' + id + 'c)">' + t2 + '</text></g>' +
      // 물 튀김 장식
      '<g fill="' + C.blue + '" stroke="' + C.deep + '" stroke-width="3.5">' +
      '<path d="M768 34 C 774 44 780 50 780 57 C 780 64 774 69 768 69 C 762 69 756 64 756 57 C 756 50 762 44 768 34 Z"/>' +
      '<circle cx="785" cy="88" r="7.5"/><circle cx="756" cy="96" r="5"/>' +
      '</g>' +
      '<g fill="#FFFFFF" opacity="0.85"><ellipse cx="764" cy="52" rx="2.6" ry="4.2"/><circle cx="783" cy="86" r="2"/></g>' +
      // 리본 + 영문 부제
      '<path d="M250 170 L 230 182 L 250 194 L 236 210 L 280 204 Z" fill="' + C.deep + '"/>' +
      '<path d="M630 170 L 650 182 L 630 194 L 644 210 L 600 204 Z" fill="' + C.deep + '"/>' +
      '<path d="M262 158 Q 440 176 618 158 L 618 200 Q 440 218 262 200 Z" fill="url(#' + id + 'r)" stroke="' + C.deep + '" stroke-width="4" stroke-linejoin="round"/>' +
      '<text x="440" y="194" font-family="' + FONT + '" font-weight="900" font-size="25" fill="#FFFFFF" text-anchor="middle" letter-spacing="7">CRAZY JIPHYEON</text>' +
      '</g></svg>';
    return s;
  }

  function mount(el) { if (el) el.innerHTML = svg(); }

  root.CJ_LOGO = { svg: svg, mount: mount, colors: C };
})(typeof self !== 'undefined' ? self : this);
