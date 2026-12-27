"""tinyverilog: a Verilog simulator in plain Python, written for this course.

    sim = Simulator(source, top="testbench")      top is found by itself if there's only one candidate
    sim.run(1000)                                 up to time 1000, or until $finish
    print(sim.output)                             everything that $display wrote
    sim["dut.count"]                              value of a signal (int, or a string with x and z)
    print(sim.waves(["clk", "count"]))            waveforms as text;  sim.vcd() for GTKWave

Understands the synthesisable core of Verilog-2001 and a little SystemVerilog (logic, always_ff, always_comb), plus
what test benches need: initial, delays, events, loops, tasks, functions, $display, $monitor, $random, $finish.
Values have four states: 0, 1, x (unknown) and z (not driven).
"""
import heapq
import re
import struct

TOKEN = re.compile(r"""
   (?P<ws>\s+|//[^\n]*|/\*.*?\*/|\(\*.*?\*\))
 | (?P<str>"(?:\\.|[^"\\])*")
 | (?P<num>(?:\d[\d_]*)?\s*'[sS]?[bodhBODH]\s*[0-9a-fA-FxXzZ_?]+|'[01xz]|\d[\d_]*(?:\.\d+)?)
 | (?P<id>[A-Za-z_][\w$]*|\\\S+)
 | (?P<sys>\$\w+)
 | (?P<dir>`\w+)
 | (?P<op><<<=|>>>=|<<<|>>>|===|!==|<<=|>>=|==\?|&&|\|\||==|!=|<=|>=|<<|>>|~&|~\||~\^|\^~|\*\*|\+:|-:|\+\+|--|\+=|-=|\*=|&=|\|=|\^=|->|::|[-+*/%&|^~!<>=?:;,.()\[\]{}\#@])
""", re.X | re.S)

KEY = set("""module endmodule input output inout wire reg logic integer int bit genvar parameter localparam assign always always_ff always_comb
always_latch initial begin end if else case casez casex endcase default for while repeat forever posedge negedge or function endfunction task endtask
generate endgenerate signed unsigned wait tri automatic real time""".split())


class VerilogError(Exception):
    pass


def preprocess(src):
    defs, out, stack = {}, [], []
    for ln in src.split("\n"):
        m = re.match(r"\s*`(\w+)\s*(\w+)?\s*(.*)", ln)
        d = m.group(1) if m else None
        if d in ("ifdef", "ifndef"):
            stack.append((m.group(2) in defs) == (d == "ifdef"))
        elif d == "else" and stack:
            stack[-1] = not stack[-1]
        elif d == "endif" and stack:
            stack.pop()
        elif not all(stack):
            pass
        elif d == "define":
            defs[m.group(2)] = re.sub(r"//.*", "", m.group(3)).strip()
        elif d in ("timescale", "default_nettype", "include", "resetall"):
            pass
        else:
            for _ in range(5):
                new = re.sub(r"`(\w+)", lambda q: defs.get(q.group(1), q.group(0)), ln)
                if new == ln:
                    break
                ln = new
            out.append(ln)
            continue
        out.append("")
    return "\n".join(out)


def tokenize(src):
    out, i, line = [], 0, 1
    while i < len(src):
        m = TOKEN.match(src, i)
        if not m:
            raise VerilogError(f"line {line}: can't read {src[i:i + 12]!r}")
        k, t = m.lastgroup, m.group()
        if k != "ws":
            out.append(("key" if k == "id" and t in KEY else k, t, line))
        line += t.count("\n")
        i = m.end()
    out.append(("end", "", line))
    return out


def number(t):
    """-> (width or None, value, unknown mask, signed). Unknown bits: value 1 means x, value 0 means z."""
    t = t.replace("_", "").replace(" ", "")
    if "'" not in t:
        return None, int(float(t)), 0, True
    size, rest = t.split("'")
    if not size and rest in "01xz":
        return "fill", {"0": 0, "1": 1, "x": 1, "z": 0}[rest], int(rest in "xz"), False
    signed = rest[0] in "sS"
    rest = rest[1:] if signed else rest
    base, digits = rest[0].lower(), rest[1:].lower().replace("?", "z")
    w = int(size) if size else None
    if base == "d":
        return w, 0 if digits in "xz" else int(digits), 0, signed
    b, v, x = {"b": 1, "o": 3, "h": 4}[base], 0, 0
    for c in digits:
        v, x = v << b, x << b
        if c in "xz":
            x |= (1 << b) - 1
            v |= (1 << b) - 1 if c == "x" else 0
        else:
            v |= int(c, 16)
    if w is None:
        w = 32
    elif digits[0] in "xz" and len(digits) * b < w:              # 8'bz: z in all the places
        ext = ((1 << w) - 1) ^ ((1 << len(digits) * b) - 1)
        x |= ext
        v |= ext if digits[0] == "x" else 0
    mask = (1 << w) - 1
    return w, v & mask, x & mask, signed


# ---------------------------------------------------------------- parser
PREC = {"||": 1, "&&": 2, "|": 3, "~|": 3, "^": 4, "~^": 4, "^~": 4, "&": 5, "~&": 5, "==": 6, "!=": 6, "===": 6, "!==": 6,
        "<": 7, "<=": 7, ">": 7, ">=": 7, "<<": 8, ">>": 8, "<<<": 8, ">>>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10, "**": 11}


class Parser:
    def __init__(self, src):
        self.t, self.i = tokenize(preprocess(src)), 0

    def peek(self, k=0):
        return self.t[min(self.i + k, len(self.t) - 1)][1]

    def kind(self, k=0):
        return self.t[min(self.i + k, len(self.t) - 1)][0]

    def next(self):
        self.i += 1
        return self.t[self.i - 1][1]

    def fail(self, msg):
        raise VerilogError(f"line {self.t[min(self.i, len(self.t) - 1)][2]}: {msg}, found {self.peek()!r}")

    def need(self, s):
        if self.peek() != s:
            self.fail(f"expected {s!r}")
        return self.next()

    def got(self, *s):
        if self.peek() in s and self.kind() != "str":
            return self.next()
        return None

    def ident(self):
        if self.kind() != "id":
            self.fail("expected a name")
        return self.next().lstrip("\\")

    # -------- expressions
    def expr(self):
        c = self.binary(0)
        if self.got("?"):
            a = self.expr()
            self.need(":")
            return ("cond", c, a, self.expr())
        return c

    def binary(self, level):
        a = self.unary()
        while self.kind() == "op" and PREC.get(self.peek(), 0) > level:
            op = self.next()
            a = ("bin", op, a, self.binary(PREC[op]))
        return a

    def unary(self):
        if self.kind() == "op" and self.peek() in ("+", "-", "!", "~", "&", "|", "^", "~&", "~|", "~^", "^~"):
            return ("un", self.next(), self.unary())
        return self.primary()

    def primary(self):
        k, t = self.kind(), self.peek()
        if k == "num":
            return ("num", *number(self.next()))
        if k == "str":
            return ("str", self.next()[1:-1].replace("\\n", "\n").replace("\\t", "\t").replace('\\"', '"'))
        if k == "sys":
            name, args = self.next(), []
            if self.got("("):
                args = self.exprs(")")
            return ("call", name, args)
        if self.got("("):
            e = self.expr()
            self.need(")")
            return e
        if self.got("{"):
            first = self.expr()
            if self.got("{"):
                parts = self.exprs("}")
                self.need("}")
                return ("rep", first, ("cat", parts))
            parts = [first]
            while self.got(","):
                parts.append(self.expr())
            self.need("}")
            return ("cat", parts)
        if k == "id":
            return self.name(True)
        self.fail("expected an expression")

    def exprs(self, stop):
        out = []
        if self.got(stop):
            return out
        while True:
            out.append(self.expr())
            if self.got(stop):
                return out
            self.need(",")

    def name(self, call=False):
        line = self.t[self.i][2]
        n = self.ident()
        while self.peek() == "." and self.kind(1) == "id":
            self.next()
            n += "." + self.ident()
        if call and self.peek() == "(":
            self.next()
            return ("call", n, self.exprs(")"))
        e = ("id", n, line)
        while self.got("["):
            a = self.expr()
            if self.got(":"):
                e = ("slice", e, a, self.expr())
            elif self.peek() in ("+:", "-:"):
                op = self.next()
                e = ("part", e, a, self.expr(), op[0])
            else:
                e = ("idx", e, a)
            self.need("]")
            while self.peek() == "." and self.kind(1) == "id" and e[0] == "idx" and e[1][0] == "id":     # g[3].x
                self.next()
                e = ("gen", e[1][1], e[2], self.ident(), line)
        return e

    def lvalue(self):
        if self.got("{"):
            parts = [self.lvalue()]
            while self.got(","):
                parts.append(self.lvalue())
            self.need("}")
            return ("cat", parts)
        return self.name()

    # -------- statements
    def stmt(self):
        t, line = self.peek(), self.t[self.i][2]
        if self.got(";"):
            return ("null",)
        if self.got("begin"):
            if self.got(":"):
                self.ident()
            out, decl = [], []
            while not self.got("end"):
                if self.peek() in ("reg", "integer", "logic", "int"):
                    decl += self.decl()
                else:
                    out.append(self.stmt())
            if self.got(":"):
                self.ident()
            return ("block", out, decl)
        if self.got("if"):
            self.need("("); c = self.expr(); self.need(")")
            a = self.stmt()
            return ("if", c, a, self.stmt() if self.got("else") else ("null",))
        if t in ("case", "casez", "casex"):
            self.next(); self.need("("); e = self.expr(); self.need(")")
            arms = []
            while not self.got("endcase"):
                if self.got("default"):
                    self.got(":")
                    arms.append((None, self.stmt()))
                else:
                    labels = [self.expr()]
                    while self.got(","):
                        labels.append(self.expr())
                    self.need(":")
                    arms.append((labels, self.stmt()))
            return ("case", t, e, arms)
        if self.got("for"):
            self.need("(")
            decl = []
            if self.peek() in ("integer", "int"):
                self.next()
                n = self.peek()
                decl = [("var", n, None, None, True, None)]
            a = self.assign(); self.need(";"); c = self.expr(); self.need(";"); b = self.assign(); self.need(")")
            return ("for", a, c, b, self.stmt(), decl)
        if self.got("while"):
            self.need("("); c = self.expr(); self.need(")")
            return ("while", c, self.stmt())
        if self.got("repeat"):
            self.need("("); c = self.expr(); self.need(")")
            return ("repeat", c, self.stmt())
        if self.got("forever"):
            return ("forever", self.stmt())
        if self.got("wait"):
            self.need("("); c = self.expr(); self.need(")")
            return ("wait", c, self.stmt())
        if self.got("#"):
            return ("delay", self.primary(), self.stmt())
        if self.got("@"):
            ev = self.events()
            return ("at", ev, self.stmt())
        if self.kind() == "sys":
            n, args = self.next(), []
            if self.got("("):
                args = self.exprs(")")
            self.need(";")
            return ("sys", n, args)
        if self.kind() == "id" and self.peek(1) in (";", "("):
            n, args = self.ident(), []
            if self.got("("):
                args = self.exprs(")")
            self.need(";")
            return ("task", n, args, line)
        s = self.assign()
        self.need(";")
        return s

    def assign(self):
        lhs = self.lvalue()
        op = self.next()
        if op in ("++", "--"):
            return ("=", lhs, ("bin", op[0], lhs, ("num", None, 1, 0, True)), None)
        if op in ("+=", "-=", "*=", "&=", "|=", "^=", "<<=", ">>="):
            return ("=", lhs, ("bin", op[:-1], lhs, self.expr()), None)
        if op not in ("=", "<="):
            self.i -= 1
            self.fail("expected = or <=")
        d = self.primary() if self.got("#") else None
        return (op, lhs, self.expr(), d)

    def events(self):
        if self.got("*"):
            return "*"
        if not self.got("("):
            return [("any", self.name())]
        if self.got("*"):
            self.need(")")
            return "*"
        out = []
        while True:
            edge = self.got("posedge", "negedge") or "any"
            out.append((edge, self.expr()))
            if self.got(")"):
                return out
            if not self.got("or", ","):
                self.fail("expected or")

    # -------- declarations
    def range(self):
        if self.peek() != "[":
            return None
        self.next(); a = self.expr(); self.need(":"); b = self.expr(); self.need("]")
        return (a, b)

    def decl(self):
        """reg signed [7:0] a, b [0:15], c = 1;  -> [("var", name, range, memory range, signed, initial value)]"""
        kind = self.next()
        self.got("reg", "logic", "wire")
        signed = bool(self.got("signed")) or kind in ("integer", "int")
        self.got("unsigned")
        r, out = self.range(), []
        if kind in ("integer", "int"):
            r = (("num", None, 31, 0, True), ("num", None, 0, 0, True))
        while True:
            n = self.ident()
            mem = self.range()
            init = self.expr() if self.got("=") else None
            out.append(("var" if kind not in ("wire", "tri") else "net", n, r, mem, signed, init))
            if self.got(";"):
                return out
            self.need(",")

    def params(self, stop):
        out = []
        local = self.next() == "localparam"
        self.got("integer", "int"); self.got("signed"); r = self.range()
        while True:
            n = self.ident(); self.need("=")
            out.append(("param", n, self.expr(), local, r))
            if self.peek() == ")" and stop == ")":
                return out
            if self.got(stop):
                return out
            self.need(",")
            if self.peek() in ("parameter", "localparam"):
                local = self.next() == "localparam"
                self.got("integer", "int"); r = self.range()

    def modules(self):
        out = {}
        while self.kind() != "end":
            self.need("module")
            m = self.module()
            out[m["name"]] = m
        return out

    def port_head(self, first):
        d = self.next()
        kind = self.got("wire", "reg", "logic", "integer", "int") or "wire"
        if kind in ("integer", "int"):
            return d, "reg", True, (("num", None, 31, 0, True), ("num", None, 0, 0, True))
        signed = bool(self.got("signed"))
        return d, kind, signed, self.range()

    def module(self):
        m = {"name": self.ident(), "ports": [], "items": [], "line": self.t[self.i][2]}
        if self.got("#"):
            self.need("(")
            m["items"] += self.params(")")
            self.need(")")
        if self.got("("):
            head = None
            while not self.got(")"):
                if self.peek() in ("input", "output", "inout"):
                    head = self.port_head(True)
                n = self.ident()
                m["ports"].append(n)
                if head:
                    init = self.expr() if self.got("=") else None
                    m["items"].append(("port", head[0], n, head[3], head[2], head[1], init))
                self.got(",")
        self.need(";")
        while not self.got("endmodule"):
            m["items"] += self.item()
        if self.got(":"):
            self.ident()
        return m

    def item(self):
        t, line = self.peek(), self.t[self.i][2]
        if t in ("input", "output", "inout"):
            d, kind, signed, r = self.port_head(False)
            out = []
            while True:
                out.append(("port", d, self.ident(), r, signed, kind, None))
                if self.got(";"):
                    return out
                self.need(",")
        if t in ("wire", "reg", "logic", "integer", "int", "tri", "bit"):
            return self.decl()
        if t == "genvar":
            self.next()
            while not self.got(";"):
                self.next()
            return []
        if t in ("parameter", "localparam"):
            return self.params(";")
        if self.got("assign"):
            d = self.primary() if self.got("#") else None
            out = []
            while True:
                lhs = self.lvalue(); self.need("=")
                out.append(("assign", lhs, self.expr(), d, line))
                if self.got(";"):
                    return out
                self.need(",")
        if t in ("always", "always_ff", "always_latch"):
            self.next()
            if self.got("@"):
                return [("always", self.events(), self.stmt(), line)]
            return [("always", None, self.stmt(), line)]
        if self.got("always_comb"):
            return [("always", "*", self.stmt(), line)]
        if self.got("initial"):
            return [("initial", self.stmt(), line)]
        if t in ("function", "task"):
            return [self.function()]
        if self.got("generate"):
            out = []
            while not self.got("endgenerate"):
                out += self.item()
            return out
        if self.got("for"):
            self.need("("); self.got("genvar")
            a = self.assign(); self.need(";"); c = self.expr(); self.need(";"); b = self.assign(); self.need(")")
            name, body = self.gen_block()
            return [("genfor", a, c, b, name, body)]
        if self.got("if"):
            self.need("("); c = self.expr(); self.need(")")
            a = self.gen_block()
            return [("genif", c, a, self.gen_block() if self.got("else") else (None, []))]
        if self.got(";"):
            return []
        if self.kind() == "id":                                   # an instance:  adder #(.W(8)) u1 (.a(x), .b(y));
            mod, par, out = self.ident(), [], []
            if self.got("#"):
                self.need("(")
                par = self.connections()
            while True:
                n = self.ident() if self.kind() == "id" else f"{mod}_{line}"
                self.need("(")
                out.append(("inst", mod, par, n, self.connections(), line))
                if self.got(";"):
                    return out
                self.need(",")
        self.fail("this isn't a Verilog item that I know")

    def gen_block(self):
        if self.got("begin"):
            name, body = (self.ident() if self.got(":") else None), []
            while not self.got("end"):
                body += self.item()
            return name, body
        return None, self.item()

    def connections(self):
        out = []
        while not self.got(")"):
            if self.got("."):
                if self.got("*"):
                    out.append(("*", None))
                else:
                    n = self.ident()
                    if self.got("("):
                        out.append((n, None if self.peek() == ")" else self.expr()))
                        self.need(")")
                    else:
                        out.append((n, ("id", n, 0)))
            else:
                out.append((None, self.expr()))
            self.got(",")
        return out

    def function(self):
        kind = self.next()
        self.got("automatic")
        r, signed = None, False
        if kind == "function":
            signed = bool(self.got("integer")) or bool(self.got("signed"))
            self.got("reg", "logic")
            r = self.range() or ((("num", None, 31, 0, True), ("num", None, 0, 0, True)) if signed else None)
        n, items = self.ident(), []
        if self.got("("):
            head = None
            while not self.got(")"):
                if self.peek() in ("input", "output", "inout"):
                    head = self.port_head(True)
                items.append(("port", head[0], self.ident(), head[3], head[2], "reg", None))
                self.got(",")
        self.need(";")
        while self.peek() in ("input", "output", "inout", "reg", "integer", "logic", "int"):
            items += self.item()
        body = []
        while not self.got("end" + kind):
            body.append(self.stmt())
        return ("sub", kind, n, r, signed, items, ("block", body, []))


# ---------------------------------------------------------------- the elaborated design
def std_random(seed):
    """$random as the Verilog standard defines it, so that every simulator gives the same numbers. -> (number, new seed)"""
    seed = (69069 * (seed or 259341593) + 1) & 0xFFFFFFFF
    c = struct.unpack("f", struct.pack("I", seed >> 9 | 0x3F800000))[0]
    c = (2.0 ** 32 - 1) * (c * (1 + 0.00000011920928955078125) - 1.0) - 2.0 ** 31
    r = (c + 2.0 ** 31) / (2.0 ** 32 - 1) * 2.0 ** 32 - 2.0 ** 31
    return int(r if r >= 0 else r - 1) & 0xFFFFFFFF, seed


class Signal:
    __slots__ = ("name", "w", "lsb", "down", "signed", "v", "x", "fan", "pos", "neg", "mem", "base", "log", "drivers", "kind", "wait", "depth")

    def __init__(self, name, w, lsb=0, down=True, signed=False, kind="var"):
        self.name, self.w, self.lsb, self.down, self.signed, self.kind = name, w, lsb, down, signed, kind
        self.x = (1 << w) - 1                                     # variables begin unknown, nets begin undriven
        self.v = self.x if kind == "var" else 0
        self.fan, self.pos, self.neg, self.wait = [], [], [], []
        self.mem, self.base, self.depth, self.log, self.drivers = None, 0, 0, None, None


class Scope:
    def __init__(self, name, parent=None, module=None):
        self.name, self.parent, self.module = name, parent, module
        self.names, self.kids, self.subs = {}, {}, {}

    def full(self, n):
        return f"{self.name}.{n}" if self.name else n

    def look(self, name, line=0):
        s, parts = self, name.split(".")
        while s is not None:                                      # inner scopes (generate blocks, tasks) see the outer ones
            if parts[0] in s.names or (len(parts) > 1 and parts[0] in s.kids):
                break
            s = s.parent
        if s is None:
            raise VerilogError(f"line {line}: {name!r} isn't declared")
        for p in parts[:-1]:
            if p not in s.kids:
                raise VerilogError(f"line {line}: no instance {p!r}")
            s = s.kids[p]
        if parts[-1] not in s.names:
            raise VerilogError(f"line {line}: {name!r} isn't declared")
        return s.names[parts[-1]]

    def sub(self, name, line):
        s = self
        while s is not None:
            if name in s.subs:
                return s.subs[name]
            s = s.parent
        raise VerilogError(f"line {line}: no task or function {name!r}")


def to_signed(v, w):
    return v - (1 << w) if v >> (w - 1) & 1 else v


CMP = {"<", "<=", ">", ">=", "==", "!=", "===", "!==", "&&", "||"}


class Finish(Exception):
    pass


class Simulator:
    """Elaborates a design and runs it event by event."""

    def __init__(self, source, top=None, params=None, trace=True, max_events=5_000_000, seed=0):
        self.modules = Parser(source).modules()
        if not self.modules:
            raise VerilogError("no module found")
        used = {it[1] for m in self.modules.values() for it in self._instances(m["items"])}
        tops = [n for n in self.modules if n not in used] or list(self.modules)
        self.top = top or tops[-1]
        if self.top not in self.modules:
            raise VerilogError(f"no module {self.top!r}")
        self.time, self.heap, self.active, self.nba, self.seq = 0, [], [], [], 0
        self.out, self.finished, self.monitor, self.trace = [], False, None, trace
        self.signals, self.start, self.max_events, self.events, self.rand = [], [], max_events, 0, seed & 0xffffffff
        self.assigns, self.alwayses, self.initials = [], [], 0          # kept for the synthesis in tinychip.py
        self.root = Scope("", None, self.modules[self.top])
        self._elaborate(self.root, self.modules[self.top], params or {})
        for p in self.start:
            self.active.append(p)

    @staticmethod
    def _instances(items):
        for it in items:
            if it[0] == "inst":
                yield it
            elif it[0] == "genfor":
                yield from Simulator._instances(it[5])
            elif it[0] == "genif":
                yield from Simulator._instances(it[2][1] + it[3][1])

    @property
    def output(self):
        return "".join(self.out)

    # ------------------------------------------------------------ elaboration
    def const(self, e, scope):
        w, s = self.size(e, scope)
        v, x = self.comp(e, scope, max(w, 32), s, set())()
        if x:
            raise VerilogError("a constant is needed here")
        return to_signed(v, max(w, 32)) if s else v

    def _signal(self, scope, n, r, mem, signed, kind):
        old = scope.names.get(n)
        a, b = (self.const(r[0], scope), self.const(r[1], scope)) if r else (0, 0)
        if isinstance(old, Signal):                               # "output q; reg q;" declares the same thing twice
            if r and old.w == 1:
                old.w, old.lsb, old.down = abs(a - b) + 1, b, a >= b
            if kind == "var":
                old.kind = "var"
            old.signed |= signed
            old.x = (1 << old.w) - 1
            old.v = old.x if old.kind == "var" else 0
            s = old
        else:
            s = Signal(scope.full(n), abs(a - b) + 1, b, a >= b, signed, kind)
            scope.names[n] = s
            self.signals.append(s)
        if mem:
            i, j = self.const(mem[0], scope), self.const(mem[1], scope)
            s.base, s.depth = min(i, j), abs(i - j) + 1
            s.mem = [((1 << s.w) - 1,) * 2 for _ in range(s.depth)]
        return s

    def _elaborate(self, scope, module, params, conn=None, parent=None):
        self._items(scope, module["items"], params)
        for n in params:
            if n not in scope.names:
                raise VerilogError(f"module {module['name']} has no parameter {n!r}")

    def _items(self, scope, items, params):
        for it in items:                                          # first the names ...
            k = it[0]
            if k == "param":
                scope.names[it[1]] = params[it[1]] if it[1] in params and not it[3] else self.const(it[2], scope)
            elif k == "port":
                self._signal(scope, it[2], it[3], None, it[4], "var" if it[5] == "reg" or (it[5] == "logic" and it[1] == "output") else "net")
            elif k in ("var", "net"):
                self._signal(scope, it[1], it[2], it[3], it[4], k)
            elif k == "sub":
                self._sub(scope, it)
        for it in items:                                          # ... then the behaviour
            k = it[0]
            if k == "assign":
                self._assign(scope, it[1], it[2], it[3], scope)
            elif k in ("var", "net") and it[5] is not None:
                if k == "net":
                    self._assign(scope, ("id", it[1], 0), it[5], None, scope)
                else:
                    self._store(("id", it[1], 0), it[5], scope, set())()
            elif k == "port" and it[6] is not None:
                self._store(("id", it[2], 0), it[6], scope, set())()
            elif k == "always":
                self._always(scope, it)
            elif k == "initial":
                gen, f = self.stmt(it[1], scope, set())
                self.initials += 1
                self.start.append(Process(self, f, gen, once=True))
            elif k == "inst":
                self._instance(scope, it)
            elif k == "genif":
                name, body = it[2] if self.const(it[1], scope) else it[3]
                kid = Scope(scope.full(name) if name else scope.name, scope, scope.module)
                if name:
                    scope.kids[name] = kid
                self._items(kid, body, {})
            elif k == "genfor":
                var, name = it[1][1][1], it[4] or "gen"
                i, count = self.const(it[1][2], scope), 0
                while True:
                    kid = Scope(scope.full(f"{name}[{i}]"), scope, scope.module)
                    kid.names[var] = i
                    if not self.const(it[2], kid):
                        break
                    scope.kids[f"{name}[{i}]"] = kid
                    self._items(kid, it[5], {})
                    i, count = self.const(it[3][2], kid), count + 1
                    if count > 100000:
                        raise VerilogError("a generate loop that never ends")

    def _assign(self, lscope, lhs, rhs, delay, rscope):
        reads = set()
        self.assigns.append((lscope, lhs, rhs, rscope))
        driver = object()
        f = self._store(lhs, rhs, lscope, reads, driver=driver, rscope=rscope)
        if delay is not None:
            d = self.const(delay, rscope)
            g = lambda: self._later(d, f)
            p = Process(self, g, False)
        else:
            p = Process(self, f, False)
        for s in reads:
            s.fan.append(p)
        self.start.append(p)

    def _always(self, scope, it):
        ev, reads = it[1], set()
        self.alwayses.append((scope, it))
        gen, f = self.stmt(it[2], scope, reads)
        if ev is None:
            self.start.append(Process(self, f, gen))
            if not gen:
                raise VerilogError(f"line {it[3]}: always without @ or # would run forever")
            return
        if ev == "*":
            if gen:
                raise VerilogError(f"line {it[3]}: no delays inside always @*")
            p = Process(self, f, False)
            for s in reads:
                s.fan.append(p)
            self.start.append(p)
            return
        p = Process(self, f, gen, once=False, always=True)
        for edge, e in ev:
            r = set()
            self.comp(e, scope, *self.size(e, scope), r)
            for s in r:
                {"posedge": s.pos, "negedge": s.neg, "any": s.fan}[edge].append(p)

    def _instance(self, scope, it):
        _, mod, par, name, conn, line = it
        prims = {"and": "&", "or": "|", "xor": "^", "nand": "&", "nor": "|", "xnor": "^", "not": "~", "buf": ""}
        if mod in prims:
            args = [c[1] for c in conn]
            e = args[1]
            for a in args[2:]:
                e = ("bin", prims[mod], e, a)
            if mod in ("nand", "nor", "xnor", "not"):
                e = ("un", "~", e)
            self._assign(scope, args[0], e, None, scope)
            return
        if mod not in self.modules:
            raise VerilogError(f"line {line}: no module {mod!r}")
        m = self.modules[mod]
        names = [i[1] for i in m["items"] if i[0] == "param" and not i[3]]
        p = {}
        for j, (n, e) in enumerate(par):
            p[n or names[j]] = self.const(e, scope)
        kid = Scope(scope.full(name), None, m)
        scope.kids[name] = kid
        self._elaborate(kid, m, p)
        dirs = {i[2]: i[1] for i in m["items"] if i[0] == "port"}
        pairs = []
        for j, (n, e) in enumerate(conn):
            if n == "*":
                pairs += [(q, ("id", q, line)) for q in m["ports"] if q not in [c[0] for c in conn]]
            else:
                if n is None and j >= len(m["ports"]):
                    raise VerilogError(f"line {line}: too many connections to {mod}")
                pairs.append((n or m["ports"][j], e))
        for n, e in pairs:
            if n not in dirs:
                raise VerilogError(f"line {line}: {mod} has no port {n!r}")
            if e is None:
                continue
            if e[0] == "id":                                      # an undeclared name in a connection makes a 1-bit wire
                try:
                    scope.look(e[1])
                except VerilogError:
                    self._signal(scope, e[1], None, None, False, "net")
            if dirs[n] == "input":
                self._assign(kid, ("id", n, line), e, None, scope)
            elif dirs[n] == "output":
                self._assign(scope, e, ("id", n, line), None, kid)
            else:                                                 # inout: both names mean the same signal
                a, b = scope.look(e[1], line), kid.names[n]
                if e[0] != "id" or a.w != b.w:
                    raise VerilogError(f"line {line}: connect inout ports to a whole signal of the same width")
                self._merge(a, b, kid, n)

    def _merge(self, a, b, kid, n):
        def swap(s, seen):
            for k, v in s.names.items():
                if v is b:
                    s.names[k] = a
            for c in s.kids.values():
                swap(c, seen)
        swap(kid, set())
        raise VerilogError("inout ports are supported only inside one module; use an assign with z instead") if b.fan or b.drivers else None

    def _sub(self, scope, it):
        _, kind, n, r, signed, items, body = it
        s = Scope(scope.full(n), scope, scope.module)
        for i in items:
            if i[0] == "port":
                self._signal(s, i[2], i[3], None, i[4], "var")
            elif i[0] in ("var", "net"):
                self._signal(s, i[1], i[2], i[3], i[4], "var")
        if kind == "function":
            self._signal(s, n, r, None, signed, "var")
        scope.subs[n] = {"scope": s, "ports": [(i[1], i[2]) for i in items if i[0] == "port"], "body": body, "kind": kind, "name": n, "code": None}

    def _sub_code(self, sub):
        if sub["code"] is None:
            sub["code"] = "busy"
            reads = set()
            sub["code"] = self.stmt(sub["body"], sub["scope"], reads)
            sub["reads"] = {r for r in reads if not r.name.startswith(sub["scope"].name + ".")}
        if sub["code"] == "busy":
            raise VerilogError(f"{sub['name']}: recursion isn't supported")
        return sub["code"]

    # ------------------------------------------------------------ expressions
    def size(self, e, scope):
        """Own width and signedness of an expression (the rules of the Verilog standard)."""
        k = e[0]
        if k == "num":
            return (1 if e[1] == "fill" else 32 if e[1] is None else e[1]), e[4]
        if k == "str":
            return max(8 * len(e[1]), 8), False
        if k == "id":
            s = scope.look(e[1], e[2])
            return (32, True) if isinstance(s, int) else (s.w, s.signed)
        if k == "gen":
            s = self._gen(e, scope)
            return s.w, s.signed
        if k == "idx":
            s = self._sig(e[1], scope)
            if s is not None and s.mem is not None and e[1][0] in ("id", "gen"):
                return s.w, s.signed
            return 1, False
        if k == "slice":
            return abs(self.const(e[2], scope) - self.const(e[3], scope)) + 1, False
        if k == "part":
            return self.const(e[3], scope), False
        if k == "un":
            if e[1] in ("+", "-", "~"):
                return self.size(e[2], scope)
            return 1, False
        if k == "bin":
            if e[1] in CMP:
                return 1, False
            a = self.size(e[2], scope)
            if e[1] in ("<<", ">>", "<<<", ">>>", "**"):
                return a
            b = self.size(e[3], scope)
            return max(a[0], b[0]), a[1] and b[1]
        if k == "cond":
            a, b = self.size(e[2], scope), self.size(e[3], scope)
            return max(a[0], b[0]), a[1] and b[1]
        if k == "cat":
            return sum(self.size(p, scope)[0] for p in e[1]), False
        if k == "rep":
            return self.const(e[1], scope) * self.size(e[2], scope)[0], False
        if k == "call":
            if e[1] == "$signed":
                return self.size(e[2][0], scope)[0], True
            if e[1] == "$unsigned":
                return self.size(e[2][0], scope)[0], False
            if e[1] in ("$time", "$stime", "$realtime"):
                return 64, False
            if e[1] in ("$random", "$clog2", "$bits"):
                return 32, True
            if e[1][0] == "$":
                return 32, False
            s = scope.sub(e[1], 0)
            r = s["scope"].names[s["name"]]
            return r.w, r.signed
        raise VerilogError(f"unknown expression {k}")

    def _gen(self, e, scope):
        s = scope
        key = f"{e[1]}[{self.const(e[2], scope)}]"
        while s is not None:
            if key in s.kids:
                return s.kids[key].names[e[3]]
            s = s.parent
        raise VerilogError(f"line {e[4]}: no generate block {key}")

    def _sig(self, e, scope):
        if e[0] == "id":
            s = scope.look(e[1], e[2])
            return s if isinstance(s, Signal) else None
        if e[0] == "gen":
            return self._gen(e, scope)
        return None

    def comp(self, e, scope, w, signed, reads):
        """Compiles an expression into a function that returns (value, unknown bits), w bits wide."""
        k, mask = e[0], (1 << w) - 1

        def fit(f, ow, osigned):
            """Extends (with the sign if signed) or cuts to w bits."""
            if ow == w:
                return f
            if ow > w:
                return lambda: (lambda t: (t[0] & mask, t[1] & mask))(f())
            if not (osigned and signed):
                return f
            top, ext = 1 << (ow - 1), mask ^ ((1 << ow) - 1)

            def g():
                v, x = f()
                return (v | ext if v & top else v), (x | ext if x & top else x)
            return g
        if k == "num":
            if e[1] == "fill":
                c = (mask if e[2] else 0, mask if e[3] else 0)
            else:
                ow = e[1] or 32
                v = e[2]
                if e[4] and ow < w and v >> (ow - 1) & 1:
                    v |= mask ^ ((1 << ow) - 1)
                x = e[3]
                c = (v & mask, x & mask)
            return lambda: c
        if k == "str":
            v = int.from_bytes(e[1].encode("latin1", "replace"), "big") & mask
            return lambda: (v, 0)
        if k == "id":
            s = scope.look(e[1], e[2])
            if isinstance(s, int):
                c = (s & mask, 0)
                return lambda: c
            if s.mem is not None:
                raise VerilogError(f"line {e[2]}: {e[1]} is a memory, give an address")
            reads.add(s)
            return fit(lambda: (s.v, s.x), s.w, s.signed)
        if k == "gen":
            s = self._gen(e, scope)
            reads.add(s)
            return fit(lambda: (s.v, s.x), s.w, s.signed)
        if k == "idx":
            s = self._sig(e[1], scope)
            iw, isg = self.size(e[2], scope)
            i = self.comp(e[2], scope, iw, isg, reads)
            if s is not None and s.mem is not None:
                reads.add(s)
                unknown = ((1 << s.w) - 1,) * 2

                def f():
                    a, ax = i()
                    a -= s.base
                    return s.mem[a] if not ax and 0 <= a < s.depth else unknown
                return fit(f, s.w, s.signed)
            if s is not None:
                reads.add(s)
                lsb, sw, down = s.lsb, s.w, s.down

                def f():
                    a, ax = i()
                    if isg:
                        a = to_signed(a, iw)
                    a = a - lsb if down else lsb - a
                    if ax or not 0 <= a < sw:
                        return 1, 1
                    return s.v >> a & 1, s.x >> a & 1
                return f
            bw, bs = self.size(e[1], scope)
            b = self.comp(e[1], scope, bw, bs, reads)
            shift = self._sig(e[1][1], scope).lsb if False else 0

            def f():
                a, ax = i()
                v, x = b()
                return (1, 1) if ax or a - shift >= bw else (v >> a & 1, x >> a & 1)
            return f
        if k in ("slice", "part"):
            s = self._sig(e[1], scope)
            ow = self.size(e, scope)[0]
            om = (1 << ow) - 1
            if s is not None and s.mem is None:
                reads.add(s)
                base, lsb, down = (lambda: (s.v, s.x)), s.lsb, s.down
                bw = s.w
            else:
                bw, bs = self.size(e[1], scope)
                base, lsb, down = self.comp(e[1], scope, bw, bs, reads), 0, True
            if k == "slice":
                lo = self.const(e[3], scope)
                lo = lo - lsb if down else lsb - lo
                if lo < 0:
                    raise VerilogError("a slice in the wrong direction")

                def f():
                    v, x = base()
                    return v >> lo & om, x >> lo & om
                return fit(f, ow, False)
            i = self.comp(e[2], scope, *self.size(e[2], scope), reads)

            def f():
                a, ax = i()
                a = a - lsb if e[4] == "+" else a - lsb - ow + 1
                v, x = base()
                if ax or a < 0:
                    return om, om
                return v >> a & om, x >> a & om
            return fit(f, ow, False)
        if k == "un":
            op = e[1]
            if op in ("+", "-", "~"):
                a = self.comp(e[2], scope, w, signed, reads)
                if op == "+":
                    return a
                if op == "-":
                    return lambda: (lambda t: (mask, mask) if t[1] else (-t[0] & mask, 0))(a())
                return lambda: (lambda t: ((~t[0] & mask) | t[1], t[1]))(a())
            aw, asg = self.size(e[2], scope)
            a, am = self.comp(e[2], scope, aw, asg, reads), (1 << aw) - 1

            def f():
                v, x = a()
                if op == "!":
                    return (1, 1) if x and not v & ~x else (int(not v & ~x), 0)
                inv = op[0] == "~" or op == "^~"
                o = op.replace("~", "")
                if o == "&":
                    r = (0, 0) if ~v & ~x & am else (1, 1) if x else (1, 0)
                elif o == "|":
                    r = (1, 0) if v & ~x else (1, 1) if x else (0, 0)
                else:
                    r = (1, 1) if x else (bin(v).count("1") & 1, 0)
                return (r[0] ^ 1, 0) if inv and not r[1] else r
            return f
        if k == "bin":
            op = e[1]
            if op in ("&&", "||"):
                a, b = (self.comp(q, scope, *self.size(q, scope), reads) for q in (e[2], e[3]))
                t = lambda r: 1 if r[0] & ~r[1] else (2 if r[1] else 0)

                def f():
                    p, q = t(a()), t(b())
                    if op == "&&":
                        return (0, 0) if p == 0 or q == 0 else (1, 1) if 2 in (p, q) else (1, 0)
                    return (1, 0) if 1 in (p, q) else (1, 1) if 2 in (p, q) else (0, 0)
                return f
            if op in CMP:
                sa, sb = self.size(e[2], scope), self.size(e[3], scope)
                cw, cs = max(sa[0], sb[0]), sa[1] and sb[1]
                a, b = self.comp(e[2], scope, cw, cs, reads), self.comp(e[3], scope, cw, cs, reads)
                if op in ("===", "!=="):
                    return lambda: (int((a() == b()) == (op == "===")), 0)
                if op in ("==", "!="):
                    want = op == "=="

                    def f():
                        (v, x), (y, z) = a(), b()
                        u = x | z
                        if u:
                            return (int(not want), 0) if (v ^ y) & ~u else (1, 1)
                        return int((v == y) == want), 0
                    return f
                rel = {"<": int.__lt__, "<=": int.__le__, ">": int.__gt__, ">=": int.__ge__}[op]

                def f():
                    (v, x), (y, z) = a(), b()
                    if x or z:
                        return 1, 1
                    if cs:
                        v, y = to_signed(v, cw), to_signed(y, cw)
                    return int(rel(v, y)), 0
                return f
            a = self.comp(e[2], scope, w, signed, reads)
            if op in ("<<", ">>", "<<<", ">>>", "**"):
                sw, ss = self.size(e[3], scope)
                b = self.comp(e[3], scope, sw, ss, reads)

                def f():
                    (v, x), (n, z) = a(), b()
                    if z:
                        return mask, mask
                    if op == "**":
                        return (mask, mask) if x else (pow(v, n, mask + 1), 0)
                    if op in ("<<", "<<<"):
                        return (v << n & mask, x << n & mask) if n < w else (0, 0)
                    if op == ">>>" and signed:
                        return to_signed(v, w) >> n & mask, to_signed(x, w) >> n & mask
                    return v >> n, x >> n
                return f
            b = self.comp(e[3], scope, w, signed, reads)
            if op == "+":
                def f():
                    (v, x), (y, z) = a(), b()
                    return (mask, mask) if x or z else (v + y & mask, 0)
            elif op == "-":
                def f():
                    (v, x), (y, z) = a(), b()
                    return (mask, mask) if x or z else (v - y & mask, 0)
            elif op == "*":
                def f():
                    (v, x), (y, z) = a(), b()
                    return (mask, mask) if x or z else (v * y & mask, 0)
            elif op in "/%":
                def f():
                    (v, x), (y, z) = a(), b()
                    if x or z or not y:
                        return mask, mask
                    if signed:
                        v, y = to_signed(v, w), to_signed(y, w)
                        q = abs(v) // abs(y) * (1 if (v < 0) == (y < 0) else -1)
                        return (q if op == "/" else v - q * y) & mask, 0
                    return v // y if op == "/" else v % y, 0
            elif op == "&":
                def f():
                    (v, x), (y, z) = a(), b()
                    if not (x or z):
                        return v & y, 0
                    zero = (~v & ~x) | (~y & ~z)
                    u = (x | z) & ~zero
                    return (v & y & ~u | u) & ~zero & mask, u & mask
            elif op == "|":
                def f():
                    (v, x), (y, z) = a(), b()
                    if not (x or z):
                        return v | y, 0
                    one = (v & ~x) | (y & ~z)
                    u = (x | z) & ~one
                    return (one | u) & mask, u & mask
            else:
                inv = mask if op in ("~^", "^~") else 0

                def f():
                    (v, x), (y, z) = a(), b()
                    u = x | z
                    return (v ^ y ^ inv) | u, u
            if op in ("~&", "~|"):
                raise VerilogError(f"{op} between two operands isn't Verilog; write ~(a {op[1]} b)")
            return f
        if k == "cond":
            c = self.comp(e[1], scope, *self.size(e[1], scope), reads)
            a, b = self.comp(e[2], scope, w, signed, reads), self.comp(e[3], scope, w, signed, reads)

            def f():
                v, x = c()
                if v & ~x:
                    return a()
                if not x:
                    return b()
                (p, q), (r, s) = a(), b()                         # unknown condition: only equal bits are known
                u = (p ^ r) | q | s
                return p | u, u
            return f
        if k == "cat":
            parts = []
            for p in e[1]:
                pw, ps = self.size(p, scope)
                parts.append((pw, self.comp(p, scope, pw, ps, reads)))
            total = sum(p[0] for p in parts)

            def f():
                v = x = 0
                for pw, p in parts:
                    a, b = p()
                    v, x = v << pw | a, x << pw | b
                return v, x
            return fit(f, total, False)
        if k == "rep":
            n, (pw, ps) = self.const(e[1], scope), self.size(e[2], scope)
            p, ones = self.comp(e[2], scope, pw, ps, reads), sum(1 << i * pw for i in range(n))

            def f():
                v, x = p()
                return v * ones, x * ones
            return fit(f, n * pw, False)
        if k == "call":
            return self._call(e, scope, w, signed, reads, fit, mask)
        raise VerilogError(f"unknown expression {k}")

    def _call(self, e, scope, w, signed, reads, fit, mask):
        n, args = e[1], e[2]
        if n in ("$signed", "$unsigned"):
            ow, osg = self.size(args[0], scope)
            f = self.comp(args[0], scope, ow, osg, reads)
            return fit(f, ow, n == "$signed")
        if n in ("$time", "$stime", "$realtime"):
            return lambda: (self.time & mask, 0)
        if n in ("$random", "$urandom"):
            if n == "$random" and args:                             # $random(seed): the seed is read and written back
                g, t = self.comp(args[0], scope, 32, True, reads), self._target(args[0], scope, reads)

                def rnd():
                    r, new = std_random(g()[0])
                    t()(new, 0)
                    return r
            else:
                rnd = self.random
            return fit(lambda: (rnd(), 0), 32, n == "$random")
        if n == "$clog2":
            v = self.const(args[0], scope)
            c = max(v - 1, 0).bit_length()
            return lambda: (c, 0)
        if n == "$bits":
            c = self.size(args[0], scope)[0]
            return lambda: (c, 0)
        if n[0] == "$":
            raise VerilogError(f"{n} isn't supported in an expression")
        sub = scope.sub(n, 0)
        s = sub["scope"]
        gen, code = self._sub_code(sub)
        reads |= sub["reads"]
        if len(args) != len(sub["ports"]):
            raise VerilogError(f"{n} needs {len(sub['ports'])} arguments")
        put = [self._store(("id", p, 0), a, s, reads, rscope=scope, silent=True) for (_, p), a in zip(sub["ports"], args)]
        r = s.names[n]

        def f():
            for p in put:
                p()
            code()
            return r.v, r.x
        return fit(f, r.w, r.signed)

    def random(self):
        r, self.rand = std_random(self.rand)
        return r

    # ------------------------------------------------------------ writing to signals
    def lsize(self, lhs, scope):
        return sum(self.lsize(p, scope) for p in lhs[1]) if lhs[0] == "cat" else self.size(lhs, scope)[0]

    def _target(self, lhs, scope, reads, driver=None):
        """-> function that finds the places now and returns a function set(v, x)."""
        if lhs[0] == "cat":
            parts, off = [], self.lsize(lhs, scope)
            for p in lhs[1]:
                w = self.lsize(p, scope)
                off -= w
                parts.append((off, (1 << w) - 1, self._target(p, scope, reads, driver)))

            def find():
                sets = [(o, m, t()) for o, m, t in parts]

                def put(v, x):
                    for o, m, s in sets:
                        s(v >> o & m, x >> o & m)
                return put
            return find
        k = lhs[0]
        s = self._sig(lhs if k in ("id", "gen") else lhs[1], scope)
        if s is None:
            raise VerilogError(f"can't assign to {lhs[1]!r}")
        if driver is None and s.kind == "net":
            raise VerilogError(f"{s.name} is a wire: only assign can drive it. Declare it as reg to set it in always or initial")
        if driver is not None and s.kind == "var" and k != "id" and False:
            pass
        full = (1 << s.w) - 1
        if s.mem is not None:
            if k != "idx":
                raise VerilogError(f"{s.name} is a memory: write one word at a time")
            i = self.comp(lhs[2], scope, *self.size(lhs[2], scope), reads)

            def find():
                a, ax = i()
                a -= s.base

                def put(v, x):
                    if not ax and 0 <= a < s.depth and s.mem[a] != (v, x):
                        s.mem[a] = (v, x)
                        self._wake(s)
                return put
            return find
        if driver is not None:
            s.drivers = s.drivers or {}
            mine = (driver, repr(lhs))
            s.drivers[mine] = (0, full)

            def drive(shift, m):
                def put(v, x):
                    s.drivers[mine] = (v << shift, (x << shift) | (full ^ m << shift))
                    if len(s.drivers) == 1:
                        self._set(s, *s.drivers[mine])
                        return
                    rv, rx = 0, full                              # z everywhere; then combine all the drivers
                    for dv, dx in s.drivers.values():
                        z = dx & ~dv
                        was = rx & ~rv
                        both = ~z & ~was & full
                        clash = both & ((rv ^ dv) | rx | dx)
                        nv = (rv & ~was) | (dv & was)
                        nx = (rx & ~was) | (dx & was)
                        rv, rx = nv | clash, nx | clash
                    self._set(s, rv, rx)
                return put
        else:
            def drive(shift, m):
                keep = full ^ (m << shift)

                def put(v, x):
                    self._set(s, (s.v & keep) | v << shift, (s.x & keep) | x << shift)
                return put
        if k in ("id", "gen"):
            whole = drive(0, full) if driver is not None else (lambda v, x: self._set(s, v, x))
            return lambda: whole
        ow = self.size(lhs, scope)[0]
        m = (1 << ow) - 1
        if k == "slice":
            lo = self.const(lhs[3], scope)
            lo = lo - s.lsb if s.down else s.lsb - lo
            p = drive(lo, m)
            return lambda: p
        i = self.comp(lhs[2], scope, *self.size(lhs[2], scope), reads)

        def find():
            a, ax = i()
            a = a - s.lsb if s.down else s.lsb - a
            if k == "part" and lhs[4] == "-":
                a -= ow - 1
            if ax or a < 0 or a >= s.w:
                return lambda v, x: None
            mm = m & full >> a
            p = drive(a, mm)
            return lambda v, x: p(v & mm, x & mm)
        return find

    def _store(self, lhs, rhs, scope, reads, driver=None, rscope=None, silent=False):
        rscope = rscope or scope
        w = self.lsize(lhs, scope)
        ew, es = self.size(rhs, rscope)
        full = max(w, ew)
        f = self.comp(rhs, rscope, full, es, reads)
        t = self._target(lhs, scope, set(), driver)
        m = (1 << w) - 1

        def run():
            v, x = f()
            t()(v & m, x & m)
        return run

    def _set(self, s, v, x):
        if v == s.v and x == s.x:
            return
        a, ax = s.v & 1, s.x & 1
        s.v, s.x = v, x
        if s.log is not None:
            if s.log[-1][0] == self.time:
                s.log[-1] = (self.time, v, x)
            else:
                s.log.append((self.time, v, x))
        self._wake(s)
        if s.pos or s.neg or s.wait:
            b, bx = v & 1, x & 1
            old, new = 2 if ax else a, 2 if bx else b
            if old != new:
                rise, fall = new == 1 or old == 0, new == 0 or old == 1
                for p in (s.pos if rise else []) + (s.neg if fall else []):
                    p.wake()
            else:
                rise = fall = False
            if s.wait:
                go = [q for q in s.wait if q[0] == "any" or (q[0] == "posedge" and rise) or (q[0] == "negedge" and fall)]
                for q in go:
                    q[1].release(q)

    def _wake(self, s):
        for p in s.fan:
            p.wake()

    def _later(self, d, f):
        self.seq += 1
        heapq.heappush(self.heap, (self.time + d, self.seq, f))

    # ------------------------------------------------------------ statements
    def stmt(self, s, scope, reads):
        """-> (True, generator function) if the statement can wait, otherwise (False, plain function)."""
        k = s[0]
        if k == "null":
            return False, lambda: None
        if k == "block":
            if s[2]:
                scope = Scope(scope.name, scope, scope.module)
                for d in s[2]:
                    self._signal(scope, d[1], d[2], d[3], d[4], "var")
            parts = [self.stmt(q, scope, reads) for q in s[1]]
            if len(parts) == 1:
                return parts[0]
            if any(g for g, _ in parts):
                def run():
                    for g, f in parts:
                        if g:
                            yield from f()
                        else:
                            f()
                return True, run
            fs = [f for _, f in parts]

            def run():
                for f in fs:
                    f()
            return False, run
        if k in ("=", "<="):
            lhs, rhs, delay = s[1], s[2], s[3]
            w = self.lsize(lhs, scope)
            ew, es = self.size(rhs, scope)
            f, m = self.comp(rhs, scope, max(w, ew), es, reads), (1 << w) - 1
            t = self._target(lhs, scope, reads)
            if k == "=" and delay is None:
                def run():
                    v, x = f()
                    t()(v & m, x & m)
                return False, run
            if k == "=":
                d = self.comp(delay, scope, 32, False, set())

                def run():
                    v, x = f()
                    yield ("delay", d()[0])
                    t()(v & m, x & m)
                return True, run
            if delay is not None:
                d = self.const(delay, scope)

                def run():
                    v, x = f()
                    p = t()
                    self._later(d, lambda: p(v & m, x & m))
                return False, run

            def run():
                v, x = f()
                self.nba.append((t(), v & m, x & m))
            return False, run
        if k == "if":
            c = self.comp(s[1], scope, *self.size(s[1], scope), reads)
            (ga, a), (gb, b) = self.stmt(s[2], scope, reads), self.stmt(s[3], scope, reads)
            if ga or gb:
                def run():
                    v, x = c()
                    g, f = (ga, a) if v & ~x else (gb, b)
                    if g:
                        yield from f()
                    else:
                        f()
                return True, run

            def run():
                v, x = c()
                (a if v & ~x else b)()
            return False, run
        if k == "case":
            return self._case(s, scope, reads)
        if k in ("for", "while", "repeat", "forever"):
            return self._loop(s, scope, reads)
        if k == "delay":
            d = self.comp(s[1], scope, 32, False, set())
            g, f = self.stmt(s[2], scope, reads)

            def run():
                yield ("delay", d()[0])
                if g:
                    yield from f()
                else:
                    f()
            return True, run
        if k == "at":
            ev, sig = s[1], []
            if ev == "*":
                raise VerilogError("@* is only possible right after always")
            for edge, e in ev:
                r = set()
                self.comp(e, scope, *self.size(e, scope), r)
                sig += [(edge, q) for q in r]
            g, f = self.stmt(s[2], scope, reads)

            def run():
                yield ("at", sig)
                if g:
                    yield from f()
                else:
                    f()
            return True, run
        if k == "wait":
            r = set()
            c = self.comp(s[1], scope, *self.size(s[1], scope), r)
            g, f = self.stmt(s[2], scope, reads)
            sig = [("any", q) for q in r]

            def run():
                while True:
                    v, x = c()
                    if v & ~x:
                        break
                    yield ("at", sig)
                if g:
                    yield from f()
                else:
                    f()
            return True, run
        if k == "sys":
            return False, self._system(s, scope, reads)
        if k == "task":
            sub = scope.sub(s[1], s[3])
            g, f = self._sub_code(sub)
            reads |= sub["reads"]
            ins, outs = [], []
            for (d, p), a in zip(sub["ports"], s[2]):
                if d != "output":
                    ins.append(self._store(("id", p, 0), a, sub["scope"], reads, rscope=scope))
                if d != "input":
                    outs.append(self._store(a, ("id", p, 0), scope, set(), rscope=sub["scope"]))
            if g:
                def run():
                    for q in ins:
                        q()
                    yield from f()
                    for q in outs:
                        q()
                return True, run

            def run():
                for q in ins:
                    q()
                f()
                for q in outs:
                    q()
            return False, run
        raise VerilogError(f"unknown statement {k}")

    def _case(self, s, scope, reads):
        kind, arms = s[1], s[3]
        sizes = [self.size(s[2], scope)] + [self.size(l, scope) for ls, _ in arms if ls for l in ls]
        w, sg = max(z[0] for z in sizes), all(z[1] for z in sizes)
        e = self.comp(s[2], scope, w, sg, reads)
        table, default = [], (False, lambda: None)
        for ls, body in arms:
            b = self.stmt(body, scope, reads)
            if ls is None:
                default = b
            else:
                table += [(self.comp(l, scope, w, sg, reads), b) for l in ls]

        def pick():
            v, x = e()
            for l, b in table:
                y, z = l()
                if kind == "case":
                    hit = v == y and x == z
                else:
                    care = ~((z & ~y) | (x & ~v)) if kind == "casez" else ~(x | z)       # z (or x) means: don't care
                    hit = not ((v ^ y) | (x ^ z)) & care
                if hit:
                    return b
            return default
        if default[0] or any(b[0] for _, b in table):
            def run():
                g, f = pick()
                if g:
                    yield from f()
                else:
                    f()
            return True, run
        return False, lambda: pick()[1]()

    def _loop(self, s, scope, reads):
        k = s[0]
        if k == "for":
            if s[5]:
                scope = Scope(scope.name, scope, scope.module)
                self._signal(scope, s[5][0][1], (("num", None, 31, 0, True), ("num", None, 0, 0, True)), None, True, "var")
            _, first = self.stmt(s[1], scope, reads)
            c = self.comp(s[2], scope, *self.size(s[2], scope), reads)
            _, step = self.stmt(s[3], scope, reads)
            g, body = self.stmt(s[4], scope, reads)
            loopvar = self._sig(s[1][1], scope)
            reads.discard(loopvar)
        elif k == "forever":
            first, step, c = (lambda: None), (lambda: None), (lambda: (1, 0))
            g, body = self.stmt(s[1], scope, reads)
            if not g:
                raise VerilogError("forever without a delay never ends")
        else:
            e = self.comp(s[1], scope, *self.size(s[1], scope), reads)
            g, body = self.stmt(s[2], scope, reads)
            if k == "while":
                first, step, c = (lambda: None), (lambda: None), e
            else:
                def run_repeat():
                    v, x = e()
                    for _ in range(0 if x else v):
                        yield from body()

                def fast_repeat():
                    v, x = e()
                    for _ in range(0 if x else v):
                        body()
                return (True, run_repeat) if g else (False, fast_repeat)

        def run():
            first()
            while True:
                v, x = c()
                if not v & ~x:
                    return
                yield from body()
                step()

        def fast():
            first()
            n = 0
            while True:
                v, x = c()
                if not v & ~x:
                    return
                body()
                step()
                n += 1
                if n > 1_000_000:
                    raise VerilogError("a loop that never ends")
        return (True, run) if g else (False, fast)

    def _system(self, s, scope, reads):
        n, args = s[1], s[2]
        if n in ("$finish", "$stop"):
            def stop():
                raise Finish
            return stop
        if n in ("$display", "$write", "$monitor", "$strobe", "$error", "$fatal"):
            text = self._format(args, scope)
            if n == "$monitor":
                def start():
                    self.monitor = [text, None]
                return start

            def show():
                self.out.append(text() + ("" if n == "$write" else "\n"))
                if n == "$fatal":
                    raise Finish
            if n == "$strobe":
                return lambda: self._later(0, show)
            return show
        if n in ("$dumpfile", "$dumpvars", "$timeformat", "$dumpoff", "$dumpon"):
            return lambda: None
        raise VerilogError(f"{n} isn't supported")

    def _format(self, args, scope):
        items = []
        for a in args:
            if a[0] == "str":
                items.append(("str", a[1]))
            else:
                w, sg = self.size(a, scope)
                items.append((w, sg, self.comp(a, scope, w, sg, set())))

        def text():
            out, k = [], 0
            while k < len(items):
                it = items[k]
                k += 1
                if it[0] != "str":
                    v, x = it[2]()
                    out.append(show(v, x, it[0], it[1], "d", None))
                    continue

                def repl(m):
                    nonlocal k
                    c = m.group(2).lower()
                    if c == "%":
                        return "%"
                    if c == "m":
                        return scope.name or self.top
                    if k >= len(items):
                        return m.group(0)
                    a = items[k]
                    k += 1
                    if a[0] == "str":
                        return a[1]
                    v, x = a[2]()
                    if c == "s":
                        return v.to_bytes((a[0] + 7) // 8, "big").decode("latin1").replace("\0", "").strip() if m.group(1) else v.to_bytes((a[0] + 7) // 8, "big").decode("latin1").replace("\0", " ")
                    if c == "c":
                        return chr(v & 255)
                    t = show(v, x, a[0], a[1], c, int(m.group(1)) if m.group(1) else None)
                    if m.group(1)[:1] == "0" and c == "d" and not x:
                        t = t.strip().rjust(int(m.group(1)), "0")
                    return t
                out.append(re.sub(r"%(\d*)([a-zA-Z%])", repl, it[1]))
            return "".join(out)
        return text

    # ------------------------------------------------------------ the event loop
    def run(self, until=10 ** 12):
        """Runs up to the time `until`, or until $finish."""
        if self.trace:
            for s in self.signals:
                if s.log is None and s.mem is None:
                    s.log = [(self.time, s.v, s.x)]
        try:
            while not self.finished:
                while self.active or self.nba:
                    while self.active:
                        batch, self.active = self.active, []
                        self.events += len(batch)
                        if self.events > self.max_events:
                            raise VerilogError(f"more than {self.max_events} events: a loop without delay at time {self.time}?")
                        for p in batch:
                            p.go()
                    batch, self.nba = self.nba, []
                    for put, v, x in batch:
                        put(v, x)
                if self.monitor:
                    now = self.monitor[0]()
                    if now != self.monitor[1]:
                        self.monitor[1] = now
                        self.out.append(now + "\n")
                if not self.heap or self.heap[0][0] > until:
                    break
                self.time = self.heap[0][0]
                while self.heap and self.heap[0][0] == self.time:
                    heapq.heappop(self.heap)[2]()
        except Finish:
            self.finished = True
        if not self.finished and until < 10 ** 12:
            self.time = until
        return self

    # ------------------------------------------------------------ looking at it from Python
    def signal(self, name):
        parts, s = name.split("."), self.root
        for p in parts[:-1]:
            s = s.kids[p]
        if parts[-1] not in s.names or not isinstance(s.names[parts[-1]], Signal):
            raise KeyError(f"no signal {name!r}")
        return s.names[parts[-1]]

    def __getitem__(self, name):
        s = self.signal(name)
        if s.mem is not None:
            return [v if not x else show(v, x, s.w, False, "b", None) for v, x in s.mem]
        if s.x:
            return show(s.v, s.x, s.w, False, "b", None)
        return to_signed(s.v, s.w) if s.signed else s.v

    def __setitem__(self, name, value):
        """Sets an input of the top module and lets everything settle (no test bench needed)."""
        s = self.signal(name)
        if s.log is None and self.trace:
            self.run(self.time)
        self._set(s, value & ((1 << s.w) - 1), 0)
        self.run(self.time)

    def clock(self, name="clk", n=1, period=10):
        """n clock cycles on the input `name`."""
        for _ in range(n):
            self[name] = 1
            self.run(self.time + period // 2)
            self[name] = 0
            self.run(self.time + period - period // 2)

    def names(self):
        return [s.name for s in self.signals if s.mem is None]

    def waves(self, names=None, start=0, stop=None, width=80):
        stop = stop or max(self.time, 1)
        names = names or [n for n in self.names() if "." not in n]
        pad, lines = max(map(len, names)), []
        dt = max((stop - start) / width, 1e-9)
        for n in names:
            s = self.signal(n)
            row, prev, j = [], None, 0
            for c in range(width):
                t = start + (c + 0.5) * dt
                while j + 1 < len(s.log) and s.log[j + 1][0] <= t:
                    j += 1
                val = s.log[j][1:]
                if s.w == 1:
                    row.append("x" if val == (1, 1) else "z" if val == (0, 1) else "▔" if val[0] else "▁")
                else:
                    if val != prev:
                        label = "|" + show(*val, s.w, s.signed, "h", 0)
                        row = row[:c] + list(label)
                    elif len(row) <= c:
                        row.append(" ")
                prev = val
            lines.append(f"{n:>{pad}} " + "".join(row[:width]))
        return "\n".join(lines)

    def vcd(self):
        """The waveforms in the usual file format (for GTKWave)."""
        sig = [s for s in self.signals if s.log]
        code = lambda i: "".join(chr(33 + (i // 94 ** k) % 94) for k in range(3))
        out = ["$timescale 1ns $end", f"$scope module {self.top} $end"]
        out += [f"$var wire {s.w} {code(i)} {s.name.replace('.', '_')} $end" for i, s in enumerate(sig)]
        out += ["$upscope $end", "$enddefinitions $end"]
        ch = sorted((t, i, v, x) for i, s in enumerate(sig) for t, v, x in s.log)
        now = None
        for t, i, v, x in ch:
            if t != now:
                out.append(f"#{t}")
                now = t
            b = show(v, x, sig[i].w, False, "b", None)
            out.append(b + code(i) if sig[i].w == 1 else f"b{b} {code(i)}")
        return "\n".join(out) + "\n"


class Process:
    __slots__ = ("sim", "f", "gen", "it", "once", "always", "ready", "waiting")

    def __init__(self, sim, f, gen, once=False, always=False):
        self.sim, self.f, self.gen, self.once, self.always = sim, f, gen, once, always
        self.it, self.ready, self.waiting = None, False, []

    def wake(self):
        if self.it is not None:                                   # still busy with a delay: the event is missed, as in hardware tests
            return
        if not self.ready:
            self.ready = True
            self.sim.active.append(self)

    def release(self, q):
        for _, s, w in self.waiting:
            if w in s.wait:
                s.wait.remove(w)
        self.waiting = []
        self.ready = True
        self.sim.active.append(self)

    def go(self):
        self.ready = False
        if not self.gen:
            self.f()
            return
        if self.it is None:
            self.it = self.f()
        while True:
            try:
                what = next(self.it)
            except StopIteration:
                self.it = None
                if self.once or self.always:
                    return
                self.it = self.f()
                continue
            if what[0] == "delay":
                self.sim._later(what[1], self.go)
                return
            for edge, s in what[1]:
                w = [edge, self]
                s.wait.append(w)
                self.waiting.append((edge, s, w))
            return


def show(v, x, w, signed, c, width):
    """Formats a value as $display does: d, h, b or o."""
    if c in ("d", "t"):
        if x:
            full = (1 << w) - 1
            s = ("x" if v & x == full else "z" if not v & x else "X") if x == full else "X"
            s = "X" if x != full and v & x else s
        else:
            s = str(to_signed(v, w) if signed else v)
        n = len(str((1 << w) - 1)) if not signed else len(str(1 << (w - 1))) + 1
        n = 20 if c == "t" else n
        return s.rjust(n if width is None else width)
    b = {"b": 1, "o": 3, "h": 4, "x": 4}.get(c, 4)
    digits = []
    for i in range((w + b - 1) // b - 1, -1, -1):
        m = (1 << min(b, w - i * b)) - 1
        dv, dx = v >> i * b & m, x >> i * b & m
        digits.append("0123456789abcdef"[dv] if not dx else ("x" if dv & dx == m else "z" if dx == m and not dv else "X" if dv & dx else "Z"))
    s = "".join(digits)
    if width == 0:
        return s.lstrip("0") or "0"
    return s.rjust(width or 0, "0")


def simulate(source, until=100000, **kw):
    """Runs a test bench and returns what it printed."""
    return Simulator(source, **kw).run(until).output
