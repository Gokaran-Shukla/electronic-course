/* Topic widgets for Electronics Mastery: one function per ":::widget name args" block. Everything is calculated in the page. */
(function () {
  "use strict";
  const W = (window.QWidgets = window.QWidgets || {});
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const PI = Math.PI;
  const COLORS = ["#3b6fd8", "#e2552e", "#2aa36b", "#9b59b6", "#d6a21a", "#16a2b8", "#c2185b"];
  function head(el, title, sub) {
    el.innerHTML = `<div class="w-head"><span class="w-tag">Interactive</span><b>${title}</b></div>${sub ? `<div class="muted small">${sub}</div>` : ""}<div class="w-body"></div>`;
    return el.querySelector(".w-body");
  }
  function canvas(parent, w, h) {
    const c = document.createElement("canvas"); c.className = "w-canvas"; c.style.maxWidth = w + "px"; c.style.aspectRatio = `${w} / ${h}`;
    parent.appendChild(c);
    const ctx = c.getContext("2d");
    const fit = () => { const dpr = window.devicePixelRatio || 1, cw = c.clientWidth || w; c.width = cw * dpr; c.height = (cw * h / w) * dpr; ctx.setTransform(dpr * cw / w, 0, 0, dpr * cw / w, 0, 0); };
    fit();
    return { c, ctx, fit, w, h };
  }
  function bars(values, labels, opts = {}) {
    const max = opts.max || Math.max(...values, 1e-9);
    return `<div class="cm-hist">${values.map((v, i) => `<div class="hb"><div class="hb-col"><div class="hb-bar" style="height:${(v / max) * 100}%;${opts.color ? "background:" + opts.color : ""}"></div></div><div class="hb-v">${opts.fmt ? opts.fmt(v) : (v * 100).toFixed(1) + "%"}</div><div class="hb-k">${labels[i]}</div></div>`).join("")}</div>`;
  }
  /* sliders: defs = [[key, label, min, max, step, value, fmt?], ...]; returns {get(), el} */
  function sliders(parent, defs, onchange) {
    const box = document.createElement("div"); box.className = "w-sliders";
    defs.forEach(([k, lab, mn, mx, st, val]) => {
      const r = document.createElement("div"); r.className = "w-row";
      r.innerHTML = `<span class="w-lab">${lab}</span><input type="range" data-k="${k}" min="${mn}" max="${mx}" step="${st}" value="${val}"><span class="w-val" data-v="${k}"></span>`;
      box.appendChild(r);
    });
    parent.appendChild(box);
    const get = () => { const o = {}; box.querySelectorAll("input").forEach((i) => (o[i.dataset.k] = +i.value)); return o; };
    const show = () => { const v = get(); defs.forEach(([k, , , , st, , fmt]) => { box.querySelector(`[data-v="${k}"]`).textContent = fmt ? fmt(v[k]) : (+v[k]).toFixed(Math.max(0, -Math.floor(Math.log10(+st || 1)))); }); };
    box.querySelectorAll("input").forEach((i) => i.addEventListener("input", () => { show(); onchange(); }));
    show();
    return { get, box, set: (k, v) => { box.querySelector(`[data-k="${k}"]`).value = v; show(); } };
  }
  /* line plot.  spec = {xlim:[a,b], ylim:[c,d], xlabel, ylabel, series:[{x:[],y:[],color,dash,width,label,fill,points}], vlines:[{x,color,label}], hlines, logy} */
  function plot(cv, spec) {
    const c = cv.ctx, Wd = cv.w, Ht = cv.h, L = 56, R = 12, T = 14, B = 34;
    const ink = css("--ink") || "#222", muted = css("--muted") || "#888", line = css("--line") || "#ddd";
    c.clearRect(0, 0, Wd, Ht);
    const [x0, x1] = spec.xlim, [y0, y1] = spec.ylim;
    const ly = spec.logy;
    const fy = (y) => (ly ? Math.log10(Math.max(y, 1e-300)) : y);
    const Y0 = fy(y0), Y1 = fy(y1);
    const px = (x) => L + ((x - x0) / (x1 - x0)) * (Wd - L - R);
    const py = (y) => T + (1 - (fy(y) - Y0) / (Y1 - Y0)) * (Ht - T - B);
    c.strokeStyle = line; c.lineWidth = 1; c.font = "11px system-ui"; c.fillStyle = muted;
    const nice = (a, b, n) => { const span = b - a, st = Math.pow(10, Math.floor(Math.log10(span / n))); const m = span / st / n; const step = st * (m > 5 ? 10 : m > 2 ? 5 : m > 1 ? 2 : 1); const out = []; for (let v = Math.ceil(a / step) * step; v <= b + 1e-9 * step; v += step) out.push(+v.toFixed(10)); return out; };
    const fmt = (v) => (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(0) : +v.toPrecision(4) + "");
    nice(x0, x1, 6).forEach((v) => { c.beginPath(); c.moveTo(px(v), T); c.lineTo(px(v), Ht - B); c.stroke(); c.fillText(fmt(v), px(v) - 10, Ht - B + 14); });
    c.textAlign = "right";
    if (ly) { for (let e = Math.ceil(Y0); e <= Y1; e++) { c.beginPath(); c.moveTo(L, py(10 ** e)); c.lineTo(Wd - R, py(10 ** e)); c.stroke(); c.fillText("1e" + e, L - 4, py(10 ** e) + 4); } }
    else nice(y0, y1, 5).forEach((v) => { c.beginPath(); c.moveTo(L, py(v)); c.lineTo(Wd - R, py(v)); c.stroke(); c.fillText(fmt(v), L - 4, py(v) + 4); });
    c.textAlign = "left";
    c.strokeStyle = ink; c.beginPath(); c.moveTo(L, T); c.lineTo(L, Ht - B); c.lineTo(Wd - R, Ht - B); c.stroke();
    c.fillStyle = ink; c.font = "12px system-ui";
    if (spec.xlabel) c.fillText(spec.xlabel, (L + Wd - R) / 2 - c.measureText(spec.xlabel).width / 2, Ht - 6);
    if (spec.ylabel) { c.save(); c.translate(11, (T + Ht - B) / 2 + c.measureText(spec.ylabel).width / 2); c.rotate(-PI / 2); c.fillText(spec.ylabel, 0, 0); c.restore(); }
    c.save(); c.beginPath(); c.rect(L, T - 2, Wd - L - R, Ht - T - B + 4); c.clip();
    (spec.vlines || []).forEach((v) => { c.strokeStyle = v.color || muted; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(px(v.x), T); c.lineTo(px(v.x), Ht - B); c.stroke(); c.setLineDash([]); if (v.label) { c.fillStyle = v.color || muted; c.fillText(v.label, px(v.x) + 3, T + 12); } });
    (spec.hlines || []).forEach((v) => { c.strokeStyle = v.color || muted; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(L, py(v.y)); c.lineTo(Wd - R, py(v.y)); c.stroke(); c.setLineDash([]); if (v.label) { c.fillStyle = v.color || muted; c.fillText(v.label, Wd - R - c.measureText(v.label).width - 2, py(v.y) - 3); } });
    (spec.series || []).forEach((s, k) => {
      const col = s.color || COLORS[k % COLORS.length];
      if (s.points) { c.fillStyle = col; s.x.forEach((x, i) => { if (isFinite(s.y[i])) { c.beginPath(); c.arc(px(x), py(s.y[i]), s.r || 2.5, 0, 2 * PI); c.fill(); } }); return; }
      c.strokeStyle = col; c.lineWidth = s.width || 2; c.setLineDash(s.dash || []);
      c.beginPath(); let started = false;
      s.x.forEach((x, i) => { const y = s.y[i]; if (!isFinite(y)) { started = false; return; } if (!started) { c.moveTo(px(x), py(y)); started = true; } else c.lineTo(px(x), py(y)); });
      c.stroke(); c.setLineDash([]);
      if (s.fill) { c.globalAlpha = 0.15; c.fillStyle = col; c.lineTo(px(s.x[s.x.length - 1]), py(ly ? y0 : Math.max(y0, 0))); c.lineTo(px(s.x[0]), py(ly ? y0 : Math.max(y0, 0))); c.fill(); c.globalAlpha = 1; }
    });
    c.restore();
    let ly0 = T + 4; c.font = "11px system-ui";
    (spec.series || []).forEach((s, k) => { if (!s.label) return; const col = s.color || COLORS[k % COLORS.length]; c.fillStyle = col; c.fillRect(Wd - R - 130, ly0, 12, 3); c.fillStyle = ink; c.fillText(s.label, Wd - R - 114, ly0 + 5); ly0 += 14; });
    return { px, py };
  }
  const linspace = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
  const fermi = (E, mu, kT) => (kT <= 0 ? (E < mu ? 1 : E > mu ? 0 : 0.5) : 1 / (Math.exp(Math.max(-700, Math.min(700, (E - mu) / kT))) + 1));
  const trapz = (y, x) => { let s = 0; for (let i = 1; i < x.length; i++) s += 0.5 * (y[i] + y[i - 1]) * (x[i] - x[i - 1]); return s; };
  /* ---- sampling: temperature, top-k, top-p ---- */
  /* a running circuit from the Schematic Studio: :::widget schematic NAME OF THE EXAMPLE */
  W.schematic = function (el) { const d = document.createElement("div"); d.className = "schematic"; d.dataset.preset = (el.dataset.args || "").trim(); el.innerHTML = ""; el.appendChild(d); window.Schematic.mount(d); };

  /* output characteristics of a MOSFET with a load line */
  W.mosfet = function (el) {
    const b = head(el, "MOSFET and load line", "The curves show the drain current for several gate voltages. The straight line is the resistor. Where they cross, the circuit settles."), cv = canvas(b, 640, 300), out = document.createElement("p");
    const S = sliders(b, [["vg", "gate voltage", 0, 5, 0.05, 2.5, (v) => v.toFixed(2) + " V"], ["rd", "load resistor", 0.2, 10, 0.1, 2, (v) => v.toFixed(1) + " kΩ"], ["wl", "W / L", 1, 40, 1, 10, (v) => v], ["lam", "λ", 0, 0.1, 0.005, 0.02, (v) => v.toFixed(3) + " /V"]], draw); b.appendChild(out);
    function id(vg, vd, s) { const k = 0.1 * s.wl, ov = vg - 1; if (ov <= 0) return 0; return (vd < ov ? k * (ov * vd - vd * vd / 2) : k * ov * ov / 2) * (1 + s.lam * vd); }
    function draw() {
      const s = S.get(), x = Array.from({ length: 101 }, (_, i) => i * 0.05), ser = [1.5, 2, 2.5, 3, 3.5, 4].map((g) => ({ x, y: x.map((v) => id(g, v, s)), color: "#9aa3b2", width: 1 }));
      ser.push({ x, y: x.map((v) => id(s.vg, v, s)), color: "#3b6fd8", width: 3, label: "at the chosen gate voltage" }, { x: [0, 5], y: [5 / s.rd, 0], color: "#e2552e", width: 2, label: "load line" });
      let a = 0, c = 5; for (let i = 0; i < 50; i++) { const m = (a + c) / 2; (5 - m) / s.rd > id(s.vg, m, s) ? (a = m) : (c = m); } const i = id(s.vg, a, s);
      ser.push({ x: [a], y: [i], color: "#c8382f", points: true });
      plot(cv, { xlim: [0, 5], ylim: [0, Math.min(6, Math.max(3, 5 / s.rd * 1.1))], xlabel: "drain voltage in V", ylabel: "current in mA", series: ser });
      const gm = (id(s.vg + 1e-4, a, s) - i) / 1e-4, ro = 1 / Math.max(1e-9, (id(s.vg, a + 1e-4, s) - i) / 1e-4), ov = s.vg - 1;
      out.innerHTML = `Output <b>${a.toFixed(2)} V</b>, current <b>${i.toFixed(2)} mA</b>, region: <b>${ov <= 0 ? "off" : a < ov ? "linear (triode)" : "saturation"}</b>${ov > 0 ? `, g<sub>m</sub> = ${gm.toFixed(2)} mS, gain ${(-gm / (1 / s.rd + 1 / ro)).toFixed(1)}` : ""}`;
    }
    draw();
  };

  /* second-order low-pass: frequency and step response together */
  W.bode = function (el) {
    const b = head(el, "One circuit, two views", "A series R and L with C to ground. Left: gain over frequency. Right: the answer to a step."), g = document.createElement("div"); g.className = "w-grid2"; b.appendChild(g); const c1 = canvas(g, 420, 260), c2 = canvas(g, 420, 260), out = document.createElement("p");
    const S = sliders(b, [["r", "R", 0, 3, 0.02, 1.6, (v) => { const x = Math.pow(10, v); return x < 1000 ? x.toFixed(0) + " Ω" : (x / 1000).toFixed(2) + " kΩ"; }], ["l", "L", -1, 2, 0.02, 1, (v) => Math.pow(10, v).toFixed(2) + " mH"], ["c", "C", 0, 3, 0.02, 2, (v) => Math.pow(10, v).toFixed(0) + " nF"]], draw); b.appendChild(out);
    function draw() {
      const s = S.get(), R = Math.pow(10, s.r), L = Math.pow(10, s.l) * 1e-3, C = Math.pow(10, s.c) * 1e-9, w0 = 1 / Math.sqrt(L * C), Q = Math.sqrt(L / C) / R, f = Array.from({ length: 200 }, (_, i) => 1 + i * 6 / 199);
      const db = f.map((u) => { const w = 2 * PI * Math.pow(10, u) / w0; return -10 * Math.log10((1 - w * w) ** 2 + (w / Q) ** 2); });
      plot(c1, { xlim: [1, 7], ylim: [-80, 40], xlabel: "log₁₀ of the frequency in Hz", ylabel: "gain in dB", series: [{ x: f, y: db.map((v) => Math.max(-80, v)), color: "#3b6fd8", width: 2.5 }] });
      const T = 12 / w0 * Math.max(1, 0.25 / Q), t = Array.from({ length: 300 }, (_, i) => i * T / 299), a = w0 / (2 * Q);
      const y = t.map((x) => { if (Q > 0.5) { const wd = Math.sqrt(w0 * w0 - a * a); return 1 - Math.exp(-a * x) * (Math.cos(wd * x) + a / wd * Math.sin(wd * x)); } const d = Math.sqrt(Math.max(a * a - w0 * w0, 1e-9 * a * a)), p = a - d, q = a + d; return 1 - (q * Math.exp(-p * x) - p * Math.exp(-q * x)) / (q - p); });
      plot(c2, { xlim: [0, T * 1e6], ylim: [0, 2], xlabel: "time in µs", ylabel: "output", series: [{ x: t.map((x) => x * 1e6), y, color: "#e2552e", width: 2.5 }] });
      const fr = w0 / 2 / PI; out.innerHTML = `Natural frequency <b>${fr < 1e6 ? (fr / 1e3).toFixed(2) + " kHz" : (fr / 1e6).toFixed(2) + " MHz"}</b>, quality factor <b>Q = ${Q.toFixed(2)}</b>: ${Q > 0.5 ? `it rings, overshoot ${(100 * Math.exp(-PI * a / Math.sqrt(w0 * w0 - a * a))).toFixed(0)} %` : "it creeps to the final value without overshoot"}.`;
    }
    draw();
  };
})();
