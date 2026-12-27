---
title: "Timing Closure and the Clock"
part: Part V · The Chip
focus: ★★★ Essential
time: 7 h
summary: Will the chip run at the promised speed, everywhere, in winter and in summer, and with slow transistors too? Static timing analysis, which checks all the paths without a single simulation; slack; corners and variation; the clock tree, the largest and most delicate net; crossing between clocks; and the last repairs. Project - analyse a small chip, then simulate it with all its transistors and find out at which clock rate it really breaks.
---

A processor has billions of paths from flip-flop to flip-flop. *Each one* must be fast enough, *each one* slow enough for hold. Simulating them all is impossible. But one can *calculate* all of them at once.

## 29.1 Static timing analysis

Each cell has a delay that depends on its load (Module 19): $d = d_0+R\,C_{load}$. (In reality a table over load and input slope.) Go through the gates from the inputs to the outputs, and calculate for each net the latest **arrival time**:

$$AT(\text{out}) = \max_i\left(AT(\text{in}_i)+d_i\right).$$

From the back to the front the **required time**: $RAT(\text{in}) = \min(RAT(\text{out})-d)$. The difference is the **slack**:

$$\boxed{\;\text{slack} = RAT-AT\;}\quad\geq0\text{ everywhere: the chip meets its timing.}$$

One pass over the graph, *linear* in the number of gates, checks all paths, although their number is exponential. That's the whole secret. "Static" means: without input values.

**The price**: it also counts paths that can never be used (**false paths**). They must be excluded by hand, just as paths that may take several clocks (**multicycle**).

:::exercise Arrival, required, slack
`gates` is a list of (out, [inputs], delay) in an order in which inputs come before outputs. `arrive` gives the times of the primary inputs, `need` those of the outputs. Write `sta(gates, arrive, need)`: return (AT, RAT) as dicts for all nets; and `critical(gates, AT, out)`: the list of nets of the slowest path that ends at `out`.

```python starter
def sta(gates, arrive, need):
    AT = dict(arrive)
    for out, ins, d in gates:
        AT[out] = sum(AT[i] for i in ins) + d
    return AT, dict(need)

def critical(gates, AT, out):
    return [out]
```

```python solution
def sta(gates, arrive, need):
    AT = dict(arrive)
    for out, ins, d in gates:
        AT[out] = max(AT[i] for i in ins) + d
    RAT = {n: float("inf") for n in AT}
    RAT.update(need)
    for out, ins, d in reversed(gates):
        for i in ins:
            RAT[i] = min(RAT[i], RAT[out] - d)
    return AT, RAT

def critical(gates, AT, out):
    of = {g[0]: g for g in gates}
    path = [out]
    while path[-1] in of:
        path.append(max(of[path[-1]][1], key=AT.get))
    return path[::-1]
```

```python tests
G = [("x", ["a", "b"], 3), ("y", ["b", "c"], 2), ("z", ["x", "y"], 4), ("w", ["y"], 1)]
AT, RAT = sta(G, {"a": 0, "b": 1, "c": 5}, {"z": 12, "w": 12})
check(AT == {"a": 0, "b": 1, "c": 5, "x": 4, "y": 7, "z": 11, "w": 8}, "arrival times")
check(RAT["c"] == 6 and RAT["a"] == 5 and RAT["y"] == 8, "required times")
check(critical(G, AT, "z") == ["c", "y", "z"], "the critical path")
slack = {n: RAT[n] - AT[n] for n in AT}
check(min(slack.values()) == 1 and all(slack[n] == 1 for n in ["c", "y", "z"]), "all nets on the critical path have the same, smallest slack")
```

**Line by line.** Forwards the maximum, backwards the minimum. The last test is a useful fact: following the smallest slack leads along the critical path. The tools colour the chip by slack, and one sees at once where it hurts.
:::

## 29.2 Not one chip, but all of them

No two transistors are alike, the voltage varies, the temperature too. So one checks at **corners** (PVT: process, voltage, temperature):

- **Setup** at the *slow* corner: slow transistors, low voltage.
- **Hold** at the *fast* corner: fast transistors, high voltage, cold.

Within *one* chip too, neighbouring paths differ. So one assumes a few per cent of additional pessimism: launching path late, capturing clock early (**OCV**), or calculates with standard deviations. Today a chip is analysed in 50 to 200 combinations.

:::quiz single
Before delivery you find a hold violation of 10 ps. What do you do?
- [ ] Lower the clock rate by 1 %
- [x] Insert a delay cell into the short path
- [ ] Nothing, 10 ps is within the tolerance
- [ ] Make the flip-flop faster
> Hold doesn't depend on the clock rate. A chip with this fault is useless, however slowly it runs.
:::

## 29.3 The clock tree

The clock goes to *all* flip-flops: tens of thousands to millions. It switches in every cycle and takes 30–50 % of the power. One can't drive so many loads with one gate, so there is a **tree** of buffers. The aims:

- **Skew** small: all leaves at the same time. Same number of stages, equal wire lengths (**H-tree**), equal loads.
- **Insertion delay** short, since variation grows with it.
- Steep edges.

*Useful skew*: if a path is a little too slow, let the clock of the receiving flip-flop come later on purpose. This borrows time from the following path.

**Clock gating**: an AND in the clock switches off idle blocks. But the enable signal must not change while the clock is high (glitch!), hence a special cell with a latch.

:::exercise Skew and useful skew
A pipeline of flip-flops 0 … n in a chain, with logic delays `d[k]` between k and k+1. The clock arrives at flip-flop k at the time `s[k]`. Write `period(d, s, tcq, tsu)`: the smallest possible period, and `best_period(d, tcq, tsu)`: the smallest period if the skews of the *inner* flip-flops may be chosen freely, with s[0] = s[n] = 0.

```python starter
def period(d, s, tcq, tsu):
    return max(d) + tcq + tsu

def best_period(d, tcq, tsu):
    return max(d) + tcq + tsu
```

```python solution
def period(d, s, tcq, tsu):
    return max(tcq + d[k] + tsu + s[k] - s[k + 1] for k in range(len(d)))

def best_period(d, tcq, tsu):
    return sum(d) / len(d) + tcq + tsu
```

```python tests
check(period([300, 500, 400], [0, 0, 0, 0], 60, 40) == 600, "without skew the slowest stage counts")
check(period([300, 500, 400], [0, 0, 100, 0], 60, 40) == 600, "wrongly chosen")
b = best_period([300, 500, 400], 60, 40)
check(b == 500, "at best the mean")
s = [0]
for k, d in enumerate([300, 500]):
    s.append(s[-1] + 60 + d + 40 - b)
check(period([300, 500, 400], s + [0], 60, 40) == b, f"reached with the skews {s}")
```

**Line by line.** Setup for stage k: $s_k+t_{cq}+d_k+t_{su}\leq T+s_{k+1}$. Summed over all stages, the inner skews cancel: $T\geq$ mean. More isn't possible, and the last test shows that it's reachable. (Hold sets limits to this in reality.)
:::

## 29.4 Closing

The end of a project is a loop: analyse → repair → route again → analyse. The tools: larger cells, cells with a **lower threshold** (faster, but leaking 10 times as much; only on critical paths), buffers in long wires, moving cells, delay cells for hold. A long wire is best divided into pieces with **repeaters**: without them the delay grows with the *square* of the length, with them linearly.

At the end, tools with finer models have to agree (**signoff**): timing, power, DRC, LVS. Then comes the **tape-out**: the GDS file goes to the factory. The name comes from the magnetic tapes on which it used to be sent.

:::quiz multi
Which statements are correct?
- [x] Static timing analysis needs no input patterns
- [x] Hold is checked at the fast corner
- [ ] The clock network needs little power, since it's only wire
- [x] Transistors with a low threshold are faster and leak more
> A third to a half of the power goes into the clock.
:::

## Challenge questions

1. **The best repeater.** A wire of length $l$ with $r$ ohms and $c$ farads per metre is divided into $n$ pieces with a gate (delay $t_g$) each. How large is $n$?

:::answer Answer
Delay: $n\,t_g+n\cdot0.38\,r c\,(l/n)^2 = nt_g+0.38\,rcl^2/n$. The minimum is at $n = l\sqrt{0.38\,rc/t_g}$: gates and wires contribute equally (as with the losses in Module 17). The delay per millimetre is then a constant of the process, typically 50–100 ps/mm: a signal needs many cycles to cross a large processor at 4 GHz. That's why cores are kept small, and why communication networks on chips are built like the internet, with routers.
:::

2. **Two clocks.** Why can't static timing analysis check a path between two unrelated clocks, and what do you do?

:::answer Answer
Their edges take on every phase relation, also the worst one: slack 0 is impossible to guarantee. So one declares these paths as asynchronous (excluded), and has to guarantee by construction that nothing goes wrong: synchronisers, Gray-coded counters, FIFOs with two clocks (Module 21). A separate program (**CDC check**) looks for crossings without a synchroniser. Forgotten crossings are among the most frequent reasons for chips that "sometimes" fail.
:::

## Plan your project: when does it break?

Build a 3-bit counter as a chip with *tinychip*. The timing analysis promises a highest clock rate. Take the complete transistor netlist with all wire capacitances, and simulate it with *tinyspice*: does it count? At which clock rate does it stop counting correctly?

**What to build.** (1) The chip and its timing report. (2) The transistor netlist (120 transistors) with a clock and a reset. (3) A judgement: read the outputs before each edge. (4) Several clock rates.

**Milestones.** The chip works up to the predicted rate, with some reserve, and not much more. (In the browser this needs one to three minutes.)

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinychip import Chip
from tinyspice import Circuit

chip = Chip("""
module cnt(input clk, input rst_n, output reg [2:0] q);
  always @(posedge clk) if (!rst_n) q <= 0; else q <= q + 1;
endmodule""", period=1.0).build()
print(chip.report())
netlist = chip.spice()

def count(period_ps, cycles=9):
    T = period_ps * 1e-12
    c = Circuit(netlist + f"""
VDD vdd 0 1.2
VC clk 0 pulse(0 1.2 {T / 2} 20p 20p {T / 2 - 20e-12} {T})
VR rst_n 0 pulse(0 1.2 {2.2 * T} 20p 20p 1u 2u)
""")
    r = c.tran((cycles + 2.45) * T, 5e-12, uic=True)
    values = []
    for k in range(3, cycles + 3):                          # just before edge k
        bits = [np.interp((k + 0.45) * T, r.t, r[f"q_{b}"]) for b in (2, 1, 0)]
        if any(0.3 < b < 0.9 for b in bits):
            values.append("?")
        else:
            values.append(sum((b > 0.6) << s for b, s in zip(bits, (2, 1, 0))))
    return values

print(f"\nstatic analysis: highest clock rate {chip.fmax:.0f} MHz, i.e. {1e6 / chip.fmax:.0f} ps")
for p in (1000, 500, 400, 300, 240):
    v = count(p)
    good = "?" not in v and all((b - a) % 8 == 1 for a, b in zip(v, v[1:]))
    print(f"period {p:4d} ps ({1e6 / p:4.0f} MHz): {' '.join(map(str, v))}  {'counts correctly' if good else 'FAILS'}")
```

**`chip.spice()`** gives every cell as a subcircuit with its transistors, plus one capacitor per net from the *routed* wire length.

**`uic=True`**: no operating point is sought. A circuit with flip-flops has many of them. One simply switches on with everything at 0 V, and lets the reset do its work, as in reality.

**The outputs are read** shortly before the next edge. Values between 0.3 and 0.9 V count as undecided.

**Reading the results.** At the predicted rate the chip counts correctly. It still does so somewhat above it, since the analysis adds up the worst case of everything: the slowest edge in each cell, and the setup time with reserve. Then comes a point at which it breaks: the highest bit, whose path is the longest, gets the wrong value first. So you've just seen what a timing analysis is worth: it took milliseconds and was right, on the safe side. The transistor simulation took thousands of times longer, for 10 cells.
:::
