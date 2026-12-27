"""tinyspice: a readable circuit simulator in NumPy, written for this course.

    c = Circuit('''
    V1 in 0 5
    R1 in out 1k
    R2 out 0 2k
    ''')
    c.op()["out"]                          DC operating point
    c.dc("V1", np.linspace(0, 5, 51))      DC sweep
    c.ac(np.logspace(1, 6, 200))           small signals at the operating point
    c.tran(1e-3, 1e-6)                     behaviour in time
    c.noise("out", freqs)                  output noise density in V/sqrt(Hz)

Elements: R C L K(coupling) V I E G F H B(expression) S(switch) D Q M X(subcircuit).
Cards:    .model  .subckt/.ends  .param  .ic
Method:   modified nodal analysis, Newton's method, trapezoidal rule with step control.
"""
import math
import re

import numpy as np

Q_E, K_B = 1.602176634e-19, 1.380649e-23
UNITS = {"t": 1e12, "g": 1e9, "meg": 1e6, "k": 1e3, "m": 1e-3, "u": 1e-6, "µ": 1e-6, "n": 1e-9, "p": 1e-12, "f": 1e-15, "a": 1e-18, "mil": 25.4e-6}
_NUM = re.compile(r"^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|mil|[tgkmunpfaµ])?[a-zωω]*$", re.I)


def value(s):
    """'4.7k' -> 4700.0, '10uF' -> 1e-5, '1MEG' -> 1e6 (as in SPICE, M means milli)."""
    if isinstance(s, (int, float)):
        return float(s)
    m = _NUM.match(s.strip())
    if not m:
        raise ValueError(f"not a number: {s!r}")
    return float(m.group(1)) * UNITS.get((m.group(2) or "").lower(), 1.0)


def is_value(s):
    return bool(_NUM.match(s.strip()))


# ---------------------------------------------------------------- waveforms of sources
class Wave:
    """DC value, AC amplitude and phase, and a function of time."""

    def __init__(self, words):
        text = " ".join(words)
        self.dc, self.ac, self.kind, self.a = 0.0, 0.0, None, []
        m = re.search(r"\b(sin|pulse|pwl|exp)\s*\(([^)]*)\)", text, re.I)
        if m:
            self.kind, self.a = m.group(1).lower(), [value(x) for x in m.group(2).replace(",", " ").split()]
            text = text[:m.start()] + text[m.end():]
        w = text.split()
        i, dc = 0, None
        while i < len(w):
            if w[i].lower() == "dc":
                dc = value(w[i + 1]); i += 2
            elif w[i].lower() == "ac":
                mag = value(w[i + 1]) if i + 1 < len(w) and is_value(w[i + 1]) else 1.0
                ph = value(w[i + 2]) if i + 2 < len(w) and is_value(w[i + 2]) else 0.0
                self.ac = mag * np.exp(1j * math.radians(ph))
                i += 1 + (i + 1 < len(w) and is_value(w[i + 1])) + (i + 2 < len(w) and is_value(w[i + 2]))
            else:
                dc = value(w[i]); i += 1
        self.dc = dc if dc is not None else (self.at(0.0) if self.kind else 0.0)

    def at(self, t):
        a = self.a
        if self.kind is None:
            return self.dc
        g = lambda i, d: a[i] if i < len(a) else d
        if self.kind == "sin":                                  # offset amplitude frequency delay damping
            t0 = g(3, 0.0)
            return a[0] if t < t0 else a[0] + a[1] * math.sin(2 * math.pi * a[2] * (t - t0)) * math.exp(-(t - t0) * g(4, 0.0))
        if self.kind == "pulse":                                # low high delay rise fall width period
            lo, hi, td, tr, tf, pw, per = a[0], a[1], g(2, 0.0), g(3, 1e-9) or 1e-12, g(4, 1e-9) or 1e-12, g(5, 1e30), g(6, 1e30)
            t -= td
            if t < 0:
                return lo
            t = math.fmod(t, per)
            if t < tr:
                return lo + (hi - lo) * t / tr
            if t < tr + pw:
                return hi
            return hi + (lo - hi) * (t - tr - pw) / tf if t < tr + pw + tf else lo
        if self.kind == "pwl":
            return float(np.interp(t, a[0::2], a[1::2]))
        lo, hi, t1, tau1, t2, tau2 = a[0], a[1], a[2], a[3], g(4, 1e30), g(5, 1.0)
        v = lo
        if t > t1:
            v += (hi - lo) * (1 - math.exp(-(t - t1) / tau1))
        if t > t2:
            v += (lo - hi) * (1 - math.exp(-(t - t2) / tau2))
        return v

    def corners(self, stop):
        """Times at which the waveform bends: the solver must not jump over them."""
        a, out = self.a, []
        if self.kind == "pulse":
            g = lambda i, d: a[i] if i < len(a) else d
            td, tr, tf, pw, per = g(2, 0.0), g(3, 1e-9) or 1e-12, g(4, 1e-9) or 1e-12, g(5, 1e30), g(6, 1e30)
            k = 0
            while td + k * per <= stop and k < 100000:
                out += [td + k * per + x for x in (0, tr, tr + pw, tr + pw + tf)]
                k += 1
        elif self.kind == "pwl":
            out = a[0::2]
        elif self.kind == "sin" and len(a) > 3:
            out = [a[3]]
        elif self.kind == "exp":
            out = [a[2]] + ([a[4]] if len(a) > 4 else [])
        return [t for t in out if 0 < t < stop]


# ---------------------------------------------------------------- device models
def limexp(x):
    """exp that continues as a straight line above 80, so Newton can't overflow. Returns value and slope."""
    if x > 80:
        e = math.exp(80)
        return e * (1 + x - 80), e
    e = math.exp(x) if x > -200 else 0.0
    return e, e


def pnj(v, old, vt, vcrit):
    """SPICE's junction limiting: don't let the voltage of a diode jump upwards too far."""
    if v > vcrit and abs(v - old) > 2 * vt:
        if old > 0:
            arg = 1 + (v - old) / vt
            return old + vt * math.log(arg) if arg > 0 else vcrit
        return vt * math.log(v / vt) if v > 0 else old
    return v


def mosfet(vgs, vds, vbs, m, w, l):
    """Square law with channel-length modulation, body effect and a smooth weak inversion.

    Returns the drain current and its derivatives (id, gm, gds, gmb) for an n-channel device, vds >= 0."""
    phi, gam = m["phi"], m["gamma"]
    s = math.sqrt(max(phi - vbs, 1e-3))
    vth = m["vto"] + gam * (s - math.sqrt(phi))
    dvth = -gam / (2 * s) if phi - vbs > 1e-3 else 0.0           # d vth / d vbs
    vov, beta, lam = vgs - vth, m["kp"] * w / l, m["lambda"]
    if m["n"] > 0:                                               # smooth transition: vov -> n vt ln(1 + exp(vov / n vt))
        nvt = 2 * m["n"] * m["vt"]
        x = vov / nvt
        if x < 40:
            e = math.exp(max(x, -200.0))
            vov, dv = nvt * math.log1p(e), e / (1 + e)
        else:
            dv = 1.0
    else:
        dv = 1.0 if vov > 0 else 0.0
        vov = max(vov, 0.0)
    c = 1 + lam * vds
    if vds < vov:
        f = vov * vds - vds * vds / 2
        i, gm, gds = beta * f * c, beta * vds * c, beta * ((vov - vds) * c + f * lam)
    else:
        f = vov * vov / 2
        i, gm, gds = beta * f * c, beta * vov * c, beta * f * lam
    return i, gm * dv, gds, -gm * dv * dvth


DEFAULTS = {
    "d": {"is": 1e-14, "n": 1.0, "rs": 0.0, "cjo": 0.0, "vj": 1.0, "m": 0.5, "tt": 0.0, "bv": 0.0, "ibv": 1e-3},
    "npn": {"is": 1e-16, "bf": 100.0, "br": 1.0, "vaf": 0.0, "cje": 0.0, "cjc": 0.0, "tf": 0.0, "vje": 0.75, "vjc": 0.75, "mje": 0.33, "mjc": 0.33},
    "nmos": {"vto": 0.0, "kp": 2e-5, "lambda": 0.0, "gamma": 0.0, "phi": 0.6, "cox": 0.0, "cgso": 0.0, "cgdo": 0.0, "cj": 0.0, "n": 0.0, "kf": 0.0, "nfs": 0.0},
    "sw": {"ron": 1.0, "roff": 1e9, "vt": 0.5, "vh": 0.1},
}
DEFAULTS["pnp"], DEFAULTS["pmos"] = dict(DEFAULTS["npn"]), dict(DEFAULTS["nmos"])


class Element:
    def __init__(self, name, nodes, **kw):
        self.name, self.nodes = name, nodes
        self.__dict__.update(kw)


class Result(dict):
    """Arrays (or numbers) by node name; currents of V, L, E, H with .i('V1')."""

    def __init__(self, circuit, x, axis=None, axis_name=""):
        super().__init__()
        self.circuit, self.x, self.axis = circuit, x, axis
        self["0"] = np.zeros(x.shape[:-1]) if x.ndim > 1 else 0.0
        for n, k in circuit.index.items():
            self[n] = x[..., k] if x.ndim > 1 else x[k].item()
        if axis_name:
            setattr(self, axis_name, axis)

    def __missing__(self, key):
        if str(key).lower() in self:
            return self[str(key).lower()]
        raise KeyError(f"no node {key!r}; the nodes are {', '.join(self)}")

    def v(self, a, b="0"):
        return self[a] - self[b]

    def i(self, name):
        """Current through a voltage source, inductor (from the first to the second node) or resistor."""
        e = self.circuit.find(name)
        if hasattr(e, "branch"):
            y = self.x[..., e.branch]
            return y if self.x.ndim > 1 else y.item()
        if e.name[0] == "r":
            return (self[e.nodes[0]] - self[e.nodes[1]]) / e.val
        return self.circuit.device_current(e, self)


class Circuit:
    def __init__(self, netlist, temp=27.0, **params):
        self.temp = temp + 273.15
        self.vt = K_B * self.temp / Q_E
        self.params = {k.lower(): float(v) for k, v in params.items()}
        self.fixed = set(self.params)
        self.models, self.subs, self.elements, self.ic = {}, {}, [], {}
        self._parse(netlist)
        self._number()

    # ------------------------------------------------------------ reading the netlist
    def _parse(self, text):
        lines = []
        for ln in text.splitlines():
            ln = re.split(r"[;$]", ln)[0].rstrip()
            if not ln.strip() or ln.lstrip().startswith("*"):
                continue
            if ln.lstrip().startswith("+") and lines:
                lines[-1] += " " + ln.lstrip()[1:]
            else:
                lines.append(ln.strip())
        top, sub = [], None
        for ln in lines:
            w = ln.split()
            card = w[0].lower()
            if card == ".subckt":
                sub = (w[1].lower(), [x.lower() for x in w[2:] if "=" not in x], [], dict(x.lower().split("=") for x in w[2:] if "=" in x))
            elif card == ".ends":
                self.subs[sub[0]] = sub
                sub = None
            elif card == ".model":
                m = re.match(r"\.model\s+(\S+?)\s*[\s(]\s*(npn|pnp|nmos|pmos|d|sw)\b\s*\(?(.*?)\)?\s*$", ln, re.I)
                if not m:
                    raise ValueError(f"can't read the model: {ln}")
                kind = m.group(2).lower()
                p = dict(DEFAULTS[kind])
                for k, v in re.findall(r"(\w+)\s*=\s*([^\s,)]+)", m.group(3)):
                    p[k.lower()] = value(v)
                p["kind"], p["vtemp"] = kind, self.vt
                if kind in ("nmos", "pmos"):
                    p["vt"] = self.vt
                self.models[m.group(1).lower()] = p
            elif sub is not None:
                sub[2].append(ln)
            elif card == ".param":
                for k, v in re.findall(r"(\w+)\s*=\s*(\{[^}]*\}|\S+)", ln[6:]):
                    if k.lower() not in self.fixed:
                        self.params[k.lower()] = self._val(v, self.params)
            elif card == ".ic":
                for n, v in re.findall(r"v\((\S+?)\)\s*=\s*(\S+)", ln, re.I):
                    self.ic[n.lower()] = value(v)
            elif card.startswith("."):
                continue                                          # .end, .tran ...: the analysis is called from Python
            else:
                top.append(ln)
        self._add(top, {}, "", self.params)

    def _val(self, s, params):
        s = str(s).strip()
        if s.startswith("{") and s.endswith("}"):
            expr = re.sub(r"(?<![\w.])(\d+\.?\d*(?:e[+-]?\d+)?)(meg|[tgkmunpf])\b", lambda m: repr(value(m.group(0))), s[1:-1], flags=re.I)
            return float(eval(compile(expr.lower(), "param", "eval"), {"__builtins__": {}, "sqrt": math.sqrt, "pi": math.pi, "exp": math.exp, "log": math.log}, dict(params)))
        if s.lower() in params:
            return params[s.lower()]
        return value(s)

    def _add(self, lines, ports, prefix, params):
        node = lambda n: ports.get(n.lower(), n.lower() if n in ("0",) or n.lower() == "gnd" else prefix + n.lower())
        fix = lambda n: "0" if n == "gnd" else n
        for ln in lines:
            ln = re.sub(r"\{[^}]*\}", lambda m: repr(self._val(m.group(0), params)), ln)
            ln = re.sub(r"\s*=\s*", "=", ln) if ln[0].lower() != "b" else ln
            w = ln.split()
            name, kind = prefix + w[0].lower(), w[0][0].lower()
            nn = lambda k: [fix(node(x)) for x in w[1:1 + k]]
            opts = {k.lower(): self._val(v, params) for k, v in (x.split("=") for x in w if "=" in x)} if kind != "b" else {}
            plain = [x for x in w if "=" not in x]
            if kind in "rcl":
                e = Element(name, nn(2), val=self._val(plain[3], params), ic=opts.get("ic"))
                if kind == "r" and e.val == 0:
                    e.val = 1e-9
            elif kind in "vi":
                e = Element(name, nn(2), wave=Wave([str(params.get(x.lower(), x)) for x in w[3:]]))
            elif kind in "eg":
                e = Element(name, nn(4), gain=self._val(plain[5], params))
            elif kind in "fh":
                e = Element(name, nn(2), control=prefix + w[3].lower(), gain=self._val(plain[4], params))
            elif kind == "b":
                m = re.match(r"\S+\s+\S+\s+\S+\s+([vi])\s*=\s*(.+)", ln, re.I)
                expr, used = m.group(2).lower().replace("^", "**"), []

                def sub_v(q):
                    names = [fix(node(x.strip())) for x in q.group(1).split(",")]
                    ids = []
                    for x in names:
                        if x not in used:
                            used.append(x)
                        ids.append(f"_v[{used.index(x)}]")
                    return "(" + "-".join(ids) + ")"
                expr = re.sub(r"\bv\(([^)]*)\)", sub_v, expr)
                expr = re.sub(r"(?<![\w.])(\d+\.?\d*(?:e[+-]?\d+)?)(meg|[tgkmunpf])\b", lambda q: repr(value(q.group(0))), expr)
                e = Element(name, nn(2), out=m.group(1).lower(), code=compile(expr, name, "eval"), used=used, pars=dict(params))
            elif kind == "k":
                e = Element(name, [], pair=(prefix + w[1].lower(), prefix + w[2].lower()), val=self._val(w[3], params))
            elif kind == "s":
                e = Element(name, nn(4), model=self._model(w[5]))
            elif kind == "d":
                e = Element(name, nn(2), model=self._model(plain[3]), area=self._val(plain[4], params) if len(plain) > 4 else 1.0)
            elif kind == "q":
                e = Element(name, nn(3), model=self._model(plain[4]), area=self._val(plain[5], params) if len(plain) > 5 else 1.0)
            elif kind == "m":
                e = Element(name, nn(4), model=self._model(plain[5]), w=opts.get("w", 1e-6) * opts.get("m", 1.0), l=opts.get("l", 1e-6),
                            ad=opts.get("ad", 0.0), as_=opts.get("as", 0.0))
            elif kind == "x":
                sub = self.subs.get(plain[-1].lower())
                if sub is None:
                    raise ValueError(f"unknown subcircuit {plain[-1]!r} in: {ln}")
                if len(plain) - 2 != len(sub[1]):
                    raise ValueError(f"{w[0]}: {sub[0]} has {len(sub[1])} pins, {len(plain) - 2} given")
                p = {**params, **{k: self._val(v, params) for k, v in sub[3].items()}, **opts}
                self._add(sub[2], dict(zip(sub[1], [fix(node(x)) for x in plain[1:-1]])), name + ".", p)
                continue
            else:
                raise ValueError(f"unknown element: {ln}")
            e.kind = kind
            self.elements.append(e)

    def _model(self, name):
        if name.lower() not in self.models:
            raise ValueError(f"unknown model {name!r}")
        return self.models[name.lower()]

    def find(self, name):
        for e in self.elements:
            if e.name == name.lower():
                return e
        raise KeyError(f"no element {name!r}")

    # ------------------------------------------------------------ numbering the unknowns
    def _number(self):
        self.index = {}
        for e in self.elements:
            for n in e.nodes + (e.used if e.kind == "b" else []):
                if n != "0" and n not in self.index:
                    self.index[n] = len(self.index)
        self.nv = n = len(self.index)
        ix = lambda x: self.index.get(x, -1)
        for e in self.elements:
            e.n = [ix(x) for x in e.nodes]
            if e.kind in "vleh" or (e.kind == "b" and e.out == "v"):
                e.branch = n
                n += 1
            if e.kind == "b":
                e.u = [ix(x) for x in e.used]
            e.mem = None
        self.size = n
        self.nonlinear = [e for e in self.elements if e.kind in "bsdqm"]
        by = {e.name: e for e in self.elements}
        for e in self.elements:
            if e.kind in "fh":
                e.ctl = by[e.control].branch
            if e.kind == "k":
                a, b = by[e.pair[0]], by[e.pair[1]]
                e.ab, e.mutual = (a.branch, b.branch), e.val * math.sqrt(a.val * b.val)
        self.caps = [(e.n[0], e.n[1], e.val, e.ic) for e in self.elements if e.kind == "c"]
        for e in self.elements:                                   # constant capacitances of the transistors
            if e.kind == "m":
                m, (d, g, s, b) = e.model, e.n
                cox = m["cox"] * e.w * e.l
                for p, q, c in ((g, s, 2 / 3 * cox + m["cgso"] * e.w), (g, d, m["cgdo"] * e.w), (d, b, m["cj"] * e.ad), (s, b, m["cj"] * e.as_)):
                    if c > 0:
                        self.caps.append((p, q, c, None))
        self.inductors = [e for e in self.elements if e.kind == "l"]
        self.coupled = [e for e in self.elements if e.kind == "k"]

    def nodes(self):
        return list(self.index)

    # ------------------------------------------------------------ the linear part
    @staticmethod
    def _g(A, a, b, g):
        """A conductance g between the nodes a and b."""
        if a >= 0:
            A[a, a] += g
            if b >= 0:
                A[a, b] -= g
                A[b, a] -= g
        if b >= 0:
            A[b, b] += g

    def _linear(self, dtype=float):
        A = np.zeros((self.size, self.size), dtype)

        def put(r, c, v):
            if r >= 0 and c >= 0:
                A[r, c] += v
        for e in self.elements:
            k, n = e.kind, e.n
            if k == "r":
                self._g(A, n[0], n[1], 1 / e.val)
            elif k == "g":                                        # current from n0 to n1, controlled by v(n2) - v(n3)
                put(n[0], n[2], e.gain); put(n[0], n[3], -e.gain); put(n[1], n[2], -e.gain); put(n[1], n[3], e.gain)
            elif k == "f":
                put(n[0], e.ctl, e.gain); put(n[1], e.ctl, -e.gain)
            if hasattr(e, "branch"):
                b = e.branch
                put(n[0], b, 1); put(n[1], b, -1); put(b, n[0], 1); put(b, n[1], -1)
                if k == "e":
                    put(b, n[2], -e.gain); put(b, n[3], e.gain)
                elif k == "h":
                    put(b, e.ctl, -e.gain)
        return A

    # ------------------------------------------------------------ nonlinear devices
    def _devices(self, A, z, x, limit=True):
        """Adds each device as a tangent: conductances to A, the rest as a current to z. Returns False while limiting."""
        settled = True
        v = lambda k: x[k] if k >= 0 else 0.0

        def tangent(out, into, i0, partials):
            """Current i0 from node `out` to node `into`; partials: [(node, di/dv)]."""
            rest = i0 - sum(g * v(k) for k, g in partials)
            for r, sign in ((out, 1.0), (into, -1.0)):
                if r >= 0:
                    z[r] -= sign * rest
                    for k, g in partials:
                        if k >= 0:
                            A[r, k] += sign * g
        for e in self.nonlinear:
            n, k = e.n, e.kind
            if k == "d":
                m = e.model
                vt, sat = m["n"] * self.vt, m["is"] * e.area
                vd = v(n[0]) - v(n[1])
                if limit:
                    new = pnj(vd, e.mem if e.mem is not None else 0.0, vt, vt * math.log(vt / (math.sqrt(2) * sat)))
                    settled &= abs(new - vd) < 1e-9
                    vd = e.mem = new
                ex, de = limexp(vd / vt)
                i, g = sat * (ex - 1) + 1e-12 * vd, sat * de / vt + 1e-12
                if m["bv"] > 0:
                    ex, de = limexp(-(vd + m["bv"]) / vt)
                    i, g = i - m["ibv"] * ex, g + m["ibv"] * de / vt
                rest = i - g * vd
                for r, sign in ((n[0], 1.0), (n[1], -1.0)):
                    if r >= 0:
                        z[r] -= sign * rest
                self._g(A, n[0], n[1], g)
            elif k == "q":
                i, G, new, ok = self._bjt(e, x, limit)
                settled &= ok
                for r in range(3):                                # currents into collector, base, emitter
                    if n[r] >= 0:
                        z[n[r]] -= i[r] - sum(G[r][c] * new[c] for c in range(3))
                        for c in range(3):
                            if n[c] >= 0:
                                A[n[r], n[c]] += G[r][c]
            elif k == "m":
                d, g, s, b = n
                i, gm, gds, gmb, swapped, sign = self._mos(e, x)
                if swapped:
                    d, s = s, d
                tangent(d, s, i, [(g, gm), (d, gds), (b, gmb), (s, -(gm + gds + gmb))])
            elif k == "s":
                m = e.model
                vc = v(n[2]) - v(n[3])
                u = max(-1.0, min(1.0, (vc - m["vt"]) / max(m["vh"], 1e-6)))
                lo, hi = math.log(1 / m["roff"]), math.log(1 / m["ron"])
                g = math.exp((lo + hi) / 2 + (hi - lo) / 4 * (3 * u - u ** 3))
                self._g(A, n[0], n[1], g)                         # smooth switch; the control is taken from the last iteration
            elif k == "b":
                vals = [v(u) for u in e.u]
                env = {"__builtins__": {}, "time": self._time, "pi": math.pi, "e": math.e, "sin": math.sin, "cos": math.cos, "exp": lambda q: limexp(q)[0],
                       "log": math.log, "ln": math.log, "sqrt": math.sqrt, "tanh": math.tanh, "abs": abs, "min": min, "max": max, "atan": math.atan,
                       "u": lambda q: 1.0 if q > 0 else 0.0, "limit": lambda q, a, b: min(max(q, a), b), **e.pars}
                f = lambda vs: float(eval(e.code, env, {"_v": vs}))
                y0, partial = f(vals), []
                for j, u in enumerate(e.u):
                    h = 1e-6 * max(1.0, abs(vals[j]))
                    up, dn = list(vals), list(vals)
                    up[j] += h; dn[j] -= h
                    partial.append((u, (f(up) - f(dn)) / (2 * h)))
                if e.out == "i":
                    tangent(n[0], n[1], y0, partial)
                else:
                    z[e.branch] += y0 - sum(g * v(u) for u, g in partial)
                    for u, g in partial:
                        if u >= 0:
                            A[e.branch, u] -= g
        return settled

    def _bjt(self, e, x, limit=True):
        m, (c, b, em) = e.model, e.n
        v = lambda k: x[k] if k >= 0 else 0.0
        p = 1.0 if m["kind"] == "npn" else -1.0
        vt, sat = self.vt, m["is"] * e.area
        vbe, vbc, ok = p * (v(b) - v(em)), p * (v(b) - v(c)), True
        if limit:
            crit = vt * math.log(vt / (math.sqrt(2) * sat))
            old = e.mem or (0.0, 0.0)
            a, d = pnj(vbe, old[0], vt, crit), pnj(vbc, old[1], vt, crit)
            ok = abs(a - vbe) + abs(d - vbc) < 1e-9
            vbe, vbc = e.mem = (a, d)
        ef, df = limexp(vbe / vt)
        er, dr = limexp(vbc / vt)
        q = 1 - vbc / m["vaf"] if m["vaf"] > 0 else 1.0           # Early effect
        dq = -1 / m["vaf"] if m["vaf"] > 0 else 0.0
        i_f, ir, gf, gr = sat * (ef - 1), sat * (er - 1), sat * df / vt, sat * dr / vt
        it = (i_f - ir) * q
        ic = it - ir / m["br"] - 1e-12 * vbc
        ib = i_f / m["bf"] + ir / m["br"] + 1e-12 * (vbe + vbc)
        ic_be, ic_bc = gf * q, -gr * q + (i_f - ir) * dq - gr / m["br"] - 1e-12
        ib_be, ib_bc = gf / m["bf"] + 1e-12, gr / m["br"] + 1e-12
        # voltages at which the tangent is taken, consistent with the limited vbe and vbc
        vb = v(b)
        new = (vb - p * vbc, vb, vb - p * vbe)
        row = lambda be, bc: (-bc, be + bc, -be)                  # derivatives with respect to vc, vb, ve
        Gc, Gb = row(ic_be, ic_bc), row(ib_be, ib_bc)
        Ge = tuple(-(s + t) for s, t in zip(Gc, Gb))
        return (p * ic, p * ib, -p * (ic + ib)), (Gc, Gb, Ge), new, ok

    def _mos(self, e, x):
        m, (d, g, s, b) = e.model, e.n
        v = lambda k: x[k] if k >= 0 else 0.0
        p = 1.0 if m["kind"] == "nmos" else -1.0
        vd, vg, vs, vb = p * v(d), p * v(g), p * v(s), p * v(b)
        mm = m if p > 0 else {**m, "vto": -m["vto"]}
        swapped = vd < vs
        if swapped:
            vd, vs = vs, vd
        i, gm, gds, gmb = mosfet(vg - vs, vd - vs, vb - vs, mm, e.w, e.l)
        return p * i, gm, gds, gmb, swapped, p

    def device_current(self, e, res):
        """Collector or drain current (into the terminal), diode current from anode to cathode."""
        x = np.atleast_2d(res.x)
        if e.kind == "m":
            y = [(lambda t: -t[0] if t[4] else t[0])(self._mos(e, r)) for r in x]
        elif e.kind == "q":
            y = [self._bjt(e, r, False)[0][0] for r in x]
        elif e.kind == "d":
            v = (lambda k, r: r[k] if k >= 0 else 0.0)
            y = [e.model["is"] * e.area * (limexp((v(e.n[0], r) - v(e.n[1], r)) / (e.model["n"] * self.vt))[0] - 1) for r in x]
        else:
            raise ValueError(f"the current of {e.name} isn't available; put a voltage source of 0 V in series")
        return np.array(y) if res.x.ndim > 1 else y[0]

    # ------------------------------------------------------------ Newton's method
    _time = 0.0

    def _newton(self, A0, z0, x, gmin=1e-12, limit=150):
        idx = np.arange(self.nv)
        for it in range(limit):
            A, z = A0.copy(), z0.copy()
            A[idx, idx] += gmin
            settled = self._devices(A, z, x) if self.nonlinear else True
            try:
                new = np.linalg.solve(A, z)
            except np.linalg.LinAlgError:
                if self.nonlinear and gmin < 1:                   # perhaps only at this guess: let the caller try another way
                    return None
                raise ValueError("the equations have no unique solution: a node without a DC path to ground, or a loop of voltage sources?") from None
            if not np.isfinite(new).all():
                return None
            step = new - x
            done = settled and (np.abs(step) <= 1e-3 * np.maximum(np.abs(new), np.abs(x)) + 1e-6)[:self.nv].all()
            if not self.nonlinear:
                return new
            big = np.abs(step[:self.nv]).max() if self.nv else 0.0
            if any(e.kind == "m" for e in self.nonlinear) and big > 1.0 and it > 2:
                new = x + step * min(1.0, 1.0 / big)              # damping for MOS circuits
                done = False
            x = new
            if done and it:
                return x
        return None

    def _sources(self, t=None, scale=1.0):
        z = np.zeros(self.size)
        for e in self.elements:
            if e.kind == "v":
                z[e.branch] += scale * (e.wave.dc if t is None else e.wave.at(t))
            elif e.kind == "i":
                i = scale * (e.wave.dc if t is None else e.wave.at(t))
                if e.n[0] >= 0:
                    z[e.n[0]] -= i
                if e.n[1] >= 0:
                    z[e.n[1]] += i
        return z

    def _solve_dc(self, x=None, t=None):
        A, z = self._linear(), self._sources(t)
        start = np.zeros(self.size) if x is None else x
        if x is None:
            for e in self.nonlinear:
                e.mem = None
        got = self._newton(A, z, start)
        if got is None:                                           # first help: gmin stepping
            y = np.zeros(self.size)
            for e in self.nonlinear:
                e.mem = None
            for g in 10.0 ** np.arange(-2, -13, -1.0):
                y = self._newton(A, z, y, g)
                if y is None:
                    break
            got = y
        if got is None:                                           # second help: turn the sources up slowly
            y, s, ds = np.zeros(self.size), 0.0, 0.1
            for e in self.nonlinear:
                e.mem = None
            while s < 1:
                w = self._newton(A, self._sources(t, min(1.0, s + ds)), y)
                if w is None:
                    ds /= 4
                    if ds < 1e-5:
                        break
                else:
                    y, s, ds = w, min(1.0, s + ds), ds * 1.5
            got = y if s >= 1 else None
        if got is None:                                           # third help: switch the circuit on, with a capacitor at every node, and wait
            y, g, idx = np.zeros(self.size), 1e-2, np.arange(self.nv)
            for e in self.nonlinear:
                e.mem = None
            for _ in range(400):
                B, w = A.copy(), z.copy()
                B[idx, idx] += g
                w[:self.nv] += g * y[:self.nv]
                new = self._newton(B, w, y)
                if new is None:
                    g *= 4
                    if g > 1e6:
                        break
                    continue
                y, g = new, g / 2
                if g < 1e-13:
                    got = self._newton(A, z, y)
                    break
        if got is None:
            raise ValueError("no operating point found: a node without a DC path to ground, or a loop of voltage sources? Try .ic or uic=True")
        return got

    # ------------------------------------------------------------ analyses
    def op(self):
        self._time = 0.0
        return Result(self, self._solve_dc())

    def dc(self, source, values):
        e = self.find(source)
        keep, out, x = (e.wave.dc if e.kind in "vi" else e.val), [], None
        for v in values:
            if e.kind in "vi":
                e.wave.dc = float(v)
            else:
                e.val = float(v)
            x = self._solve_dc(x)
            out.append(x)
        if e.kind in "vi":
            e.wave.dc = keep
        else:
            e.val = keep
        return Result(self, np.array(out), np.asarray(values, float), "sweep")

    def _small_signal(self, x):
        """Conductances G and capacitances C of the linearised circuit."""
        G, C = self._linear(), np.zeros((self.size, self.size))
        idx = np.arange(self.nv)
        G[idx, idx] += 1e-12
        self._devices(G, np.zeros(self.size), x, limit=False)
        for a, b, c, _ in self.caps:
            self._g(C, a, b, c)
        for a, b, c in self._junction_caps(x):
            self._g(C, a, b, c)
        for e in self.inductors:
            C[e.branch, e.branch] -= e.val
        for e in self.coupled:
            a, b = e.ab
            C[a, b] -= e.mutual
            C[b, a] -= e.mutual
        return G, C

    def _junction_caps(self, x):
        v = lambda k: x[k] if k >= 0 else 0.0

        def depl(c0, u, vj, m):
            return c0 / (1 - u / vj) ** m if u < vj / 2 else c0 * 2 ** m * (1 + 2 * m * (u / vj - 0.5))
        out = []
        for e in self.nonlinear:
            m = e.model if e.kind in "dq" else None
            if e.kind == "d" and (m["cjo"] or m["tt"]):
                u, vt = v(e.n[0]) - v(e.n[1]), m["n"] * self.vt
                out.append((e.n[0], e.n[1], depl(m["cjo"] * e.area, u, m["vj"], m["m"]) + m["tt"] * m["is"] * e.area * limexp(u / vt)[1] / vt))
            elif e.kind == "q" and (m["cje"] or m["cjc"] or m["tf"]):
                p = 1.0 if m["kind"] == "npn" else -1.0
                be, bc = p * (v(e.n[1]) - v(e.n[2])), p * (v(e.n[1]) - v(e.n[0]))
                gm = m["is"] * e.area * limexp(be / self.vt)[1] / self.vt
                out.append((e.n[1], e.n[2], depl(m["cje"] * e.area, be, m["vje"], m["mje"]) + m["tf"] * gm))
                out.append((e.n[1], e.n[0], depl(m["cjc"] * e.area, bc, m["vjc"], m["mjc"])))
        return out

    def ac(self, freqs):
        freqs = np.atleast_1d(np.asarray(freqs, float))
        G, C = self._small_signal(self._solve_dc())
        z = np.zeros(self.size, complex)
        for e in self.elements:
            if e.kind == "v":
                z[e.branch] += e.wave.ac
            elif e.kind == "i":
                for k, s in ((e.n[0], -1), (e.n[1], 1)):
                    if k >= 0:
                        z[k] += s * e.wave.ac
        x = np.array([np.linalg.solve(G + 2j * np.pi * f * C, z) for f in freqs])
        return Result(self, x, freqs, "freq")

    def noise(self, out, freqs):
        """Output noise density in V/sqrt(Hz), and the share of each element (V²/Hz) in .parts."""
        freqs = np.atleast_1d(np.asarray(freqs, float))
        x = self._solve_dc()
        G, C = self._small_signal(x)
        src = []
        for e in self.elements:
            if e.kind == "r":
                src.append((e.name, e.n[0], e.n[1], lambda f, r=e.val: 4 * K_B * self.temp / r))
            elif e.kind == "d":
                i = self.device_current(e, Result(self, x))
                src.append((e.name, e.n[0], e.n[1], lambda f, i=i: 2 * Q_E * abs(i)))
            elif e.kind == "q":
                (ic, ib, _), *_ = self._bjt(e, x, False)
                src += [(e.name, e.n[0], e.n[2], lambda f, i=ic: 2 * Q_E * abs(i)), (e.name, e.n[1], e.n[2], lambda f, i=ib: 2 * Q_E * abs(i))]
            elif e.kind == "m":
                i, gm, *_ = self._mos(e, x)
                m = e.model
                fl = m["kf"] / (m["cox"] * e.w * e.l) * gm ** 2 if m["kf"] and m["cox"] else 0.0
                src.append((e.name, e.n[0], e.n[2], lambda f, g=gm, k=fl: 8 / 3 * K_B * self.temp * g + k / f))
        total, parts = np.zeros(len(freqs)), {}
        pick = np.zeros(self.size, complex)
        pick[self.index[out.lower()]] = 1
        for j, f in enumerate(freqs):
            y = np.linalg.solve((G + 2j * np.pi * f * C).T, pick)    # one adjoint solution serves all the sources
            for name, a, b, s in src:
                h = (y[a] if a >= 0 else 0) - (y[b] if b >= 0 else 0)
                p = abs(h) ** 2 * s(f)
                total[j] += p
                parts.setdefault(name, np.zeros(len(freqs)))[j] += p
        r = np.sqrt(total).view(NoiseArray)
        r.parts, r.freq = parts, freqs
        return r

    def tran(self, stop, step, uic=False, method="trap", tol=1e-3):
        """Time from 0 to stop, results every `step`. Inside, the step is halved where the solution bends strongly."""
        self._time = 0.0
        for e in self.nonlinear:
            e.mem = None
        if uic or self.ic:
            x = np.zeros(self.size)
            if not uic:
                x = self._start_with_ic()
            for n, v in self.ic.items():
                if n in self.index:
                    x[self.index[n]] = v
            for e in self.inductors:
                x[e.branch] = e.ic or 0.0
        else:
            x = self._solve_dc(None, 0.0)
        v = lambda k, y: y[k] if k >= 0 else 0.0
        vc = np.array([(ic if uic and ic is not None else v(a, x) - v(b, x)) for a, b, c, ic in self.caps])
        ic_now = np.zeros(len(self.caps))
        nj = len(self._junction_caps(x))
        vj = np.array([v(a, x) - v(b, x) for a, b, _ in self._junction_caps(x)])
        ij = np.zeros(nj)
        vl = np.zeros(len(self.inductors))
        grid = np.arange(1, int(round(stop / step)) + 1) * step
        bends = sorted({round(t, 18) for e in self.elements if e.kind in "vi" for t in e.wave.corners(stop)})
        base, cache = self._linear(), {}
        out, t, h, be, bi = [x.copy()], 0.0, step, True, 0
        for goal in grid:
            while t < goal - 1e-9 * step:
                while bi < len(bends) and bends[bi] <= t + 1e-12 * stop:
                    bi += 1
                limit_t = min(goal, bends[bi]) if bi < len(bends) else goal
                hh = min(h, limit_t - t)
                if limit_t - t - hh < 1e-3 * hh:
                    hh = limit_t - t
                trap = method == "trap" and not be
                f = 2.0 if trap else 1.0
                key = (round(hh / step, 9), trap)
                if key not in cache:
                    if len(cache) > 200:
                        cache.clear()
                    A = base.copy()
                    for a, b, c, _ in self.caps:
                        self._g(A, a, b, f * c / hh)
                    for e in self.inductors:
                        A[e.branch, e.branch] -= f * e.val / hh
                    for e in self.coupled:
                        a, b = e.ab
                        A[a, b] -= f * e.mutual / hh
                        A[b, a] -= f * e.mutual / hh
                    cache[key] = A
                A = cache[key]
                self._time = t + hh
                z = self._sources(t + hh)
                for j, (a, b, c, _) in enumerate(self.caps):
                    i = f * c / hh * vc[j] + (ic_now[j] if trap else 0.0)
                    if a >= 0:
                        z[a] += i
                    if b >= 0:
                        z[b] -= i
                if nj:
                    A = A.copy()
                    cj = self._junction_caps(x)
                    for j, (a, b, c) in enumerate(cj):
                        self._g(A, a, b, f * c / hh)
                        i = f * c / hh * vj[j] + (ij[j] if trap else 0.0)
                        if a >= 0:
                            z[a] += i
                        if b >= 0:
                            z[b] -= i
                for j, e in enumerate(self.inductors):
                    z[e.branch] -= f * e.val / hh * x[e.branch] + (vl[j] if trap else 0.0)
                for e in self.coupled:
                    a, b = e.ab
                    z[a] -= f * e.mutual / hh * x[b]
                    z[b] -= f * e.mutual / hh * x[a]
                mem = [e.mem for e in self.nonlinear]
                new = self._newton(A, z, x, limit=40)
                bad = new is None
                if not bad and self.nonlinear and hh > step * 1e-4:
                    bad = np.abs(new - x)[:self.nv].max(initial=0.0) > 1.0 and hh > step / 64
                if bad:
                    for e, q in zip(self.nonlinear, mem):
                        e.mem = q
                    h = hh / 4
                    if h < step * 1e-9:
                        raise ValueError(f"the solution doesn't converge at t = {t:.3e} s")
                    be = True
                    continue
                for j, (a, b, c, _) in enumerate(self.caps):
                    u = v(a, new) - v(b, new)
                    ic_now[j] = f * c / hh * (u - vc[j]) - (ic_now[j] if trap else 0.0)
                    vc[j] = u
                if nj:
                    for j, (a, b, c) in enumerate(cj):
                        u = v(a, new) - v(b, new)
                        ij[j] = f * c / hh * (u - vj[j]) - (ij[j] if trap else 0.0)
                        vj[j] = u
                for j, e in enumerate(self.inductors):
                    vl[j] = v(e.n[0], new) - v(e.n[1], new)
                x, t = new, t + hh
                be = bi < len(bends) and abs(t - bends[bi]) < 1e-9 * step
                h = min(step, hh * 2 if hh < step else step)
            out.append(x.copy())
        return Result(self, np.array(out), np.concatenate([[0.0], grid]), "t")

    def _start_with_ic(self):
        """Operating point with the nodes of .ic held by strong conductances."""
        A, z, G = self._linear(), self._sources(0.0), 1e3
        for n, val in self.ic.items():
            k = self.index[n]
            A[k, k] += G
            z[k] += G * val
        x = self._newton(A, z, np.zeros(self.size), 1e-9)
        return np.zeros(self.size) if x is None else x


class NoiseArray(np.ndarray):
    pass


# ---------------------------------------------------------------- measuring
def cross(t, y, level, edge="rise", n=1):
    """Time at which y crosses the level for the n-th time, with linear interpolation."""
    y, t = np.asarray(y), np.asarray(t)
    up, dn = (y[:-1] < level) & (y[1:] >= level), (y[:-1] > level) & (y[1:] <= level)
    k = np.flatnonzero({"rise": up, "fall": dn, "either": up | dn}[edge])
    if len(k) < n:
        return float("nan")
    k = k[n - 1]
    return float(t[k] + (level - y[k]) * (t[k + 1] - t[k]) / (y[k + 1] - y[k]))


def bandwidth(f, h):
    """Frequency at which |h| has fallen by 3 dB from its value at the lowest frequency."""
    a = np.abs(h) / abs(h[0])
    k = np.flatnonzero(a < 1 / np.sqrt(2))
    if not len(k):
        return float("nan")
    k = k[0]
    x = np.interp(1 / np.sqrt(2), [a[k], a[k - 1]], [np.log(f[k]), np.log(f[k - 1])])
    return float(np.exp(x))


def db(x):
    return 20 * np.log10(np.maximum(np.abs(x), 1e-300))


def rms(y):
    return float(np.sqrt(np.mean(np.square(y))))


def plot(x, *curves, width=64, height=14, title=""):
    """A quick text plot for the console: plot(t, a, b)."""
    x = np.asarray(x, float)
    ys = [np.asarray(c, float) for c in curves]
    lo, hi = min(y.min() for y in ys), max(y.max() for y in ys)
    hi = hi if hi > lo else lo + 1
    grid = [[" "] * width for _ in range(height)]
    edges = np.linspace(x[0], x[-1], width + 1)
    level = lambda v: height - 1 - int(round((v - lo) / (hi - lo) * (height - 1)))
    for y, mark in zip(ys, "*o+x#"):
        for c in range(width):                                    # from the lowest to the highest value within the column
            part = y[(x >= edges[c]) & (x <= edges[c + 1])]
            part = np.append(part, np.interp((edges[c] + edges[c + 1]) / 2, x, y))
            for r in range(level(part.max()), level(part.min()) + 1):
                grid[r][c] = mark
    if title:
        print(title)
    for r, row in enumerate(grid):
        lab = hi - (hi - lo) * r / (height - 1)
        print(f"{lab:10.3g} |" + "".join(row))
    print(" " * 11 + "+" + "-" * width)
    print(" " * 12 + f"{x[0]:<10.3g}" + " " * (width - 20) + f"{x[-1]:>10.3g}")
