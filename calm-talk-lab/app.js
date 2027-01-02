/* 차분한 대화 연습실, 동작 (전부 브라우저 안에서 돈다. 네트워크, 토큰 0) */
(function(){
  'use strict';

  var $ = function(id){ return document.getElementById(id); };
  var esc = function(s){
    return String(s).replace(/[&<>"']/g, function(c){
      return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
    });
  };
  var clamp = function(n, lo, hi){ return Math.max(lo, Math.min(hi, n)); };
  var childElText = function(el, t){ el.textContent = t; };

  var store = {
    get: function(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } },
    set: function(k, v){ try{ localStorage.setItem(k, v); return true; }catch(e){ return false; } },
    del: function(k){ try{ localStorage.removeItem(k); }catch(e){} },
    keys: function(prefix){
      var out = [];
      try{
        for(var i = 0; i < localStorage.length; i++){
          var k = localStorage.key(i);
          if(k && k.indexOf(prefix) === 0) out.push(k);
        }
      }catch(e){}
      return out;
    }
  };
  function readJSON(k){
    var v = store.get(k);
    if(v == null) return null;
    try{ return JSON.parse(v); }catch(e){ return null; }
  }
  function fmtDate(ts){
    var d = new Date(ts || Date.now());
    var hh = ('0' + d.getHours()).slice(-2);
    var mm = ('0' + d.getMinutes()).slice(-2);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + hh + ':' + mm;
  }
  function pad2(n){ return ('0' + n).slice(-2); }
  function dayKey(ts){
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtDateLong(ts){
    var d = new Date(ts || Date.now());
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ══════════════ 테마 ══════════════ */
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function applyTheme(t){
    root.dataset.theme = (t === 'dark') ? 'dark' : 'light';
    var btn = $('themeBtn');
    if(btn) btn.setAttribute('aria-pressed', root.dataset.theme === 'dark' ? 'true' : 'false');
    var meta = document.querySelector('meta[name="theme-color"]');
    if(meta) meta.setAttribute('content', root.dataset.theme === 'dark' ? '#111113' : '#FFFFFF');
  }
  function initTheme(){
    var saved = store.get('ui.theme');
    if(saved === 'dark' || saved === 'light') applyTheme(saved);
    else applyTheme(mq && mq.matches ? 'dark' : 'light');
    $('themeBtn').addEventListener('click', function(){
      var next = (root.dataset.theme === 'dark') ? 'light' : 'dark';
      applyTheme(next);
      store.set('ui.theme', next);
    });
    if(mq && mq.addEventListener){
      mq.addEventListener('change', function(e){
        if(store.get('ui.theme') == null) applyTheme(e.matches ? 'dark' : 'light');
      });
    }
  }

  /* ══════════════ 탭 ══════════════ */
  var TAB_NAMES = ['translate', 'roll', 'play', 'scan', 'archive'];
  function showTab(name){
    if(TAB_NAMES.indexOf(name) < 0) name = 'translate';
    TAB_NAMES.forEach(function(t){
      var btn = document.querySelector('.tab[data-tab="' + t + '"]');
      var pane = $('pane-' + t);
      var on = (t === name);
      if(btn){ btn.classList.toggle('on', on); btn.setAttribute('aria-selected', on ? 'true' : 'false'); }
      if(pane) pane.hidden = !on;
    });
    try{ sessionStorage.setItem('ui.tab', name); }catch(e){}
    if(name === 'archive') renderArchive();
  }

  /* ══════════════ 온도 구간 ══════════════ */
  // 색, 문구: 35 이하 차분함, 60 이하 주의, 그 위 과열
  function tempState(t){
    if(t <= 35) return 'calm';
    if(t <= 60) return 'warm';
    return 'hot';
  }
  var STATE_LABEL = { calm: '차분함', warm: '주의', hot: '과열' };

  /* ══════════════ 난이도 (Lv.1 순함 ~ Lv.5 극한) ══════════════ */
  var LEVEL_NAMES = ['순함', '보통', '까다로움', '매움', '극한'];
  var LEVEL_DESC = [
    'Lv.1 순함: 상대가 양보하고 잘 듣는 편이에요. 표현이 조금 거칠어도 쉽게 풀려요.',
    'Lv.2 보통: 고개를 끄덕이면서도 자기 말은 하는 정도예요.',
    'Lv.3 까다로움: 싫은 소리를 분명히 하고, 모호하게 넘기면 다시 물고 늘어져요.',
    'Lv.4 매움: 사소한 실수도 크게 번지고, 면죄부와 회피, 죄책감 문장이 겹쳐 나와요.',
    'Lv.5 극한: 더블바인드, 가스라이팅, DARVO, 시간 압박이 한 대답에 여러 겹으로 얹혀요.'
  ];
  var level = 3;

  function lvName(l){ l = clamp(parseInt(l, 10) || 3, 1, 5); return 'Lv.' + l + ' ' + LEVEL_NAMES[l - 1]; }
  function loadLevel(){
    var v = parseInt(store.get('ui.level') || '3', 10);
    level = (v >= 1 && v <= 5) ? v : 3;
  }
  function layerActive(layer, lv){
    lv = lv || level;
    if(lv >= 5) return true;
    if(lv <= 1) return (layer.minLv || 1) <= 1 && (layer.sev || 1) >= 3;
    return lv >= (layer.minLv || 1);
  }
  function renderLevel(){
    var html = '';
    for(var i = 1; i <= 5; i++){
      var on = (i === level);
      html += '<button type="button" class="lvl-btn' + (on ? ' on' : '') + '" data-level="' + i + '" aria-pressed="' + on + '" aria-label="난이도 ' + i + ' ' + LEVEL_NAMES[i - 1] + '">' + i + '</button>';
    }
    if($('lvlBtns')) $('lvlBtns').innerHTML = html;
    if($('spLvlBtns')) $('spLvlBtns').innerHTML = html;
    if($('lvlName')) $('lvlName').textContent = lvName(level);
    if($('spLvlName')) $('spLvlName').textContent = lvName(level);
    if($('spLvlDesc')) $('spLvlDesc').textContent = LEVEL_DESC[level - 1];
    if($('rollLvTag')) $('rollLvTag').textContent = lvName(level);
  }
  function setLevel(n){
    n = clamp(parseInt(n, 10) || 3, 1, 5);
    level = n;
    store.set('ui.level', String(n));
    renderLevel();
    onLevelChange();
  }
  function onLevelChange(){
    if($('deck') && $('deck').innerHTML.trim()) renderDeck();
    if(quiz.card && !quiz.answered){ buildQuizOptions(); renderQuiz(); }
    if(rp.sc){ if(typeof rp.lastLine === 'string') updateRollPressure(rp.lastLine); if($('rollLvTag')) $('rollLvTag').textContent = lvName(level); }
    if($('scanInput') && $('scanInput').value.trim()) runScan(false);
    if(spar.active && !spar.ended){
      spar.level = level; spar.maxTurns = SPAR_MAXTURNS[level];
      renderSparHud(spar.temp);
      $('spCap').textContent = spCapText();
    }
  }


  /* ══════════════ 도트 인물 초상 (외곽선 없는 색면, 자극도 5단계 표정) ══════════════ */
  var PORTRAIT = (function(){
    var W = 16, H = 16;

    var HAIR_PAL = [
      { name: 'navy',    base: '#33405F', dark: '#222B44', light: '#51638E' },
      { name: 'espresso', base: '#4B3027', dark: '#2E1C16', light: '#6F4A39' },
      { name: 'chestnut', base: '#8B4E2B', dark: '#5D3219', light: '#B8744A' },
      { name: 'slate',   base: '#434854', dark: '#2B2F38', light: '#646B7A' },
      { name: 'plum',    base: '#5E3C63', dark: '#3F2643', light: '#85598B' }
    ];

    var SKINS = [
      { name: 'peach', base: '#F3B891', light: '#FCD5B7', shade: '#D68E6B', blush: '#EE9582' },
      { name: 'light', base: '#F8D1B6', light: '#FFE5CE', shade: '#DFA98C', blush: '#F2A293' },
      { name: 'tan',  base: '#D79A6D', light: '#F0BC93', shade: '#B0754E', blush: '#DD8467' },
      { name: 'deep', base: '#A96C46', light: '#C98C5F', shade: '#7D4C2F', blush: '#BC6853' }
    ];

    var TOPS = [
      { name: 'cobalt',    base: '#3F5C8C', shade: '#2D4469', light: '#5B7AAE' },
      { name: 'terracotta', base: '#B55A3E', shade: '#8C412B', light: '#D07C5F' },
      { name: 'sage',      base: '#718D76', shade: '#566E5A', light: '#8FA993' },
      { name: 'slate',     base: '#565D70', shade: '#3D4354', light: '#727A8F' },
      { name: 'cream',     base: '#E9D7B9', shade: '#C9B492', light: '#F6E9D2' }
    ];

    // 머리카락 모양: 16x16 문자열. x=기본, d=어두운 결, l=밝은 결, .=비움
    var HAIR = {
      crop: [
        '................',
        '.....xxxxxx.....',
        '...xxxxxxxxxx...',
        '..xxllllllxxxx..',
        '..xllxxxxxxxdd..',
        '..xx........dd..',
        '..xd........dd..',
        '..dd........dd..',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................'
      ],
      bob: [
        '................',
        '....xxxxxxxx....',
        '..xxxxxxxxxxxx..',
        '.xxxllllllxxxxx.',
        '.xxllxxxxxxlldd.',
        '.xx.........xdd.',
        '.xx.........xdd.',
        '.xx.........xdd.',
        '.xx.........xdd.',
        '.xx.........xdd.',
        '.xd.........xdd.',
        '..d..........d..',
        '................',
        '................',
        '................',
        '................'
      ],
      wave: [
        '................',
        '.....xxxxxx.....',
        '...xxxxxxxxxx...',
        '..xxllllllxxxx..',
        '..xllxxxxxxxdd..',
        '.xxx........xdd.',
        '.xx.........xdd.',
        '..xx........xdd.',
        '.xxx........xdd.',
        '.xx.........xdd.',
        '.xxx........xdd.',
        '..xx........xdd.',
        '...x.........x..',
        '................',
        '................',
        '................'
      ],
      bun: [
        '......xxxx......',
        '.....xlxxdd.....',
        '...xxxxxxxxxx...',
        '..xxllllllxxxx..',
        '..xllxxxxxxxdd..',
        '..xx........dd..',
        '..xd........dd..',
        '..dd........dd..',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................'
      ],
      curl: [
        '...xx..xxxx..xx.',
        '..xxxxxxxxxxxxx.',
        '.xxxllllllxxxxx.',
        '.xxllxxxxxxxddx.',
        '.xx.........xdd.',
        '..xx........xdd.',
        '.xxx........xdd.',
        '..xx........xdd.',
        '.xxx........xdd.',
        '..xx........xdd.',
        '.xx.........xdd.',
        '..x..........x..',
        '................',
        '................',
        '................',
        '................'
      ]
    };

    function rngFrom(seed){
      var a = seed >>> 0;
      return function(){
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    var HAIR_KEYS = ['crop', 'bob', 'wave', 'bun', 'curl'];
    function makeTraits(seed){
      var r = rngFrom(seed);
      var pick = function(arr){ return arr[Math.floor(r() * arr.length) % arr.length]; };
      var accRoll = r();
      return {
        seed: seed,
        hair: pick(HAIR_KEYS),
        hairPal: pick(HAIR_PAL),
        skin: pick(SKINS),
        top: pick(TOPS),
        acc: accRoll < 0.56 ? 'none' : (accRoll < 0.74 ? 'round' : (accRoll < 0.88 ? 'square' : 'earring'))
      };
    }

    function Grid(){ this.c = []; for(var i = 0; i < W * H; i++) this.c.push(null); }
    Grid.prototype.set = function(x, y, col){ if(x >= 0 && x < W && y >= 0 && y < H) this.c[y * W + x] = col; };
    Grid.prototype.get = function(x, y){ return (x >= 0 && x < W && y >= 0 && y < H) ? this.c[y * W + x] : null; };
    Grid.prototype.rect = function(x, y, w, h, col){ for(var j = y; j < y + h; j++) for(var i = x; i < x + w; i++) this.set(i, j, col); };
    Grid.prototype.px = function(list, col){ for(var i = 0; i < list.length; i++) this.set(list[i][0], list[i][1], col); };

    var FACE_ROWS = [
      [3, 5, 6],
      [4, 4, 8],
      [5, 4, 8],
      [6, 4, 8],
      [7, 4, 8],
      [8, 4, 8],
      [9, 4, 8],
      [10, 4, 8],
      [11, 5, 6]
    ];

    function faceStage(t){
      if(t >= 80) return 1;
      if(t >= 60) return 2;
      if(t >= 40) return 3;
      if(t >= 20) return 4;
      return 5;
    }

    function paint(g, traits, temp){
      var sk = traits.skin, hp = traits.hairPal, tp = traits.top;
      var st = faceStage(temp);
      var ink = '#2B1F1C';
      var mouth = '#8A3B33';
      var glint = '#FFF7EE';

      // 목과 옷
      g.rect(6, 12, 4, 1, sk.shade);
      g.set(6, 12, sk.base);
      g.rect(3, 13, 10, 1, tp.base);
      g.rect(2, 14, 12, 1, tp.base);
      g.rect(1, 15, 14, 1, tp.base);
      g.rect(6, 13, 2, 1, tp.shade);
      g.rect(9, 13, 2, 1, tp.shade);
      g.rect(7, 13, 2, 1, sk.shade);
      g.rect(2, 14, 1, 1, tp.shade); g.rect(13, 14, 1, 1, tp.shade);
      g.rect(4, 14, 2, 1, tp.light);
      g.rect(1, 15, 1, 1, tp.shade); g.rect(14, 15, 1, 1, tp.shade);
      g.rect(10, 15, 3, 1, tp.shade);

      // 얼굴
      for(var i = 0; i < FACE_ROWS.length; i++){
        var r = FACE_ROWS[i];
        g.rect(r[1], r[0], r[2], 1, sk.base);
      }
      g.rect(5, 4, 4, 1, sk.light);         // 이마 빛
      g.rect(5, 5, 2, 1, sk.light);
      g.rect(4, 6, 1, 3, sk.light);         // 왼쪽 볼 빛
      g.rect(10, 5, 2, 7, sk.shade);        // 오른쪽 그늘
      g.rect(5, 11, 2, 1, sk.shade);        // 턱 그늘
      g.rect(9, 11, 2, 1, sk.shade);
      g.set(3, 7, sk.base); g.set(3, 8, sk.shade); g.set(3, 9, sk.base);   // 왼 귀
      g.set(12, 7, sk.shade); g.set(12, 8, sk.shade); g.set(12, 9, sk.shade);

      // 머리카락
      var map = HAIR[traits.hair];
      for(var y = 0; y < H; y++){
        for(var x = 0; x < W; x++){
          var ch = map[y].charAt(x);
          if(ch === 'x') g.set(x, y, hp.base);
          else if(ch === 'd') g.set(x, y, hp.dark);
          else if(ch === 'l') g.set(x, y, hp.light);
        }
      }

      // 얼굴 홍조(자극도가 높을수록 진하고 넓게)
      if(st === 1){
        g.rect(4, 9, 2, 2, '#E2604A'); g.rect(10, 9, 2, 2, '#E2604A');
        g.rect(7, 9, 2, 1, '#F09A84');
        g.set(3, 8, '#E2604A'); g.set(12, 8, '#E2604A'); g.set(12, 9, '#E2604A');
      } else if(st === 2){
        g.rect(4, 9, 2, 1, sk.blush); g.rect(10, 9, 2, 1, '#E2604A');
        g.set(3, 8, sk.blush);
      } else if(st === 3){
        g.set(5, 9, sk.blush); g.set(10, 9, sk.blush);
      } else {
        g.rect(4, 9, 2, 1, sk.blush); g.rect(10, 9, 2, 1, sk.blush);
      }

      // 안경(표정보다 먼저 그어 눈썹이 위로 오게)
      var frame = '#E3B04B', frameD = '#B9852A';
      if(traits.acc === 'round'){
        g.px([[5,6],[6,6],[5,9],[6,9],[4,7],[4,8],[7,7],[7,8],
              [9,6],[10,6],[9,9],[10,9],[8,7],[8,8],[11,7],[11,8]], frame);
        g.px([[7,6],[8,6]], frameD);
      } else if(traits.acc === 'square'){
        g.rect(4, 6, 4, 1, frame); g.rect(8, 6, 4, 1, frame);
        g.rect(4, 9, 4, 1, frame); g.rect(8, 9, 4, 1, frame);
        g.px([[4,7],[4,8],[7,7],[7,8],[8,7],[8,8],[11,7],[11,8]], frame);
        g.px([[7,6],[8,6]], frameD);
      }

      // 표정: 눈썹, 눈, 입
      var brow = hp.dark;
      if(st === 1){
        // 화남: 찌푸린 눈썹 + 부릅뜬 눈 + 벌린 입
        g.px([[4,5],[5,5],[5,6],[6,6]], brow);
        g.px([[11,5],[10,5],[10,6],[9,6]], brow);
        g.rect(5, 7, 2, 2, ink); g.rect(9, 7, 2, 2, ink);
        g.rect(6, 10, 4, 1, '#F7E9DC');
        g.rect(6, 11, 4, 1, '#7C2B26');
        g.rect(7, 11, 2, 1, '#C65B4E');
      } else if(st === 2){
        // 찌푸림: 살짝 모인 눈썹 + 굳은 입
        g.px([[4,5],[5,5],[6,6]], brow);
        g.px([[11,5],[10,5],[9,6]], brow);
        g.rect(5, 7, 2, 2, ink); g.rect(9, 7, 2, 2, ink);
        g.rect(6, 10, 4, 1, mouth);
        g.px([[5,11],[10,11]], mouth);
      } else if(st === 3){
        // 보류: 가지런한 눈썹 + 일자 입
        g.px([[5,5],[6,5]], brow);
        g.px([[9,5],[10,5]], brow);
        g.rect(5, 7, 2, 2, ink); g.rect(9, 7, 2, 2, ink);
        g.set(5, 7, glint); g.set(9, 7, glint);
        g.rect(6, 10, 4, 1, mouth);
      } else if(st === 4){
        // 완화: 편한 눈 + 옅은 미소
        g.px([[5,5],[6,5]], brow);
        g.px([[9,5],[10,5]], brow);
        g.rect(5, 7, 2, 2, ink); g.rect(9, 7, 2, 2, ink);
        g.set(5, 7, glint); g.set(9, 7, glint); g.set(6, 8, '#6B4A3F'); g.set(10, 8, '#6B4A3F');
        g.rect(6, 10, 4, 1, mouth);
        g.px([[5,9],[10,9]], mouth);
      } else {
        // 안정: 눈웃음 + 잔잔한 미소
        g.px([[5,5],[6,5]], brow);
        g.px([[9,5],[10,5]], brow);
        g.px([[5,8],[6,7],[7,8]], ink);
        g.px([[9,8],[10,7],[11,8]], ink);
        g.rect(6, 10, 4, 1, mouth);
        g.px([[5,9],[10,9]], mouth);
      }

      if(traits.acc === 'earring'){
        g.set(12, 10, '#F2C14E');
        g.set(12, 11, '#C9962E');
      }
    }

    function svgFromGrid(g, px){
      var out = '';
      for(var y = 0; y < H; y++){
        var x = 0;
        while(x < W){
          var col = g.get(x, y);
          if(!col){ x++; continue; }
          var s = x;
          while(x < W && g.get(x, y) === col) x++;
          out += '<rect x="' + s + '" y="' + y + '" width="' + (x - s) + '" height="1" fill="' + col + '"/>';
        }
      }
      return '<svg class="face" width="' + px + '" height="' + px + '" viewBox="0 0 ' + W + ' ' + H + '" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' + out + '</svg>';
    }

    function renderSvg(traits, temp, px){
      var g = new Grid();
      paint(g, traits, temp);
      return svgFromGrid(g, px || 32);
    }

    return { makeTraits: makeTraits, renderSvg: renderSvg, faceStage: faceStage, HAIR_KEYS: HAIR_KEYS };
  })();

  var portraitSerial = 0;
  var portraitSeen = {};
  function traitSig(t){ return [t.hair, t.hairPal.name, t.skin.name, t.top.name, t.acc].join('|'); }
  function newPortrait(){
    var fallback = null;
    for(var tries = 0; tries < 50; tries++){
      portraitSerial++;
      var seed = ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff) ^ (portraitSerial * 2654435761)) >>> 0;
      var t = PORTRAIT.makeTraits(seed);
      fallback = t;
      var k = traitSig(t);
      if(!portraitSeen[k]){ portraitSeen[k] = 1; return t; }
    }
    if(Object.keys(portraitSeen).length > 800) portraitSeen = {};
    return fallback;
  }
  function faceSVG(traits, t, px){ return PORTRAIT.renderSvg(traits, t, px); }
  function layerFaceTemp(n){ return n === 0 ? 10 : Math.min(95, 20 + n * 15); }

  /* ══════════════ 랜덤 뽑기 (최근에 본 것은 피한다) ══════════════ */
  // 아이템마다 마지막으로 뽑힌 순서를 따로 저장해서, 최근에 나온 것은 후보에서 뺀다.
  function drawSeq(){ return parseInt(store.get('draw.seq') || '0', 10) || 0; }
  function drawnAt(id){
    var v = store.get('draw.seen.' + id);
    if(v == null) return -1;
    var n = parseInt(v, 10);
    return isNaN(n) ? -1 : n;
  }
  function markDrawn(id){
    if(!id) return;
    var n = drawSeq() + 1;
    store.set('draw.seq', String(n));
    store.set('draw.seen.' + id, String(n));
  }
  function idOf(x){ return x.id; }
  function pickFresh(pool, idFn, excludeId, weightFn){
    if(!pool || !pool.length) return null;
    var base = pool;
    if(excludeId && pool.length > 1){
      var rest = pool.filter(function(it){ return idFn(it) !== excludeId; });
      if(rest.length) base = rest;
    }
    var seq = drawSeq();
    var windowN = Math.min(base.length - 1, 15);
    var fresh = base.filter(function(it){
      var s = drawnAt(idFn(it));
      return s < 0 || (seq - s) > windowN;
    });
    var from = fresh.length ? fresh : base;
    if(weightFn && from.length > 1){
      var total = 0;
      var ws = from.map(function(it){ var w = Number(weightFn(it)); if(!(w > 0)) w = 1; total += w; return w; });
      var r = Math.random() * total, acc = 0;
      for(var i = 0; i < from.length; i++){ acc += ws[i]; if(r < acc) return from[i]; }
      return from[from.length - 1];
    }
    return from[Math.floor(Math.random() * from.length)];
  }
  // 난이도가 높을수록 레이어가 많고 원문 자극도가 높은 카드를 먼저 뽑는다.
  function cardWeight(c){
    if(level <= 1) return 1;
    var n = (c.analysis && c.analysis.layers) ? c.analysis.layers.length : 3;
    var w = Math.pow(1 + (level - 1) * 0.9, Math.max(0, n - 2));
    w *= 1 + (level - 1) * 0.10 * Math.max(0, (c.rawTemp || 80) - 76);
    return w;
  }
  function drawCard(){
    var list = filteredCards();
    if(!list.length) return;
    var c = pickFresh(list, idOf, shownCardId, cardWeight);
    if(!c) return;
    deckIndex = list.indexOf(c);
    pickedTone = null;
    renderDeck();
  }

  /* ══════════════ 탭 1, 상황 카드 ══════════════ */
  var tag = '전체';
  var deckIndex = 0;
  var pickedTone = null;
  var shownCardId = null;
  var layerOpenId = null;
  var cardPortrait = null;

  function filteredCards(){
    return tag === '전체' ? CARDS : CARDS.filter(function(c){ return c.tag === tag; });
  }
  function toneName(key){
    var hit = TONES.filter(function(t){ return t.key === key; })[0];
    return hit ? hit.name : key;
  }
  function favKey(cardId, tone){ return 'fav.' + cardId + '.' + tone; }

  /* ── 문장 해부(왜곡 레이어) 토글 ── */
  function layerBlock(c, pref, open){
    var a = c && c.analysis;
    if(!a || !a.layers || !a.layers.length) return '';
    var rows = a.layers.map(function(l, i){
      var st = (typeof STRATA !== 'undefined' && l.stratum && STRATA[l.stratum]) ? '<span class="stratum">' + esc(STRATA[l.stratum]) + '</span>' : '';
      return '<li class="layer-row">' +
        '<span class="layer-n">' + (i + 1) + '겹</span>' +
        '<div class="layer-body">' +
          '<p class="layer-head"><span class="layer-label">' + esc(l.label) + '</span>' + st +
            '<span class="layer-span">\u2018' + esc(l.span) + '\u2019</span></p>' +
          '<p class="layer-note">' + esc(l.note) + '</p>' +
        '</div></li>';
    }).join('');
    return '<button type="button" class="layer-btn" id="' + pref + 'Toggle" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="' + pref + 'Panel">' +
        '<span>문장 해부 <span class="layer-cnt">' + a.layers.length + '겹</span></span>' +
        '<span class="layer-caret" aria-hidden="true">\u25BE</span>' +
      '</button>' +
      '<div class="layer-panel' + (open ? ' open' : '') + '" id="' + pref + 'Panel">' +
        '<div class="layer-clip"><div class="layer-in">' +
          '<p class="layer-why">' + esc(a.why) + '</p>' +
          '<ol class="layer-list">' + rows + '</ol>' +
          (a.combo ? '<p class="combo-v"><span class="layer-label">결합 효과</span> ' + esc(a.combo) + '</p>' : '') +
        '</div></div>' +
      '</div>';
  }
  function toggleLayerPanel(btn, panel){
    var open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.classList.toggle('open', open);
    return open;
  }

  function renderChips(){
    $('tagChips').innerHTML = TAGS.map(function(t){
      var on = (t === tag);
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-tag="' + esc(t) + '" aria-pressed="' + on + '">' + esc(t) + '</button>';
    }).join('');
  }

  function renderDeck(){
    var list = filteredCards();
    if(deckIndex >= list.length) deckIndex = 0;
    if(deckIndex < 0) deckIndex = list.length - 1;
    var c = list[deckIndex];
    if(!c){ $('deck').innerHTML = ''; return; }
    if(shownCardId !== c.id){ shownCardId = c.id; markDrawn(c.id); cardPortrait = newPortrait(); }
    var toneBtns = TONES.map(function(t){
      var on = (pickedTone === t.key);
      return '<button type="button" class="tone-btn" data-tone="' + t.key + '" aria-pressed="' + on + '">' +
        '<span class="tname">' + esc(t.name) + '</span><span class="tdesc">' + esc(t.desc) + '</span></button>';
    }).join('');
    $('deck').innerHTML =
      '<article class="card deck">' +
        '<div class="meta-row"><span class="meta-left"><span class="tag-pill">' + esc(c.tag) + '</span><span class="lv-chip">' + esc(lvName(level)) + '</span></span><span class="idx">' + (deckIndex + 1) + ' / ' + list.length + '</span></div>' +
        '<p class="situ">' + esc(c.situation) + '</p>' +
        '<p class="raw">\u201C' + esc(c.raw) + '\u201D</p>' +
        '<div class="raw-temp"><span class="bar"><i style="width:' + c.rawTemp + '%"></i></span><span>원문 자극도 <b>' + c.rawTemp + '\u00B0C</b></span>' + faceSVG(cardPortrait, c.rawTemp, 32) + '</div>' +
        layerBlock(c, 'layer', layerOpenId === c.id) +
        '<p class="pick">어떤 톤으로 바꿔 볼까?</p>' +
        '<div class="tones">' + toneBtns + '</div>' +
        '<div id="result"></div>' +
        '<button type="button" class="btn primary full deck-draw" id="drawBtn">다른 토픽 뽑기</button>' +
        '<div class="deck-foot">' +
          '<button type="button" class="btn ghost" id="prevBtn">\u2190 이전</button>' +
          '<button type="button" class="btn ghost" id="nextBtn">다음 \u2192</button>' +
        '</div>' +
      '</article>';
    renderResult();
  }

  function renderResult(){
    var box = $('result');
    if(!box) return;
    var list = filteredCards();
    var c = list[deckIndex];
    if(!c || !pickedTone){ box.innerHTML = ''; return; }
    var t = c.tones[pickedTone];
    var diff = t.temp - c.rawTemp;
    var state = tempState(t.temp);
    var faved = store.get(favKey(c.id, pickedTone)) != null;
    box.innerHTML =
      '<div class="result">' +
        '<p class="result-text">' + esc(t.text) + '</p>' +
        '<div class="temp-shift">' +
          '<span class="face-ico">' + faceSVG(cardPortrait, c.rawTemp, 32) + '</span>' +
          '<span class="from">' + c.rawTemp + '\u00B0C</span>' +
          '<span class="arrow">\u2192</span>' +
          '<span class="face-ico">' + faceSVG(cardPortrait, t.temp, 32) + '</span>' +
          '<span class="to" data-state="' + state + '">' + t.temp + '\u00B0C</span>' +
          '<span class="delta">' + (diff > 0 ? '+' : diff < 0 ? '\u2212' : '') + Math.abs(diff) + '\u00B0C</span>' +
        '</div>' +
        '<p class="why"><b>왜 덜 자극적인가</b>' + esc(t.why) + '</p>' +
        '<div class="res-acts">' +
          '<button type="button" class="fav-btn rec-btn" id="recCardBtn">오늘 연습 기록하기</button>' +
          '<button type="button" class="fav-btn" id="favBtn" aria-pressed="' + faved + '">' + (faved ? '\u2665 담아 둠' : '\u2661 마음에 듦') + '</button>' +
        '</div>' +
      '</div>';
  }

  function toggleFav(){
    var list = filteredCards();
    var c = list[deckIndex];
    if(!c || !pickedTone) return;
    var k = favKey(c.id, pickedTone);
    if(store.get(k) != null){
      store.del(k);
    }else{
      var t = c.tones[pickedTone];
      store.set(k, JSON.stringify({
        cardId: c.id, tone: pickedTone, text: t.text, tag: c.tag,
        temp: t.temp, rawTemp: c.rawTemp, at: Date.now()
      }));
    }
    renderDeck();
    renderFavs();
  }

  function renderFavs(){
    var items = store.keys('fav.').map(readJSON).filter(Boolean).sort(function(a, b){ return (b.at || 0) - (a.at || 0); });
    $('favCount').textContent = items.length;
    $('favEmpty').hidden = items.length > 0;
    $('favList').innerHTML = items.map(function(it){
      var k = favKey(it.cardId, it.tone);
      return '<li class="fitem">' +
        '<p>' + esc(it.text) + '</p>' +
        '<div class="fmeta">' + esc(it.tag || '') + ', ' + esc(toneName(it.tone)) + ', ' + it.temp + '\u00B0C</div>' +
        '<div class="frow"><button type="button" class="icon-btn" data-fav-del="' + esc(k) + '">지우기</button></div>' +
      '</li>';
    }).join('');
  }

  /* ══════════════ 탭 1, 한 줄 연습 ══════════════ */
  var quiz = { card: null, order: [], chosen: null, answered: false, correct: null, opts: [], softKey: null, softWhy: '', layerOpen: true, portrait: null };

  function leastTone(card){
    var best = TONES[0].key;
    TONES.forEach(function(t){
      if(card.tones[t.key].temp < card.tones[best].temp) best = t.key;
    });
    return best;
  }
  function buildQuizOptions(){
    var c = quiz.card;
    if(!c) return;
    var keys = TONES.map(function(t){ return t.key; });
    quiz.correct = leastTone(c);
    var others = keys.filter(function(k){ return k !== quiz.correct; });
    others.sort(function(a, b){ return c.tones[a].temp - c.tones[b].temp; });
    var near = others[0];
    var wrap = null;
    if(level >= 4){
      var fits = SOFT_DISTRACTORS.filter(function(w){ return w.lv <= level; });
      wrap = fits[fits.length - 1] || SOFT_DISTRACTORS[0];
    }
    quiz.softKey = wrap ? near : null;
    quiz.softWhy = wrap ? wrap.why : '';
    quiz.opts = keys.map(function(k){
      var t = c.tones[k];
      var o = { key: k, text: t.text, temp: t.temp, soft: false };
      if(wrap && k === near){
        o.text = wrap.pre + t.text + wrap.suf;
        o.soft = true;
      }
      return o;
    });
    for(var i = quiz.opts.length - 1; i > 0; i--){
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = quiz.opts[i]; quiz.opts[i] = quiz.opts[j]; quiz.opts[j] = tmp;
    }
    quiz.order = quiz.opts.map(function(o){ return o.key; });
  }
  function newQuiz(){
    var curId = quiz.card ? quiz.card.id : null;
    quiz.card = pickFresh(CARDS, idOf, curId, cardWeight) || CARDS[0];
    markDrawn(quiz.card.id);
    buildQuizOptions();
    quiz.chosen = null;
    quiz.answered = false;
    quiz.layerOpen = true;
    quiz.portrait = newPortrait();
    renderQuiz();
  }
  function renderQuiz(){
    var c = quiz.card;
    if(!c) return;
    var streak = parseInt(store.get('quiz.streak') || '0', 10) || 0;
    var best = parseInt(store.get('quiz.best') || '0', 10) || 0;
    var html = '<article class="card quiz">' +
      '<div class="qtop"><span class="tag-pill">' + esc(c.tag) + '</span>' +
        '<span class="streak">연속 ' + streak + '개<span class="best">최고 ' + best + '개</span></span></div>' +
      '<p class="situ">' + esc(c.situation) + '</p>' +
      '<p class="raw small">\u201C' + esc(c.raw) + '\u201D</p>' +
      (quiz.answered ? layerBlock(c, 'quizLayer', quiz.layerOpen !== false) : '') +
      '<p class="pick">가장 덜 자극적인 말은?</p>' +
      '<div class="quiz-opts">';
    quiz.opts.forEach(function(o, i){
      var mark = '';
      if(quiz.answered){
        if(o.key === quiz.correct) mark = 'correct';
        else if(o.key === quiz.chosen) mark = 'wrong';
      }
      html += '<button type="button" class="opt" data-key="' + o.key + '"' +
        (quiz.answered ? ' disabled' : '') +
        (mark ? ' data-mark="' + mark + '"' : '') + '>' +
        '<span class="opt-ltr">' + ['A', 'B', 'C'][i] + '</span>' +
        '<span class="opt-body">' + esc(o.text) + (mark === 'correct' ? '<em class="opt-tag">가장 차분해요</em>' : (mark === 'wrong' && o.soft ? '<em class="opt-tag">겉은 순해 보여요</em>' : '')) + '</span>' +
      '</button>';
    });
    html += '</div><div id="quizRes"></div></article>';
    $('quiz').innerHTML = html;
    if(quiz.answered){
      var ok = (quiz.chosen === quiz.correct);
      var ct = c.tones[quiz.correct];
      var temps = TONES.map(function(t){ return t.name + ' ' + c.tones[t.key].temp + '\u00B0C'; }).join(', ');
      $('quizRes').innerHTML = '<div class="qres">' +
        '<p class="qres-title" data-state="' + (ok ? 'good' : 'miss') + '">' + (ok ? '정답!' : '아쉽다, 이번엔 보류') + '</p>' +
        '<p class="qres-sub">가장 덜 자극적인 말은 <b>' + esc(toneName(quiz.correct)) + '</b> (' + ct.temp + '\u00B0C)</p>' +
        '<p class="qres-temps">' + esc(temps) + '</p>' +
        (quiz.softKey ? '<p class="qres-temps">' + (quiz.chosen === quiz.softKey ? '고른 보기에 ' : '겉은 순해 보였던 보기에 ') + '한 겹이 숨어 있었어요. ' + esc(quiz.softWhy) + '</p>' : '') +
        '<div class="temp-shift qshift">' +
          '<span class="face-ico">' + faceSVG(quiz.portrait, c.rawTemp, 32) + '</span>' +
          '<span class="from">' + c.rawTemp + '\u00B0C</span>' +
          '<span class="arrow">\u2192</span>' +
          '<span class="face-ico">' + faceSVG(quiz.portrait, ct.temp, 32) + '</span>' +
          '<span class="to" data-state="' + tempState(ct.temp) + '">' + ct.temp + '\u00B0C</span>' +
        '</div>' +
        '<p class="why"><b>왜 덜 자극적인가</b>' + esc(ct.why) + '</p>' +
        '<div class="qres-btns">' +
          '<button type="button" class="btn ghost full" id="recQuizBtn">이번 문제 기록하기</button>' +
          '<button type="button" class="btn primary full" id="nextQuizBtn">다음 문제 \u2192</button>' +
        '</div>' +
      '</div>';
    }
  }

  /* ══════════════ 탭 2, 온도계 롤플레이 ══════════════ */
  var rp = { sc: null, turn: 0, temp: 0, shown: 0, busy: false, raf: 0, picked: [], portrait: null, lastLine: '' };
  var scTag = '전체';
  var lastScId = store.get('draw.lastSc') || '';
  // 다음 턴 상대 대사 갈래: 50 이하 cool, 74 이하 warm, 그 위 hot
  function rpBand(t){ return t <= 50 ? 'cool' : (t <= 74 ? 'warm' : 'hot'); }
  // 엔딩: 35 이하 안정 정착, 60 이하 보류, 그 위 과열 경보
  function endingOf(t){ return t <= 35 ? 'calm' : (t <= 60 ? 'hold' : 'over'); }
  var END_TITLE = { calm: '안정 정착', hold: '보류', over: '과열 경보' };
  var END_LINE = {
    calm: '상대의 경계가 풀리고 남은 건 할 일뿐이에요.',
    hold: '대화는 이어지지만 아직 긴장이 남아 있어요.',
    over: '상대가 방어로 굳어 대화가 끊길 수 있어요.'
  };
  var END_STATE = { calm: 'calm', hold: 'hold', over: 'over' };

  /* 난이도별 온도 민감도: Lv.1은 관대하게 식고, Lv.4~5는 작은 실수도 크게 오르며 잘 식지 않는다. */
  var RP_SCALE = {
    1: { cool: 1.25, warm: 0.55, hot: 0.45 },
    2: { cool: 1.10, warm: 0.80, hot: 0.70 },
    3: { cool: 1.00, warm: 1.00, hot: 1.00 },
    4: { cool: 0.82, warm: 1.10, hot: 1.45 },
    5: { cool: 0.65, warm: 1.25, hot: 1.90 }
  };
  function rpDelta(choice){
    var sc = RP_SCALE[level] || RP_SCALE[3];
    var d = choice.delta * (sc[choice.tone] || 1);
    if(level >= 4){
      var hits = findLayerMatches(choice.text, level).length;
      if(hits > 0) d += (level === 5 ? 7 : 4) * hits;
    }
    d = Math.round(d);
    if(choice.tone === 'cool' && d > -1) d = -1;
    if(choice.tone === 'hot' && d < 1) d = 1;
    return d;
  }
  function updateRollPressure(line){
    var el = $('pressureTag');
    if(!el) return;
    var gs = uniqueLayerGroups(findLayerMatches(line || '', level));
    var labels = gs.map(function(g){ return g.layer.label; });
    childElText(el, labels.length ? ('압박: ' + labels.slice(0, 3).join(', ') + (labels.length > 3 ? ' 외 ' + (labels.length - 3) : '')) : '직접 압박 없음');
    el.hidden = false;
  }


  function rpTags(){
    return ['전체'].concat(TAGS.filter(function(t){
      return t !== '전체' && RP.some(function(s){ return s.tag === t; });
    }));
  }
  function filteredRP(){
    return scTag === '전체' ? RP : RP.filter(function(s){ return s.tag === scTag; });
  }
  function renderRollChips(){
    var box = $('rollChips');
    if(!box) return;
    box.innerHTML = rpTags().map(function(t){
      var on = (t === scTag);
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-sctag="' + esc(t) + '" aria-pressed="' + on + '">' + esc(t) + '</button>';
    }).join('');
  }
  function renderScenarioList(){
    $('scenarioList').innerHTML = filteredRP().map(function(s){
      var b = store.get('best.' + s.id);
      return '<button type="button" class="scard" data-sc="' + s.id + '">' +
        '<span class="sinfo"><span class="st">' + esc(s.title) + '</span>' +
          '<span class="ss">' + esc(s.tag) + ', ' + esc(s.sub) + '</span></span>' +
        '<span class="sbest"><span>내 최저 기록</span>' +
          (b != null ? '<b>' + esc(b) + '\u00B0C</b>' : '<b class="none">-</b>') + '</span>' +
      '</button>';
    }).join('');
  }
  function drawScenario(){
    var pool = filteredRP();
    if(!pool.length) return;
    var sc = pickFresh(pool, idOf, lastScId);
    if(sc) openScenario(sc.id);
  }

  function addSys(text){
    var d = document.createElement('p');
    d.className = 'sys';
    d.textContent = text;
    $('chat').appendChild(d);
  }
  function addBubble(who, text){
    var d = document.createElement('div');
    d.className = 'bub ' + who;
    d.textContent = text;
    $('chat').appendChild(d);
  }

  function setThermo(temp, animate){
    temp = clamp(Math.round(temp), 0, 100);
    var state = tempState(temp);
    var box = $('thermo');
    box.dataset.state = state;
    box.setAttribute('aria-valuenow', String(temp));
    $('stateTag').textContent = STATE_LABEL[state];
    var fill = $('thermoFill');
    if(!animate){
      fill.style.transition = 'none';
      fill.style.height = temp + '%';
      void fill.offsetHeight;
      fill.style.transition = '';
    }else{
      fill.style.height = temp + '%';
    }
    var numEl = $('tempNum');
    var from = rp.shown;
    rp.shown = temp;
    var fbox = $('thermoFace');
    if(fbox){
      fbox.innerHTML = faceSVG(rp.portrait, temp, 48);
      if(animate){
        fbox.classList.remove('pop');
        void fbox.offsetWidth;
        fbox.classList.add('pop');
      }
    }
    if(rp.raf){ cancelAnimationFrame(rp.raf); rp.raf = 0; }
    if(!animate){ numEl.textContent = String(temp); return; }
    var startT = (window.performance && performance.now) ? performance.now() : Date.now();
    var dur = 800;
    function step(now){
      var p = clamp((now - startT) / dur, 0, 1);
      var e = 1 - Math.pow(1 - p, 3);
      numEl.textContent = String(Math.round(from + (temp - from) * e));
      if(p < 1){ rp.raf = requestAnimationFrame(step); }
      else { numEl.textContent = String(temp); rp.raf = 0; }
    }
    rp.raf = requestAnimationFrame(step);
  }

  function renderChoices(){
    var turn = rp.sc.turns[rp.turn];
    $('choices').innerHTML = turn.choices.map(function(c, i){
      return '<button type="button" class="choice" data-i="' + i + '">' +
        '<span class="ltr">' + ['A', 'B', 'C'][i] + '</span><span>' + esc(c.text) + '</span></button>';
    }).join('');
  }

  function openScenario(id){
    var sc = RP.filter(function(s){ return s.id === id; })[0];
    if(!sc) return;
    rp.sc = sc; rp.turn = 0; rp.temp = sc.start; rp.shown = 0; rp.busy = false; rp.picked = [];
    rp.portrait = newPortrait();
    lastScId = sc.id;
    store.set('draw.lastSc', sc.id);
    markDrawn(sc.id);
    if(rp.raf){ cancelAnimationFrame(rp.raf); rp.raf = 0; }
    $('rollList').hidden = true;
    $('rollPlay').hidden = false;
    $('rollTitle').textContent = sc.title;
    $('chat').innerHTML = '';
    $('choices').innerHTML = '';
    $('turnFb').hidden = true;
    $('endCard').hidden = true;
    $('endCard').innerHTML = '';
    var badge = $('deltaBadge');
    badge.className = 'delta-badge';
    badge.textContent = '';
    setThermo(sc.start, false);
    addSys(sc.intro);
    var firstLine = sc.turns[0].lines.cool;
    rp.lastLine = firstLine;
    addBubble('them', firstLine);
    updateRollPressure(firstLine);
    renderChoices();
    window.scrollTo(0, 0);
  }

  function backToList(){
    rp.sc = null; rp.busy = false;
    if(rp.raf){ cancelAnimationFrame(rp.raf); rp.raf = 0; }
    $('rollPlay').hidden = true;
    $('rollList').hidden = false;
    renderScenarioList();
    window.scrollTo(0, 0);
  }

  function finishScenario(){
    var sc = rp.sc;
    var temp = rp.temp;
    var end = endingOf(temp);
    var key = 'best.' + sc.id;
    var prevRaw = store.get(key);
    var prevNum = prevRaw != null ? parseInt(prevRaw, 10) : null;
    var isNew = (prevNum == null || isNaN(prevNum) || temp < prevNum);
    if(isNew) store.set(key, String(temp));
    var bestNow = isNew ? temp : prevNum;
    var card = $('endCard');
    card.dataset.state = END_STATE[end];
    card.innerHTML =
      '<p class="end-cap">세 번의 답장을 마쳤어요</p>' +
      '<p class="end-title">' + END_TITLE[end] + '</p>' +
      '<p class="end-temp"><span class="end-face">' + faceSVG(rp.portrait, temp, 48) + '</span>최종 온도 ' + temp + '\u00B0C</p>' +
      '<p class="end-line">' + esc(sc.endings[end]) + '</p>' +
      '<p class="end-best">' + (isNew && end !== 'over' ? '새 최저 기록! ' : '') + '이 상황 내 최저 기록 <b>' + bestNow + '\u00B0C</b></p>' +
      '<button type="button" class="btn ghost full end-rec" id="endRecord">오늘 연습 기록하기</button>' +
      '<div class="end-btns">' +
        '<button type="button" class="btn ghost" id="endAgain">다시 하기</button>' +
        '<button type="button" class="btn primary" id="endList">다른 상황</button>' +
      '</div>';
    card.hidden = false;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ══════════════ 탭 3, 문장 탐지기 ══════════════ */
  function findMatches(text){
    var out = [];
    RULES.forEach(function(rule){
      var re = rule.re;
      re.lastIndex = 0;
      var m;
      while((m = re.exec(text)) !== null){
        if(m[0].length === 0){ re.lastIndex++; continue; }
        var hit, start;
        if(rule.grp > 0 && m[rule.grp] != null){
          hit = m[rule.grp];
          start = m.index + m[0].indexOf(hit);
        }else{
          hit = m[0];
          start = m.index;
        }
        if(!hit) continue;
        if(rule.trimLeft && hit.length > rule.trimLeft){
          start += rule.trimLeft;
          hit = hit.slice(rule.trimLeft);
        }
        out.push({ start: start, end: start + hit.length, hit: hit, rule: rule });
      }
    });
    out.sort(function(a, b){
      return (a.start - b.start) || ((b.end - b.start) - (a.end - a.start));
    });
    var kept = [];
    out.forEach(function(c){
      var overlap = kept.some(function(k){ return c.start < k.end && c.end > k.start; });
      if(!overlap) kept.push(c);
    });
    return kept;
  }

  function findLayerMatches(text, lv){
    lv = lv || level;
    var out = [];
    LAYERS.forEach(function(layer){
      if(!layerActive(layer, lv)) return;
      var re = layer.re;
      re.lastIndex = 0;
      var m;
      while((m = re.exec(text)) !== null){
        if(m[0].length === 0){ re.lastIndex++; continue; }
        var hit, start;
        if(layer.grp > 0 && m[layer.grp] != null){
          hit = m[layer.grp];
          start = m.index + m[0].indexOf(hit);
        }else{
          hit = m[0];
          start = m.index;
        }
        if(!hit) continue;
        var end = start + hit.length;
        var dup = false;
        for(var k = 0; k < out.length; k++){
          if(out[k].layer.id === layer.id && out[k].start === start && out[k].end === end){ dup = true; break; }
        }
        if(!dup) out.push({ start: start, end: end, hit: hit, layer: layer });
      }
    });
    out.sort(function(a, b){
      return (a.start - b.start) || ((b.end - b.start) - (a.end - a.start));
    });
    return out;
  }

  function uniqueLayerGroups(matches){
    var groups = [];
    matches.forEach(function(m){
      var g = groups.filter(function(x){ return x.layer.id === m.layer.id; })[0];
      if(!g){ g = { layer: m.layer, hits: [] }; groups.push(g); }
      if(g.hits.indexOf(m.hit) < 0) g.hits.push(m.hit);
    });
    return groups;
  }

  function comboMatches(combo, ids){
    return combo.ids.every(function(need){
      if(Object.prototype.toString.call(need) === '[object Array]'){
        return need.some(function(x){ return ids.indexOf(x) >= 0; });
      }
      return ids.indexOf(need) >= 0;
    });
  }
  function matchCombos(ids){
    return COMBOS.filter(function(c){ return comboMatches(c, ids); });
  }

  // 겹치는 구간이 있어도 HTML이 깨지지 않게, 앞에서부터 겹치지 않는 구간만 골라 하이라이트한다.
  function pickHighlightSpans(text, ruleMatches, layerMatches){
    var all = [];
    ruleMatches.forEach(function(m){ all.push({ start: m.start, end: m.end, hit: m.hit }); });
    layerMatches.forEach(function(m){ all.push({ start: m.start, end: m.end, hit: m.hit }); });
    all.sort(function(a, b){
      return (a.start - b.start) || ((b.end - b.start) - (a.end - a.start));
    });
    var kept = [];
    all.forEach(function(c){
      var overlap = kept.some(function(k){ return c.start < k.end && c.end > k.start; });
      if(!overlap && c.start >= 0 && c.end <= text.length) kept.push(c);
    });
    kept.sort(function(a, b){ return a.start - b.start; });
    return kept;
  }

  function buildHighlight(text, matches){
    var html = '', pos = 0;
    matches.forEach(function(m){
      if(m.start < pos) return;
      html += esc(text.slice(pos, m.start)) + '<mark>' + esc(text.slice(m.start, m.end)) + '</mark>';
      pos = m.end;
    });
    return html + esc(text.slice(pos));
  }

  function buildDraft(text, matches){
    var out = '', pos = 0, changed = false;
    matches.forEach(function(m){
      out += text.slice(pos, m.start);
      var rep = null;
      try{ rep = m.rule.fix ? m.rule.fix(m.hit) : null; }catch(e){ rep = null; }
      if(typeof rep === 'string' && rep.length){
        out += rep;
        if(rep !== m.hit) changed = true;
      }else{
        out += m.hit;
      }
      pos = m.end;
    });
    out += text.slice(pos);
    return { text: out, changed: changed };
  }

  function liveLayerCount(lv){
    return LAYERS.filter(function(l){ return layerActive(l, lv); }).length;
  }
  function blockStateOf(n){
    if(n >= 70) return { state: 'high', label: '높음' };
    if(n >= 40) return { state: 'mid', label: '보통' };
    return { state: 'low', label: '낮음' };
  }

  var scanPortrait = null;
  function runScan(renew){
    var text = $('scanInput').value;
    var out = $('scanOut');
    if(!text.trim()){ out.innerHTML = ''; return; }
    if(renew || !scanPortrait) scanPortrait = newPortrait();
    var matches = findMatches(text);
    var n = matches.length;
    var groups = [];
    matches.forEach(function(m){
      var g = groups.filter(function(x){ return x.rule.id === m.rule.id; })[0];
      if(!g){ g = { rule: m.rule, hits: [] }; groups.push(g); }
      if(g.hits.indexOf(m.hit) < 0) g.hits.push(m.hit);
    });
    var lmatches = findLayerMatches(text, level);
    var lgroups = uniqueLayerGroups(lmatches);
    var ln = lgroups.length;
    var lids = lgroups.map(function(g){ return g.layer.id; });
    var combos = matchCombos(lids);
    var sumSev = lgroups.reduce(function(a, g){ return a + (g.layer.sev || 1); }, 0);
    var block = clamp(Math.round(Math.min(100, sumSev * 6 + combos.length * 4)), 0, 100);
    var bstate = blockStateOf(block);
    var rlv = n === 0 ? 'calm' : (n <= 2 ? 'warm' : 'hot');
    var label = n === 0 ? '차분해 보여요' : (n <= 2 ? '조금만 다듬어 봐요' : '다듬을 곳이 ' + n + '군데');
    var hl = pickHighlightSpans(text, matches, lmatches);
    var html = '<div class="card scan-res">' +
      '<div class="risk-row"><span class="risk-tag" data-state="' + rlv + '">' + esc(label) + '</span>' +
        '<span class="risk-n">' + (n === 0 ? '찌르는 표현 0개' : '찌르는 표현 ' + n + '개') + '</span></div>' +
      '<p class="hltext">' + buildHighlight(text, hl) + '</p>';
    if(n === 0){
      html += '<p class="scan-calm">걸리는 표현이 눈에 안 띄어요. 이대로 보내도 괜찮아 보여요.</p>';
    }
    if(ln === 0){
      html += '<p class="scan-calm lyr-none"><span class="lyr-face">' + faceSVG(scanPortrait, 10, 32) + '</span><span>뚜렷한 자극 패턴이 잡히지 않았어요.</span></p>';
    }else{
      html += '<div class="layer-in lyr-in">' +
        '<p class="lyr-title"><span class="lyr-face">' + faceSVG(scanPortrait, layerFaceTemp(ln), 32) + '</span><span>감지된 왜곡 레이어 <b>' + ln + '겹</b></span></p>' +
        '<p class="scan-lv-note">' + esc(lvName(level)) + ' 기준, ' + liveLayerCount(level) + '개 규칙으로 살펴봤어요.' + (level < 5 ? ' 난이도를 올리면 더 가는 결까지 잡혀요.' : ' 가장 촘촘한 모드예요.') + '</p>' +
        '<ol class="layer-list">' + lgroups.map(function(g, i){
          var sev = g.layer.sev || 1;
          return '<li class="layer-row"><span class="layer-n">' + (i + 1) + '겹</span>' +
            '<div class="layer-body"><p class="layer-head"><span class="layer-label">' + esc(g.layer.label) + '</span>' +
              '<span class="stratum">' + esc(STRATA[g.layer.stratum] || '') + '</span>' +
              '<span class="sev sev-' + sev + '">강도 ' + sev + '</span>' +
              g.hits.map(function(h){ return '<span class="layer-span">\u2018' + esc(h) + '\u2019</span>'; }).join('') +
              '</p><p class="layer-note">' + esc(g.layer.note) + '</p>' +
              '<p class="counter-line"><b>대응 포인트</b>' + esc(g.layer.counter) + '</p></div></li>';
        }).join('') + '</ol></div>';
      var top = lgroups.slice().sort(function(a, b){ return (b.layer.sev || 1) - (a.layer.sev || 1); })[0];
      var summary = combos.length ? combos.slice(0, 2).map(function(c){ return c.text; }).join(' ') : lgroups.slice(0, 2).map(function(g){ return g.layer.note; }).join(' ');
      html += '<div class="det-sum">' +
        '<p class="det-sum-lbl">핵심 작동 기전</p>' +
        '<p class="det-sum-txt">' + esc(summary) + '</p>' +
        '<div class="block-row"><span class="block-name">반박 출구 봉쇄 지수</span><span class="block-bar"><i style="width:' + block + '%"></i></span><span class="block-n" data-state="' + bstate.state + '">' + block + ' ' + bstate.label + '</span></div>' +
        (combos.length ? '<div class="combo-list">' + combos.map(function(c, i){
          return '<div class="combo-item"><p class="combo-k">레이어 결합 효과 ' + (i + 1) + '</p><p class="combo-v">' + esc(c.text) + '</p></div>';
        }).join('') + '</div>' : '') +
        '<div class="counter-line"><b>대응 포인트, 이것만은 물지 마세요</b>' + esc(top.layer.counter) + '</div>' +
      '</div>';
    }
    if(n > 0){
      var draft = buildDraft(text, matches);
      if(draft.changed){
        html += '<div class="draft"><p class="draft-lbl">이렇게 바꿔 보면 (단어만 바꿔 끼운 초안이에요)</p><p class="draft-txt">' + esc(draft.text) + '</p><p class="draft-note">어색한 곳은 아래 설명을 보고 직접 다듬어 주세요.</p></div>';
      }
    }
    if(n > 0){
      html += '<div class="findings">' + groups.map(function(g){
        return '<div class="finding"><div class="finding-h"><b>' + esc(g.rule.label) + '</b>' +
          g.hits.map(function(h){ return '<span class="hit">\u2018' + esc(h) + '\u2019</span>'; }).join('') +
          '</div><p>' + esc(g.rule.hint) + '</p></div>';
      }).join('') + '</div>';
    }
    html += '<div class="scan-actions"><button type="button" class="btn primary full" id="saveNoteBtn">노트에 저장</button></div></div>';
    out.innerHTML = html;
  }

  /* ── 왜곡 도감 (문장 탐지기 안 참고 목록) ── */
  var guideCat = 'all';
  var guideQuery = '';
  function renderGuideCats(){
    var box = $('guideCats');
    if(!box) return;
    var cats = [{ id: 'all', name: '전체' }].concat(GUIDE_CATS);
    box.innerHTML = cats.map(function(c){
      var on = (c.id === guideCat);
      var cnt = c.id === 'all' ? LAYERS.length : LAYERS.filter(function(l){ return l.cat === c.id; }).length;
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-gcat="' + c.id + '" aria-pressed="' + on + '">' + esc(c.name) + ' ' + cnt + '</button>';
    }).join('');
  }
  function guideMatches(l){
    if(guideCat !== 'all' && l.cat !== guideCat) return false;
    var q = guideQuery.trim().toLowerCase();
    if(!q) return true;
    var hay = [l.label, l.def, l.note, l.counter, (l.examples || []).join(' '), l.id].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function renderGuideList(){
    var box = $('guideList');
    if(!box) return;
    var list = LAYERS.filter(guideMatches);
    var catName = {};
    GUIDE_CATS.forEach(function(c){ catName[c.id] = c.name; });
    box.innerHTML = list.map(function(l){
      return '<details class="guide-item" data-gid="' + l.id + '">' +
        '<summary><span class="guide-sname">' + esc(l.label) + '</span>' +
          '<span class="guide-meta"><span class="stratum">' + esc(STRATA[l.stratum] || '') + '</span><span class="sev sev-' + l.sev + '">강도 ' + l.sev + '</span></span>' +
          '<span class="guide-caret" aria-hidden="true">\u25BE</span></summary>' +
        '<div class="guide-body">' +
          '<p class="guide-def">' + esc(l.def) + '</p>' +
          '<div class="guide-ex">' + (l.examples || []).map(function(e){ return '<span>' + esc(e) + '</span>'; }).join('') + '</div>' +
          '<p class="guide-note">' + esc(l.note) + '</p>' +
          '<div class="guide-counter"><b>대응 포인트</b>' + esc(l.counter) + '</div>' +
          '<p class="guide-note">갈래: ' + esc(catName[l.cat] || '') + ', 탐지 시작: ' + esc(lvName(l.minLv || 1)) + '</p>' +
        '</div></details>';
    }).join('');
    if($('guideEmpty')) $('guideEmpty').hidden = list.length > 0;
    if($('guideCount')) $('guideCount').textContent = LAYERS.length;
  }
  function renderGuide(){ renderGuideCats(); renderGuideList(); }

  function renderNotes(){
    var items = store.keys('note.').map(function(k){
      var o = readJSON(k);
      if(!o || typeof o.text !== 'string') return null;
      o._key = k;
      return o;
    }).filter(Boolean).sort(function(a, b){ return (b.at || 0) - (a.at || 0); });
    $('noteCount').textContent = items.length;
    $('noteEmpty').hidden = items.length > 0;
    $('noteList').innerHTML = items.map(function(it){
      return '<li class="fitem">' +
        '<p class="note-txt">' + esc(it.text) + '</p>' +
        '<div class="fmeta">' + esc(fmtDate(it.at)) + '</div>' +
        '<div class="frow">' +
          '<button type="button" class="icon-btn" data-note-load="' + esc(it._key) + '">불러오기</button>' +
          '<button type="button" class="icon-btn" data-note-del="' + esc(it._key) + '">삭제</button>' +
        '</div>' +
      '</li>';
    }).join('');
  }

  function saveDraft(){
    try{ sessionStorage.setItem('scan.draft', $('scanInput').value); }catch(e){}
  }

  /* ══════════════ 연습 기록 시트 ══════════════ */
  var KIND_LABEL = { card: '실전 번역', quiz: '한 줄 연습', roll: '롤플레이', spar: '자유 연습', manual: '직접 기록' };
  var rec = null;
  var toastTimer = 0;

  function showToast(msg){
    var el = $('toast');
    if(!el) return;
    el.textContent = msg;
    el.hidden = false;
    if(toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function(){ el.hidden = true; toastTimer = 0; }, 1900);
  }

  function openRecord(draft){
    if(!draft) return;
    rec = draft;
    $('recMeta').textContent = (KIND_LABEL[draft.kind] || '연습') + ', ' + fmtDate(Date.now());
    $('recTitleInput').value = draft.title || '';
    $('recLine').value = draft.line || '';
    $('recPoint').value = draft.point || '';
    $('recSheet').hidden = false;
    document.body.classList.add('sheet-open');
  }
  function closeRecord(){
    $('recSheet').hidden = true;
    document.body.classList.remove('sheet-open');
    rec = null;
  }
  function saveRecord(){
    if(!rec) return;
    var title = $('recTitleInput').value.trim();
    var line = $('recLine').value.trim();
    var point = $('recPoint').value.trim();
    if(!title && !line && !point){ showToast('적은 내용이 없어요'); return; }
    var now = Date.now();
    var id = now.toString(36) + Math.random().toString(36).slice(2, 6);
    var entry = {
      id: id, at: now, kind: rec.kind || 'manual', tag: rec.tag || '직접 기록',
      title: title || '연습 기록', line: line, point: point,
      sourceId: rec.sourceId || '', tone: rec.tone || '', result: rec.result || '', reviewedAt: 0
    };
    if(!store.set('log.' + id, JSON.stringify(entry))){ showToast('저장하지 못했어요'); return; }
    closeRecord();
    renderArchive();
    showToast('복습함에 저장했어요');
  }

  function openCardRecord(){
    var c = filteredCards()[deckIndex];
    if(!c || !pickedTone) return;
    var t = c.tones[pickedTone];
    openRecord({ kind: 'card', tag: c.tag, title: c.situation, line: t.text, point: t.why, sourceId: c.id, tone: pickedTone });
  }
  function openQuizRecord(){
    var c = quiz.card;
    if(!c || !quiz.answered) return;
    var t = c.tones[quiz.correct];
    openRecord({ kind: 'quiz', tag: c.tag, title: c.situation, line: t.text, point: t.why, sourceId: c.id, tone: quiz.correct });
  }
  function openRollRecord(){
    if(!rp.sc) return;
    var end = endingOf(rp.temp);
    openRecord({
      kind: 'roll', tag: rp.sc.tag, title: rp.sc.title,
      line: (rp.picked || []).join('\n'), point: rp.sc.endings[end],
      sourceId: rp.sc.id, result: END_TITLE[end] + ' ' + rp.temp + '\u00B0C'
    });
  }
  function openManualRecord(){
    openRecord({ kind: 'manual', tag: '직접 기록', title: '', line: '', point: '', sourceId: '' });
  }

  function showCardMode(on){
    $('modeCard').hidden = !on;
    $('modeQuiz').hidden = on;
    $('segCard').classList.toggle('on', on);
    $('segCard').setAttribute('aria-pressed', on ? 'true' : 'false');
    $('segQuiz').classList.toggle('on', !on);
    $('segQuiz').setAttribute('aria-pressed', !on ? 'true' : 'false');
    if(!on && !quiz.card) newQuiz();
  }

  /* ══════════════ 복습함 ══════════════ */
  var archMode = 'all';
  var archTag = '전체';
  var pendingDel = '';
  var pendingTimer = 0;
  var pickedLogId = '';

  function getLogs(){
    return store.keys('log.').map(function(k){
      var o = readJSON(k);
      if(!o || typeof o !== 'object') return null;
      if(!o.id) o.id = k.slice(4);
      o._key = k;
      return o;
    }).filter(Boolean).sort(function(a, b){ return (b.at || 0) - (a.at || 0); });
  }
  function calcStreak(days){
    var d = new Date();
    function has(k){ return days[k] === true; }
    if(!has(dayKey(d.getTime()))){
      d.setDate(d.getDate() - 1);
      if(!has(dayKey(d.getTime()))) return 0;
    }
    var n = 0;
    while(has(dayKey(d.getTime()))){ n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function logTagList(logs){
    var present = {};
    logs.forEach(function(l){ present[l.tag || '직접 기록'] = true; });
    var ordered = TAGS.filter(function(t){ return t !== '전체' && present[t]; });
    if(present['직접 기록']) ordered.push('직접 기록');
    Object.keys(present).forEach(function(t){
      if(t !== '직접 기록' && TAGS.indexOf(t) < 0) ordered.push(t);
    });
    return ordered;
  }
  function sourceExists(it){
    if(it.tag === '직접 기록') return false;
    if(it.kind === 'spar') return true;
    if(it.kind === 'roll') return RP.some(function(s){ return s.id === it.sourceId; });
    return CARDS.some(function(c){ return c.id === it.sourceId; });
  }
  function logCardHtml(it){
    var done = !!it.reviewedAt;
    var pending = (pendingDel === it.id);
    var kindLabel = KIND_LABEL[it.kind] || '연습';
    var sub = kindLabel + (it.result ? ', ' + it.result : '') + (done ? ', 복습 완료' : '');
    var html = '<li class="logitem' + (done ? ' done' : '') + '">' +
      '<div class="log-top"><span class="tag-pill">' + esc(it.tag || '직접 기록') + '</span><span class="log-date">' + esc(fmtDate(it.at)) + '</span></div>' +
      '<p class="log-title">' + esc(it.title || '연습 기록') + '</p>' +
      '<p class="log-sub">' + esc(sub) + '</p>';
    if(it.line) html += '<div class="log-block"><b>내가 한 말</b><p>' + esc(it.line) + '</p></div>';
    if(it.point) html += '<div class="log-block"><b>배운 한 줄</b><p>' + esc(it.point) + '</p></div>';
    html += '<div class="log-acts">' +
      (sourceExists(it) ? '<button type="button" class="icon-btn" data-act="again" data-id="' + esc(it.id) + '">다시 연습하기</button>' : '') +
      '<button type="button" class="icon-btn" data-act="done" data-id="' + esc(it.id) + '" aria-pressed="' + (done ? 'true' : 'false') + '">' + (done ? '복습됨' : '복습 완료') + '</button>' +
      '<button type="button" class="icon-btn' + (pending ? ' danger' : '') + '" data-act="del" data-id="' + esc(it.id) + '">' + (pending ? '한 번 더 누르면 삭제' : '삭제') + '</button>' +
      '</div></li>';
    return html;
  }

  function renderArchive(){
    if(!$('archStats')) return;
    var logs = getLogs();
    var days = {};
    logs.forEach(function(l){ days[dayKey(l.at || Date.now())] = true; });
    var dayCount = Object.keys(days).length;
    var streak = calcStreak(days);
    var reviewed = logs.filter(function(l){ return !!l.reviewedAt; }).length;
    $('archCount').textContent = logs.length;
    $('archStats').innerHTML =
      '<div class="astat"><b>' + logs.length + '</b><span>연습 기록</span></div>' +
      '<div class="astat"><b>' + dayCount + '</b><span>연습한 날</span></div>' +
      '<div class="astat"><b>' + streak + '</b><span>연속 일수</span></div>';
    $('archSub').textContent = logs.length
      ? ('복습 완료 ' + reviewed + '개, 다시 볼 기록 ' + (logs.length - reviewed) + '개')
      : '기록을 저장하면 연습한 날과 연속 일수가 여기에 쌓여요.';

    Array.prototype.forEach.call(document.querySelectorAll('#archFilter button'), function(b){
      var on = (b.dataset.mode === archMode);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    var tagBox = $('archTags');
    if(archMode === 'tag'){
      var tl = logTagList(logs);
      if(archTag !== '전체' && tl.indexOf(archTag) < 0) archTag = '전체';
      tagBox.hidden = !tl.length;
      tagBox.innerHTML = ['전체'].concat(tl).map(function(t){
        var on = (t === archTag);
        return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-archtag="' + esc(t) + '" aria-pressed="' + on + '">' + esc(t) + '</button>';
      }).join('');
    }else{
      tagBox.hidden = true;
      tagBox.innerHTML = '';
    }

    var list = logs.filter(function(l){
      if(archMode === 'todo') return !l.reviewedAt;
      if(archMode === 'tag' && archTag !== '전체') return (l.tag || '직접 기록') === archTag;
      return true;
    });

    var pickBox = $('archPickBox');
    var picked = pickedLogId ? logs.filter(function(l){ return l.id === pickedLogId; })[0] : null;
    if(picked){
      pickBox.innerHTML = '<div class="picknow">' +
        '<p class="pk-cap">랜덤 복습으로 꺼낸 기록</p>' +
        '<div class="log-top"><span class="tag-pill">' + esc(picked.tag || '직접 기록') + '</span><span class="log-date">' + esc(fmtDateLong(picked.at)) + '</span></div>' +
        '<p class="log-title">' + esc(picked.title || '연습 기록') + '</p>' +
        (picked.line ? '<div class="log-block"><b>그때 내가 한 말</b><p>' + esc(picked.line) + '</p></div>' : '') +
        (picked.point ? '<div class="log-block"><b>배운 한 줄</b><p>' + esc(picked.point) + '</p></div>' : '') +
        '<div class="log-acts">' +
          (sourceExists(picked) ? '<button type="button" class="icon-btn" data-act="again" data-id="' + esc(picked.id) + '">다시 연습하기</button>' : '') +
          '<button type="button" class="icon-btn" data-act="done" data-id="' + esc(picked.id) + '" aria-pressed="' + (picked.reviewedAt ? 'true' : 'false') + '">' + (picked.reviewedAt ? '복습됨' : '복습 완료') + '</button>' +
          '<button type="button" class="icon-btn" data-act="closePick">닫기</button>' +
        '</div></div>';
    }else{
      pickBox.innerHTML = '';
    }

    $('archList').innerHTML = list.map(logCardHtml).join('');
    var empty = $('archEmpty');
    empty.hidden = list.length > 0;
    if(!list.length && logs.length){
      empty.textContent = archMode === 'todo' ? '다시 볼 기록이 없어요. 다 복습했어요.' : '이 상황에 저장된 기록이 없어요.';
    }else{
      empty.textContent = "아직 기록이 없어요. 실전 번역에서 톤을 고르거나 롤플레이를 마친 뒤 '오늘 연습 기록하기'를 누르면 여기 쌓여요.";
    }
  }

  function toggleReviewed(id){
    var o = readJSON('log.' + id);
    if(!o) return;
    o.id = id;
    o.reviewedAt = o.reviewedAt ? 0 : Date.now();
    store.set('log.' + id, JSON.stringify(o));
    renderArchive();
  }
  function tapDelete(id){
    if(pendingDel === id){
      if(pendingTimer){ window.clearTimeout(pendingTimer); pendingTimer = 0; }
      pendingDel = '';
      store.del('log.' + id);
      if(pickedLogId === id) pickedLogId = '';
      renderArchive();
      showToast('기록을 삭제했어요');
      return;
    }
    pendingDel = id;
    if(pendingTimer) window.clearTimeout(pendingTimer);
    pendingTimer = window.setTimeout(function(){ pendingDel = ''; pendingTimer = 0; renderArchive(); }, 3500);
    renderArchive();
  }
  function pickReview(){
    var logs = getLogs();
    if(!logs.length){ showToast('아직 꺼낼 기록이 없어요'); return; }
    var pool = logs.filter(function(l){ return !l.reviewedAt; });
    if(!pool.length) pool = logs;
    var last = store.get('review.last') || '';
    var from = pool.filter(function(l){ return l.id !== last; });
    if(!from.length) from = pool;
    var chosen = from[Math.floor(Math.random() * from.length)];
    store.set('review.last', chosen.id);
    pickedLogId = chosen.id;
    renderArchive();
    try{ $('archPickBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }catch(e){}
  }
  function practiceAgain(id){
    var o = readJSON('log.' + id);
    if(!o || !sourceExists({ kind: o.kind, tag: o.tag, sourceId: o.sourceId })) return;
    if(o.kind === 'spar' && o.spar){
      showTab('play');
      $('spSetup').hidden = false;
      $('spChat').hidden = true;
      $('spReport').innerHTML = '';
      $('spSit').value = o.spar.situation || '';
      $('spOpening').value = o.spar.opening || '';
      sparSetupArch = o.spar.arch || 'attack';
      renderSparArchs();
      if(o.spar.level) setLevel(o.spar.level);
      startSpar({ arch: sparSetupArch });
      window.scrollTo(0, 0);
      return;
    }
    if(o.kind === 'roll'){
      showTab('roll');
      openScenario(o.sourceId);
      window.scrollTo(0, 0);
      return;
    }
    var card = CARDS.filter(function(c){ return c.id === o.sourceId; })[0];
    if(!card) return;
    showCardMode(true);
    tag = card.tag;
    renderChips();
    var list = filteredCards();
    deckIndex = list.indexOf(card);
    pickedTone = (o.tone && card.tones[o.tone]) ? o.tone : null;
    renderDeck();
    showTab('translate');
    window.scrollTo(0, 0);
  }

  /* ══════════════ 탭 3, 자유 연습 (커스텀 티키타카) ══════════════ */
  var SPAR_INIT = [0, 46, 52, 58, 66, 74];
  var SPAR_MAXTURNS = [0, 3, 4, 4, 5, 5];
  var SPAR_DTEMP = {
    blame:    [0, 6, 9, 12, 16, 20],
    apology:  [0, -6, -2, 0, 3, 5],
    hedge:    [0, -4, -1, 1, 3, 5],
    crisp:    [0, -14, -11, -8, -6, -4],
    boundary: [0, -18, -14, -10, -7, -4],
    question: [0, -8, -6, -4, -2, -1],
    neutral:  [0, -3, -1, 0, 1, 2]
  };
  var sparSetupArch = 'attack';
  var sparPresetSel = '';
  var spar = { active: false, situation: '', arch: 'attack', level: 3, opening: '', topic: '', firstOpp: '', lastLine: '', turns: [], temp: 0, startTemp: 0, traits: null, maxTurns: 5, used: {}, ended: false, saved: false };

  function extractTopic(str){
    var t = String(str || '').replace(/\s+/g, ' ').trim();
    var cut = t.split(/[,.!?\n]/)[0].trim();
    if(cut.length > 16) cut = cut.slice(0, 16);
    return cut || '이 일';
  }
  function quoteOf(text){
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    var parts = t.split(/[.!?\n]+/).filter(function(x){ return x.trim(); });
    var q = (parts[parts.length - 1] || t).trim();
    if(q.length > 18) q = q.slice(0, 18);
    return q;
  }
  function fillTpl(t, quote){
    return String(t).replace(/\{topic\}/g, spar.topic).replace(/\{quote\}/g, quote || '');
  }
  function spCapText(){
    var mt = SPAR_MAXTURNS[level] || 5;
    return '최대 ' + mt + '턴까지 이어지고, 한 번 답하면 언제든 분석을 볼 수 있어요.';
  }
  function renderSparPresets(sel){
    if(typeof sel === 'string') sparPresetSel = sel;
    var box = $('spPresets');
    if(!box) return;
    box.innerHTML = SPAR_PRESETS.map(function(p){
      var on = (p.id === sparPresetSel);
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-preset="' + p.id + '" aria-pressed="' + on + '">' + esc(p.chip) + '</button>';
    }).join('');
  }
  function renderSparArchs(){
    var box = $('spArchs');
    if(!box) return;
    box.innerHTML = SPAR_ARCH_LIST.map(function(a){
      var on = (a.id === sparSetupArch);
      return '<button type="button" class="arch-btn' + (on ? ' on' : '') + '" data-arch="' + a.id + '" aria-pressed="' + on + '">' + esc(a.name) + '</button>';
    }).join('');
  }

  function renderSparHud(temp){
    temp = clamp(Math.round(temp), 0, 100);
    var st = tempState(temp);
    if($('spThermo')) $('spThermo').dataset.state = st;
    if($('spTempNum')) $('spTempNum').dataset.state = st;
    if($('spTempVal')) $('spTempVal').textContent = String(temp);
    if($('spTempFill')) $('spTempFill').style.width = temp + '%';
    if($('spStateTag')) $('spStateTag').textContent = STATE_LABEL[st];
    var fbox = $('spFace');
    if(fbox && spar.traits){
      fbox.innerHTML = faceSVG(spar.traits, temp, 48);
      fbox.classList.remove('pop'); void fbox.offsetWidth; fbox.classList.add('pop');
    }
    if($('spArchTag')) $('spArchTag').textContent = (SPAR_ARCHS[spar.arch] || {}).name || '';
    if($('spLvlTag')) $('spLvlTag').textContent = lvName(level);
    if($('spTurn')) $('spTurn').textContent = Math.min(spar.turns.length + (spar.ended ? 0 : 1), spar.maxTurns) + ' / ' + spar.maxTurns + '턴';
    if($('spTitle')) $('spTitle').textContent = spar.topic + ' 연습';
  }
  function setSparPressure(line){
    var el = $('spPressure');
    if(!el) return;
    var gs = uniqueLayerGroups(findLayerMatches(line || '', level));
    var labels = gs.map(function(g){ return g.layer.label; });
    el.textContent = labels.length ? ('압박: ' + labels.slice(0, 4).join(', ') + (labels.length > 4 ? ' 외 ' + (labels.length - 4) : '')) : '직접 압박 없음';
  }
  function spAddBubble(who, text){
    var d = document.createElement('div');
    d.className = 'bub ' + who;
    d.textContent = text;
    $('spLog').appendChild(d);
  }
  function spAddSys(text){
    var p = document.createElement('p');
    p.className = 'sys';
    p.textContent = text;
    $('spLog').appendChild(p);
  }
  function spAddMe(text, an){
    var wrap = document.createElement('div');
    wrap.className = 'bub-wrap';
    var b = document.createElement('div');
    b.className = 'bub me';
    b.textContent = text;
    wrap.appendChild(b);
    var a = document.createElement('div');
    a.className = 'reply-an';
    if(an.stim <= 35) a.dataset.tone = 'calm';
    else if(an.stim >= 60) a.dataset.tone = 'hot';
    a.textContent = '자극도 ' + an.stim + '°C, 관찰 ' + an.obsRatio + '%, 경계 ' + an.boundary + ', 내 왜곡 ' + an.layers.length + '겹';
    wrap.appendChild(a);
    $('spLog').appendChild(wrap);
  }

  function analyzeReply(text){
    var lv = level;
    var lmatches = findLayerMatches(text, lv);
    var lgroups = uniqueLayerGroups(lmatches);
    var rmatches = findMatches(text);
    var sents = text.split(/[.!?\n]+/).map(function(x){ return x.trim(); }).filter(function(x){ return x.length > 1; });
    if(!sents.length) sents = [text.trim()];
    var obs = 0, jud = 0;
    sents.forEach(function(one){
      var hasL = findLayerMatches(one, lv).length > 0;
      var hasR = findMatches(one).length > 0;
      if(hasL || hasR) jud++; else obs++;
    });
    var total = obs + jud;
    var obsRatio = total ? Math.round(obs / total * 100) : 0;
    var sumSev = lgroups.reduce(function(a, g){ return a + (g.layer.sev || 1); }, 0);
    var qmarks = (text.match(/[!?]/g) || []).length;
    var stim = clamp(Math.round(24 + sumSev * 7 + rmatches.length * 4 + Math.min(10, qmarks * 2) + (text.length > 120 ? 3 : 0)), 5, 100);
    var b = 45;
    if(/(?:나는|저는|제가|내가)\s?[^.!?\n]{0,36}(?:원해|원해요|필요해|필요해요|할게|할게요|줄게|줄게요|못\s?해|못\s?해요|안\s?돼|안\s?돼요|어려워|어려워요|싶어|싶어요|바랄게|바래요|좋겠어|좋겠어요)/.test(text)) b += 18;
    if(/(?:해\s?줘|해\s?줘요|해\s?주세요|해\s?주면\s?좋겠|해\s?주길\s?바래|부탁해|부탁해요|정해\s?줘|알려\s?줘|알려\s?주세요|뭐\s?할래|어떻게\s?할래|까지\s?(?:해|주|끝내|정리))/.test(text)) b += 14;
    if(obsRatio >= 60) b += 10;
    var hedges = (text.match(/미안|죄송|혹시|괜찮으면|아마|그런가\s?봐|조심스럽지만|실례지만/g) || []).length;
    b -= lgroups.length * 12 + rmatches.length * 5 + hedges * 8;
    if(text.replace(/\s/g, '').length < 10) b -= 10;
    var boundary = clamp(b, 0, 100);
    return { layers: lgroups, rules: rmatches, obsRatio: obsRatio, judgeRatio: 100 - obsRatio, stim: stim, boundary: boundary, hedges: hedges };
  }

  var BLAME_IDS = ['cause', 'evals', 'labeling', 'rhet', 'order', 'darvo_attack', 'overgen', 'why', 'mindread', 'sarc', 'allor', 'should', 'catastroph', 'youfocus', 'negq', 'db_double_cmd', 'db_primary', 'meta_block', 'moral_debt', 'hyperbole'];
  function classifyTrigger(text, an){
    var ids = an.layers.map(function(g){ return g.layer.id; });
    var blame = false;
    for(var i = 0; i < ids.length; i++){ if(BLAME_IDS.indexOf(ids[i]) >= 0){ blame = true; break; } }
    if(an.rules.length >= 2) blame = true;
    if(blame && an.boundary < 75) return 'blame';
    if(/(?:미안|죄송|잘못했|내가\s?잘못|제가\s?잘못|사과)/.test(text) && an.layers.length === 0) return 'apology';
    if(/(?:혹시|괜찮으면|아마|그런가\s?봐|그냥|조심스럽|실례지만|어떻게\s?보면)/.test(text) && an.boundary < 62) return 'hedge';
    if(an.boundary >= 65 && an.obsRatio >= 55) return 'boundary';
    if(/\?/.test(text) && an.obsRatio >= 60 && an.layers.length <= 1) return 'question';
    if(an.obsRatio >= 65 && an.layers.length === 0) return 'crisp';
    return 'neutral';
  }
  function sparTempDelta(trigger, lv){
    var row = SPAR_DTEMP[trigger] || SPAR_DTEMP.neutral;
    return row[lv] != null ? row[lv] : 0;
  }
  function pickSparLine(arch, trig, lv){
    var archObj = SPAR_ARCHS[arch] || SPAR_ARCHS.attack;
    var pool = (archObj.lines && archObj.lines[trig]) ? archObj.lines[trig] : archObj.lines.neutral;
    var avail = pool.map(function(it, i){ return { i: i, lv: it.lv || 1, t: it.t }; }).filter(function(x){ return x.lv <= lv; });
    if(!avail.length) avail = [{ i: 0, lv: 1, t: pool[0].t }];
    avail.sort(function(a, b){ return (b.lv - a.lv) || (a.i - b.i); });
    var keyPrefix = arch + ':' + trig + ':';
    var maxTier = avail[0].lv;
    var top = avail.filter(function(x){ return x.lv === maxTier && !spar.used[keyPrefix + x.i]; });
    var pick = top.length ? top[0] : null;
    if(!pick){
      var rest = avail.filter(function(x){ return !spar.used[keyPrefix + x.i]; });
      if(!rest.length){ avail.forEach(function(x){ delete spar.used[keyPrefix + x.i]; }); rest = avail; }
      pick = rest[0];
    }
    spar.used[keyPrefix + pick.i] = true;
    return pick;
  }
  function generateOpener(arch, lv){
    var open = (SPAR_ARCHS[arch] || SPAR_ARCHS.attack).open || [];
    var avail = open.filter(function(o){ return (o.lv || 1) <= lv; }).sort(function(a, b){ return b.lv - a.lv; });
    var o = avail[0] || open[0];
    return fillTpl(o.t, '');
  }
  function generateReply(arch, trig, lv, quote){
    var pick = pickSparLine(arch, trig, lv);
    var text = fillTpl(pick.t, quote);
    if(lv >= 4){
      var stack = (SPAR_STACK[arch] || []).filter(function(x){ return x.lv <= lv; }).sort(function(a, b){ return b.lv - a.lv; });
      if(stack.length && text.indexOf(stack[0].t) < 0) text += ' ' + stack[0].t;
      if(lv >= 5 && stack.length > 1 && (trig === 'crisp' || trig === 'boundary' || trig === 'question')){
        if(text.indexOf(stack[1].t) < 0) text += ' ' + stack[1].t;
      }
    }
    return text;
  }

  function startSpar(opts){
    opts = opts || {};
    var sit = $('spSit').value.trim();
    if(!sit){ showToast('상황을 먼저 적어 주세요'); return; }
    spar.active = true;
    spar.situation = sit;
    spar.arch = opts.arch || sparSetupArch;
    spar.opening = $('spOpening').value.trim();
    spar.level = level;
    spar.topic = extractTopic(sit);
    spar.turns = [];
    spar.used = {};
    spar.ended = false;
    spar.saved = false;
    spar.startTemp = SPAR_INIT[level];
    spar.temp = spar.startTemp;
    spar.maxTurns = SPAR_MAXTURNS[level];
    spar.traits = opts.traits || newPortrait();
    $('spSetup').hidden = true;
    $('spChat').hidden = false;
    $('spLog').innerHTML = '';
    $('spReport').innerHTML = '';
    $('spInputCard').hidden = false;
    $('spInput').value = '';
    $('spInput').disabled = false;
    $('spSend').disabled = false;
    spAddSys('상황: ' + sit);
    var open = spar.opening || generateOpener(spar.arch, level);
    spar.firstOpp = open;
    spar.lastLine = open;
    spAddBubble('them', open);
    setSparPressure(open);
    renderSparHud(spar.temp);
    $('spHint').textContent = '1 / ' + spar.maxTurns;
    $('spCap').textContent = spCapText();
    window.scrollTo(0, 0);
  }
  function backToSparSetup(){
    spar.active = false;
    $('spChat').hidden = true;
    $('spSetup').hidden = false;
    $('spReport').innerHTML = '';
    window.scrollTo(0, 0);
  }
  function sendSpar(){
    if(!spar.active || spar.ended) return;
    var text = $('spInput').value.trim();
    if(!text){ showToast('대답을 적어 주세요'); return; }
    if(spar.turns.length >= spar.maxTurns){ finishSpar(); return; }
    var an = analyzeReply(text);
    var trig = classifyTrigger(text, an);
    var before = spar.temp;
    var after = clamp(before + sparTempDelta(trig, level), 5, 100);
    var reply = generateReply(spar.arch, trig, level, quoteOf(text));
    $('spInput').value = '';
    spAddMe(text, an);
    spAddBubble('them', reply);
    spar.lastLine = reply;
    spar.temp = after;
    spar.turns.push({ user: text, analysis: an, trigger: trig, before: before, after: after, opp: reply });
    renderSparHud(after);
    setSparPressure(reply);
    $('spHint').textContent = spar.turns.length < spar.maxTurns ? (spar.turns.length + 1) + ' / ' + spar.maxTurns : '마지막 턴';
    if(spar.turns.length >= spar.maxTurns){
      finishSpar();
    }else{
      try{ $('spInputCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }catch(e){}
    }
  }
  function tightenReply(text, an){
    var matches = findMatches(text);
    var draft = buildDraft(text, matches);
    var out = draft.changed ? draft.text : text;
    var whyBits = [];
    if(draft.changed) whyBits.push('단어만 바꿔 끼워 상대를 찌르는 표현을 걷어냈어요.');
    var ids = an.layers.map(function(g){ return g.layer.id; });
    if(ids.indexOf('overgen') >= 0){
      var o2 = out.replace(/맨날|항상|언제나|매번|늘/g, '요즘 자주');
      if(o2 !== out){ out = o2; whyBits.push('범위를 매번이 아니라 요즘으로 좁혔어요.'); }
    }
    if(ids.indexOf('mindread') >= 0 || ids.indexOf('youfocus') >= 0){
      var o3 = out.replace(/너는\s?|네가\s?|니가\s?/g, '나는 ');
      if(o3 !== out){ out = o3; whyBits.push('너 중심 주어를 나 중심으로 바꿨어요.'); }
    }
    out = out.replace(/미안하지만\s?|죄송하지만\s?|혹시\s?/g, '').trim();
    if(out === text){
      out = text.replace(/[.!?]\s*$/, '');
      if(an.boundary < 60){ out += '. 나는 이렇게 해 주면 좋겠어.'; whyBits.push('원하는 것을 한 문장으로 붙여 경계를 세웠어요.'); }
      else { out += ' 나는 이 말을 분명히 해 두고 싶어.'; whyBits.push('이미 조인 문장이라, 내 입장을 한 번 더 못 박는 말만 붙였어요.'); }
    }
    if(out === text) out = text + ' 나는 내 입장을 분명히 말해 두고 싶어.';
    if(!whyBits.length) whyBits.push((an.layers[0] ? an.layers[0].layer.label + ' 표현을 걷어내고 ' : '') + '요구를 내 문장으로 다시 세웠어요.');
    return { text: out, why: whyBits.join(' ') };
  }
  function workedList(t){
    var an = t.analysis, w = [];
    if(an.obsRatio >= 60) w.push('사실과 관찰로 말했어요.');
    if(an.boundary >= 60) w.push('원하는 것을 분명히 말했어요.');
    if(an.layers.length === 0 && an.rules.length === 0) w.push('왜곡 표현 없이 담백하게 말했어요.');
    if(t.trigger === 'question') w.push('질문으로 상대를 풀었어요.');
    if(!w.length) w.push('끝까지 말을 이어 갔어요.');
    return w.join(' ');
  }
  function inferSparTag(sit){
    var x = String(sit || '');
    if(/조별|조원|팀플|발표|과제/.test(x)) return '조별과제';
    if(/교수|회진|병원|실습|환자|간호/.test(x)) return '병원 실습';
    if(/타투|손님|리터치|잔디|작업/.test(x)) return '타투 일';
    if(/엄마|아빠|부모|가족|언니|오빠|형|동생/.test(x)) return '가족';
    if(/지인|친구|모임|애인|남친|여친/.test(x)) return '가까운 사이';
    return '기타 관계';
  }
  function promptHref(payload){
    return 'prompt:' + encodeURI(payload).replace(/#/g, '%23');
  }
  function sparPayload(){
    var lines = [];
    lines.push('[자유 연습 정밀 분석 요청]');
    lines.push('상황: ' + spar.situation);
    lines.push('상대 유형: ' + ((SPAR_ARCHS[spar.arch] || {}).name || spar.arch) + ', 난이도: ' + lvName(spar.level));
    lines.push('첫 상대: ' + spar.firstOpp);
    lines.push('최종 온도: ' + spar.temp + '°C (' + spar.startTemp + '°C에서 시작)');
    spar.turns.forEach(function(t, i){
      lines.push((i + 1) + '턴 상대: ' + t.opp);
      lines.push((i + 1) + '턴 나: ' + t.user + ' [자극도 ' + t.analysis.stim + '°C, 관찰 ' + t.analysis.obsRatio + '%, 경계 ' + t.analysis.boundary + ', 내 왜곡 ' + t.analysis.layers.length + '겹]');
    });
    lines.push('이 대화에서 내 대답의 왜곡, 경계, 더 나은 말투를 샅샅이 분석해 줘.');
    return lines.join('\n');
  }
  function renderSparReport(){
    var turns = spar.turns;
    var n = turns.length;
    var avgObs = Math.round(turns.reduce(function(a, t){ return a + t.analysis.obsRatio; }, 0) / n);
    var avgB = Math.round(turns.reduce(function(a, t){ return a + t.analysis.boundary; }, 0) / n);
    var avgStim = Math.round(turns.reduce(function(a, t){ return a + t.analysis.stim; }, 0) / n);
    var trigN = turns.reduce(function(a, t){ return a + t.analysis.layers.length; }, 0);
    var temps = [spar.startTemp].concat(turns.map(function(t){ return t.after; }));
    var traj = temps.map(function(v, i){
      var lbl = i === 0 ? '처음' : (i + '턴');
      return '<div class="traj-col"><span class="traj-val">' + v + '</span><span class="traj-bar"><i style="height:' + clamp(v, 4, 100) + '%"></i></span><span class="traj-lbl">' + lbl + '</span></div>';
    }).join('');
    var turnHtml = turns.map(function(t, i){
      var an = t.analysis;
      var d = t.after - t.before;
      var dTxt = (d > 0 ? '+' : d < 0 ? '\u2212' : '') + Math.abs(d) + '°C';
      var chips = '<span class="tchip">자극도 ' + an.stim + '°C</span>' +
        '<span class="tchip">관찰 ' + an.obsRatio + '%</span><span class="tchip">판단 ' + an.judgeRatio + '%</span>' +
        '<span class="tchip">경계 ' + an.boundary + '</span><span class="tchip">내 왜곡 ' + an.layers.length + '겹</span>';
      var pressed = '';
      if(an.layers.length){
        pressed = an.layers.slice(0, 2).map(function(g){ return '\u2018' + esc(g.hits[0] || '') + '\u2019 (' + esc(g.layer.label) + ')'; }).join(', ') + ': ' + esc(an.layers[0].layer.note);
      }else if(an.rules.length){
        pressed = an.rules.slice(0, 2).map(function(r){ return '\u2018' + esc(r.hit) + '\u2019 (' + esc(r.rule.label) + ')'; }).join(', ') + ': ' + esc(an.rules[0].rule.hint);
      }else{
        pressed = '눌린 표현이 없어요. 상대가 걸고넘어질 자극어를 쓰지 않았어요.';
      }
      var alt = tightenReply(t.user, an);
      return '<div class="turn-item">' +
        '<div class="turn-head"><span>' + (i + 1) + '턴</span><span>상대 ' + t.before + '°C \u2192 ' + t.after + '°C, ' + dTxt + '</span></div>' +
        '<p class="turn-me">\u201C' + esc(t.user) + '\u201D</p>' +
        '<div class="turn-chips">' + chips + '</div>' +
        '<p class="turn-kv"><b>잘한 점</b>' + esc(workedList(t)) + '</p>' +
        '<p class="turn-kv"><b>눌린 지점</b>' + pressed + '</p>' +
        '<div class="turn-alt"><b>더 조인 한 줄</b><p>' + esc(alt.text) + '</p><p class="alt-why">' + esc(alt.why) + '</p></div>' +
      '</div>';
    }).join('');
    var cnt = {};
    turns.forEach(function(t){ t.analysis.layers.forEach(function(g){ cnt[g.layer.label] = (cnt[g.layer.label] || 0) + 1; }); });
    var topLabel = Object.keys(cnt).sort(function(a, b){ return cnt[b] - cnt[a]; })[0];
    var take = '최종 온도 ' + spar.temp + '°C. ' + (spar.temp <= 35 ? '상대가 풀렸어요. 이 결을 유지하면 돼요.' : spar.temp <= 60 ? '대화는 이어졌지만 아직 긴장이 남았어요.' : '상대가 방어로 굳었어요. 다음엔 사실과 요청을 한 문장씩 나눠 보세요.');
    if(topLabel) take += ' 가장 자주 눌린 표현은 ' + topLabel + ' (' + cnt[topLabel] + '회)예요.';
    var html = '<div class="card rep">' +
      '<div class="rep-top"><h2 class="rep-title">종합 분석 리포트</h2><span class="rep-sub">' + esc((SPAR_ARCHS[spar.arch] || {}).name || spar.arch) + ', ' + esc(lvName(spar.level)) + ', ' + n + '턴</span></div>' +
      '<p class="rep-sub">' + esc(spar.situation) + '</p>' +
      '<div class="traj">' + traj + '</div>' +
      '<div class="face-pair">' +
        '<div class="fp"><span class="sp-face">' + faceSVG(spar.traits, spar.startTemp, 48) + '</span><span class="fp-t">' + spar.startTemp + '°C</span><span>처음</span></div>' +
        '<span class="fp-arrow">\u2192</span>' +
        '<div class="fp"><span class="sp-face">' + faceSVG(spar.traits, spar.temp, 48) + '</span><span class="fp-t">' + spar.temp + '°C</span><span>마지막</span></div>' +
      '</div>' +
      '<div class="rep-mets">' +
        '<div class="rep-met"><b>' + avgObs + '%</b><span>관찰, 사실 표현 비율</span></div>' +
        '<div class="rep-met"><b>' + avgB + '</b><span>경계선 명확도</span></div>' +
        '<div class="rep-met"><b>' + trigN + '회</b><span>방어, 공격 트리거</span></div>' +
        '<div class="rep-met"><b>' + avgStim + '°C</b><span>평균 문장 자극도</span></div>' +
      '</div>' +
      '<div class="turn-list">' + turnHtml + '</div>' +
      '<div class="rep-take"><b>한 줄 정리</b>' + esc(take) + '</div>' +
      '<div class="rep-btns">' +
        '<button type="button" class="btn primary" id="spSaveLog">복습함에 저장하기</button>' +
        '<a class="prompt-link" id="spPrompt" href="' + esc(promptHref(sparPayload())) + '">채팅으로 정밀 분석받기 \u2192</a>' +
        '<div class="rep-btns-2"><button type="button" class="btn ghost" id="spAgain">같은 상황 다시 연습하기</button><button type="button" class="btn ghost" id="spNewOpp">새 상대 뽑기</button></div>' +
      '</div>' +
    '</div>';
    $('spReport').innerHTML = html;
  }
  function finishSpar(){
    if(!spar.active) return;
    if(!spar.turns.length){ showToast('한 번 이상 대답한 뒤에 분석을 볼 수 있어요'); return; }
    if(spar.ended && $('spReport').innerHTML.trim()) return;
    spar.ended = true;
    $('spInputCard').hidden = true;
    renderSparReport();
    try{ $('spReport').scrollIntoView({ behavior: 'smooth', block: 'start' }); }catch(e){}
  }
  function saveSparLog(){
    if(spar.saved) return;
    var turns = spar.turns;
    var n = turns.length;
    if(!n) return;
    var avgObs = Math.round(turns.reduce(function(a, t){ return a + t.analysis.obsRatio; }, 0) / n);
    var avgB = Math.round(turns.reduce(function(a, t){ return a + t.analysis.boundary; }, 0) / n);
    var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var entry = {
      id: id, at: Date.now(), kind: 'spar', tag: inferSparTag(spar.situation),
      title: spar.situation, line: turns.map(function(t){ return t.user; }).join('\n'),
      point: '최종 ' + spar.temp + '°C, 관찰 ' + avgObs + '%, 경계 ' + avgB,
      result: '최종 ' + spar.temp + '°C, ' + n + '턴', sourceId: 'spar', tone: '', reviewedAt: 0,
      spar: { situation: spar.situation, arch: spar.arch, level: spar.level, opening: spar.opening }
    };
    if(!store.set('log.' + id, JSON.stringify(entry))){ showToast('저장하지 못했어요'); return; }
    spar.saved = true;
    var b = $('spSaveLog');
    if(b){ b.textContent = '복습함에 저장했어요'; b.disabled = true; }
    renderArchive();
    showToast('복습함에 저장했어요');
  }

  /* ══════════════ 이벤트 연결 ══════════════ */
  function bind(){
    // 탭
    document.querySelectorAll('.tab').forEach(function(btn){
      btn.addEventListener('click', function(){ showTab(btn.dataset.tab); });
    });

    // 난이도 버튼(머리말, 자유 연습 설정 공용)
    document.addEventListener('click', function(e){
      var lb = e.target.closest ? e.target.closest('.lvl-btn') : null;
      if(!lb) return;
      setLevel(parseInt(lb.dataset.level, 10));
    });

    // 왜곡 도감
    if($('guideCats')){
      $('guideCats').addEventListener('click', function(e){
        var chip = e.target.closest('.chip');
        if(!chip) return;
        guideCat = chip.dataset.gcat;
        renderGuideCats();
        renderGuideList();
      });
    }
    if($('guideSearch')){
      $('guideSearch').addEventListener('input', function(){
        guideQuery = $('guideSearch').value;
        renderGuideList();
      });
    }

    // 자유 연습
    if($('pane-play')){
      $('pane-play').addEventListener('click', function(e){
        var pb = e.target.closest('[data-preset]');
        if(pb){
          var pr = SPAR_PRESETS.filter(function(x){ return x.id === pb.dataset.preset; })[0];
          if(pr){
            $('spSit').value = pr.situation;
            sparSetupArch = pr.arch;
            renderSparPresets(pr.id);
            renderSparArchs();
          }
          return;
        }
        var ab = e.target.closest('.arch-btn');
        if(ab){ sparSetupArch = ab.dataset.arch; renderSparArchs(); return; }
        if(e.target.closest('#spStart')){ startSpar(); return; }
        if(e.target.closest('#spBack')){ backToSparSetup(); return; }
        if(e.target.closest('#spSend')){ sendSpar(); return; }
        if(e.target.closest('#spFinish')){ finishSpar(); return; }
        if(e.target.closest('#spSaveLog')){ saveSparLog(); return; }
        if(e.target.closest('#spAgain')){ startSpar({ arch: spar.arch, traits: spar.traits }); return; }
        if(e.target.closest('#spNewOpp')){
          var others = SPAR_ARCH_LIST.map(function(a){ return a.id; }).filter(function(x){ return x !== spar.arch; });
          var na = others[Math.floor(Math.random() * others.length)] || 'attack';
          sparSetupArch = na;
          renderSparArchs();
          startSpar({ arch: na });
          return;
        }
      });
    }

    // 실전 번역: 상단 seg
    $('segCard').addEventListener('click', function(){ showCardMode(true); });
    $('segQuiz').addEventListener('click', function(){ showCardMode(false); });

    // 태그 칩
    $('tagChips').addEventListener('click', function(e){
      var chip = e.target.closest('.chip');
      if(!chip) return;
      tag = chip.dataset.tag;
      pickedTone = null;
      renderChips();
      drawCard();
    });

    // 카드 덱
    $('deck').addEventListener('click', function(e){
      var toneBtn = e.target.closest('.tone-btn');
      if(toneBtn){ pickedTone = toneBtn.dataset.tone; renderDeck(); return; }
      if(e.target.closest('#drawBtn')){ drawCard(); return; }
      if(e.target.closest('#prevBtn')){ deckIndex--; pickedTone = null; renderDeck(); return; }
      if(e.target.closest('#nextBtn')){ deckIndex++; pickedTone = null; renderDeck(); return; }
      if(e.target.closest('#layerToggle')){
        var lbtn = $('layerToggle'), lpanel = $('layerPanel');
        if(lbtn && lpanel){
          var lopen = toggleLayerPanel(lbtn, lpanel);
          layerOpenId = lopen ? (filteredCards()[deckIndex] || {}).id || null : null;
        }
        return;
      }
      if(e.target.closest('#recCardBtn')){ openCardRecord(); return; }
      if(e.target.closest('#favBtn')){ toggleFav(); return; }
    });

    // 담아 둔 문장
    $('favList').addEventListener('click', function(e){
      var b = e.target.closest('[data-fav-del]');
      if(!b) return;
      store.del(b.dataset.favDel);
      renderFavs();
      renderDeck();
    });

    // 한 줄 연습
    $('quiz').addEventListener('click', function(e){
      if(e.target.closest('#quizLayerToggle')){
        var qbtn = $('quizLayerToggle'), qpanel = $('quizLayerPanel');
        if(qbtn && qpanel) quiz.layerOpen = toggleLayerPanel(qbtn, qpanel);
        return;
      }
      var opt = e.target.closest('.opt');
      if(opt && !quiz.answered && !opt.disabled){
        quiz.chosen = opt.dataset.key;
        quiz.answered = true;
        var ok = (quiz.chosen === quiz.correct);
        var streak = parseInt(store.get('quiz.streak') || '0', 10) || 0;
        var best = parseInt(store.get('quiz.best') || '0', 10) || 0;
        streak = ok ? streak + 1 : 0;
        if(streak > best) best = streak;
        store.set('quiz.streak', String(streak));
        store.set('quiz.best', String(best));
        renderQuiz();
        return;
      }
      if(e.target.closest('#recQuizBtn')){ openQuizRecord(); return; }
      if(e.target.closest('#nextQuizBtn')) newQuiz();
    });

    // 롤플레이: 목록 → 시작
    $('scenarioList').addEventListener('click', function(e){
      var card = e.target.closest('.scard');
      if(card) openScenario(card.dataset.sc);
    });
    $('rollChips').addEventListener('click', function(e){
      var chip = e.target.closest('.chip');
      if(!chip) return;
      if(scTag === chip.dataset.sctag) return;
      scTag = chip.dataset.sctag;
      renderRollChips();
      renderScenarioList();
    });
    $('rollPick').addEventListener('click', drawScenario);
    $('rollBack').addEventListener('click', backToList);

    // 롤플레이: 답 고르기
    $('choices').addEventListener('click', function(e){
      var btn = e.target.closest('.choice');
      if(!btn || rp.busy || !rp.sc) return;
      var i = parseInt(btn.dataset.i, 10);
      var turn = rp.sc.turns[rp.turn];
      var choice = turn.choices[i];
      if(!choice) return;
      rp.busy = true;
      rp.picked = rp.picked || [];
      rp.picked.push(choice.text);
      $('choices').innerHTML = '';
      addBubble('me', choice.text);
      var before = rp.temp;
      var scaled = rpDelta(choice);
      var after = clamp(before + scaled, 0, 100);
      rp.temp = after;
      window.setTimeout(function(){
        if(!rp.sc) return;
        addBubble('them', choice.react);
        setThermo(after, true);
        var diff = after - before;
        var dir = diff > 0 ? 'up' : (diff < 0 ? 'down' : 'flat');
        var badge = $('deltaBadge');
        badge.className = 'delta-badge ' + dir;
        badge.textContent = (diff > 0 ? '+' : diff < 0 ? '\u2212' : '') + Math.abs(diff) + '\u00B0C';
        void badge.offsetWidth;
        badge.classList.add('show');
        $('fbDelta').className = 'fb-delta ' + dir;
        $('fbDelta').textContent = diff > 0 ? ('온도가 ' + diff + '\u00B0C 올랐어요')
          : (diff < 0 ? ('온도가 ' + Math.abs(diff) + '\u00B0C 내려갔어요') : '온도가 그대로예요');
        $('fbWhy').textContent = choice.fb;
        $('fbNext').textContent = (rp.turn < rp.sc.turns.length - 1) ? '다음 장면 \u2192' : '결과 보기';
        $('turnFb').hidden = false;
        $('turnFb').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 420);
    });

    // 롤플레이: 다음 장면 / 결과
    $('fbNext').addEventListener('click', function(){
      if(!rp.sc) return;
      $('turnFb').hidden = true;
      if(rp.turn < rp.sc.turns.length - 1){
        rp.turn++;
        var nextLine = rp.sc.turns[rp.turn].lines[rpBand(rp.temp)];
        rp.lastLine = nextLine;
        addBubble('them', nextLine);
        updateRollPressure(nextLine);
        renderChoices();
        rp.busy = false;
        $('choices').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }else{
        finishScenario();
      }
    });

    // 롤플레이: 엔딩 버튼
    $('endCard').addEventListener('click', function(e){
      if(e.target.closest('#endAgain')) openScenario(rp.sc.id);
      else if(e.target.closest('#endList')) backToList();
      else if(e.target.closest('#endRecord')) openRollRecord();
    });

    // 탐지기
    $('scanInput').addEventListener('input', function(){ saveDraft(); runScan(false); });
    $('scanBtn').addEventListener('click', function(){ runScan(true); });
    $('clearBtn').addEventListener('click', function(){
      $('scanInput').value = '';
      scanPortrait = null;
      saveDraft();
      $('scanOut').innerHTML = '';
      $('scanInput').focus();
    });
    $('scanOut').addEventListener('click', function(e){
      if(!e.target.closest('#saveNoteBtn')) return;
      var text = $('scanInput').value.trim();
      if(!text) return;
      var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      store.set('note.' + id, JSON.stringify({ text: text, at: Date.now() }));
      renderNotes();
      var btn = $('saveNoteBtn');
      if(btn){ btn.textContent = '저장했어요'; btn.disabled = true; }
    });
    $('noteList').addEventListener('click', function(e){
      var del = e.target.closest('[data-note-del]');
      if(del){ store.del(del.dataset.noteDel); renderNotes(); return; }
      var load = e.target.closest('[data-note-load]');
      if(load){
        var o = readJSON(load.dataset.noteLoad);
        if(o && typeof o.text === 'string'){
          $('scanInput').value = o.text;
          saveDraft();
          runScan(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    });

    // 복습함
    $('archPick').addEventListener('click', pickReview);
    $('archManual').addEventListener('click', openManualRecord);
    $('archFilter').addEventListener('click', function(e){
      var b = e.target.closest('button[data-mode]');
      if(!b) return;
      archMode = b.dataset.mode;
      renderArchive();
    });
    $('archTags').addEventListener('click', function(e){
      var chip = e.target.closest('.chip');
      if(!chip) return;
      archTag = chip.dataset.archtag;
      renderArchive();
    });
    $('pane-archive').addEventListener('click', function(e){
      var b = e.target.closest('[data-act]');
      if(!b) return;
      var act = b.dataset.act;
      if(act === 'done') toggleReviewed(b.dataset.id);
      else if(act === 'del') tapDelete(b.dataset.id);
      else if(act === 'again') practiceAgain(b.dataset.id);
      else if(act === 'closePick'){ pickedLogId = ''; renderArchive(); }
    });

    // 연습 기록 시트
    $('recSave').addEventListener('click', saveRecord);
    Array.prototype.forEach.call(document.querySelectorAll('#recSheet [data-rec-close]'), function(el){
      el.addEventListener('click', closeRecord);
    });
    document.addEventListener('keydown', function(e){
      if(e.key === 'Escape' && !$('recSheet').hidden) closeRecord();
    });
  }

  /* ══════════════ 시작 ══════════════ */
  initTheme();
  loadLevel();
  renderLevel();
  renderGuide();
  renderSparPresets();
  renderSparArchs();
  renderChips();
  drawCard();
  renderFavs();
  newQuiz();
  renderRollChips();
  renderScenarioList();
  renderNotes();
  renderArchive();
  bind();

  var savedTab = 'translate';
  try{ savedTab = sessionStorage.getItem('ui.tab') || 'translate'; }catch(e){}
  showTab(savedTab);

  var draft = '';
  try{ draft = sessionStorage.getItem('scan.draft') || ''; }catch(e){}
  if(draft){ $('scanInput').value = draft; runScan(true); }
})();
