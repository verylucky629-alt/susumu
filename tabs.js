(function () {
  'use strict';

  var K_TAB = 'susumu.tab.v1';
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var panes = {
    focus: document.getElementById('paneFocus'),
    speech: document.getElementById('paneSpeech'),
    health: document.getElementById('paneHealth'),
    conflict: document.getElementById('paneConflict')
  };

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
    try { localStorage.setItem(K_TAB, JSON.stringify(name)); } catch (e) {}
    if (opts && opts.scroll) window.scrollTo({ top: 0, behavior: 'auto' });
    if (name === 'focus') document.title = '스스무';
  }

  tabs.forEach(function (t) {
    t.addEventListener('click', function () { show(t.dataset.tab, { scroll: true }); });
  });

  var initial = 'focus';
  var hash = (location.hash || '').replace('#', '');
  if (hash === 'speech' || hash === 'health' || hash === 'conflict') initial = hash;
  else {
    try {
      var saved = JSON.parse(localStorage.getItem(K_TAB) || '"focus"');
      if (saved === 'speech' || saved === 'health' || saved === 'conflict') initial = saved;
    } catch (e) {}
  }
  show(initial);

  window.SusumuTabs = { show: show };
})();
