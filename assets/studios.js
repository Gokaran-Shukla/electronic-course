/* SPICE Studio, Verilog Studio and VLSI House: pages around the course's Python simulators. */
(function () {
  "use strict";
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const COLORS = ["#e2552e", "#3b6fd8", "#2aa36b", "#9b59b6", "#d6a21a", "#16a2b8", "#c2185b", "#7f8c8d"];
  const si = (x) => { if (!isFinite(x)) return "–"; const a = Math.abs(x); if (a < 1e-18) return "0"; for (const [m, s] of [[1e12, "T"], [1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"], [1e-15, "f"]]) if (a >= m * 0.99995) return +(x / m).toPrecision(4) + s; return x.toExponential(2); };
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
  const status = (m) => m.status === "loading" ? "Starting Python in your browser (the first time it downloads about 10 MB)…" : m.status === "packages" ? "Loading packages…" : "Running…";
  function download(name, data, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: type || "text/plain" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  async function python(code, onLine, onStatus) {
    const lines = []; let result = null;
    const r = await window.PyRun.run(code, null, (m) => { if (m.status === "print") { if (m.line.startsWith("@@")) return; lines.push(m.line); onLine && onLine(m.line); } else onStatus && onStatus(status(m)); }, 1500000, true);
    (r.out || "").split("\n").forEach((l) => { if (l.startsWith("@@")) result = JSON.parse(l.slice(2)); });
    if (r.error) throw new Error(r.error.split("\n").filter((l) => l.trim()).slice(-1)[0].replace(/^\w*(\.\w+)*(Error|Exception):\s*/, ""));
    return result;
  }
  function editor(el, text) {
    const t = document.createElement("textarea"); t.className = "sd-code"; t.spellcheck = false; t.value = text; t.setAttribute("aria-label", "Source text"); el.appendChild(t);
    t.addEventListener("keydown", (e) => { if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); const s = t.selectionStart; t.setRangeText("  ", s, t.selectionEnd, "end"); } });
    return t;
  }

  /* ---------------------------------------------------------------- a chart with a cursor */
  function chart(parent, spec) {
    const box = document.createElement("div"); box.className = "sd-chart"; box.innerHTML = `<div class="sd-leg"></div><canvas></canvas>`; parent.appendChild(box);
    const c = box.querySelector("canvas"), g = c.getContext("2d"), leg = box.querySelector(".sd-leg"); let cur = null, view = null;
    const xs = spec.x, logx = spec.logx, tx = (v) => (logx ? Math.log10(Math.max(v, 1e-300)) : v);
    function draw() {
      const dpr = window.devicePixelRatio || 1, W = c.clientWidth || 600, H = spec.h || 230; c.style.height = H + "px"; c.width = W * dpr; c.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const x0 = view ? view[0] : tx(xs[0]), x1 = view ? view[1] : tx(xs[xs.length - 1]); let lo = 1e300, hi = -1e300;
      spec.series.forEach((s) => s.y.forEach((v, i) => { if (v === null || !isFinite(v)) return; const u = tx((s.x || xs)[i]); if (u < Math.min(x0, x1) || u > Math.max(x0, x1)) return; if (v < lo) lo = v; if (v > hi) hi = v; }));
      if (!(hi > lo)) { const m = Math.abs(hi) || 1; lo = (isFinite(lo) ? lo : 0) - m * 0.5; hi = lo + m; } const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
      const L = 62, B = 34, px = (u) => L + (u - x0) / ((x1 - x0) || 1) * (W - L - 12), py = (v) => H - B - (v - lo) / (hi - lo) * (H - B - 10);
      g.font = "11px sans-serif"; g.strokeStyle = css("--line"); g.fillStyle = css("--muted"); g.lineWidth = 1;
      const nice = (a, b, n) => { const r = Math.abs(b - a) / n, p = Math.pow(10, Math.floor(Math.log10(r))); const q = [1, 2, 5, 10].map((m) => m * p).find((m) => m >= r) || r, out = []; for (let v = Math.ceil(Math.min(a, b) / q) * q; v <= Math.max(a, b) + q * 1e-9; v += q) out.push(Math.abs(v) < q * 1e-9 ? 0 : v); return out; };
      nice(lo, hi, 5).forEach((v) => { g.beginPath(); g.moveTo(L, py(v)); g.lineTo(W - 12, py(v)); g.stroke(); g.textAlign = "right"; g.fillText(si(v), L - 5, py(v) + 4); });
      if (logx) for (let d = Math.ceil(x0 - 1e-9); d <= x1 + 1e-9; d++) { g.beginPath(); g.moveTo(px(d), 10); g.lineTo(px(d), H - B); g.stroke(); g.textAlign = "center"; g.fillText(si(Math.pow(10, d)), px(d), H - B + 14); }
      else nice(x0, x1, W < 480 ? 4 : 8).forEach((v) => { g.beginPath(); g.moveTo(px(v), 10); g.lineTo(px(v), H - B); g.stroke(); g.textAlign = "center"; g.fillText(si(v), px(v), H - B + 14); });
      g.textAlign = "center"; g.fillText(spec.xlabel || "", (L + W) / 2, H - 4);
      g.save(); g.beginPath(); g.rect(L, 5, W - L - 12, H - B - 3); g.clip();
      spec.series.forEach((s, j) => { g.strokeStyle = s.color || COLORS[j % COLORS.length]; g.globalAlpha = s.alpha || 1; g.lineWidth = s.width || 1.8; g.beginPath(); let pen = false; s.y.forEach((v, i) => { if (v === null || !isFinite(v)) { pen = false; return; } const X = px(tx((s.x || xs)[i])), Y = py(v); pen ? g.lineTo(X, Y) : g.moveTo(X, Y); pen = true; }); g.stroke(); });
      g.globalAlpha = 1; if (cur !== null) { g.strokeStyle = css("--ink"); g.lineWidth = 0.8; g.beginPath(); g.moveTo(px(tx(xs[cur])), 5); g.lineTo(px(tx(xs[cur])), H - B); g.stroke(); } g.restore();
      leg.innerHTML = (spec.title ? `<b>${esc(spec.title)}</b> ` : "") + spec.series.filter((s) => s.name).map((s, j) => `<span style="color:${s.color || COLORS[spec.series.indexOf(s) % COLORS.length]}">${esc(s.name)}${cur !== null && !s.x ? " = " + si(s.y[cur]) + (spec.unit || "") : ""}</span>`).join(" ") + (cur !== null ? ` <span class="muted">at ${si(xs[cur])}${spec.xunit || ""}</span>` : "");
      box._map = (cx) => { const u = x0 + (cx - L) / (W - L - 12) * (x1 - x0); let a = 0, b = xs.length - 1; const up = tx(xs[b]) >= tx(xs[0]); while (b - a > 1) { const m = (a + b) >> 1; (tx(xs[m]) < u) === up ? (a = m) : (b = m); } return Math.abs(tx(xs[a]) - u) < Math.abs(tx(xs[b]) - u) ? a : b; };
      box._u = (cx) => x0 + (cx - L) / (W - L - 12) * (x1 - x0);
    }
    let down = null;
    c.addEventListener("pointermove", (e) => { const r = c.getBoundingClientRect(); cur = box._map(e.clientX - r.left); draw(); });
    c.addEventListener("pointerleave", () => { cur = null; draw(); });
    c.addEventListener("pointerdown", (e) => { down = box._u(e.clientX - c.getBoundingClientRect().left); });
    c.addEventListener("pointerup", (e) => { const u = box._u(e.clientX - c.getBoundingClientRect().left); if (down !== null && Math.abs(u - down) > Math.abs(box._u(c.clientWidth) - box._u(0)) * 0.03) { view = [Math.min(u, down), Math.max(u, down)]; draw(); } down = null; });
    c.addEventListener("dblclick", () => { view = null; draw(); });
    new ResizeObserver(draw).observe(box); draw(); return { draw };
  }

  /* ================================================================ SPICE Studio */
  const MOSM = `.model n1 NMOS(vto=0.45 kp=250u lambda=0.08 gamma=0.4 phi=0.8 cox=11.5m cgso=0.3n cgdo=0.3n)\n.model p1 PMOS(vto=-0.45 kp=90u lambda=0.1 gamma=0.4 phi=0.8 cox=11.5m cgso=0.3n cgdo=0.3n)\n`;
  const SPICE = {
    "RC low-pass": { net: "* Low-pass filter: corner at 1/(2 pi R C) = 1.59 kHz\nV1 in 0 pulse(0 5 0 1u 1u 1m 2m) ac 1\nR1 in out 1k\nC1 out 0 100n\n", an: "ac", f1: "10", f2: "1meg", show: "out" },
    "RLC resonance": { net: "V1 in 0 pulse(0 1 0 10n 10n 50u 100u) ac 1\nR1 in a 20\nL1 a out 100u\nC1 out 0 1n\n", an: "ac", f1: "10k", f2: "10meg", show: "out" },
    "Diode: characteristic": { net: "V1 a 0 0\nD1 a 0 D1N\n.model D1N D(is=2.5n n=1.8 rs=0.5)\n", an: "dc", src: "V1", a: "-0.5", b: "0.9", s: "10m", show: "i(D1)" },
    "Bridge rectifier with capacitor": { net: "* 12 V transformer, 50 Hz\nV1 a b sin(0 17 50)\nD1 a p DX\nD2 b p DX\nD3 0 a DX\nD4 0 b DX\nC1 p 0 1000u\nR1 p 0 50\n.model DX D(is=1n n=1.6)\n", an: "tran", t: "80m", dt: "100u", show: "p, a-b" },
    "Common-emitter amplifier": { net: "VCC vcc 0 12\nVin in 0 sin(0 5m 1k) ac 1\nC1 in b 10u\nR1 vcc b 47k\nR2 b 0 10k\nRC vcc c 2.2k\nRE e 0 470\nCE e 0 100u\nQ1 c b e QN\nC2 c out 10u\nRL out 0 10k\n.model QN NPN(is=1e-14 bf=200 vaf=80 cje=8p cjc=4p tf=400p)\n", an: "ac", f1: "10", f2: "100meg", show: "out" },
    "MOSFET: output characteristics": { net: "* try .param vg=1.2 as well, or sweep the parameter vg: 0.6 0.8 1.0 1.2\n.param vg=0.8\nVD d 0 0\nVG g 0 {vg}\nM1 d g 0 0 n1 w=1u l=0.13u\n" + MOSM, an: "dc", src: "VD", a: "0", b: "1.2", s: "20m", show: "i(M1)", par: "vg", vals: "0.6 0.8 1.0 1.2" },
    "CMOS inverter: transfer curve": { net: "VDD vdd 0 1.2\nVIN in 0 0\nMP out in vdd vdd p1 w=0.9u l=0.13u\nMN out in 0 0 n1 w=0.4u l=0.13u\n" + MOSM, an: "dc", src: "VIN", a: "0", b: "1.2", s: "10m", show: "out, in" },
    "CMOS ring oscillator": { net: "* Five inverters in a circle never come to rest\n.subckt inv a y vdd\nMP y a vdd vdd p1 w=0.9u l=0.13u\nMN y a 0 0 n1 w=0.4u l=0.13u\nC1 y 0 2f\n.ends\nVDD vdd 0 1.2\nX1 a b vdd inv\nX2 b c vdd inv\nX3 c d vdd inv\nX4 d e vdd inv\nX5 e a vdd inv\n.ic v(a)=0\n" + MOSM, an: "tran", t: "1.5n", dt: "3p", show: "a, b" },
    "Differential pair with current mirror": { net: "VDD vdd 0 1.8\nVP p 0 dc 0.9 ac 0.5\nVN n 0 dc 0.9 ac 0.5 180\nM1 x p t 0 n1 w=10u l=0.5u\nM2 out n t 0 n1 w=10u l=0.5u\nM3 x x vdd vdd p1 w=20u l=0.5u\nM4 out x vdd vdd p1 w=20u l=0.5u\nIT t 0 50u\nCL out 0 1p\n" + MOSM, an: "ac", f1: "1k", f2: "10g", show: "out" },
    "Two-stage op-amp (open loop)": { net: "VDD vdd 0 1.8\nVP p 0 dc 0.9 ac 1\nL1 out n 1meg\nC9 n 0 1\n* L1 and C9 close the loop for DC only: a trick to find the operating point\nM1 x n t 0 n1 w=10u l=0.5u\nM2 y p t 0 n1 w=10u l=0.5u\nM3 x x vdd vdd p1 w=10u l=0.5u\nM4 y x vdd vdd p1 w=10u l=0.5u\nM5 t b 0 0 n1 w=5u l=0.5u\nM6 out y vdd vdd p1 w=80u l=0.5u\nM7 out b 0 0 n1 w=20u l=0.5u\nM8 b b 0 0 n1 w=5u l=0.5u\nIB vdd b 20u\nCC y z 2p\nRZ z out 1k\nCL out 0 5p\n" + MOSM, an: "ac", f1: "10", f2: "1g", show: "out" },
    "Op-amp: inverting amplifier": { net: "* A simple op-amp model: gain 100 000, one pole at 10 Hz\n.subckt opamp p n out\nE1 a 0 p n 100k\nR1 a b 1k\nC1 b 0 15.9u\nE2 out 0 b 0 1\n.ends\nVin in 0 sin(0 0.1 10k) ac 1\nR1 in n 1k\nR2 n out 10k\nX1 0 n out opamp\n", an: "ac", f1: "10", f2: "10meg", show: "out" },
    "Low-pass, 2nd order (Sallen-Key)": { net: "E1 out 0 b out 100k\nVin in 0 ac 1 pulse(0 1 0 1u 1u 5m 10m)\nR1 in a 10k\nR2 a b 10k\nC1 a out 22n\nC2 b 0 10n\n", an: "ac", f1: "10", f2: "100k", show: "out", mc: 5 },
    "Buck converter": { net: "* 12 V to about 5 V at 200 kHz\nVIN in 0 12\nVG g 0 pulse(0 1 0 10n 10n 2.1u 5u)\nS1 in sw g 0 SWM\nD1 0 sw DS\nL1 sw out 22u\nC1 out 0 47u\nR1 out 0 5\n.model SWM SW(ron=0.05 roff=10meg vt=0.5 vh=0.2)\n.model DS D(is=10u n=1.05)\n", an: "tran", t: "600u", dt: "200n", show: "out" },
    "Noise of an amplifier": { net: "VCC vcc 0 12\nVin in 0 ac 1\nRS in s 1k\nC1 s b 10u\nR1 vcc b 470k\nRC vcc c 4.7k\nQ1 c b 0 QN\n.model QN NPN(is=1e-14 bf=200 vaf=80 cje=8p cjc=4p tf=400p)\n", an: "noise", f1: "10", f2: "10meg", show: "c" },
  };
  function spice(el) {
    el.innerHTML = `<div class="st-bar"><select class="sp-pre"><option value="">Examples…</option>${Object.keys(SPICE).map((k) => `<option>${k}</option>`).join("")}</select><button class="btn sm sp-run">▶ Simulate</button><button class="btn ghost sm sp-csv">CSV</button><span class="sp-st muted small"></span></div>
      <div class="sd-two"><div class="sp-ed"></div><div class="sp-form">
      <label>Analysis <select data-k="an"><option value="op">Operating point</option><option value="dc">DC sweep</option><option value="ac">AC (frequency)</option><option value="tran">Transient (time)</option><option value="noise">Noise</option></select></label>
      <span data-for="dc"><label>Source <input data-k="src" size="6"></label><label>from <input data-k="a" size="5"></label><label>to <input data-k="b" size="5"></label><label>step <input data-k="s" size="5"></label></span>
      <span data-for="ac noise"><label>from <input data-k="f1" size="6"> Hz</label><label>to <input data-k="f2" size="6"> Hz</label></span>
      <span data-for="tran"><label>until <input data-k="t" size="6"> s</label><label>step <input data-k="dt" size="6"> s</label></span>
      <label title="Node names, differences such as a-b, and currents such as i(V1)">Show <input data-k="show" size="18"></label>
      <details><summary>Sweep a parameter, tolerances</summary><label>Parameter <input data-k="par" size="6"></label><label>values <input data-k="vals" size="16"></label><label>Monte Carlo: R, C, L ± <input data-k="mc" size="3"> %</label></details></div></div><div class="sp-out"></div>`;
    const q = (s) => el.querySelector(s), ed = editor(q(".sp-ed"), ""), F = {}; el.querySelectorAll("[data-k]").forEach((i) => (F[i.dataset.k] = i));
    const D = { an: "tran", src: "V1", a: "0", b: "5", s: "0.1", f1: "10", f2: "1meg", t: "1m", dt: "1u", show: "", par: "", vals: "", mc: "" };
    const show = () => el.querySelectorAll("[data-for]").forEach((s) => (s.hidden = !s.dataset.for.split(" ").includes(F.an.value)));
    const load = (o) => { ed.value = o.net; Object.keys(D).forEach((k) => (F[k].value = o[k] !== undefined ? o[k] : D[k])); show(); };
    F.an.addEventListener("change", show); let last = null;
    async function run() {
      const cfg = {}; Object.keys(D).forEach((k) => (cfg[k] = F[k].value)); store.set("electronics-spice", JSON.stringify(Object.assign({ net: ed.value }, cfg)));
      const st = q(".sp-st"), out = q(".sp-out"); st.textContent = "…"; q(".sp-run").disabled = true; const t0 = performance.now();
      try {
        const r = await python(`import json, re, random
import numpy as np
import tinyspice as ts
net, cfg = json.loads(${JSON.stringify(JSON.stringify(ed.value))}), json.loads(${JSON.stringify(JSON.stringify(cfg))})
val = ts.value
def pick(c, r, name):
    name = name.strip()
    m = re.fullmatch(r"[iI]\\((.+)\\)", name)
    if m: return r.i(m.group(1))
    m = re.fullmatch(r"(?:[vV]\\()?([^()\\-]+)-([^()\\-]+)\\)?", name)
    if m: return r[m.group(1).strip()] - r[m.group(2).strip()]
    return r[re.sub(r"^[vV]\\((.+)\\)$", r"\\1", name)]
def analyse(c):
    a = cfg["an"]
    if a == "op": return c.op(), [0.0]
    if a == "dc":
        s, e, d = val(cfg["a"]), val(cfg["b"]), abs(val(cfg["s"]))
        x = np.linspace(s, e, min(int(round(abs(e - s) / d)) + 1, 2001)); return c.dc(cfg["src"], x), x
    if a == "tran":
        t, d = val(cfg["t"]), val(cfg["dt"])
        if t / d > 40000: raise ValueError("more than 40000 time steps: choose a larger step")
        r = c.tran(t, d); return r, r.t
    f = np.logspace(np.log10(val(cfg["f1"])), np.log10(val(cfg["f2"])), 241)
    return (c.ac(f), f) if a == "ac" else (None, f)
runs, a = [], cfg["an"]
def one(label, change=None, **par):
    c = ts.Circuit(net, **par)
    if change: change(c)
    names = [n for n in cfg["show"].split(",") if n.strip()] or [n for n in c.nodes() if "." not in n][:6]
    if a == "noise":
        f = np.logspace(np.log10(val(cfg["f1"])), np.log10(val(cfg["f2"])), 121)
        n = c.noise(names[0].strip(), f)
        top = sorted(n.parts.items(), key=lambda kv: -np.trapezoid(kv[1], f))[:5]
        runs.append({"label": label, "x": f.tolist(), "y": {f"total at {names[0].strip()}": (n * 1e9).tolist(), **{k: (np.sqrt(v) * 1e9).tolist() for k, v in top}}, "rms": float(np.sqrt(np.trapezoid(np.asarray(n) ** 2, f)))}); return
    r, x = analyse(c)
    if a == "op":
        runs.append({"label": label, "nodes": {n: float(r[n]) for n in c.nodes()}, "cur": {e.name: float(r.i(e.name)) for e in c.elements if e.kind in "vlrdqmeh"}}); return
    k = max(1, len(x) // 4000)
    y = {n.strip(): np.asarray(pick(c, r, n))[::k] for n in names}
    d = {"label": label, "x": np.asarray(x)[::k].tolist()}
    if a == "ac": d["db"] = {n: ts.db(v).tolist() for n, v in y.items()}; d["ph"] = {n: np.degrees(np.unwrap(np.angle(v))).tolist() for n, v in y.items()}
    else: d["y"] = {n: v.tolist() for n, v in y.items()}
    runs.append(d)
def change_one(c, p, v):
    c.find(p).val = v; c._number()
if cfg["par"].strip() and cfg["vals"].strip():
    p = cfg["par"].strip()
    known = ts.Circuit(net)
    for v in cfg["vals"].replace(",", " ").split()[:12]:
        if p.lower() in known.params: one(f"{p}={v}", None, **{p: val(v)})
        else: one(f"{p}={v}", lambda c, v=v: change_one(c, p, val(v)))
else: one("")
if cfg["mc"].strip():
    tol, rng = float(cfg["mc"]) / 100, random.Random(1)
    def shake(c):
        for e in c.elements:
            if e.kind in "rcl": e.val *= 1 + rng.uniform(-tol, tol)
        c._number()
    for _ in range(30): one("mc", shake)
print("@@" + json.dumps({"an": a, "runs": runs}, allow_nan=False, default=float).replace("NaN", "null"))
`, null, (s) => (st.textContent = s));
        last = r; plotSpice(out, r); st.textContent = `${((performance.now() - t0) / 1000).toFixed(1)} s`;
      } catch (e) { out.innerHTML = `<div class="output warnout"><pre>${esc(e.message)}</pre></div>`; st.textContent = "stopped"; }
      q(".sp-run").disabled = false;
    }
    function plotSpice(out, r) {
      out.innerHTML = ""; const R = r.runs;
      if (r.an === "op") { const o = R[0]; out.innerHTML = `<div class="sd-two"><table><tr><th>Node</th><th>Voltage</th></tr>${Object.entries(o.nodes).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${si(v)}V</td></tr>`).join("")}</table><table><tr><th>Part</th><th>Current</th></tr>${Object.entries(o.cur).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${si(v)}A</td></tr>`).join("")}</table></div>`; return; }
      const sets = (key) => { const s = []; R.forEach((q) => { const mc = q.label === "mc"; Object.entries(q[key]).forEach(([n, y], j) => s.push({ name: mc ? "" : (q.label ? q.label + (Object.keys(q[key]).length > 1 ? " " + n : "") : n), y, x: q === R[0] ? undefined : q.x, color: mc ? COLORS[j % 8] : undefined, alpha: mc ? 0.25 : 1, width: mc ? 1 : 2 })); }); return s; };
      const lab = { dc: ["", ""], tran: ["time", "s"], ac: ["frequency", "Hz"], noise: ["frequency", "Hz"] }[r.an], x = R[0].x;
      if (r.an === "ac") { chart(out, { title: "Magnitude (dB)", x, series: sets("db"), logx: true, xlabel: "frequency in Hz", unit: " dB", xunit: "Hz" }); chart(out, { title: "Phase (degrees)", x, series: sets("ph"), logx: true, xlabel: "frequency in Hz", unit: "°", xunit: "Hz", h: 170 }); }
      else if (r.an === "noise") { chart(out, { title: "Noise density (nV/√Hz)", x, series: sets("y"), logx: true, xlabel: "frequency in Hz", xunit: "Hz" }); out.insertAdjacentHTML("beforeend", `<p>Total noise in this band: <b>${si(R[0].rms)}V</b> rms.</p>`); }
      else { const v = sets("y"), i = v.filter((s) => /i\(/i.test(s.name || "")), u = v.filter((s) => !i.includes(s)); if (u.length) chart(out, { title: "Voltages (V)", x, series: u, xlabel: lab[0] ? lab[0] + " in " + lab[1] : F.src.value + " in V", unit: "V", xunit: lab[1] || "V" }); if (i.length) chart(out, { title: "Currents (A)", x, series: i, xlabel: lab[0] ? lab[0] + " in " + lab[1] : F.src.value + " in V", unit: "A", xunit: lab[1] || "V" }); }
      out.insertAdjacentHTML("beforeend", `<p class="muted small">Move over a curve to read it. Drag across to zoom, double-click to go back.</p>`);
    }
    q(".sp-run").addEventListener("click", run); ed.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); });
    q(".sp-pre").addEventListener("change", (e) => { if (SPICE[e.target.value]) { load(SPICE[e.target.value]); run(); } });
    q(".sp-csv").addEventListener("click", () => { if (!last || last.an === "op") return; const r = last.runs[0], y = r.y || r.db, k = Object.keys(y); download("simulation.csv", ["x," + k.join(","), ...r.x.map((x, i) => [x, ...k.map((n) => y[n][i])].join(","))].join("\n"), "text/csv"); });
    const from = location.hash === "#from-schematic" && store.get("electronics-spice-in"); let saved = null; try { saved = JSON.parse(store.get("electronics-spice") || "null"); } catch (e) { saved = null; }
    if (from) load({ net: "* from the Schematic Studio\n" + from, an: "tran", t: "20m", dt: "20u" }); else load(saved && saved.net ? saved : SPICE["RC low-pass"]);
    const job = location.hash === "#from-suite" && store.get("electronics-spice-job"); if (job) { try { load(JSON.parse(job)); run(); return; } catch (e) { /* broken job */ } }
    if (el.dataset.auto) run();
  }

  /* ================================================================ Verilog Studio */
  const V = {
    "Counter": `module counter(input clk, input rst_n, input en, output reg [3:0] q, output wrap);
  assign wrap = en & (q == 4'd9);
  always @(posedge clk or negedge rst_n)
    if (!rst_n)     q <= 0;
    else if (wrap)  q <= 0;
    else if (en)    q <= q + 1;
endmodule

module tb;                                   // the test bench: it has no ports
  reg clk = 0, rst_n = 0, en = 0;
  wire [3:0] q; wire wrap;
  counter dut(.clk(clk), .rst_n(rst_n), .en(en), .q(q), .wrap(wrap));
  always #5 clk = ~clk;                      // period 10
  initial begin
    #12 rst_n = 1; en = 1;
    repeat (12) @(posedge clk);
    #1 en = 0;
    $display("q = %0d after 12 cycles", q);
    if (q !== 2) $display("ERROR: expected 2"); else $display("passed");
    #30 $finish;
  end
endmodule
`,
    "Traffic light (state machine)": `module traffic(input clk, input rst, input car, output reg [2:0] main, side);   // {red, yellow, green}
  localparam MG = 0, MY = 1, SG = 2, SY = 3;
  reg [1:0] state; reg [3:0] t;
  always @(posedge clk)
    if (rst) begin state <= MG; t <= 0; end
    else begin
      t <= t + 1;
      case (state)
        MG: if (car && t >= 5) begin state <= MY; t <= 0; end
        MY: if (t == 1)        begin state <= SG; t <= 0; end
        SG: if (t == 4)        begin state <= SY; t <= 0; end
        SY: if (t == 1)        begin state <= MG; t <= 0; end
      endcase
    end
  always @* begin
    main = 3'b100; side = 3'b100;            // red unless something else is said
    case (state) MG: main = 3'b001; MY: main = 3'b010; SG: side = 3'b001; SY: side = 3'b010; endcase
  end
endmodule

module tb;
  reg clk = 0, rst = 1, car = 0; wire [2:0] main, side; integer bad = 0;
  traffic dut(clk, rst, car, main, side);
  always #5 clk = ~clk;
  always @(negedge clk) if (!rst && !main[2] && !side[2]) begin bad = bad + 1; $display("%0t: both directions open!", $time); end
  initial begin #12 rst = 0; #60 car = 1; #250 car = 0; #150 $display("%0d dangerous moments", bad); $finish; end
endmodule
`,
    "UART transmitter": `module uart_tx #(parameter DIV = 4)(input clk, rst, start, input [7:0] data, output reg tx, output busy);
  reg [$clog2(DIV)-1:0] div; reg [3:0] left; reg [9:0] shift;
  assign busy = left != 0;
  always @(posedge clk)
    if (rst) begin tx <= 1; left <= 0; div <= 0; shift <= 0; end
    else if (!busy) begin
      tx <= 1; div <= 0;
      if (start) begin shift <= {1'b1, data, 1'b0}; left <= 10; end      // stop bit, data, start bit
    end else begin
      tx <= shift[0];
      if (div == DIV-1) begin div <= 0; shift <= shift >> 1; left <= left - 1; end
      else div <= div + 1;
    end
endmodule

module tb;
  reg clk = 0, rst = 1, start = 0; reg [7:0] data = "K"; wire tx, busy; reg [7:0] got; integer i;
  uart_tx dut(clk, rst, start, data, tx, busy);
  always #5 clk = ~clk;
  initial begin
    #22 rst = 0; @(negedge clk) start = 1; @(negedge clk) start = 0;
    wait (tx == 0); #20;                     // the middle of the start bit
    for (i = 0; i < 8; i = i + 1) begin #40 got[i] = tx; end
    $display("sent %s, received %s", data, got);
    #100 $finish;
  end
endmodule
`,
    "FIFO": `module fifo #(parameter W = 8, D = 4)(input clk, rst, wr, rd, input [W-1:0] din, output [W-1:0] dout, output full, empty);
  localparam A = $clog2(D);
  reg [W-1:0] mem [0:D-1]; reg [A:0] wp, rp;                 // one bit more than the address needs
  assign empty = wp == rp;
  assign full  = wp[A] != rp[A] && wp[A-1:0] == rp[A-1:0];
  assign dout  = mem[rp[A-1:0]];
  always @(posedge clk)
    if (rst) begin wp <= 0; rp <= 0; end
    else begin
      if (wr && !full)  begin mem[wp[A-1:0]] <= din; wp <= wp + 1; end
      if (rd && !empty) rp <= rp + 1;
    end
endmodule

module tb;
  reg clk = 0, rst = 1, wr = 0, rd = 0; reg [7:0] din = 0; wire [7:0] dout; wire full, empty;
  reg [7:0] model [0:255]; integer w = 0, r = 0, n, bad = 0;
  fifo dut(clk, rst, wr, rd, din, dout, full, empty);
  always #5 clk = ~clk;
  initial begin
    #12 rst = 0;
    for (n = 0; n < 200; n = n + 1) begin                    // random traffic, checked against a model
      @(negedge clk); wr = $random; rd = $random; din = $random; #1;
      if (rd && !empty) begin if (dout !== model[r]) bad = bad + 1; r = r + 1; end
      if (wr && !full)  begin model[w] = din; w = w + 1; end
    end
    $display("%0d words written, %0d read, %0d errors", w, r, bad); $finish;
  end
endmodule
`,
    "Blocking or non-blocking?": `// The same three lines twice: once with <=, once with =. Look at the waveforms.
module right(input clk, input d, output reg a, b, c); always @(posedge clk) begin a <= d; b <= a; c <= b; end endmodule
module wrong(input clk, input d, output reg a, b, c); always @(posedge clk) begin a = d; b = a; c = b; end endmodule
module tb;
  reg clk = 0, d = 0; wire a1, b1, c1, a2, b2, c2;
  right r(clk, d, a1, b1, c1); wrong w(clk, d, a2, b2, c2);
  always #5 clk = ~clk;
  initial begin #12 d = 1; #10 d = 0; #60 $finish; end
endmodule
`,
    "CPU: tiny8 sorts numbers": `// tiny8: an 8-bit processor with four registers. One instruction per clock.
//   op rd rs imm      15..12  11..10  9..8  7..0
module tiny8(input clk, input rst_n, input [15:0] ins, input [7:0] rdata,
             output reg [7:0] pc, output [7:0] addr, output [7:0] wdata, output we);
  localparam LDI = 0, MOV = 1, ADD = 2, SUB = 3, AND = 4, OR = 5, XOR = 6, SHR = 7,
             ADDI = 8, LD = 9, ST = 10, JMP = 11, JZ = 12, JC = 13, JNZ = 14, HALT = 15;
  reg [7:0] r0, r1, r2, r3; reg z, c;
  wire [3:0] op = ins[15:12]; wire [1:0] rd = ins[11:10], rs = ins[9:8]; wire [7:0] imm = ins[7:0];

  // register file: two read ports
  wire [7:0] a = rd[1] ? (rd[0] ? r3 : r2) : (rd[0] ? r1 : r0);
  wire [7:0] b = rs[1] ? (rs[0] ? r3 : r2) : (rs[0] ? r1 : r0);

  // arithmetic: one adder for ADD, SUB and ADDI
  wire sub = op == SUB;
  wire [7:0] y = op == ADDI ? imm : sub ? ~b : b;
  wire [8:0] sum = {1'b0, a} + {1'b0, y} + {8'b0, sub};
  reg [7:0] res;
  always @* case (op)
    LDI: res = imm;
    MOV: res = b;
    AND: res = a & b;
    OR:  res = a | b;
    XOR: res = a ^ b;
    SHR: res = {1'b0, b[7:1]};
    LD:  res = rdata;
    default: res = sum[7:0];
  endcase
  wire write = op < ST;
  wire jump = op == JMP | (op == JZ & z) | (op == JC & c) | (op == JNZ & ~z);

  assign addr = b; assign wdata = a; assign we = op == ST;

  always @(posedge clk)
    if (!rst_n) pc <= 0;
    else if (jump) pc <= imm;
    else if (op != HALT) pc <= pc + 8'd1;

  always @(posedge clk)
    if (!rst_n) begin r0 <= 0; r1 <= 0; r2 <= 0; r3 <= 0; z <= 0; c <= 0; end
    else if (write) begin
      case (rd) 0: r0 <= res; 1: r1 <= res; 2: r2 <= res; default: r3 <= res; endcase
      z <= res == 0;
      c <= (op == SHR) ? b[0] : sum[8];
    end
endmodule

module tb;
  reg clk = 0, rst_n = 0; wire [7:0] pc, addr, wdata; wire we;
  reg [15:0] rom [0:255]; reg [7:0] ram [0:255];
  integer i, n = 0, bad = 0;
  tiny8 cpu(.clk(clk), .rst_n(rst_n), .ins(rom[pc]), .rdata(ram[addr]), .pc(pc), .addr(addr), .wdata(wdata), .we(we));
  always #5 clk = ~clk;
  always @(posedge clk) begin if (rst_n) n = n + 1; if (we) ram[addr] <= wdata; end
  initial begin
    for (i = 0; i < 256; i = i + 1) begin rom[i] = 16'hF000; ram[i] = (i * 73 + 41) % 200; end   // eight mixed numbers
    $display("before: %d %d %d %d %d %d %d %d", ram[0], ram[1], ram[2], ram[3], ram[4], ram[5], ram[6], ram[7]);
    // sort them: swap neighbours until nothing changes
    rom[ 0] = 16'h0007;   //       LDI r0, 7         passes that are left
    rom[ 1] = 16'h0410;   //       LDI r1, 16
    rom[ 2] = 16'hA100;   //       ST  r0, [r1]
    rom[ 3] = 16'h0000;   // pass: LDI r0, 0         r0 points to the left neighbour
    rom[ 4] = 16'h9400;   // next: LD  r1, [r0]      left
    rom[ 5] = 16'h8001;   //       ADDI r0, 1
    rom[ 6] = 16'h9800;   //       LD  r2, [r0]      right
    rom[ 7] = 16'h1E00;   //       MOV r3, r2
    rom[ 8] = 16'h3D00;   //       SUB r3, r1        carry = no borrow = right >= left
    rom[ 9] = 16'hD00E;   //       JC  ok
    rom[10] = 16'hA400;   //       ST  r1, [r0]      swap
    rom[11] = 16'h80FF;   //       ADDI r0, 255
    rom[12] = 16'hA800;   //       ST  r2, [r0]
    rom[13] = 16'h8001;   //       ADDI r0, 1
    rom[14] = 16'h1C00;   // ok:   MOV r3, r0
    rom[15] = 16'h8CF9;   //       ADDI r3, 249      r0 = 7?
    rom[16] = 16'hE004;   //       JNZ next
    rom[17] = 16'h0410;   //       LDI r1, 16
    rom[18] = 16'h9900;   //       LD  r2, [r1]
    rom[19] = 16'h88FF;   //       ADDI r2, 255      one pass less
    rom[20] = 16'hA900;   //       ST  r2, [r1]
    rom[21] = 16'hE003;   //       JNZ pass
    rom[22] = 16'hF000;   // done: HALT
    #12 rst_n = 1;
    wait (pc == 8'd22); @(negedge clk);
    $display("after:  %d %d %d %d %d %d %d %d", ram[0], ram[1], ram[2], ram[3], ram[4], ram[5], ram[6], ram[7]);
    for (i = 0; i < 7; i = i + 1) if (ram[i] > ram[i+1]) bad = bad + 1;
    if (bad == 0) $display("sorted, after %0d clocks", n); else $display("ERROR");
    $finish;
  end
endmodule
`,
    "GPU: tinygpu draws a triangle": `// tinygpu: a graphics processor in two parts. The rasteriser finds the covered pixels, four at a time;
// the shader core runs one program on four pixels at once (SIMD).

// one edge of the triangle: e = A*x + B*y + C is positive on the inner side
module edge_unit #(parameter N = 10)(input clk, load, newline, step, input signed [N-1:0] c, input signed [5:0] a, b,
                                     output [3:0] in);
  reg signed [N-1:0] e, row;
  wire signed [N-1:0] a1 = {{(N-6){a[5]}}, a}, b1 = {{(N-6){b[5]}}, b}, a2 = a1 <<< 1, a4 = a1 <<< 2;
  wire signed [N-1:0] e1 = e + a1, e2 = e + a2, e3 = e1 + a2;     // the values at the three pixels to the right
  assign in = {~e3[N-1], ~e2[N-1], ~e1[N-1], ~e[N-1]};
  always @(posedge clk)
    if (load) begin e <= c; row <= c; end
    else if (newline) begin e <= row + b1; row <= row + b1; end
    else if (step) e <= e + a4;
endmodule

// one lane of the shader: accumulator, one register, and a mask that switches it off
module lane(input clk, start, hit, input [1:0] id, input [2:0] op, input [3:0] imm, x, y, output reg [3:0] acc, output reg on);
  reg [3:0] r;
  wire [3:0] m = op == 3 ? r : op == 4 ? ~r : imm;
  wire [3:0] sum = acc + m + {3'b0, op == 4};
  always @(posedge clk)
    if (start) begin on <= hit; acc <= 0; r <= 0; end
    else if (on) case (op)
      0: acc <= {x[3:2], id};            // the position of this pixel
      1: acc <= y;
      2, 3, 4: acc <= sum;               // add a constant, add r, subtract r
      5: r <= acc;
      6: acc <= {1'b0, acc[3:1]};        // half
      7: if (acc < imm) on <= 0;         // discard the pixel: the "if" of a shader
    endcase
endmodule

module shader(input clk, start, input [3:0] hit, input [2:0] op, input [3:0] imm, x, y, output [15:0] colour, output [3:0] on);
  lane l0(clk, start, hit[0], 2'd0, op, imm, x, y, colour[3:0],   on[0]);
  lane l1(clk, start, hit[1], 2'd1, op, imm, x, y, colour[7:4],   on[1]);
  lane l2(clk, start, hit[2], 2'd2, op, imm, x, y, colour[11:8],  on[2]);
  lane l3(clk, start, hit[3], 2'd3, op, imm, x, y, colour[15:12], on[3]);
endmodule

module tb;
  reg clk = 0, load = 1, newline = 0, step = 0, start = 0; reg [2:0] op = 0; reg [3:0] imm = 0;
  reg [3:0] x = 0, y = 0; wire [3:0] i0, i1, i2, on; wire [15:0] colour;
  // the triangle (1,1) (14,4) (4,14)
  edge_unit e0(clk, load, newline, step,  -10'sd10,  -6'sd3,   6'sd13, i0);
  edge_unit e1(clk, load, newline, step,  10'sd180, -6'sd10, -6'sd10, i1);
  edge_unit e2(clk, load, newline, step, -10'sd10,   6'sd13,  -6'sd3, i2);
  shader sh(clk, start, i0 & i1 & i2, op, imm, x, y, colour, on);
  reg [3:0] fb [0:255]; reg [127:0] line; reg [7:0] ink [0:15];
  integer i, j, k, clocks = 0, pixels = 0;
  always #5 clk = ~clk;
  always @(posedge clk) clocks = clocks + 1;
  task run(input [2:0] o, input [3:0] n); begin op = o; imm = n; @(negedge clk); end endtask
  initial begin
    for (i = 0; i < 256; i = i + 1) fb[i] = 0;
    for (i = 0; i < 16; i = i + 1) ink[i] = " ";
    ink[1] = "."; ink[2] = ":"; ink[3] = "-"; ink[4] = "="; ink[5] = "+"; ink[6] = "o"; ink[7] = "x"; ink[8] = "X"; ink[9] = "$"; ink[10] = "#"; ink[11] = "%"; ink[12] = "@"; ink[13] = "M"; ink[14] = "W"; ink[15] = "W";
    @(negedge clk) load = 0;
    for (j = 0; j < 16; j = j + 1) begin
      y = j;
      for (i = 0; i < 16; i = i + 4) begin
        x = i;
        if ((i0 & i1 & i2) != 0) begin                // skip empty groups of pixels
          start = 1; @(negedge clk) start = 0;
          run(0, 0); run(6, 0); run(5, 0);            // r = x / 2
          run(1, 0); run(6, 0); run(3, 0); run(2, 1); // colour = y / 2 + r + 1
          for (k = 0; k < 4; k = k + 1) if (on[k]) begin fb[j*16 + i + k] = colour >> (4*k); pixels = pixels + 1; end
        end
        step = i < 12; newline = i == 12; @(negedge clk) step = 0; newline = 0;
      end
    end
    for (j = 0; j < 16; j = j + 1) begin
      for (i = 0; i < 16; i = i + 1) line = {line[119:0], ink[fb[j*16 + i]]};
      $display("|%s|", line);
    end
    $display("%0d pixels in %0d clocks", pixels, clocks);
    $finish;
  end
endmodule
`,
  };
  function waves(parent, data) {
    parent.innerHTML = `<div class="st-bar"><button class="btn ghost sm" data-z="2">Zoom in</button><button class="btn ghost sm" data-z="0.5">Zoom out</button><button class="btn ghost sm" data-z="0">All</button><span class="muted small wv-t"></span></div><div class="wv-wrap"><canvas></canvas></div>`;
    const c = parent.querySelector("canvas"), g = c.getContext("2d"), info = parent.querySelector(".wv-t"); let t0 = 0, t1 = data.end || 1, cur = null, drag = null; const row = 26, L = 120;
    const hex = (s, d) => { const x = BigInt(d[2]), v = BigInt(d[1]); if (s.w === 1) return x ? (v ? "x" : "z") : String(d[1]); if (x) return "x".repeat(Math.min(4, Math.ceil(s.w / 4))); return v.toString(16); };
    function draw() {
      const dpr = window.devicePixelRatio || 1, W = parent.clientWidth, H = data.sig.length * row + 24; c.style.width = W + "px"; c.style.height = H + "px"; c.width = W * dpr; c.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const px = (t) => L + (t - t0) / (t1 - t0) * (W - L - 6); g.font = "12px monospace"; g.lineWidth = 1.5; g.fillStyle = css("--muted"); g.strokeStyle = css("--line");
      const r = (t1 - t0) / Math.max(3, W / 110), p = Math.pow(10, Math.floor(Math.log10(r))), q = Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((m) => m >= r)); for (let t = Math.ceil(t0 / q) * q; t <= t1; t += q) { g.beginPath(); g.moveTo(px(t), 0); g.lineTo(px(t), H - 16); g.stroke(); g.textAlign = "center"; g.fillText(t, px(t), H - 4); }
      data.sig.forEach((s, i) => {
        const y = i * row + 4, h = row - 9; g.textAlign = "left"; g.fillStyle = css("--ink"); g.fillText(s.n.length > 15 ? "…" + s.n.slice(-14) : s.n, 4, y + 13); g.save(); g.beginPath(); g.rect(L, y - 3, W - L, row); g.clip();
        for (let k = 0; k < s.log.length; k++) {
          const d = s.log[k], a = Math.max(px(d[0]), L - 5), e = Math.min(k + 1 < s.log.length ? px(s.log[k + 1][0]) : W + 5, W + 5); if (e < L || a > W) continue; const unk = d[2] !== "0" && d[2] !== 0; g.strokeStyle = unk ? css("--bad") : css("--good");
          if (s.w === 1) { const lv = unk ? 0.5 : +d[1] ? 0 : 1, yy = y + lv * h; g.beginPath(); if (k && px(d[0]) >= L) { const o = s.log[k - 1], ol = o[2] !== "0" && o[2] !== 0 ? 0.5 : +o[1] ? 0 : 1; g.moveTo(a, y + ol * h); g.lineTo(a, yy); } else g.moveTo(a, yy); g.lineTo(e, yy); g.stroke(); if (!unk && +d[1]) { g.globalAlpha = 0.1; g.fillStyle = css("--good"); g.fillRect(a, y, e - a, h); g.globalAlpha = 1; } }
          else { const m = Math.min(3, (e - a) / 2); g.beginPath(); g.moveTo(a, y + h / 2); g.lineTo(a + m, y); g.lineTo(e - m, y); g.lineTo(e, y + h / 2); g.lineTo(e - m, y + h); g.lineTo(a + m, y + h); g.closePath(); g.stroke(); const tx = hex(s, d); g.fillStyle = unk ? css("--bad") : css("--ink"); if (g.measureText(tx).width < e - Math.max(a, L) - 6) { g.textAlign = "center"; g.fillText(tx, (Math.max(a, L) + Math.min(e, W)) / 2, y + 13); } }
        } g.restore();
      });
      if (cur !== null) { g.strokeStyle = css("--accent"); g.beginPath(); g.moveTo(px(cur), 0); g.lineTo(px(cur), H - 16); g.stroke(); info.textContent = `t = ${cur}: ` + data.sig.slice(0, 40).map((s) => { let v = s.log[0]; for (const d of s.log) if (d[0] <= cur) v = d; else break; return s.n + "=" + hex(s, v); }).join("  "); }
      draw.inv = (x) => t0 + (x - L) / (W - L - 6) * (t1 - t0);
    }
    parent.querySelectorAll("[data-z]").forEach((b) => b.addEventListener("click", () => { const z = +b.dataset.z; if (!z) { t0 = 0; t1 = data.end; } else { const m = cur !== null ? cur : (t0 + t1) / 2, w = (t1 - t0) / z / 2; t0 = Math.max(0, m - w); t1 = Math.min(data.end, m + w); if (t1 - t0 < 4) t1 = t0 + 4; } draw(); }));
    c.addEventListener("pointerdown", (e) => { drag = [e.clientX, t0, t1]; cur = Math.max(0, Math.round(draw.inv(e.clientX - c.getBoundingClientRect().left))); draw(); });
    c.addEventListener("pointermove", (e) => { if (!drag || !e.buttons) return; const W = parent.clientWidth, d = (e.clientX - drag[0]) / (W - L) * (drag[2] - drag[1]), w = drag[2] - drag[1]; t0 = Math.max(0, Math.min(data.end - w, drag[1] - d)); t1 = t0 + w; draw(); });
    new ResizeObserver(draw).observe(parent); draw();
  }
  const PYV = (src, until) => `import json
from tinyverilog import Simulator
s = Simulator(json.loads(${JSON.stringify(JSON.stringify(src))}))
s.run(${until})
print(s.output, end="")
sig = [x for x in s.signals if x.log and len(x.log) < 20000]
sig.sort(key=lambda x: x.name.count("."))
print("\\n@@" + json.dumps({"end": max(s.time, 1), "done": s.finished, "sig": [{"n": x.name, "w": x.w, "log": [[t, str(v), str(u)] for t, v, u in x.log]} for x in sig[:60]], "vcd": s.vcd()}))
`;
  function verilog(el) {
    el.innerHTML = `<div class="st-bar"><select class="sp-pre"><option value="">Examples…</option>${Object.keys(V).map((k) => `<option>${k}</option>`).join("")}</select><button class="btn sm vl-run">▶ Simulate</button><label class="small">at most <input class="vl-t" value="100000" size="7"> time units</label><button class="btn ghost sm vl-vcd">VCD file</button><button class="btn ghost sm vl-chip">To the VLSI House</button><span class="sp-st muted small"></span></div><div class="vl-ed"></div><pre class="sd-con" hidden></pre><div class="vl-wave"></div>`;
    const q = (s) => el.querySelector(s), ed = editor(q(".vl-ed"), (location.hash === "#from-suite" && store.get("electronics-verilog-in")) || store.get("electronics-verilog") || V.Counter); ed.classList.add("tall"); let last = null;
    async function run() {
      const st = q(".sp-st"), con = q(".sd-con"); store.set("electronics-verilog", ed.value); con.hidden = false; con.textContent = ""; con.classList.remove("bad"); q(".vl-run").disabled = true; const t0 = performance.now();
      try { last = await python(PYV(ed.value, Math.max(1, parseInt(q(".vl-t").value) || 100000)), (l) => { if (con.textContent.length < 60000) con.textContent += l + "\n"; }, (s) => (st.textContent = s)); if (!con.textContent.trim()) con.textContent = "(nothing printed: use $display in the test bench)"; waves(q(".vl-wave"), last); st.textContent = `${last.done ? "finished" : "stopped"} at time ${last.end}, ${((performance.now() - t0) / 1000).toFixed(1)} s`; }
      catch (e) { con.textContent += e.message; con.classList.add("bad"); st.textContent = "error"; }
      q(".vl-run").disabled = false;
    }
    q(".vl-run").addEventListener("click", run); ed.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); });
    q(".sp-pre").addEventListener("change", (e) => { if (V[e.target.value]) { ed.value = V[e.target.value]; run(); } });
    q(".vl-vcd").addEventListener("click", () => last && download("waves.vcd", last.vcd));
    q(".vl-chip").addEventListener("click", () => { store.set("electronics-chip-in", ed.value); location.href = (document.body.dataset.root || "") + "vlsi.html#from-verilog"; });
  }

  /* ================================================================ VLSI House */
  const strip = (k) => V[k];
  const CHIPS = {
    "CPU: tiny8, an 8-bit processor (557 cells)": { src: strip("CPU: tiny8 sorts numbers").split("\nmodule tb")[0], period: 4, util: 55 },
    "GPU: tinygpu, four shader lanes (592 cells)": { src: strip("GPU: tinygpu draws a triangle").split("\nmodule tb")[0].replace(/\/\/ one edge of the triangle[\s\S]*?endmodule\n\n/, ""), period: 2.5, util: 55 },
    "GPU: one edge unit of the rasteriser (269 cells)": { src: strip("GPU: tinygpu draws a triangle").split("\n// one lane of the shader")[0], period: 2.5, util: 50 },
    "Counter (tiny: start here)": { src: strip("Counter"), period: 2 }, "Traffic light": { src: strip("Traffic light (state machine)"), period: 2 }, "UART transmitter": { src: strip("UART transmitter"), period: 2 },
    "8-bit adder": { src: `module fa(input a, b, c, output s, co);\n  assign s = a ^ b ^ c;\n  assign co = a & b | c & (a ^ b);\nendmodule\n\nmodule adder #(parameter N = 8)(input [N-1:0] a, b, output [N:0] s);\n  wire [N:0] c;\n  assign c[0] = 0;\n  assign s[N] = c[N];\n  genvar i;\n  generate for (i = 0; i < N; i = i + 1) begin : g\n    fa f(a[i], b[i], c[i], s[i], c[i+1]);\n  end endgenerate\nendmodule\n`, period: 2 },
    "4-bit ALU with register": { src: `module alu4(input clk, rst_n, input [1:0] op, input [3:0] a, b, output reg [3:0] y, output zero);\n  assign zero = y == 0;\n  always @(posedge clk or negedge rst_n)\n    if (!rst_n) y <= 0;\n    else case (op)\n      2'd0: y <= a + b;\n      2'd1: y <= a - b;\n      2'd2: y <= a & b;\n      2'd3: y <= a ^ b;\n    endcase\nendmodule\n`, period: 1.5 },
    "FIFO, 4 words of 4 bits": { src: strip("FIFO").replace("W = 8", "W = 4").split("module tb")[0], period: 2 },
    "tiny4: a 4-bit processor (Module 33)": { period: 3.3, src: `module tiny4(input clk, input rst_n, input [7:0] ins, input [3:0] in, output reg [3:0] pc, output reg [3:0] out);
  reg [3:0] a, b; reg c;
  wire [3:0] op = ins[7:4], n = ins[3:0];
  wire sub = (op == 4'd3), imm = (op == 4'd1);
  wire [3:0] y = imm ? n : sub ? ~b : b;
  wire [4:0] sum = {1'b0, a} + {1'b0, y} + {4'b0, sub};       // one adder for three instructions
  wire arith = (op == 4'd1) | (op == 4'd2) | sub;
  wire jump = (op == 4'd9) | (op == 4'd10 & c) | (op == 4'd11 & a == 4'd0);
  always @(posedge clk)
    if (!rst_n) begin pc <= 0; out <= 0; a <= 0; b <= 0; c <= 0; end
    else begin
      if (jump) pc <= n;
      else if (op != 4'd15) pc <= pc + 4'd1;
      if (arith) c <= sum[4];
      if (op == 4'd8) out <= a;
      if (op == 4'd4 | op == 4'd12) b <= a;
      case (op)
        4'd0: a <= n;
        4'd1, 4'd2, 4'd3: a <= sum[3:0];
        4'd5: a <= a & b;
        4'd6: a <= a ^ b;
        4'd7: a <= in;
        4'd12: a <= b;
        default: a <= a;
      endcase
    end
endmodule` },
  };
  const STEPS = [["lint", "Check the Verilog"], ["synthesize", "Synthesis"], ["map_cells", "Map to cells"], ["buffer", "Buffers"], ["place", "Placement"], ["clock_tree", "Clock tree"], ["route", "Routing"], ["timing", "Timing"], ["power", "Equivalence, power"], ["drc", "Design rules"], ["lvs", "Layout = netlist"]];
  const LAY = { nwell: "#efe9c8", diff: "#7fc97f", poly: "#e4576e", metal1: "#4a90d9", metal2: "#9b59b6", metal3: "#e67e22", metal4: "#16a085", metal5: "#c0a000" };
  function vlsi(el) {
    el.innerHTML = `<div class="st-bar"><select class="sp-pre"><option value="">Designs…</option>${Object.keys(CHIPS).map((k) => `<option>${k}</option>`).join("")}</select><label class="small">Clock period <input class="vh-p" value="2" size="4"> ns</label><label class="small">Core filled to <input class="vh-u" value="60" size="3"> %</label><label class="small">Start value <input class="vh-s" value="1" size="3"></label><button class="btn sm vh-run">▶ Build the chip</button><button class="btn ghost sm vh-stop" hidden>■ Stop</button><span class="sp-st muted small"></span></div>
      <div class="vh-tabs"></div><div class="vh-pane" data-p="Verilog"></div>
      <div class="vh-pane" data-p="Flow" hidden><ol class="vh-steps"></ol></div>
      <div class="vh-pane" data-p="Layout" hidden><div class="vh-lay"></div><div class="vh-cv"><canvas></canvas></div><div class="vh-info small muted">Build a chip first.</div></div>
      <div class="vh-pane" data-p="Timing" hidden><div class="vh-tim"><p class="muted">Build a chip first.</p></div></div>
      <div class="vh-pane" data-p="Netlist" hidden><pre class="sd-con vh-net"></pre></div>
      <div class="vh-pane" data-p="Cells" hidden><div class="vh-cell"></div></div>
      <div class="vh-pane" data-p="Files" hidden><div class="vh-files"><p class="muted">Build a chip first.</p></div></div>`;
    const q = (s) => el.querySelector(s), tabs = q(".vh-tabs"); let R = null, vis = { nwell: 0, diff: 1, poly: 1, metal1: 1, metal2: 1, metal3: 1, metal4: 1, metal5: 1 }, hi = new Set(), view = null;
    const ed = editor(q('[data-p="Verilog"]'), CHIPS["Counter (tiny: start here)"].src); ed.classList.add("tall");
    el.querySelectorAll(".vh-pane").forEach((p) => { const b = document.createElement("button"); b.textContent = p.dataset.p; b.addEventListener("click", () => tab(p.dataset.p)); tabs.appendChild(b); });
    function tab(n) { el.querySelectorAll(".vh-pane").forEach((p) => (p.hidden = p.dataset.p !== n)); [...tabs.children].forEach((b) => b.classList.toggle("on", b.textContent === n)); if (n === "Layout") draw(); if (n === "Cells") cells(); }
    tab("Verilog");
    async function run() {
      const st = q(".sp-st"), ol = q(".vh-steps"); store.set("electronics-chip", ed.value); tab("Flow"); q(".vh-run").disabled = true; q(".vh-stop").hidden = false; R = null;
      ol.innerHTML = STEPS.map(([k, n]) => `<li data-s="${k}"><b>${n}</b><div class="vh-log"></div></li>`).join(""); let now = null; const t0 = performance.now(); hi = new Set(); view = null;
      const mark = (s, c) => { const li = ol.querySelector(`[data-s="${s}"]`); if (li) li.className = c; };
      try {
        R = await python(`import json, base64
from tinychip import Chip
src = json.loads(${JSON.stringify(JSON.stringify(ed.value))})
print("#lint", flush=True)
from tinyverilog import Parser
mods = Parser(src).modules()
print("modules: " + ", ".join(mods), flush=True)
c = Chip(src, period=${Math.max(0.05, parseFloat(q(".vh-p").value) || 2)}, utilization=${Math.max(0.2, Math.min(0.85, (parseFloat(q(".vh-u").value) || 60) / 100))}, seed=${parseInt(q(".vh-s").value) || 1})
print("chip: " + c.top, flush=True)
n = 0
for step in ${JSON.stringify(STEPS.slice(1).map((s) => s[0]))}:
    print("#" + step, flush=True)
    if step == "place" and len(c.cells) > 700: raise ValueError(f"{len(c.cells)} cells are too many for the browser (limit 700). Run tinychip.py on your computer.")
    getattr(c, step)()
    for l in c.log[n:]: print(l, flush=True)
    n = len(c.log)
sh = [[s[0], *[round(v, 3) for v in s[1:5]], s[5]] for s in c.shapes() if s[0] in ("metal1","metal2","metal3","metal4","metal5")]
print("@@" + json.dumps({"top": c.top, "ok": c.ok(), "W": c.W, "H": c.H, "shapes": sh, "sketch": [[s[0], *[round(v, 3) for v in s[1:]]] for s in c.sketch()],
  "cells": [[x.name, x.kind, x.x * 0.5, x.row * 4.0, x.w * 0.5, x.pins, x.out] for x in c.cells], "pads": {k: list(v) for k, v in c.pads.items()}, "path": c.path, "slack": c.slack, "period": c.period, "fmax": min(c.fmax, 1e9),
  "ends": [[e[3], e[0]] for e in c.ends[:400]], "power": c.power_uw, "bad": [list(b) for b in c.violations[:200]], "net": c.netlist(), "spice": c.spice(), "svg": c.svg(), "gds": base64.b64encode(c.gds()).decode(), "report": c.report(), "kinds": c.kinds}))
`, (l) => { if (l[0] === "#") { if (now) mark(now, "done"); now = l.slice(1); mark(now, "busy"); return; } const li = ol.querySelector(`[data-s="${now}"] .vh-log`); if (li) li.textContent += l.replace(/^\w[\w ]*: (?=\S)/, (m) => m) + "\n"; }, (s) => (st.textContent = s));
        mark(now, "done"); st.textContent = `${R.ok ? "Finished: the chip passes every check" : "Finished, but not everything is fulfilled: look at the steps"} (${((performance.now() - t0) / 1000).toFixed(0)} s)`;
        if (R.slack < 0) mark("timing", "warn"); if (R.bad.length) mark("drc", "warn"); results();
      } catch (e) { mark(now, "bad"); const li = ol.querySelector(`[data-s="${now}"] .vh-log`); if (li) li.textContent += e.message; st.textContent = "stopped"; }
      q(".vh-run").disabled = false; q(".vh-stop").hidden = true;
    }
    function results() {
      q(".vh-net").textContent = R.net;
      const mx = Math.max(...R.ends.map((e) => Math.abs(e[1])), 1);
      q(".vh-tim").innerHTML = `<p>Fastest clock: <b>${R.fmax >= 1e9 ? "–" : Math.round(R.fmax) + " MHz"}</b>. Slack at ${R.period / 1000} ns: <b class="${R.slack < 0 ? "bad" : "good"}">${Math.round(R.slack)} ps</b>. Power: logic ${R.power[0].toFixed(1)} µW, clock ${R.power[1].toFixed(1)} µW, leakage ${R.power[2].toFixed(2)} µW.</p><h3>Critical path</h3><table><tr><th>Cell</th><th>Kind</th><th>Net</th><th>Arrival</th></tr>${R.path.map((p) => `<tr><td>${esc(p[0])}</td><td>${esc(p[1])}</td><td>${esc(p[2])}</td><td>${Math.round(p[3])} ps</td></tr>`).join("")}</table><p><button class="btn ghost sm vh-show">Show the path in the layout</button></p><h3>Slack of all end points</h3><div class="vh-hist">${R.ends.slice(0, 60).map((e) => `<i title="${esc(e[0])}: ${Math.round(e[1])} ps" style="height:${Math.max(3, Math.abs(e[1]) / mx * 90)}px;background:${e[1] < 0 ? css("--bad") : css("--good")}"></i>`).join("")}</div>`;
      q(".vh-show").addEventListener("click", () => { hi = new Set(R.path.map((p) => p[2])); tab("Layout"); });
      const f = q(".vh-files"); f.innerHTML = `<p>These are real file formats. The GDS file opens in <a href="https://www.klayout.de/" rel="noopener">KLayout</a>. The process itself is invented for this course, so no factory can make it.</p>`;
      [["Layout (GDSII)", ".gds", () => Uint8Array.from(atob(R.gds), (c) => c.charCodeAt(0))], ["Gate netlist (Verilog)", "_gates.v", () => R.net], ["Transistor netlist (SPICE)", ".cir", () => R.spice], ["Picture (SVG)", ".svg", () => R.svg], ["Report", ".txt", () => R.report]].forEach(([n, x, d]) => { const b = document.createElement("button"); b.className = "btn ghost sm"; b.textContent = n; b.addEventListener("click", () => download(R.top + x, d())); f.appendChild(b); });
      q(".vh-lay").innerHTML = Object.keys(LAY).map((k) => `<label><input type="checkbox" data-l="${k}" ${vis[k] ? "checked" : ""}><i style="background:${LAY[k]}"></i>${k}</label>`).join(""); q(".vh-lay").querySelectorAll("input").forEach((i) => i.addEventListener("change", () => { vis[i.dataset.l] = i.checked; draw(); }));
      q(".vh-info").textContent = "Click a wire or a cell. Drag to move, wheel or two buttons to zoom."; tab("Layout");
    }
    const cv = q(".vh-cv canvas"), g = cv.getContext("2d"); let grab = null;
    function draw() {
      if (!R) return; const W = q(".vh-cv").clientWidth, H = Math.min(640, Math.max(320, W * 0.75)), dpr = window.devicePixelRatio || 1; if (!W) return; cv.style.width = W + "px"; cv.style.height = H + "px"; cv.width = W * dpr; cv.height = H * dpr;
      if (!view) { const s = Math.min(W / (R.W + 9), H / (R.H + 5)); view = { s, x: (W / s - R.W) / 2, y: (H / s - R.H) / 2 }; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = css("--card"); g.fillRect(0, 0, W, H); const X = (x) => (x + view.x) * view.s, Y = (y) => H - (y + view.y) * view.s;
      const rect = (s, col, a) => { g.globalAlpha = a; g.fillStyle = col; g.fillRect(X(s[1]), Y(s[4]), (s[3] - s[1]) * view.s, (s[4] - s[2]) * view.s); };
      R.sketch.forEach((s) => { if (s[0] === "outline") { g.globalAlpha = 1; g.strokeStyle = css("--muted"); g.lineWidth = 0.7; g.strokeRect(X(s[1]), Y(s[4]), (s[3] - s[1]) * view.s, (s[4] - s[2]) * view.s); } else if (vis[s[0]]) rect(s, LAY[s[0]], hi.size ? 0.25 : 0.7); });
      if (view.s > 14) { g.globalAlpha = 1; g.fillStyle = css("--ink"); g.font = `${Math.min(13, view.s * 0.7)}px sans-serif`; g.textAlign = "center"; R.cells.forEach((c) => g.fillText(c[1], X(c[2] + c[4] / 2), Y(c[3] + 1.9))); }
      R.shapes.forEach((s) => { if (vis[s[0]] && !hi.has(s[5])) rect(s, LAY[s[0]], hi.size ? 0.12 : 0.62); }); R.shapes.forEach((s) => { if (hi.has(s[5])) rect(s, "#e00020", 0.95); });
      g.globalAlpha = 1; R.bad.forEach((b) => { g.strokeStyle = "#f00"; g.lineWidth = 2; g.beginPath(); g.arc(X((b[2] + b[4]) / 2), Y((b[3] + b[5]) / 2), 8, 0, 7); g.stroke(); });
      g.fillStyle = css("--ink"); g.font = "11px sans-serif"; Object.entries(R.pads).forEach(([n, p]) => { g.beginPath(); g.arc(X(p[0]), Y(p[1]), 3.5, 0, 7); g.fill(); g.textAlign = p[0] === 0 ? "right" : p[0] >= R.W ? "left" : "center"; g.fillText(n, X(p[0]) + (p[0] === 0 ? -6 : p[0] >= R.W ? 6 : 0), Y(p[1]) + (p[1] === 0 ? 14 : p[1] >= R.H ? -7 : 4)); });
      draw.at = (px, py) => [px / view.s - view.x, (H - py) / view.s - view.y];
    }
    const zoom = (f, px, py) => { const [x, y] = draw.at(px, py), H = cv.clientHeight; view.s *= f; view.x = px / view.s - x; view.y = (H - py) / view.s - y; draw(); };
    cv.addEventListener("wheel", (e) => { if (!R) return; e.preventDefault(); const r = cv.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0012), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    cv.addEventListener("pointerdown", (e) => { if (R) { grab = [e.clientX, e.clientY, view.x, view.y, 0]; cv.setPointerCapture(e.pointerId); } });
    cv.addEventListener("pointermove", (e) => { if (!grab) return; const dx = e.clientX - grab[0], dy = e.clientY - grab[1]; if (Math.hypot(dx, dy) > 4) grab[4] = 1; if (grab[4]) { view.x = grab[2] + dx / view.s; view.y = grab[3] - dy / view.s; draw(); } });
    cv.addEventListener("pointerup", (e) => {
      if (!grab) return; const moved = grab[4]; grab = null; if (moved) return; const r = cv.getBoundingClientRect(), [x, y] = draw.at(e.clientX - r.left, e.clientY - r.top); hi = new Set();
      const s = [...R.shapes].reverse().find((s) => vis[s[0]] && x >= s[1] - 0.1 && x <= s[3] + 0.1 && y >= s[2] - 0.1 && y <= s[4] + 0.1 && s[5] !== "VDD" && s[5] !== "GND"), c = R.cells.find((c) => x >= c[2] && x <= c[2] + c[4] && y >= c[3] && y <= c[3] + 4);
      let t = ""; if (s) { hi.add(s[5]); t = `Net ${s[5]} (${s[0]}): from ${(R.cells.find((q) => q[6] === s[5]) || ["an input pin"])[0]} to ${R.cells.filter((q) => q[5].includes(s[5])).map((q) => q[0]).join(", ") || "an output pin"}. `; } if (c) t += `Cell ${c[0]}: ${c[1]}, inputs ${c[5].join(", ")}, output ${c[6]}.`;
      q(".vh-info").textContent = t || "Click a wire or a cell."; draw();
    });
    let cellDone = false;
    async function cells() {
      if (cellDone) return; cellDone = true; const box = q(".vh-cell"); box.innerHTML = `<p class="muted">Loading the library…</p>`;
      try {
        const L = await python(`import json
from tinycells import SPICE, FUNC, transistors, width, subckt
from tinychip import LIB
print("@@" + json.dumps([[k, SPICE[k][0], transistors(k), width(k) * 0.5, LIB[k], subckt(k)] for k in SPICE]))`, null, (s) => (q(".sp-st").textContent = s)); q(".sp-st").textContent = "";
        box.innerHTML = `<p>The library: each cell is a real transistor circuit. Pick one and simulate it with the SPICE engine.</p><table><tr><th>Cell</th><th>Inputs</th><th>Transistors</th><th>Width</th><th>Own delay</th><th>per fF</th><th></th></tr>${L.map((c, i) => `<tr><td>${c[0]}</td><td>${c[1].join(" ")}</td><td>${c[2]}</td><td>${c[3]} µm</td><td>${c[4][0]} ps</td><td>${c[4][1]} ps</td><td><button class="btn ghost sm" data-c="${i}">Simulate</button></td></tr>`).join("")}</table><div class="vh-cs"></div>`;
        box.addEventListener("click", async (e) => {
          const b = e.target.closest("[data-c]"); if (!b) return; const c = L[+b.dataset.c], o = box.querySelector(".vh-cs"); o.innerHTML = `<p class="muted">Simulating ${c[0]} with ${c[2]} transistors…</p>`; o.scrollIntoView({ behavior: "smooth", block: "nearest" });
          try {
            const r = await python(`import json
from tinycells import MODELS, SPICE, subckt
from tinyspice import Circuit
cell = ${JSON.stringify(c[0])}
pins = SPICE[cell][0]
net = MODELS + subckt(cell) + f"VDD vdd 0 1.2\\nX1 {' '.join(p.lower() for p in pins)} y vdd {cell}\\nCL y 0 8f\\n"
if cell[:3] == "DFF":
    net += "VCK ck 0 pulse(0 1.2 0.3n 40p 40p 0.46n 1n)\\nVD d 0 pulse(1.2 0 1.05n 40p 40p 1.96n 4n)\\n"
    if len(pins) > 2: net += f"VR {pins[2].lower()} 0 pwl(0 0 0.15n 0 0.19n 1.2)\\n"
    stop = 4e-9
else:
    for i, p in enumerate(pins): net += f"V{p} {p.lower()} 0 pulse(0 1.2 {0.5 * 2 ** i}n 40p 40p {0.5 * 2 ** i - 0.04}n {2 ** i}n)\\n"
    stop = 2.0 ** len(pins) * 1e-9 * 0.5 + 0.5e-9
r = Circuit(net).tran(stop, stop / 400)
print("@@" + json.dumps({"x": r.t.tolist(), "y": {p: r[p.lower()].tolist() for p in pins + ["Y"]}}))`);
            o.innerHTML = `<h3>${c[0]}</h3>`; const names = Object.keys(r.y); chart(o, { title: "Each trace is shifted by 1.5 V so that they don't overlap", x: r.x, series: names.map((n, j) => ({ name: n === "Y" ? "output" : n, y: r.y[n].map((v) => v + 1.5 * (names.length - 1 - j)) })), xlabel: "time in s", h: 60 + 55 * names.length }); const p = document.createElement("pre"); p.className = "sd-con"; p.textContent = c[5]; o.appendChild(p);
          } catch (x) { o.innerHTML = `<div class="output warnout"><pre>${esc(x.message)}</pre></div>`; }
        });
      } catch (e) { box.innerHTML = `<div class="output warnout"><pre>${esc(e.message)}</pre></div>`; cellDone = false; }
    }
    q(".vh-run").addEventListener("click", run); q(".vh-stop").addEventListener("click", () => window.PyRun.stop());
    q(".sp-pre").addEventListener("change", (e) => { const d = CHIPS[e.target.value]; if (d) { ed.value = d.src; q(".vh-p").value = d.period; q(".vh-u").value = d.util || 60; tab("Verilog"); } });
    const from = location.hash === "#from-verilog" && store.get("electronics-chip-in"), was = store.get("electronics-chip"); if (from) ed.value = from; else if (was) ed.value = was;
    el._vlsi = { run };
  }
  window.Studios = { chart, spice, verilog, vlsi, python, SPICE, V, CHIPS };
  document.addEventListener("DOMContentLoaded", () => { document.querySelectorAll(".spice-studio").forEach(spice); document.querySelectorAll(".verilog-studio").forEach(verilog); document.querySelectorAll(".vlsi-house").forEach(vlsi);
    /* page.html?show=NAME opens an example; &run=1 also starts it */
    const u = new URLSearchParams(location.search), sel = document.querySelector("main .sp-pre, main .st-preset"), name = u.get("show");
    if (sel && name) { const o = [...sel.options].find((x) => x.text.toLowerCase().startsWith(name.toLowerCase())); if (o) { sel.value = o.value; sel.dispatchEvent(new Event("change")); if (u.get("run")) { const b = document.querySelector("main .vl-run, main .vh-run"); if (b) b.click(); } } }
  });
})();
