/* livesim: the real-time circuit engine of the Schematic Studio (modified nodal analysis, Newton, trapezoidal rule).
 * Works in the browser and in Node. A circuit is a list of parts {t: type, p: [x1, y1, x2, y2], ...values}. */
(function (root) {
  "use strict";
  const VT = 0.02585;
  /* where the terminals of a part are, given its two points; u = along, v = across (one grid step each) */
  function pins(c) {
    const [x1, y1, x2, y2] = c.p, dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1), px = -dy, py = dx, f = c.flip ? -1 : 1;
    switch (c.t) {
      case "npn": case "pnp": case "nmos": case "pmos":          // [collector/drain, base/gate, emitter/source]
        return [[x2 - f * px, y2 - f * py], [x1, y1], [x2 + f * px, y2 + f * py]];
      case "opamp": case "comp":                                  // [+, -, out]
        return [[x1 + f * px, y1 + f * py], [x1 - f * px, y1 - f * py], [x2, y2]];
      case "and": case "or": case "nand": case "nor": case "xor":
        return [[x1 - px, y1 - py], [x1 + px, y1 + py], [x2, y2]];
      case "dff":                                                 // [D, clock, Q]
        return [[x1 - px, y1 - py], [x1 + px, y1 + py], [x2, y2]];
      case "pot": { const mx = Math.round((x1 + x2) / 2), my = Math.round((y1 + y2) / 2); return [[x1, y1], [x2, y2], [mx - f * px * 2, my - f * py * 2]]; }
      case "xfmr": { const q = 3 * f; return [[x1, y1], [x2, y2], [x1 + q * px, y1 + q * py], [x2 + q * px, y2 + q * py]]; }   // [primary start, end, secondary start, end]
      case "gnd": case "probe": return [[x1, y1]];
      default: return [[x1, y1], [x2, y2]];
    }
  }
  const DEF = {
    r: { R: 1000 }, c: { C: 1e-6 }, l: { L: 0.01 }, xfmr: { L: 0.01, L2: 0.01, K: 0.98 }, v: { V: 5 }, sine: { V: 5, f: 50 }, square: { V: 5, f: 100, duty: 50, ph: 0 }, i: { I: 0.001 },
    sw: { on: false }, push: { on: false }, d: { Is: 1e-14, n: 1.05 }, led: { Is: 1e-18, n: 1.9 }, zener: { Is: 1e-14, n: 1.05, Vz: 5.1 }, lamp: { R: 100 },
    npn: { beta: 100, Is: 1e-15 }, pnp: { beta: 100, Is: 1e-15 }, nmos: { Vt: 1.5, k: 0.02 }, pmos: { Vt: 1.5, k: 0.02 },
    opamp: { Vmax: 12, A: 1e5 }, comp: { Vmax: 5 }, pot: { R: 10000, k: 0.5 }, clock: { V: 5, f: 2 }, not: {}, and: {}, or: {}, nand: {}, nor: {}, xor: {}, dff: {}, gnd: {}, wire: {}, probe: {},
  };
  const SOURCES = new Set(["v", "sine", "square", "clock", "opamp", "comp", "not", "and", "or", "nand", "nor", "xor", "dff", "l", "xfmr"]);
  const LOGIC = new Set(["not", "and", "or", "nand", "nor", "xor", "dff"]);

  class Live {
    constructor(parts, dt) { this.parts = parts; this.dt = dt || 1e-5; this.t = 0; this.error = null; this.build(); }

    build() {
      const id = new Map(), par = [];
      const find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
      const node = (q) => { const k = q[0] + "," + q[1]; if (!id.has(k)) { id.set(k, par.length); par.push(par.length); } return id.get(k); };
      const raw = this.parts.map((c) => pins(c).map(node));
      this.parts.forEach((c, i) => { if (c.t === "wire") par[find(raw[i][0])] = find(raw[i][1]); });
      // a wire also touches every terminal that it runs over
      const all = [...id.keys()].map((k) => k.split(",").map(Number));
      this.parts.forEach((c, i) => {
        if (c.t !== "wire") return; const [x1, y1, x2, y2] = c.p, L = Math.hypot(x2 - x1, y2 - y1);
        for (const [x, y] of all) if (Math.abs((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)) < 1e-9 && Math.hypot(x - x1, y - y1) + Math.hypot(x - x2, y - y2) < L + 1e-9) par[find(id.get(x + "," + y))] = find(raw[i][0]);
      });
      const gnds = []; this.parts.forEach((c, i) => { if (c.t === "gnd") gnds.push(find(raw[i][0])); });
      gnds.slice(1).forEach((g) => { par[find(g)] = find(gnds[0]); });
      // without a ground symbol the minus pole of the first source is the reference
      let ref = gnds.length ? find(gnds[0]) : -1;
      if (ref < 0) { const k = this.parts.findIndex((c) => ["v", "sine", "square", "clock"].includes(c.t)); if (k >= 0) ref = find(raw[k][0]); else if (par.length) ref = find(0); }
      const num = new Map([[ref, -1]]); let n = 0;
      const nr = (a) => { const r = find(a); if (!num.has(r)) num.set(r, n++); return num.get(r); };
      this.nodes = raw.map((r) => r.map(nr));
      this.at = id; this.nodeOf = (x, y) => { const k = id.get(x + "," + y); return k === undefined ? undefined : nr(k); };
      this.nv = n;
      this.st = this.parts.map((c, i) => {
        const s = { v: 0, i: 0, g: 0, br: -1, d: 0, q: 0, dq: 0, ck: 0, old: (this.st && this.st[i] && this.keep) ? this.st[i].old : null };
        if (SOURCES.has(c.t)) s.br = n++;
        if (c.t === "xfmr") { n++; s.i2 = s.v2 = 0; }
        return s;
      });
      this.n = n; this.x = new Float64Array(n + 1); this.A = Array.from({ length: n }, () => new Float64Array(n + 1));
      this.nonlin = this.parts.some((c) => ["d", "led", "zener", "npn", "pnp", "nmos", "pmos", "opamp", "comp"].includes(c.t));
    }
    V(k) { return k < 0 ? 0 : this.x[k]; }
    volt(i, a, b) { const n = this.nodes[i]; return this.V(n[a]) - (b === undefined ? 0 : this.V(n[b])); }

    G(a, b, g) { const A = this.A; if (a >= 0) { A[a][a] += g; if (b >= 0) { A[a][b] -= g; A[b][a] -= g; } } if (b >= 0) A[b][b] += g; }
    J(a, b, i) { const N = this.n; if (a >= 0) this.A[a][N] -= i; if (b >= 0) this.A[b][N] += i; }          // a current i from a to b through the part
    E(br, a, b, v) { const A = this.A; if (a >= 0) { A[a][br] += 1; A[br][a] += 1; } if (b >= 0) { A[b][br] -= 1; A[br][b] -= 1; } A[br][this.n] += v; }
    VC(a, b, c, d, g) { const A = this.A; const f = (r, k, v) => { if (r >= 0 && k >= 0) A[r][k] += v; }; f(a, c, g); f(a, d, -g); f(b, c, -g); f(b, d, g); }

    junction(s, k, v, vt, is) {                                   // limits the step of a junction voltage, as SPICE does
      const o = s["j" + k] === undefined ? 0 : s["j" + k], crit = vt * Math.log(vt / (Math.SQRT2 * is));
      let u = v;
      if (v > crit && Math.abs(v - o) > 2 * vt) u = o > 0 ? (1 + (v - o) / vt > 0 ? o + vt * Math.log(1 + (v - o) / vt) : crit) : vt * Math.log(Math.max(v / vt, 1e-9));
      if (Math.abs(u - v) > 1e-6) this.settled = false;
      s["j" + k] = u; return u;
    }
    diode(a, b, is, vt, s, k) {
      const u = this.junction(s, k, this.V(a) - this.V(b), vt, is), e = Math.exp(Math.min(u / vt, 80)), g = is * e / vt + 1e-12, i = is * (e - 1) + 1e-12 * u;
      this.G(a, b, g); this.J(a, b, i - g * u); return i;
    }

    stamp(dt, t, trap) {
      const f = trap ? 2 : 1;
      this.parts.forEach((c, k) => {
        const n = this.nodes[k], s = this.st[k];
        switch (c.t) {
          case "r": case "lamp": this.G(n[0], n[1], 1 / Math.max(c.R, 1e-6)); break;
          case "pot": { const R = Math.max(c.R, 1); this.G(n[0], n[2], 1 / Math.max(R * c.k, 1e-3)); this.G(n[2], n[1], 1 / Math.max(R * (1 - c.k), 1e-3)); break; }
          case "sw": case "push": this.G(n[0], n[1], c.on ? 1e3 : 1e-9); break;
          case "c": { const g = f * c.C / dt; this.G(n[0], n[1], g); this.J(n[0], n[1], -(g * s.v + (trap ? s.i : 0))); break; }
          case "l": { const r = f * c.L / dt; this.E(s.br, n[0], n[1], -(r * s.i + (trap ? s.v : 0))); this.A[s.br][s.br] -= r; break; }
          case "xfmr": {                                             // two coupled coils: v1 = L di1/dt + M di2/dt, v2 = M di1/dt + L2 di2/dt
            const a = f / dt, M = Math.min(Math.max(c.K, 0), 0.9999) * Math.sqrt(c.L * c.L2), b = s.br, A = this.A;
            this.E(b, n[0], n[1], -a * (c.L * s.i + M * s.i2) - (trap ? s.v : 0)); this.E(b + 1, n[2], n[3], -a * (M * s.i + c.L2 * s.i2) - (trap ? s.v2 : 0));
            A[b][b] -= a * c.L; A[b][b + 1] -= a * M; A[b + 1][b] -= a * M; A[b + 1][b + 1] -= a * c.L2; this.G(n[1], n[3], 1e-9); break;
          }
          case "v": this.E(s.br, n[1], n[0], c.V); break;         // the second point is the plus pole
          case "sine": this.E(s.br, n[1], n[0], c.V * Math.sin(2 * Math.PI * c.f * t)); break;
          case "square": this.E(s.br, n[1], n[0], (t * c.f + 1 - ((c.ph || 0) / 360) % 1) % 1 < c.duty / 100 ? c.V : 0); break;
          case "clock": this.E(s.br, n[1], n[0], (t * c.f) % 1 < 0.5 ? c.V : 0); break;
          case "i": this.J(n[0], n[1], c.I); break;
          case "d": case "led": s.cur = this.diode(n[0], n[1], c.Is, c.n * VT, s, 0); break;
          case "zener": {
            s.cur = this.diode(n[0], n[1], c.Is, c.n * VT, s, 0);
            const vz = VT * 2, u = this.junction(s, 1, -(this.V(n[0]) - this.V(n[1])) - c.Vz + 0.6, vz, 1e-8), e = Math.exp(Math.min(u / vz, 80)), g = 1e-8 * e / vz, i = 1e-8 * e;
            this.G(n[0], n[1], g); this.J(n[1], n[0], i - g * (u + c.Vz - 0.6)); s.cur -= i; break;
          }
          case "npn": case "pnp": {
            const p = c.t === "npn" ? 1 : -1, [C, B, E] = n, bf = c.beta, br = 2, is = c.Is;
            const be = this.junction(s, 0, p * (this.V(B) - this.V(E)), VT, is), bc = this.junction(s, 1, p * (this.V(B) - this.V(C)), VT, is);
            const ef = Math.exp(Math.min(be / VT, 80)), er = Math.exp(Math.min(bc / VT, 80)), i1 = is * (ef - 1), i2 = is * (er - 1), g1 = is * ef / VT + 1e-12, g2 = is * er / VT + 1e-12;
            const q = 1 + Math.max(0, -bc) / 100, ic = (i1 - i2) * q - i2 / br, ib = i1 / bf + i2 / br;
            this.G(B, E, g1 / bf); this.J(B, E, p * (i1 / bf - g1 / bf * be));
            this.G(B, C, g2 / br); this.J(B, C, p * (i2 / br - g2 / br * bc));
            this.VC(C, E, B, E, g1 * q); this.VC(C, E, B, C, -g2 * q - (bc < 0 ? (i1 - i2) / 100 : 0));
            this.J(C, E, p * ((i1 - i2) * q - g1 * q * be + (g2 * q + (bc < 0 ? (i1 - i2) / 100 : 0)) * bc));
            s.cur = p * ic; s.ib = p * ib; break;
          }
          case "nmos": case "pmos": {
            const p = c.t === "nmos" ? 1 : -1; let [D, Gt, S] = n;
            if (p * (this.V(D) - this.V(S)) < 0) [D, S] = [S, D];
            const vgs = p * (this.V(Gt) - this.V(S)), vds = p * (this.V(D) - this.V(S)), ov = vgs - c.Vt, lam = 0.01;
            let i = 0, gm = 0, gd = 1e-10;
            if (ov > 0) {
              if (vds < ov) { i = c.k * (ov * vds - vds * vds / 2) * (1 + lam * vds); gm = c.k * vds * (1 + lam * vds); gd += c.k * (ov - vds) * (1 + lam * vds) + c.k * (ov * vds - vds * vds / 2) * lam; }
              else { i = c.k * ov * ov / 2 * (1 + lam * vds); gm = c.k * ov * (1 + lam * vds); gd += c.k * ov * ov / 2 * lam; }
            }
            this.G(D, S, gd); this.VC(D, S, Gt, S, gm); this.J(D, S, p * (i - gm * vgs - gd * vds));
            s.cur = p * i * (D === n[0] ? 1 : -1); break;
          }
          case "opamp": {
            const vm = c.Vmax, d = this.V(n[0]) - this.V(n[1]) + 5e-5, w = vm / c.A, y = Math.tanh(d / w) * vm, g = Math.max(c.A * (1 - (y / vm) ** 2), 1e-3);
            const A = this.A, b = s.br; if (n[2] >= 0) { A[n[2]][b] += 1; A[b][n[2]] += 1; }
            if (n[0] >= 0) A[b][n[0]] -= g; if (n[1] >= 0) A[b][n[1]] += g; A[b][b] -= 1; A[b][this.n] += y - g * (d - 5e-5); break;       // 1 ohm output resistance, 50 microvolts of offset as in a real part
          }
          case "comp": {
            const d = this.V(n[0]) - this.V(n[1]), y = c.Vmax / (1 + Math.exp(-Math.max(-60, Math.min(60, d / 1e-3)))), g = Math.max(y * (1 - y / c.Vmax) / 1e-3, 0);
            const A = this.A, b = s.br; if (n[2] >= 0) { A[n[2]][b] += 1; A[b][n[2]] += 1; }
            if (n[0] >= 0) A[b][n[0]] -= g; if (n[1] >= 0) A[b][n[1]] += g; A[b][b] -= 10; A[b][this.n] += y - g * d; break;
          }
          default: if (LOGIC.has(c.t)) { const o = n[n.length - 1]; const A = this.A, b = s.br; if (o >= 0) { A[o][b] += 1; A[b][o] += 1; } A[b][b] -= 20; A[b][this.n] += s.q * 5; }
        }
      });
      for (let k = 0; k < this.nv; k++) this.A[k][k] += 1e-12;
    }

    solve() {
      const A = this.A, N = this.n;
      for (let c = 0; c < N; c++) {
        let p = c, m = Math.abs(A[c][c]);
        for (let r = c + 1; r < N; r++) { const v = Math.abs(A[r][c]); if (v > m) { m = v; p = r; } }
        if (m < 1e-18) return null;
        if (p !== c) { const t = A[p]; A[p] = A[c]; A[c] = t; }
        const P = A[c], d = P[c];
        for (let r = c + 1; r < N; r++) { const R = A[r]; if (R[c] !== 0) { const q = R[c] / d; for (let k = c; k <= N; k++) R[k] -= q * P[k]; } }
      }
      const x = new Float64Array(N + 1);
      for (let r = N - 1; r >= 0; r--) { let s = A[r][N]; for (let k = r + 1; k < N; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
      return x;
    }

    logic() {                                                     // gates react one step later: a natural small delay
      this.parts.forEach((c, k) => {
        if (!LOGIC.has(c.t)) return;
        const s = this.st[k], n = this.nodes[k], h = (j) => this.V(n[j]) > 2.5 ? 1 : 0;
        switch (c.t) {
          case "not": s.q = 1 - h(0); break;
          case "and": s.q = h(0) & h(1); break; case "nand": s.q = 1 - (h(0) & h(1)); break;
          case "or": s.q = h(0) | h(1); break; case "nor": s.q = 1 - (h(0) | h(1)); break; case "xor": s.q = h(0) ^ h(1); break;
          case "dff": { const ck = h(1); if (ck && !s.ck) s.q = s.dq; s.ck = ck; s.dq = h(0); }
        }
      });
    }

    step(dt) {
      dt = dt || this.dt;
      // after a switch has moved, two steps of backward Euler: the trapezoidal rule would ring in very fast circuits
      let sw = ""; for (const c of this.parts) if (c.on !== undefined) sw += c.on ? 1 : 0;
      if (sw !== this.sw) { this.sw = sw; this.euler = 2; }
      const t = this.t + dt, trap = this.t > 0 && this.smooth && !this.euler, old = this.x; if (this.euler) this.euler--;
      let ok = false;
      for (let it = 0; it < 80; it++) {
        for (const r of this.A) r.fill(0);
        this.settled = true; this.stamp(dt, t, trap);
        const y = this.solve();
        if (!y) { this.error = "The circuit has no unique solution: a short circuit across a voltage source, or a part that floats?"; return false; }
        let e = 0; for (let k = 0; k < this.nv; k++) e = Math.max(e, Math.abs(y[k] - this.x[k]));
        const mos = it > 8 && e > 0.5 ? 0.5 / e : 1;
        if (mos < 1) for (let k = 0; k < this.n; k++) y[k] = this.x[k] + (y[k] - this.x[k]) * mos;
        this.x = y;
        if (!this.nonlin || (e < 1e-5 && this.settled && it)) { ok = true; break; }
      }
      if (!ok && dt <= this.dt / 4096 && (this.bad = (this.bad || 0) + 1) > 40) { this.error = "The simulation finds no solution. Try a smaller time step, or a small capacitor at the output of an amplifier with feedback."; return false; }
      if (!ok && dt > this.dt / 4096) {                            // halve the step where Newton fails
        this.x = old; this.smooth = false; return this.step(dt / 4) && this.step(dt / 4) && this.step(dt / 4) && this.step(dt / 4);
      }
      this.parts.forEach((c, k) => {
        const s = this.st[k], n = this.nodes[k];
        if (c.t === "c") { const u = this.V(n[0]) - this.V(n[1]), f = trap ? 2 : 1; s.i = f * c.C / dt * (u - s.v) - (trap ? s.i : 0); s.v = u; }
        else if (c.t === "l" || c.t === "xfmr") { s.i = this.x[s.br]; s.v = this.V(n[0]) - this.V(n[1]); if (c.t === "xfmr") { s.i2 = this.x[s.br + 1]; s.v2 = this.V(n[2]) - this.V(n[3]); } }
      });
      this.t = t; this.smooth = true; this.logic(); this.error = null;
      if (!isFinite(this.x[0]) && this.n) { this.error = "The simulation ran away. Try a smaller time step."; return false; }
      return true;
    }
    /* current through a part, from its first to its second point (collector, drain current for transistors) */
    current(k) {
      const c = this.parts[k], s = this.st[k], n = this.nodes[k];
      switch (c.t) {
        case "r": case "lamp": return (this.V(n[0]) - this.V(n[1])) / c.R;
        case "sw": case "push": return (this.V(n[0]) - this.V(n[1])) * (c.on ? 1e3 : 1e-9);
        case "pot": return (this.V(n[0]) - this.V(n[2])) / Math.max(c.R * c.k, 1e-3);
        case "c": case "l": case "xfmr": return s.i;
        case "v": case "sine": case "square": case "clock": return -this.x[s.br];
        case "i": return c.I;
        case "opamp": case "comp": return -this.x[s.br];
        case "gnd": case "wire": case "probe": return 0;
        default: return LOGIC.has(c.t) ? -this.x[s.br] : s.cur || 0;
      }
    }
    voltage(k) { const n = this.nodes[k], c = this.parts[k]; if (c.t === "probe" || c.t === "wire" || LOGIC.has(c.t) || c.t === "opamp" || c.t === "comp") return this.V(n[n.length - 1]); if (["npn", "pnp", "nmos", "pmos"].includes(c.t)) return this.V(n[0]) - this.V(n[2]); if (n.length < 2) return this.V(n[0]); return ["v", "sine", "square", "clock"].includes(c.t) ? this.V(n[1]) - this.V(n[0]) : this.V(n[0]) - this.V(n[1]); }

    /* the same circuit as a SPICE netlist */
    netlist() {
      const nm = (k) => k < 0 ? "0" : "n" + (k + 1), num = {}, out = [], models = new Set();
      const e = (x) => { const u = [[1e6, "meg"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "u"], [1e-9, "n"], [1e-12, "p"]]; if (!x) return "0"; for (const [m, s] of u) if (Math.abs(x) >= m * 0.9999) return +(x / m).toPrecision(4) + s; return x.toExponential(3); };
      this.parts.forEach((c, k) => {
        const n = this.nodes[k].map(nm), N = (l) => l + (num[l] = (num[l] || 0) + 1);
        switch (c.t) {
          case "r": case "lamp": out.push(`${N("R")} ${n[0]} ${n[1]} ${e(c.R)}`); break;
          case "pot": out.push(`${N("R")} ${n[0]} ${n[2]} ${e(Math.max(c.R * c.k, 1))}`, `${N("R")} ${n[2]} ${n[1]} ${e(Math.max(c.R * (1 - c.k), 1))}`); break;
          case "sw": case "push": out.push(`${N("R")} ${n[0]} ${n[1]} ${c.on ? "1m" : "1000meg"}`); break;
          case "c": out.push(`${N("C")} ${n[0]} ${n[1]} ${e(c.C)}`); break;
          case "xfmr": { const a = N("L"), b = N("L"); out.push(`${a} ${n[0]} ${n[1]} ${e(c.L)}`, `${b} ${n[2]} ${n[3]} ${e(c.L2)}`, `${N("K")} ${a} ${b} ${c.K}`); break; }
          case "l": out.push(`${N("L")} ${n[0]} ${n[1]} ${e(c.L)}`); break;
          case "v": out.push(`${N("V")} ${n[1]} ${n[0]} ${c.V}`); break;
          case "sine": out.push(`${N("V")} ${n[1]} ${n[0]} sin(0 ${c.V} ${c.f}) ac 1`); break;
          case "square": case "clock": { const T = 1 / c.f, w = T * (c.t === "clock" ? 0.5 : c.duty / 100); out.push(`${N("V")} ${n[1]} ${n[0]} pulse(0 ${c.V} ${e(T * (c.ph || 0) / 360)} ${e(T / 1000)} ${e(T / 1000)} ${e(w)} ${e(T)})`); break; }
          case "i": out.push(`${N("I")} ${n[0]} ${n[1]} ${e(c.I)}`); break;
          case "d": case "led": case "zener": { const m = c.t === "d" ? "DX" : c.t === "led" ? "DLED" : "DZ" + String(c.Vz).replace(".", "V"); models.add(`.model ${m} D(is=${c.Is} n=${c.n}${c.t === "zener" ? " bv=" + c.Vz : ""})`); out.push(`${N("D")} ${n[0]} ${n[1]} ${m}`); break; }
          case "npn": case "pnp": models.add(`.model Q${c.t.toUpperCase()} ${c.t.toUpperCase()}(is=${c.Is} bf=${c.beta} br=2 vaf=100)`); out.push(`${N("Q")} ${n[0]} ${n[1]} ${n[2]} Q${c.t.toUpperCase()}`); break;
          case "nmos": case "pmos": models.add(`.model M${c.t.toUpperCase()} ${c.t.toUpperCase()}(vto=${c.t === "nmos" ? c.Vt : -c.Vt} kp=${c.k} lambda=0.01)`); out.push(`${N("M")} ${n[0]} ${n[1]} ${n[2]} ${n[2]} M${c.t.toUpperCase()} w=1u l=1u`); break;
          case "opamp": out.push(`${N("B")} ${n[2]} 0 v = ${c.Vmax}*tanh((v(${n[0]}) - v(${n[1]}))*${c.A / c.Vmax})`); break;
          case "comp": out.push(`${N("B")} ${n[2]} 0 v = ${c.Vmax}*(1+tanh((v(${n[0]}) - v(${n[1]}))*500))/2`); break;
          case "not": out.push(`${N("B")} ${n[1]} 0 v = 5*u(2.5 - v(${n[0]}))`); break;
          case "and": out.push(`${N("B")} ${n[2]} 0 v = 5*u(v(${n[0]})-2.5)*u(v(${n[1]})-2.5)`); break;
          case "nand": out.push(`${N("B")} ${n[2]} 0 v = 5*(1-u(v(${n[0]})-2.5)*u(v(${n[1]})-2.5))`); break;
          case "or": case "nor": case "xor": case "dff": out.push(`* ${c.t} gate at ${n.join(" ")}: not translated`); break;
        }
      });
      return out.concat([...models]).join("\n") + "\n";
    }
  }
  root.LiveSim = { Live, pins, DEF, LOGIC };
  if (typeof module !== "undefined") module.exports = root.LiveSim;
})(typeof window !== "undefined" ? window : globalThis);
