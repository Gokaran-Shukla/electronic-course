---
title: "CMOS Gates: Delay, Power, Size"
part: Part IV · Digital
focus: ★★★ Essential
time: 8 h
summary: Two transistors make a NOT, four make a NAND, and with NANDs you can build everything. How to draw any gate; why logic levels heal themselves; delay as an RC circuit; logical effort, the art of estimating the fastest circuit on the back of an envelope; the three kinds of power. Project - design your own cell, characterise it like a chip factory does, and check the estimate.
---

Now the direction changes. In analog circuits every millivolt counted. From here on there are only two values: low and high, 0 and 1. This gives up information, and wins the most valuable thing of all: *errors don't accumulate*.

## 19.1 The inverter

NMOS at the bottom (to ground), PMOS at the top (to the supply $V_{DD}$), gates together, drains together.

- Input high: NMOS on, PMOS off. Output low.
- Input low: NMOS off, PMOS on. Output high.

In both states one of the two is off: *no static current*. That's **CMOS** (complementary MOS), and it's the reason why there are computers with billions of transistors.

:::widget schematic CMOS inverter
:::

**Healing.** In the middle of the transfer curve the gain is large (−20), at the ends nearly 0. An input of 0.15 V instead of 0 still gives an output of exactly $V_{DD}$. Disturbances disappear at each stage. How much is allowed is called the **noise margin**; usually about 40 % of the supply voltage.

## 19.2 Every gate by one rule

- **Below**: a network of NMOS transistors that conducts when the output should be 0. *Series = AND, parallel = OR.*
- **Above**: the dual network of PMOS: series and parallel swapped.

So each single-stage gate **inverts**. NAND: below two in series, above two parallel. NOR: the other way round. For $Y = \overline{AB+C}$ (AOI21): below ($A$ in series with $B$) parallel to $C$; six transistors. The same with AND and OR gates would need 10 or more.

AND doesn't exist directly: it's NAND + inverter. *NAND is cheaper than AND.*

**Sizes.** PMOS transistors are weaker (slower holes): make them 2 to 3 times wider. $n$ transistors in series: each $n$ times wider, so that the total resistance remains. Therefore NOR gates (PMOS in series!) are unpopular.

:::exercise Conducts or not?
A network is written as nested tuples: `("s", "A", "B")` is series, `("p", …)` parallel, a string is a transistor. Write `conducts(net, on)`, where `on` is the set of inputs that switch their transistors on; `dual(net)`; and `gate(net, high)`: the output (0/1) of the CMOS gate whose lower network is `net`, with `high` as the set of inputs that are 1. Check by both networks that exactly one conducts.

```python starter
def conducts(net, on):
    if isinstance(net, str):
        return net in on
    return all(conducts(x, on) for x in net[1:])

def dual(net):
    return net

def gate(net, high):
    return 1 if conducts(net, high) else 0
```

```python solution
def conducts(net, on):
    if isinstance(net, str):
        return net in on
    f = all if net[0] == "s" else any
    return f(conducts(x, on) for x in net[1:])

def dual(net):
    if isinstance(net, str):
        return net
    return ("p" if net[0] == "s" else "s", *map(dual, net[1:]))

def names(net):
    return {net} if isinstance(net, str) else set().union(*map(names, net[1:]))

def gate(net, high):
    down = conducts(net, high)
    up = conducts(dual(net), names(net) - set(high))        # a PMOS conducts when its input is 0
    assert down != up
    return 0 if down else 1
```

```python tests
nand, nor = ("s", "A", "B"), ("p", "A", "B")
check([gate(nand, s) for s in (set(), {"A"}, {"B"}, {"A", "B"})] == [1, 1, 1, 0], "NAND")
check([gate(nor, s) for s in (set(), {"A"}, {"B"}, {"A", "B"})] == [1, 0, 0, 0], "NOR")
aoi = ("p", ("s", "A", "B"), "C")
check(all(gate(aoi, {n for n, b in zip("ABC", (a, b, c)) if b}) == 1 - ((a & b) | c) for a in (0, 1) for b in (0, 1) for c in (0, 1)), "AOI21")
check(dual(aoi) == ("s", ("p", "A", "B"), "C"), "the dual network")
```

**Line by line.** The `assert` is De Morgan's theorem in silicon: the dual network with inverted inputs is the complement. So never both conduct (short circuit) and never neither (floating output).
:::

## 19.3 Delay

The gate is a resistor $R$ that charges a capacitance $C$: $t = 0.69\,RC$ (Module 4). $C$ is made of the inputs of the next gates, the wire, and the gate's own drains. A transistor twice as wide has half $R$, but twice the input capacitance. So making *all* gates larger brings nothing! What counts is the *ratio*.

**Logical effort** (Sutherland, Sproull, Harris). In units of $\tau$ (a few ps, a property of the process):

$$d = \underbrace{g\cdot h}_{\text{effort}}+\underbrace p_{\text{own}},\qquad h = \frac{C_{out}}{C_{in}}.$$

$g$ says how much worse the gate drives than an inverter with the same input capacitance: inverter 1, NAND2 4/3, NAND3 5/3, NOR2 5/3 (for PMOS twice as wide). $p$: 1, 2, 3, 2.

**The fastest chain.** For a path with $N$ stages:

$$F = \prod g_i\cdot\prod b_i\cdot\frac{C_{end}}{C_{start}},\qquad\boxed{\;\hat f = F^{1/N},\quad D = N\hat f+\sum p_i\;}$$

Every stage should bear the same effort $\hat f$, and the best is about **4**. So the best number of stages is $N\approx\log_4F$. A load of 1000 is best driven by five inverters, each four times as large as the one before it. One huge one would be slower, since something has to drive *it*.

:::exercise Size a path
Write `path(gs, ps, Cin, Cout, b=1)`: return (minimal delay in τ, list of the input capacitances of all stages). `b` is the total branching effort (at the end of the path, for simplicity it's assigned to the last stage). And `best_stages(F)`: the number N of inverters (p = 1) with the smallest $N F^{1/N}+N$.

```python starter
def path(gs, ps, Cin, Cout, b=1):
    n = len(gs)
    f = Cout / Cin / n
    return n * f + sum(ps), [Cin] * n

def best_stages(F):
    return 1
```

```python solution
from math import prod

def path(gs, ps, Cin, Cout, b=1):
    n = len(gs)
    f = (prod(gs) * b * Cout / Cin) ** (1 / n)
    caps, load = [], Cout * b
    for g in reversed(gs):                                  # from the end: C_in = g C_out / f
        load = g * load / f
        caps.append(load)
    return n * f + sum(ps), caps[::-1]

def best_stages(F):
    return min(range(1, 30), key=lambda n: n * F ** (1 / n) + n)
```

```python tests
d, c = path([1, 1, 1], [1, 1, 1], 1, 64)
check_close(d, 15, "three inverters, 64 times the load: 3·4 + 3")
check_close(c, [1, 4, 16], "each four times as large", tol=1e-9)
d, c = path([4 / 3, 5 / 3, 1], [2, 2, 1], 3, 60)
check_close(c[0], 3, "the first stage has the given input capacitance", tol=1e-9)
check_close(d, 3 * (20 / 9 * 20) ** (1 / 3) + 5, "NAND, NOR, inverter", tol=1e-9)
check([best_stages(f) for f in (2, 64, 1000)] == [1, 3, 5], "how many stages?")
```

**Line by line.** Calculate backwards from the load. That the first capacitance comes out right is a check of the whole calculation. This little program replaces hours of trying out transistor widths.
:::

:::quiz single
You make all the transistors of a long inverter chain twice as wide. What happens to its delay (no wires)?
- [ ] It halves
- [x] It stays practically the same
- [ ] It doubles
- [ ] It falls by a factor of four
> Half the resistance, twice the load. Only fixed loads (wires, pads) can be driven faster by larger transistors. And it needs twice the energy.
:::

## 19.4 Power

$$P = \underbrace{\alpha\,C\,V_{DD}^2\,f}_{\text{switching}}+\underbrace{V_{DD}\,I_{leak}}_{\text{leakage}}+\underbrace{\dots}_{\text{short circuit, about 10 \%}}$$

$\alpha$ is the **activity**: how often per clock does the node change from 0 to 1? Data about 0.1, the clock 1. The *square* of the voltage is the strongest lever: 0.8 instead of 1.2 V means less than half the energy, but slower gates. Hence: several slow units instead of one fast one (parallelism); clock and voltage according to load (DVFS); switch off the clock (*clock gating*) or the supply (*power gating*) of idle blocks. More in Module 31.

:::exercise Power of a chip
Write `power(C, V, f, alpha, Ileak)` and `parallel_saving(V1, V2, overhead)`: two units at half the clock and voltage V2 instead of one at V1; the capacitance is 2·(1 + overhead) times as large. Return the ratio of the new switching power to the old one.

```python starter
def power(C, V, f, alpha, Ileak):
    return C * V * f * alpha + Ileak

def parallel_saving(V1, V2, overhead=0.1):
    return 2 * (V2 / V1) ** 2
```

```python solution
def power(C, V, f, alpha, Ileak):
    return alpha * C * V ** 2 * f + V * Ileak

def parallel_saving(V1, V2, overhead=0.1):
    return 2 * (1 + overhead) * 0.5 * (V2 / V1) ** 2
```

```python tests
check_close(power(100e-9, 1.0, 3e9, 0.1, 10), 40, "100 nF at 3 GHz: 30 W switching, 10 W leakage")
check_close(power(1e-15, 1.2, 1e9, 1, 0) * 1e6, 1.44, "one clock node of 1 fF: 1.44 µW")
check_close(parallel_saving(1.2, 0.8), 0.489, "the same work for half the energy", tol=1e-3)
```

**Line by line.** The same number of operations per second, twice the area, half the power. This one line explains why processors have had several cores since 2005, and why graphics chips with thousands of slow units are so efficient.
:::

:::quiz multi
Which statements are correct?
- [x] A single CMOS stage always inverts
- [x] In series connections the transistors are made wider
- [ ] A NOR3 is usually faster than a NAND3
- [x] Lowering the supply voltage saves energy but costs speed
> NOR3 has three slow PMOS transistors in series.
:::

## Challenge questions

1. **XOR.** Why does no simple series–parallel gate exist for $A\oplus B$ from the inputs $A$ and $B$ alone?

:::answer Answer
A single stage is *monotone falling*: a rising input can only pull the output down, never up. XOR isn't monotone: with $B = 0$ the output follows $A$, with $B = 1$ it falls with $A$. One needs the inverted inputs too, thus more stages: 10–12 transistors. That's why adders, which consist of XORs, are large (Module 22).
:::

2. **Without a clock.** What does an inverter do whose input stands at exactly half the voltage?

:::answer Answer
Both transistors conduct: a current flows from the supply to ground, and the output is in the middle too. So an *open* input is dangerous: it drifts, picks up hum, and the gate heats up or oscillates. Rule: every unused CMOS input must be connected to 0 or 1.
:::

## Plan your project: characterise a cell

The course's library "tiny130" (1.2 V, 0.13 µm) contains NAND2 as a transistor netlist. Do what a factory does for each cell: measure the delay for several loads and determine $\tau$, $g$ and $p$. Then build an AOI21 yourself, and predict its delay before you simulate.

**What to build.** (1) Measure: input edge through a real inverter, output with load. (2) A straight line through the points: slope = effort, intercept = own delay. (3) $\tau$ from the inverter. (4) Your own cell, prediction and measurement.

**Milestones.** Prediction within 25 %.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, cross
from tinycells import MODELS, SPICE, VDD, subckt

def delay(cell, pin, side, Cload, net=None):
    """Mean of the rising and falling delay from `pin` to Y with a load in fF. `side` gives the other inputs (0 or 1)."""
    if net is None:
        pins, block = SPICE[cell][0], subckt(cell)
    else:
        pins, block = net[0], f".subckt {cell} {' '.join(net[0])} Y vdd\n{net[1]}\n.ends"
    con = " ".join("in" if p == pin else ("vdd" if side.get(p, 0) else "0") for p in pins)
    c = Circuit(f"""{MODELS}
{subckt('INV')}
{block if cell != 'INV' else ''}
VDD vdd 0 {VDD}
VIN s 0 pulse(0 {VDD} 0.1n 20p 20p 1.2n 5n)
X0 s in vdd INV
CP in 0 4f
X1 {con} y vdd {cell}
CL y 0 {Cload}f""")
    r = c.tran(2.6e-9, 2e-12)
    a, y, h = r["in"], r["y"], VDD / 2
    first = cross(r.t, y, h, "rise", 1) - cross(r.t, a, h, "fall", 1)
    second = cross(r.t, y, h, "fall", 1) - cross(r.t, a, h, "rise", 1)
    return 1e12 * (first + second) / 2

COX, OV = 11.5, 0.6                                         # fF per um², overlap on both sides in fF per um
cap = lambda widths: sum(w * 0.13 * COX + w * OV for w in widths)
loads = np.array([2.0, 6.0, 12.0])

def fit(name, pin, side, widths, net=None):
    d = np.array([delay(name, pin, side, c, net) for c in loads])
    slope, own = np.polyfit(loads, d, 1)
    return slope * cap(widths), own, d

tau, pinv, d = fit("INV", "A", {}, [0.4, 0.9])
print(f"INV  : input {cap([0.4, 0.9]):.2f} fF, delays {np.round(d, 1)} ps -> tau = {tau:.1f} ps, own delay {pinv / tau:.2f} tau")
s, own, d = fit("NAND2", "A", {"B": 1}, [0.8, 0.9])
print(f"NAND2: input {cap([0.8, 0.9]):.2f} fF, delays {np.round(d, 1)} ps -> g = {s / tau:.2f}, p = {own / tau:.2f} tau")

g = (0.8 + 1.8) / (0.4 + 0.9)                               # same drive strength, larger input: that's the logical effort
p = pinv / tau * (0.8 + 0.4 + 1.8) / (0.4 + 0.9)            # own delay in proportion to the drains at the output
print(f"AOI21 predicted: g = {g:.2f}, p = {p:.2f}; at 6 fF {tau * (g * 6 / cap([0.8, 1.8]) + p):.1f} ps")

mos = lambda n, d, g_, s_, kind, w: f"M{n} {d} {g_} {s_} {'0 n1' if kind == 'n' else 'vdd p1'} w={w}u l=0.13u ad={0.3 * w}p as={0.3 * w}p"
aoi = (["A", "B", "C"], "\n".join([
    mos(1, "Y", "A", "m", "n", 0.8), mos(2, "m", "B", "0", "n", 0.8), mos(3, "Y", "C", "0", "n", 0.4),
    mos(4, "k", "A", "vdd", "p", 1.8), mos(5, "k", "B", "vdd", "p", 1.8), mos(6, "Y", "C", "k", "p", 1.8)]))
s, own, d = fit("MYAOI", "A", {"B": 1}, [0.8, 1.8], aoi)
print(f"AOI21 measured : g = {s / tau:.2f}, p = {own / tau:.2f}; at 6 fF {d[1]:.1f} ps")
```

**The inverter `X0`** in front makes a realistic input edge. An ideal source would give delays that never occur in a chip.

**`fit`**: slope times input capacitance is $g\tau$, the intercept $p\tau$. With these two numbers per input a cell is described for the timing analysis (Module 29). Real libraries use tables over load *and* input slope.

**The prediction** needs no simulation: the AOI has the same drive strength as the inverter by its sizes, so the effort is simply the ratio of the input capacitances.

**Reading the results.** NAND2 is close to the theoretical value. The AOI comes out within ten per cent of the prediction. The rest comes from the inner nodes and from the currents of short channels. An accuracy of 20 % is enough to choose between ten variants in a minute, and then to simulate only the best one.
:::
