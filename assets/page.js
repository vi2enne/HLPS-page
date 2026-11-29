(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const btn = $('#theme'), modes = ['auto', 'light', 'dark'];
  let mode = 'auto';
  try { mode = localStorage.getItem('hlps-theme') || 'auto'; } catch (e) {  }
  function applyTheme() {
    if (mode === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', mode);
    btn.textContent = mode[0].toUpperCase() + mode.slice(1);
    window.dispatchEvent(new Event('hlps-theme'));
  }
  btn.addEventListener('click', () => {
    mode = modes[(modes.indexOf(mode) + 1) % modes.length];
    try { localStorage.setItem('hlps-theme', mode); } catch (e) {  }
    applyTheme();
  });
  applyTheme();
  const links = $$('#nav a[href^="#"]').filter(a => a.getAttribute('href') !== '#top');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
    }), { rootMargin: '-45% 0px -50% 0px' });
    $$('main section').forEach(s => io.observe(s));
  }
  function openTab(name) {
    $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    $$('.panel').forEach(p => p.classList.toggle('on', p.dataset.panel === name));
    window.dispatchEvent(new CustomEvent('hlps-tab', { detail: name }));
  }
  $$('.tabs button').forEach(b => b.addEventListener('click', () => openTab(b.dataset.tab)));
  $$('[data-open-tab]').forEach(a => a.addEventListener('click', () => openTab(a.dataset.openTab)));
  const vid = $('#vid'), box = $('#chapters');
  const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  (window.VIDEO_CHAPTERS || []).forEach(c => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = c.title + '<span class="t">' + fmt(c.t) + '</span>';
    b.addEventListener('click', () => { vid.currentTime = c.t; vid.play().catch(() => {}); });
    box.appendChild(b);
  });
})();
