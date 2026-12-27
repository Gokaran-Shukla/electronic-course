---
title: "Synthesis: From Verilog to Gates"
part: Part V · The Chip
focus: ★★★ Essential
time: 7 h
summary: How a program turns "a + b" into NAND gates. Elaboration; the and-inverter graph, the simplest possible form of any logic; finding duplicates; choosing library cells by dynamic programming; timing-driven optimisation; proving that nothing got lost. Project - your own synthesiser for expressions, with an equivalence proof.
---

In 1980 engineers drew gates by hand, some ten a day. Then synthesis came, and with it a jump in productivity by a factor of a hundred. You write *what* should happen, and the program finds the gates. It's worth knowing how, because then you know what it can't do for you.

## 27.1 Four steps

1. **Elaboration.** Read the source, resolve parameters and `generate`, find the registers (`posedge`), and turn each expression into logic: `+` into an adder, `if` into a multiplexer.
2. **Technology-independent optimisation**: simplify, share common parts, remove constants and unused things.
3. **Mapping** onto the cells of the library.
4. **Optimisation for time, area and power** with real numbers of the cells.

**Constraints** are as important as the Verilog: clock period, when the inputs arrive, how large the loads are. Without them the program optimises blindly.

## 27.2 The and-inverter graph

*Each* logic function can be made from two-input ANDs and inverters. So modern programs store everything as an **AIG**: nodes are ANDs, edges may carry an inversion mark. OR is $\overline{\bar a\,\bar b}$.

The trick is **structural hashing**: before creating a node, look in a table whether an AND with the same two inputs exists already. If yes, use it. So duplicates never arise. At the same time one applies the simple rules: $a\cdot0 = 0$, $a\cdot1 = a$, $a\cdot a = a$, $a\cdot\bar a = 0$.

:::exercise An AIG
Literals are integers: node number times 2, plus 1 if inverted. Node 0 is constant 0: literal 0 is false, 1 is true. Write `AIG.and_(a, b)` with the four rules, sorted inputs and a table; `not_`, `or_` and `xor` on top of it.

```python starter
class AIG:
    def __init__(self, n_inputs):
        self.nodes = [None] * (n_inputs + 1)
        self.table = {}
    def input(self, k):
        return 2 * (k + 1)
    def not_(self, a):
        return a ^ 1
    def and_(self, a, b):
        self.nodes.append((a, b))
        return 2 * (len(self.nodes) - 1)
    def or_(self, a, b):
        return self.not_(self.and_(self.not_(a), self.not_(b)))
    def xor(self, a, b):
        return self.or_(self.and_(a, self.not_(b)), self.and_(self.not_(a), b))
```

```python solution
class AIG:
    def __init__(self, n_inputs):
        self.nodes = [None] * (n_inputs + 1)
        self.table = {}
    def input(self, k):
        return 2 * (k + 1)
    def not_(self, a):
        return a ^ 1
    def and_(self, a, b):
        a, b = min(a, b), max(a, b)
        if a == 0 or a == b ^ 1:
            return 0
        if a == 1 or a == b:
            return b
        if (a, b) not in self.table:
            self.nodes.append((a, b))
            self.table[a, b] = 2 * (len(self.nodes) - 1)
        return self.table[a, b]
    def or_(self, a, b):
        return self.not_(self.and_(self.not_(a), self.not_(b)))
    def xor(self, a, b):
        return self.or_(self.and_(a, self.not_(b)), self.and_(self.not_(a), b))
```

```python tests
g = AIG(2); a, b = g.input(0), g.input(1)
check(g.and_(a, 0) == 0 and g.and_(1, b) == b and g.and_(a, a) == a and g.and_(a, a ^ 1) == 0, "the simple rules")
check(len(g.nodes) == 3, "no node was necessary for them")
x = g.xor(a, b)
n = len(g.nodes)
check(n == 6, "XOR: three ANDs")
check(g.xor(b, a) == x and len(g.nodes) == n, "the same function with swapped inputs: nothing new")
def value(g, l, inp):
    k = l >> 1
    v = 0 if k == 0 else inp[k - 1] if g.nodes[k] is None else value(g, g.nodes[k][0], inp) & value(g, g.nodes[k][1], inp)
    return v ^ (l & 1)
check(all(value(g, x, (p, q)) == p ^ q for p in (0, 1) for q in (0, 1)), "and it is XOR")
```

**Line by line.** By sorting, `a & b` and `b & a` get the same key. The inversion sits in the lowest bit, so NOT costs nothing (`^ 1`). The mapping has to take care later that inverters are needed for real.
:::

*tinychip* works exactly like this; in its log you read "AND, XOR, MUX nodes" (it keeps XOR and multiplexers as nodes of their own, since the library has cells for them).

## 27.3 Mapping

The library offers NAND2, AOI21, XOR2, … each with area and delay. Which cells cover the graph best? For a **tree** this can be solved exactly by **dynamic programming**: go from the inputs to the root; at each node, try each cell that fits there; its cost is its area plus the best costs of its inputs, which are already known. Keep the cheapest.

For graphs with shared parts one works with **cuts**: for each node a list of small sets of nodes ($\leq4$) that determine it completely, compared with a table of all library functions.

:::quiz single
Why is a chain of AND2 cells usually worse than NAND2 and NOR2 alternating?
- [x] An AND2 consists of a NAND2 and an inverter: more area and more delay
- [ ] AND2 needs more current when idle
- [ ] NAND2 gives a better 1
- [ ] There's no difference
> De Morgan makes the inversions disappear in pairs.
:::

:::exercise Cover a tree
A tree in which every node is `("nand", x, y)`, `("inv", x)` or a string (input). Patterns: INV area 2, NAND2 area 3, AND2 = inv(nand) area 4, OR2 = nand(inv, inv) area 4, NAND3 = nand(inv(nand(x, y)), z) area 4. Write `cost(t)`: the smallest area.

```python starter
def cost(t):
    if isinstance(t, str):
        return 0
    if t[0] == "inv":
        return 2 + cost(t[1])
    return 3 + cost(t[1]) + cost(t[2])
```

```python solution
from functools import lru_cache

@lru_cache(None)
def cost(t):
    if isinstance(t, str):
        return 0
    if t[0] == "inv":
        best = 2 + cost(t[1])
        if t[1][0] == "nand" and not isinstance(t[1], str):
            best = min(best, 4 + cost(t[1][1]) + cost(t[1][2]))                   # AND2
        return best
    x, y = t[1], t[2]
    best = 3 + cost(x) + cost(y)
    is_inv = lambda q: not isinstance(q, str) and q[0] == "inv"
    if is_inv(x) and is_inv(y):
        best = min(best, 4 + cost(x[1]) + cost(y[1]))                             # OR2
    for p, q in ((x, y), (y, x)):
        if is_inv(p) and not isinstance(p[1], str) and p[1][0] == "nand":
            best = min(best, 4 + cost(p[1][1]) + cost(p[1][2]) + cost(q))         # NAND3
    return best
```

```python tests
N, I = lambda a, b: ("nand", a, b), lambda a: ("inv", a)
check(cost(I("a")) == 2 and cost(N("a", "b")) == 3, "single cells")
check(cost(I(N("a", "b"))) == 4, "AND2 is cheaper than NAND2 + INV")
check(cost(N(I("a"), I("b"))) == 4, "OR2")
t = N(I(N("a", "b")), "c")
check(cost(t) == 4, "NAND3")
big = N(I(N(I(N("a", "b")), "c")), I(N("d", "e")))
check(cost(big) == 10, f"a larger tree: {cost(big)}")
```

**Line by line.** `lru_cache` remembers the best cost of each subtree: that's the "dynamic" part. A *greedy* choice (always the largest cell that fits) can go wrong, because it may destroy a good pattern below it.
:::

## 27.4 Time

After mapping, the path with the least slack is improved: **larger cells** on the path, smaller loads (buffers), **restructuring** (move late signals closer to the output), a faster kind of adder, **retiming** (shift registers across logic). Then the next path is the slowest. In the end many paths are equally slow, and the area rises steeply. It pays to ask for 10 % less speed.

What synthesis *won't* do: change your architecture. If the algorithm needs 64 multiplications in one clock, no program will help. That's your job.

## 27.5 Proving equality

Is the gate netlist really the same as the Verilog? Trying all inputs is impossible for more than about 25 of them. **Equivalence checking** is a proof: build a **miter** (XOR of both outputs) and let a program show that it can never be 1: with **BDDs** (a normal form for Boolean functions) or a **SAT solver**. Since registers correspond one to one, it's enough to compare the logic between them.

:::quiz multi
Which statements are correct?
- [x] In an AIG, NOT is free, because it's only a mark on an edge
- [x] Without a given clock period, the synthesis program doesn't know what to optimise
- [ ] Synthesis finds the best circuit in any case
- [x] Equivalence can be proved without trying all inputs
> The optimum can't be found in reasonable time; the methods are good approximations.
:::

## Challenge questions

1. **Don't write that.** What becomes of `assign y = a / b;` with 32 bits?

:::answer Answer
A combinational divider: 32 subtractors in a row, each 32 bits wide, with a delay of over a thousand gates. The tool obeys silently, and the clock falls to some 10 MHz. Better: a state machine with one subtraction per clock, or a shift if `b` is a power of two. Always look at the area and timing report after each new line of consequence.
:::

2. **The secret of `case`.** Why does `casez` with overlapping patterns create slower hardware than a one-hot selection?

:::answer Answer
Overlapping patterns have a *priority*: the second is valid only if the first doesn't fit, and so on. This gives a chain. If you know that the cases exclude each other (one-hot), an AND–OR structure without a chain is enough: `y = {8{s0}} & a | {8{s1}} & b | …`. Some languages allow you to promise this (`unique case`). If you promise it wrongly, simulation and chip behave differently: dangerous.
:::

## Plan your project: a synthesiser

Write a program that reads a Boolean expression, builds an AIG, maps it to INV, NAND2, NOR2, AOI21 and OAI21, and *proves* that the result is equal. Test it on the carry of an adder with several bits, and compare with the course's tool.

**What to build.** (1) Parser (use Python's `ast`). (2) AIG. (3) Mapping with two costs per node: for the value and for its inverse. (4) Proof by truth tables stored in large integers. (5) Comparison.

**Milestones.** The proof with $2^9$ cases in a single operation.

:::answer Full solution with line-by-line explanation
```python
import ast
from tinychip import Chip
from tinycells import width

AREA = {k: width(k) for k in ("INV", "NAND2", "NOR2", "AOI21", "OAI21")}

class AIG:
    def __init__(self):
        self.nodes, self.table, self.names = [None], {}, {}
    def input(self, n):
        if n not in self.names:
            self.nodes.append(n)
            self.names[n] = 2 * (len(self.nodes) - 1)
        return self.names[n]
    def and_(self, a, b):
        a, b = min(a, b), max(a, b)
        if a == 0 or a == b ^ 1: return 0
        if a == 1 or a == b: return b
        if (a, b) not in self.table:
            self.nodes.append((a, b))
            self.table[a, b] = 2 * (len(self.nodes) - 1)
        return self.table[a, b]
    def build(self, t):
        if isinstance(t, ast.Name): return self.input(t.id)
        if isinstance(t, ast.UnaryOp): return self.build(t.operand) ^ 1
        a, b = self.build(t.left), self.build(t.right)
        if isinstance(t.op, ast.BitAnd): return self.and_(a, b)
        if isinstance(t.op, ast.BitOr): return self.and_(a ^ 1, b ^ 1) ^ 1
        return self.and_(self.and_(a, b ^ 1) ^ 1, self.and_(a ^ 1, b) ^ 1) ^ 1

def synthesize(text):
    g = AIG()
    root = g.build(ast.parse(text, mode="eval").body)
    uses = [0] * len(g.nodes)
    for n in g.nodes:
        if isinstance(n, tuple):
            for l in n: uses[l >> 1] += 1
    best = {}                                               # literal -> (cost, cell, inputs)
    inner = lambda l: g.nodes[l >> 1] if isinstance(g.nodes[l >> 1], tuple) and uses[l >> 1] == 1 else None
    cost = lambda ls: sum(best[l][0] / max(1, uses[l >> 1]) for l in ls)      # shared parts are paid for only once
    for k, n in enumerate(g.nodes):
        if n is None: continue
        pos, neg = [], []
        if isinstance(n, str):
            pos.append((0, "wire", (n,)))
        else:
            a, b = n
            neg.append((AREA["NAND2"] + cost((a, b)), "NAND2", (a, b)))
            pos.append((AREA["NOR2"] + cost((a ^ 1, b ^ 1)), "NOR2", (a ^ 1, b ^ 1)))
            for x, y in ((a, b), (b, a)):
                if x & 1 and inner(x):                      # n = not(p q) and y: AOI21 with (p, q, not y)
                    p, q = inner(x)
                    pos.append((AREA["AOI21"] + cost((p, q, y ^ 1)), "AOI21", (p, q, y ^ 1)))
                    neg.append((AREA["OAI21"] + cost((p ^ 1, q ^ 1, y)), "OAI21", (p ^ 1, q ^ 1, y)))
        p, q = min(pos, default=(1e9,)), min(neg, default=(1e9,))
        if q[0] + AREA["INV"] < p[0]: p = (q[0] + AREA["INV"], "INV", (2 * k + 1,))
        if p[0] + AREA["INV"] < q[0]: q = (p[0] + AREA["INV"], "INV", (2 * k,))
        best[2 * k], best[2 * k + 1] = p, q
    cells, net = [], {}
    def emit(l):
        if l not in net:
            _, kind, ins = best[l]
            if kind == "wire":
                net[l] = ins[0]
            else:
                names = [emit(i) for i in ins]
                net[l] = f"w{len(cells)}"
                cells.append((kind, net[l], names))
        return net[l]
    return g, root, cells, emit(root)

FUNC = {"INV": lambda m, a: m ^ a, "NAND2": lambda m, a, b: m ^ (a & b), "NOR2": lambda m, a, b: m ^ (a | b),
        "AOI21": lambda m, a, b, c: m ^ ((a & b) | c), "OAI21": lambda m, a, b, c: m ^ ((a | b) & c)}

def prove(text, cells, out, names):
    """The truth table of a signal is one integer with 2^n bits: all cases at the same time."""
    n = len(names)
    mask = (1 << 2 ** n) - 1
    val = {}
    for i, name in enumerate(names):
        block = ((1 << 2 ** i) - 1) << 2 ** i                                    # 0…01…1 repeated
        val[name] = sum(block << k for k in range(0, 2 ** n, 2 ** (i + 1)))
    want = eval(text, {}, val) & mask
    for kind, o, ins in cells:
        val[o] = FUNC[kind](mask, *(val[i] for i in ins))
    return val[out] == want, 2 ** n

carry = "c"
for i in range(4):
    carry = f"((a{i} & b{i}) | (a{i} | b{i}) & {carry})"
for title, text in (("majority", "(a & b) | (a & c) | (b & c)"), ("XOR", "a ^ b"), ("carry of 4 bits", carry)):
    g, root, cells, out = synthesize(text)
    ok, cases = prove(text, cells, out, list(g.names))
    kinds = {k: sum(c[0] == k for c in cells) for k in AREA}
    area = sum(AREA[c[0]] for c in cells)
    ports = ", ".join("input " + n for n in g.names)
    c = Chip(f"module t({ports}, output y); assign y = {text}; endmodule")
    c.synthesize(); c.map_cells()
    ref = sum(width(k) * n for k, n in c.kinds.items())
    print(f"{title}: {len(g.table)} ANDs -> {', '.join(f'{n} {k}' for k, n in kinds.items() if n)}; width {area} (course tool: {ref}); "
          f"{'PROVED equal' if ok else 'WRONG'} in all {cases} cases")
```

**Two solutions per node**: one for the value, one for its inverse. An inverter connects them. Since most cells invert, the best solution alternates between them by itself.

**`uses`**: patterns that swallow an inner node are allowed only if nobody else needs that node. Otherwise it would have to be built twice.

**`prove`**: a signal as an integer with $2^n$ bits, one for each input combination. `&` on two such numbers calculates all 512 cases at once. For up to 20 inputs that's the simplest proof there is.

**Reading the results.** The carry chain becomes a ladder of alternating AOI and OAI cells, without a single unnecessary inverter in between. That's what a good designer would have drawn by hand. Your program needs a millisecond for it.
:::
