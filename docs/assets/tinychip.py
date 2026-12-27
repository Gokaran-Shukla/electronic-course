"""tinychip: from Verilog to a chip layout in plain Python, written for this course.

    chip = Chip(source, top="counter", period=2.0)       period of the clock in ns
    chip.build()                                         all the steps, one after the other
    print(chip.report())
    open("counter.gds", "wb").write(chip.gds())          opens in KLayout

Steps: synthesize (gates) - map_cells (library) - buffer - place - clock_tree - route - timing - power - drc - lvs - gds.
The process "tiny130" and its cells are invented for teaching: nobody manufactures them. The algorithms are the real ones, in small.
"""
import heapq
import math
import random
import struct
import sys

from tinyverilog import Signal, Simulator, VerilogError, to_signed
from tinycells import FUNC, SPICE, transistors, width

sys.setrecursionlimit(20000)

# own delay (ps), resistance (ps/fF), input capacitances (fF): measured from the netlists in tinycells.py
LIB = {
    "INV": (15.9, 3.17, (2.08,)), "INVX4": (14.7, 0.85, (8.3,)), "BUF": (52.5, 1.41, (2.08,)), "CLKBUF": (51.7, 0.84, (4.15,)),
    "NAND2": (22.6, 3.23, (2.71, 2.71)), "NAND3": (32.2, 3.33, (3.35,) * 3), "NOR2": (28.2, 3.62, (3.51, 3.51)), "NOR3": (49.8, 3.8, (4.95,) * 3),
    "AND2": (52.1, 1.87, (2.71, 2.71)), "OR2": (59.4, 1.92, (3.51, 3.51)), "AOI21": (45.9, 3.66, (4.15,) * 3), "OAI21": (34.9, 3.66, (4.15,) * 3),
    "XOR2": (67.4, 3.57, (6.23, 6.23)), "XNOR2": (66.7, 3.67, (6.23, 6.23)), "MUX2": (96.9, 2.68, (2.08, 2.08, 3.67)),
    "DFF": (165.2, 2.09, (2.08, 2.08)), "DFFR": (171.7, 2.29, (2.08, 2.08, 2.08)), "DFFS": (169.1, 2.17, (2.08, 2.08, 5.43)),
}
SETUP, HOLD, VDD = 80.0, 10.0, 1.2                                 # ps, ps, V
SITE, ROW, PITCH = 0.5, 4.0, 0.5                                   # um
C_WIRE, R_WIRE = 0.18, 0.8e-3                                      # fF/um; ps/(fF um): resistance of the wire
LEAK = 0.02                                                        # nW per transistor


class Cell:
    __slots__ = ("name", "kind", "pins", "out", "x", "row", "w")

    def __init__(self, name, kind, pins, out):
        self.name, self.kind, self.pins, self.out = name, kind, list(pins), out
        self.x, self.row, self.w = 0, 0, width(kind)

    def is_ff(self):
        return self.kind[:3] == "DFF"


# ================================================================ synthesis
class Logic:
    """A graph of AND, XOR and MUX nodes. A literal is 2 * node, plus 1 if inverted. Node 0 is the constant 0."""

    def __init__(self):
        self.nodes, self.table = [("const",)], {}

    def leaf(self, *what):
        self.nodes.append(what)
        return 2 * len(self.nodes) - 2

    def _new(self, *n):
        if n not in self.table:
            self.nodes.append(n)
            self.table[n] = 2 * len(self.nodes) - 2
        return self.table[n]

    def and_(self, a, b):
        if a > b:
            a, b = b, a
        if a == 0 or a == b ^ 1:
            return 0
        if a == 1 or a == b:
            return b
        for p, q in ((a, b), (b, a)):                             # a & (a & c) = a & c,  a & !(a & c) = a & !c,  a & (!a & c) = 0
            n = self.nodes[q >> 1]
            if n[0] == "and":
                if p in n[1:]:
                    other = n[2] if n[1] == p else n[1]
                    return q if not q & 1 else self.and_(p, other ^ 1)
                if p ^ 1 in n[1:]:
                    return p if q & 1 else 0
        return self._new("and", a, b)

    def or_(self, a, b):
        return self.and_(a ^ 1, b ^ 1) ^ 1

    def xor(self, a, b):
        inv = (a & 1) ^ (b & 1)
        a, b = sorted((a & ~1, b & ~1))
        if a == b:
            return inv
        if a == 0:
            return b ^ inv
        return self._new("xor", a, b) ^ inv

    def mux(self, s, a, b):
        """b if s else a"""
        if s & 1:
            s, a, b = s ^ 1, b, a
        if s == 0 or a == b:
            return a
        if a == b ^ 1:
            return self.xor(s, a)
        if a == 0:
            return self.and_(s, b)
        if a == 1:
            return self.or_(s ^ 1, b)
        if b == 0:
            return self.and_(s ^ 1, a)
        if b == 1:
            return self.or_(s, a)
        if a == s:
            return self.and_(s, b)
        if b == s:
            return self.or_(s, a)
        inv = a & 1
        return self._new("mux", s, a ^ inv, b ^ inv) ^ inv

    # ---- arithmetic on vectors of literals, lowest bit first
    def add(self, a, b, c=0):
        out = []
        for x, y in zip(a, b):
            p = self.xor(x, y)
            out.append(self.xor(p, c))
            c = self.or_(self.and_(x, y), self.and_(p, c))
        return out, c

    def sub(self, a, b):
        return self.add(a, [y ^ 1 for y in b], 1)

    def less(self, a, b, signed):
        if signed:
            a, b = a[:-1] + [a[-1] ^ 1], b[:-1] + [b[-1] ^ 1]
        return self.sub(a, b)[1] ^ 1

    def equal(self, a, b):
        return self.all([self.xor(x, y) ^ 1 for x, y in zip(a, b)])

    def all(self, v):
        v = list(v) or [1]
        while len(v) > 1:
            v = [self.and_(v[i], v[i + 1]) if i + 1 < len(v) else v[i] for i in range(0, len(v), 2)]
        return v[0]

    def any(self, v):
        return self.all([x ^ 1 for x in v]) ^ 1

    def parity(self, v):
        v = list(v) or [0]
        while len(v) > 1:
            v = [self.xor(v[i], v[i + 1]) if i + 1 < len(v) else v[i] for i in range(0, len(v), 2)]
        return v[0]

    def mul(self, a, b):
        w = len(a)
        r = [0] * w
        for i, y in enumerate(b[:w]):
            if y == 0:
                continue
            part = [0] * i + [self.and_(x, y) for x in a[:w - i]]
            r = self.add(r, part)[0]
        return r

    def divmod(self, a, b):
        w = len(a)
        r, q = [0] * w, [0] * w
        for i in reversed(range(w)):
            r = [a[i]] + r
            d, no_borrow = self.sub(r, b + [0])
            q[i] = no_borrow
            r = [self.mux(no_borrow, x, y) for x, y in zip(r, d)][:w]
        return q, r

    def shift(self, a, n, right, fill=0):
        for i, s in enumerate(n):
            k = 1 << i
            if k >= len(a):
                moved = [fill] * len(a)
            elif right:
                moved = a[k:] + [fill] * k
            else:
                moved = [0] * k + a[:-k]
            a = [self.mux(s, x, y) for x, y in zip(a, moved)]
        return a


class Synth:
    """Turns an elaborated design into logic: always blocks are executed once with symbols instead of numbers."""

    def __init__(self, sim):
        self.sim, self.g, self.warnings = sim, Logic(), []
        self.value, self.busy, self.driver, self.regs = {}, set(), {}, {}
        top = sim.root
        self.inputs, self.outputs = [], []
        for it in sim.modules[sim.top]["items"]:
            if it[0] == "port":
                (self.inputs if it[1] == "input" else self.outputs).append((it[2], top.names[it[2]]))
                if it[1] == "inout":
                    raise VerilogError("inout ports can't be synthesised here; use separate input and output")
        for n, s in self.inputs:
            for i in range(s.w):
                self.value[s, i] = self.g.leaf("in", n if s.w == 1 else f"{n}[{i}]")
        self.clock, self.sequential = None, []
        if sim.initials:
            self.warnings.append("initial blocks don't become hardware: use a reset")
        for lscope, lhs, rhs, rscope in sim.assigns:
            w = sim.lsize(lhs, lscope)
            ew, es = sim.size(rhs, rscope)
            for s, i, j in self._bits(lhs, lscope, 0):
                if (s, i) in self.driver:
                    raise VerilogError(f"{s.name} has two drivers")
                self.driver[s, i] = ("assign", rhs, rscope, max(w, ew), es, j)
        for scope, it in sim.alwayses:
            self._classify(scope, it)
        for block in self.sequential:
            self._flipflops(block)
        self.out = []
        for n, s in self.outputs:
            for i in range(s.w):
                self.out.append((n if s.w == 1 else f"{n}[{i}]", self.bit(s, i)))
        self._next_states()

    # ---- who drives what
    def _bits(self, lhs, scope, off):
        """[(signal, bit, position in the value)] of an assignment with constant indices."""
        sim, k = self.sim, lhs[0]
        if k == "cat":
            out = []
            for p in reversed(lhs[1]):
                out += self._bits(p, scope, off)
                off += sim.lsize(p, scope)
            return out
        s = sim._sig(lhs if k in ("id", "gen") else lhs[1], scope)
        if k in ("id", "gen"):
            lo, n = 0, s.w
        elif k == "idx":
            a = sim.const(lhs[2], scope)
            lo, n = (a - s.lsb if s.down else s.lsb - a), 1
        elif k == "slice":
            b = sim.const(lhs[3], scope)
            lo, n = (b - s.lsb if s.down else s.lsb - b), sim.size(lhs, scope)[0]
        else:
            n = sim.const(lhs[3], scope)
            lo = sim.const(lhs[2], scope) - s.lsb - (n - 1 if lhs[4] == "-" else 0)
        return [(s, lo + i, off + i) for i in range(n) if lo + i < s.w]

    def _written(self, st, scope, out):
        k = st[0]
        if k in ("=", "<="):
            stack = [st[1]]
            while stack:
                l = stack.pop()
                if l[0] == "cat":
                    stack += l[1]
                else:
                    out.setdefault(self.sim._sig(l if l[0] in ("id", "gen") else l[1], scope), set()).add(k)
        elif k == "block":
            if st[2]:
                raise VerilogError("declare variables outside of the always block")
            for q in st[1]:
                self._written(q, scope, out)
        elif k == "if":
            self._written(st[2], scope, out); self._written(st[3], scope, out)
        elif k == "case":
            for _, q in st[3]:
                self._written(q, scope, out)
        elif k in ("for", "repeat", "while"):
            if k == "for" and not st[5]:
                self._written(st[1], scope, out)
            self._written(st[4] if k == "for" else st[2], scope, out)
        elif k in ("null", "sys"):
            pass
        elif k == "task":
            raise VerilogError("tasks aren't synthesised here; use a function")
        else:
            raise VerilogError(f"'{k}' can't become hardware (delays and waiting belong into the test bench)")

    def _classify(self, scope, it):
        ev, body, line = it[1], it[2], it[3]
        while body[0] == "block" and len(body[1]) == 1 and not body[2]:
            body = body[1][0]
        written = {}
        self._written(body, scope, written)
        edges = [e for e in ev if e[0] != "any"] if ev != "*" else []
        if ev != "*" and not edges:                               # always @(a or b): treated like always @*
            ev = "*"
        if ev == "*":
            for s in written:
                if s.mem is not None:
                    raise VerilogError(f"{s.name}: a memory must be written in an always @(posedge clk) block")
                for i in range(s.w):
                    if (s, i) in self.driver:
                        raise VerilogError(f"{s.name} has two drivers")
                    self.driver[s, i] = ("comb", scope, body, line)
            return
        self.sequential.append((scope, edges, body, written, line))
        for s, how in written.items():
            if self._loopvar(s, body):
                continue
            if "=" in how:
                self.warnings.append(f"line {line}: {s.name} is set with = in a clocked block; use <=")
            if s.mem is not None:
                for a in range(s.depth):
                    for i in range(s.w):
                        self.value[s, a, i] = self.g.leaf("reg", f"{s.name}[{a}][{i}]")
            else:
                for i in range(s.w):
                    self.value[s, i] = self.g.leaf("reg", s.name if s.w == 1 else f"{s.name}[{i}]")

    def _loopvar(self, s, st):
        if st[0] == "for":
            return s.name.split(".")[-1] == st[1][1][1] or self._loopvar(s, st[4])
        kids = {"block": lambda: st[1], "if": lambda: st[2:4], "case": lambda: [b for _, b in st[3]]}.get(st[0], lambda: [])()
        return any(self._loopvar(s, q) for q in kids)

    def _flipflops(self, block):
        scope, edges, body, written, line = block
        reset = None
        if len(edges) > 1:
            if body[0] != "if":
                raise VerilogError(f"line {line}: with a second edge the block must begin with: if (reset) ...")
            c = body[1]
            names = {self.sim._sig(e[1], scope): e[0] for e in edges}
            q = c[2] if c[0] == "un" and c[1] in ("!", "~") else c
            low = q is not c
            s = self.sim._sig(q, scope) if q[0] in ("id", "gen") else None
            if s not in names or (names[s] == "negedge") != low:
                raise VerilogError(f"line {line}: the first if must test the asynchronous reset with the polarity of its edge")
            reset = (s, low)
            clk = [e for e in edges if self.sim._sig(e[1], scope) is not s]
        else:
            clk = edges
        if clk[0][0] != "posedge":
            raise VerilogError(f"line {line}: this library has only flip-flops for the rising edge of the clock")
        cs = self.sim._sig(clk[0][1], scope)
        self.regs[line, scope.name] = (scope, cs, reset, body, written, line)

    def _next_states(self):
        self.ff = []
        for scope, cs, reset, body, written, line in list(self.regs.values()):
            ck = self.bit(cs, 0)
            if self.g.nodes[ck >> 1][0] != "in" or ck & 1:
                raise VerilogError(f"line {line}: the clock must come directly from an input (no logic in the clock path; use an enable)")
            if self.clock is not None and self.clock != ck:
                raise VerilogError("only one clock is supported")
            self.clock = ck
            run = body
            preset = {}
            if reset:
                e0 = Env(self, True)
                self.exec(body[2], scope, e0)
                preset = e0.final()
                run = body[3]
            env = Env(self, True)
            self.exec(run, scope, env)
            new = env.final()
            for key in sorted(set(new) | set(preset), key=lambda k: (k[0].name,) + k[1:]):
                if key not in self.value or self.g.nodes[self.value[key] >> 1][0] != "reg":
                    continue
                q = self.value[key]
                kind, rn = "DFF", None
                if reset:
                    if key not in preset or preset[key] not in (0, 1):
                        self.warnings.append(f"{self.g.nodes[q >> 1][1]} isn't reset to a constant")
                        if key in preset:
                            raise VerilogError(f"line {line}: an asynchronous reset needs constant values")
                    else:
                        kind = "DFFS" if preset[key] else "DFFR"
                        rn = self.bit(reset[0], 0) ^ (0 if reset[1] else 1)
                self.ff.append((q, new.get(key, q), kind, rn))

    # ---- values
    def bit(self, s, i):
        """The literal of a bit; its driver is evaluated only when somebody asks (so ripple chains aren't loops)."""
        key = (s, i)
        if key in self.value:
            return self.value[key]
        if key in self.busy:
            raise VerilogError(f"combinational loop through {s.name}[{i}]")
        if key not in self.driver:
            self.warnings.append(f"{s.name}[{i}] isn't driven by anything; taken as 0")
            self.value[key] = 0
            return 0
        self.busy.add(key)
        d = self.driver[key]
        if d[0] == "assign":
            v = self.lazy(d[1], d[2], d[3], d[4], d[5])
        else:
            env = Env(self, False)
            self.exec(d[2], d[1], env)
            for (t, j), lit in env.final().items():
                if lit is None:
                    raise VerilogError(f"line {d[3]}: {t.name} isn't set on every path: this would be a latch. Give it a default value at the top of the block")
                if (t, j) in self.driver:
                    self.value[t, j] = lit
            if key not in self.value:
                raise VerilogError(f"line {d[3]}: {s.name}[{i}] isn't set")
            v = self.value[key]
        self.busy.discard(key)
        self.value[key] = v
        return v

    def lazy(self, e, scope, w, signed, i):
        """One bit of an expression in a continuous assignment, touching no other bits where possible."""
        k, sim, g = e[0], self.sim, self.g
        if k in ("id", "gen"):
            s = sim._sig(e, scope)
            if s is not None and s.mem is None:
                if i < s.w:
                    return self.bit(s, i)
                return self.bit(s, s.w - 1) if signed and s.signed else 0
        if k == "slice" and sim._sig(e[1], scope) is not None:
            s = sim._sig(e[1], scope)
            lo, n = sim.const(e[3], scope), sim.size(e, scope)[0]
            lo = lo - s.lsb if s.down else s.lsb - lo
            return self.bit(s, lo + i) if i < n else 0
        if k == "idx" and e[2][0] == "num" or k == "idx" and self._is_const(e[2], scope):
            s = sim._sig(e[1], scope)
            if s is not None and s.mem is None:
                a = sim.const(e[2], scope)
                a = a - s.lsb if s.down else s.lsb - a
                return self.bit(s, a) if i == 0 and 0 <= a < s.w else 0
        if k == "un" and e[1] == "~":
            return self.lazy(e[2], scope, w, signed, i) ^ 1
        if k == "bin" and e[1] in ("&", "|", "^", "~^", "^~"):
            a, b = self.lazy(e[2], scope, w, signed, i), self.lazy(e[3], scope, w, signed, i)
            return g.and_(a, b) if e[1] == "&" else g.or_(a, b) if e[1] == "|" else g.xor(a, b) ^ (e[1] != "^")
        if k == "cond":
            c = self.truth(self.vec(e[1], scope, *sim.size(e[1], scope), None))
            return g.mux(c, self.lazy(e[3], scope, w, signed, i), self.lazy(e[2], scope, w, signed, i))
        if k == "cat":
            for p in reversed(e[1]):
                pw, ps = sim.size(p, scope)
                if i < pw:
                    return self.lazy(p, scope, pw, ps, i)
                i -= pw
            return 0
        return self.vec(e, scope, w, signed, None)[i]

    def _is_const(self, e, scope):
        return e[0] == "num" or (e[0] == "id" and isinstance(scope.look(e[1], e[2]), int)) or (e[0] == "bin" and self._is_const(e[2], scope) and self._is_const(e[3], scope))

    def truth(self, v):
        return self.g.any(v)

    def read(self, s, env):
        out = []
        for i in range(s.w):
            v = env.get((s, i)) if env else None
            out.append(self.bit(s, i) if v is None else v)
        return out

    def word(self, s, a, env):
        out = []
        for i in range(s.w):
            v = env.get((s, a, i)) if env else None
            if v is None:
                if (s, a, i) not in self.value:
                    raise VerilogError(f"{s.name} is never written by a clock; write a ROM as a function with case")
                v = self.value[s, a, i]
            out.append(v)
        return out

    def vec(self, e, scope, w, signed, env):
        """All bits of an expression, w wide."""
        k, sim, g = e[0], self.sim, self.g

        def fit(v, sg):
            v = list(v[:w])
            return v + [v[-1] if sg and signed and v else 0] * (w - len(v))
        if k == "num":
            v = to_signed(e[2], e[1]) if e[4] and isinstance(e[1], int) else (-(e[2]) if e[1] == "fill" else e[2])
            x = e[3] if e[1] != "fill" else 0
            return [0 if x >> i & 1 else (v >> i) & 1 for i in range(w)]
        if k == "id":
            s = scope.look(e[1], e[2])
            if isinstance(s, int):
                return [(s >> i) & 1 for i in range(w)]
            return fit(self.read(s, env), s.signed)
        if k == "gen":
            s = sim._gen(e, scope)
            return fit(self.read(s, env), s.signed)
        if k == "idx":
            s = sim._sig(e[1], scope)
            iw, isg = sim.size(e[2], scope)
            idx = self.vec(e[2], scope, iw, isg, env)
            if s is not None and s.mem is not None:
                words = [self.word(s, a, env) for a in range(s.depth)]
                if s.base:
                    idx = g.sub(idx, [(s.base >> i) & 1 for i in range(iw)])[0]
                return fit(self.select(words, idx), s.signed)
            bits = self.read(s, env) if s is not None else self.vec(e[1], scope, *sim.size(e[1], scope), env)
            if s is not None and not s.down:
                bits = bits[::-1]
            lsb = 0 if s is None else (s.lsb if s.down else s.lsb - s.w + 1)
            if lsb:
                idx = g.sub(idx, [(lsb >> i) & 1 for i in range(iw)])[0]
            return fit([self.select([[b] for b in bits], idx)[0]], False)
        if k == "slice":
            s = sim._sig(e[1], scope)
            lo, n = sim.const(e[3], scope), sim.size(e, scope)[0]
            if s is not None and s.mem is None:
                lo = lo - s.lsb if s.down else s.lsb - lo
                bits = self.read(s, env)
            else:
                bits = self.vec(e[1], scope, *sim.size(e[1], scope), env)
            return fit(bits[lo:lo + n], False)
        if k == "part":
            s = sim._sig(e[1], scope)
            n = sim.const(e[3], scope)
            bits = self.read(s, env) if s is not None and s.mem is None else self.vec(e[1], scope, *sim.size(e[1], scope), env)
            iw, isg = sim.size(e[2], scope)
            idx = self.vec(e[2], scope, iw, isg, env)
            lsb = (s.lsb if s is not None else 0) + (n - 1 if e[4] == "-" else 0)
            if lsb:
                idx = g.sub(idx, [(lsb >> i) & 1 for i in range(iw)])[0]
            need = max(1, len(bits).bit_length())
            return fit(g.shift(bits + [0] * n, idx[:need], True)[:n], False)
        if k == "un":
            op = e[1]
            if op in ("+", "-", "~"):
                a = self.vec(e[2], scope, w, signed, env)
                return a if op == "+" else [x ^ 1 for x in a] if op == "~" else g.sub([0] * w, a)[0]
            a = self.vec(e[2], scope, *sim.size(e[2], scope), env)
            o = op.replace("~", "")
            v = g.any(a) ^ 1 if op == "!" else g.all(a) if o == "&" else g.any(a) if o == "|" else g.parity(a)
            return fit([v ^ (op[0] == "~" or op == "^~")], False)
        if k == "bin":
            op = e[1]
            if op in ("&&", "||"):
                a, b = (self.truth(self.vec(q, scope, *sim.size(q, scope), env)) for q in e[2:4])
                return fit([g.and_(a, b) if op == "&&" else g.or_(a, b)], False)
            if op in ("<", "<=", ">", ">=", "==", "!=", "===", "!=="):
                sa, sb = sim.size(e[2], scope), sim.size(e[3], scope)
                cw, cs = max(sa[0], sb[0]), sa[1] and sb[1]
                a, b = self.vec(e[2], scope, cw, cs, env), self.vec(e[3], scope, cw, cs, env)
                v = (g.equal(a, b) ^ (op[0] == "!") if op[0] in "=!" else g.less(a, b, cs) if op == "<" else g.less(b, a, cs) if op == ">"
                     else g.less(b, a, cs) ^ 1 if op == "<=" else g.less(a, b, cs) ^ 1)
                return fit([v], False)
            a = self.vec(e[2], scope, w, signed, env)
            if op in ("<<", ">>", "<<<", ">>>"):
                n = self.vec(e[3], scope, *sim.size(e[3], scope), env)
                return g.shift(a, n, op[0] == ">", a[-1] if op == ">>>" and signed else 0)
            b = self.vec(e[3], scope, w, signed, env)
            if op == "+":
                return g.add(a, b)[0]
            if op == "-":
                return g.sub(a, b)[0]
            if op == "*":
                return g.mul(a, b) if sum(x > 1 for x in b) <= sum(x > 1 for x in a) else g.mul(b, a)
            if op in "/%":
                if signed:
                    raise VerilogError("division of signed numbers isn't synthesised here")
                return g.divmod(a, b)[op == "%"]
            if op == "**":
                raise VerilogError("** can only be used with constants")
            f = {"&": g.and_, "|": g.or_, "^": g.xor}.get(op, lambda x, y: g.xor(x, y) ^ 1)
            return [f(x, y) for x, y in zip(a, b)]
        if k == "cond":
            c = self.truth(self.vec(e[1], scope, *sim.size(e[1], scope), env))
            if c == 1:
                return self.vec(e[2], scope, w, signed, env)
            if c == 0:
                return self.vec(e[3], scope, w, signed, env)
            a, b = self.vec(e[2], scope, w, signed, env), self.vec(e[3], scope, w, signed, env)
            return [g.mux(c, y, x) for x, y in zip(a, b)]
        if k == "cat":
            out = []
            for p in reversed(e[1]):
                out += self.vec(p, scope, *sim.size(p, scope), env)
            return fit(out, False)
        if k == "rep":
            return fit(self.vec(e[2], scope, *sim.size(e[2], scope), env) * sim.const(e[1], scope), False)
        if k == "call":
            n = e[1]
            if n in ("$signed", "$unsigned"):
                return fit(self.vec(e[2][0], scope, *sim.size(e[2][0], scope), env), n == "$signed")
            if n in ("$clog2", "$bits"):
                c = sim.const(e, scope)
                return [(c >> i) & 1 for i in range(w)]
            if n[0] == "$":
                raise VerilogError(f"{n} can't become hardware")
            sub = scope.sub(n, 0)
            s = sub["scope"]
            inner = Env(self, False)
            for (_, p), a in zip(sub["ports"], e[2]):
                t = s.names[p]
                aw, asg = sim.size(a, scope)
                full = max(t.w, aw)
                for i, lit in enumerate(self.vec(a, scope, full, asg, env)[:t.w]):
                    inner.now[t, i] = lit
            self.exec(sub["body"], s, inner)
            r = s.names[n]
            out = [inner.now.get((r, i)) for i in range(r.w)]
            if None in out:
                raise VerilogError(f"function {n} doesn't set its result on every path")
            return fit(out, r.signed)
        if k == "str":
            raise VerilogError("a text can't become hardware")
        raise VerilogError(f"unknown expression {k}")

    def select(self, words, idx):
        """words[idx], as a tree of multiplexers."""
        for s in idx:
            if len(words) == 1:
                break
            nxt = []
            for j in range(0, len(words), 2):
                a = words[j]
                b = words[j + 1] if j + 1 < len(words) else a
                nxt.append([self.g.mux(s, x, y) for x, y in zip(a, b)])
            words = nxt
        return words[0]

    # ---- statements
    def exec(self, st, scope, env):
        k, sim, g = st[0], self.sim, self.g
        if k == "block":
            for q in st[1]:
                self.exec(q, scope, env)
        elif k in ("=", "<="):
            lhs, w = st[1], sim.lsize(st[1], scope)
            ew, es = sim.size(st[2], scope)
            v = self.vec(st[2], scope, max(w, ew), es, env)[:w]
            self.write(lhs, v, scope, env, k == "<=" and env.clocked)
        elif k == "if":
            c = self.truth(self.vec(st[1], scope, *sim.size(st[1], scope), env))
            if c in (0, 1):
                self.exec(st[2] if c else st[3], scope, env)
            else:
                a, b = env.copy(), env.copy()
                self.exec(st[2], scope, a)
                self.exec(st[3], scope, b)
                env.join(c, a, b)
        elif k == "case":
            sizes = [sim.size(st[2], scope)] + [sim.size(l, scope) for ls, _ in st[3] if ls for l in ls]
            w, sg = max(z[0] for z in sizes), all(z[1] for z in sizes)
            e = self.vec(st[2], scope, w, sg, env)
            arms, default = [], ("null",)
            for ls, body in st[3]:
                if ls is None:
                    default = body
                    continue
                hits = []
                for l in ls:
                    care = [1] * w
                    if st[1] != "case" and l[0] == "num":
                        care = [0 if l[3] >> i & 1 else 1 for i in range(w)]
                    lv = self.vec(l, scope, w, sg, env)
                    hits.append(g.all([g.xor(x, y) ^ 1 for x, y, c in zip(e, lv, care) if c]))
                arms.append((g.any(hits), body))

            def rec(j, env):
                if j == len(arms):
                    self.exec(default, scope, env)
                    return
                c, body = arms[j]
                if c == 1:
                    self.exec(body, scope, env)
                elif c == 0:
                    rec(j + 1, env)
                else:
                    a, b = env.copy(), env.copy()
                    self.exec(body, scope, a)
                    rec(j + 1, b)
                    env.join(c, a, b)
            full = len(e) <= 12 and default == ("null",) and self._covers(e, st, scope, w, sg)
            if full and arms:                                     # every value has its arm: the last one needs no condition
                default = arms.pop()[1]
            rec(0, env)
        elif k == "for":
            if st[5]:
                scope = scope.sub_for = getattr(scope, "sub_for", None) or self._loop_scope(st, scope)
            self.exec(st[1], scope, env)
            for _ in range(4097):
                c = self.truth(self.vec(st[2], scope, *sim.size(st[2], scope), env))
                if c == 0:
                    return
                if c != 1:
                    raise VerilogError("the number of rounds of a loop must be constant")
                self.exec(st[4], scope, env)
                self.exec(st[3], scope, env)
            raise VerilogError("a loop with too many rounds")
        elif k == "repeat":
            for _ in range(sim.const(st[1], scope)):
                self.exec(st[2], scope, env)
        elif k in ("null", "sys"):
            pass
        else:
            raise VerilogError(f"'{k}' can't become hardware")

    def _covers(self, e, st, scope, w, sg):
        seen = set()
        for ls, _ in st[3]:
            for l in ls or []:
                if l[0] != "num" and not self._is_const(l, scope) or st[1] != "case":
                    return False
                seen.add(self.sim.const(l, scope) & ((1 << w) - 1))
        return len(seen) == 1 << w

    def _loop_scope(self, st, scope):
        from tinyverilog import Scope
        s = Scope(scope.name, scope, scope.module)
        s.names[st[5][0][1]] = Signal(st[5][0][1], 32, 0, True, True)
        return s

    def write(self, lhs, v, scope, env, later):
        sim, g, k = self.sim, self.g, lhs[0]
        if k == "cat":
            off = 0
            for p in reversed(lhs[1]):
                w = sim.lsize(p, scope)
                self.write(p, v[off:off + w], scope, env, later)
                off += w
            return
        s = sim._sig(lhs if k in ("id", "gen") else lhs[1], scope)
        put = (lambda key, lit: env.nba.__setitem__(key, lit)) if later else (lambda key, lit: env.now.__setitem__(key, lit))
        old = lambda key: env.nba.get(key, self.value.get(key)) if later else (env.now.get(key) if key in env.now else self.value.get(key))
        if s.mem is not None:
            iw, isg = sim.size(lhs[2], scope)
            idx = self.vec(lhs[2], scope, iw, isg, env)
            for a in range(s.depth):
                hit = g.all([x ^ 1 ^ (((a + s.base) >> i) & 1) for i, x in enumerate(idx)])
                if hit:
                    for i in range(s.w):
                        put((s, a, i), g.mux(hit, old((s, a, i)), v[i]))
            return
        if k in ("id", "gen"):
            for i in range(s.w):
                put((s, i), v[i])
            return
        if k == "slice" or self._is_const(lhs[2], scope):
            for t, i, j in self._bits(lhs, scope, 0):
                put((t, i), v[j])
            return
        iw, isg = sim.size(lhs[2], scope)
        idx = self.vec(lhs[2], scope, iw, isg, env)
        n = 1 if k == "idx" else sim.const(lhs[3], scope)
        for lo in range(s.w):
            a = lo + s.lsb if s.down else s.lsb - lo
            if k == "part" and lhs[4] == "-":
                a += n - 1
            hit = g.all([x ^ 1 ^ ((a >> i) & 1) for i, x in enumerate(idx)])
            if hit == 0:
                continue
            for j in range(n):
                if lo + j < s.w:
                    o = old((s, lo + j))
                    put((s, lo + j), v[j] if hit == 1 else None if o is None else g.mux(hit, o, v[j]))


class Env:
    """Values during the symbolic execution of a block: `now` for =, `nba` for <= (they become visible at the end)."""

    def __init__(self, syn, clocked):
        self.syn, self.clocked, self.now, self.nba = syn, clocked, {}, {}

    def get(self, key):
        if key in self.now:
            v = self.now[key]
            if v is None:
                raise VerilogError(f"{key[0].name} is read before it's set on every path (a latch)")
            return v
        return None

    def copy(self):
        e = Env(self.syn, self.clocked)
        e.now, e.nba = dict(self.now), dict(self.nba)
        return e

    def join(self, c, a, b):
        g = self.syn.g
        for name in ("now", "nba"):
            p, q, out = getattr(a, name), getattr(b, name), getattr(self, name)
            for key in set(p) | set(q):
                base = self.syn.value.get(key) if self.clocked else None
                x, y = p.get(key, base), q.get(key, base)
                out[key] = None if x is None or y is None else g.mux(c, y, x)

    def final(self):
        return {**self.now, **self.nba}


# ================================================================ the chip
class Chip:
    def __init__(self, source, top=None, period=2.0, utilization=0.6, seed=1, params=None):
        self.source, self.period, self.util, self.seed = source, period * 1000, utilization, seed
        if top is None:                                           # the test bench isn't the chip: take a module with ports
            from tinyverilog import Parser
            mods = Parser(source).modules()
            used = {i[1] for m in mods.values() if m["ports"] for i in Simulator._instances(m["items"])}
            tops = [n for n, m in mods.items() if m["ports"] and n not in used]
            if not tops:
                raise VerilogError("no module with ports found")
            top = tops[-1]
        self.top, self.params = top, params
        self.log = []

    def say(self, s):
        self.log.append(s)

    def build(self):
        for step in (self.synthesize, self.map_cells, self.buffer, self.place, self.clock_tree, self.route, self.timing, self.power, self.drc, self.lvs):
            step()
        return self

    # ------------------------------------------------------------ 1. logic
    def synthesize(self):
        sim = Simulator(self.source, self.top, self.params, trace=False)
        self.syn = s = Synth(sim)
        self.g = s.g
        self.inputs = [n for name, sig in s.inputs for n in ([name] if sig.w == 1 else [f"{name}[{i}]" for i in range(sig.w)])]
        live, stack = set(), [l >> 1 for _, l in s.out]
        by_q = {q >> 1: (d, rn) for q, d, _, rn in s.ff}
        while stack:                                              # only what an output needs is kept
            n = stack.pop()
            if n in live:
                continue
            live.add(n)
            t = self.g.nodes[n]
            if t[0] in ("and", "xor", "mux"):
                stack += [l >> 1 for l in t[1:]]
            elif t[0] == "reg":
                d, rn = by_q[n]
                stack.append(d >> 1)
                if rn is not None:
                    stack.append(rn >> 1)
        self.live = live
        self.ff = [f for f in s.ff if f[0] >> 1 in live]
        count = {}
        for n in live:
            count[self.g.nodes[n][0]] = count.get(self.g.nodes[n][0], 0) + 1
        self.say(f"synthesis: {len(self.ff)} flip-flops, {count.get('and', 0)} AND, {count.get('xor', 0)} XOR, {count.get('mux', 0)} MUX nodes")
        for w in s.warnings:
            self.say("  warning: " + w)
        return self

    # ------------------------------------------------------------ 2. technology mapping
    def map_cells(self):
        """Covers the logic graph with cells: for each node and each polarity the cheapest pattern (dynamic programming)."""
        g, nodes = self.g, self.g.nodes
        fan = {}
        for n in self.live:
            if nodes[n][0] in ("and", "xor", "mux"):
                for l in nodes[n][1:]:
                    fan[l >> 1] = fan.get(l >> 1, 0) + 1
        area = {k: width(k) for k in LIB}
        best = {}

        def cost(l):
            n = l >> 1
            t = nodes[n][0]
            c = best[n][l & 1][0] if t in ("and", "xor", "mux") else (0 if t == "const" or not l & 1 else area["INV"])
            return c / max(1, fan.get(n, 1)) if t in ("and", "xor", "mux") else c

        def single(l, inverted):
            """The AND node behind a literal, if nobody else uses it."""
            n = l >> 1
            return nodes[n][1:] if nodes[n][0] == "and" and fan.get(n, 0) == 1 and bool(l & 1) == inverted else None
        for n in sorted(self.live):
            t = nodes[n]
            if t[0] not in ("and", "xor", "mux"):
                continue
            pos, neg = [], []
            if t[0] == "and":
                a, b = t[1:]
                pos += [("AND2", (a, b)), ("NOR2", (a ^ 1, b ^ 1))]
                neg += [("NAND2", (a, b)), ("OR2", (a ^ 1, b ^ 1))]
                for p, q in ((a, b), (b, a)):
                    k = single(p, False)
                    if k:
                        neg.append(("NAND3", (*k, q)))
                        pos.append(("NOR3", (k[0] ^ 1, k[1] ^ 1, q ^ 1)))
                    k = single(p, True)
                    if k:                                         # !(x y) q  =  !(x y + !q)  and its complement  !((!x + !y) q)
                        pos.append(("AOI21", (*k, q ^ 1)))
                        neg.append(("OAI21", (k[0] ^ 1, k[1] ^ 1, q)))
            elif t[0] == "xor":
                a, b = t[1:]
                pos += [("XOR2", (a, b)), ("XNOR2", (a ^ 1, b))]
                neg += [("XNOR2", (a, b)), ("XOR2", (a ^ 1, b))]
            else:
                s, a, b = t[1:]
                pos += [("MUX2", (a, b, s)), ("MUX2", (b, a, s ^ 1))]
                neg += [("MUX2", (a ^ 1, b ^ 1, s))]
            c = [min((area[k] + sum(cost(l) for l in ls), k, ls) for k, ls in opts) for opts in (pos, neg)]
            for p in (0, 1):
                if c[1 - p][0] + area["INV"] < c[p][0]:
                    c[p] = (c[1 - p][0] + area["INV"], "INV", None)
            best[n] = c
        self.cells, self.net_of, self.ports = [], {}, {}
        names = {}

        def new(kind, pins, out):
            c = Cell(f"u{len(self.cells)}", kind, pins, out)
            self.cells.append(c)
            return out
        need = []

        def net(l):
            """Name of the net that carries a literal; cells are made when somebody asks."""
            if l in self.net_of:
                return self.net_of[l]
            n = l >> 1
            t = nodes[n]
            if t[0] == "const":
                name = "one" if l & 1 else "zero"
            elif t[0] in ("in", "reg") and not l & 1:
                name = t[1]
            elif t[0] in ("in", "reg"):
                name = new("INV", [net(l ^ 1)], f"n{l}")
            else:
                name = f"n{l}"
                self.net_of[l] = name
                need.append(l)
                return name
            self.net_of[l] = name
            return name

        def settle():
            while need:
                l = need.pop()
                _, kind, ls = best[l >> 1][l & 1]
                new(kind, [net(l ^ 1)] if kind == "INV" and ls is None else [net(q) for q in ls], self.net_of[l])
        for q, d, kind, rn in self.ff:
            pins = [net(d), net(self.syn.clock)] + ([net(rn)] if rn is not None else [])
            new(kind, pins, net(q))
        used = {}
        self.outputs = []
        for name, l in self.syn.out:
            src = net(l)
            if src in used or src in self.inputs or src in ("zero", "one"):      # a port of its own: put a buffer in front
                new("BUF", [src], name)
            else:
                used[src] = name
                self.outputs.append((name, src))
                continue
            self.outputs.append((name, name))
        settle()
        ren = {src: name for src, name in used.items()}           # the net gets the name of its output port
        for c in self.cells:
            c.pins = [ren.get(p, p) for p in c.pins]
            c.out = ren.get(c.out, c.out)
        self.outputs = [name for name, _ in self.outputs]
        self.clock_net = self.net_of.get(self.syn.clock) if self.syn.clock is not None else None
        tied = {p for c in self.cells for p in c.pins if p in ("zero", "one")}
        self.ties = tied
        self.count_cells("mapping")
        return self

    def count_cells(self, title):
        kinds = {}
        for c in self.cells:
            kinds[c.kind] = kinds.get(c.kind, 0) + 1
        self.kinds = kinds
        a = sum(c.w for c in self.cells) * SITE * ROW
        self.say(f"{title}: {len(self.cells)} cells, {sum(transistors(c.kind) for c in self.cells)} transistors, {a:.0f} um²  "
                 + " ".join(f"{k}:{v}" for k, v in sorted(kinds.items())))

    def nets(self):
        """net -> (driving cell or None for an input port, [(cell, pin number)], is it an output port?)"""
        out = {}
        for n in self.inputs:
            out[n] = [None, [], False]
        for c in self.cells:
            out.setdefault(c.out, [None, [], False])[0] = c
        for c in self.cells:
            for j, p in enumerate(c.pins):
                if p in ("zero", "one"):
                    continue
                if p not in out:
                    raise VerilogError(f"net {p} has no driver")
                out[p][1].append((c, j))
        for n in self.outputs:
            out.setdefault(n, [None, [], False])[2] = True
        return out

    # ------------------------------------------------------------ 3. buffers for nets with many sinks
    def buffer(self, limit=10):
        n0 = len(self.cells)
        for net, (drv, sinks, _) in list(self.nets().items()):
            if net == self.clock_net or len(sinks) <= limit:
                continue
            level = list(sinks)
            while len(level) > limit:
                nxt = []
                for i in range(0, len(level), limit):
                    b = Cell(f"b{len(self.cells)}", "BUF", [net], f"{net}_b{len(self.cells)}")
                    self.cells.append(b)
                    for c, j in level[i:i + limit]:
                        c.pins[j] = b.out
                    nxt.append((b, 0))
                level = nxt
        if len(self.cells) > n0:
            self.say(f"buffering: {len(self.cells) - n0} buffers for nets with more than {limit} inputs")
        return self

    # ------------------------------------------------------------ 4. placement
    def _floorplan(self):
        total = sum(c.w for c in self.cells) + (4 * math.ceil(sum(c.is_ff() for c in self.cells) / 8) * 2 if self.clock_net else 0)
        sites = max(total / self.util, 40)
        self.rows = max(2, round(math.sqrt(sites * SITE / ROW)))
        self.cols = max(math.ceil(sites / self.rows), max((c.w for c in self.cells), default=4) + 2)
        self.W, self.H = self.cols * SITE, self.rows * ROW
        names = self.inputs + self.outputs                        # pins of the chip, spread along the edge
        self.pads = {}
        per = 2 * (self.W + self.H)
        for i, n in enumerate(self.inputs):
            self.pads[n] = self._edge((i + 0.5) / len(self.inputs) * per / 2, True)
        for i, n in enumerate(self.outputs):
            self.pads[n] = self._edge((i + 0.5) / len(self.outputs) * per / 2, False)

    def _edge(self, s, first):
        """Inputs along the left and bottom edges, outputs along the right and top."""
        snap = lambda v, m: min(max(round(v / PITCH), 1), round(m / PITCH) - 1) * PITCH
        if s < self.H:
            y = snap(self.H - s if first else s, self.H)
            return (0.0, y) if first else (self.W, y)
        x = snap(s - self.H if first else self.W - (s - self.H), self.W)
        return (x, 0.0) if first else (x, self.H)

    def center(self, c):
        return (c.x + c.w / 2) * SITE, (c.row + 0.5) * ROW

    def place(self, moves=None):
        """Simulated annealing: swap and shift cells between rows, accept a longer wire with probability exp(-dL/T)."""
        rng = random.Random(self.seed)
        self._floorplan()
        nets = {n: v for n, v in self.nets().items() if n != self.clock_net}
        order = self._order()
        rows, fill = [[] for _ in range(self.rows)], [0] * self.rows
        cap = [self.cols] * self.rows
        target = sum(c.w for c in order) / self.rows
        r, step = 0, 1
        for c in order:                                           # snake through the rows in the order of the logic
            while fill[r] + c.w > cap[r] or (fill[r] >= target and r + 1 < self.rows):
                r += 1
                if r >= self.rows:
                    r = min(range(self.rows), key=lambda q: fill[q])
                    break
            rows[r].append(c)
            fill[r] += c.w
        for i in range(1, self.rows, 2):
            rows[i].reverse()
        self.rows_cells = rows
        for i in range(self.rows):
            self._pack(i)
        of = {}
        for n, (d, sinks, port) in nets.items():
            members = ([d] if d else []) + [c for c, _ in sinks]
            pts = [self.pads[n]] if n in self.pads else []
            if len(members) + len(pts) < 2:
                continue
            entry = [members, pts, 0.0]
            for c in set(members):
                of.setdefault(c, []).append(entry)

        def length(e):
            xs, ys = [p[0] for p in e[1]], [p[1] for p in e[1]]
            for c in e[0]:
                xs.append((c.x + c.w / 2) * SITE); ys.append((c.row + 0.5) * ROW)
            return max(xs) - min(xs) + max(ys) - min(ys)
        every = {id(e): e for es in of.values() for e in es}.values()
        for e in every:
            e[2] = length(e)
        total = start = sum(e[2] for e in every)
        cells = [c for c in self.cells]
        n = moves or min(120 * len(cells) + 2000, 60000)
        T, end = max(total / max(len(cells), 1), 1.0) * 1.5, 0.2
        cool = (end / T) ** (1 / n)
        reach = 1.0
        for k in range(n):
            a = cells[rng.randrange(len(cells))]
            ra = a.row
            rb = min(max(ra + rng.randint(-max(1, int(self.rows * reach)), max(1, int(self.rows * reach))), 0), self.rows - 1)
            la, lb = rows[ra], rows[rb]
            ia = la.index(a)
            target_x = a.x + rng.uniform(-1, 1) * self.cols * reach
            ib = self._slot(lb, target_x)
            swap = rng.random() < 0.6 and lb and ib < len(lb) and lb[ib] is not a
            if ra == rb and not swap and ib in (ia, ia + 1):
                T *= cool
                continue
            old = (la[:], lb[:] if ra != rb else None)
            pos = {c: (c.x, c.row) for c in (la if ra == rb else la + lb)}
            if swap:
                b = lb[ib]
                la[ia], lb[ib] = b, a
                if ra != rb and (sum(c.w for c in la) > self.cols or sum(c.w for c in lb) > self.cols):
                    la[:] = old[0]; lb[:] = old[1]
                    T *= cool
                    continue
            else:
                la.pop(ia)
                if ra == rb and ib > ia:
                    ib -= 1
                lb.insert(ib, a)
                if ra != rb and sum(c.w for c in lb) > self.cols:
                    la[:] = old[0]; lb[:] = old[1]
                    T *= cool
                    continue
            self._pack(ra)
            if ra != rb:
                self._pack(rb)
            moved = [c for c, p in pos.items() if (c.x, c.row) != p]
            touched = {id(e): e for c in moved for e in of.get(c, [])}
            delta, new = 0.0, []
            for e in touched.values():
                l = length(e)
                delta += l - e[2]
                new.append((e, l))
            if delta <= 0 or rng.random() < math.exp(-delta / T):
                total += delta
                for e, l in new:
                    e[2] = l
            else:
                la[:] = old[0]
                if ra != rb:
                    lb[:] = old[1]
                for c, (x, row) in pos.items():
                    c.x, c.row = x, row
            T *= cool
            reach = max(0.05, 1 - 1.1 * k / n)
        self.wirelength = total
        self.say(f"placement: {self.rows} rows of {self.W:.1f} um, core {self.W:.1f} x {self.H:.1f} um, wire length {start:.0f} -> {total:.0f} um ({n} moves)")
        return self

    def _order(self):
        nets, seen, out = self.nets(), set(), []
        stack = [c for c, _ in (s for n in reversed(self.inputs) for s in nets[n][1])]
        for c in reversed(self.cells):
            stack.insert(0, c)
        while stack:
            c = stack.pop()
            if c in seen:
                continue
            seen.add(c)
            out.append(c)
            stack += [s for s, _ in nets[c.out][1] if s not in seen]
        return out

    @staticmethod
    def _slot(row, x):
        lo, hi = 0, len(row)
        while lo < hi:
            m = (lo + hi) // 2
            if row[m].x < x:
                lo = m + 1
            else:
                hi = m
        return lo

    def _pack(self, r):
        """Puts the cells of a row side by side, with the free space shared out between them."""
        row = self.rows_cells[r]
        free = self.cols - sum(c.w for c in row)
        gap, x, acc = free / (len(row) + 1), 0, 0.0
        for c in row:
            acc += gap
            c.x, c.row = x + int(acc), r
            x += c.w

    # ------------------------------------------------------------ 5. clock tree
    def clock_tree(self, group=8):
        """Divides the flip-flops again and again into halves of neighbours; each group gets its own clock buffer."""
        ffs = [c for c in self.cells if c.is_ff()]
        self.tree = []
        if not ffs:
            self.say("clock tree: no flip-flops")
            return self
        if len(ffs) <= group:
            self.say(f"clock tree: {len(ffs)} flip-flops directly at the clock pin")
            return self
        def split(cs):
            if len(cs) <= group:
                return [cs]
            pts = [self.center(c) for c in cs]
            axis = 0 if max(p[0] for p in pts) - min(p[0] for p in pts) > max(p[1] for p in pts) - min(p[1] for p in pts) else 1
            cs = sorted(cs, key=lambda c: self.center(c)[axis])
            return split(cs[:len(cs) // 2]) + split(cs[len(cs) // 2:])
        level, sinks = 0, ffs
        groups = split(ffs)
        while True:
            bufs = []
            for g in groups:
                b = Cell(f"ck{len(self.cells)}", "CLKBUF", [self.clock_net], f"clk_l{level}_{len(bufs)}")
                for c in g:
                    c.pins[1 if c.is_ff() else 0] = b.out
                x = sum(self.center(c)[0] for c in g) / len(g)
                y = sum(self.center(c)[1] for c in g) / len(g)
                self._insert(b, x, y)
                bufs.append(b)
                self.cells.append(b)
                self.tree.append((b, g))
            if len(bufs) <= group:
                break
            groups, level = split(bufs), level + 1
        self.say(f"clock tree: {len(self.tree)} buffers in {level + 1} level(s) for {len(ffs)} flip-flops")
        return self

    def _insert(self, b, x, y):
        rows = sorted(range(self.rows), key=lambda r: abs((r + 0.5) * ROW - y))
        for r in rows:
            row = self.rows_cells[r]
            if sum(c.w for c in row) + b.w <= self.cols:
                row.insert(self._slot(row, x / SITE - b.w / 2), b)
                self._pack(r)
                return
        raise VerilogError("no room for the clock buffers: lower the utilization")

    # ------------------------------------------------------------ 6. routing
    def pin_xy(self, c, j):
        """Grid point of a pin (j = -1: the output). Pins are staggered so that neighbours can be reached."""
        n = len(c.pins)
        k = n if j < 0 else j
        gx = c.x + (k + 1) * c.w // (n + 2) if c.w > n + 1 else c.x + min(k, c.w - 1)
        return gx, c.row * 8 + (3 if k % 2 else 5)

    def terminals(self):
        out = {}
        for n, (d, sinks, port) in self.nets().items():
            pts = []
            if d:
                pts.append(self.pin_xy(d, -1))
            pts += [self.pin_xy(c, j) for c, j in sinks]
            pads = [(round(self.pads[n][0] / PITCH), round(self.pads[n][1] / PITCH))] if n in self.pads else []
            if len(pts) + len(pads) > 1:
                out[n] = (list(dict.fromkeys(pts)), pads)
        return out

    def route(self, rounds=30):
        """Maze routing on a grid with four layers: metal 2 and 4 run vertically, 3 and 5 horizontally.

        Each net searches its cheapest way (A*). Points used twice become more expensive in every round (negotiated congestion)."""
        self.gx, self.gy = nx, ny = self.cols + 1, self.rows * 8 + 1
        layers = 4
        size = nx * ny * layers
        plane = nx * ny
        idx = lambda x, y, z: z * plane + y * nx + x
        term = self.terminals()
        owner_pin = {}
        for n, (pts, pads) in term.items():
            for x, y in pts:
                owner_pin[idx(x, y, 0)] = n
        hist, users = [0.0] * size, [0] * size
        paths = {}
        order = sorted(term, key=lambda n: self._span(term[n]))
        todo = order
        pen = 0.6
        horizontal = (False, True, False, True)
        via = 1.6
        for it in range(rounds):
            for n in todo:
                for k in paths.pop(n, ()):
                    users[k] -= 1
                pts, pads = term[n]
                goals = [idx(x, y, 0) for x, y in pts] + [idx(x, y, 1 if x in (0, nx - 1) else 0) for x, y in pads]
                tree = {goals[0]}
                left = set(goals[1:]) - tree
                edges = []
                while left:
                    path = self._astar(tree, left, n, owner_pin, users, hist, pen, nx, ny, plane, layers, horizontal, via)
                    if path is None:
                        raise VerilogError(f"no way for net {n}: lower the utilization")
                    left.discard(path[-1])
                    tree.update(path)
                    left -= tree
                    edges.append(path)
                paths[n] = tree
                self_edges = edges
                self._edges = getattr(self, "_edges", {})
                self._edges[n] = edges
                for k in tree:
                    users[k] += 1
            bad = [k for k in range(size) if users[k] > 1]
            if not bad:
                break
            for k in bad:
                hist[k] += 0.8 * (users[k] - 1)
            pen *= 1.6
            s = set(bad)
            todo = [n for n in order if not s.isdisjoint(paths[n])]
        self.overflow = len(bad)
        self.paths, self.wires = paths, {}
        self.vias = 0
        length = 0
        for n, edges in self._edges.items():
            seg = set()
            for p in edges:
                for a, b in zip(p, p[1:]):
                    seg.add((min(a, b), max(a, b)))
            self.wires[n] = seg
            self.vias += sum(b - a == plane for a, b in seg)
            length += sum(b - a != plane for a, b in seg)
        self.plane = plane
        self.routed = length * PITCH
        self.say(f"routing: {len(paths)} nets, {self.routed:.0f} um of wire, {self.vias} vias, {it + 1} round(s), " + (f"{self.overflow} conflicts left" if self.overflow else "no conflicts"))
        return self

    @staticmethod
    def _span(t):
        xs, ys = [p[0] for p in t[0] + t[1]], [p[1] for p in t[0] + t[1]]
        return max(xs) - min(xs) + max(ys) - min(ys)

    @staticmethod
    def _astar(tree, goals, net, owner, users, hist, pen, nx, ny, plane, layers, horizontal, via):
        gs = [(g % plane % nx, g % plane // nx) for g in goals]
        x0, x1 = min(g[0] for g in gs), max(g[0] for g in gs)
        y0, y1 = min(g[1] for g in gs), max(g[1] for g in gs)

        def h(k):
            q = k % plane
            x, y = q % nx, q // nx
            return (x0 - x if x < x0 else x - x1 if x > x1 else 0) + (y0 - y if y < y0 else y - y1 if y > y1 else 0)
        dist, prev, heap = {}, {}, []
        for k in tree:
            dist[k] = 0.0
            heap.append((h(k), k))
        heapq.heapify(heap)
        done = set()
        while heap:
            f, k = heapq.heappop(heap)
            if k in done:
                continue
            done.add(k)
            if k in goals:
                path = [k]
                while k in prev:
                    k = prev[k]
                    path.append(k)
                return path[::-1]
            z, q = divmod(k, plane)
            x = q % nx
            d0 = dist[k]
            step = []
            if horizontal[z]:
                if x:
                    step.append((k - 1, 1.0))
                if x < nx - 1:
                    step.append((k + 1, 1.0))
            else:
                if q >= nx:
                    step.append((k - nx, 1.0))
                if q < plane - nx:
                    step.append((k + nx, 1.0))
            if z:
                step.append((k - plane, via))
            if z < layers - 1:
                step.append((k + plane, via))
            for m, c in step:
                if m in done:
                    continue
                o = owner.get(m)
                if o is not None and o != net:
                    continue
                d = d0 + c + hist[m] + pen * users[m]
                if d < dist.get(m, 1e18):
                    dist[m] = d
                    prev[m] = k
                    heapq.heappush(heap, (d + h(m), m))
        return None

    # ------------------------------------------------------------ 7. timing
    def load(self, net, sinks, port):
        wires = getattr(self, "wires", None)
        if wires is not None:
            seg = wires.get(net, ())
            um = sum(b - a != self.plane for a, b in seg) * PITCH
        else:
            um = 0.0
        c = C_WIRE * um + sum(LIB[s.kind][2][j] for s, j in sinks) + (5.0 if port else 0.0)
        return c, um

    def timing(self):
        """Static timing analysis: latest and earliest arrival at every net, slack at every flip-flop and output."""
        nets = self.nets()
        info = {n: self.load(n, s, p) for n, (d, s, p) in nets.items()}
        late, early, via = {}, {}, {}
        delay = lambda c: LIB[c.kind][0] + LIB[c.kind][1] * info[c.out][0] + 0.5 * R_WIRE * info[c.out][1] * info[c.out][0]
        clk = {}
        if self.clock_net:                                        # arrival of the clock at every flip-flop
            stack = [(self.clock_net, 0.0)]
            while stack:
                n, t = stack.pop()
                for c, j in nets[n][1]:
                    if c.is_ff() and j == 1:
                        clk[c] = t
                    elif c.kind == "CLKBUF":
                        stack.append((c.out, t + delay(c)))
        for n in self.inputs:
            late[n] = early[n] = 0.0
        ready = {}
        queue = []
        for c in self.cells:
            if c.is_ff():
                late[c.out] = early[c.out] = clk.get(c, 0.0) + delay(c)
                via[c.out] = (c, None)
            else:
                ready[c] = sum(p not in ("zero", "one") for p in c.pins)
                if ready[c] == 0:
                    late[c.out] = early[c.out] = 0.0
        queue = [n for n in late]
        while queue:
            n = queue.pop()
            for c, _ in nets[n][1]:
                if c.is_ff():
                    continue
                ready[c] -= 1
                if ready[c] == 0:
                    ins = [p for p in c.pins if p in late]
                    worst = max(ins, key=late.get)
                    d = delay(c)
                    late[c.out], early[c.out] = late[worst] + d, min(early[p] for p in ins) + d
                    via[c.out] = (c, worst)
                    queue.append(c.out)
        ends = []
        for c in self.cells:
            if c.is_ff():
                n = c.pins[0]
                if n in late:
                    ends.append((self.period + clk.get(c, 0.0) - SETUP - late[n], early[n] - clk.get(c, 0.0) - HOLD, n, c.name + ".D", clk.get(c, 0.0)))
        for n in self.outputs:
            if n in late:
                ends.append((self.period - late[n], 1e9, n, n, 0.0))
        ends.sort(key=lambda e: e[0])
        self.ends, self.late, self.info, self.clk = ends, late, info, clk
        self.path = []
        if ends:
            n = ends[0][2]
            while n in via:
                c, src = via[n]
                self.path.append((c.name, c.kind, n, late[n]))
                if src is None:
                    break
                n = src
            self.path.reverse()
        self.slack = ends[0][0] if ends else self.period
        inner = [e for e in ends if e[1] < 1e8]
        self.hold = min((e[1] for e in inner), default=0.0)
        self.fmax = 1e6 / (self.period - self.slack) if self.period > self.slack else float("inf")
        skew = max(clk.values()) - min(clk.values()) if clk else 0.0
        self.skew = skew
        self.say(f"timing: slack {self.slack:.0f} ps at {self.period / 1000:g} ns, fastest clock {self.fmax:.0f} MHz, hold slack {self.hold:.0f} ps, clock skew {skew:.0f} ps")
        return self

    # ------------------------------------------------------------ 8. gate-level simulation, equivalence and power
    def simulate_gates(self, cycles=64, seed=1, compare=True):
        """Runs the netlist against the Verilog with the same random inputs. Returns the number of differences and the activity."""
        rng = random.Random(seed)
        rtl = Simulator(self.source, self.top, self.params, trace=False)
        rtl.run(0)
        order, nets = [], self.nets()
        ready = {c: sum(p not in ("zero", "one") for p in c.pins) for c in self.cells if not c.is_ff() and c.kind != "CLKBUF"}
        stack = list(self.inputs) + [c.out for c in self.cells if c.is_ff()]
        order += [c for c, r in ready.items() if r == 0]
        while stack:
            n = stack.pop()
            for c, _ in nets.get(n, (0, [], 0))[1]:
                if c in ready:
                    ready[c] -= 1
                    if ready[c] == 0:
                        order.append(c)
                        stack.append(c.out)
        val = {"zero": 0, "one": 1}
        for n in nets:
            val[n] = 0
        ffs = [c for c in self.cells if c.is_ff()]
        resets = {}
        for q, d, kind, rn in self.ff:
            if rn is not None and self.g.nodes[rn >> 1][0] == "in":
                resets[self.g.nodes[rn >> 1][1]] = 0 if not rn & 1 else 1      # active level
        toggles, bad, checked = {n: 0 for n in nets}, [], 0
        clk = self.g.nodes[self.syn.clock >> 1][1] if self.syn.clock is not None else None

        def settle():
            for _ in range(3):
                for c in order:
                    val[c.out] = FUNC[c.kind](*[val[p] for p in c.pins])
                ch = False
                for c in ffs:
                    if c.kind != "DFF" and not val[c.pins[2]]:
                        v = 1 if c.kind == "DFFS" else 0
                        if val[c.out] != v:
                            val[c.out], ch = v, True
                if not ch:
                    break
        names = {}
        for name, sig in self.syn.inputs:
            names[name] = sig.w
        rst = {n: lvl for n, lvl in resets.items()}
        sync = [n for n in names if n.lower() in ("rst", "reset", "rst_n", "resetn", "nrst", "clr")]
        for cyc in range(cycles):
            for name, w in names.items():
                if name == clk:
                    continue
                v = rng.getrandbits(w)
                if name in rst:
                    v = rst[name] if cyc < 2 else 1 - rst[name]
                elif name in sync:
                    low = name.lower().endswith("n")
                    v = (0 if low else 1) if cyc < 2 else (1 if low else 0)
                rtl[name] = v
                for i in range(w):
                    val[name if w == 1 else f"{name}[{i}]"] = v >> i & 1
            before = dict(val)
            settle()
            if clk is not None:
                nxt = [(c, val[c.pins[0]]) for c in ffs]
                rtl[clk] = 1
                for c, d in nxt:
                    val[c.out] = d
                settle()
                rtl[clk] = 0
            for n in toggles:
                toggles[n] += val[n] != before[n]
            if compare:
                for name, sig in self.syn.outputs:
                    r = rtl[name]
                    if isinstance(r, str):
                        continue
                    g = sum(val.get(name if sig.w == 1 else f"{name}[{i}]", 0) << i for i in range(sig.w))
                    checked += 1
                    if g != r & ((1 << sig.w) - 1):
                        bad.append((cyc, name, r, g))
        self.activity = {n: t / cycles for n, t in toggles.items()}
        self.mismatches, self.checked = bad, checked
        return bad

    def power(self):
        bad = self.simulate_gates()
        self.say(f"equivalence: {self.checked} outputs compared with the Verilog simulation, " + ("all the same" if not bad else f"{len(bad)} DIFFERENT, first {bad[0]}"))
        f = 1e3 / self.period                                     # GHz
        dyn = sum(0.5 * a * (self.info[n][0] if n in self.info else 0) for n, a in self.activity.items()) * VDD ** 2 * f       # fF V² GHz = uW
        ck = [self.clock_net] + [b.out for b, _ in getattr(self, "tree", [])] if self.clock_net else []
        clock = sum(self.info[n][0] for n in ck if n in self.info) * VDD ** 2 * f
        leak = sum(transistors(c.kind) for c in self.cells) * LEAK / 1000
        self.power_uw = (dyn, clock, leak)
        self.say(f"power at {f * 1000:.0f} MHz: logic {dyn:.1f} uW, clock {clock:.1f} uW, leakage {leak:.2f} uW")
        return self

    # ------------------------------------------------------------ 9. geometry
    LAYERS = {"nwell": 1, "diff": 2, "poly": 3, "metal1": 5, "metal2": 7, "metal3": 9, "metal4": 11, "metal5": 13, "via1": 6, "via2": 8, "via3": 10, "via4": 12, "outline": 100, "text": 101}
    RULES = {"metal1": (0.2, 0.2), "metal2": (0.2, 0.2), "metal3": (0.2, 0.2), "metal4": (0.2, 0.2), "metal5": (0.2, 0.2)}       # width, spacing in um

    def shapes(self):
        """All rectangles: (layer, x0, y0, x1, y1, net). The inside of the cells is only sketched."""
        if hasattr(self, "_shapes") and self._shapes[0] is self.wires:
            return self._shapes[1]
        out = []
        hw = 0.1
        for r in range(self.rows + 1):                            # power rails, shared by neighbouring rows
            y = r * ROW
            out.append(("metal1", -0.5, y - 0.25, self.W + 0.5, y + 0.25, "VDD" if r % 2 else "GND"))
        for c in self.cells:
            for j in list(range(len(c.pins))) + [-1]:
                n = c.out if j < 0 else c.pins[j]
                x, y = self.pin_xy(c, j)
                x, y = x * PITCH, y * PITCH
                if n in self.wires:
                    out.append(("metal1", x - 0.15, y - 0.15, x + 0.15, y + 0.15, n))
                    out.append(("via1", x - 0.07, y - 0.07, x + 0.07, y + 0.07, n))
        names, cuts = ("metal2", "metal3", "metal4", "metal5"), ("via2", "via3", "via4")
        nx, plane = self.gx, self.plane
        for n, seg in self.wires.items():
            runs = {}
            for a, b in seg:
                z, q = divmod(a, plane)
                x, y = q % nx, q // nx
                if b - a == plane:
                    out.append((cuts[z], x * PITCH - 0.07, y * PITCH - 0.07, x * PITCH + 0.07, y * PITCH + 0.07, n))
                    for w in (z, z + 1):
                        runs.setdefault((w, y if w % 2 else x), set()).add(x if w % 2 else y)
                    continue
                key = (z, y if z % 2 else x)
                s = runs.setdefault(key, set())
                p = x if z % 2 else y
                s.add((p, p + 1))
            for (z, fixed), parts in runs.items():
                iv = sorted((p if isinstance(p, tuple) else (p, p)) for p in parts)
                merged = [list(iv[0])]
                for a, b in iv[1:]:
                    if a <= merged[-1][1]:
                        merged[-1][1] = max(merged[-1][1], b)
                    else:
                        merged.append([a, b])
                for a, b in merged:
                    u, v, f = a * PITCH - hw, b * PITCH + hw, fixed * PITCH
                    out.append((names[z], u, f - hw, v, f + hw, n) if z % 2 else (names[z], f - hw, u, f + hw, v, n))
            pts = self.terminals()[n][0]
            for x, y in pts:                                      # metal 2 landing on each pin
                out.append(("metal2", x * PITCH - hw, y * PITCH - hw, x * PITCH + hw, y * PITCH + hw, n))
        self._shapes = (self.wires, out)
        return out

    def drc(self):
        """Design rules: width and spacing of every metal shape, checked geometrically."""
        bad, eps, by = [], 1e-6, {}
        for s in self.shapes():
            if s[0] in self.RULES:
                by.setdefault(s[0], []).append(s)
        checked = 0
        for layer, ss in by.items():
            wmin, smin = self.RULES[layer]
            bins, size = {}, 4.0
            for i, (_, x0, y0, x1, y1, n) in enumerate(ss):
                if min(x1 - x0, y1 - y0) < wmin - eps:
                    bad.append(("width", layer, x0, y0, x1, y1, n, n))
                for bx in range(int((x0 - smin) // size), int((x1 + smin) // size) + 1):
                    for by_ in range(int((y0 - smin) // size), int((y1 + smin) // size) + 1):
                        bins.setdefault((bx, by_), []).append(i)
            seen = set()
            for b in bins.values():
                for u in range(len(b)):
                    p = ss[b[u]]
                    for v in range(u + 1, len(b)):
                        q = ss[b[v]]
                        if p[5] == q[5] or (b[u], b[v]) in seen:
                            continue
                        checked += 1
                        dx, dy = max(p[1] - q[3], q[1] - p[3], 0), max(p[2] - q[4], q[2] - p[4], 0)
                        if dx * dx + dy * dy < (smin - eps) ** 2:
                            seen.add((b[u], b[v]))
                            bad.append(("short" if dx == dy == 0 else "spacing", layer, max(p[1], q[1]), max(p[2], q[2]), min(p[3], q[3]), min(p[4], q[4]), p[5], q[5]))
        self.violations = bad
        self.say(f"design rules: {sum(map(len, by.values()))} metal shapes, " + ("clean" if not bad else f"{len(bad)} violations, first: {bad[0][0]} on {bad[0][1]} between {bad[0][6]} and {bad[0][7]}"))
        return self

    def lvs(self):
        """Layout versus schematic: rebuild the connections from the drawn shapes alone, and compare with the netlist."""
        shapes = [s for s in self.shapes() if s[0].startswith(("metal", "via"))]
        parent = list(range(len(shapes)))

        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a
        level = lambda l: int(l[5:]) * 2 if l[0] == "m" else int(l[3:]) * 2 + 1
        bins, size = {}, 4.0
        for i, s in enumerate(shapes):
            for bx in range(int(s[1] // size), int(s[3] // size) + 1):
                for by in range(int(s[2] // size), int(s[4] // size) + 1):
                    bins.setdefault((bx, by), []).append(i)
        for b in bins.values():
            lay = {}
            for i in b:
                lay.setdefault(level(shapes[i][0]), []).append(i)
            for l, a in lay.items():
                for other in (a, lay.get(l + 1, [])):
                    for i in a:
                        p = shapes[i]
                        for j in other:
                            if j == i:
                                continue
                            q = shapes[j]
                            if p[1] <= q[3] and q[1] <= p[3] and p[2] <= q[4] and q[2] <= p[4]:
                                parent[find(i)] = find(j)
        pin_at = {}
        for i, s in enumerate(shapes):
            if s[0] == "via1":
                pin_at[round((s[1] + s[3]) / 2 / PITCH), round((s[2] + s[4]) / 2 / PITCH)] = i
        groups, errors = {}, []
        for n, (pts, pads) in self.terminals().items():
            roots = {find(pin_at[p]) for p in pts}
            if len(roots) > 1:
                errors.append(f"net {n} is open: {len(roots)} pieces")
            for r in roots:
                if groups.setdefault(r, n) != n:
                    errors.append(f"nets {n} and {groups[r]} are shorted")
        self.lvs_errors = errors
        self.say("layout against netlist: " + (f"{len(groups)} nets agree" if not errors else f"{len(errors)} errors, first: {errors[0]}"))
        return self

    # ------------------------------------------------------------ 10. output
    def ok(self):
        return not (self.overflow or self.violations or self.lvs_errors or self.mismatches) and self.slack >= 0 and self.hold >= 0

    def report(self):
        out = [f"chip {self.top}"] + self.log
        if getattr(self, "path", None):
            out.append("critical path:")
            for name, kind, net, t in self.path:
                out.append(f"  {name:6s} {kind:7s} -> {net:16s} {t:7.0f} ps")
            e = self.ends[0]
            out.append(f"  end at {e[3]}, needed at {e[0] + self.late[e[2]]:.0f} ps, slack {e[0]:.0f} ps")
        return "\n".join(out)

    def netlist(self):
        """The gate netlist as structural Verilog."""
        esc = lambda n: n if n.replace("_", "a").isalnum() else f"\\{n} "
        ports = self.inputs + self.outputs
        s = [f"module {self.top}_gates ({', '.join(esc(p) for p in ports)});"]
        s += [f"  input {esc(n)};" for n in self.inputs] + [f"  output {esc(n)};" for n in self.outputs]
        s += [f"  wire {esc(n)};" for n in self.nets() if n not in ports]
        const = {"zero": "1'b0", "one": "1'b1"}
        for c in self.cells:
            pins, out, _ = SPICE[c.kind]
            s.append(f"  {c.kind} {c.name} (" + ", ".join(f".{p}({const.get(n) or esc(n)})" for p, n in zip(pins, c.pins)) + f", .{out}({esc(c.out)}));")
        return "\n".join(s) + "\nendmodule\n"

    def spice(self):
        """The whole chip as a transistor netlist for tinyspice or ngspice (nets renamed to plain names)."""
        from tinycells import MODELS, subckt
        clean = lambda n: {"zero": "0", "one": "vdd"}.get(n, n.replace("[", "_").replace("]", "").replace(".", "_").lower())
        s = [MODELS] + [subckt(k) for k in sorted({c.kind for c in self.cells})]
        s += [f"X{c.name} {' '.join(clean(p) for p in c.pins)} {clean(c.out)} vdd {c.kind}" for c in self.cells]
        if getattr(self, "wires", None):
            s += [f"Cw{i} {clean(n)} 0 {self.info[n][1] * C_WIRE:.3f}f" for i, n in enumerate(self.wires) if self.info[n][1]]
        return "\n".join(s) + "\n"

    def sketch(self):
        """Cell outlines and a drawing of their transistors (for the picture and the GDS file)."""
        out = [("nwell", 0.0, r * ROW + (0 if r % 2 == 0 else 0) + (ROW / 2 if r % 2 == 0 else 0), self.W, r * ROW + (ROW if r % 2 == 0 else ROW / 2)) for r in range(self.rows)]
        for c in self.cells:
            x0, y0, flip = c.x * SITE, c.row * ROW, c.row % 2
            out.append(("outline", x0, y0, x0 + c.w * SITE, y0 + ROW))
            n = max(1, transistors(c.kind) // 2)
            step = (c.w * SITE - 0.3) / n
            yn, yp = (0.55, 2.35) if not flip else (2.75, 0.75)
            out.append(("diff", x0 + 0.12, y0 + yn, x0 + c.w * SITE - 0.12, y0 + yn + 0.6))
            out.append(("diff", x0 + 0.12, y0 + yp, x0 + c.w * SITE - 0.12, y0 + yp + 0.9))
            for i in range(n):
                x = x0 + 0.15 + step * (i + 0.5)
                out.append(("poly", x - 0.065, y0 + 0.4, x + 0.065, y0 + 3.6))
        return out

    def gds(self):
        """The layout in GDSII, the file format that goes to the factory (opens in KLayout)."""
        def rec(kind, dtype, data=b""):
            return struct.pack(">HBB", len(data) + 4, kind, dtype) + data

        def text(s):
            b = s.encode("ascii", "replace")
            return b + b"\0" * (len(b) % 2)

        def real8(x):
            if x == 0:
                return b"\0" * 8
            e = 64
            while x >= 1:
                x /= 16; e += 1
            while x < 1 / 16:
                x *= 16; e -= 1
            return struct.pack(">BB", e, int(x * 256) & 255) + int((x * 256 % 1) * 2 ** 48).to_bytes(6, "big")
        date = struct.pack(">12h", *(2027, 1, 1, 0, 0, 0) * 2)
        out = [rec(0, 2, struct.pack(">h", 600)), rec(1, 2, date), rec(2, 6, text("TINYCHIP")), rec(3, 5, real8(0.001) + real8(1e-9)),
               rec(5, 2, date), rec(6, 6, text(self.top[:32]))]
        nm = lambda v: int(round(v * 1000))
        for s in self.sketch() + self.shapes():
            x0, y0, x1, y1 = map(nm, s[1:5])
            out.append(rec(8, 0) + rec(13, 2, struct.pack(">h", self.LAYERS[s[0]])) + rec(14, 2, struct.pack(">h", 0))
                       + rec(16, 3, struct.pack(">10i", x0, y0, x1, y0, x1, y1, x0, y1, x0, y0)) + rec(17, 0))
        for n, (x, y) in self.pads.items():
            out.append(rec(12, 0) + rec(13, 2, struct.pack(">h", 101)) + rec(22, 2, struct.pack(">h", 0)) + rec(16, 3, struct.pack(">2i", nm(x), nm(y))) + rec(25, 6, text(n)) + rec(17, 0))
        out += [rec(7, 0), rec(4, 0)]
        return b"".join(out)

    COLORS = {"nwell": "#f3f0dc", "diff": "#7fc97f", "poly": "#e4576e", "metal1": "#4a90d9", "metal2": "#9b59b6", "metal3": "#e67e22", "metal4": "#16a085", "metal5": "#c0a000"}

    def svg(self, scale=None, layers=None, highlight=()):
        """The layout as a picture."""
        m = 2.0
        scale = scale or min(12, 900 / (self.W + 2 * m))
        fx, fy = lambda x: (x + m) * scale, lambda y: (self.H + m - y) * scale
        w, h = (self.W + 2 * m) * scale, (self.H + 2 * m) * scale
        out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" width="{w:.0f}" height="{h:.0f}"><rect width="100%" height="100%" fill="#fff"/>']
        show = lambda l: layers is None or l in layers

        def rect(s, fill, op=1.0, stroke=""):
            out.append(f'<rect x="{fx(s[1]):.1f}" y="{fy(s[4]):.1f}" width="{(s[3] - s[1]) * scale:.1f}" height="{(s[4] - s[2]) * scale:.1f}" fill="{fill}" opacity="{op}"{stroke}/>')
        for s in self.sketch():
            if s[0] == "outline":
                rect(s, "none", 1, ' stroke="#999" stroke-width="0.6"')
            elif show(s[0]):
                rect(s, self.COLORS[s[0]], 0.7 if s[0] != "nwell" else 1)
        for s in (self.shapes() if getattr(self, "wires", None) is not None else []):
            if s[0] in self.COLORS and show(s[0]):
                rect(s, "#d00000" if s[5] in highlight else self.COLORS[s[0]], 0.95 if s[5] in highlight else 0.6)
        for n, (x, y) in self.pads.items():
            out.append(f'<circle cx="{fx(x):.1f}" cy="{fy(y):.1f}" r="3" fill="#222"/>')
            anchor, dx, dy = ("end", -5, 3) if x == 0 else ("start", 5, 3) if x >= self.W else ("middle", 0, 12 if y == 0 else -6)
            out.append(f'<text x="{fx(x) + dx:.1f}" y="{fy(y) + dy:.1f}" font-size="8" text-anchor="{anchor}" font-family="sans-serif">{n}</text>')
        return "\n".join(out) + "</svg>"
