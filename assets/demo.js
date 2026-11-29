(function () {
  'use strict';
  const H = window.HLPS;
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const col = () => ({ ink: css('--ink'), ink2: css('--ink2'), muted: css('--muted'), line: css('--line'), card: css('--card'), card2: css('--card2'),
    hi: css('--hi'), lo: css('--lo'), z: css('--z'), zm: css('--z-m'), zt: css('--z-t'), g: css('--g'), f: css('--f'), wall: css('--wall') });
  const alpha = (hex, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return hex; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
  const fmt = (v, d = 2) => (Math.abs(v) < 1e-3 && v !== 0 ? v.toExponential(1) : v.toFixed(d));
  function setup(cv, aspect) {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = Math.round(w * aspect);
    cv.style.height = h + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function slider(id, label, min, max, step, value, unit) {
    return `<label>${label}<output id="${id}-o"></output><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" data-unit="${unit || ''}"></label>`;
  }
  const $ = (root, s) => root.querySelector(s);
  const panels = {};
  function registerPanel(name, draw) { panels[name] = draw; }
  const visible = name => { const p = document.getElementById('panel-' + name); return p && p.classList.contains('on') && p.clientWidth > 0; };
  function redrawAll() { Object.keys(panels).forEach(n => { if (visible(n)) panels[n](); }); }
  window.addEventListener('hlps-tab', redrawAll);
  window.addEventListener('hlps-theme', redrawAll);
  window.addEventListener('resize', redrawAll);
  function dot(ctx, x, y, r, fill, stroke, lw) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); } }
  function star(ctx, x, y, r, fill, stroke) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function numMark(ctx, x, y, n, color) { ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.stroke(); ctx.font = '800 11px -apple-system, sans-serif'; ctx.fillStyle = '#1b2330'; ctx.textAlign = 'center'; ctx.fillText(String(n), x, y + 4); ctx.textAlign = 'left'; }
  function cap(el, e) { try { el.setPointerCapture(e.pointerId); } catch (_) {  } }
  function arrow(ctx, x0, y0, x1, y1, color, w) {
    const a = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 4) return;
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = w || 3; ctx.lineCap = 'round';
    const hs = Math.min(11, L * 0.5), bx = x1 - Math.cos(a) * hs, by = y1 - Math.sin(a) * hs;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(bx, by); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(bx - Math.sin(a) * hs * 0.55, by + Math.cos(a) * hs * 0.55); ctx.lineTo(bx + Math.sin(a) * hs * 0.55, by - Math.cos(a) * hs * 0.55); ctx.closePath(); ctx.fill();
  }
  (function () {
    const root = document.getElementById('panel-gp');
    root.innerHTML = `
      <p class="intro"><b>A distribution over mappings.</b> Each dot is the intermediate vector <i>f</i> that the encoder assigns to a state (one latent coordinate, states on a 1-D slice). The green curve is the GP posterior mean, the subgoal representation <i>z</i>; the band is its uncertainty. Drag a dot, click empty space to add a state, double-click a dot to remove it.</p>
      <div class="stage"><div><canvas class="cv" id="gp-cv"></canvas>
        <div class="legend"><span><i style="background:var(--f)"></i>intermediate vector f</span><span><i class="ln" style="background:var(--z)"></i>posterior mean z</span><span><i class="ln" style="background:var(--z-m)"></i>±2σ band</span><span><i class="ln" style="background:var(--z);opacity:.4"></i>possible representation functions</span><span><i class="ln" style="background:var(--lo)"></i>deterministic mapping (follows f)</span></div></div>
      <div class="controls">
        ${slider('gp-ell', 'length-scale ℓ', -1.2, 1.4, 0.01, 0.4)}
        ${slider('gp-gam', 'magnitude γ²', -2, 1.5, 0.01, 0)}
        ${slider('gp-sig', 'noise variance σ²', -4.5, 0, 0.01, -2.3)}
        <label class="chk"><input type="checkbox" id="gp-post" checked> posterior draws</label>
        <label class="chk"><input type="checkbox" id="gp-prior"> prior draws</label>
        <label class="chk"><input type="checkbox" id="gp-det"> deterministic mapping</label>
        <div class="row"><button type="button" id="gp-draw">Draw again</button><button type="button" id="gp-reset">Reset</button><button type="button" id="gp-clear">Clear</button></div>
        <div class="readout" id="gp-read">Move the pointer over the plot.</div>
      </div></div>`;
    const cv = $(root, '#gp-cv'), X0 = 0, X1 = 10, Y0 = -3, Y1 = 3;
    const def = [[0.8, 0.9], [1.9, 1.3], [3.0, 0.2], [4.1, -0.9], [5.6, -0.6], [6.7, 0.6], [8.3, 1.4], [9.3, 0.8]];
    let pts = def.map(p => p.slice()), seed = 3, hover = null, drag = -1, M;
    const hyp = () => ({ ell: Math.exp(+$(root, '#gp-ell').value), gamma2: Math.exp(+$(root, '#gp-gam').value), sigma2: Math.exp(+$(root, '#gp-sig').value) });
    function eps(n, k) { const r = H.mulberry32(seed * 977 + k); return Array.from({ length: n }, () => H.gauss(r)); }
    function sx(x) { return M.l + (x - X0) / (X1 - X0) * (M.w - M.l - M.r); }
    function sy(y) { return M.t + (Y1 - y) / (Y1 - Y0) * (M.h - M.t - M.b); }
    function ix(px) { return X0 + (px - M.l) / (M.w - M.l - M.r) * (X1 - X0); }
    function iy(py) { return Y1 - (py - M.t) / (M.h - M.t - M.b) * (Y1 - Y0); }
    function draw() {
      const c = col(), S = setup(cv, 0.58), ctx = S.ctx;
      M = { l: 42, r: 12, t: 12, b: 40, w: S.w, h: S.h };
      const h = hyp();
      ['gp-ell', 'gp-gam', 'gp-sig'].forEach(id => { $(root, '#' + id + '-o').textContent = fmt(Math.exp(+$(root, '#' + id).value), 2); });
      ctx.clearRect(0, 0, S.w, S.h);
      ctx.font = '12px ui-monospace, Menlo, monospace'; ctx.fillStyle = c.muted; ctx.strokeStyle = c.line; ctx.lineWidth = 1;
      [-2, 0, 2].forEach(v => { ctx.beginPath(); ctx.moveTo(M.l, sy(v)); ctx.lineTo(S.w - M.r, sy(v)); ctx.stroke(); ctx.fillText(v, 14, sy(v) + 4); });
      [0, 2, 4, 6, 8, 10].forEach(v => { ctx.fillText(v, sx(v) - 4, S.h - 22); });
      ctx.fillText('state (1-D slice)', S.w / 2 - 50, S.h - 5); ctx.save(); ctx.translate(11, S.h / 2 + 30); ctx.rotate(-Math.PI / 2); ctx.fillText('latent coordinate', 0, 0); ctx.restore();
      const xq = Array.from({ length: 90 }, (_, i) => X0 + (X1 - X0) * i / 89);
      const sorted = pts.slice().sort((a, b) => a[0] - b[0]);
      let mean, vr, cov;
      if (sorted.length) {
        const fit = H.gpFit(sorted.map(p => p[0]), h), pr = H.gpPredict(fit, sorted.map(p => p[1]), xq);
        mean = pr.mean; vr = pr.variance; cov = $(root, '#gp-post').checked ? H.gpCov(fit, xq) : null;
      } else { mean = xq.map(() => 0); vr = xq.map(() => h.gamma2); cov = $(root, '#gp-post').checked ? H.priorCov(xq, h) : null; }
      const clampY = y => Math.max(M.t - 40, Math.min(S.h, y));
      ctx.fillStyle = alpha(c.z, 0.16); ctx.beginPath();
      xq.forEach((x, i) => { const y = sy(mean[i] + 2 * Math.sqrt(vr[i])); i ? ctx.lineTo(sx(x), clampY(y)) : ctx.moveTo(sx(x), clampY(y)); });
      for (let i = xq.length - 1; i >= 0; i--) ctx.lineTo(sx(xq[i]), clampY(sy(mean[i] - 2 * Math.sqrt(vr[i]))));
      ctx.closePath(); ctx.fill();
      const line = (ys, color, w, dash) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); ys.forEach((y, i) => i ? ctx.lineTo(sx(xq[i]), clampY(sy(y))) : ctx.moveTo(sx(xq[i]), clampY(sy(y)))); ctx.stroke(); ctx.setLineDash([]); };
      if ($(root, '#gp-prior').checked) { const pc = H.priorCov(xq, h); for (let k = 0; k < 4; k++) line(H.sampleEps(xq.map(() => 0), pc, eps(xq.length, 50 + k), 1e-6), alpha(c.muted, 0.5), 1.4); }
      if (cov) for (let k = 0; k < 6; k++) line(H.sampleEps(mean, cov, eps(xq.length, k), 1e-7), alpha(c.z, 0.38), 1.4);
      if ($(root, '#gp-det').checked && sorted.length > 1) { ctx.strokeStyle = c.lo; ctx.lineWidth = 2.4; ctx.setLineDash([7, 5]); ctx.beginPath(); sorted.forEach((p, i) => i ? ctx.lineTo(sx(p[0]), sy(p[1])) : ctx.moveTo(sx(p[0]), sy(p[1]))); ctx.stroke(); ctx.setLineDash([]); }
      line(mean, c.z, 3.4);
      pts.forEach((p, i) => { ctx.fillStyle = c.f; ctx.strokeStyle = c.card; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx(p[0]), sy(p[1]), i === drag ? 8 : 6.5, 0, 7); ctx.fill(); ctx.stroke(); });
      if (hover != null) {
        const i = Math.round((hover - X0) / (X1 - X0) * 89), x = xq[Math.max(0, Math.min(89, i))], k = Math.max(0, Math.min(89, i));
        ctx.strokeStyle = alpha(c.ink, 0.3); ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(sx(x), M.t); ctx.lineTo(sx(x), S.h - M.b); ctx.stroke(); ctx.setLineDash([]);
        const nd = pts.length ? Math.min(...pts.map(p => Math.abs(p[0] - x))) : Infinity;
        $(root, '#gp-read').innerHTML = `state <b>${x.toFixed(2)}</b><br>z (posterior mean) <b>${mean[k].toFixed(2)}</b><br>uncertainty ±2σ <b>${(2 * Math.sqrt(vr[k])).toFixed(2)}</b><br>distance to nearest state <b>${nd === Infinity ? '–' : nd.toFixed(2)}</b>`;
      }
    }
    registerPanel('gp', draw);
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const hit = (px, py) => pts.findIndex(p => Math.hypot(sx(p[0]) - px, sy(p[1]) - py) < 12);
    cv.addEventListener('pointerdown', e => {
      const [px, py] = pos(e), i = hit(px, py);
      if (i >= 0) { drag = i; cap(cv, e); }
      else if (px > M.l && px < M.w - M.r && py > M.t && py < M.h - M.b && pts.length < 30) { pts.push([ix(px), iy(py)]); drag = pts.length - 1; cap(cv, e); }
      draw();
    });
    cv.addEventListener('pointermove', e => {
      const [px, py] = pos(e); hover = ix(px);
      if (drag >= 0) pts[drag] = [Math.max(X0, Math.min(X1, ix(px))), Math.max(Y0, Math.min(Y1, iy(py)))];
      draw();
    });
    cv.addEventListener('pointerup', () => { drag = -1; draw(); });
    cv.addEventListener('dblclick', e => { const [px, py] = pos(e), i = hit(px, py); if (i >= 0) { pts.splice(i, 1); draw(); } });
    root.querySelectorAll('input').forEach(i => i.addEventListener('input', draw));
    $(root, '#gp-draw').onclick = () => { seed++; draw(); };
    $(root, '#gp-reset').onclick = () => { pts = def.map(p => p.slice()); draw(); };
    $(root, '#gp-clear').onclick = () => { pts = []; draw(); };
  })();
  function synthWalk(n) {
    const r = H.mulberry32(11); let x = 0, y = 0, vx = 0.3, vy = 0.1, ph = 0; const obs = [], f = [], tr = [];
    for (let i = 0; i < n; i++) {
      vx = 0.85 * vx + 0.12 * H.gauss(r) + 0.02; vy = 0.85 * vy + 0.12 * H.gauss(r) + 0.03; x += vx; y += vy; ph += 2 * Math.hypot(vx, vy);
      const nx = x + 0.1 * H.gauss(r), ny = y + 0.1 * H.gauss(r);
      obs.push([nx, ny, vx, vy, Math.cos(ph), Math.sin(ph)]); tr.push([x, y]); f.push([nx * 0.6 + 0.25 * H.gauss(r), ny * 0.6 + 0.25 * H.gauss(r)]);
    }
    return { obs, f, true: tr, synthetic: true };
  }
  (function () {
    const root = document.getElementById('panel-kal');
    const R = window.AGENT, walks = R && R.rollouts && R.rollouts.length ? R.rollouts : null;
    root.innerHTML = `
      <p class="intro"><b>Constant-cost inference with a memory.</b> ${walks ? 'A rollout of the trained agent (noisy observations, the same agent as in panel 1).' : 'A synthetic noisy walk (real rollouts are not loaded).'} Blue dots are encoder outputs <i>f</i>; green is the filtered subgoal representation <i>z</i> after each step, with its 2σ circle. The bars show how much every earlier step still contributes to the current <i>z</i>: the adaptive memory. Move the step slider and the hyperparameters.</p>
      <div class="stage wide"><div><canvas class="cv" id="kal-a"></canvas><div class="legend"><span><i style="background:var(--f)"></i>f at each step</span><span><i class="ln" style="background:var(--z)"></i>filtered z</span><span><i style="background:var(--g)"></i>current z, ±2σ</span></div></div>
      <div><canvas class="cv" id="kal-b"></canvas><div class="legend"><span><i style="background:var(--z)"></i>weight of step j in the current z</span><span><i style="background:var(--g)"></i>current step</span></div></div></div>
      <div class="controls" style="margin-top:12px;display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px 22px">
        ${slider('kal-t', 'step i', 1, 60, 1, 30)}${slider('kal-ell', 'length-scale ℓ', -1.2, 1.4, 0.01, 0.4)}${slider('kal-sig', 'noise variance σ²', -4.5, 1.5, 0.01, -0.7)}${slider('kal-gam', 'magnitude γ²', -2, 1.5, 0.01, 0.4)}
        ${walks ? `<label>rollout<output></output><select id="kal-w">${walks.map((w, i) => `<option value="${i}">rollout ${i + 1} (${w.far ? 'far goal' : 'random goal'})</option>`).join('')}</select></label>` : ''}
        <div class="row"><button type="button" id="kal-play">Play</button></div>
      </div>
      <div class="readout" id="kal-read" style="margin-top:12px"></div>`;
    const ca = $(root, '#kal-a'), cb = $(root, '#kal-b');
    let walk = null, timer = null;
    function load() {
      const w = walks ? walks[+($(root, '#kal-w') || { value: 0 }).value] : synthWalk(60);
      walk = { obs: w.obs, f: w.f, true: w.true, synthetic: !!w.synthetic };
      const n = Math.min(walk.f.length, 100); $(root, '#kal-t').max = n; if (+$(root, '#kal-t').value > n) $(root, '#kal-t').value = n;
    }
    if (walks) { const o = R.gp; $(root, '#kal-ell').value = Math.log(o.ell); $(root, '#kal-sig').value = Math.log(o.sigma2); $(root, '#kal-gam').value = Math.log(o.gamma2); }
    function draw() {
      if (!walk) load();
      const c = col(), t = +$(root, '#kal-t').value;
      const h = { ell: Math.exp(+$(root, '#kal-ell').value), sigma2: Math.exp(+$(root, '#kal-sig').value), gamma2: Math.exp(+$(root, '#kal-gam').value) };
      ['kal-t', 'kal-ell', 'kal-sig', 'kal-gam'].forEach(id => { const v = +$(root, '#' + id).value; $(root, '#' + id + '-o').textContent = id === 'kal-t' ? v : fmt(Math.exp(v), 3); });
      const n = walk.f.length, obs = walk.obs, F = walk.f;
      const deltas = obs.map((o, i) => i ? Math.hypot(...o.map((v, k) => v - obs[i - 1][k])) : 0);
      const kf = H.kalman(deltas, F, h);
      let S = setup(ca, 0.9), ctx = S.ctx;
      const all = F.concat(kf.mean), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), sp = Math.max(x1 - x0, y1 - y0) * 1.12 || 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const m = 14, sc = (Math.min(S.w, S.h) - 2 * m) / sp, px = v => S.w / 2 + (v - cx) * sc, py = v => S.h / 2 - (v - cy) * sc;
      ctx.clearRect(0, 0, S.w, S.h);
      for (let i = 0; i < t; i++) { ctx.fillStyle = alpha(c.f, i === t - 1 ? 0.95 : 0.25 + 0.5 * i / t); ctx.beginPath(); ctx.arc(px(F[i][0]), py(F[i][1]), 3.8, 0, 7); ctx.fill(); }
      ctx.strokeStyle = c.z; ctx.lineWidth = 2.6; ctx.beginPath(); for (let i = 0; i < t; i++) i ? ctx.lineTo(px(kf.mean[i][0]), py(kf.mean[i][1])) : ctx.moveTo(px(kf.mean[i][0]), py(kf.mean[i][1])); ctx.stroke();
      const zc = kf.mean[t - 1], rad = 2 * Math.sqrt(kf.variance[t - 1]) * sc;
      ctx.fillStyle = alpha(c.g, 0.2); ctx.strokeStyle = c.g; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px(zc[0]), py(zc[1]), Math.max(3, rad), 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = c.z; ctx.beginPath(); ctx.arc(px(zc[0]), py(zc[1]), 5.5, 0, 7); ctx.fill();
      const bl = H.batchLast(deltas, F, h, t - 1), w = bl.weights;
      S = setup(cb, 0.9); ctx = S.ctx; ctx.clearRect(0, 0, S.w, S.h);
      const mx = Math.max(0.05, ...w.map(Math.abs)) * 1.15, ml = 34, mb = 26, mt = 12, bw = (S.w - ml - 10) / Math.max(n, t);
      ctx.strokeStyle = c.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ml, mt + (S.h - mt - mb) / 2); ctx.lineTo(S.w - 6, mt + (S.h - mt - mb) / 2); ctx.stroke();
      ctx.fillStyle = c.muted; ctx.font = '12px ui-monospace, Menlo, monospace'; ctx.fillText('0', 18, mt + (S.h - mt - mb) / 2 + 4); ctx.fillText(mx.toFixed(2), 2, mt + 10); ctx.fillText('step j', S.w / 2 - 14, S.h - 6);
      w.forEach((v, j) => { const yz = mt + (S.h - mt - mb) / 2, hgt = v / mx * (S.h - mt - mb) / 2; ctx.fillStyle = j === t - 1 ? c.g : alpha(c.z, 0.75); ctx.fillRect(ml + j * bw + 1, hgt >= 0 ? yz - hgt : yz, Math.max(1.5, bw - 2), Math.abs(hgt)); });
      const zf = kf.mean[t - 1], dpl = Math.max(...bl.mean.map((v, k) => Math.abs(v - zf[k])));
      const tw = Math.min(3, t), eu = H.batchEuclid(obs.slice(t - tw, t), F.slice(t - tw, t), h), dwin = Math.max(...eu.mean.map((v, k) => Math.abs(v - zf[k])));
      const wcur = w[w.length - 1], wold = w.slice(0, -1).reduce((s, v) => s + v, 0);
      $(root, '#kal-read').innerHTML = `weight on the current step <b>${wcur.toFixed(2)}</b>, on all earlier steps together <b>${wold.toFixed(2)}</b><br>step <b>${t}</b> of ${n} &nbsp;·&nbsp; filter vs batch GP over all ${t} states (path-length kernel): max |Δz| = <b>${dpl.toExponential(1)}</b> &nbsp;·&nbsp; filter vs a ${tw}-state Euclidean window: <b>${dwin.toFixed(3)}</b><br>cost of step ${t}: batch factorises a ${t}×${t} matrix, the filter updates a 2×2 matrix &nbsp;·&nbsp; posterior variance of z: <b>${kf.variance[t - 1].toFixed(3)}</b> &nbsp;·&nbsp; ΔS<sub>i</sub> = ${deltas[t - 1].toFixed(2)}`;
    }
    registerPanel('kal', draw);
    root.querySelectorAll('input,select').forEach(i => i.addEventListener('input', () => { if (i.id === 'kal-w') walk = null; draw(); }));
    $(root, '#kal-play').onclick = e => {
      if (timer) { clearInterval(timer); timer = null; e.target.textContent = 'Play'; return; }
      e.target.textContent = 'Pause'; const s = $(root, '#kal-t'); if (+s.value >= +s.max) s.value = 1;
      timer = setInterval(() => { if (+s.value >= +s.max) { clearInterval(timer); timer = null; e.target.textContent = 'Play'; return; } s.value = +s.value + 1; draw(); }, 140);
    };
  })();
  (function () {
    const root = document.getElementById('panel-obj');
    root.innerHTML = `
      <p class="intro"><b>Pull near, push far.</b> Three points in the 2-D subgoal space: <i>z<sub>i</sub></i>, its successor <i>z<sub>i+1</sub></i> (one low-level step) and <i>z<sub>i+k</sub></i> (one high-level step). Drag them. Arrows show the descent direction of the loss. Compare the softplus objective weighted by Δ¹<sub>f</sub>/Δ<sup>k</sup><sub>f</sub> with a hinge loss that needs a margin.</p>
      <div class="stage"><div><canvas class="cv" id="obj-a"></canvas>
        <div class="legend"><span><i style="background:var(--z)"></i>z<sub>i</sub>, z<sub>i+1</sub></span><span><i style="background:var(--lo)"></i>z<sub>i+k</sub></span><span><i class="ln" style="background:var(--g)"></i>descent direction</span></div></div>
      <div class="controls">
        <label class="chk"><input type="radio" name="obj-mode" value="soft" checked> softplus × ratio (Eq. 4)</label>
        <label class="chk"><input type="radio" name="obj-mode" value="hinge"> hinge with margin</label>
        ${slider('obj-r', 'ratio Δ¹f / Δᵏf', -2.3, 1.1, 0.01, 0)}
        ${slider('obj-m', 'hinge margin', 0.2, 6, 0.05, 1.5)}
        <div class="row"><button type="button" id="obj-step">Descend ×40</button><button type="button" id="obj-reset">Reset</button></div>
        <canvas class="cv" id="obj-b"></canvas>
        <div class="readout" id="obj-read"></div>
      </div></div>`;
    const ca = $(root, '#obj-a'), cb = $(root, '#obj-b'), def = [[-0.6, 0.1], [0.1, 0.9], [1.7, -1.1]];
    let P = def.map(p => p.slice()), drag = -1, M;
    const D = 3.2, mode = () => root.querySelector('input[name=obj-mode]:checked').value;
    const sx = x => M.w / 2 + x / D * M.w / 2, sy = y => M.h / 2 - y / D * M.h / 2, ix = px => (px - M.w / 2) / (M.w / 2) * D, iy = py => -(py - M.h / 2) / (M.h / 2) * D;
    const grads = () => mode() === 'soft' ? H.objectiveGrad(P[0], P[1], P[2], Math.exp(+$(root, '#obj-r').value)) : H.hingeGrad(P[0], P[1], P[2], +$(root, '#obj-m').value);
    function draw() {
      const c = col(), S = setup(ca, 0.8), ctx = S.ctx; M = { w: S.w, h: S.h };
      const r = Math.exp(+$(root, '#obj-r').value), mg = +$(root, '#obj-m').value;
      $(root, '#obj-r-o').textContent = r.toFixed(2); $(root, '#obj-m-o').textContent = mg.toFixed(2);
      $(root, '#obj-r').disabled = mode() !== 'soft'; $(root, '#obj-m').disabled = mode() !== 'hinge';
      ctx.clearRect(0, 0, S.w, S.h); ctx.strokeStyle = c.line; ctx.lineWidth = 1;
      for (let g = -3; g <= 3; g++) { ctx.beginPath(); ctx.moveTo(sx(g), 0); ctx.lineTo(sx(g), S.h); ctx.moveTo(0, sy(g)); ctx.lineTo(S.w, sy(g)); ctx.stroke(); }
      const gr = grads(), ob = H.objective(P[0], P[1], P[2], r), G = [gr.gi, gr.gi1, gr.gik];
      ctx.setLineDash([5, 5]); ctx.lineWidth = 2; ctx.strokeStyle = alpha(c.z, 0.7); ctx.beginPath(); ctx.moveTo(sx(P[0][0]), sy(P[0][1])); ctx.lineTo(sx(P[1][0]), sy(P[1][1])); ctx.stroke();
      ctx.strokeStyle = alpha(c.lo, 0.7); ctx.beginPath(); ctx.moveTo(sx(P[0][0]), sy(P[0][1])); ctx.lineTo(sx(P[2][0]), sy(P[2][1])); ctx.stroke(); ctx.setLineDash([]);
      G.forEach((g, i) => {
        const len = Math.hypot(...g); if (len < 1e-4) return;
        const L = 16 + 54 * Math.tanh(len * 2.5), x = sx(P[i][0]), y = sy(P[i][1]);
        arrow(ctx, x, y, x - g[0] / len * L, y + g[1] / len * L, c.g, 3.4);
      });
      const lab = ['zᵢ', 'zᵢ₊₁', 'zᵢ₊ₖ'], cl = [c.z, c.z, c.lo];
      P.forEach((p, i) => { ctx.fillStyle = cl[i]; ctx.strokeStyle = c.card; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx(p[0]), sy(p[1]), i === 0 ? 9 : 7.5, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = c.ink; ctx.font = '700 14px -apple-system, sans-serif'; ctx.fillText(lab[i], sx(p[0]) + 11, sy(p[1]) - 9); });
      const T = setup(cb, 0.62), tc = T.ctx; tc.clearRect(0, 0, T.w, T.h);
      const d1 = ob.d1, ml = 30, mb = 22, mt = 8, xs = Array.from({ length: 80 }, (_, i) => 4 * i / 79);
      const soft = xs.map(dk => r * H.softplus(d1 - dk)), hin = xs.map(dk => d1 * d1 + Math.max(0, mg - dk * dk));
      const ym = Math.max(0.3, ...soft, ...hin) * 1.08, X = v => ml + v / 4 * (T.w - ml - 6), Y = v => mt + (1 - v / ym) * (T.h - mt - mb);
      tc.strokeStyle = c.line; tc.beginPath(); tc.moveTo(ml, Y(0)); tc.lineTo(T.w - 6, Y(0)); tc.stroke(); tc.fillStyle = c.muted; tc.font = '11px ui-monospace, Menlo, monospace'; tc.fillText('distance Δᵏ between zᵢ and zᵢ₊ₖ →', ml, T.h - 5); tc.fillText('loss', 2, mt + 8);
      const cv2 = (ys, color, on) => { tc.strokeStyle = color; tc.lineWidth = on ? 3 : 1.6; tc.globalAlpha = on ? 1 : 0.55; tc.beginPath(); ys.forEach((y, i) => i ? tc.lineTo(X(xs[i]), Y(y)) : tc.moveTo(X(xs[i]), Y(y))); tc.stroke(); tc.globalAlpha = 1; };
      cv2(hin, c.lo, mode() === 'hinge'); cv2(soft, c.z, mode() === 'soft');
      const cur = mode() === 'soft' ? r * H.softplus(d1 - ob.dk) : d1 * d1 + Math.max(0, mg - ob.dk * ob.dk);
      tc.fillStyle = c.g; tc.beginPath(); tc.arc(X(Math.min(ob.dk, 4)), Y(Math.min(cur, ym)), 5, 0, 7); tc.fill();
      const hg = H.hinge(P[0], P[1], P[2], mg).loss;
      $(root, '#obj-read').innerHTML = `Δ¹ = <b>${ob.d1.toFixed(2)}</b> &nbsp; Δᵏ = <b>${ob.dk.toFixed(2)}</b><br>softplus × ratio: <b>${ob.loss.toFixed(3)}</b><br>hinge (margin ${mg.toFixed(2)}): <b>${hg.toFixed(3)}</b><br>green curve: softplus × ratio, smooth gradient, no margin<br>orange curve: hinge, gradient vanishes beyond the margin`;
    }
    registerPanel('obj', draw);
    const pos = e => { const r = ca.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    ca.addEventListener('pointerdown', e => { const [px, py] = pos(e); drag = P.findIndex(p => Math.hypot(sx(p[0]) - px, sy(p[1]) - py) < 16); if (drag >= 0) cap(ca, e); });
    ca.addEventListener('pointermove', e => { if (drag < 0) return; const [px, py] = pos(e); P[drag] = [Math.max(-D, Math.min(D, ix(px))), Math.max(-D, Math.min(D, iy(py)))]; draw(); });
    ca.addEventListener('pointerup', () => { drag = -1; });
    root.querySelectorAll('input').forEach(i => i.addEventListener('input', draw));
    $(root, '#obj-step').onclick = () => { for (let s = 0; s < 40; s++) { const g = grads(); [g.gi, g.gi1, g.gik].forEach((v, i) => { P[i] = [Math.max(-D, Math.min(D, P[i][0] - 0.05 * v[0])), Math.max(-D, Math.min(D, P[i][1] - 0.05 * v[1]))]; }); } draw(); };
    $(root, '#obj-reset').onclick = () => { P = def.map(p => p.slice()); draw(); };
  })();
  (function () {
    const root = document.getElementById('panel-live'), A = window.AGENT;
    if (!A) { root.innerHTML = '<p class="intro"><b>The method, live.</b> The agent data are not loaded.</p>'; return; }
    const ag = H.makeAgent(A), S0 = A.maze.S, lo = -S0 / 2, hi = 2 * S0 + S0 / 2, K = A.meta.k, T = A.meta.T;
    root.innerHTML = `
      <p class="intro"><b>One trained agent on one maze.</b> A small hierarchical agent trained by the <a href="https://github.com/vi2enne/HLPS">released code</a> on a point-mass version of the paper's ⊃-shaped maze (not the paper's Ant Maze). <b>Left:</b> the environment. <b>Right:</b> the subgoal representation space, the 2-D latent space into which the representation function (encoding layer + latent GP) maps every state. Click the maze to set a goal: every ${K} steps the high-level policy proposes a subgoal <span class="pill g">g</span> in the latent space, and the low-level policy moves the robot toward it. Hover either view to see which place and which latent point belong together.</p>
      <p class="intro">The latent GP gives a distribution over representation functions rather than a single mapping. The representation of every place is a 2-D Gaussian in this plane: the colored map is the posterior mean, and the halo around each point is its 2σ disc (both latent coordinates have the same variance, so the discs are round). With <i>possible representation functions</i> on, the whole map moves through draws from the posterior: every frame is one complete representation function. The map's posterior is conditioned on the encoder output <i>f</i> at every place; along the agent's path, <i>z</i> and its 2σ circles come from the online filter.</p>
      <div class="stage wide"><div><canvas class="cv" id="lv-a" style="cursor:crosshair"></canvas>
        <div class="legend"><span><i style="background:var(--lo)"></i>robot path</span><span><i style="background:var(--g)"></i>goal, with its success radius 1.5</span><span><i style="background:none;border:2px solid var(--g)"></i>numbers: where each subgoal was proposed, in both views</span><span><i style="background:var(--ink2);opacity:.45"></i>noisy observed position</span><span><i style="background:none;border:2px solid var(--g)"></i>place that a subgoal points to (if it lies on the map)</span></div></div>
      <div><canvas class="cv" id="lv-b"></canvas>
        <div class="legend"><span><i style="background:var(--ink2)"></i>every place at rest: posterior mean of its representation, colored by position (the maze has the same colors)</span><span><i style="background:var(--ink2);opacity:.25;box-shadow:0 0 0 3px rgba(120,120,140,.15)"></i>halo: 2σ disc of each place</span><span><i style="background:var(--f)"></i>f: encoder output</span><span><i class="ln" style="background:var(--z)"></i>z: filtered representation, ±2σ along the path</span><span><i style="background:var(--g)"></i>subgoal g</span></div></div></div>
      <div class="controls" style="margin-top:12px;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px 22px">
        <div class="row"><button type="button" id="lv-run">Run again</button><button type="button" id="lv-pause">Pause</button><button type="button" id="lv-reset">Reset</button></div>
        <div><label class="chk"><input type="radio" name="lv-click" value="goal" checked> a click sets the goal</label><label class="chk"><input type="radio" name="lv-click" value="start"> a click sets the start</label></div>
        ${slider('lv-noise', 'observation noise σ', 0, 0.3, 0.01, A.meta.noise)}
        ${slider('lv-speed', 'speed (steps per second)', 5, 60, 1, 24)}
        <div><label class="chk"><input type="radio" name="lv-base" value="z" checked> subgoals built from z (GP filter)</label><label class="chk"><input type="radio" name="lv-base" value="f"> subgoals built from f only</label></div>
        ${slider('lv-t', 'step', 0, T, 1, 0)}
        ${slider('lv-zoom', 'zoom (follows z)', 1, 6, 0.1, 1)}
        <div><label class="chk"><input type="checkbox" id="lv-unc" checked> show uncertainty (2σ)</label><label class="chk"><input type="checkbox" id="lv-anim" checked> possible representation functions</label><label class="chk"><input type="checkbox" id="lv-f" checked> show f</label></div>
      </div>
      <div class="readout" id="lv-read" style="margin-top:12px"></div>
      <h4 style="margin:18px 0 6px">How the map was learned</h4>
      <p class="note" style="margin:0 0 8px">The same places, with the same colors, in the latent space of the encoder after N training episodes (the last map is the one above).</p>
      <div id="lv-maps" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px"></div>`;
    const ca = $(root, '#lv-a'), cb = $(root, '#lv-b');
    const MP = window.MAPPOST && window.MAPPOST.n === A.probe.xy.length ? (() => {
      const m = H.b64f32(window.MAPPOST.mean), v = H.b64f32(window.MAPPOST.var), W = H.b64f32(window.MAPPOST.w), n = window.MAPPOST.n, J = window.MAPPOST.draws;
      return { n, J, mean: Array.from({ length: n }, (_, i) => [m[2 * i], m[2 * i + 1]]), sd: Array.from(v, x => Math.sqrt(Math.max(0, x))), w: (j, q) => W.subarray((2 * j + q) * n, (2 * j + q + 1) * n) };
    })() : null;
    const lat = MP ? MP.mean : A.probe.latent, pxy = A.probe.xy;
    const pcol = pxy.map(p => { const u = (p[0] - lo) / (hi - lo), v = (p[1] - lo) / (hi - lo); return `rgba(${40 + 190 * u | 0},120,${40 + 190 * v | 0},`; });
    const coef = t => { const al = Math.PI / 4 + 0.6 * Math.sin(0.21 * t), b = 0.63 * t, g = 0.47 * t + 1.3; return [Math.cos(al) * Math.cos(b), Math.cos(al) * Math.sin(b), Math.sin(al) * Math.cos(g), Math.sin(al) * Math.sin(g)]; };
    function mapPositions() {
      if (!MP || !$(root, '#lv-anim').checked) return lat;
      const a = coef(performance.now() / 1000), wx = [], wy = [];
      for (let j = 0; j < Math.min(4, MP.J); j++) { wx.push(MP.w(j, 0)); wy.push(MP.w(j, 1)); }
      return lat.map((p, i) => { let x = p[0], y = p[1]; for (let j = 0; j < wx.length; j++) { x += a[j] * wx[j][i]; y += a[j] * wy[j][i]; } return [x, y]; });
    }
    const bnd = (() => { const P = lat.concat(...A.rollouts.map(r => r.f), ...A.rollouts.map(r => r.subgoal)); const xs = P.map(p => p[0]), ys = P.map(p => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; })();
    let start = [0, 0], goal = [0, 2 * S0], run = null, viewT = 0, playing = false, lastTs = 0, acc = 0, hover = -1, Mw, Ml;
    const val = id => +$(root, '#' + id).value, base = () => root.querySelector('input[name=lv-base]:checked').value === 'z';
    const cam = { cx: null, cy: null };
    let pend = false;
    const animOn = () => !!MP && $(root, '#lv-anim').checked;
    const kick = () => { if (pend || playing || animOn()) return; pend = true; requestAnimationFrame(() => { pend = false; draw(); }); };
    const encAt = p => ag.encode([p[0], p[1], 0, 0, 1, 0]);
    function nearestProbe(x, y, maxd) { let bi = -1, bd = maxd * maxd; pxy.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; }
    function nearestLat(a, b, maxd) { let bi = -1, bd = maxd * maxd; lat.forEach((p, i) => { const d = (p[0] - a) ** 2 + (p[1] - b) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; }
    function start_() {
      run = ag.newRun({ start: start.slice(), goal: goal.slice(), noise: val('lv-noise'), useZ: base() });
      viewT = 0; playing = true; acc = 0; lastTs = 0; $(root, '#lv-pause').textContent = 'Pause'; $(root, '#lv-t').max = T; frame();
    }
    function frame(ts) {
      if (ts === undefined) { draw(); if (playing) requestAnimationFrame(frame); return; }
      if (!playing) return;
      if (!lastTs) lastTs = ts; acc += (ts - lastTs) / 1000 * val('lv-speed'); lastTs = ts;
      while (acc >= 1 && !run.done) { run.step(); acc -= 1; }
      viewT = run.hist.true.length - 1; $(root, '#lv-t').value = viewT;
      if (run.done) playing = false;
      draw(); if (playing) requestAnimationFrame(frame);
    }
    function draw() {
      const c = col(); let S = setup(ca, 1), ctx = S.ctx, w = S.w; Mw = { w, k: w / (hi - lo), px: v => (v - lo) / (hi - lo) * w, py: v => w - (v - lo) / (hi - lo) * w };
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { ctx.fillStyle = H.mazeFree(i * S0, j * S0, S0) ? c.card2 : c.wall; ctx.fillRect(Mw.px(i * S0 - S0 / 2), Mw.py(j * S0 + S0 / 2), S0 * Mw.k + 0.5, S0 * Mw.k + 0.5); }
      { const G = 36, cs = 3 * S0 / G; for (let gi = 0; gi < G; gi++) for (let gj = 0; gj < G; gj++) { const x = lo + (gi + 0.5) * cs, y = lo + (gj + 0.5) * cs; if (!H.mazeFree(x, y, S0)) continue; ctx.fillStyle = `rgba(${40 + 190 * (x - lo) / (hi - lo) | 0},120,${40 + 190 * (y - lo) / (hi - lo) | 0},0.3)`; ctx.fillRect(Mw.px(x - cs / 2), Mw.py(y + cs / 2), cs * Mw.k + 0.6, cs * Mw.k + 0.6); } }
      ctx.strokeStyle = c.line; ctx.lineWidth = 1.5; ctx.strokeRect(0.5, 0.5, w - 1, w - 1);
      ctx.strokeStyle = alpha(c.g, 0.8); ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.arc(Mw.px(goal[0]), Mw.py(goal[1]), 1.5 * Mw.k, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      star(ctx, Mw.px(goal[0]), Mw.py(goal[1]), 13, c.g, c.card);
      dot(ctx, Mw.px(start[0]), Mw.py(start[1]), 6, null, c.ink2, 2.5);
      const n = run ? Math.min(viewT, run.hist.z.length) : 0; $(root, '#lv-t-o').textContent = viewT;
      if (run) {
        ctx.fillStyle = alpha(c.ink2, 0.4); for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.arc(Mw.px(run.hist.obs[i][0]), Mw.py(run.hist.obs[i][1]), 2.4, 0, 7); ctx.fill(); }
        ctx.strokeStyle = c.lo; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.beginPath(); for (let i = 0; i <= viewT; i++) { const p = run.hist.true[i]; i ? ctx.lineTo(Mw.px(p[0]), Mw.py(p[1])) : ctx.moveTo(Mw.px(p[0]), Mw.py(p[1])); } ctx.stroke();
        const p = run.hist.true[viewT]; dot(ctx, Mw.px(p[0]), Mw.py(p[1]), 8, c.lo, c.card, 2.5);
        run.hist.subT.forEach((tt, j) => { if (n > 0 && tt <= n - 1) numMark(ctx, Mw.px(run.hist.true[tt][0]), Mw.py(run.hist.true[tt][1]), j + 1, c.g); });
        run.hist.sub.forEach((g, j) => { if (n === 0 || run.hist.subT[j] > n - 1) return; const bi = nearestLat(g[0], g[1], 0.9); if (bi < 0) return; const cur = j === curSub(n); ctx.strokeStyle = alpha(c.g, cur ? 1 : 0.4); ctx.lineWidth = cur ? 3 : 2; ctx.beginPath(); ctx.arc(Mw.px(pxy[bi][0]), Mw.py(pxy[bi][1]), cur ? 11 : 8, 0, 7); ctx.stroke(); });
      }
      if (hover >= 0) { ctx.strokeStyle = c.ink; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(Mw.px(pxy[hover][0]), Mw.py(pxy[hover][1]), 10, 0, 7); ctx.stroke(); }
      S = setup(cb, 1); ctx = S.ctx; w = S.w;
      const sp = Math.max(bnd.x1 - bnd.x0, bnd.y1 - bnd.y0) * 1.1, mx = (bnd.x0 + bnd.x1) / 2, my = (bnd.y0 + bnd.y1) / 2, zoom = val('lv-zoom'), k = w / sp * zoom;
      let tc = [mx, my];
      if (zoom > 1.001) { const a = run && n > 0 ? run.hist.z.slice(Math.max(0, n - 8), n) : [encAt(goal)], m = [0, 1].map(q => a.reduce((s, p) => s + p[q], 0) / a.length), t = Math.min(1, (zoom - 1) / 0.8); tc = [mx + (m[0] - mx) * t, my + (m[1] - my) * t]; }
      if (cam.cx === null) { cam.cx = tc[0]; cam.cy = tc[1]; }
      cam.cx += (tc[0] - cam.cx) * 0.2; cam.cy += (tc[1] - cam.cy) * 0.2;
      if (Math.hypot(cam.cx - tc[0], cam.cy - tc[1]) * k > 0.3) kick(); else { cam.cx = tc[0]; cam.cy = tc[1]; }
      const px = v => w / 2 + (v - cam.cx) * k, py = v => w / 2 - (v - cam.cy) * k;
      Ml = { w, k, px, py, ix: p => cam.cx + (p - w / 2) / k, iy: p => cam.cy - (p - w / 2) / k };
      const cl = (x, y) => [Math.max(10, Math.min(w - 10, x)), Math.max(10, Math.min(w - 10, y))];
      ctx.fillStyle = c.card2; ctx.fillRect(0, 0, w, w);
      const mp = mapPositions(), unc = $(root, '#lv-unc').checked;
      if (unc && MP) for (let i = 0; i < mp.length; i++) { ctx.fillStyle = pcol[i] + '0.045)'; ctx.beginPath(); ctx.arc(px(mp[i][0]), py(mp[i][1]), 2 * MP.sd[i] * k, 0, 7); ctx.fill(); }
      { const s = 4.8 * Math.min(2.2, Math.sqrt(zoom)); for (let i = 0; i < mp.length; i++) { ctx.fillStyle = pcol[i] + '0.55)'; ctx.fillRect(px(mp[i][0]) - s / 2, py(mp[i][1]) - s / 2, s, s); } }
      const gl = encAt(goal); ctx.strokeStyle = c.g; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(px(gl[0]), py(gl[1]), 11, 0, 7); ctx.stroke(); txt2(ctx, 'goal', px(gl[0]) + 14, py(gl[1]) - 12, c.g);
      if (run && n > 0) {
        if ($(root, '#lv-f').checked) for (let i = 0; i < n; i++) { ctx.fillStyle = alpha(c.f, 0.55); ctx.beginPath(); ctx.arc(px(run.hist.f[i][0]), py(run.hist.f[i][1]), 3, 0, 7); ctx.fill(); }
        const zc = run.hist.z[n - 1], zx = px(zc[0]), zy = py(zc[1]);
        if (unc) { for (let i = 0; i < n - 1; i += 2) dot(ctx, px(run.hist.z[i][0]), py(run.hist.z[i][1]), Math.max(3, 2 * Math.sqrt(run.hist.v[i]) * k), alpha(c.z, 0.05), alpha(c.z, 0.22), 1.1); dot(ctx, zx, zy, Math.max(4, 2 * Math.sqrt(run.hist.v[n - 1]) * k), alpha(c.z, 0.14), alpha(c.z, 0.75), 2); }
        ctx.strokeStyle = c.z; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.beginPath(); for (let i = 0; i < n; i++) { const p = run.hist.z[i]; i ? ctx.lineTo(px(p[0]), py(p[1])) : ctx.moveTo(px(p[0]), py(p[1])); } ctx.stroke();
        const cs = curSub(n);
        run.hist.sub.forEach((g, j) => { if (run.hist.subT[j] > n - 1) return; const q = cl(px(g[0]), py(g[1])); star(ctx, q[0], q[1], j === cs ? 15 : 9, j === cs ? c.g : alpha(c.g, 0.38), c.card); });
        if (cs >= 0) { const g = run.hist.sub[cs], q = cl(px(g[0]), py(g[1])); ctx.setLineDash([8, 7]); ctx.strokeStyle = c.g; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(zx, zy); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]); }
        dot(ctx, zx, zy, 7, c.z, c.card, 2.5);
        run.hist.subT.forEach((tt, j) => { if (tt <= n - 1) numMark(ctx, px(run.hist.z[tt][0]), py(run.hist.z[tt][1]), j + 1, c.g); });
      }
      if (hover >= 0) { ctx.strokeStyle = c.ink; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(px(mp[hover][0]), py(mp[hover][1]), 10, 0, 7); ctx.stroke(); if (unc && MP) { ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(px(mp[hover][0]), py(mp[hover][1]), 2 * MP.sd[hover] * k, 0, 7); ctx.stroke(); ctx.setLineDash([]); } }
      readout(n);
    }
    function curSub(n) { if (!run || n <= 0) return -1; let j = -1; run.hist.subT.forEach((t, q) => { if (t <= n - 1) j = q; }); return j; }
    function txt2(ctx, s, x, y, color) { ctx.font = '700 13px -apple-system, sans-serif'; ctx.fillStyle = color; ctx.fillText(s, x, y); }
    function readout(n) {
      const el = $(root, '#lv-read');
      const put = h => { if (el.dataset.s !== h) { el.dataset.s = h; el.innerHTML = h; } };
      if (!run) { put('Click a place in the maze to set the goal; the agent starts at the marked start (a ring) and runs.'); return; }
      const cs = curSub(n), p = run.hist.true[viewT], dg = Math.hypot(p[0] - goal[0], p[1] - goal[1]);
      let s = `step <b>${viewT}</b> of ${T}`;
      if (cs >= 0) s += ` &nbsp;·&nbsp; subgoal <b>#${cs + 1}</b> (new every ${K} steps) &nbsp;·&nbsp; latent distance ‖z − g‖ <b>${run.hist.dist[n - 1].toFixed(2)}</b>, the low-level reward is its negative`;
      if (n > 0) s += `<br>posterior of the current z: a 2-D Gaussian with variance <b>${run.hist.v[n - 1].toFixed(3)}</b> per coordinate (2σ = <b>${(2 * Math.sqrt(run.hist.v[n - 1])).toFixed(2)}</b>)`;
      s += `<br>distance to the goal in the maze <b>${dg.toFixed(2)}</b> (success radius 1.5)`;
      const reach = run.firstReach !== null && run.firstReach <= viewT ? run.firstReach : null;
      s += reach !== null ? ` &nbsp;·&nbsp; first within 1.5 of the goal at step <b>${reach}</b>` : '';
      if (viewT >= T) s += ` &nbsp;·&nbsp; at the last step: <b>${dg < 1.5 ? 'within 1.5 of the goal' : 'not within 1.5 of the goal'}</b>`;
      if (hover >= 0) s += `<br>place (${pxy[hover][0].toFixed(1)}, ${pxy[hover][1].toFixed(1)}) &harr; posterior mean of its representation (${lat[hover][0].toFixed(1)}, ${lat[hover][1].toFixed(1)})${MP ? `, 2σ = <b>${(2 * MP.sd[hover]).toFixed(2)}</b>` : ''}`;
      put(s);
    }
    function posIn(cv, e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    ca.addEventListener('pointermove', e => { const [x, y] = posIn(ca, e); hover = nearestProbe(lo + x / Mw.w * (hi - lo), lo + (Mw.w - y) / Mw.w * (hi - lo), 0.7); if (!playing) draw(); });
    ca.addEventListener('pointerleave', () => { hover = -1; if (!playing) draw(); });
    ca.addEventListener('click', e => {
      const [x, y] = posIn(ca, e), wx = lo + x / Mw.w * (hi - lo), wy = lo + (Mw.w - y) / Mw.w * (hi - lo);
      if (!H.mazeFree(wx, wy, S0)) return;
      if (root.querySelector('input[name=lv-click]:checked').value === 'start') start = [wx, wy]; else goal = [wx, wy];
      start_();
    });
    cb.addEventListener('pointermove', e => { const [x, y] = posIn(cb, e); hover = nearestLat(Ml.ix(x), Ml.iy(y), 0.6 / Math.sqrt(val('lv-zoom'))); if (!playing && !animOn()) draw(); });
    cb.addEventListener('pointerleave', () => { hover = -1; if (!playing && !animOn()) draw(); });
    $(root, '#lv-zoom').addEventListener('input', () => { $(root, '#lv-zoom-o').textContent = '×' + val('lv-zoom').toFixed(1); draw(); });
    $(root, '#lv-zoom-o').textContent = '×' + val('lv-zoom').toFixed(1);
    $(root, '#lv-run').onclick = start_;
    $(root, '#lv-pause').onclick = e => { if (!run) return; if (playing) { playing = false; e.target.textContent = 'Resume'; } else if (!run.done) { playing = true; lastTs = 0; e.target.textContent = 'Pause'; requestAnimationFrame(frame); } };
    $(root, '#lv-reset').onclick = () => { start = [0, 0]; goal = [0, 2 * S0]; run = null; viewT = 0; playing = false; $(root, '#lv-t').value = 0; draw(); };
    $(root, '#lv-t').addEventListener('input', e => { if (!run) return; playing = false; $(root, '#lv-pause').textContent = 'Resume'; viewT = Math.min(+e.target.value, run.hist.true.length - 1); e.target.value = viewT; draw(); });
    ['lv-noise', 'lv-speed'].forEach(id => $(root, '#' + id).addEventListener('input', () => { $(root, '#' + id + '-o').textContent = (+$(root, '#' + id).value).toFixed(id === 'lv-noise' ? 2 : 0); }));
    $(root, '#lv-noise-o').textContent = (+$(root, '#lv-noise').value).toFixed(2); $(root, '#lv-speed-o').textContent = '24';
    root.querySelectorAll('input[name=lv-base], #lv-unc, #lv-anim, #lv-f').forEach(i => i.addEventListener('input', () => { if (i.name === 'lv-base') start_(); else { draw(); if (i.id === 'lv-anim') animate(); } }));
    let animReq = 0;
    function animate() { if (animReq || !animOn()) return; const tick = () => { if (!animOn()) { animReq = 0; draw(); return; } if (!playing && visible('live') && document.visibilityState === 'visible') draw(); animReq = requestAnimationFrame(tick); }; animReq = requestAnimationFrame(tick); }
    animate();
    const mh = $(root, '#lv-maps'), allp = [].concat(...A.maps.map(m => m.latent)), mb = (() => { const xs = allp.map(p => p[0]), ys = allp.map(p => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; })();
    A.maps.forEach(m => { const d = document.createElement('div'); d.innerHTML = `<canvas class="cv" data-ep="${m.epoch}"></canvas><div class="note" style="text-align:center;margin-top:4px">episode ${m.epoch}</div>`; mh.appendChild(d); });
    function drawMaps() {
      mh.querySelectorAll('canvas').forEach((cv, i) => {
        const m = A.maps[i], S = setup(cv, 1), ctx = S.ctx, w = S.w, sp = Math.max(mb.x1 - mb.x0, mb.y1 - mb.y0) * 1.06, k = w / sp, cx = (mb.x0 + mb.x1) / 2, cy = (mb.y0 + mb.y1) / 2;
        ctx.fillStyle = col().card2; ctx.fillRect(0, 0, w, w);
        pxy.forEach((p, q) => { const u = (p[0] - lo) / (hi - lo), v = (p[1] - lo) / (hi - lo); ctx.fillStyle = `rgba(${40 + 190 * u | 0},120,${40 + 190 * v | 0},0.8)`; ctx.fillRect(w / 2 + (m.latent[q][0] - cx) * k - 1.2, w / 2 - (m.latent[q][1] - cy) * k - 1.2, 2.4, 2.4); });
      });
    }
    registerPanel('live', () => { draw(); drawMaps(); });
    draw();
    if ('IntersectionObserver' in window) new IntersectionObserver((es, ob) => { if (es[0].isIntersecting && !run && root.classList.contains('on')) { start_(); ob.disconnect(); } }, { threshold: 0.5 }).observe(ca);
  })();
  requestAnimationFrame(redrawAll);
})();
