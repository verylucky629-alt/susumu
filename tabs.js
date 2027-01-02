(function () {
  'use strict';

  var K_TAB = 'susumu.tab.v1';
  var TAB_NAMES = ['focus', 'speech', 'health', 'conflict', 'calm'];
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var panes = {
    focus: document.getElementById('paneFocus'),
    speech: document.getElementById('paneSpeech'),
    health: document.getElementById('paneHealth'),
    conflict: document.getElementById('paneConflict'),
    calm: document.getElementById('paneCalm')
  };
  var calmLoaded = false;

  /* 차분한 대화 연습실(iframe)은 탭을 처음 열 때 그때 불러와요. */
  function loadCalm() {
    if (calmLoaded) return;
    var frame = document.getElementById('calmFrame');
    if (!frame) return;
    var src = frame.getAttribute('data-src');
    if (!src) return;
    calmLoaded = true;
    frame.setAttribute('src', src);
  }

  function show(name, opts) {
    if (!panes[name]) name = 'focus';
    tabs.forEach(function (t) {
      var on = t.dataset.tab === name;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Object.keys(panes).forEach(function (k) {
      if (panes[k]) panes[k].hidden = k !== name;
    });
    if (name === 'calm') loadCalm();
    try { localStorage.setItem(K_TAB, JSON.stringify(name)); } catch (e) {}
    if (opts && opts.scroll) window.scrollTo({ top: 0, behavior: 'auto' });
    if (name === 'focus') document.title = '스스무';
  }

  tabs.forEach(function (t) {
    t.addEventListener('click', function () { show(t.dataset.tab, { scroll: true }); });
  });

  var initial = 'focus';
  var hash = (location.hash || '').replace('#', '');
  if (TAB_NAMES.indexOf(hash) >= 0 && hash !== 'focus') initial = hash;
  else {
    try {
      var saved = JSON.parse(localStorage.getItem(K_TAB) || '"focus"');
      if (TAB_NAMES.indexOf(saved) >= 0 && saved !== 'focus') initial = saved;
    } catch (e) {}
  }
  show(initial);

  window.SusumuTabs = { show: show };
})();
