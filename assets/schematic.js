/* Schematic Studio: draw a circuit on a grid and watch it run. Uses livesim.js. */
(function () {
  "use strict";
  const { Live, pins, DEF, LOGIC } = window.LiveSim;
  const G = 16;
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const si = (x, u) => {
    if (!isFinite(x)) return "?"; const a = Math.abs(x); if (a < 1e-15) return "0 " + (u || "");
    const T = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"], [1e-15, "f"]];
    for (const [m, s] of T) if (a >= m * 0.9995) return +(x / m).toPrecision(3) + " " + s + (u || ""); return "0 " + (u || "");
  };
  const parse = (s) => { const m = String(s).trim().replace(",", ".").match(/^([-+]?[\d.]+(?:e[-+]?\d+)?)\s*([GMkmuµnpf]?)/); return m ? +m[1] * ({ G: 1e9, M: 1e6, k: 1e3, m: 1e-3, u: 1e-6, "µ": 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 }[m[2]] || 1) : NaN; };
  const PALETTE = [
    ["Basic", [["select", "✥ Select"], ["wire", "Wire"], ["gnd", "Ground"], ["r", "Resistor"], ["c", "Capacitor"], ["l", "Inductor"], ["xfmr", "Coupled coils"], ["sw", "Switch"], ["push", "Push button"], ["pot", "Potentiometer"], ["lamp", "Lamp"], ["probe", "Scope probe"]]],
    ["Sources", [["v", "Battery"], ["sine", "Sine"], ["square", "Square wave"], ["i", "Current source"], ["clock", "Clock 5 V"]]],
    ["Semiconductors", [["d", "Diode"], ["led", "LED"], ["zener", "Zener"], ["npn", "NPN"], ["pnp", "PNP"], ["nmos", "NMOS"], ["pmos", "PMOS"]]],
    ["Chips", [["opamp", "Op-amp"], ["comp", "Comparator"], ["not", "NOT"], ["and", "AND"], ["nand", "NAND"], ["or", "OR"], ["nor", "NOR"], ["xor", "XOR"], ["dff", "D flip-flop"]]],
  ];
  const NAME = {}; PALETTE.forEach(([, l]) => l.forEach(([k, n]) => (NAME[k] = n)));
  const FIELDS = { r: [["R", "Ω"]], lamp: [["R", "Ω"]], c: [["C", "F"]], l: [["L", "H"]], xfmr: [["L", "H"], ["L2", "H"], ["K", ""]], v: [["V", "V"]], sine: [["V", "V"], ["f", "Hz"]], square: [["V", "V"], ["f", "Hz"], ["duty", "%"], ["ph", "°"]], clock: [["f", "Hz"]], i: [["I", "A"]], zener: [["Vz", "V"]],
    npn: [["beta", ""]], pnp: [["beta", ""]], nmos: [["Vt", "V"], ["k", "A/V²"]], pmos: [["Vt", "V"], ["k", "A/V²"]], opamp: [["Vmax", "V"]], comp: [["Vmax", "V"]], pot: [["R", "Ω"]] };
  const P = (t, x1, y1, x2, y2, o) => Object.assign({ t, p: [x1, y1, x2, y2] }, JSON.parse(JSON.stringify(DEF[t])), o || {});
  const w = (...a) => { const out = []; for (let i = 0; i + 3 < a.length; i += 2) out.push(P("wire", a[i], a[i + 1], a[i + 2], a[i + 3])); return out; };
  const PRESETS = {
    "Voltage divider": { dt: 1e-4, parts: [P("v", 4, 16, 4, 4, { V: 9 }), P("r", 14, 4, 14, 10, { R: 2000 }), P("r", 14, 10, 14, 16, { R: 1000 }), ...w(4, 4, 14, 4), ...w(4, 16, 14, 16), P("gnd", 4, 16, 4, 17), P("probe", 14, 10, 18, 10), ...w(14, 10, 18, 10)] },
    "RC: charging a capacitor": { dt: 2e-5, parts: [P("square", 4, 16, 4, 4, { V: 5, f: 50 }), P("r", 6, 4, 14, 4, { R: 1000 }), ...w(4, 4, 6, 4), P("c", 14, 4, 14, 16, { C: 1e-6 }), ...w(4, 16, 14, 16), P("gnd", 4, 16, 4, 17), P("probe", 14, 4, 18, 4), ...w(14, 4, 18, 4)] },
    "RLC: ringing": { dt: 5e-6, parts: [P("square", 4, 16, 4, 4, { V: 5, f: 100 }), P("r", 4, 4, 11, 4, { R: 20 }), P("l", 11, 4, 18, 4, { L: 0.01 }), P("c", 18, 4, 18, 16, { C: 1e-6 }), ...w(4, 16, 18, 16), P("gnd", 4, 16, 4, 17), P("probe", 18, 4, 22, 4), ...w(18, 4, 22, 4)] },
    "Power supply: bridge rectifier": { dt: 5e-5, parts: [P("sine", 4, 14, 4, 6, { V: 12, f: 50 }), ...w(4, 6, 4, 3, 12, 3), ...w(4, 14, 4, 17, 12, 17), P("d", 12, 3, 17, 3), P("d", 12, 17, 17, 17), ...w(17, 3, 17, 17), P("d", 9, 10, 12, 3, {}), P("d", 9, 10, 12, 17, {}), P("gnd", 9, 10, 9, 11), ...w(17, 3, 25, 3), P("c", 21, 3, 21, 17, { C: 4.7e-4 }), P("r", 25, 3, 25, 17, { R: 220 }), ...w(21, 17, 25, 17), P("gnd", 21, 17, 21, 18), P("probe", 25, 3, 28, 3), ...w(25, 3, 28, 3)] },
    "LED with a transistor switch": { dt: 1e-4, parts: [P("v", 4, 18, 4, 3, { V: 9 }), ...w(4, 3, 18, 3), P("r", 18, 3, 18, 8, { R: 330 }), P("led", 18, 8, 18, 12), P("npn", 15, 13, 18, 13), ...w(18, 14, 18, 18), ...w(4, 18, 18, 18), P("push", 8, 3, 8, 8), P("r", 8, 8, 8, 13, { R: 10000 }), ...w(8, 13, 15, 13), P("gnd", 4, 18, 4, 19)] },
    "Transistor amplifier": { dt: 1e-5, parts: [P("v", 3, 18, 3, 2, { V: 12 }), ...w(3, 2, 20, 2), ...w(3, 18, 24, 18), P("r", 13, 2, 13, 9, { R: 47000 }), P("r", 13, 9, 13, 18, { R: 10000 }), P("r", 17, 2, 17, 8, { R: 2200 }), P("npn", 14, 9, 17, 9), ...w(13, 9, 14, 9), P("r", 17, 10, 17, 18, { R: 470 }), P("c", 7, 9, 13, 9, { C: 1e-5 }), P("sine", 7, 18, 7, 9, { V: 0.3, f: 1000 }), P("probe", 17, 8, 22, 8), ...w(17, 8, 22, 8), P("probe", 7, 9, 7, 6), P("gnd", 3, 18, 3, 19)] },
    "Blinker with two transistors": { dt: 2e-4, parts: [P("v", 2, 20, 2, 2, { V: 6 }), ...w(2, 2, 24, 2), P("r", 7, 2, 7, 6, { R: 470 }), P("led", 7, 6, 7, 10), P("r", 12, 2, 12, 8, { R: 22000 }), P("r", 17, 2, 17, 8, { R: 27000 }), P("r", 22, 2, 22, 6, { R: 470 }), P("led", 22, 6, 22, 10), P("c", 12, 10, 7, 10, { C: 3.3e-5 }), P("c", 17, 10, 22, 10, { C: 3.3e-5 }), ...w(12, 8, 12, 10), ...w(17, 8, 17, 10), ...w(12, 10, 19, 15), ...w(17, 10, 10, 15), P("npn", 10, 15, 7, 15, { flip: true }), P("npn", 19, 15, 22, 15), ...w(7, 10, 7, 14), ...w(22, 10, 22, 14), ...w(7, 16, 7, 20), ...w(22, 16, 22, 20), ...w(2, 20, 22, 20), P("gnd", 2, 20, 2, 21), P("probe", 22, 12, 26, 12), ...w(22, 12, 26, 12)] },
    "Op-amp amplifier (gain −10)": { dt: 1e-5, parts: [P("sine", 3, 16, 3, 8, { V: 0.5, f: 500 }), P("r", 3, 8, 10, 8, { R: 1000 }), P("opamp", 12, 9, 19, 9), ...w(10, 8, 12, 8), ...w(12, 10, 12, 16), P("gnd", 12, 16, 12, 17), P("r", 10, 3, 19, 3, { R: 10000 }), ...w(10, 3, 10, 8), ...w(19, 3, 19, 9), P("gnd", 3, 16, 3, 17), P("probe", 19, 9, 23, 9), ...w(19, 9, 23, 9), P("probe", 3, 8, 3, 5)] },
    "Op-amp oscillator": { dt: 1e-5, parts: [P("opamp", 10, 8, 17, 8), P("r", 9, 3, 17, 3, { R: 10000 }), ...w(10, 7, 9, 7, 9, 3), ...w(17, 3, 17, 13), P("c", 9, 7, 5, 7, { C: 1e-7 }), ...w(5, 7, 5, 17), P("gnd", 5, 17, 5, 18), P("r", 17, 13, 9, 13, { R: 10000 }), ...w(10, 9, 9, 9, 9, 13), P("r", 9, 13, 9, 17, { R: 10000 }), P("gnd", 9, 17, 9, 18), P("probe", 17, 8, 21, 8), ...w(17, 8, 21, 8), P("probe", 9, 5, 5, 5), ...w(9, 5, 5, 5)] },
    "CMOS inverter": { dt: 1e-4, parts: [P("v", 3, 18, 3, 3, { V: 5 }), ...w(3, 3, 15, 3), P("pmos", 11, 7, 15, 7, { flip: true }), P("nmos", 11, 13, 15, 13), ...w(15, 3, 15, 6), ...w(15, 8, 15, 12), ...w(15, 14, 15, 18), ...w(3, 18, 15, 18), ...w(11, 7, 11, 13), P("square", 8, 18, 8, 10, { V: 5, f: 20 }), ...w(8, 10, 11, 10), P("probe", 15, 10, 19, 10), ...w(15, 10, 19, 10), P("probe", 8, 10, 6, 10), P("gnd", 3, 18, 3, 19)] },
    "Buck converter": { dt: 4e-7, parts: [P("v", 3, 16, 3, 4, { V: 12 }), P("pmos", 10, 8, 10, 4, {}), P("square", 7, 16, 7, 9, { V: 12, f: 20000, duty: 58 }), ...w(3, 4, 9, 4), ...w(7, 9, 7, 8, 10, 8), ...w(11, 4, 14, 4), P("d", 14, 16, 14, 4), P("l", 14, 4, 22, 4, { L: 2.2e-4 }), P("c", 22, 4, 22, 16, { C: 4.7e-5 }), P("r", 26, 4, 26, 16, { R: 10 }), ...w(22, 4, 29, 4), ...w(3, 16, 26, 16), P("gnd", 3, 16, 3, 17), P("probe", 29, 4, 29, 2)] },
    "Logic: half adder": { dt: 1e-3, parts: [P("v", 2, 18, 2, 3, { V: 5 }), P("gnd", 2, 18, 2, 19), ...w(2, 3, 5, 3), P("sw", 5, 3, 9, 3, { on: true }), P("r", 9, 3, 9, 8, { R: 10000 }), P("gnd", 9, 8, 9, 9), ...w(2, 11, 5, 11), P("sw", 5, 11, 9, 11), P("r", 9, 11, 9, 16, { R: 10000 }), P("gnd", 9, 16, 9, 17), P("xor", 15, 6, 20, 6), P("and", 15, 13, 20, 13), ...w(9, 3, 12, 3, 12, 5, 15, 5), ...w(12, 5, 12, 12, 15, 12), ...w(9, 11, 13, 11, 13, 7, 15, 7), ...w(13, 11, 13, 14, 15, 14), P("r", 20, 6, 24, 6, { R: 330 }), P("led", 24, 6, 24, 9), P("gnd", 24, 9, 24, 10), P("r", 20, 13, 24, 13, { R: 330 }), P("led", 24, 13, 24, 16), P("gnd", 24, 16, 24, 17)] },
    "Counter from flip-flops": { dt: 2e-3, parts: [P("clock", 3, 14, 3, 8, { f: 4 }), P("gnd", 3, 14, 3, 15), P("dff", 7, 7, 11, 7), ...w(3, 8, 7, 8), P("not", 11, 3, 7, 3), ...w(11, 3, 11, 7), ...w(7, 3, 5, 3, 5, 6, 7, 6), P("dff", 17, 7, 21, 7), P("not", 21, 3, 17, 3), ...w(21, 3, 21, 7), ...w(17, 3, 15, 3, 15, 6, 17, 6), ...w(7, 3, 7, 1, 13, 1, 13, 8, 17, 8), P("probe", 3, 8, 3, 6), P("probe", 11, 7, 13, 7), P("probe", 21, 7, 24, 7), ...w(21, 7, 24, 7)] },
    "VRM: two phases": { dt: 1e-7, parts: [P("square", 4, 16, 4, 6, { V: 12, f: 1e5, duty: 10 }), P("square", 11, 16, 11, 10, { V: 12, f: 1e5, duty: 10, ph: 180 }), P("l", 4, 6, 16, 6, { L: 2e-6 }), P("l", 11, 10, 16, 10, { L: 2e-6 }), ...w(16, 10, 16, 6, 24, 6), P("c", 20, 6, 20, 16, { C: 4.7e-4 }), P("r", 24, 6, 24, 16, { R: 0.1 }), ...w(4, 16, 24, 16), P("gnd", 4, 16, 4, 17), P("probe", 24, 6, 27, 6), ...w(24, 6, 27, 6), P("probe", 4, 6, 4, 4), ...w(4, 6, 4, 4), P("probe", 11, 10, 11, 8), ...w(11, 10, 11, 8)] },
    "Power-on reset": { dt: 1e-3, parts: [P("v", 3, 16, 3, 4, { V: 5 }), P("sw", 3, 4, 8, 4, { on: true }), ...w(8, 4, 14, 4), P("r", 10, 4, 10, 10, { R: 1e5 }), P("c", 10, 10, 10, 16, { C: 1e-6 }), P("push", 7, 10, 7, 16), ...w(7, 10, 10, 10), P("r", 14, 4, 14, 8, { R: 5600 }), P("r", 14, 8, 14, 16, { R: 10000 }), P("comp", 17, 10, 22, 10), ...w(14, 8, 16, 8, 16, 9, 17, 9), ...w(10, 10, 12, 10, 12, 11, 17, 11), ...w(3, 16, 14, 16), P("gnd", 3, 16, 3, 17), P("probe", 22, 10, 25, 10), ...w(22, 10, 25, 10), P("probe", 10, 10, 10, 8)] },
    "SRAM cell (six transistors)": { dt: 1e-5, parts: [P("v", 3, 18, 3, 3, { V: 5 }), ...w(3, 3, 18, 3), ...w(3, 18, 24, 18), P("pmos", 12, 7, 9, 7), P("nmos", 12, 13, 9, 13, { flip: true }), P("pmos", 15, 7, 18, 7, { flip: true }), P("nmos", 15, 13, 18, 13), ...w(12, 7, 12, 13), ...w(15, 7, 15, 13), ...w(9, 8, 9, 12), ...w(18, 8, 18, 12), ...w(9, 9, 15, 9), ...w(18, 11, 12, 11), ...w(9, 6, 9, 3), ...w(18, 6, 18, 3), ...w(9, 14, 9, 18), ...w(18, 14, 18, 18), P("push", 6, 10, 6, 18), ...w(9, 10, 6, 10), P("push", 21, 10, 21, 18), ...w(18, 10, 24, 10), P("c", 24, 10, 24, 18, { C: 1e-6 }), P("probe", 6, 10, 6, 7), ...w(6, 10, 6, 7), P("probe", 24, 10, 24, 7), ...w(24, 10, 24, 7), P("gnd", 3, 18, 3, 19)] },
    "DRAM cell: a bit that leaks away": { dt: 1e-3, parts: [P("v", 3, 17, 3, 4, { V: 5 }), P("sw", 3, 4, 8, 4, { on: true }), ...w(8, 4, 8, 5, 11, 5), P("r", 8, 5, 8, 17, { R: 10000 }), P("nmos", 12, 9, 12, 5), P("push", 12, 13, 12, 9), P("v", 12, 17, 12, 13, { V: 9 }), P("r", 15, 9, 15, 17, { R: 1e5 }), ...w(12, 9, 15, 9), ...w(13, 5, 26, 5), P("c", 19, 5, 19, 17, { C: 1e-6 }), P("r", 23, 5, 23, 17, { R: 1e6 }), ...w(3, 17, 23, 17), P("gnd", 3, 17, 3, 18), P("probe", 26, 5, 26, 5)] },
    "Push button with bounce filter": { dt: 5e-4, parts: [P("v", 3, 16, 3, 4, { V: 5 }), ...w(3, 4, 8, 4), P("r", 8, 4, 8, 9, { R: 10000 }), P("push", 8, 9, 8, 16), P("r", 8, 9, 14, 9, { R: 10000 }), P("c", 14, 9, 14, 16, { C: 1e-6 }), P("not", 16, 9, 21, 9), ...w(14, 9, 16, 9), ...w(3, 16, 14, 16), P("gnd", 3, 16, 3, 17), P("probe", 21, 9, 24, 9), ...w(21, 9, 24, 9), P("probe", 14, 9, 14, 6), ...w(14, 9, 14, 6), P("probe", 8, 9, 6, 9), ...w(8, 9, 6, 9)] },
    "Push-pull output stage": { dt: 2e-5, parts: [P("v", 3, 10, 3, 4, { V: 6 }), P("v", 3, 16, 3, 10, { V: 6 }), P("gnd", 3, 10, 5, 10), P("npn", 12, 7, 15, 7), P("pnp", 12, 13, 15, 13, { flip: true }), ...w(3, 4, 15, 4, 15, 6), ...w(3, 16, 15, 16, 15, 14), ...w(15, 8, 15, 12), ...w(12, 7, 12, 13), P("sine", 8, 14, 8, 10, { V: 3, f: 200 }), P("gnd", 8, 14, 8, 15), ...w(8, 10, 12, 10), P("r", 20, 10, 20, 15, { R: 100 }), P("gnd", 20, 15, 20, 16), ...w(15, 10, 23, 10), P("probe", 23, 10, 23, 10), P("probe", 8, 10, 8, 8), ...w(8, 10, 8, 8)] },
    "Open-drain bus (I²C)": { dt: 1e-4, parts: [P("v", 3, 16, 3, 3, { V: 5 }), ...w(3, 3, 8, 3), P("r", 8, 3, 8, 8, { R: 4700 }), ...w(8, 8, 25, 8), P("nmos", 10, 12, 13, 12), ...w(13, 11, 13, 8), ...w(13, 13, 13, 16), P("square", 10, 16, 10, 12, { f: 40 }), P("nmos", 17, 12, 20, 12), ...w(20, 11, 20, 8), ...w(20, 13, 20, 16), P("square", 17, 16, 17, 12, { f: 15 }), P("c", 23, 8, 23, 16, { C: 1e-7 }), ...w(3, 16, 23, 16), P("gnd", 3, 16, 3, 17), P("probe", 25, 8, 25, 8)] },
    "Fan speed by PWM": { dt: 1e-5, parts: [P("v", 3, 17, 3, 3, { V: 12 }), ...w(3, 3, 18, 3), P("r", 14, 3, 14, 6, { R: 48 }), P("l", 14, 6, 14, 10, { L: 0.02 }), P("nmos", 11, 12, 14, 12), ...w(14, 10, 14, 11), ...w(14, 13, 14, 17), P("d", 18, 10, 18, 3), ...w(14, 10, 21, 10), P("square", 8, 17, 8, 12, { f: 1000, duty: 40 }), ...w(8, 12, 11, 12), ...w(3, 17, 14, 17), P("gnd", 3, 17, 3, 18), P("probe", 21, 10, 21, 10)] },
    "Latch from two NOR gates": { dt: 1e-3, parts: [P("v", 3, 18, 3, 3, { V: 5 }), ...w(3, 3, 4, 3, 4, 14), P("push", 4, 3, 8, 3), ...w(8, 3, 8, 5, 11, 5), P("r", 8, 5, 6, 9, { R: 10000 }), P("gnd", 6, 9, 6, 10), P("push", 4, 14, 8, 14), ...w(8, 14, 11, 14), P("r", 8, 14, 8, 18, { R: 10000 }), ...w(3, 18, 8, 18), P("gnd", 3, 18, 3, 19), P("nor", 11, 6, 16, 6), P("nor", 11, 13, 16, 13), ...w(16, 6, 18, 6, 18, 9, 10, 11, 10, 12, 11, 12), ...w(16, 13, 18, 13, 18, 11, 10, 8, 10, 7, 11, 7), P("r", 18, 6, 22, 6, { R: 330 }), P("led", 22, 6, 22, 10), P("gnd", 22, 10, 22, 11), P("probe", 18, 13, 22, 13), ...w(18, 13, 22, 13)] },
    "Charge pump: more voltage without a coil": { dt: 1e-6, parts: [P("v", 3, 16, 3, 4, { V: 5 }), ...w(3, 4, 6, 4), P("d", 6, 4, 11, 4), P("c", 11, 4, 11, 11, { C: 1e-6 }), P("square", 11, 16, 11, 11, { V: 5, f: 10000 }), P("d", 11, 4, 17, 4), P("c", 17, 4, 17, 16, { C: 2.2e-6 }), P("r", 21, 4, 21, 16, { R: 5000 }), ...w(17, 4, 24, 4), ...w(3, 16, 21, 16), P("gnd", 3, 16, 3, 17), P("probe", 24, 4, 24, 4), P("probe", 11, 4, 11, 2), ...w(11, 4, 11, 2)] },
    "Wireless charging": { dt: 1e-7, parts: [P("sine", 3, 14, 3, 5, { V: 12, f: 120000 }), P("r", 3, 5, 7, 5, { R: 1 }), P("c", 7, 5, 11, 5, { C: 7.33e-8 }), P("xfmr", 11, 5, 11, 14, { L: 2.4e-5, L2: 2.4e-5, K: 0.35, flip: true }), ...w(3, 14, 11, 14), P("gnd", 3, 14, 3, 15), P("c", 14, 5, 18, 5, { C: 7.33e-8 }), ...w(18, 5, 18, 3), ...w(14, 14, 14, 17, 18, 17), P("d", 18, 3, 24, 3), P("d", 18, 17, 24, 17), P("d", 21, 10, 18, 3), P("d", 21, 10, 18, 17), P("gnd", 21, 10, 21, 11), ...w(24, 3, 24, 17), ...w(24, 3, 33, 3), P("c", 27, 3, 27, 17, { C: 4.7e-6 }), P("r", 31, 3, 31, 17, { R: 10 }), ...w(27, 17, 31, 17), P("gnd", 27, 17, 27, 18), P("probe", 33, 3, 33, 3), P("probe", 18, 5, 20, 5), ...w(18, 5, 20, 5)] },
    "OLED pixel: write once, glow on": { dt: 1e-3, parts: [P("v", 3, 18, 3, 3, { V: 8 }), ...w(3, 3, 18, 3), ...w(3, 18, 18, 18), P("pot", 7, 3, 7, 13, { R: 10000, k: 0.45 }), ...w(7, 13, 7, 18), P("push", 9, 8, 14, 8), P("c", 14, 3, 14, 8, { C: 1e-7 }), P("pmos", 14, 8, 18, 8, { flip: true, k: 0.004 }), ...w(18, 3, 18, 7), P("led", 18, 9, 18, 14), ...w(18, 14, 18, 18), P("gnd", 3, 18, 3, 19), P("probe", 14, 8, 14, 11), ...w(14, 8, 14, 11)] },
    "Camera flash: boost converter": { dt: 2e-7, parts: [P("v", 3, 16, 3, 4, { V: 3.7 }), P("l", 3, 4, 10, 4, { L: 4.7e-5 }), ...w(10, 4, 12, 4, 12, 10), P("nmos", 9, 11, 12, 11, { k: 2 }), ...w(12, 12, 12, 16), P("square", 7, 16, 7, 11, { V: 5, f: 1e5, duty: 70 }), ...w(7, 11, 9, 11), P("d", 12, 4, 18, 4), P("c", 18, 4, 18, 16, { C: 4.7e-6 }), P("r", 21, 4, 21, 16, { R: 2000 }), ...w(18, 4, 23, 4), P("push", 23, 4, 28, 4), P("lamp", 28, 4, 28, 16, { R: 10 }), ...w(3, 16, 28, 16), P("gnd", 3, 16, 3, 17), P("probe", 21, 4, 21, 2), ...w(21, 4, 21, 2)] },
    "Touch key: a finger is a capacitor": { dt: 2e-6, parts: [P("square", 3, 16, 3, 5, { V: 5, f: 1000 }), P("r", 3, 5, 9, 5, { R: 100000 }), P("c", 9, 5, 9, 16, { C: 5e-10 }), ...w(9, 5, 16, 5), P("push", 12, 5, 12, 10), P("c", 12, 10, 12, 16, { C: 1e-9 }), P("comp", 16, 6, 21, 6, { flip: true }), P("v", 15, 16, 15, 10, { V: 2.5 }), ...w(15, 10, 15, 7, 16, 7), P("xor", 25, 5, 30, 5), ...w(21, 6, 25, 6), ...w(3, 5, 3, 2, 24, 2, 24, 4, 25, 4), P("r", 30, 5, 34, 5, { R: 10000 }), P("c", 34, 5, 34, 16, { C: 1e-6 }), ...w(34, 5, 37, 5), ...w(3, 16, 34, 16), P("gnd", 3, 16, 3, 17), P("probe", 37, 5, 37, 5), P("probe", 9, 5, 9, 3), ...w(9, 5, 9, 3)] },
    "Full adder: the atom of a GPU": { dt: 1e-3, parts: [P("v", 2, 20, 2, 3, { V: 5 }), P("gnd", 2, 20, 2, 21), ...w(2, 3, 4, 3, 4, 15), P("sw", 4, 5, 8, 5, { on: true }), P("r", 8, 5, 8, 8, { R: 10000 }), P("gnd", 8, 8, 8, 9), P("sw", 4, 10, 8, 10, { on: true }), P("r", 8, 10, 8, 13, { R: 10000 }), P("gnd", 8, 13, 8, 14), P("sw", 4, 15, 8, 15), P("r", 8, 15, 8, 18, { R: 10000 }), P("gnd", 8, 18, 8, 19), P("xor", 14, 6, 19, 6), ...w(8, 5, 14, 5), ...w(8, 10, 12, 10, 12, 7, 14, 7), P("and", 14, 14, 19, 14), ...w(10, 5, 10, 13, 14, 13), ...w(12, 10, 12, 15, 14, 15), P("xor", 25, 7, 30, 7), ...w(19, 6, 25, 6), ...w(8, 15, 10, 15, 10, 20, 23, 20, 23, 8, 25, 8), P("and", 25, 12, 30, 12), ...w(21, 6, 21, 11, 25, 11), ...w(23, 13, 25, 13), P("or", 34, 13, 39, 13), ...w(30, 12, 34, 12), ...w(19, 14, 20, 14, 20, 17, 32, 17, 32, 14, 34, 14), ...w(30, 7, 30, 3), P("r", 30, 3, 35, 3, { R: 330 }), P("led", 35, 3, 35, 7), P("gnd", 35, 7, 35, 8), P("r", 39, 13, 43, 13, { R: 330 }), P("led", 43, 13, 43, 17), P("gnd", 43, 17, 43, 18)] },
    "Execution mask: write only if allowed": { dt: 1e-3, parts: [P("v", 2, 18, 2, 3, { V: 5 }), P("gnd", 2, 18, 2, 19), ...w(2, 3, 4, 3, 4, 11), P("sw", 4, 5, 8, 5, { on: true }), P("r", 8, 5, 8, 8, { R: 10000 }), P("gnd", 8, 8, 8, 9), P("sw", 4, 11, 8, 11, { on: true }), P("r", 8, 11, 8, 15, { R: 10000 }), P("gnd", 8, 15, 8, 16), P("and", 17, 6, 22, 6), ...w(8, 5, 17, 5), ...w(8, 11, 11, 11, 11, 7, 17, 7), ...w(11, 11, 11, 13), P("not", 11, 13, 16, 13), P("and", 17, 14, 22, 14), ...w(16, 13, 17, 13), P("or", 26, 9, 31, 9), ...w(22, 6, 24, 6, 24, 8, 26, 8), ...w(22, 14, 24, 14, 24, 10, 26, 10), P("dff", 35, 10, 40, 10), ...w(31, 9, 35, 9), P("clock", 33, 18, 33, 14, { f: 3 }), P("gnd", 33, 18, 33, 19), ...w(33, 14, 33, 11, 35, 11), ...w(40, 10, 42, 10, 42, 21, 15, 21, 15, 15, 17, 15), P("r", 42, 10, 46, 10, { R: 330 }), P("led", 46, 10, 46, 14), P("gnd", 46, 14, 46, 15), P("probe", 42, 10, 42, 8), ...w(42, 10, 42, 8), P("probe", 8, 5, 8, 3), ...w(8, 5, 8, 3), P("probe", 33, 14, 31, 14), ...w(33, 14, 31, 14)] },
    "Class D amplifier": { dt: 5e-7, parts: [P("v", 3, 18, 3, 13, { V: 2.5 }), P("sine", 3, 13, 3, 7, { V: 0.25, f: 400 }), ...w(3, 7, 13, 7), P("comp", 13, 8, 19, 8, { flip: true }), P("square", 7, 18, 7, 13, { V: 5, f: 20000 }), P("r", 7, 13, 11, 13, { R: 10000 }), P("c", 11, 13, 11, 18, { C: 1e-8 }), ...w(11, 13, 11, 9, 13, 9), P("l", 19, 8, 25, 8, { L: 4e-4 }), P("c", 25, 8, 25, 18, { C: 4.7e-6 }), P("r", 29, 8, 29, 18, { R: 8 }), ...w(25, 8, 32, 8), ...w(3, 18, 29, 18), P("gnd", 3, 18, 3, 19), P("probe", 32, 8, 32, 8), P("probe", 3, 7, 3, 5), ...w(3, 7, 3, 5)] },
    "H-bridge: alternating current from a battery": { dt: 5e-5, parts: [P("v", 2, 18, 2, 3, { V: 12 }), ...w(2, 3, 20, 3), ...w(2, 18, 27, 18), P("pmos", 7, 7, 10, 7, { flip: true, k: 1 }), P("nmos", 7, 14, 10, 14, { k: 1 }), P("pmos", 23, 7, 20, 7, { k: 1 }), P("nmos", 23, 14, 20, 14, { flip: true, k: 1 }), ...w(10, 3, 10, 6), ...w(20, 3, 20, 6), ...w(10, 15, 10, 18), ...w(20, 15, 20, 18), ...w(10, 8, 10, 13), ...w(20, 8, 20, 13), ...w(7, 7, 7, 14), ...w(23, 7, 23, 14), P("square", 5, 18, 5, 11, { V: 12, f: 50 }), ...w(5, 11, 7, 11), P("square", 27, 18, 27, 11, { V: 12, f: 50, ph: 180 }), ...w(23, 11, 27, 11), P("lamp", 10, 10, 15, 10, { R: 20 }), P("l", 15, 10, 20, 10, { L: 0.05 }), P("gnd", 2, 18, 2, 19), P("probe", 15, 10, 15, 13), ...w(15, 10, 15, 13), P("probe", 20, 10, 18, 5), ...w(20, 10, 18, 5)] },
    "LED backlight with constant current": { dt: 1e-5, parts: [P("v", 2, 17, 2, 1, { V: 12 }), ...w(2, 1, 17, 1), ...w(2, 17, 17, 17), P("r", 5, 1, 5, 6, { R: 45000 }), P("pot", 5, 6, 5, 10, { R: 10000, k: 0.4 }), ...w(5, 10, 5, 17), ...w(7, 8, 8, 8), P("opamp", 8, 9, 13, 9, { flip: true }), P("nmos", 13, 9, 17, 9, { k: 0.05 }), P("led", 17, 1, 17, 4), P("led", 17, 4, 17, 7), ...w(17, 7, 17, 8), ...w(17, 10, 17, 12), P("r", 17, 12, 17, 17, { R: 100 }), P("r", 10, 12, 15, 12, { R: 10000 }), ...w(8, 10, 8, 12, 10, 12), ...w(15, 12, 17, 12), ...w(8, 12, 8, 14), P("c", 8, 14, 13, 14, { C: 1e-8 }), ...w(13, 14, 13, 9), P("gnd", 2, 17, 2, 18), P("probe", 17, 12, 20, 12), ...w(17, 12, 20, 12)] },
    "ECG amplifier: heartbeat out of hum": { dt: 1e-3, parts: [P("sine", 3, 18, 3, 12, { V: 1, f: 50 }), P("square", 3, 12, 3, 5, { V: -0.02, f: 1.2, duty: 10 }), P("gnd", 3, 18, 3, 19), P("opamp", 9, 5, 15, 5), ...w(3, 5, 6, 5, 6, 6, 9, 6), P("opamp", 9, 14, 15, 14), ...w(3, 12, 5, 12, 5, 15, 9, 15), P("r", 9, 2, 15, 2, { R: 100000 }), ...w(9, 2, 9, 4, 7, 4, 7, 8), ...w(15, 2, 15, 5), P("r", 7, 8, 7, 11, { R: 2000 }), ...w(7, 11, 7, 13, 9, 13), P("r", 9, 11, 15, 11, { R: 100000 }), ...w(9, 11, 9, 13), ...w(15, 11, 15, 14), P("r", 15, 5, 20, 5, { R: 10000 }), P("r", 15, 14, 20, 14, { R: 10000 }), P("opamp", 20, 9, 26, 9), ...w(20, 5, 20, 8), ...w(20, 10, 20, 14), P("r", 20, 2, 26, 2, { R: 10000 }), ...w(20, 2, 20, 5), ...w(26, 2, 26, 9), P("r", 20, 14, 20, 18, { R: 10000 }), P("gnd", 20, 18, 20, 19), ...w(26, 9, 29, 9), P("probe", 29, 9, 29, 9), P("probe", 3, 5, 3, 3), ...w(3, 5, 3, 3)] },
    "Defibrillator: charge, then shock": { dt: 1e-4, parts: [P("v", 3, 16, 3, 4, { V: 2000 }), P("r", 3, 4, 8, 4, { R: 5000 }), P("push", 8, 4, 13, 4), P("c", 13, 4, 13, 16, { C: 1e-4 }), P("push", 13, 4, 19, 4), P("l", 19, 4, 25, 4, { L: 0.05 }), P("r", 25, 4, 25, 16, { R: 50 }), ...w(3, 16, 25, 16), ...w(25, 4, 28, 4), P("gnd", 3, 16, 3, 17), P("probe", 28, 4, 28, 4), P("probe", 13, 4, 13, 2), ...w(13, 4, 13, 2)] },
  };

  function mount(el) {
    el.innerHTML = `<div class="st-bar"><select class="st-preset" aria-label="Example circuit"><option value="">Examples…</option>${Object.keys(PRESETS).map((k) => `<option>${k}</option>`).join("")}</select>
      <button class="btn sm" data-a="run">⏸ Pause</button><button class="btn ghost sm" data-a="reset">↺ Restart</button><button class="btn ghost sm" data-a="undo">Undo</button><button class="btn ghost sm" data-a="clear">Empty sheet</button>
      <button class="btn ghost sm" data-a="spice">Open in SPICE Studio</button><button class="btn ghost sm" data-a="share">Copy link</button>
      <label class="st-speed">Speed <input type="range" min="-3" max="1.5" step="0.1" value="0"></label></div>
      <div class="st-pal">${PALETTE.map(([g, l]) => `<div class="st-g"><span>${g}</span>${l.map(([k, n]) => `<button data-t="${k}">${n}</button>`).join("")}</div>`).join("")}</div>
      <div class="st-main"><canvas class="st-canvas" tabindex="0" aria-label="Circuit drawing area"></canvas><div class="st-prop"></div></div>
      <div class="st-msg" role="status"></div><canvas class="st-scope" aria-label="Oscilloscope"></canvas>`;
    const cv = el.querySelector(".st-canvas"), ctx = cv.getContext("2d"), sc = el.querySelector(".st-scope"), sx = sc.getContext("2d"), prop = el.querySelector(".st-prop"), msg = el.querySelector(".st-msg");
    let parts = [], tool = "select", sel = -1, drag = null, live = null, running = true, dt = 1e-4, speed = 1, hist = [], traces = [], dots = [], zoom = 1, off = [0, 0], flow = {};
    const store = "electronics-schematic";
    const snap = () => { hist.push(JSON.stringify({ parts, dt })); if (hist.length > 60) hist.shift(); };
    function rebuild(note) {
      parts = parts.filter((c) => c.t === "gnd" || c.t === "probe" || c.p[0] !== c.p[2] || c.p[1] !== c.p[3]);
      if (sel >= parts.length) sel = -1;
      live = new Live(parts, dt); traces = []; flow = {};
      parts.forEach((c, k) => { if (c.t === "probe") traces.push({ k, y: [] }); });
      msg.textContent = parts.length && !parts.some((c) => c.t === "gnd") ? "Tip: add a ground symbol; until then the minus pole of the first source counts as 0 V." : note || "";
      try { localStorage.setItem(store, JSON.stringify({ parts, dt })); } catch (e) { /* private mode */ }
      props();
    }
    function load(o) { parts = JSON.parse(JSON.stringify(o.parts)); dt = o.dt || 1e-4; sel = -1; fitView(); rebuild(); }
    function fitView() {
      const W = cv.clientWidth, H = cv.clientHeight; if (!parts.length) { zoom = 1; off = [0, 0]; return; }
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9; parts.forEach((q) => { for (let i = 0; i < 4; i += 2) { a = Math.min(a, q.p[i]); c = Math.max(c, q.p[i]); b = Math.min(b, q.p[i + 1]); d = Math.max(d, q.p[i + 1]); } });
      zoom = Math.min(1.6, W / ((c - a + 5) * G), H / ((d - b + 5) * G)); off = [(W / zoom / G - (c - a)) / 2 - a, (H / zoom / G - (d - b)) / 2 - b].map((v) => Math.round(v * 2) / 2);
    }
    const X = (x) => (x + off[0]) * G, Y = (y) => (y + off[1]) * G;
    const grid = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / zoom / G - off[0], (e.clientY - r.top) / zoom / G - off[1]]; };
    function hit(x, y) {
      let best = -1, bd = 0.9;
      parts.forEach((c, k) => {
        const [a, b, d, e] = c.t === "gnd" || c.t === "probe" ? [c.p[0], c.p[1], c.p[0] + 0.01, c.p[1] + 1] : c.p, L = (d - a) ** 2 + (e - b) ** 2, u = Math.max(0, Math.min(1, ((x - a) * (d - a) + (y - b) * (e - b)) / (L || 1)));
        const q = Math.hypot(x - a - u * (d - a), y - b - u * (e - b)) + (c.t === "wire" ? 0.15 : 0); if (q < bd) { bd = q; best = k; }
      }); return best;
    }
    cv.addEventListener("pointerdown", (e) => {
      cv.setPointerCapture(e.pointerId); const [x, y] = grid(e), gx = Math.round(x), gy = Math.round(y); cv.focus({ preventScroll: true });
      if (tool === "select") {
        const k = hit(x, y); sel = k; props();
        if (k >= 0) {
          const c = parts[k];
          if (c.t === "sw") { drag = { mode: "press", k, x, y, was: [...c.p] }; }
          else if (c.t === "push") { c.on = true; drag = { mode: "push", k }; }
          else { const e1 = Math.hypot(x - c.p[0], y - c.p[1]), e2 = Math.hypot(x - c.p[2], y - c.p[3]); drag = { mode: c.t !== "gnd" && c.t !== "probe" && Math.min(e1, e2) < 0.6 ? "end" : "move", end: e1 < e2 ? 0 : 2, k, x: gx, y: gy, was: [...c.p] }; }
        } else drag = { mode: "pan", cx: e.clientX, cy: e.clientY, o: [...off] };
      } else { snap(); parts.push(P(tool, gx, gy, gx, gy + (tool === "gnd" ? 1 : 0))); sel = parts.length - 1; drag = { mode: "new", k: sel }; }
    });
    cv.addEventListener("pointermove", (e) => {
      if (!drag) return; const [x, y] = grid(e), gx = Math.round(x), gy = Math.round(y), c = parts[drag.k];
      if (drag.mode === "pan") { off = [drag.o[0] + (e.clientX - drag.cx) / zoom / G, drag.o[1] + (e.clientY - drag.cy) / zoom / G]; return; }
      if (drag.mode === "press") { if (Math.hypot(x - drag.x, y - drag.y) > 0.8) Object.assign(drag, { mode: "move", x: Math.round(drag.x), y: Math.round(drag.y) }); return; }
      if (drag.mode === "push") return;
      if (drag.mode === "new" || drag.mode === "end") {
        const i = drag.mode === "new" ? 2 : drag.end, o = i === 2 ? 0 : 2; let nx = gx, ny = gy;
        if (c.t !== "wire" && c.t !== "d") { if (Math.abs(gx - c.p[o]) > Math.abs(gy - c.p[o + 1])) ny = c.p[o + 1]; else nx = c.p[o]; }
        if (c.p[i] !== nx || c.p[i + 1] !== ny) { if (drag.mode === "end" && !drag.done) { snap(); drag.done = 1; } c.p[i] = nx; c.p[i + 1] = ny; rebuild(); }
      } else if (gx !== drag.x || gy !== drag.y || drag.done) {
        if (!drag.done) { snap(); drag.done = 1; } const q = drag.was, dx = gx - drag.x, dy = gy - drag.y; const n = [q[0] + dx, q[1] + dy, q[2] + dx, q[3] + dy];
        if (n.join() !== c.p.join()) { c.p = n; rebuild(); }
      }
    });
    const up = () => {
      if (!drag) return; const c = parts[drag.k];
      if (drag.mode === "press") c.on = !c.on;
      if (drag.mode === "push") c.on = false;
      if (drag.mode === "new" && c && c.p[0] === c.p[2] && c.p[1] === c.p[3] && c.t !== "gnd" && c.t !== "probe") { const L = ["npn", "pnp", "nmos", "pmos"].includes(c.t) ? 3 : c.t === "wire" ? 0 : 4; if (L) { c.p[2] += L; rebuild(); } else { parts.pop(); hist.pop(); sel = -1; rebuild(); } }
      if (drag.mode === "new" && tool !== "wire") setTool("select");
      drag = null; props();
    };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey && document.activeElement !== cv) return; e.preventDefault(); const [x, y] = grid(e), z = Math.max(0.3, Math.min(4, zoom * Math.exp(-e.deltaY * 0.0012))); off = [off[0] + x * 0 + (x + off[0]) * (zoom / z - 1), off[1] + (y + off[1]) * (zoom / z - 1)]; zoom = z; }, { passive: false });
    cv.addEventListener("keydown", (e) => {
      if ((e.key === "Delete" || e.key === "Backspace") && sel >= 0) { e.preventDefault(); del(); }
      else if (e.key === "Escape") setTool("select"); else if (e.key === "z" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); }
      else if (e.key === "r" && sel >= 0) turn(); else if (e.key === "w") setTool("wire");
    });
    function setTool(t) { tool = t; el.querySelectorAll("[data-t]").forEach((b) => b.classList.toggle("on", b.dataset.t === t)); cv.style.cursor = t === "select" ? "default" : "crosshair"; }
    function del() { snap(); parts.splice(sel, 1); sel = -1; rebuild(); }
    function undo() { const o = hist.pop(); if (o) { const q = JSON.parse(o); parts = q.parts; dt = q.dt; sel = -1; rebuild(); } }
    function turn() { snap(); const c = parts[sel], [a, b, x, y] = c.p; c.p = [a, b, a - (y - b), b + (x - a)]; rebuild(); }
    function props() {
      const c = parts[sel];
      if (!c) { prop.innerHTML = `<p class="muted small">Pick a part above, then drag on the sheet. Tap a switch to close it. Drag empty space to move the sheet; <kbd>Ctrl</kbd> + wheel zooms.</p><label class="small">Time step <input class="st-dt" value="${si(dt, "s")}" size="8"></label>`; prop.querySelector(".st-dt").addEventListener("change", (e) => { const v = parse(e.target.value); if (v > 0) { dt = v; rebuild(); } }); return; }
      prop.innerHTML = `<b>${NAME[c.t] || c.t}</b>` + (FIELDS[c.t] || []).map(([k, u]) => `<label>${k} <input data-k="${k}" value="${u && u !== "%" ? si(c[k], "") : c[k]}" size="7"> ${u}</label>`).join("")
        + (c.t === "pot" ? `<label>Position <input type="range" data-pot min="0" max="1" step="0.01" value="${c.k}"></label>` : "")
        + `<div class="st-val muted small"></div><div><button class="btn ghost sm" data-p="turn">Rotate</button> <button class="btn ghost sm" data-p="flip">Mirror</button> <button class="btn ghost sm" data-p="scope">Scope</button> <button class="btn danger sm" data-p="del">Delete</button></div>`;
      prop.querySelectorAll("[data-k]").forEach((i) => i.addEventListener("change", () => { const v = parse(i.value); if (isFinite(v)) { snap(); c[i.dataset.k] = v; if (c.t === "r" && v <= 0) c.R = 1e-3; keepState(); } }));
      const pt = prop.querySelector("[data-pot]"); if (pt) pt.addEventListener("input", () => (c.k = +pt.value));
      prop.querySelector('[data-p="turn"]').addEventListener("click", turn); prop.querySelector('[data-p="del"]').addEventListener("click", del);
      prop.querySelector('[data-p="flip"]').addEventListener("click", () => { snap(); c.flip = !c.flip; rebuild(); });
      prop.querySelector('[data-p="scope"]').addEventListener("click", () => { const k = sel, j = traces.findIndex((t) => t.k === k); if (j >= 0) traces.splice(j, 1); else traces.push({ k, y: [], i: [] }); });
    }
    function keepState() { try { localStorage.setItem(store, JSON.stringify({ parts, dt })); } catch (e) { /* private mode */ } }

    /* ---------------------------------------------------------------- drawing */
    function color(v) { const m = 5, a = Math.max(-1, Math.min(1, v / m)); const dark = document.documentElement.dataset.theme === "dark", g = dark ? 150 : 120; return a >= 0 ? `rgb(${Math.round(g * (1 - a))},${Math.round(g + (dark ? 90 : 40) * a)},${Math.round(g * (1 - a))})` : `rgb(${Math.round(g + 110 * -a)},${Math.round(g * (1 + a))},${Math.round(g * (1 + a))})`; }
    function line(a, b, c, d, col, wd) { ctx.strokeStyle = col; ctx.lineWidth = wd || 2; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }
    function drawPart(c, k) {
      const n = live.nodes[k] || [], v = (j) => live.V(n[j]), ink = css("--ink"), hl = k === sel ? css("--accent") : null;
      const [x1, y1, x2, y2] = [X(c.p[0]), Y(c.p[1]), X(c.p[2]), Y(c.p[3])], L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L, px = -uy, py = ux;
      const at = (s, t) => [x1 + ux * s + px * t, y1 + uy * s + py * t], S = (pts, col, wd, fill) => { ctx.strokeStyle = col; ctx.lineWidth = wd || 2; ctx.beginPath(); pts.forEach(([s, t], i) => { const q = at(s, t); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); if (fill) { ctx.fillStyle = fill; ctx.closePath(); ctx.fill(); } ctx.stroke(); };
      const h = Math.min(G * 1.0, L / 2 - 1), m = L / 2, body = hl || ink;
      const lab = (t, dy) => { ctx.fillStyle = css("--muted"); ctx.font = "11px sans-serif"; ctx.textAlign = Math.abs(ux) > 0.5 ? "center" : "left"; const q = Math.abs(ux) > 0.5 ? [(x1 + x2) / 2, (y1 + y2) / 2 - (dy || 13)] : [(x1 + x2) / 2 + (dy || 13), (y1 + y2) / 2 + 4]; ctx.fillText(t, q[0], q[1]); };
      const ends = (a, b, c1, c2) => { S([[0, 0], [a, 0]], c1); S([[b, 0], [L, 0]], c2); };
      if (hl) { ctx.save(); ctx.globalAlpha = 0.18; line(x1, y1, x2, y2, css("--accent"), 16); ctx.restore(); }
      switch (c.t) {
        case "wire": S([[0, 0], [L, 0]], color(v(0)), 2.5); break;
        case "r": case "lamp": case "pot": {
          ends(m - h, m + h, color(v(0)), color(v(1)));
          if (c.t === "lamp") { const p = Math.min(1, live.current(k) ** 2 * c.R / 0.25); const q = at(m, 0); ctx.fillStyle = `rgba(255,205,60,${p})`; ctx.beginPath(); ctx.arc(q[0], q[1], h, 0, 7); ctx.fill(); ctx.strokeStyle = body; ctx.stroke(); S([[m - h * 0.7, -h * 0.7], [m + h * 0.7, h * 0.7]], body, 1.5); S([[m - h * 0.7, h * 0.7], [m + h * 0.7, -h * 0.7]], body, 1.5); }
          else { const z = [[m - h, 0]]; for (let i = 0; i < 6; i++) z.push([m - h + (i + 0.5) * h / 3, i % 2 ? 6 : -6]); z.push([m + h, 0]); S(z, body); }
          if (c.t === "pot") { const w = pins(c)[2], q = [X(w[0]), Y(w[1])], a = at(m - h + 2 * h * c.k, 0); line(q[0], q[1], a[0], a[1], color(v(2)), 1.8); ctx.fillStyle = color(v(2)); ctx.beginPath(); ctx.arc(a[0], a[1], 3, 0, 7); ctx.fill(); }
          lab(si(c.R, "Ω")); break;
        }
        case "c": ends(m - 4, m + 4, color(v(0)), color(v(1))); S([[m - 4, -10], [m - 4, 10]], body, 3); S([[m + 4, -10], [m + 4, 10]], body, 3); lab(si(c.C, "F"), 17); break;
        case "l": { ends(m - h, m + h, color(v(0)), color(v(1))); ctx.strokeStyle = body; ctx.lineWidth = 2; for (let i = 0; i < 4; i++) { const q = at(m - h + (i + 0.5) * h / 2, 0), an = Math.atan2(uy, ux); ctx.beginPath(); ctx.arc(q[0], q[1], h / 4, an + Math.PI, an + 2 * Math.PI); ctx.stroke(); } lab(si(c.L, "H")); break; }
        case "xfmr": {
          const t2 = 3 * G * (c.flip ? -1 : 1), hh = Math.min(G * 1.4, L / 2 - 1), an = Math.atan2(uy, ux), sg = c.flip ? -1 : 1;
          ends(m - hh, m + hh, color(v(0)), color(v(1))); S([[0, t2], [m - hh, t2]], color(v(2))); S([[m + hh, t2], [L, t2]], color(v(3)));
          ctx.strokeStyle = body; ctx.lineWidth = 2; for (let i = 0; i < 4; i++) [[0, sg > 0], [t2, sg < 0]].forEach(([t, up]) => { const q = at(m - hh + (i + 0.5) * hh / 2, t); ctx.beginPath(); ctx.arc(q[0], q[1], hh / 4, up ? an : an + Math.PI, up ? an + Math.PI : an + 2 * Math.PI); ctx.stroke(); });
          if (c.K > 0.9) [1.3, 1.7].forEach((z) => S([[m - hh, sg * z * G], [m + hh, sg * z * G]], body, 1.5)); [[m - hh, sg * 7], [m - hh, t2 - sg * 7]].forEach(([a, b]) => { const q = at(a - 3, b); ctx.fillStyle = body; ctx.beginPath(); ctx.arc(q[0], q[1], 2, 0, 7); ctx.fill(); });
          ctx.fillStyle = css("--muted"); ctx.font = "11px sans-serif"; ctx.textAlign = "center"; const q = at(L + 9, t2 / 2); ctx.fillText(`k = ${c.K}`, q[0], q[1] + 4); break;
        }
        case "v": ends(m - 3, m + 3, color(v(0)), color(v(1))); S([[m - 3, -6], [m - 3, 6]], body, 4); S([[m + 3, -12], [m + 3, 12]], body, 2); lab(c.V + " V", 18); break;
        case "sine": case "square": case "clock": case "i": {
          ends(m - 13, m + 13, color(v(0)), color(v(1))); const q = at(m, 0); ctx.strokeStyle = body; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 13, 0, 7); ctx.stroke();
          ctx.beginPath(); if (c.t === "sine") { for (let i = -7; i <= 7; i++) ctx.lineTo(q[0] + i, q[1] - 5 * Math.sin(i / 7 * Math.PI)); } else if (c.t !== "i") [[-7, 4], [-7, -4], [0, -4], [0, 4], [7, 4], [7, -4]].forEach(([a, b]) => ctx.lineTo(q[0] + a, q[1] + b)); else { const a = at(m - 7, 0), b = at(m + 7, 0), d = at(m + 2, 4), e = at(m + 2, -4); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...d); ctx.moveTo(...b); ctx.lineTo(...e); } ctx.stroke();
          lab(c.t === "i" ? si(c.I, "A") : `${c.V} V ${si(c.f, "Hz")}`, 20); break;
        }
        case "sw": case "push": ends(m - 11, m + 11, color(v(0)), color(v(1))); S(c.t === "sw" ? [[m - 11, 0], [m + 10, c.on ? 0 : -11]] : [[m - 11, c.on ? -1 : -7], [m + 11, c.on ? -1 : -7]], body, 3); if (c.t === "push") S([[m, c.on ? -1 : -7], [m, c.on ? -8 : -14]], body, 2); [m - 11, m + 11].forEach((s) => { const q = at(s, 0); ctx.fillStyle = body; ctx.beginPath(); ctx.arc(q[0], q[1], 3, 0, 7); ctx.fill(); }); break;
        case "d": case "led": case "zener": {
          ends(m - 7, m + 7, color(v(0)), color(v(1))); const i = c.t === "led" ? Math.min(1, Math.max(0, live.current(k) / 0.012)) : 0;
          if (i > 0.02) { const q = at(m, 0), g = ctx.createRadialGradient(q[0], q[1], 2, q[0], q[1], 26); g.addColorStop(0, `rgba(255,60,50,${0.85 * i})`); g.addColorStop(1, "rgba(255,60,50,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q[0], q[1], 26, 0, 7); ctx.fill(); }
          S([[m - 7, -8], [m - 7, 8], [m + 7, 0]], body, 2, c.t === "led" ? `rgba(255,70,60,${0.25 + 0.75 * i})` : body); S(c.t === "zener" ? [[m + 3, -11], [m + 7, -8], [m + 7, 8], [m + 11, 11]] : [[m + 7, -8], [m + 7, 8]], body, 3); if (c.t === "zener") lab(c.Vz + " V"); break;
        }
        case "npn": case "pnp": case "nmos": case "pmos": {
          const f = c.flip ? -1 : 1, mos = c.t.includes("mos"), a = L - G * 0.9, isP = c.t[0] === "p";
          const q = at(a + 7, 0); ctx.strokeStyle = css("--line"); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q[0], q[1], 17, 0, 7); ctx.stroke();
          S([[0, 0], [mos ? a - 5 : a, 0]], color(v(1))); if (mos) S([[a - 5, -9], [a - 5, 9]], body, 3); S([[a, -10], [a, 10]], body, 3);
          const T = (s, node) => { S([[a, s * 6], [L, s * (mos ? 6 : G)]], mos ? color(v(node)) : color(v(node))); if (mos) S([[L, s * 6], [L, s * G]], color(v(node))); }; T(-f, 0); T(f, 2);
          const e0 = mos ? [a + 1, f * 6] : [a, f * 6], e1 = mos ? [L - 1, f * 6] : [L, f * G], mid = [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2], l = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) || 1, d = [(e1[0] - e0[0]) / l, (e1[1] - e0[1]) / l], sg = isP ? -1 : 1;
          S([[mid[0] - sg * 4 * d[0] - 4 * d[1], mid[1] - sg * 4 * d[1] + 4 * d[0]], [mid[0] + sg * 4 * d[0], mid[1] + sg * 4 * d[1]], [mid[0] - sg * 4 * d[0] + 4 * d[1], mid[1] - sg * 4 * d[1] - 4 * d[0]]], body, 1.5, body); break;
        }
        case "gnd": { const x = X(c.p[0]), y = Y(c.p[1]); line(x, y, x, y + 8, body); [[10, 8], [6, 12], [2, 16]].forEach(([a, b]) => line(x - a, y + b, x + a, y + b, body)); break; }
        case "probe": { const x = X(c.p[0]), y = Y(c.p[1]), j = traces.findIndex((t) => t.k === k); ctx.fillStyle = COLORS[(j < 0 ? 0 : j) % COLORS.length]; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); ctx.font = "bold 12px sans-serif"; ctx.textAlign = "left"; ctx.fillText(si(live.voltage(k), "V"), x + 8, y - 6); break; }
        default: {                                                  // op-amp, comparator, gates
          const two = ["opamp", "comp", "and", "or", "nand", "nor", "xor", "dff"].includes(c.t), a = Math.min(G * 0.6, L * 0.2), b = L - Math.min(G * 0.8, L * 0.25), hh = 1.7 * G, q = pins(c);
          const fillc = css("--card");
          q.slice(0, -1).forEach((z, j) => { const s = two ? ((X(z[0]) - x1) * px + (Y(z[1]) - y1) * py) : 0; S([[0, s], [a + 2, s]], color(v(j))); }); S([[b, 0], [L, 0]], color(v(q.length - 1)));
          if (c.t === "opamp" || c.t === "comp" || c.t === "not") { S([[a, -hh * (two ? 1 : 0.7)], [a, hh * (two ? 1 : 0.7)], [b - (c.t === "not" ? 5 : 0), 0], [a, -hh * (two ? 1 : 0.7)]], body, 2, fillc);
            if (c.t !== "not") { ctx.fillStyle = body; ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center"; ["+", "−"].forEach((s, j) => { const z = q[j], t = (X(z[0]) - x1) * px + (Y(z[1]) - y1) * py, o = at(a + 9, t); ctx.fillText(s, o[0], o[1] + 4); }); if (c.t === "comp") { const o = at((a + b) / 2 + 3, 0); ctx.font = "10px sans-serif"; ctx.fillText("cmp", o[0], o[1] + 3); } }
          } else { S([[a, -hh], [a, hh], [b - 4, hh], [b - 4, -hh], [a, -hh]], body, 2, fillc); const o = at((a + b - 4) / 2, 0); ctx.fillStyle = body; ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center"; ctx.fillText({ and: "&", nand: "&", or: "≥1", nor: "≥1", xor: "=1", dff: "D  Q" }[c.t], o[0], o[1] + 4); if (c.t === "dff") { const u = G; S([[a, u - 5], [a + 7, u], [a, u + 5]], body, 1.5); } }
          if (["nand", "nor", "not"].includes(c.t)) { const o = at(b - 1, 0); ctx.fillStyle = fillc; ctx.strokeStyle = body; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(o[0], o[1], 4, 0, 7); ctx.fill(); ctx.stroke(); }
        }
      }
      // moving charges: their speed shows the current (on a compressed scale)
      if (!["gnd", "probe", "wire"].includes(c.t) && !LOGIC.has(c.t) && c.t !== "opamp" && c.t !== "comp" && running) {
        const i = live.current(k), sp = Math.sign(i) * Math.min(2.2, Math.pow(Math.abs(i) / 0.02, 0.4)); flow[k] = ((flow[k] || 0) + sp) % 16; if (Math.abs(i) > 1e-7) {
          ctx.fillStyle = css("--accent2"); for (let s = (flow[k] + 16) % 16; s < L; s += 16) { if (Math.abs(s - m) < h && !["r"].includes(c.t)) continue; const q = at(s, 0); if (["npn", "pnp", "nmos", "pmos"].includes(c.t)) continue; ctx.fillRect(q[0] - 1.7, q[1] - 1.7, 3.4, 3.4); }
        }
      }
    }
    const COLORS = ["#e2552e", "#3b6fd8", "#2aa36b", "#9b59b6", "#d6a21a"];
    function draw() {
      const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0); ctx.clearRect(0, 0, W / zoom, H / zoom); ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.fillStyle = css("--line"); const fx = ((off[0] % 1) + 1) % 1, fy = ((off[1] % 1) + 1) % 1; if (zoom > 0.55) for (let x = fx * G; x < W / zoom; x += G) for (let y = fy * G; y < H / zoom; y += G) ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
      parts.forEach(drawPart);
      const cnt = new Map(); parts.forEach((c) => { if (c.t !== "probe") pins(c).forEach((q) => { const k = q.join(); cnt.set(k, (cnt.get(k) || 0) + 1); }); });
      parts.forEach((c) => { if (c.t === "wire") cnt.forEach((n, k) => { const [x, y] = k.split(",").map(Number), [a, b, d, e] = c.p; if (!(x === a && y === b) && !(x === d && y === e) && Math.abs((d - a) * (y - b) - (e - b) * (x - a)) < 1e-9 && Math.hypot(x - a, y - b) + Math.hypot(x - d, y - e) < Math.hypot(d - a, e - b) + 1e-9) cnt.set(k, 3); }); });
      cnt.forEach((n, k) => { const [x, y] = k.split(",").map(Number); if (n > 2) { ctx.fillStyle = css("--ink"); ctx.beginPath(); ctx.arc(X(x), Y(y), 3.4, 0, 7); ctx.fill(); } else if (n === 1) { ctx.strokeStyle = css("--bad"); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(x), Y(y), 3.4, 0, 7); ctx.stroke(); } });
      const c = parts[sel], b = prop.querySelector(".st-val"); if (c && b && live) b.textContent = c.t === "gnd" ? "" : `${si(live.voltage(sel), "V")}` + (c.t === "wire" || c.t === "probe" ? "" : `, ${si(live.current(sel), "A")}` + (LOGIC.has(c.t) ? "" : `, ${si(live.voltage(sel) * live.current(sel), "W")}`));
      scope();
    }
    const KEEP = 600;
    function scope() {
      const dpr = window.devicePixelRatio || 1, W = sc.clientWidth, H = sc.clientHeight; if (sc.width !== Math.round(W * dpr)) { sc.width = Math.round(W * dpr); sc.height = Math.round(H * dpr); }
      sx.setTransform(dpr, 0, 0, dpr, 0, 0); sx.clearRect(0, 0, W, H); sx.font = "11px sans-serif";
      if (!traces.length) { sx.fillStyle = css("--muted"); sx.fillText("Place a scope probe on the circuit, or select a part and press Scope.", 12, H / 2); return; }
      let lo = 1e9, hi = -1e9; traces.forEach((t) => t.y.forEach((v) => { if (v < lo) lo = v; if (v > hi) hi = v; })); if (!(hi > lo)) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
      const yy = (v) => H - 16 - (v - lo) / (hi - lo) * (H - 26); sx.strokeStyle = css("--line"); sx.fillStyle = css("--muted"); sx.lineWidth = 1;
      const st = Math.pow(10, Math.floor(Math.log10((hi - lo) / 2))), q = [1, 2, 5, 10].map((m) => m * st).find((s) => (hi - lo) / s <= 5); for (let v = Math.ceil(lo / q) * q; v <= hi; v += q) { sx.beginPath(); sx.moveTo(46, yy(v)); sx.lineTo(W, yy(v)); sx.stroke(); sx.fillText(si(Math.abs(v) < q / 1e6 ? 0 : v, "V"), 2, yy(v) + 4); }
      traces.forEach((t, j) => { sx.strokeStyle = COLORS[j % COLORS.length]; sx.lineWidth = 1.8; sx.beginPath(); t.y.forEach((v, i) => { const x = 46 + i / KEEP * (W - 48); i ? sx.lineTo(x, yy(v)) : sx.moveTo(x, yy(v)); }); sx.stroke(); });
      sx.fillStyle = css("--muted"); sx.fillText(`${si(dt * per() * KEEP, "s")} across, t = ${si(live.t, "s")}`, 50, H - 3);
    }
    const per = () => Math.max(1, Math.round(4 * Math.max(speed, 1)));
    let slow = 0;
    function frame() {
      if (!el.isConnected) return;
      if (running && live && parts.length && !live.error && document.visibilityState === "visible") {
        const t0 = performance.now(); let n = speed >= 1 ? 3 : 0; if (speed < 1) { slow += 3 * speed; n = Math.floor(slow); slow -= n; }
        for (let k = 0; k < n && performance.now() - t0 < 14; k++) {
          for (let j = 0; j < per(); j++) if (!live.step()) break;
          traces.forEach((t) => { t.y.push(live.voltage(t.k)); if (t.y.length > KEEP) t.y.shift(); });
          if (live.error) { msg.textContent = live.error; break; }
        }
      }
      if (live) draw(); requestAnimationFrame(frame);
    }
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return; if (b.dataset.t) { setTool(b.dataset.t); return; }
      const a = b.dataset.a; if (!a) return;
      if (a === "run") { running = !running; b.textContent = running ? "⏸ Pause" : "▶ Run"; } else if (a === "reset") rebuild(); else if (a === "undo") undo(); else if (a === "clear") { snap(); parts = []; sel = -1; rebuild(); }
      else if (a === "spice") { try { localStorage.setItem("electronics-spice-in", live.netlist()); } catch (x) { /* private mode */ } location.href = (document.body.dataset.root || "") + "spice.html#from-schematic"; }
      else if (a === "share") { const u = location.href.split("#")[0] + "#c=" + btoa(unescape(encodeURIComponent(JSON.stringify({ parts, dt })))); navigator.clipboard ? navigator.clipboard.writeText(u).then(() => (msg.textContent = "Link copied."), () => (location.hash = u.split("#")[1])) : (location.hash = u.split("#")[1]); }
    });
    el.querySelector(".st-preset").addEventListener("change", (e) => { if (PRESETS[e.target.value]) { snap(); load(PRESETS[e.target.value]); } });
    el.querySelector(".st-speed input").addEventListener("input", (e) => (speed = Math.pow(10, +e.target.value)));
    setTool("select");
    let first = null; const want = el.dataset.preset;
    try { if (location.hash.startsWith("#c=")) first = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(3))))); else if (!want) first = JSON.parse(localStorage.getItem(store) || "null"); } catch (e) { first = null; }
    const good = first && Array.isArray(first.parts) && first.parts.length && first.parts.every((c) => DEF[c.t] && Array.isArray(c.p) && c.p.length === 4 && c.p.every(Number.isFinite));
    if (good) { first.parts = first.parts.map((c) => { const o = P(c.t, ...c.p); for (const k in DEF[c.t]) if (k in c) o[k] = typeof DEF[c.t][k] === "boolean" ? !!c[k] : isFinite(+c[k]) ? +c[k] : DEF[c.t][k]; o.flip = !!c.flip; return o; }); first.dt = +first.dt > 0 ? +first.dt : 1e-4; }
    requestAnimationFrame(() => { load(good ? first : PRESETS[want] || PRESETS["RC: charging a capacitor"]); frame(); });
    el._studio = { get live() { return live; }, load, PRESETS };
  }
  window.Schematic = { mount, PRESETS };
  document.addEventListener("DOMContentLoaded", () => document.querySelectorAll(".schematic").forEach(mount));
})();
