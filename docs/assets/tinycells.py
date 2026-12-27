"""tinycells: the standard-cell library of the course, an invented 130 nm process called "tiny130".

Each cell has a truth function, a transistor netlist (for tinyspice), and numbers measured from this netlist:
input capacitance in fF, own delay in ps, output resistance in ps per fF, leakage. VDD = 1.2 V, L = 0.13 um.
The cells are 4 um high; `sites` is their width in steps of 0.5 um.
"""
VDD, L = 1.2, 0.13
MODELS = """
.model n1 NMOS(vto=0.45 kp=250u lambda=0.08 gamma=0.4 phi=0.8 cox=11.5m cgso=0.3n cgdo=0.3n cj=1m n=1.4)
.model p1 PMOS(vto=-0.45 kp=90u lambda=0.1 gamma=0.4 phi=0.8 cox=11.5m cgso=0.3n cgdo=0.3n cj=1m n=1.4)
"""


def _stage(out, down, up, inputs):
    """A static CMOS gate from its two networks: down/up are nested tuples ('s'|'p', ...) of input names."""
    lines, count = [], [0]

    def depth(t):
        return 1 if isinstance(t, str) else sum(map(depth, t[1:])) if t[0] == "s" else max(map(depth, t[1:]))

    def net(t, a, b, kind, width):
        if isinstance(t, str):
            rail, model = ("0", "n1") if kind == "n" else ("vdd", "p1")
            lines.append(f"M{out}{kind}{count[0]} {a} {t} {b} {rail} {model} w={width:.2f}u l={L}u ad={width * 0.3:.3f}p as={width * 0.3:.3f}p")
            count[0] += 1
        elif t[0] == "p":
            for q in t[1:]:
                net(q, a, b, kind, width)
        else:
            nodes = [a] + [f"{out}{kind}x{count[0]}_{i}" for i in range(len(t) - 2)] + [b]
            for q, x, y in zip(t[1:], nodes, nodes[1:]):
                net(q, x, y, kind, width)
    net(down, out, "0", "n", 0.4 * depth(down))
    net(up, out, "vdd", "p", 0.9 * depth(up))
    return "\n".join(lines)


def _inv(a, y, m=1):
    return (f"M{y}n {y} {a} 0 0 n1 w={0.4 * m:.2f}u l={L}u ad={0.12 * m:.3f}p as={0.12 * m:.3f}p\n"
            f"M{y}p {y} {a} vdd vdd p1 w={0.9 * m:.2f}u l={L}u ad={0.27 * m:.3f}p as={0.27 * m:.3f}p")


def _tg(a, b, on, off, name):
    """A transmission gate: conducts when `on` is high and `off` is low."""
    return (f"M{name}n {a} {on} {b} 0 n1 w=0.4u l={L}u ad=0.12p as=0.12p\nM{name}p {a} {off} {b} vdd p1 w=0.6u l={L}u ad=0.18p as=0.18p")


S, P = "s", "p"
SPICE = {
    "INV": (["A"], "Y", _inv("A", "Y")),
    "INVX4": (["A"], "Y", _inv("A", "Y", 4)),
    "BUF": (["A"], "Y", _inv("A", "n") + "\n" + _inv("n", "Y", 3)),
    "CLKBUF": (["A"], "Y", _inv("A", "n", 2) + "\n" + _inv("n", "Y", 6)),
    "NAND2": (["A", "B"], "Y", _stage("Y", (S, "A", "B"), (P, "A", "B"), "AB")),
    "NAND3": (["A", "B", "C"], "Y", _stage("Y", (S, "A", "B", "C"), (P, "A", "B", "C"), "ABC")),
    "NOR2": (["A", "B"], "Y", _stage("Y", (P, "A", "B"), (S, "A", "B"), "AB")),
    "NOR3": (["A", "B", "C"], "Y", _stage("Y", (P, "A", "B", "C"), (S, "A", "B", "C"), "ABC")),
    "AND2": (["A", "B"], "Y", _stage("n", (S, "A", "B"), (P, "A", "B"), "AB") + "\n" + _inv("n", "Y", 2)),
    "OR2": (["A", "B"], "Y", _stage("n", (P, "A", "B"), (S, "A", "B"), "AB") + "\n" + _inv("n", "Y", 2)),
    "AOI21": (["A", "B", "C"], "Y", _stage("Y", (P, (S, "A", "B"), "C"), (S, (P, "A", "B"), "C"), "ABC")),
    "OAI21": (["A", "B", "C"], "Y", _stage("Y", (S, (P, "A", "B"), "C"), (P, (S, "A", "B"), "C"), "ABC")),
    "XOR2": (["A", "B"], "Y", _inv("A", "an") + "\n" + _inv("B", "bn") + "\n" + _stage("Y", (P, (S, "A", "B"), (S, "an", "bn")), (S, (P, "A", "B"), (P, "an", "bn")), "")),
    "XNOR2": (["A", "B"], "Y", _inv("A", "an") + "\n" + _inv("B", "bn") + "\n" + _stage("Y", (P, (S, "A", "bn"), (S, "an", "B")), (S, (P, "A", "bn"), (P, "an", "B")), "")),
    "MUX2": (["A", "B", "S"], "Y", _inv("S", "sn") + "\n" + _inv("A", "an") + "\n" + _inv("B", "bn") + "\n" + _tg("an", "m", "sn", "S", "t1") + "\n" + _tg("bn", "m", "S", "sn", "t2") + "\n" + _inv("m", "Y", 2)),
}
SPICE["DFF"] = (["D", "CK"], "Q", "\n".join([
    _inv("CK", "cn"), _inv("cn", "cp"),                          # local clocks
    _inv("D", "dn"), _tg("dn", "m", "cn", "cp", "t1"),           # master: open while the clock is low
    _inv("m", "mq"), _inv("mq", "mf"), _tg("mf", "m", "cp", "cn", "t2"),
    _tg("mq", "s", "cp", "cn", "t3"),                            # slave: open while the clock is high
    _inv("s", "sq"), _inv("sq", "sf"), _tg("sf", "s", "cn", "cp", "t4"),
    _inv("sq", "Q", 2)]))
SPICE["DFFR"] = (["D", "CK", "RN"], "Q", "\n".join([
    _inv("CK", "cn"), _inv("cn", "cp"), _inv("D", "dn"), _tg("dn", "m", "cn", "cp", "t1"),
    _inv("RN", "rp"), _stage("mq", (P, "m", "rp"), (S, "m", "rp"), ""), _inv("mq", "mf"), _tg("mf", "m", "cp", "cn", "t2"),
    _tg("mq", "s", "cp", "cn", "t3"), _inv("s", "sq"), _stage("sf", (P, "sq", "rp"), (S, "sq", "rp"), ""), _tg("sf", "s", "cn", "cp", "t4"),
    _inv("sq", "Q", 2)]))
SPICE["DFFS"] = (["D", "CK", "SN"], "Q", "\n".join([
    _inv("CK", "cn"), _inv("cn", "cp"), _inv("D", "dn"), _tg("dn", "m", "cn", "cp", "t1"),
    _stage("mq", (S, "m", "SN"), (P, "m", "SN"), ""), _inv("mq", "mf"), _tg("mf", "m", "cp", "cn", "t2"),
    _tg("mq", "s", "cp", "cn", "t3"), _inv("s", "sq"), _stage("sf", (S, "sq", "SN"), (P, "sq", "SN"), ""), _tg("sf", "s", "cn", "cp", "t4"),
    _inv("sq", "Q", 2)]))

FUNC = {
    "INV": lambda a: 1 - a, "INVX4": lambda a: 1 - a, "BUF": lambda a: a, "CLKBUF": lambda a: a,
    "NAND2": lambda a, b: 1 - (a & b), "NAND3": lambda a, b, c: 1 - (a & b & c), "NOR2": lambda a, b: 1 - (a | b), "NOR3": lambda a, b, c: 1 - (a | b | c),
    "AND2": lambda a, b: a & b, "OR2": lambda a, b: a | b, "AOI21": lambda a, b, c: 1 - (a & b | c), "OAI21": lambda a, b, c: 1 - ((a | b) & c),
    "XOR2": lambda a, b: a ^ b, "XNOR2": lambda a, b: 1 - (a ^ b), "MUX2": lambda a, b, s: b if s else a,
}


def subckt(cell):
    pins, out, body = SPICE[cell]
    return f".subckt {cell} {' '.join(pins)} {out} vdd\n{body}\n.ends\n"


def transistors(cell):
    return sum(ln.startswith("M") for ln in SPICE[cell][2].split("\n"))


def width(cell):
    """Sites of 0.5 um: about one for each pair of transistors, and one for the space between cells."""
    return max(2, (transistors(cell) + 1) // 2 + 1 + {"INVX4": 2, "BUF": 1, "CLKBUF": 4}.get(cell, 0))
