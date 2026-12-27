---
title: "Verification and Test"
part: Part V · The Chip
focus: ★★★ Essential
time: 7 h
summary: Two different questions. Is the design right? And is this particular piece in my hand made correctly? Coverage, assertions, constrained random tests and proofs for the first; fault models, scan chains, test patterns and self-test for the second. Project - a fault simulator and a pattern generator that finds every detectable fault in an adder.
---

In 1994 a table with five missing entries in the divider of the Pentium cost Intel 475 million dollars. Since then more engineers have been working on *checking* chips than on designing them. The ratio is about two to one.

## 30.1 Verification: is the design right?

You can't fix a chip with an update. So before the tape-out everything must be tried out that a customer will ever do.

**Coverage**: what has been tested at all?

- *Code coverage*: was each line executed, each branch taken?
- *Functional coverage*: did the interesting situations occur? "FIFO full while writing and reading at the same time."

100 % code coverage doesn't mean "no bugs". It only means "no line completely unvisited".

**Constrained random**: random, but legal and nasty inputs. Millions of them, compared with a model (Modules 21, 24, 25).

**Assertions**: sentences that must always be true, written next to the design: "never two grants at the same time", "each request is answered within 10 clocks". The simulator watches over them.

**Formal verification**: *proof* instead of trying. A program (SAT solver) looks for any input sequence that violates an assertion. Either it finds one, or it proves there's none (up to a certain length, or for ever by induction). Unbeatable for small, complicated controls; too expensive for large data paths.

:::exercise Search all states
Two processes want to use the same resource. A state is a tuple; `step(state)` gives the list of all possible following states. Write `check_always(start, step, good)`: search all reachable states (breadth-first). Return `None` if `good` holds everywhere, otherwise the shortest path (list of states) to a bad state.

```python starter
def check_always(start, step, good):
    s, path = start, [start]
    for _ in range(100):
        if not good(s):
            return path
        s = step(s)[0]
        path.append(s)
    return None
```

```python solution
from collections import deque

def check_always(start, step, good):
    prev, todo = {start: None}, deque([start])
    while todo:
        s = todo.popleft()
        if not good(s):
            path = []
            while s is not None:
                path.append(s)
                s = prev[s]
            return path[::-1]
        for t in step(s):
            if t not in prev:
                prev[t] = s
                todo.append(t)
    return None
```

```python tests
# naive lock: look whether the flag is free (state 1), then take it (state 2 = inside)
def naive(s):
    a, b, flag = s
    out = []
    for me in (0, 1):
        p = [a, b]
        f = flag
        if p[me] == 0 and not flag: p[me] = 1
        elif p[me] == 1: p[me], f = 2, 1
        elif p[me] == 2: p[me], f = 0, 0
        out.append((p[0], p[1], f))
    return out
bad = check_always((0, 0, 0), naive, lambda s: not (s[0] == s[1] == 2))
check(bad is not None and len(bad) == 5, f"the error in the fewest steps: {bad}")
def right(s):
    a, b, flag = s
    out = []
    for me in (0, 1):
        p, f = [a, b], flag
        if p[me] == 0 and not flag: p[me], f = 2, 1       # looking and taking in one step
        elif p[me] == 2: p[me], f = 0, 0
        out.append((p[0], p[1], f))
    return out
check(check_always((0, 0, 0), right, lambda s: not (s[0] == s[1] == 2)) is None, "with an atomic step: proved for all sequences")
```

**Line by line.** The starter follows a single path: here the second process never gets its turn, and the error stays hidden. Random walking might find it, but could never say "there's none". The breadth-first search visits *every* reachable state exactly once: that's a proof. Real tools do the same with sets of $10^{20}$ states, stored compactly as formulas.
:::

## 30.2 Test: is this piece good?

A verified design doesn't help if a speck of dust lies on *this* chip. Each one must be tested, in a few seconds, from the outside, through a few hundred pins.

**The fault model.** Physical flaws are infinitely varied. One replaces them by a simple picture: a line is **stuck at 0** or **stuck at 1**. A pattern **detects** a fault if the output is different with and without it. For this it must

1. **activate** the fault: set the line to the opposite value,
2. **propagate** the difference to an output: set all the side inputs so that they let it through.

**Fault coverage** = detected / all faults. Wanted: above 99 %. (Today one adds delay faults, bridges, and faults within cells.)

:::quiz single
A NAND with inputs A and B has the fault "A stuck at 1". Which pattern detects it?
- [ ] A = 1, B = 1
- [x] A = 0, B = 1
- [ ] A = 0, B = 0
- [ ] A = 1, B = 0
> A = 0 activates the fault, B = 1 lets it through: right would be 1, the faulty one gives 0.
:::

## 30.3 Scan: looking inside

With flip-flops inside, a fault may need a thousand clocks to reach an output. The solution is as simple as it's radical: put a multiplexer in front of *every* flip-flop. In test mode all of them form one long **shift register** (**scan chain**).

1. Shift in any state you want.
2. One normal clock: the logic calculates, the flip-flops catch the result.
3. Shift out and compare; at the same time shift in the next pattern.

So every flip-flop becomes an input and an output. Only the *combinational* logic between them remains to be tested, and for that a program can calculate patterns (**ATPG**). Cost: some 5–10 % of area.

**Self-test (BIST)**: a chip tests itself. An **LFSR** (shift register with XOR feedback) produces pseudo-random patterns, a second one compresses the answers into a **signature**. Used in memories and in cars, at every start.

:::exercise A pattern generator
A Fibonacci LFSR with n bits: in each step, the new bit is the XOR of the bits at the positions `taps` (counted from 1 at the *input* end; n is the last); everything is shifted by one, and the new bit enters at position 1. State as a list [bit 1, …, bit n]. Write `lfsr(state, taps)`: the next state, and `length(n, taps)`: after how many steps the state 1,0,…,0 returns.

```python starter
def lfsr(state, taps):
    new = 0
    for t in taps:
        new |= state[t - 1]
    return [new] + state[:-1]

def length(n, taps):
    return 2 ** n
```

```python solution
def lfsr(state, taps):
    new = 0
    for t in taps:
        new ^= state[t - 1]
    return [new] + state[:-1]

def length(n, taps):
    start = [1] + [0] * (n - 1)
    s, k = lfsr(start, taps), 1
    while s != start:
        s, k = lfsr(s, taps), k + 1
    return k
```

```python tests
check(lfsr([1, 0, 0, 1], [3, 4]) == [1, 1, 0, 0], "one step")
check(length(4, [3, 4]) == 15, "x⁴ + x³ + 1: all 15 states except zero")
check(length(4, [2, 4]) < 15, "with badly chosen taps the cycle is short")
check(length(16, [16, 15, 13, 4]) == 65535, "16 bits: 65 535 patterns from 16 flip-flops and three XORs")
```

**Line by line.** The longest cycle arises exactly when the taps belong to a *primitive polynomial*. The state 0…0 stays at zero for ever: therefore $2^n-1$ and not $2^n$. The same circuit is found in error correction codes, in GPS, and in the scrambling of data on cables.
:::

:::quiz multi
Which statements are correct?
- [x] Verification asks about the design, test about each single piece
- [ ] 100 % code coverage means that there are no more bugs
- [x] A scan chain makes the inside of the chip controllable and observable
- [x] Some faults can't be detected by any pattern, because the circuit contains redundant logic
> Such redundant places are superfluous gates; or they were built in on purpose against glitches (20.5).
:::

## 30.4 What gets through

If the yield is $Y$ and the fault coverage $T$, then among the chips *sold* the share

$$DL = 1-Y^{\,1-T}$$

is faulty. With $Y$ = 80 % and $T$ = 99 %: 0.22 %, i.e. 2200 per million. A car contains a thousand chips, so that would be two faulty ones per car! Cars demand below 1 per million: hence $T>99.9$ %, additional tests at heat and cold, and stress tests (*burn-in*).

## Challenge questions

1. **How long is the test?** 10 million flip-flops, 20 000 patterns, scan clock 100 MHz. How long would one chain take, and how does one get to seconds?

:::answer Answer
$2\cdot10^4\cdot10^7/10^8 = 2000$ s: impossible, since a minute of testing costs several cents. Many chains in parallel (1000 chains of 10 000 flip-flops: 2 s), but there aren't that many pins. So the patterns are **compressed**: a few pins feed a network of XORs on the chip that generates the thousand chains; it works because in each pattern only 1–2 % of the bits matter. The rest are "don't cares".
:::

2. **Scan as a back door.** What does scan mean for a chip with a secret key?

:::answer Answer
With scan one can simply shift out the content of all the flip-flops, the key included. Therefore the test mode of security chips is switched off for ever after the test (a fuse is burned), or on entering test mode everything is erased first. Attackers have indeed read keys this way. Observability and secrecy are opposites, and one must decide consciously.
:::

## Plan your project: find every fault

Take the gate netlist of a 4-bit adder with carry (from *tinychip*). Write (1) a simulator that treats many patterns at the same time as bits of integers, (2) a fault simulator for all stuck-at faults, (3) coverage over the number of random patterns, (4) a small set of patterns that finds everything.

**What to build.** All of the above; also find out whether undetectable faults exist.

**Milestones.** 100 % of the detectable faults with fewer than 20 patterns.

:::answer Full solution with line-by-line explanation
```python
import random
from tinychip import Chip
from tinycells import FUNC

chip = Chip("module add(input [3:0] a, input [3:0] b, input c, output [4:0] s); assign s = a + b + c; endmodule")
chip.synthesize(); chip.map_cells()

# order: every cell after the cells that feed it
known, order, rest = set(chip.inputs) | {"zero", "one"}, [], list(chip.cells)
while rest:
    ready = [c for c in rest if all(p in known for p in c.pins)]
    order += ready
    known |= {c.out for c in ready}
    rest = [c for c in rest if c.out not in known]

INV = {"INV": lambda m, a: m ^ a, "INVX4": lambda m, a: m ^ a, "BUF": lambda m, a: a, "CLKBUF": lambda m, a: a,
       "NAND2": lambda m, a, b: m ^ (a & b), "NAND3": lambda m, a, b, c: m ^ (a & b & c), "NOR2": lambda m, a, b: m ^ (a | b), "NOR3": lambda m, a, b, c: m ^ (a | b | c),
       "AND2": lambda m, a, b: a & b, "OR2": lambda m, a, b: a | b, "XOR2": lambda m, a, b: a ^ b, "XNOR2": lambda m, a, b: m ^ a ^ b,
       "AOI21": lambda m, a, b, c: m ^ ((a & b) | c), "OAI21": lambda m, a, b, c: m ^ ((a | b) & c), "MUX2": lambda m, a, b, s: ((m ^ s) & a) | (s & b)}
from itertools import product
for k in {c.kind for c in order}:                           # are my bit-parallel functions the ones of the library?
    n = len(next(c for c in order if c.kind == k).pins)
    assert all((INV[k](1, *v) & 1) == FUNC[k](*v) for v in product((0, 1), repeat=n)), k

def simulate(patterns, fault=None):
    """patterns: list of integers, bit i belongs to input i. Returns the outputs; bit k of each belongs to pattern k."""
    mask = (1 << len(patterns)) - 1
    val = {"zero": 0, "one": mask}
    for i, n in enumerate(chip.inputs):
        val[n] = sum(((p >> i) & 1) << k for k, p in enumerate(patterns))
        if fault and fault[0] == (None, n): val[n] = mask * fault[1]
    for c in order:
        ins = [val[p] for p in c.pins]
        if fault and fault[0][0] == c.name and fault[0][1] != "out": ins[fault[0][1]] = mask * fault[1]
        val[c.out] = INV[c.kind](mask, *ins)
        if fault and fault[0] == (c.name, "out"): val[c.out] = mask * fault[1]
    return [val[o] for o in chip.outputs]

places = [(None, n) for n in chip.inputs] + [(c.name, j) for c in order for j in [*range(len(c.pins)), "out"]]
faults = [(p, v) for p in places for v in (0, 1)]
print(f"{len(order)} cells, {len(faults)} stuck-at faults, {2 ** len(chip.inputs)} possible patterns")

def detected(patterns):
    good = simulate(patterns)
    table = {}
    for f in faults:
        diff = 0
        for g, b in zip(good, simulate(patterns, f)): diff |= g ^ b
        table[f] = diff                                     # bit k is 1 if pattern k detects the fault
    return table

everything = detected(list(range(2 ** len(chip.inputs))))
testable = {f for f, d in everything.items() if d}
print(f"undetectable by any pattern: {len(faults) - len(testable)}", [f for f in faults if f not in testable][:4])

random.seed(1)
rnd = [random.getrandbits(len(chip.inputs)) for _ in range(64)]
t = detected(rnd)
for n in (1, 2, 4, 8, 16, 32, 64):
    hit = sum(bool(d & ((1 << n) - 1)) for d in t.values())
    print(f"{n:3d} random patterns: {100 * hit / len(testable):5.1f} % of the detectable faults")

left, chosen = set(testable), []
while left:                                                 # always the pattern that finds the most of what is left
    count = [0] * 2 ** len(chip.inputs)
    for f in left:
        d = everything[f]
        while d:
            low = d & -d
            count[low.bit_length() - 1] += 1
            d ^= low
    best = max(range(len(count)), key=count.__getitem__)
    chosen.append(best)
    left -= {f for f in left if everything[f] >> best & 1}
print(f"a chosen set of {len(chosen)} patterns finds 100 %:", " ".join(f"{p:09b}" for p in chosen))
```

**Bit-parallel**: one integer per signal, one bit per pattern. All 512 patterns go through the circuit in one pass. So the fault simulation of hundreds of faults takes a moment.

**The faults** sit at every input pin of every cell and at every output. An input pin can be broken while its net is healthy for all the others.

**`everything`** is possible only because there are just 9 inputs. For real circuits a search takes its place (*D-algorithm*, SAT).

**Reading the results.** Random patterns find the bulk quickly, and then get stuck on the last per cent: typical. The chosen set is much shorter, and complete. In practice one takes both: random patterns from the chip itself, and calculated ones for the rest. The undetectable faults tell you something about the circuit: a line whose fault nobody can ever notice isn't needed. The synthesis has left a little redundancy there.
:::
