---
title: "Memories"
part: Part IV · Digital
focus: ★★☆ Core
time: 7 h
summary: Most transistors of a processor don't calculate, they remember. The array of rows and columns; the SRAM cell with six transistors and its contradictory requirements; sense amplifiers; DRAM, a leaking bucket; flash and other memories that survive without power; caches, errors and how codes correct them. Project - simulate an SRAM column, read and write, and find the limits of the cell.
---

On a modern processor more than half of the area is memory. And the most frequent reason for waiting is: the data aren't there yet.

## 23.1 The array

$2^n$ words of $m$ bits aren't stored in one long column, but in a nearly square array. A decoder raises **one word line** (row). All cells of this row put their content onto the vertical **bit lines**. At the lower end **sense amplifiers** read them, and a multiplexer chooses the wanted columns.

Why square? The delay of a wire grows with the *square* of its length (resistance times capacitance). Very large memories consist of many small arrays.

## 23.2 SRAM: six transistors

Two inverters in a ring hold the bit, two NMOS transistors connect them to the bit lines $BL$ and $\overline{BL}$. Fast, needs no refresh, but six transistors per bit. Caches and registers are made of it.

**Reading.** Charge both bit lines to $V_{DD}$ and release them. Raise the word line. On the side with the 0, the cell pulls the bit line down, slowly, since the cell is tiny and the line has 100 times its capacitance. After 100 mV of difference the sense amplifier decides.

*The danger*: the charged bit line pushes the inner node with the 0 upwards. If it gets above the threshold of the other inverter, the cell flips: *reading destroys the content*. So the lower transistor must be **stronger** than the access transistor: ratio $\beta\approx1.5$–2.

**Writing.** Pull one bit line to 0. The access transistor must beat the upper transistor (PMOS), which wants to hold the 1. So access **stronger** than the PMOS.

$$\text{lower NMOS}\;>\;\text{access}\;>\;\text{upper PMOS}$$

With billions of cells and random variation of the thresholds (Module 12), 6σ of reserve is necessary. SRAM therefore hardly shrinks any more, and it determines the lowest supply voltage of a processor.

:::quiz single
You make the access transistors of an SRAM cell twice as wide. What happens?
- [ ] Reading gets faster and safer
- [x] Reading gets faster, writing easier, but reading may destroy the content
- [ ] Nothing, only the area grows
- [ ] Writing gets impossible
> The conflict between reading and writing is built into the cell. (Cells with 8 transistors have a separate read path.)
:::

:::exercise How safe is the array?
Each cell fails with the probability that a Gaussian variable exceeds k standard deviations. Write `fail(k)` (one-sided, with `math.erfc`), `yield_(k, cells)`: probability that *all* cells work, and `needed_sigma(cells, goal)`: the smallest k in steps of 0.01 for which the yield is at least `goal`.

```python starter
import math

def fail(k):
    return math.erfc(k)

def yield_(k, cells):
    return 1 - cells * fail(k)

def needed_sigma(cells, goal=0.99):
    return 3.0
```

```python solution
import math

def fail(k):
    return 0.5 * math.erfc(k / math.sqrt(2))

def yield_(k, cells):
    return math.exp(cells * math.log1p(-fail(k)))

def needed_sigma(cells, goal=0.99):
    k = 0.0
    while yield_(k, cells) < goal:
        k = round(k + 0.01, 2)
    return k
```

```python tests
check_close(fail(3), 1.35e-3, "3 sigma: one in 740", tol=1e-5)
check_close(yield_(5, 1e6), 0.751, "5 sigma, a million cells: a quarter of the chips is faulty", tol=0.002)
check_close(needed_sigma(1), 2.33, "one cell", tol=0.011)
k = needed_sigma(32 * 8 * 2 ** 20)
check(6.3 < k < 6.7, f"a cache of 32 MB needs {k} sigma")
```

**Line by line.** `log1p` calculates $\ln(1-x)$ exactly even for tiny $x$. The rule "3σ is safe" ends at a few hundred parts. That's why memories have spare rows, which are switched in after the test in place of faulty ones.
:::

## 23.3 DRAM: a bucket with a hole

One transistor, one capacitor of about 10–20 fF: the smallest cell, 6–10 times denser than SRAM. The main memory.

- **Reading** connects the capacitor with the bit line, which has been charged to $V_{DD}/2$. The charge distributes:

$$\Delta V = \frac{V_{DD}}2\cdot\frac{C_S}{C_S+C_{BL}}\approx100\ \text{mV} .$$

- Reading *empties* the bucket: the sense amplifier writes the value back.
- The bucket leaks: every 32–64 ms each row must be refreshed.
- The capacitors are narrow cylinders a micrometre high. DRAM needs its own process, and therefore sits on separate chips.

A row is opened (~15 ns), then its columns come quickly one after the other. That's why programs that read memory in sequence are so much faster than those that jump.

:::exercise Charge sharing
Write `sense(VDD, stored, Cs, Cbl)`: the change of the bit line voltage when a cell with the voltage `stored` is connected to a line at VDD/2. And `retention(Cs, V, Vmin, Ileak)`: the time until a constant leakage current has discharged the cell from V to Vmin.

```python starter
def sense(VDD, stored, Cs, Cbl):
    return stored * Cs / Cbl

def retention(Cs, V, Vmin, Ileak):
    return Cs * V / Ileak
```

```python solution
def sense(VDD, stored, Cs, Cbl):
    return (stored - VDD / 2) * Cs / (Cs + Cbl)

def retention(Cs, V, Vmin, Ileak):
    return Cs * (V - Vmin) / Ileak
```

```python tests
check_close(sense(1.1, 1.1, 15e-15, 60e-15) * 1000, 110, "a one: +110 mV")
check_close(sense(1.1, 0.0, 15e-15, 60e-15) * 1000, -110, "a zero: −110 mV")
check_close(retention(15e-15, 1.1, 0.8, 50e-18), 90, "50 attoampere: 90 s for a typical cell")
check_close(retention(15e-15, 1.1, 0.8, 70e-15) * 1000, 64.3, "the worst cell determines the refresh: 64 ms", tol=0.1)
from tinyspice import Circuit
r = Circuit("Cs a 0 15f\nCb b 0 60f\nS1 a b g 0 SW\nVG g 0 pulse(0 1 1n 10p 10p 1 2)\n.ic v(a)=1.1 v(b)=0.55\n.model SW SW(ron=1k roff=1e15 vt=0.5)").tran(3e-9, 5e-12, uic=True)
check_close((r["b"][-1] - 0.55) * 1000, 110, "charge is conserved in the simulator too", tol=2)
```

**Line by line.** Charge before = charge after: $C_SV+C_{BL}\frac{V_{DD}}2 = (C_S+C_{BL})V_{new}$. The *precharge to half* makes zero and one equally easy to recognise.
:::

## 23.4 Without power

**Flash**: a MOSFET with an additional insulated electrode (or a layer of traps) in the gate. Electrons on it raise the threshold, and stay for ten years. Written with about 20 V by tunnelling (charge pump, Module 17). After some thousand cycles the insulator is worn out. Several levels per cell (2–4 bits); up to hundreds of layers on top of each other. Reading takes 50 µs, erasing only in large blocks.

Others: **MRAM** (magnetisation, read by the tunnelling resistance), **ReRAM**, **phase-change** and ferroelectric memories: faster than flash, but more expensive.

## 23.5 Hierarchy and errors

| | size | time |
|---|---|---|
| registers | 1 kB | 0.2 ns |
| L1 cache | 64 kB | 1 ns |
| L2/L3 | 1–100 MB | 4–30 ns |
| DRAM | 16 GB | 80 ns |
| flash | 1 TB | 50 000 ns |

A **cache** exploits that programs use the same and neighbouring data again. Its principle is in Module 25.

**Errors.** Cosmic rays flip bits. A **Hamming code** adds check bits: for 64 data bits 7 (to correct one error), 8 (to detect two as well). Each check bit is the parity over the positions whose number has a certain binary digit; the pattern of failed checks *is* the number of the wrong bit.

:::quiz multi
Which statements are correct?
- [x] Reading a DRAM cell destroys its content, which must be written back
- [ ] SRAM must be refreshed regularly
- [x] An SRAM bit line needs to move only by about 100 mV when reading
- [x] An SRAM array has a smallest supply voltage, below which some cells fail
> It loses its content only without supply.
:::

## Challenge questions

1. **Rowhammer.** Reading the same DRAM row 100 000 times quickly can flip bits in *neighbouring* rows. Why, and why is that a security problem?

:::answer Answer
Each switching of a word line couples a little into its neighbours and helps electrons leak from their cells. Within a refresh period this can add up to a wrong bit. A program may thus change memory that doesn't belong to it: the physical basis undermines the protection of the operating system. Countermeasures: more frequent refresh, counting activations, error correction.
:::

2. **A memory from standard cells.** Your chip tool builds memories from flip-flops. When is that right?

:::answer Answer
Up to a few hundred bits. A flip-flop has about 24 transistors, plus multiplexers for reading: some 15 times the area of an SRAM cell. But an SRAM needs decoder, sense amplifiers and timing, which pays off only from about 1 kbit. In real projects, larger memories come from a *memory compiler*, a program that generates arrays of any size.
:::

## Plan your project: one column of an SRAM

Simulate one cell with its bit lines (40 fF each, like 256 cells) in the tiny130 process: reading and writing. Then vary the widths, and find where reading destroys the content and where writing fails.

**What to build.** (1) The cell with three widths. (2) Reading: precharge, word line for 0.6 ns, difference of the bit lines, disturbance of the inner node. (3) Writing. (4) A table over the access width.

**Milestones.** Find the window in which both work, and the point of greatest danger when the thresholds of the cell are shifted.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit
from tinycells import MODELS

def cell(down, acc, up, dvt=0.0):
    """q and qb with the inverters crossed; dvt shifts the thresholds in the most unfavourable direction."""
    return f"""{MODELS}
.model nw NMOS(vto={0.45 + dvt} kp=250u lambda=0.08 gamma=0.4 phi=0.8 cox=11.5m cgso=0.3n cgdo=0.3n cj=1m n=1.4)
.model ns NMOS(vto={0.45 - dvt} kp=250u lambda=0.08 gamma=0.4 phi=0.8 cox=11.5m cgso=0.3n cgdo=0.3n cj=1m n=1.4)
VDD vdd 0 1.2
MD1 q qb 0 0 nw w={down}u l=0.13u
MD2 qb q 0 0 ns w={down}u l=0.13u
MU1 q qb vdd vdd p1 w={up}u l=0.13u
MU2 qb q vdd vdd p1 w={up}u l=0.13u
MA1 bl wl q 0 ns w={acc}u l=0.13u
MA2 blb wl qb 0 n1 w={acc}u l=0.13u
VWL wl 0 pulse(0 1.2 0.2n 30p 30p 0.6n 10n)
"""

def read(down, acc, up, dvt=0.0):                           # the cell stores q = 0; both bit lines are charged and floating
    c = Circuit(cell(down, acc, up, dvt) + "CB1 bl 0 40f\nCB2 blb 0 40f\n.ic v(q)=0 v(qb)=1.2 v(bl)=1.2 v(blb)=1.2")
    r = c.tran(1.6e-9, 3e-12, uic=True)
    d = r["blb"] - r["bl"]
    k = np.flatnonzero(d > 0.1)
    return 1e12 * (r.t[k[0]] - 0.215e-9), 1000 * r["q"][r.t < 0.9e-9].max(), r["q"][-1] < 0.6

def write(down, acc, up):                                   # write a 0 over a stored 1 on the side of q
    c = Circuit(cell(down, acc, up) + "VB1 bl 0 0\nVB2 blb 0 1.2\n.ic v(q)=1.2 v(qb)=0")
    r = c.tran(1.6e-9, 3e-12, uic=True)
    return r["q"][-1] < 0.1 and r["qb"][-1] > 1.1

print("thresholds of the reading case shifted by 170 mV")
print("access  100 mV after  inner node   content after reading   writing works")
for acc in (0.06, 0.10, 0.16, 0.24, 0.40, 0.60, 1.00):
    d, bump, kept = read(0.30, acc, 0.30, 0.17)
    print(f"{acc:.2f} um  {d:5.0f} ps     {bump:5.0f} mV     {'kept     ' if kept else 'DESTROYED'}               {write(0.30, acc, 0.30)}")

print("\nthe best width with other shifts (access 0.24 um):")
for dvt in (0.0, 0.05, 0.1, 0.15, 0.2, 0.25):
    d, bump, kept = read(0.30, 0.24, 0.30, dvt)
    print(f"±{1000 * dvt:3.0f} mV: inner node rises to {bump:4.0f} mV, content {'kept' if kept else 'DESTROYED'}")
```

**`uic=True`** starts from the given initial values, without looking for an operating point. The cell has two stable states, and we want to choose one ourselves.

**`dvt`** makes the transistor that holds the 0 weaker, the access transistor stronger, and the opposite inverter more sensitive: the worst case.

**Reading the results.** With a wider access transistor the bit line falls faster, but the inner node is lifted higher. There's a window in which both reading and writing work. Shifted thresholds make it narrower, and from some point on, reading destroys the bit. With a standard deviation of 30 mV and 6.5σ you'd be right there (170–200 mV): that's why designers of SRAM fight for each millivolt, and why the cells of a new process are published with pride.
:::
