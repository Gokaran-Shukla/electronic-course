---
title: "Real Silicon: Open Tools, Shared Wafers, First Light"
part: Part V · The Chip
focus: ★★☆ Core
time: 5 h
summary: How to get from this course to a chip that lies in your hand. Open process kits and open tools; shuttles, on which hundreds of people share a wafer; what it costs and how long it takes; pads, packages and boards; and the day on which the chip comes back and has to show what it can do. Project - test two hundred chips and sort them by speed.
---

Until 2020 you could make a chip only with a contract, a secret process kit and tools for a hundred thousand dollars a year. Then a first factory published its rules. Since then students, hobbyists and small companies have been making chips with free software. You can too.

:::note This page ages
Prices, dates and providers in this field change every few months. What's said here is as of December 2026, with links. Check it before you plan.
:::

## 34.1 What you need

**An open PDK** (process kit: rules, cells, transistor models). Three can be manufactured in practice:

| PDK | Process | Special feature |
|---|---|---|
| SKY130 (SkyWater) | 130 nm, 1.8 V | the first one, most examples |
| GF180MCU (GlobalFoundries) | 180 nm, 3.3–6 V | robust, cheap |
| SG13G2 (IHP) | 130 nm with fast bipolar transistors (SiGe) | radio up to hundreds of GHz |

**Tools**, all free:

| Task | Program |
|---|---|
| Verilog simulation | Icarus Verilog, Verilator |
| synthesis | Yosys |
| floorplan to routing, timing | OpenROAD |
| the whole flow | LibreLane (the successor of OpenLane) |
| schematics and SPICE | Xschem, ngspice |
| layout, DRC, LVS | KLayout, Magic, Netgen |
| test benches in Python | cocotb |

They do exactly what you've built in Modules 24 to 33. In the log of LibreLane you'll recognise everything: *synthesis, floorplan, placement, CTS, routing, STA, DRC, LVS*.

## 34.2 Sharing a wafer

A **shuttle** (*multi-project wafer*) collects many designs on one set of masks.

- [**Tiny Tapeout**](https://tinytapeout.com/) sells *tiles* of a common chip: room for some hundred to a thousand cells, reachable through a common set of pins. You begin in the browser, and the chip comes on a finished test board. The easiest way in: some tens of euros per tile, some hundreds with the board. It works with several of the factories above.
- [**wafer.space**](https://wafer.space/) sells a whole small chip in GF180: about a thousand pieces for several thousand dollars.
- Universities get access through programmes such as Europractice (Europe) and through national programmes.

**Time**: from submission to the chip half a year to a year. Many shuttles want your design to be published. Some deliver only to certain countries, or lend the chips. Read the conditions first.

(A piece of history: the company Efabless, over which the first open shuttles ran, closed in early 2025. The community had to find new ways within months, and did.)

:::quiz single
Your Verilog from Module 33 is to become a real chip. What do you take along from this course's tool chain?
- [ ] The GDS file from the VLSI House
- [x] The Verilog and the test bench; everything after that is done again with the cells of the real process
- [ ] The netlist with the tiny130 cells
- [ ] The placement
> *tiny130* doesn't exist. That's the point of a hardware description language: the source is independent of the process.
:::

:::exercise What does my chip cost?
A shuttle sells either tiles (price per tile, `cells_per_tile` cells each, plus a fixed amount for the board), or a whole slot with 1000 pieces. Write `tiles(cells, per_tile, util)`: number of tiles needed if only the share `util` can be used. `per_piece(fixed, unit, n)`: price per piece with fixed costs and a cost per piece; and `break_even(f1, u1, f2, u2)`: from how many pieces (smallest whole number) is offer 2 (higher fixed, lower unit cost) cheaper than offer 1?

```python starter
def tiles(cells, per_tile, util):
    return cells / per_tile

def per_piece(fixed, unit, n):
    return fixed + unit

def break_even(f1, u1, f2, u2):
    return 1000
```

```python solution
import math

def tiles(cells, per_tile, util):
    return math.ceil(cells / (per_tile * util))

def per_piece(fixed, unit, n):
    return fixed / n + unit

def break_even(f1, u1, f2, u2):
    return math.floor((f2 - f1) / (u1 - u2)) + 1
```

```python tests
check(tiles(170, 1000, 0.7) == 1 and tiles(1500, 1000, 0.7) == 3, "tiny4 fits into one tile")
check_close(per_piece(7000, 5, 1000), 12, "a thousand pieces")
check(break_even(0, 40, 7000, 5) == 201, "from 201 pieces on your own chip pays")
n = break_even(50000, 3, 2000000, 0.8)
check(n > 800000, f"an own mask set in a newer process pays only from {n} pieces")
```

**Line by line.** Fixed costs spread over the pieces: the whole economy of the chip industry in one line. That's why FPGAs are used for small series, and own chips for large ones.
:::

## 34.3 Around the chip

**Pads**: metal squares of 60–80 µm at the edge, each with a driver, level shifter and **ESD protection**: diodes to both supplies, and a clamp that short-circuits the supply during a discharge. Enough supply pads: one pair for every 4 to 8 outputs that switch at the same time.

**Package**: the chip (*die*) is glued onto a carrier and connected by gold or copper wires of 25 µm (**wire bonding**), 1 nH per millimetre; or turned over and soldered with bumps (**flip chip**). For first samples it's often glued directly onto the board (*chip on board*).

**Board**: supply with measurement points, a clock, level shifters, a microcontroller that sends test patterns (Modules 35 and 37).

## 34.4 First light

The chip comes back. Before you switch it on for the first time:

1. Measure the resistance between supply and ground. Zero? Then there's a short circuit.
2. Supply with a current limit: a few mA. Increase slowly. Does the current stay near the expectation?
3. Clock very slow. Reset. Is anything moving?
4. The simplest function first: do the outputs follow the test mode? Read the ID register.
5. Only then the test patterns, faster and faster, at different voltages.

Whoever has thought *during design* about how to look inside is happy now: an ID that's always readable, a test output for internal clocks, a bypass for each risky block, scan. **Design every chip as if it were going to have a fault.** The first one often does.

:::exercise Find the highest frequency
A chip works up to an unknown clock rate. `works(f)` (MHz) runs the test and is True or False, but measuring is noisy near the limit: test each frequency three times, and accept only if all are True. Write `fmax(works, lo, hi, tol)`: binary search between lo (works) and hi (fails), until hi − lo ≤ tol; return lo.

```python starter
def fmax(works, lo, hi, tol=1.0):
    f = lo
    while works(f):
        f += tol
    return f
```

```python solution
def fmax(works, lo, hi, tol=1.0):
    while hi - lo > tol:
        mid = (lo + hi) / 2
        if all(works(mid) for _ in range(3)):
            lo = mid
        else:
            hi = mid
    return lo
```

```python tests
calls = []
def chip(f):
    calls.append(f)
    return f < 731.0
r = fmax(chip, 1, 2000)
check(729.9 <= r < 731, f"found {r:.1f} MHz")
check(len(calls) <= 33, f"with {len(calls)} tests: a tester costs money by the second")
import random
random.seed(0)
noisy = [fmax(lambda f: f + random.gauss(0, 5) < 500, 1, 2000) for _ in range(50)]
check(480 < min(noisy) and max(noisy) < 508, "careful with noise")
```

**Line by line.** Halving finds the limit in $\log_2(2000)\approx11$ steps instead of 731. "All three" shifts the result to the safe side: a tester should rather reject a good chip than sell a bad one.
:::

:::quiz multi
Which statements are correct?
- [x] An open process kit contains transistor models, design rules and standard cells
- [x] Before switching on for the first time one limits the current
- [ ] A test board is unnecessary if the simulation was correct
- [x] For small numbers an FPGA is usually cheaper than an own chip
> Also with a correct simulation you want to know what the chip in your hand does.
:::

## Challenge questions

1. **Respin.** The first chip has a mistake: one inverter is missing. A new set of masks is too expensive. What provision could you have made?

:::answer Answer
**Spare cells**: scattered gates and flip-flops without a function, inputs at 0. For the repair one changes only the *metal* masks (2–3 of 30 or more) and connects a spare inverter: a *metal fix*. For a first test one can even cut and lay single wires on the finished chip with a focused ion beam (*FIB*): some thousand dollars per repair, but the answer after days instead of months. And for functions that might be wrong: registers that switch them off.
:::

2. **What does "open" change?** Is it useful to publish a chip design?

:::answer Answer
For learning beyond price: all the designs on Tiny Tapeout can be read, and that's how one learns from hundreds of others. For trust: with cryptographic chips it can be checked that there's no back door (OpenTitan). For business: others may copy; but the design is only a part of the value. As with software, there'll be both. And there are limits: export controls apply to certain chips, whether open or not.
:::

## Plan your project: two hundred chips on the test bench

A batch of tiny4 has come back. Each chip has its own transistors (faster or slower), and some have defects. Take the path delays of your layout, vary them realistically, measure voltage against frequency (**shmoo plot**), and sort the chips into classes.

**What to build.** (1) The chip and its critical paths. (2) A model: delay over voltage, chip-to-chip and within-chip variation. (3) The shmoo plot of one chip. (4) Yield and classes for 200.

**Milestones.** Decide which clock rate you'd print on the package.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinychip import Chip, SETUP

SRC = """
module dsp(input clk, input rst_n, input [3:0] a, input [3:0] b, output reg [7:0] y);
  reg [3:0] p, q; wire [7:0] m = {4'b0, p & {4{q[0]}}} + {3'b0, p & {4{q[1]}}, 1'b0} + {2'b0, p & {4{q[2]}}, 2'b0} + {1'b0, p & {4{q[3]}}, 3'b0};
  always @(posedge clk) if (!rst_n) begin p <= 0; q <= 0; y <= 0; end else begin p <= a; q <= b; y <= m; end
endmodule"""
chip = Chip(SRC, period=2.0)
chip.synthesize(); chip.map_cells(); chip.buffer(); chip.place(); chip.clock_tree(); chip.route(); chip.timing()
paths = np.array([chip.period - e[0] for e in chip.ends if e[1] < 1e8])      # needed period of every register-to-register path, ps
print(f"{sum(chip.kinds.values())} cells, {len(paths)} end points, slowest path {paths.max():.0f} ps -> nominal {1e6 / paths.max():.0f} MHz at 1.2 V")

rng = np.random.default_rng(8)

def speed(V, vth):                                          # delay of a gate relative to 1.2 V and the nominal threshold
    f = lambda v, t: v / np.maximum(v - t, 1e-3) ** 1.4
    return f(V, vth) / f(1.2, 0.45)

class Piece:
    def __init__(self):
        self.vth = 0.45 + rng.normal(0, 0.02)               # the whole chip: a little faster or slower
        self.local = 1 + rng.normal(0, 0.03, len(paths))    # each path on its own
        self.dead = rng.random() > np.exp(-0.08)            # a defect
    def fmax(self, V):
        return 0.0 if self.dead else 1e6 / (paths * self.local * speed(V, self.vth)).max()

one = Piece()
while one.dead: one = Piece()
print("\nshmoo plot of one chip (* works):")
fs = np.arange(200, 1300, 25)
for V in np.arange(1.5, 0.69, -0.1):
    print(f"  {V:.1f} V " + "".join("*" if one.fmax(V) >= f else "." for f in fs))
print(f"        {fs[0]} MHz{'':{len(fs) - 14}}{fs[-1]} MHz")

batch = [Piece() for _ in range(200)]
f = np.array([p.fmax(1.08) for p in batch])                 # tested at 10 % less than the nominal voltage
good = f > 0
print(f"\n{good.sum()} of 200 work at all; at 1.08 V: median {np.median(f[good]):.0f} MHz, slowest {f[good].min():.0f}, fastest {f.max():.0f}")
for lo in range(int(f[good].min() // 25 * 25), int(f.max()) + 1, 25):
    n = int(((f >= lo) & (f < lo + 25)).sum())
    print(f"  {lo:4d}–{lo + 24:4d} MHz {'#' * n} {n}")
for label in (450, 500, 550, 600):
    print(f"sold as {label} MHz: {100 * (f >= 1.03 * label).mean():5.1f} % of the wafer")
```

**`speed`**: the gate delay grows as the voltage approaches the threshold ($V/(V-V_{th})^{1.4}$, a usual formula for short channels).

**Two kinds of variation**: the threshold of the *whole* chip (from wafer to wafer) and each path on its own (Module 12). A chip is as fast as its *slowest* path; so the mean of many chips is below the nominal value.

**The shmoo plot** is the picture that every test engineer sees first. A healthy chip has a clean, slanting border. A notch in it would point to a mistake: hold violations, for example, appear as failure at *high* voltage, at every frequency.

**Test at 10 % less voltage** and with 3 % reserve on the frequency: so that it still works at the customer's in a hot car with a weak supply.

**Reading the results.** Whoever prints the nominal value on the package throws away half of the wafer. Whoever sells in classes (**speed binning**) earns more with the same wafer: the fast ones expensive, the slow ones cheap. That's why there are processors with the same chip inside at five different prices.
:::
