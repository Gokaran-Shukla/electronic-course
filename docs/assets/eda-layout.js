/* Layout engine of the VLSI House suite: design rules, extraction with parasitics, layout versus schematic, GDSII in and out,
   parametric devices and an SRAM array generator. No user interface in here; runs in the browser and in Node. MIT License.
   Shapes: {l: layer, x0, y0, x1, y1} in nanometres; labels: {l: layer, t: name, x, y}. */
(function (root) {
  "use strict";
  const LAYERS = [["nwell", 1, "#c9b458", "n-well"], ["diff", 2, "#4caf50", "active area"], ["poly", 3, "#e4476a", "polysilicon"], ["pplus", 14, "#f0a35e", "p+ implant"], ["contact", 4, "#222222", "contact"],
    ["metal1", 5, "#3f7fd6", "metal 1"], ["via1", 6, "#10243f", "via 1"], ["metal2", 7, "#a05ad0", "metal 2"], ["via2", 8, "#3a1450", "via 2"], ["metal3", 9, "#e08a2e", "metal 3"], ["res", 15, "#8d6e63", "resistor marker"]]
    .map(([id, gds, color, name], i) => ({ id, gds, color, name, bit: 1 << i }));
  const BIT = {}; LAYERS.forEach((l) => (BIT[l.id] = l.bit));
  const GDS = {}; LAYERS.forEach((l) => (GDS[l.gds] = l.id));
  // the teaching process "tiny130": all lengths in nm
  const RULES = { width: { nwell: 800, diff: 200, poly: 130, pplus: 280, metal1: 200, metal2: 200, metal3: 200 }, space: { nwell: 800, diff: 240, poly: 180, pplus: 240, contact: 180, metal1: 200, via1: 200, metal2: 200, via2: 200, metal3: 200 },
    size: { contact: 160, via1: 200, via2: 200 }, endcap: 160, gateContact: 100, polyDiff: 80, wellP: 240, wellN: 240, wellTap: 120, implant: 80, encContact: { diff: 60, poly: 60, metal1: 40 }, encVia: 40 };
  const RS = { poly: 200, nwell: 900 };                                            // ohms per square (poly without silicide, under the marker)
  const CAP = { poly: [100, 55], metal1: [38, 45], metal2: [19, 40], metal3: [13, 35] };      // aF per um2 and aF per um of edge
  const COUPLE = 17;                                                               // aF: times length / gap, between neighbours in one layer
  const R = (l, x0, y0, x1, y1) => ({ l, x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });
  const T = (l, t, x, y) => ({ l, t, x, y });
  const uniq = (a) => { a.sort((p, q) => p - q); let n = 0; const o = []; for (const v of a) if (!n || v !== o[n - 1]) { o.push(v); n++; } return o; };
  const find = (a, v) => { let lo = 0, hi = a.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; } return lo; };   // last index with a[i] <= v

  /* All edges of all shapes cut the plane into cells. Each cell knows by one bit per layer what covers it. */
  class Grid {
    constructor(shapes) {
      const s = shapes.filter((r) => BIT[r.l] && r.x1 > r.x0 && r.y1 > r.y0);
      this.xs = uniq(s.flatMap((r) => [r.x0, r.x1])); this.ys = uniq(s.flatMap((r) => [r.y0, r.y1]));
      this.nx = Math.max(0, this.xs.length - 1); this.ny = Math.max(0, this.ys.length - 1);
      if (this.nx * this.ny > 3e7) throw new Error("This layout is too large for the checker (more than 30 million cells of the edge grid).");
      this.m = new Uint16Array(this.nx * this.ny); this.shapes = s;
      const ix = new Map(this.xs.map((v, i) => [v, i])), iy = new Map(this.ys.map((v, i) => [v, i]));
      for (const r of s) { const a = ix.get(r.x0), b = ix.get(r.x1), bit = BIT[r.l]; for (let j = iy.get(r.y0), J = iy.get(r.y1); j < J; j++) for (let i = a, o = j * this.nx; i < b; i++) this.m[o + i] |= bit; }
    }
    at(x, y) { if (!this.nx || x < this.xs[0] || x > this.xs[this.nx] || y < this.ys[0] || y > this.ys[this.ny]) return -1; return Math.min(find(this.ys, y), this.ny - 1) * this.nx + Math.min(find(this.xs, x), this.nx - 1); }
    /* connected areas of all cells for which ok(mask) holds; same(a, b) may keep different kinds apart */
    areas(ok, kind) {
      const id = new Int32Array(this.m.length).fill(-1), out = [], nx = this.nx, stack = [];
      for (let s = 0; s < this.m.length; s++) {
        if (id[s] >= 0 || !ok(this.m[s])) continue;
        const k = kind ? kind(this.m[s]) : 0, c = { id: out.length, kind: k, cells: 0, area: 0, x0: 1e15, y0: 1e15, x1: -1e15, y1: -1e15, first: s }; id[s] = c.id; stack.push(s);
        while (stack.length) {
          const p = stack.pop(), i = p % nx, j = (p - i) / nx; c.cells++; c.area += (this.xs[i + 1] - this.xs[i]) * (this.ys[j + 1] - this.ys[j]);
          if (this.xs[i] < c.x0) c.x0 = this.xs[i]; if (this.xs[i + 1] > c.x1) c.x1 = this.xs[i + 1]; if (this.ys[j] < c.y0) c.y0 = this.ys[j]; if (this.ys[j + 1] > c.y1) c.y1 = this.ys[j + 1];
          const go = (q) => { if (id[q] < 0 && ok(this.m[q]) && (!kind || kind(this.m[q]) === k)) { id[q] = c.id; stack.push(q); } };
          if (i) go(p - 1); if (i + 1 < nx) go(p + 1); if (j) go(p - nx); if (j + 1 < this.ny) go(p + nx);
        }
        out.push(c);
      }
      return { id, list: out };
    }
    /* visit the cells that overlap a rectangle */
    over(x0, y0, x1, y1, f) {
      if (!this.nx) return; const a = Math.max(0, find(this.xs, x0)), c = Math.max(0, find(this.ys, y0));
      for (let j = c; j < this.ny && this.ys[j] < y1; j++) { if (this.ys[j + 1] <= y0) continue; for (let i = a; i < this.nx && this.xs[i] < x1; i++) { if (this.xs[i + 1] <= x0) continue; f(this.m[j * this.nx + i], (Math.min(x1, this.xs[i + 1]) - Math.max(x0, this.xs[i])) * (Math.min(y1, this.ys[j + 1]) - Math.max(y0, this.ys[j])), j * this.nx + i); } }
    }
    covered(x0, y0, x1, y1, ok) { let a = 0; this.over(x0, y0, x1, y1, (m, s) => { if (ok(m)) a += s; }); return a >= (x1 - x0) * (y1 - y0) - 0.5; }
    touches(x0, y0, x1, y1, ok) { let hit = false; this.over(x0, y0, x1, y1, (m) => { if (ok(m)) hit = true; }); return hit; }
  }

  /* ------------------------------------------------------------------ design-rule check */
  function drc(shapes, rules) {
    const K = rules || RULES, g = new Grid(shapes), bad = [], { xs, ys, nx, ny, m } = g, NAME = {}; LAYERS.forEach((l) => (NAME[l.id] = l.name));
    const add = (rule, text, x0, y0, x1, y1) => { if (bad.length < 500) bad.push({ rule, text, x0, y0, x1, y1 }); };
    const merge = (list, f) => { list.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1 || a.y0 - b.y0); let c = null; for (const v of list) { if (c && c.x0 === v.x0 && c.x1 === v.x1 && c.y1 === v.y0) c.y1 = v.y1; else { if (c) f(c); c = { ...v }; } } if (c) f(c); };
    const scan = (bit, width, space, l) => {
      const thin = [], near = [];
      for (let j = 0; j < ny; j++) { let on = 0, start = 0, end = -1e15; for (let i = 0; i <= nx; i++) { const v = i < nx && (m[j * nx + i] & bit); if (v && !on) { start = xs[i]; if (space && start - end < space) near.push({ x0: end, x1: start, y0: ys[j], y1: ys[j + 1] }); } if (!v && on) { end = xs[i]; if (width && end - start < width) thin.push({ x0: start, x1: end, y0: ys[j], y1: ys[j + 1] }); } on = v; } }
      const thinY = [], nearY = [];
      for (let i = 0; i < nx; i++) { let on = 0, start = 0, end = -1e15; for (let j = 0; j <= ny; j++) { const v = j < ny && (m[j * nx + i] & bit); if (v && !on) { start = ys[j]; if (space && start - end < space) nearY.push({ x0: end, x1: start, y0: xs[i], y1: xs[i + 1] }); } if (!v && on) { end = ys[j]; if (width && end - start < width) thinY.push({ x0: start, x1: end, y0: xs[i], y1: xs[i + 1] }); } on = v; } }
      merge(thin, (v) => add(l + ".width", `${NAME[l]} is ${v.x1 - v.x0} nm wide; at least ${width}`, v.x0, v.y0, v.x1, v.y1)); merge(thinY, (v) => add(l + ".width", `${NAME[l]} is ${v.x1 - v.x0} nm high; at least ${width}`, v.y0, v.x0, v.y1, v.x1));
      merge(near, (v) => add(l + ".space", `gap of ${v.x1 - v.x0} nm in ${NAME[l]}; at least ${space}`, v.x0, v.y0, v.x1, v.y1)); merge(nearY, (v) => add(l + ".space", `gap of ${v.x1 - v.x0} nm in ${NAME[l]}; at least ${space}`, v.y0, v.x0, v.y1, v.x1));
    };
    for (const l of LAYERS) if (K.width[l.id] || K.space[l.id]) scan(l.bit, K.width[l.id], K.space[l.id], l.id);
    // corner to corner: the only distance that rows and columns don't see
    for (const l of Object.keys(K.space)) {
      const r = g.shapes.filter((s) => s.l === l).sort((a, b) => a.x0 - b.x0), d = K.space[l];
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length && r[j].x0 < r[i].x1 + d; j++) { const dx = r[j].x0 - r[i].x1, dy = r[j].y0 >= r[i].y1 ? r[j].y0 - r[i].y1 : r[i].y0 - r[j].y1; if (dx > 0 && dy > 0 && dx * dx + dy * dy < d * d) { const a = r[j].y0 >= r[i].y1 ? r[i].y1 : r[j].y1; if (!g.touches(r[i].x1, a, r[j].x0, a + dy, (q) => q & BIT[l])) add(l + ".space", `corners ${Math.round(Math.hypot(dx, dy))} nm apart in ${NAME[l]}; at least ${d}`, r[i].x1, a, r[j].x0, a + dy); } }
    }
    const D = BIT.diff, P = BIT.poly;
    const holes = (l, f) => g.areas((q) => q & BIT[l]).list.forEach((c) => { const s = K.size[l]; if (c.x1 - c.x0 !== s || c.y1 - c.y0 !== s) add(l + ".size", `a ${NAME[l]} is exactly ${s} x ${s} nm; this one is ${c.x1 - c.x0} x ${c.y1 - c.y0}`, c.x0, c.y0, c.x1, c.y1); f(c); });
    const enc = (c, e, l, by) => { if (!g.covered(c.x0 - e, c.y0 - e, c.x1 + e, c.y1 + e, (q) => q & BIT[by])) add(`${l}.${by}`, `${NAME[by]} must cover the ${NAME[l]} with ${e} nm on all sides`, c.x0 - e, c.y0 - e, c.x1 + e, c.y1 + e); };
    holes("contact", (c) => {
      const q = m[c.first]; enc(c, K.encContact.metal1, "contact", "metal1");
      if (q & P && q & D) add("contact.gate", "a contact on a gate destroys the thin oxide", c.x0, c.y0, c.x1, c.y1);
      else if (q & P) enc(c, K.encContact.poly, "contact", "poly");
      else if (q & D) { enc(c, K.encContact.diff, "contact", "diff"); const e = K.gateContact; if (g.touches(c.x0 - e, c.y0 - e, c.x1 + e, c.y1 + e, (z) => (z & P) && (z & D))) add("contact.togate", `contact closer than ${e} nm to a gate`, c.x0 - e, c.y0 - e, c.x1 + e, c.y1 + e); }
      else add("contact.nothing", "this contact ends in the oxide: neither poly nor active area below", c.x0, c.y0, c.x1, c.y1);
    });
    holes("via1", (c) => { enc(c, K.encVia, "via1", "metal1"); enc(c, K.encVia, "via1", "metal2"); }); holes("via2", (c) => { enc(c, K.encVia, "via2", "metal2"); enc(c, K.encVia, "via2", "metal3"); });
    // gates: poly must stick out, or source and drain are connected around its end
    const gates = g.areas((q) => (q & P) && (q & D));
    for (const c of gates.list) {
      const h = g.touches(c.x0 - 1, c.y0, c.x0, c.y1, (q) => (q & D) && !(q & P)) || g.touches(c.x1, c.y0, c.x1 + 1, c.y1, (q) => (q & D) && !(q & P)), e = K.endcap;
      if (h) { if (!g.covered(c.x0, c.y1, c.x1, c.y1 + e, (q) => q & P)) add("poly.endcap", `poly must stick out ${e} nm over the active area`, c.x0, c.y1, c.x1, c.y1 + e); if (!g.covered(c.x0, c.y0 - e, c.x1, c.y0, (q) => q & P)) add("poly.endcap", `poly must stick out ${e} nm over the active area`, c.x0, c.y0 - e, c.x1, c.y0); }
      else { if (!g.covered(c.x1, c.y0, c.x1 + e, c.y1, (q) => q & P)) add("poly.endcap", `poly must stick out ${e} nm over the active area`, c.x1, c.y0, c.x1 + e, c.y1); if (!g.covered(c.x0 - e, c.y0, c.x0, c.y1, (q) => q & P)) add("poly.endcap", `poly must stick out ${e} nm over the active area`, c.x0 - e, c.y0, c.x0, c.y1); }
    }
    // poly beside active area
    const near = (n1, n2, get, A, B, flip) => { for (let j = 0; j < n1; j++) { let last = 0, end = 0; for (let i = 0; i < n2; i++) { const q = get(i, j) & (D | P); if (!q) continue; if (last && A[i] - end > 0 && A[i] - end < K.polyDiff && ((last & D && q === P) || (last === P && q & D))) flip ? add("poly.diff", `poly beside active area: at least ${K.polyDiff} nm`, B[j], end, B[j + 1], A[i]) : add("poly.diff", `poly beside active area: at least ${K.polyDiff} nm`, end, B[j], A[i], B[j + 1]); last = q; end = A[i + 1]; } } };
    near(ny, nx, (i, j) => m[j * nx + i], xs, ys, false); near(nx, ny, (j, i) => m[j * nx + i], ys, xs, true);
    // wells and implants around each piece of active area
    for (const r of g.shapes.filter((s) => s.l === "diff")) {
      const W = (q) => q & BIT.nwell, I = (q) => q & BIT.pplus, inWell = g.touches(r.x0, r.y0, r.x1, r.y1, W), imp = g.touches(r.x0, r.y0, r.x1, r.y1, I);
      if (imp && !g.covered(r.x0 - K.implant, r.y0 - K.implant, r.x1 + K.implant, r.y1 + K.implant, I)) { if (!g.covered(r.x0, r.y0, r.x1, r.y1, I) || !g.covered(r.x0 - K.implant, r.y0 - K.implant, r.x1 + K.implant, r.y1 + K.implant, (q) => q & (BIT.pplus | D))) add("pplus.diff", `the p+ implant must cover the active area with ${K.implant} nm`, r.x0 - K.implant, r.y0 - K.implant, r.x1 + K.implant, r.y1 + K.implant); }
      if (inWell) { const e = imp ? K.wellP : K.wellTap; if (!g.covered(r.x0 - e, r.y0 - e, r.x1 + e, r.y1 + e, W)) add("nwell.diff", `the n-well must surround this active area with ${e} nm`, r.x0 - e, r.y0 - e, r.x1 + e, r.y1 + e); }
      else if (!imp && g.touches(r.x0 - K.wellN, r.y0 - K.wellN, r.x1 + K.wellN, r.y1 + K.wellN, W)) add("nwell.space", `n+ active area at least ${K.wellN} nm away from the n-well`, r.x0 - K.wellN, r.y0 - K.wellN, r.x1 + K.wellN, r.y1 + K.wellN);
    }
    return bad;
  }

  /* ------------------------------------------------------------------ extraction: which circuit has been drawn? */
  function extract(shapes, labels) {
    const g = new Grid(shapes), { xs, ys, nx, ny, m } = g, B = BIT, parent = [0], par = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; }, join = (a, b) => { a = par(a); b = par(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
    const node = (a, base) => { a.base = parent.length; a.list.forEach(() => parent.push(parent.length)); return a; };        // node 0 is the substrate
    const isGate = (q) => (q & B.poly) && (q & B.diff), isRes = (q) => (q & B.poly) && (q & B.res) && !(q & B.diff);
    const well = node(g.areas((q) => q & B.nwell)), sd = node(g.areas((q) => (q & B.diff) && !(q & B.poly), (q) => q & (B.nwell | B.pplus))), poly = node(g.areas((q) => (q & B.poly) && !isRes(q)));
    const met = ["metal1", "metal2", "metal3"].map((l) => node(g.areas((q) => q & B[l]))), gate = g.areas(isGate, (q) => q & B.nwell), res = g.areas(isRes);
    const N = (a, c) => a.base + a.id[c];
    for (let c = 0; c < m.length; c++) {
      const q = m[c]; if (!q) continue;
      if (q & B.contact && q & B.metal1) { if (q & B.poly && poly.id[c] >= 0) join(N(met[0], c), N(poly, c)); else if (q & B.diff && sd.id[c] >= 0) join(N(met[0], c), N(sd, c)); }
      if (q & B.via1 && q & B.metal1 && q & B.metal2) join(N(met[0], c), N(met[1], c)); if (q & B.via2 && q & B.metal2 && q & B.metal3) join(N(met[1], c), N(met[2], c));
      if (sd.id[c] >= 0) { if (q & B.nwell && !(q & B.pplus)) join(N(sd, c), N(well, c)); if (!(q & B.nwell) && q & B.pplus) join(N(sd, c), 0); }
    }
    const warn = [], named = new Map(), names = {};
    for (const t of labels || []) {
      const c = g.at(t.x, t.y), a = { poly, metal1: met[0], metal2: met[1], metal3: met[2], diff: sd, nwell: well }[t.l]; if (!a || c < 0 || a.id[c] < 0) { warn.push({ text: `label "${t.t}" doesn't lie on ${t.l}`, x: t.x, y: t.y }); continue; }
      const n = par(N(a, c)), was = named.get(n); if (was && was !== t.t) warn.push({ text: `short circuit: "${was}" and "${t.t}" are one net`, x: t.x, y: t.y, short: true }); else named.set(n, t.t);
    }
    const count = new Map(); let k = 0; for (const [n, t] of named) { count.set(t, (count.get(t) || 0) + 1); names[n] = t; }
    const seen = {}; for (const [n, t] of named) if (count.get(t) > 1) { seen[t] = (seen[t] || 0) + 1; if (seen[t] > 1) names[n] = `${t}__${seen[t]}`; }
    count.forEach((v, t) => { if (v > 1) warn.push({ text: `"${t}" is in ${v} pieces that aren't connected in this layout`, open: true }); });
    const name = (n) => { n = par(n); if (names[n] === undefined) names[n] = n === 0 ? "sub" : `n${++k}`; return names[n]; };
    // transistors
    const touch = gate.list.map(() => new Map()), rt = res.list.map(() => new Map()), W = (i) => xs[i + 1] - xs[i], H = (j) => ys[j + 1] - ys[j];
    const edge = (a, b, len) => { if (gate.id[a] >= 0 && sd.id[b] >= 0) { const t = touch[gate.id[a]], n = sd.id[b]; t.set(n, (t.get(n) || 0) + len); } if (res.id[a] >= 0 && poly.id[b] >= 0) { const t = rt[res.id[a]], n = poly.id[b]; t.set(n, (t.get(n) || 0) + len); } };
    const wires = [[poly, "poly"], [met[0], "metal1"], [met[1], "metal2"], [met[2], "metal3"]], per = wires.map(([a]) => new Float64Array(a.list.length));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i; if (i + 1 < nx) { edge(c, c + 1, H(j)); edge(c + 1, c, H(j)); } if (j + 1 < ny) { edge(c, c + nx, W(i)); edge(c + nx, c, W(i)); }
      wires.forEach(([a], w) => { const v = a.id[c]; if (v < 0) return; if (!i || a.id[c - 1] !== v) per[w][v] += H(j); if (i + 1 === nx || a.id[c + 1] !== v) per[w][v] += H(j); if (!j || a.id[c - nx] !== v) per[w][v] += W(i); if (j + 1 === ny || a.id[c + nx] !== v) per[w][v] += W(i); });
    }
    const uses = new Float64Array(sd.list.length); touch.forEach((t) => t.forEach((len, n) => (uses[n] += len)));
    const mos = [], rs = [];
    gate.list.forEach((c, i) => {
      const t = [...touch[i]].sort((a, b) => a[0] - b[0]), p = !!(m[c.first] & B.nwell); if (!t.length) return; if (t.length > 2) warn.push({ text: "a gate with more than two neighbours: is this really one transistor?", x: c.x0, y: c.y0 });
      const [a, b] = t.length > 1 ? t : [t[0], t[0]], w = t.length > 1 ? (a[1] + b[1]) / 2 : a[1] / 2, ar = (q) => sd.list[q[0]].area * q[1] / uses[q[0]];
      mos.push({ type: p ? "p" : "n", d: name(sd.base + a[0]), g: name(poly.base + poly.id[c.first]), s: name(sd.base + b[0]), b: p ? name(well.base + well.id[c.first]) : name(0), w, len: c.area / w, ad: ar(a), as: ar(b), x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2, box: [c.x0, c.y0, c.x1, c.y1] });
    });
    res.list.forEach((c, i) => { const t = [...rt[i]]; if (t.length !== 2) { warn.push({ text: "a resistor needs exactly two ends", x: c.x0, y: c.y0 }); return; } const w = (t[0][1] + t[1][1]) / 2, sq = c.area / (w * w); rs.push({ a: name(poly.base + t[0][0]), b: name(poly.base + t[1][0]), r: RS.poly * sq, sq, x: c.x0, y: c.y0 }); });
    // capacitance of the wires, and between neighbours
    const cap = {}, cc = {}, plus = (o, k2, v) => (o[k2] = (o[k2] || 0) + v);
    wires.forEach(([a, l], w) => a.list.forEach((c) => { let area = c.area; plus(cap, name(a.base + c.id), CAP[l][0] * area / 1e6 + CAP[l][1] * per[w][c.id] / 1e3); }));
    wires.slice(1).forEach(([a]) => {
      const run = (n1, n2, at, A, len) => { for (let j = 0; j < n1; j++) { let last = -1, end = 0; for (let i = 0; i < n2; i++) { const v = a.id[at(i, j)]; if (v < 0) continue; if (last >= 0 && A[i] > end && A[i] - end < 1500) { const p = name(a.base + last), q = name(a.base + v); if (p !== q) plus(cc, p < q ? p + "|" + q : q + "|" + p, COUPLE * len(j) / (A[i] - end)); } last = v; end = A[i + 1]; } } };
      run(ny, nx, (i, j) => j * nx + i, xs, H); run(nx, ny, (j, i) => j * nx + i, ys, W);
    });
    const netAt = (l, x, y) => { const c = g.at(x, y), a = { poly, metal1: met[0], metal2: met[1], metal3: met[2], diff: sd, nwell: well }[l]; return a && c >= 0 && a.id[c] >= 0 ? name(a.base + a.id[c]) : null; };
    return { mos, res: rs, cap, couple: cc, warn, netAt, nets: Object.values(names) };
  }
  const um = (v) => +(v / 1000).toFixed(4) + "u", clean = (n) => (/^(0|gnd|vss|sub)$/i.test(n) ? "0" : n);
  function netlist(x, opt) {
    const o = Object.assign({ parasitics: true, title: "layout" }, opt), s = [`* extracted from the ${o.title}: ${x.mos.length} transistors, ${x.res.length} resistors`];
    x.mos.forEach((t, i) => s.push(`M${i + 1} ${clean(t.d)} ${clean(t.g)} ${clean(t.s)} ${clean(t.b)} ${t.type}1 w=${um(t.w)} l=${um(t.len)}` + (o.parasitics ? ` ad=${(t.ad / 1e6).toFixed(4)}p as=${(t.as / 1e6).toFixed(4)}p` : "")));
    x.res.forEach((r, i) => s.push(`R${i + 1} ${clean(r.a)} ${clean(r.b)} ${r.r.toFixed(1)}`));
    if (o.parasitics) { let k = 0; for (const [n, c] of Object.entries(x.cap)) if (clean(n) !== "0" && c > 10) s.push(`Cp${++k} ${n} 0 ${(c / 1000).toFixed(4)}f`); for (const [n, c] of Object.entries(x.couple)) { const [a, b] = n.split("|"); if (c > 10 && clean(a) !== clean(b)) s.push(`Cc${++k} ${clean(a)} ${clean(b)} ${(c / 1000).toFixed(4)}f`); } }
    return s.join("\n") + "\n";
  }

  /* ------------------------------------------------------------------ layout versus schematic */
  const VAL = (s) => { const q = /^([-+.\de]+?)(meg|[tgkmunpfa])?[a-z]*$/i.exec(String(s).trim()); if (!q) return NaN; return parseFloat(q[1]) * ({ t: 1e12, g: 1e9, meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18 }[(q[2] || "").toLowerCase()] || 1); };
  function parseNetlist(text) {
    const L = []; text.split(/\r?\n/).forEach((l) => { l = l.replace(/[;$].*$/, ""); if (/^\s*\*/.test(l) || !l.trim()) return; if (/^\s*\+/.test(l) && L.length) L[L.length - 1] += " " + l.replace("+", ""); else L.push(l.trim().toLowerCase()); });
    const subs = {}, top = []; let cur = null; for (const l of L) { const w = l.split(/\s+/); if (w[0] === ".subckt") { cur = subs[w[1]] = { pins: w.slice(2).filter((p) => !p.includes("=")), body: [] }; } else if (w[0] === ".ends") cur = null; else (cur ? cur.body : top).push(l); }
    const mos = [], res = []; const use = Object.keys(subs), called = new Set(L.filter((l) => l[0] === "x").map((l) => l.split(/\s+/).pop()));
    const walk = (body, map, pre, depth) => { if (depth > 20) throw new Error("subcircuits call each other endlessly"); const n = (a) => clean(map[a] !== undefined ? map[a] : pre && a !== "0" ? pre + a : a); for (const l of body) { const w = l.replace(/\s*=\s*/g, "=").split(/\s+/), kv = {}; w.filter((p) => p.includes("=")).forEach((p) => { const [a, b] = p.split("="); kv[a] = VAL(b.replace(/[{}']/g, "")); }); if (w[0][0] === "m") mos.push({ name: pre + w[0], d: n(w[1]), g: n(w[2]), s: n(w[3]), b: n(w[4]), type: w[5][0] === "p" ? "p" : "n", w: (kv.w || 1e-6) * 1e9 * (kv.m || 1), len: (kv.l || 0.13e-6) * 1e9 }); else if (w[0][0] === "r") res.push({ name: pre + w[0], a: n(w[1]), b: n(w[2]), r: VAL(w[3]) }); else if (w[0][0] === "x") { const p = w.filter((q) => !q.includes("=")), sub = subs[p[p.length - 1]]; if (!sub) throw new Error(`subcircuit ${p[p.length - 1]} isn't defined`); const mp = {}; sub.pins.forEach((q, i) => (mp[q] = n(p[i + 1]))); walk(sub.body, mp, pre + w[0] + ".", depth + 1); } } };
    walk(top, {}, "", 0); if (!mos.length && !res.length && use.length) { const main = use.filter((u) => !called.has(u)).pop() || use[use.length - 1]; walk(subs[main].body, {}, "", 0); } return { mos, res };
  }
  function lvs(layout, reference, opt) {
    const tol = (opt && opt.tol) || 0.02, low = (n) => clean(String(n)).toLowerCase(), msg = [];
    const join = (c) => { const m = new Map(); for (const t of c.mos) { const [p, q] = [low(t.d), low(t.s)].sort(), k = [t.type, low(t.g), p, q, low(t.b), Math.round(t.len)].join("|"), o = m.get(k); if (o) { o.w += t.w; o.n++; } else m.set(k, { type: t.type, g: low(t.g), p, q, b: low(t.b), len: t.len, w: t.w, n: 1, t }); } return { mos: [...m.values()], res: series(c.res.map((r) => ({ p: low(r.a), q: low(r.b), r: r.r })), new Set(c.mos.flatMap((t) => [t.d, t.g, t.s, t.b].map(low)))) }; };
    function series(res, busy) {                                                   // strips in series are one resistor
      for (let go = true; go;) { go = false; const at = new Map(); res.forEach((r) => [r.p, r.q].forEach((n) => { if (!at.has(n)) at.set(n, []); at.get(n).push(r); })); for (const [n, l] of at) if (l.length === 2 && l[0] !== l[1] && !busy.has(n) && n !== "0" && /^n\d+$/.test(n)) { const e = (r) => (r.p === n ? r.q : r.p); const m = { p: e(l[0]), q: e(l[1]), r: l[0].r + l[1].r }; res = res.filter((r) => !l.includes(r)).concat(m); go = true; break; } }
      return res;
    }
    const A = join(layout), Z = join(reference), nets = (c) => { const s = new Set(); c.mos.forEach((t) => [t.g, t.p, t.q, t.b].forEach((n) => s.add(n))); c.res.forEach((r) => { s.add(r.p); s.add(r.q); }); return s; }, na = nets(A), nz = nets(Z);
    const pins = new Set((opt && opt.pins ? opt.pins.map(low) : [...nz].filter((n) => na.has(n) && !/^n\d+$/.test(n)))); pins.add("0");
    let ids = new Map(); const id = (s) => { let v = ids.get(s); if (v === undefined) ids.set(s, (v = ids.size)); return v; };
    const start = (s) => new Map([...s].map((n) => [n, id(pins.has(n) ? "pin " + n : "net")])); let ca = start(na), cz = start(nz);
    const wk = (w) => Math.round(Math.log(w) / Math.log(1 + tol * 2));
    const round = (c, col) => { const add = new Map([...col.keys()].map((n) => [n, []])), dev = []; for (const t of c.mos) { const sd = [col.get(t.p), col.get(t.q)].sort((a, b) => a - b), k = `${t.type} ${col.get(t.g)} ${sd} ${col.get(t.b)}`; dev.push(k); add.get(t.g).push("g" + k); add.get(t.b).push("b" + k); add.get(t.p).push("s" + k); add.get(t.q).push("s" + k); } for (const r of c.res) { const k = "r " + [col.get(r.p), col.get(r.q)].sort((a, b) => a - b); dev.push(k); add.get(r.p).push(k); add.get(r.q).push(k); } return { next: new Map([...col].map(([n, v]) => [n, id(v + "<" + add.get(n).sort().join(";"))])), dev }; };
    let last = 0; for (let i = 0; i < 40; i++) { const x = round(A, ca), y = round(Z, cz); ca = x.next; cz = y.next; const k = new Set([...ca.values(), ...cz.values()]).size; if (k === last) break; last = k; }
    const da = round(A, ca).dev, dz = round(Z, cz).dev, bag = new Map(); dz.forEach((k, i) => { if (!bag.has(k)) bag.set(k, []); bag.get(k).push(i); });
    const nm = A.mos.length, zm = Z.mos.length; let same = 0; const extra = [], sizes = [];
    da.forEach((k, i) => { const l = bag.get(k); if (l && l.length) { const dev = i < nm ? A.mos[i] : A.res[i - nm]; let best = 0; l.forEach((j, q) => { const o = j < zm ? Z.mos[j] : Z.res[j - zm], b = l[best] < zm ? Z.mos[l[best]] : Z.res[l[best] - zm], f = (u) => (u.w ? Math.abs(u.w - dev.w) + Math.abs(u.len - dev.len) : Math.abs(u.r - dev.r)); if (f(o) < f(b)) best = q; }); const j = l.splice(best, 1)[0], o = j < zm ? Z.mos[j] : Z.res[j - zm]; same++; if (o.w && (Math.abs(o.w - dev.w) > tol * o.w || Math.abs(o.len - dev.len) > tol * o.len)) sizes.push({ text: `${dev.type}MOS with gate ${dev.g}: W/L = ${Math.round(dev.w)}/${Math.round(dev.len)} nm in the layout, ${Math.round(o.w)}/${Math.round(o.len)} in the schematic`, x: dev.t.x, y: dev.t.y }); if (!o.w && Math.abs(o.r - dev.r) > 0.05 * o.r) sizes.push({ text: `resistor ${dev.p}-${dev.q}: ${dev.r.toFixed(0)} ohm in the layout, ${o.r} in the schematic` }); } else extra.push(i); });
    const missing = [...bag.values()].flat(), say = (t) => (t.type ? `${t.type}MOS gate ${t.g}, source/drain ${t.p} and ${t.q}, body ${t.b}` : `resistor ${t.p}-${t.q}`);
    extra.slice(0, 20).forEach((i) => { const t = i < nm ? A.mos[i] : A.res[i - nm]; msg.push({ kind: "layout", text: "only in the layout: " + say(t), x: t.t && t.t.x, y: t.t && t.t.y }); }); missing.slice(0, 20).forEach((j) => msg.push({ kind: "schematic", text: "only in the schematic: " + say(j < zm ? Z.mos[j] : Z.res[j - zm]) })); sizes.forEach((s) => msg.push({ kind: "size", ...s }));
    return { ok: !msg.length, same, layout: A.mos.length + A.res.length, schematic: Z.mos.length + Z.res.length, messages: msg };
  }

  /* ------------------------------------------------------------------ GDSII */
  function writeGDS(shapes, labels, name) {
    const out = [], rec = (k, t, d) => { d = d || []; out.push((d.length + 4) >> 8, (d.length + 4) & 255, k, t, ...d); }, i2 = (...v) => v.flatMap((x) => [(x >> 8) & 255, x & 255]), i4 = (...v) => v.flatMap((x) => { x = Math.round(x); return [(x >> 24) & 255, (x >> 16) & 255, (x >> 8) & 255, x & 255]; });
    const str = (s) => { const b = [...String(s)].map((c) => c.charCodeAt(0) & 127); if (b.length % 2) b.push(0); return b; }, real = (x) => { let e = 64; while (x >= 1) { x /= 16; e++; } while (x < 1 / 16) { x *= 16; e--; } const b = [e]; for (let i = 0; i < 7; i++) { x *= 256; const v = Math.floor(x); b.push(v); x -= v; } return b; };
    const date = i2(2026, 1, 1, 0, 0, 0, 2026, 1, 1, 0, 0, 0); rec(0, 2, i2(600)); rec(1, 2, date); rec(2, 6, str("VLSIHOUSE")); rec(3, 5, [...real(0.001), ...real(1e-9)]); rec(5, 2, date); rec(6, 6, str((name || "TOP").replace(/\W/g, "_").slice(0, 32)));
    const num = {}; LAYERS.forEach((l) => (num[l.id] = l.gds));
    for (const s of shapes) { if (!num[s.l]) continue; rec(8, 0); rec(13, 2, i2(num[s.l])); rec(14, 2, i2(0)); rec(16, 3, i4(s.x0, s.y0, s.x1, s.y0, s.x1, s.y1, s.x0, s.y1, s.x0, s.y0)); rec(17, 0); }
    for (const t of labels || []) { rec(12, 0); rec(13, 2, i2(num[t.l] || 5)); rec(22, 2, i2(0)); rec(16, 3, i4(t.x, t.y)); rec(25, 6, str(t.t)); rec(17, 0); }
    rec(7, 0); rec(4, 0); return new Uint8Array(out);
  }
  /* a polygon with horizontal and vertical edges becomes rectangles: cut at every height, then pair the crossings */
  function polyRects(p) {
    const ys = uniq(p.map((q) => q[1])), out = []; for (let k = 0; k + 1 < ys.length; k++) { const y = (ys[k] + ys[k + 1]) / 2, xs = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if ((a[1] < y) !== (b[1] < y)) xs.push(Math.round(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]))); } xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] > xs[i]) out.push([xs[i], ys[k], xs[i + 1], ys[k + 1]]); }
    out.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]); const m = []; for (const r of out) { const l = m[m.length - 1]; if (l && l[0] === r[0] && l[2] === r[2] && l[3] === r[1]) l[3] = r[3]; else m.push(r.slice()); } return m;
  }
  function readGDS(buf, map) {
    const d = new DataView(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength), cells = {}; let p = 0, cur = null, el = null, unit = 1, skew = 0; const other = new Set(), M = map || GDS;
    const real = (o) => { const e = d.getUint8(o); let m = 0; for (let i = 1; i < 8; i++) m = m * 256 + d.getUint8(o + i); return (e & 128 ? -1 : 1) * m / Math.pow(2, 56) * Math.pow(16, (e & 127) - 64); };
    if (d.byteLength < 8 || d.getUint8(2) !== 0) throw new Error("This isn't a GDSII file.");
    while (p + 4 <= d.byteLength) {
      const len = d.getUint16(p), k = d.getUint8(p + 2), b = p + 4, n = len - 4; if (len < 4) break; const str = () => { let s = ""; for (let i = 0; i < n; i++) { const c = d.getUint8(b + i); if (c) s += String.fromCharCode(c); } return s; };
      if (k === 3) unit = real(b + 8) / 1e-9; else if (k === 5) cur = { shapes: [], refs: [], labels: [] }; else if (k === 6) cells[str()] = cur; else if ([8, 9, 10, 11, 12, 45].includes(k)) el = { k, pts: [], mag: 1, ang: 0, mir: false, col: 1, row: 1, w: 0 };
      else if (el && k === 13) el.layer = d.getInt16(b); else if (el && k === 15) el.w = d.getInt32(b); else if (el && k === 16) for (let i = 0; i < n; i += 8) el.pts.push([d.getInt32(b + i) * unit, d.getInt32(b + i + 4) * unit]); else if (el && k === 18) el.name = str(); else if (el && k === 25) el.text = str(); else if (el && k === 26) el.mir = !!(d.getUint16(b) & 32768); else if (el && k === 27) el.mag = real(b); else if (el && k === 28) el.ang = real(b); else if (el && k === 19) { el.col = d.getInt16(b); el.row = d.getInt16(b + 2); }
      else if (k === 17 && el && cur) {
        const l = M[el.layer]; if ([8, 9, 45].includes(el.k) && !l) other.add(el.layer);
        else if (el.k === 8 || el.k === 45) { const q = el.pts.slice(0, -1); if (q.some((a, i) => { const c = q[(i + 1) % q.length]; return a[0] !== c[0] && a[1] !== c[1]; })) skew++; polyRects(q).forEach((r) => cur.shapes.push([l, ...r])); }
        else if (el.k === 9) { const h = Math.abs(el.w * unit) / 2; for (let i = 0; i + 1 < el.pts.length; i++) { const [a, c] = [el.pts[i], el.pts[i + 1]]; if (a[0] !== c[0] && a[1] !== c[1]) skew++; const v = a[0] === c[0]; cur.shapes.push([l, Math.min(a[0], c[0]) - (v || i || 0 ? h : 0), Math.min(a[1], c[1]) - (v ? 0 : h), Math.max(a[0], c[0]) + (v ? h : 0), Math.max(a[1], c[1]) + (v ? 0 : h)]); } }
        else if (el.k === 12) cur.labels.push([M[el.layer] || "metal1", el.text, el.pts[0][0], el.pts[0][1]]); else if (el.k === 10 || el.k === 11) cur.refs.push(el); el = null;
      }
      p += len;
    }
    const used = new Set(Object.values(cells).flatMap((c) => c.refs.map((r) => r.name))), tops = Object.keys(cells).filter((c) => !used.has(c)), shapes = [], labels = []; let count = 0;
    const flat = (name, f, depth) => { const c = cells[name]; if (!c || depth > 30) return; for (const [l, x0, y0, x1, y1] of c.shapes) { if (++count > 200000) throw new Error("More than 200 000 rectangles: too large for this editor. Open the file in KLayout."); const a = f(x0, y0), b = f(x1, y1); shapes.push(R(l, a[0], a[1], b[0], b[1])); } for (const [l, t, x, y] of c.labels) { const a = f(x, y); if (!depth) labels.push(T(l, t, a[0], a[1])); } for (const r of c.refs) { const co = Math.round(Math.cos(r.ang * Math.PI / 180)), si = Math.round(Math.sin(r.ang * Math.PI / 180)), o = r.pts[0], n1 = r.k === 11 ? r.col : 1, n2 = r.k === 11 ? r.row : 1; for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) { const dx = o[0] + (n1 > 1 ? (r.pts[1][0] - o[0]) / n1 * i : 0) + (n2 > 1 ? (r.pts[2][0] - o[0]) / n2 * j : 0), dy = o[1] + (n1 > 1 ? (r.pts[1][1] - o[1]) / n1 * i : 0) + (n2 > 1 ? (r.pts[2][1] - o[1]) / n2 * j : 0); flat(r.name, (x, y) => { x *= r.mag; y *= r.mag * (r.mir ? -1 : 1); return f(x * co - y * si + dx, x * si + y * co + dy); }, depth + 1); } } };
    tops.forEach((t) => flat(t, (x, y) => [Math.round(x), Math.round(y)], 0)); return { shapes, labels, top: tops[0] || "", cells: Object.keys(cells).length, other: [...other], skew };
  }

  /* ------------------------------------------------------------------ parametric devices */
  const move = (a, dx, dy) => a.map((s) => (s.t !== undefined ? { ...s, x: s.x + dx, y: s.y + dy } : { ...s, x0: s.x0 + dx, x1: s.x1 + dx, y0: s.y0 + dy, y1: s.y1 + dy }));
  const flipY = (a, y) => a.map((s) => (s.t !== undefined ? { ...s, y: 2 * y - s.y } : { ...s, y0: 2 * y - s.y1, y1: 2 * y - s.y0 }));
  const flipX = (a, x) => a.map((s) => (s.t !== undefined ? { ...s, x: 2 * x - s.x } : { ...s, x0: 2 * x - s.x1, x1: 2 * x - s.x0 }));
  const column = (x, y0, y1) => { const n = Math.max(1, Math.floor((y1 - y0 - 120 + 180) / 340)), free = y1 - y0 - 120 - n * 160 - (n - 1) * 180, o = []; let y = y0 + 60 + Math.floor(free / 20) * 10; for (let i = 0; i < n; i++, y += 340) o.push(R("contact", x - 80, y, x + 80, y + 160)); return o; };
  /* transistor with nf fingers; contacts: which source/drain columns get contacts and metal (default: all) */
  function mosfet(o) {
    const w = Math.max(280, o.w), l = Math.max(130, o.l), nf = Math.max(1, o.nf | 0 || 1), p = o.type === "p", pitch = l + 360, X = 320 + nf * l + (nf - 1) * 360 + 320, s = [R("diff", 0, 0, X, w)];
    for (let i = 0; i <= nf; i++) { const x = 320 + i * pitch - 180; if (!o.contacts || o.contacts[i]) s.push(...column(x, 0, w), R("metal1", x - 120, 0, x + 120, w)); }
    for (let i = 0; i < nf; i++) { const x = 320 + i * pitch; s.push(R("poly", x, -160, x + l, w + 160)); }
    if (o.gate !== false) { const x = 320, x1 = 320 + (nf - 1) * pitch + l; s.push(R("poly", x, w + 160, x1, w + 290)); const c = Math.round((x + x1) / 20) * 10; s.push(R("poly", c - 140, w + 220, c + 140, w + 500), R("contact", c - 80, w + 280, c + 80, w + 440), R("metal1", c - 120, w + 240, c + 120, w + 480)); }
    if (p) s.push(R("pplus", -80, -80, X + 80, w + 80), R("nwell", -240, -240, X + 240, w + 240)); return s;
  }
  function tap(o) { const n = Math.max(1, o.n | 0), W = 120 + n * 160 + (n - 1) * 180, s = [R("diff", 0, 0, W, 280), R("metal1", 0, 0, W, 280)]; for (let i = 0; i < n; i++) s.push(R("contact", 60 + i * 340, 60, 220 + i * 340, 220)); if (o.type === "p") s.push(R("pplus", -80, -80, W + 80, 360)); else s.push(R("nwell", -260, -260, W + 260, 540)); return s; }
  function resistor(o) {
    const w = Math.max(200, o.w), n = Math.max(1, Math.round(o.n || 1)), len = Math.max(400, Math.round((o.r / RS.poly) * w / n / 10) * 10), s = [], pw = Math.max(w, 280), pitch = Math.max(w + 200, pw + 200);
    for (let i = 0; i < n; i++) { const x = i * pitch; s.push(R("poly", x, 0, x + w, len + 760), R("res", x - 60, 380, x + w + 60, 380 + len)); [[60], [len + 760 - 220]].forEach(([y]) => { s.push(R("poly", x, y - 60, x + pw, y + 220), R("contact", x + 60, y, x + 220, y + 160), R("metal1", x + 20, y - 40, x + 260, y + 200)); }); if (i) { const y = i % 2 ? len + 540 : 60; s.push(R("metal1", x - pitch + 20, y - 40, x + 260, y + 200)); } }
    return s;
  }
  function via(o) { const a = o.level === 2 ? ["metal2", "via2", "metal3"] : ["metal1", "via1", "metal2"], nx = Math.max(1, o.nx | 0 || 1), ny = Math.max(1, o.ny | 0 || 1), W = 80 + nx * 200 + (nx - 1) * 200, H = 80 + ny * 200 + (ny - 1) * 200, s = [R(a[0], 0, 0, W, H), R(a[2], 0, 0, W, H)]; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) s.push(R(a[1], 40 + i * 400, 40 + j * 400, 240 + i * 400, 240 + j * 400)); return s; }
  /* interdigitated metal capacitor: comb against comb on metal 1 to 3 */
  function mom(o) { const n = Math.max(2, o.n | 0 || 10), len = Math.max(1000, o.len || 5000), s = [], W = n * 400 - 200; for (const l of ["metal1", "metal2", "metal3"]) { s.push(R(l, 0, 0, W, 400), R(l, 0, len + 800, W, len + 1200)); for (let i = 0; i < n; i++) s.push(i % 2 ? R(l, i * 400, 600, i * 400 + 200, len + 800) : R(l, i * 400, 400, i * 400 + 200, len + 600)); } for (let i = 0; i * 400 + 280 <= W; i++) for (const y of [100, len + 900]) s.push(R("via1", i * 400 + 40, y, i * 400 + 240, y + 200), R("via2", i * 400 + 40, y, i * 400 + 240, y + 200)); return s; }

  /* standard cells: columns of gates, NMOS below, PMOS above. Nets of the source/drain columns decide about the metal. */
  function cell(o) {
    const l = 130, wn = o.wn, wp = o.wp, n = o.gates.length, pitch = 590, yp = wn + 640, top = yp + wp, s = [], lab = [], gx = (i) => 320 + i * pitch, cx = (i) => (i === 0 ? 140 : i === n ? gx(n - 1) + l + 180 : gx(i) - 230), W = 320 + n * l + (n - 1) * 460 + 320;
    s.push(R("diff", 0, 0, W, wn), R("diff", 0, yp, W, top), R("pplus", -80, yp - 80, W + 80, top + 80), R("nwell", -260, yp - 240, W + 260, top + 700));
    s.push(R("metal1", -120, -600, W + 120, -240), R("metal1", -120, top + 240, W + 120, top + 600)); lab.push(T("metal1", "gnd", 0, -420), T("metal1", "vdd", 0, top + 420));
    s.push(R("diff", 0, -560, 280, -280), R("pplus", -80, -640, 360, -200), R("contact", 60, -500, 220, -340), R("diff", 0, top + 280, 280, top + 560), R("contact", 60, top + 340, 220, top + 500));
    o.gates.forEach((g, i) => { const x = gx(i); s.push(R("poly", x, -160, x + l, top + 160), R("poly", x - 270, wn + 180, x + 10, wn + 460), R("contact", x - 210, wn + 240, x - 50, wn + 400), R("metal1", x - 250, wn + 200, x - 10, wn + 440)); lab.push(T("metal1", g, x - 130, wn + 320)); });
    const row = (nets, y0, y1, up) => nets.forEach((net, i) => { if (!net) return; const x = cx(i); s.push(...column(x, y0, y1), R("metal1", x - 120, y0, x + 120, y1)); if (net === "vdd") s.push(R("metal1", x - 120, y1, x + 120, top + 300)); else if (net === "gnd") s.push(R("metal1", x - 120, -300, x + 120, y0)); else (outs[net] = outs[net] || []).push([x, y0, y1, up]); }), outs = {}; row(o.n, 0, wn, false); row(o.p, yp, top, true);
    for (const [net, at] of Object.entries(outs)) {                                            // the output: a bar on metal 2 above the PMOS and one above the NMOS, joined at the right
      const xr = W + 60, P = at.filter((a) => a[3]), Q = at.filter((a) => !a[3]), bar = (a, y) => { if (!a.length) return; a.forEach(([x]) => s.push(R("via1", x - 100, y - 100, x + 100, y + 100), R("metal1", x - 140, y - 140, x + 140, y + 140))); s.push(R("metal2", Math.min(...a.map((q) => q[0])) - 140, y - 140, xr + 140, y + 140)); }; const y1 = Math.max(140, Math.round(wn / 20) * 10), y2 = yp + Math.max(140, Math.round(wp / 20) * 10); bar(Q, y1); bar(P, y2); s.push(R("metal2", xr - 140, y1 - 140, xr + 140, y2 + 140)); lab.push(T("metal2", net, xr, Math.round((y1 + y2) / 20) * 10));
    }
    return { shapes: s, labels: lab };
  }
  const M = (d, g, s, p, w) => `M${d}${g}${s}${p} ${d} ${g} ${s} ${p ? "vdd p1" : "gnd n1"} w=${w / 1000}u l=0.13u`;
  const CELLS = {
    "Inverter": { ...cell({ gates: ["a"], n: ["gnd", "y"], p: ["vdd", "y"], wn: 460, wp: 960 }), net: "* inverter\nM1 y a gnd gnd n1 w=0.46u l=0.13u\nM2 y a vdd vdd p1 w=0.96u l=0.13u\n" },
    "NAND2": { ...cell({ gates: ["a", "b"], n: ["gnd", null, "y"], p: ["vdd", "y", "vdd"], wn: 800, wp: 960 }), net: "* NAND: the NMOS in series, the PMOS side by side\nM1 x a gnd gnd n1 w=0.8u l=0.13u\nM2 y b x gnd n1 w=0.8u l=0.13u\nM3 y a vdd vdd p1 w=0.96u l=0.13u\nM4 y b vdd vdd p1 w=0.96u l=0.13u\n" },
    "NOR2": { ...cell({ gates: ["a", "b"], n: ["gnd", "y", "gnd"], p: ["vdd", null, "y"], wn: 460, wp: 1640 }), net: "* NOR: the PMOS in series\nM1 y a gnd gnd n1 w=0.46u l=0.13u\nM2 y b gnd gnd n1 w=0.46u l=0.13u\nM3 x a vdd vdd p1 w=1.64u l=0.13u\nM4 y b x vdd p1 w=1.64u l=0.13u\n" },
    "NAND3": { ...cell({ gates: ["a", "b", "c"], n: ["gnd", null, null, "y"], p: ["vdd", "y", "vdd", "y"], wn: 1140, wp: 960 }), net: "M1 x1 a gnd gnd n1 w=1.14u l=0.13u\nM2 x2 b x1 gnd n1 w=1.14u l=0.13u\nM3 y c x2 gnd n1 w=1.14u l=0.13u\nM4 y a vdd vdd p1 w=0.96u l=0.13u\nM5 y b vdd vdd p1 w=0.96u l=0.13u\nM6 y c vdd vdd p1 w=0.96u l=0.13u\n" },
  };

  /* ------------------------------------------------------------------ SRAM: one cell, and a field of them */
  const SW = 2600, SH0 = -690, SH1 = 2240, SX = 440;                                             // width, centres of the ground and supply rails, shift of the origin
  function sramCell() {
    const s = [], c = (x, y) => s.push(R("contact", x - 80, y - 80, x + 80, y + 80)), r = (l, a, b, d, e) => s.push(R(l, a, b, d, e)), X0 = -SX, X1 = SW - SX;
    r("diff", -320, 0, 260, 280); r("diff", 230, 0, 1490, 480); r("diff", 1460, 0, 2040, 280);                    // access - pull-down - pull-down - access in one strip
    r("diff", 170, 1580, 1550, 1860); r("pplus", 90, 1500, 1630, 1940); r("nwell", X0, 1340, X1, SH1);          // the two PMOS in the well
    r("poly", 0, -470, 130, 440); r("poly", 1590, -470, 1720, 440); r("poly", X0, -470, X1, -340);                // word line
    r("poly", 490, -160, 620, 2020); r("poly", 1100, -160, 1230, 2020);                                           // the gates of the two inverters
    r("poly", 820, 660, 1110, 940); c(960, 800); r("poly", 610, 1120, 900, 1400); c(760, 1260);                    // cross coupling
    r("metal1", 190, 0, 430, 1860); r("metal1", 190, 680, 1080, 920); r("metal1", 1290, 0, 1530, 1860); r("metal1", 640, 1140, 1530, 1380);
    c(310, 140); c(310, 1720); c(1410, 140); c(1410, 1720); c(860, 240); c(860, 1720);
    r("metal1", 740, SH0, 980, 480); r("metal1", 740, 1580, 980, SH1);
    r("metal1", X0, SH0, X1, SH0 + 180); r("metal1", X0, SH1 - 180, X1, SH1);
    r("diff", 720, SH0, 1000, SH0 + 140); r("pplus", 640, SH0, 1080, SH0 + 220); r("contact", 780, SH0, 940, SH0 + 80); r("diff", 720, SH1 - 140, 1000, SH1); r("contact", 780, SH1 - 80, 940, SH1);
    for (const x of [-180, 1900]) { c(x, 140); r("metal1", x - 140, 0, x + 140, 280); r("via1", x - 100, 40, x + 100, 240); r("metal2", x - 140, SH0, x + 140, SH1); }
    return s;
  }
  function sram(rows, cols) {
    const base = sramCell(), shapes = [], labels = [], H = SH1 - SH0, net = [];
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { let c = move(base, j * SW, 0); if (i % 2) c = flipY(c, SH1); shapes.push(...move(c, 0, Math.floor(i / 2) * 2 * H)); }
    // the outer rails are only half as wide: complete them
    const X0 = -SX, X1 = cols * SW - SX, y0 = SH0, yT = SH0 + rows * H, gndTop = rows % 2 === 0;
    const closeRail = (y, d, gnd) => { shapes.push(R("metal1", X0, y, X1, y + d * 180)); if (!gnd) shapes.push(R("nwell", X0, y, X1, y + d * 280)); for (let j = 0; j < cols; j++) { const x = j * SW; shapes.push(R("diff", x + 720, y, x + 1000, y + d * 140), R("contact", x + 780, y, x + 940, y + d * 80)); if (gnd) shapes.push(R("pplus", x + 640, y, x + 1080, y + d * 220)); } };
    closeRail(y0, -1, true); closeRail(yT, 1, gndTop);
    for (let k = 0; k <= rows; k++) { const y = SH0 + k * H, gnd = k % 2 === 0, x = X0 - (gnd ? 460 : 960); shapes.push(R("metal1", X0 - 1160, y - 180, X0, y + 180), R("via1", x - 100, y - 100, x + 100, y + 100)); }
    for (const x of [X0 - 460, X0 - 960]) shapes.push(R("metal2", x - 140, y0 - 180, x + 140, yT + 180));                 // two straps on metal 2 join all the rails
    for (let i = 0; i < rows; i++) { const o = Math.floor(i / 2) * 2 * H, y = i % 2 ? 2 * SH1 + 405 + o : -405 + o; labels.push(T("poly", `wl${i}`, X0 + 60, y)); }
    labels.push(T("metal2", "gnd", X0 - 460, SH0 + 1000), T("metal2", "vdd", X0 - 960, SH0 + 1000));
    for (let j = 0; j < cols; j++) { labels.push(T("metal2", `bl${j}`, j * SW - 180, 1000), T("metal2", `br${j}`, j * SW + 1900, 1000)); for (let i = 0; i < rows; i++) { const q = `q${i}_${j}`, b = `b${i}_${j}`; net.push(`X${i}_${j} bl${j} br${j} wl${i} vdd gnd ${q} ${b} bit`); } }
    const sub = ".subckt bit bl br wl vdd gnd q b\nM1 bl wl q gnd n1 w=0.28u l=0.13u\nM2 q b gnd gnd n1 w=0.48u l=0.13u\nM3 b q gnd gnd n1 w=0.48u l=0.13u\nM4 br wl b gnd n1 w=0.28u l=0.13u\nM5 q b vdd vdd p1 w=0.28u l=0.13u\nM6 b q vdd vdd p1 w=0.28u l=0.13u\n.ends\n";
    return { shapes, labels, net: `* SRAM: ${rows} words of ${cols} bits\n` + sub + net.join("\n") + "\n", w: cols * SW + 1160, h: rows * H + 360 };
  }
  /* what a designer needs besides the layout: a test bench for one column with the extracted wire loads, and a model for the digital simulation */
  const MODELS = ".model n1 NMOS(vto=0.45 kp=250u lambda=0.08 gamma=0.4 phi=0.8 cox=11.5m cgso=0.3n cgdo=0.3n cj=1m n=1.4)\n.model p1 PMOS(vto=-0.45 kp=90u lambda=0.1 gamma=0.4 phi=0.8 cox=11.5m cgso=0.3n cgdo=0.3n cj=1m n=1.4)\n";
  function sramBench(rows, cols, cap) {
    const f = (n, d) => ((cap && cap[n]) || d) / 1000, bl = f("bl0", 300 * rows) + 0.17 * rows, wl = f("wl0", 500 * cols) + 0.9 * cols;         // fF; the second term: the transistors that hang on the wire
    return `* One column of the ${rows} x ${cols} SRAM: write a 1, then read it.\n* The wire loads come from the extracted layout.\nVdd vdd 0 1.2\n* the cell\nM1 bl wl q 0 n1 w=0.28u l=0.13u\nM2 q b 0 0 n1 w=0.48u l=0.13u\nM3 b q 0 0 n1 w=0.48u l=0.13u\nM4 br wl b 0 n1 w=0.28u l=0.13u\nM5 q b vdd vdd p1 w=0.28u l=0.13u\nM6 b q vdd vdd p1 w=0.28u l=0.13u\nCq q 0 0.5f ic=0\nCb b 0 0.5f ic=1.2\n* loads of the bit lines and of the word line\nCbl bl 0 ${bl.toFixed(2)}f\nCbr br 0 ${bl.toFixed(2)}f\nCwl wl 0 ${wl.toFixed(2)}f\n* precharge (pre = 0 pulls both lines up)\nVpre pre 0 pwl(0 0 0.95n 0 1n 1.2 2.4n 1.2 2.45n 0 3.45n 0 3.5n 1.2)\nM7 bl pre vdd vdd p1 w=2u l=0.13u\nM8 br pre vdd vdd p1 w=2u l=0.13u\n* the write driver pulls br down\nVw we 0 pwl(0 0 1.1n 0 1.15n 1.2 2.2n 1.2 2.25n 0)\nM9 br we 0 0 n1 w=2u l=0.13u\n* word line: once for writing, once for reading\nVwl wd 0 pwl(0 0 1.2n 0 1.25n 1.2 2.1n 1.2 2.15n 0 3.6n 0 3.65n 1.2)\nRwl wd wl 200\n` + MODELS + ``;
  }
  const sramVerilog = (rows, cols) => { const a = Math.max(1, Math.ceil(Math.log2(rows))); return `// model of the ${rows} x ${cols} SRAM: writes and reads on the rising clock edge\nmodule sram_${rows}x${cols}(input clk, input we, input [${a - 1}:0] addr, input [${cols - 1}:0] din, output reg [${cols - 1}:0] dout);\n  reg [${cols - 1}:0] mem [0:${rows - 1}];\n  always @(posedge clk) begin\n    if (we) mem[addr] <= din;\n    else dout <= mem[addr];\n  end\nendmodule\n\nmodule tb;\n  reg clk = 0, we = 1; reg [${a - 1}:0] addr = 0; reg [${cols - 1}:0] din = 0; wire [${cols - 1}:0] dout;\n  integer i, bad = 0;\n  sram_${rows}x${cols} dut(clk, we, addr, din, dout);\n  always #5 clk = ~clk;\n  initial begin\n    for (i = 0; i < ${rows}; i = i + 1) begin @(negedge clk); addr = i; din = i * 7 + 3; end\n    @(negedge clk); we = 0;\n    for (i = 0; i < ${rows}; i = i + 1) begin addr = i; @(negedge clk); din = i * 7 + 3; if (dout !== din) bad = bad + 1; end\n    if (bad == 0) $display("all ${rows} words are right"); else $display("%0d words are wrong", bad);\n    $finish;\n  end\nendmodule\n`; };
  CELLS["SRAM cell (6 transistors)"] = sram(1, 1);
  CELLS["Current mirror 1 : 4"] = (() => {                                                       // equal fingers under one common gate: matching by repetition
    const s = mosfet({ type: "n", w: 1000, l: 500, nf: 5, gate: false }), l = 500, pitch = 860, gx = (i) => 320 + i * pitch, cx = (i) => gx(i) - 180, lab = [], W = 320 + 5 * l + 4 * 360 + 320; s.push(R("poly", gx(0), 1160, gx(4) + l, 1290));
    const nets = ["iout", "gnd", "iout", "gnd", "iin", "gnd"]; // fingers: iout, iout, iout, iin..: gate i lies between column i and i+1
    s.push(R("metal1", -120, -700, W + 120, -340)); [1, 3, 5].forEach((i) => s.push(R("metal1", cx(i) - 120, -400, cx(i) + 120, 0)));
    [0, 2].forEach((i) => s.push(R("via1", cx(i) - 100, 400, cx(i) + 100, 600), R("metal1", cx(i) - 140, 360, cx(i) + 140, 640))); s.push(R("metal2", cx(0) - 140, 360, cx(2) + 140, 640));
    const x = cx(4); s.push(R("poly", x - 140, 1160, x + 140, 1440), R("contact", x - 80, 1220, x + 80, 1380), R("metal1", x - 120, 900, x + 120, 1420)); s.push(R("diff", 0, -660, 280, -380), R("pplus", -80, -740, 360, -300), R("contact", 60, -600, 220, -440));
    lab.push(T("metal1", "gnd", W / 2, -520), T("metal2", "iout", cx(1), 500), T("metal1", "iin", x, 1300)); return { shapes: s, labels: lab, net: "* the input transistor has two fingers, the output three: ratio 2 : 3\nM1 iin iin gnd gnd n1 w=2u l=0.5u\nM2 iout iin gnd gnd n1 w=3u l=0.5u\n" };
  })();
  CELLS["Current mirror 2 : 3"] = CELLS["Current mirror 1 : 4"]; delete CELLS["Current mirror 1 : 4"];
  CELLS["Resistor divider"] = { shapes: resistor({ r: 10000, w: 300, n: 4 }), labels: [T("metal1", "top", 140, 140), T("metal1", "bot", 3 * 500 + 140, 140)], net: "* four strips of 2.5 kilohms in series\nR1 top bot 10k\n", series: true };

  function bbox(shapes) { let b = [1e15, 1e15, -1e15, -1e15]; for (const s of shapes) { b[0] = Math.min(b[0], s.x0); b[1] = Math.min(b[1], s.y0); b[2] = Math.max(b[2], s.x1); b[3] = Math.max(b[3], s.y1); } return shapes.length ? b : [0, 0, 1000, 1000]; }
  const api = { LAYERS, BIT, RULES, RS, Grid, drc, extract, netlist, parseNetlist, lvs, writeGDS, readGDS, polyRects, mosfet, tap, resistor, via, mom, cell, CELLS, sram, sramBench, sramVerilog, MODELS, move, flipX, flipY, bbox, R, T, val: VAL };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.EDALayout = api;
})(typeof window !== "undefined" ? window : globalThis);
