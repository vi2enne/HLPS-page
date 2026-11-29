(function (root) {
  'use strict';
  const S3 = Math.sqrt(3);
  const eu = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  function zeros(n, m) { return Array.from({ length: n }, () => new Array(m).fill(0)); }
  function cholesky(A) {
    const n = A.length, L = zeros(n, n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = A[i][j];
        for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) { if (s <= 0) s = 1e-12; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
      }
    }
    return L;
  }
  function solveL(L, b) { const n = L.length, y = new Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; } return y; }
  function solveLT(L, y) { const n = L.length, x = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; } return x; }
  function cholSolve(L, b) { return solveLT(L, solveL(L, b)); }
  function matern32(d, h) { const r = S3 * d / h.ell; return h.gamma2 * (1 + r) * Math.exp(-r); }
  function kernelMat(xs, ys, h, dist) {
    dist = dist || ((a, b) => Math.abs(a - b));
    return xs.map(a => ys.map(b => matern32(dist(a, b), h)));
  }
  function gpFit(xs, h, dist) {
    const n = xs.length, K = kernelMat(xs, xs, h, dist);
    const Ky = K.map((r, i) => r.map((v, j) => v + (i === j ? h.sigma2 : 0)));
    return { xs, h, dist, K, L: cholesky(Ky) };
  }
  function gpPredict(fit, F, xq) {
    const Kq = kernelMat(xq, fit.xs, fit.h, fit.dist);
    const alpha = cholSolve(fit.L, F);
    const mean = Kq.map(r => r.reduce((s, v, j) => s + v * alpha[j], 0));
    const variance = Kq.map((r, i) => { const v = solveL(fit.L, r); return Math.max(0, matern32(0, fit.h) - v.reduce((s, x) => s + x * x, 0)); });
    return { mean, variance, Kq };
  }
  function gpWeights(fit, xq) {
    const kq = kernelMat([xq], fit.xs, fit.h, fit.dist)[0];
    return cholSolve(fit.L, kq);
  }
  function gpCov(fit, xq) {
    const Kqq = kernelMat(xq, xq, fit.h, fit.dist), Kq = kernelMat(xq, fit.xs, fit.h, fit.dist);
    const V = Kq.map(r => solveL(fit.L, r));
    return Kqq.map((row, i) => row.map((v, j) => v - V[i].reduce((s, x, k) => s + x * V[j][k], 0)));
  }
  function priorCov(xq, h) { return kernelMat(xq, xq, h); }
  function sample(mean, cov, rng, jitter) {
    const n = mean.length, C = cov.map((r, i) => r.map((v, j) => v + (i === j ? (jitter || 1e-8) : 0)));
    const L = cholesky(C), z = Array.from({ length: n }, () => gauss(rng));
    return mean.map((m, i) => m + L[i].reduce((s, v, k) => s + v * z[k], 0));
  }
  function sampleEps(mean, cov, eps, jitter) {
    const C = cov.map((r, i) => r.map((v, j) => v + (i === j ? (jitter || 1e-8) : 0))), L = cholesky(C);
    return mean.map((m, i) => m + L[i].reduce((s, v, k) => s + v * eps[k], 0));
  }
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function gauss(rng) { let u = 0, v = 0; while (u === 0) u = rng(); while (v === 0) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function psi(delta, ell) {
    const lam = S3 / ell, e = Math.exp(-lam * delta);
    return [[e * (1 + lam * delta), e * delta], [-e * lam * lam * delta, e * (1 - lam * delta)]];
  }
  function mm2(A, B) { return [[A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]], [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]]]; }
  function tr2(A) { return [[A[0][0], A[1][0]], [A[0][1], A[1][1]]]; }
  function pinf(h) { const lam = S3 / h.ell; return [[h.gamma2, 0], [0, h.gamma2 * lam * lam]]; }
  function kalman(deltas, Fv, h) {
    const d = Fv[0].length, Pinf = pinf(h);
    let M = [new Array(d).fill(0), new Array(d).fill(0)], P = [[Pinf[0][0], 0], [0, Pinf[1][1]]];
    const out = { mean: [], variance: [], predMean: [], predVar: [], gain: [] };
    for (let i = 0; i < Fv.length; i++) {
      const A = psi(deltas[i], h.ell), At = tr2(A), APA = mm2(mm2(A, P), At), APinfA = mm2(mm2(A, Pinf), At);
      const Q = [[Pinf[0][0] - APinfA[0][0], Pinf[0][1] - APinfA[0][1]], [Pinf[1][0] - APinfA[1][0], Pinf[1][1] - APinfA[1][1]]];
      const Mp = [0, 1].map(r => M[0].map((_, c) => A[r][0] * M[0][c] + A[r][1] * M[1][c]));
      const Pp = [[APA[0][0] + Q[0][0], APA[0][1] + Q[0][1]], [APA[1][0] + Q[1][0], APA[1][1] + Q[1][1]]];
      out.predMean.push(Mp[0].slice()); out.predVar.push(Pp[0][0]);
      const s = Pp[0][0] + h.sigma2, k = [Pp[0][0] / s, Pp[1][0] / s];
      const v = Fv[i].map((f, c) => f - Mp[0][c]);
      M = [Mp[0].map((m, c) => m + k[0] * v[c]), Mp[1].map((m, c) => m + k[1] * v[c])];
      P = [[Pp[0][0] - k[0] * Pp[0][0], Pp[0][1] - k[0] * Pp[0][1]], [Pp[1][0] - k[1] * Pp[0][0], Pp[1][1] - k[1] * Pp[0][1]]];
      out.mean.push(M[0].slice()); out.variance.push(P[0][0]); out.gain.push(k[0]);
    }
    return out;
  }
  function pathCoord(deltas) { let t = 0; return deltas.map(d => (t += d)); }
  function batchLast(deltas, Fv, h, upto) {
    const n = (upto === undefined ? Fv.length : upto + 1), tau = pathCoord(deltas).slice(0, n);
    const fit = gpFit(tau, h), d = Fv[0].length;
    const mean = [], w = gpWeights(fit, tau[n - 1]);
    for (let c = 0; c < d; c++) mean.push(w.reduce((s, wj, j) => s + wj * Fv[j][c], 0));
    return { mean, weights: w, tau };
  }
  function batchEuclid(states, Fv, h) {
    const eu = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    const fit = gpFit(states, h, eu), d = Fv[0].length, w = gpWeights(fit, states[states.length - 1]);
    return { mean: Array.from({ length: d }, (_, c) => w.reduce((s, wj, j) => s + wj * Fv[j][c], 0)), weights: w };
  }
  const softplus = x => (x > 30 ? x : Math.log1p(Math.exp(x)));
  const sigmoid = x => 1 / (1 + Math.exp(-x));
  function objective(zi, zi1, zik, ratio) {
    const d1 = Math.hypot(zi[0] - zi1[0], zi[1] - zi1[1]), dk = Math.hypot(zi[0] - zik[0], zi[1] - zik[1]);
    return { d1, dk, loss: ratio * softplus(d1 - dk) };
  }
  function objectiveGrad(zi, zi1, zik, ratio) {
    const e1 = [zi[0] - zi1[0], zi[1] - zi1[1]], ek = [zi[0] - zik[0], zi[1] - zik[1]];
    const d1 = Math.hypot(...e1) + 1e-9, dk = Math.hypot(...ek) + 1e-9, s = ratio * sigmoid(d1 - dk);
    const g1 = e1.map(v => s * v / d1), gk = ek.map(v => -s * v / dk);
    return { gi: [g1[0] + gk[0], g1[1] + gk[1]], gi1: [-g1[0], -g1[1]], gik: [-gk[0], -gk[1]] };
  }
  function hinge(zi, zi1, zik, margin) {
    const d1 = (zi[0] - zi1[0]) ** 2 + (zi[1] - zi1[1]) ** 2, dk = (zi[0] - zik[0]) ** 2 + (zi[1] - zik[1]) ** 2;
    return { loss: d1 + Math.max(0, margin - dk) };
  }
  function hingeGrad(zi, zi1, zik, margin) {
    const dk = (zi[0] - zik[0]) ** 2 + (zi[1] - zik[1]) ** 2, on = dk < margin ? 1 : 0;
    const g1 = [2 * (zi[0] - zi1[0]), 2 * (zi[1] - zi1[1])], gk = [-2 * on * (zi[0] - zik[0]), -2 * on * (zi[1] - zik[1])];
    return { gi: [g1[0] + gk[0], g1[1] + gk[1]], gi1: [-g1[0], -g1[1]], gik: [-gk[0], -gk[1]] };
  }
  function mlp(layers, x) {
    let a = x;
    layers.forEach((L, li) => {
      const o = L.W.map((row, i) => row.reduce((s, w, j) => s + w * a[j], L.b[i]));
      a = li < layers.length - 1 ? o.map(v => Math.max(0, v)) : o;
    });
    return a;
  }
  function KalmanState(h) { this.h = h; this.Pinf = pinf(h); this.M = null; this.P = null; }
  KalmanState.prototype.step = function (delta, f) {
    const h = this.h, d = f.length, Pinf = this.Pinf;
    if (!this.M) { this.M = [new Array(d).fill(0), new Array(d).fill(0)]; this.P = [[Pinf[0][0], 0], [0, Pinf[1][1]]]; }
    const A = psi(delta, h.ell), At = tr2(A), APA = mm2(mm2(A, this.P), At), APinfA = mm2(mm2(A, Pinf), At);
    const Q = [[Pinf[0][0] - APinfA[0][0], Pinf[0][1] - APinfA[0][1]], [Pinf[1][0] - APinfA[1][0], Pinf[1][1] - APinfA[1][1]]];
    const Mp = [0, 1].map(r => this.M[0].map((_, c) => A[r][0] * this.M[0][c] + A[r][1] * this.M[1][c]));
    const Pp = [[APA[0][0] + Q[0][0], APA[0][1] + Q[0][1]], [APA[1][0] + Q[1][0], APA[1][1] + Q[1][1]]];
    const s = Pp[0][0] + h.sigma2, k = [Pp[0][0] / s, Pp[1][0] / s], v = f.map((x, c) => x - Mp[0][c]);
    this.M = [Mp[0].map((m, c) => m + k[0] * v[c]), Mp[1].map((m, c) => m + k[1] * v[c])];
    this.P = [[Pp[0][0] - k[0] * Pp[0][0], Pp[0][1] - k[0] * Pp[0][1]], [Pp[1][0] - k[1] * Pp[0][0], Pp[1][1] - k[1] * Pp[0][1]]];
    return { mean: this.M[0].slice(), variance: this.P[0][0] };
  };
  function b64f32(str) {
    const bin = atob(str), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Float32Array(u.buffer);
  }
  function unpackMLP(pk) {
    const f = b64f32(pk.data), layers = []; let o = 0;
    for (let i = 0; i < pk.dims.length - 1; i++) {
      const nin = pk.dims[i], nout = pk.dims[i + 1];
      layers.push({ nin, nout, W: f.subarray(o, o + nin * nout), b: f.subarray(o + nin * nout, o + nin * nout + nout) });
      o += nin * nout + nout;
    }
    return layers;
  }
  function forwardMLP(layers, x, finalAct) {
    let a = Float64Array.from(x);
    layers.forEach((L, li) => {
      const out = new Float64Array(L.nout);
      for (let o = 0; o < L.nout; o++) { let s = L.b[o]; const row = o * L.nin; for (let i = 0; i < L.nin; i++) s += L.W[row + i] * a[i]; out[o] = s; }
      if (li < layers.length - 1) for (let o = 0; o < L.nout; o++) out[o] = out[o] > 0 ? out[o] : 0;
      else if (finalAct === 'tanh') for (let o = 0; o < L.nout; o++) out[o] = Math.tanh(out[o]);
      a = out;
    });
    return a;
  }
  const FREE_CELLS = new Set(['0,0', '1,0', '2,0', '2,1', '2,2', '1,2', '0,2']);
  function mazeFree(x, y, S) { S = S || 4; return FREE_CELLS.has(Math.floor((x + S / 2) / S) + ',' + Math.floor((y + S / 2) / S)); }
  function makeAgent(A) {
    const enc = unpackMLP(A.encoder), low = unpackMLP(A.low), hi = unpackMLP(A.hi), hyp = A.gp, S = A.maze.S;
    const encode = o => Array.from(forwardMLP(enc, o));
    function newRun(o) {
      const rng = o.rng || Math.random, T = o.T || A.meta.T, gain = A.meta.gain, k = A.meta.k;
      const st = { p: o.start.slice(), v: [0, 0], phase: o.phase0 === undefined ? rng() * 2 * Math.PI : o.phase0, t: 0 };
      const kf = new KalmanState(hyp);
      const run = { goal: o.goal.slice(), start: o.start.slice(), T, k, noise: o.noise, useZ: o.useZ !== false, hist: { true: [st.p.slice()], obs: [], f: [], z: [], v: [], sub: [], subT: [], act: [], dist: [] },
        done: false, firstReach: null, state: st };
      let prev = null, sub = null;
      const obsNow = () => [st.p[0] + o.noise * gauss(rng), st.p[1] + o.noise * gauss(rng), st.v[0], st.v[1], Math.cos(st.phase), Math.sin(st.phase)];
      let obs = obsNow();
      run.step = function () {
        if (run.done) return false;
        const f = encode(obs), d = prev ? eu(obs, prev) : 0, r = kf.step(d, f), z = r.mean;
        if (st.t % k === 0) {
          const ah = forwardMLP(hi, obs.concat(run.goal), null).slice(0, 2).map(v => Math.tanh(v) * A.hi.scale + A.hi.bias), base = run.useZ ? z : f;
          sub = base.map((b, i) => Math.max(-200, Math.min(200, b + ah[i])));
          run.hist.sub.push(sub.slice()); run.hist.subT.push(st.t);
        }
        const act = Array.from(forwardMLP(low, obs.concat(sub), 'tanh'));
        run.hist.obs.push(obs); run.hist.f.push(f); run.hist.z.push(z); run.hist.v.push(r.variance); run.hist.act.push(act);
        run.hist.dist.push(Math.hypot(z[0] - sub[0], z[1] - sub[1]));
        prev = obs;
        const a = act.map(v => Math.max(-1, Math.min(1, v)));
        st.v = [0.8 * st.v[0] + gain * a[0], 0.8 * st.v[1] + gain * a[1]];
        for (let ax = 0; ax < 2; ax++) { const q = st.p.slice(); q[ax] += st.v[ax]; if (mazeFree(q[0], q[1], S)) st.p = q; else st.v[ax] = 0; }
        st.phase += 2 * Math.hypot(st.v[0], st.v[1]); st.t++;
        run.hist.true.push(st.p.slice());
        if (run.firstReach === null && Math.hypot(st.p[0] - run.goal[0], st.p[1] - run.goal[1]) < 1.5) run.firstReach = st.t;
        obs = obsNow();
        if (st.t >= T) run.done = true;
        return true;
      };
      return run;
    }
    return { encode, newRun, enc, low, hi, hyp };
  }
  const api = { zeros, cholesky, cholSolve, solveL, matern32, kernelMat, gpFit, gpPredict, gpWeights, gpCov, priorCov, sample, sampleEps, mulberry32, gauss,
    psi, pinf, kalman, pathCoord, batchLast, batchEuclid, softplus, sigmoid, objective, objectiveGrad, hinge, hingeGrad, mlp, KalmanState, b64f32, unpackMLP, forwardMLP, mazeFree, makeAgent };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HLPS = api;
})(typeof window !== 'undefined' ? window : globalThis);
