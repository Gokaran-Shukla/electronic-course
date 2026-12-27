---
title: "Analog Layout and Matching"
part: Part V · The Chip
focus: ★★☆ Core
time: 6 h
summary: In digital circuits the layout must be small, in analog circuits it must be symmetrical. Random and systematic differences; unit cells, common centroid, dummies; resistors and capacitors on a chip; disturbances through the substrate, and guard rings; parasitics, and what must be next to what. Project - let a program find the best arrangement of a capacitor array.
---

Two analog designers with the same schematic can deliver one chip that works and one that doesn't. The difference is the drawing.

## 32.1 Why equal parts aren't equal

**Random**: each transistor has a slightly different number of dopant atoms. Only area helps (Pelgrom, Module 12): $\sigma = A/\sqrt{WL}$. The arrangement doesn't matter.

**Systematic**: thickness, temperature and mechanical stress change slowly across the chip (**gradients**). The surroundings differ: an edge is etched differently from the middle. Only the *drawing* helps here. The rules:

1. **Same size, same orientation.** Make ratios from equal **unit cells**: 1:4 is one piece and four pieces, not a wide and a narrow transistor.
2. **Close together.**
3. **Common centroid**: the centres of gravity of both parts coincide. Then every *linear* gradient cancels.
4. **Interdigitate**: spread both over the area, so that higher orders cancel as well.
5. **Dummies** at the edges: unused pieces that give all others the same neighbours.
6. **Same temperature**: at the same distance from heat sources.
7. **Same current direction**, same surroundings of metal.

For a pair the classic is the **cross**: `A B / B A`. In one line: `A B B A`. (`A B A B` isn't enough: the centres differ by one place.)

:::exercise The error of an arrangement
An arrangement is a list of strings, e.g. `["AB", "BA"]`. A unit cell at column x, row y (measured from the middle of the arrangement) has the value $1+g_xx+g_yy+q(x^2+y^2)$. Write `mismatch(layout, gx, gy, q)`: (mean of the A cells) / (mean of the B cells) − 1. Other letters (dummies `D`) don't count, but take up room.

```python starter
def mismatch(layout, gx, gy, q=0.0):
    A = [(x, y) for y, row in enumerate(layout) for x, c in enumerate(row) if c == "A"]
    B = [(x, y) for y, row in enumerate(layout) for x, c in enumerate(row) if c == "B"]
    f = lambda p: 1 + gx * p[0] + gy * p[1]
    return sum(map(f, A)) / sum(map(f, B)) - 1
```

```python solution
def mismatch(layout, gx, gy, q=0.0):
    cx, cy = (len(layout[0]) - 1) / 2, (len(layout) - 1) / 2
    val = {"A": [], "B": []}
    for y, row in enumerate(layout):
        for x, c in enumerate(row):
            if c in val:
                u, v = x - cx, y - cy
                val[c].append(1 + gx * u + gy * v + q * (u * u + v * v))
    mean = lambda c: sum(val[c]) / len(val[c])
    return mean("A") / mean("B") - 1
```

```python tests
check_close(mismatch(["AB"], 0.01, 0), 0.995 / 1.005 - 1, "side by side: 1 % of error")
check_close(mismatch(["AB", "BA"], 0.01, 0.02), 0, "the cross: every linear gradient cancels", tol=1e-12)
check_close(mismatch(["ABBA"], 0.01, 0.0), 0, "in one row too", tol=1e-12)
check(abs(mismatch(["ABAB"], 0.01, 0.0)) > 5e-3, "but not ABAB")
check(abs(mismatch(["ABBA"], 0, 0, 0.01)) > 0.01, "a quadratic error remains with ABBA")
check_close(mismatch(["AB", "BA"], 0, 0, 0.01), 0, "with the cross it doesn't", tol=1e-12)
check(mismatch(["BBB", "BAB", "BBB"], 0.01, 0.01) < 1e-12, "1:8, as in a bandgap reference")
```

**Line by line.** The mean, not the sum: with 1:8 the numbers differ. The 3 × 3 arrangement cancels linear gradients, but not quadratic ones: A sits in the middle, the Bs outside. That's accepted for bandgaps, since the logarithm forgives much.
:::

:::quiz single
You need a current mirror 1:2 with high accuracy. Which is best?
- [ ] One transistor with W, one with 2W
- [ ] One transistor with W and L, one with W and L/2
- [x] Three equal transistors: B A B
- [ ] A A B side by side
> Equal units and a common centre. Twice the width isn't exactly twice the current, because of the edges.
:::

## 32.2 Resistors and capacitors

**Resistors** are strips of polysilicon: $R = R_\square\,l/w$ with some hundred Ω per square. Absolute ±20 %, matched 0.1 %. The contacts and corners don't count as whole squares: so build from equal straight pieces, connected by metal, with dummies left and right.

**Capacitors**: a sandwich of two metals (1–2 fF/µm²) or comb-shaped fingers (*MOM*). Very exact, hardly dependent on temperature: therefore precise chips calculate with *charges* (Module 18). The parasitic capacitance to the substrate lies at the lower plate: connect it to the side that's driven, not to the sensitive node.

**Coils**: a spiral of the top metal, 100–300 µm across, $Q\approx10$. Keep everything else away.

## 32.3 Neighbours that disturb

On a mixed chip millions of digital gates switch next to an amplifier for microvolts. Ways of disturbance:

- **Common supply** → separate pins, separate regulators.
- **Substrate**: all transistors stand on the same silicon. → distance, **guard rings** (a ring of contacts to ground that catches the current), deep n-wells.
- **Coupling between wires** → shielding lines at ground on both sides, crossing at right angles, differential signals running side by side.
- **Time** → let the analog part sample while the digital part is silent.

A **floorplan** puts the most sensitive things as far as possible from the clock buffers and the output drivers.

:::exercise Coupled noise
A clock wire runs beside a sensitive node. The clock jumps by `V`; the coupling capacitance is `Cc`, the node has `Cg` to ground and is held by an amplifier with the resistance `R`. With an infinitely fast edge the node jumps by V·Cc/(Cc + Cg) and recovers with τ = R(Cc + Cg). Write `jump(V, Cc, Cg)`, `left(V, Cc, Cg, R, t)`: what's left after the time t; and `shield_factor(Cc, Cg, share)`: by what factor the jump falls if a grounded line takes the `share` of Cc and adds it to Cg.

```python starter
import math

def jump(V, Cc, Cg):
    return V * Cc / Cg

def left(V, Cc, Cg, R, t):
    return jump(V, Cc, Cg)

def shield_factor(Cc, Cg, share):
    return 1 / share
```

```python solution
import math

def jump(V, Cc, Cg):
    return V * Cc / (Cc + Cg)

def left(V, Cc, Cg, R, t):
    return jump(V, Cc, Cg) * math.exp(-t / (R * (Cc + Cg)))

def shield_factor(Cc, Cg, share):
    return jump(1, Cc, Cg) / jump(1, Cc * (1 - share), Cg + Cc * share)
```

```python tests
check_close(jump(1.2, 5e-15, 95e-15) * 1000, 60, "5 fF next to 95 fF: 60 mV")
check_close(left(1.2, 5e-15, 95e-15, 1e4, 5e-9) * 1000, 60 * math.exp(-5), "after five time constants 0.4 mV")
check_close(shield_factor(5e-15, 95e-15, 0.9), 10, "a shield that takes 90 %: ten times better")
from tinyspice import Circuit
r = Circuit("V1 a 0 pulse(0 1.2 1n 1p 1p 1 2)\nC1 a b 5f\nC2 b 0 95f\nR1 b 0 10k").tran(4e-9, 2e-12)
check_close(r["b"].max() * 1000, 60, "as in the simulator", tol=1.0)
```

**Line by line.** A capacitive divider. Two consequences: a *low-resistance* node recovers quickly, one with high resistance (a sampled voltage!) never does. And on a differential pair the same jump on both sides cancels: the reason why nearly all analog signals on mixed chips are differential.
:::

## 32.4 The flow

Schematic → simulation → layout by hand (or with generators that know the matching rules) → DRC, LVS → **parasitic extraction**: the program calculates all capacitances and resistances of the wires → simulate again. The bandwidth usually comes out 10–30 % lower. So estimate the parasitics from the beginning.

Digital layout is automatic; analog layout is still largely craftsmanship. Programs that generate good analog layouts are an active field of research.

:::quiz multi
Which statements are correct?
- [x] Dummies give the outer units the same surroundings as the inner ones
- [x] A common centroid cancels linear gradients in every direction
- [ ] A common centroid reduces the random mismatch
- [x] On a chip the ratio of two capacitors is much more exact than their absolute values
> Only more area helps against random errors.
:::

## Challenge questions

1. **LOD.** Two transistors of equal W and L have different currents, although they lie side by side. One is at the end of a diffusion strip, the other in the middle. Why?

:::answer Answer
The isolation trench at the end presses on the silicon. Mechanical stress changes the mobility (by up to 10–20 %), and the threshold a little. The effect depends on the *length of diffusion* (LOD) up to the trench. Remedy: extend the strip with dummy transistors that are switched off. In modern processes stress is used on purpose: silicon–germanium in source and drain compresses the channel of the PMOS and makes it faster.
:::

2. **The scope says something else.** Your amplifier has 1 mV of offset in simulation, and 5 mV on ten chips *all in the same direction*. Random or systematic?

:::answer Answer
Systematic. Random mismatch would have both signs with a mean of zero. Suspicions: unequal current density in schematic or layout, a wire with voltage drop in the source of one half (10 µA through 100 Ω is 1 mV already!), a hot output stage next to one of the two transistors, metal over only one of them. Compare the extracted netlist, and measure the temperature dependence.
:::

## Plan your project: a capacitor array

A 6-bit converter needs weights of 1, 2, 4, 8, 16, 32 units plus one additional unit: 64 cells in an 8 × 8 field. Find an arrangement whose weights keep their ratios, even with gradients in any direction. Compare: row by row, common centroid by hand rules, and a computer search.

**What to build.** (1) A measure: the worst INL over all codes for several gradients (linear in 8 directions, and quadratic). (2) The simple arrangement. (3) Point-symmetric pairs, chosen well. (4) Improvement by swapping.

**Milestones.** With gradients of 1 % per cell: from more than half an LSB to below 0.05 LSB.

:::answer Full solution with line-by-line explanation
```python
import math
import random

SIZE, BITS = 8, 6
XY = [(x - 3.5, y - 3.5) for y in range(SIZE) for x in range(SIZE)]
FIELDS = [[0.01 * (math.cos(a) * x + math.sin(a) * y) for x, y in XY] for a in [math.pi * k / 8 for k in range(8)]]
FIELDS += [[0.0015 * (x * x + y * y) for x, y in XY], [0.0015 * (x * x - y * y) for x, y in XY], [0.003 * x * y for x, y in XY]]

def inl(owner):
    """owner[k] = bit of cell k (0 … 5; 6 for the additional unit). Worst deviation from the straight line, in LSB."""
    worst = 0
    for f in FIELDS:
        w = [0.0] * 7
        for o, v in zip(owner, f):
            w[o] += 1 + v
        total = sum(w)
        lsb = total / 64
        err = [w[b] / lsb - 2 ** b for b in range(BITS)]    # the error of a code is the sum of the errors of its bits
        up, down = sum(e for e in err if e > 0), sum(e for e in err if e < 0)
        worst = max(worst, up, -down)
    return worst

def picture(owner):
    sign = "012345d"
    for y in range(SIZE):
        print("   " + " ".join(sign[owner[y * SIZE + x]] for x in range(SIZE)))

rows = [6, 0] + [1] * 2 + [2] * 4 + [3] * 8 + [4] * 16 + [5] * 32
print(f"row by row: INL {inl(rows):.2f} LSB")

rng = random.Random(0)
half = list(range(32))                                      # cell k and cell 63 - k lie opposite each other
def symmetric(order):
    need, own, j = [1, 1, 2, 4, 8, 16], [0] * 64, 0
    kinds = [(6, 0)] + [(b, b) for b in range(1, BITS) for _ in range(2 ** (b - 1))]      # pairs; the first pair shares unit and bit 0
    for (a, b), k in zip(kinds, order):
        own[k], own[63 - k] = a, b
    return own

order = half[:]
rng.shuffle(order)
own = symmetric(order)
print(f"point-symmetric, chosen at random: INL {inl(own):.2f} LSB")

best = inl(own)
for step in range(4000):
    i, j = rng.randrange(32), rng.randrange(32)
    order[i], order[j] = order[j], order[i]
    q = inl(symmetric(order))
    if q <= best:
        best = q
    else:
        order[i], order[j] = order[j], order[i]
own = symmetric(order)
print(f"after the search: INL {best:.3f} LSB")
picture(own)
s = {b: [XY[k] for k in range(64) if own[k] == b] for b in range(1, 6)}
print("centres of the bits 1 to 5:", " ".join(f"({sum(p[0] for p in v) / len(v):+.1f}, {sum(p[1] for p in v) / len(v):+.1f})" for v in s.values()))
```

**Point symmetry**: cell $k$ and cell $63-k$ lie opposite each other with respect to the centre. If both belong to the same bit, its centre of gravity is the centre, and all *linear* gradients cancel. Only the single unit of bit 0 can't be balanced; it shares its pair with the additional unit, and sits as close to the middle as the search finds good.

**The search** only has to fight the *quadratic* errors, since symmetry is preserved by construction. That makes the search space small and the result good.

**`inl`**: the worst code is the one that contains all the bits with positive (or all with negative) errors.

**Reading the results.** The simple arrangement is off by more than half an LSB: half of the last bit is worthless, from the arrangement alone. The symmetric ones are far better, and the search finds an arrangement with practically no error. The large bits are distributed like a chessboard. Such patterns are found in every real converter, together with a ring of dummies around them. (The *random* errors remain, and only area or calibration helps against them.)
:::
