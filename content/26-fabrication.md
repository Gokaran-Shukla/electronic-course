---
title: "How a Chip Is Made, and How It's Drawn"
part: Part V · The Chip
focus: ★★★ Essential
time: 8 h
summary: From sand to a wafer with a thousand processors. Light, etching, implanting, depositing, polishing, eighty times over; why the layout is a set of coloured rectangles; what a transistor looks like from above; design rules; standard cells; yield, and why large chips are so expensive. Project - draw an inverter with rectangles, let a program find the transistors in your drawing, and simulate what you've drawn.
---

You have a netlist of transistors. A chip factory (*fab*) wants something else: for each layer a drawing of where material should be. This drawing, the **layout**, is the last thing that a designer delivers. After that come three months of waiting and a bill.

## 26.1 The process in one page

**The wafer.** A single crystal of silicon, 300 mm across, 0.8 mm thick, polished to atomic flatness.

**Lithography**, the heart of everything:

1. Coat the wafer with a light-sensitive lacquer (*resist*).
2. Expose it through a **mask** with the pattern of one layer, reduced four times.
3. Develop: the exposed resist dissolves.
4. Do something with the free areas: etch, implant ions, deposit.
5. Remove the resist. Next layer.

The smallest line depends on the wavelength: $d = k_1\dfrac\lambda{NA}$. With 193 nm and water between lens and wafer one reaches about 40 nm; smaller by exposing several times. **EUV** has 13.5 nm: light from tin droplets hit by a laser 50 000 times a second, mirrors instead of lenses, all in vacuum. One machine weighs as much as two aeroplanes.

**A CMOS process, simplified:** wells (n-type for PMOS) → trenches of oxide between the transistors → gate insulator → gate → source and drain by implanting, *with the gate itself as the mask* (**self-aligned**) → insulator → contacts → metal 1 → insulator → via → metal 2 → … up to 15 metal layers → passivation. Between the steps the surface is polished flat (CMP).

Modern copper wires aren't etched, but trenches are filled and the surplus is polished off (*damascene*).

## 26.2 What the layout looks like

Seen from above, a transistor is a crossing:

> **Where polysilicon crosses diffusion, there's a transistor.**

Its width $W$ is the width of the diffusion, its length $L$ the width of the poly line. Layers are drawn as coloured rectangles:

| layer | meaning |
|---|---|
| nwell | here live the PMOS transistors |
| diffusion (active) | doped silicon |
| poly | gates |
| contact | from metal 1 down to poly or diffusion |
| metal 1, 2, … | wires, neighbouring layers at right angles |
| via | between two metals |

Poly and metal cross without touching; a connection needs a contact or a via. Look at it in the [VLSI House](../vlsi.html), under *Layout*.

**Standard cells** all have the same height, the supply rail at the top, ground at the bottom, PMOS above, NMOS below. So they can be put side by side like books on a shelf. Every second row is mirrored, so that neighbours share a rail.

## 26.3 Design rules

The factory guarantees that it can make what follows its rules: smallest **width** (otherwise lines break), smallest **spacing** (otherwise they touch), **enclosure** (a contact must lie well inside the metal, since masks are never exactly aligned), smallest area, density. Some dozens in 180 nm; thousands in 5 nm. The check is called **DRC** (*design rule check*).

:::exercise A small DRC
Shapes are (layer, x0, y0, x1, y1). Write `drc(shapes, rules)` with rules = {layer: (width, spacing)}. Return the number of violations: each shape that is too narrow (smaller side < width) counts as one; each *pair* of the same layer that doesn't touch or overlap but is closer than `spacing` counts as one. Distance: diagonal if they're apart in x *and* y.

```python starter
def drc(shapes, rules):
    bad = 0
    for l, x0, y0, x1, y1 in shapes:
        w, s = rules[l]
        bad += (x1 - x0) < w
    return bad
```

```python solution
from math import hypot

def drc(shapes, rules):
    bad = 0
    for i, (l, x0, y0, x1, y1) in enumerate(shapes):
        w, s = rules[l]
        bad += min(x1 - x0, y1 - y0) < w - 1e-9
        for m, a0, b0, a1, b1 in shapes[:i]:
            if m == l:
                dx, dy = max(a0 - x1, x0 - a1, 0), max(b0 - y1, y0 - b1, 0)
                bad += 0 < hypot(dx, dy) < s - 1e-9
    return bad
```

```python tests
R = {"m1": (0.2, 0.2), "poly": (0.13, 0.25)}
check(drc([("m1", 0, 0, 1, 0.2), ("m1", 0, 0.4, 1, 0.6)], R) == 0, "exactly at the limit: allowed")
check(drc([("m1", 0, 0, 1, 0.15)], R) == 1, "too thin")
check(drc([("m1", 0, 0, 1, 0.2), ("m1", 0, 0.35, 1, 0.6)], R) == 1, "too close")
check(drc([("m1", 0, 0, 1, 0.2), ("m1", 0.5, 0, 1.5, 0.2)], R) == 0, "overlapping shapes are one shape")
check(drc([("m1", 0, 0, 1, 1), ("m1", 1.15, 1.15, 2, 2)], R) == 0, "over the corner: 0.21 µm")
check(drc([("m1", 0, 0, 1, 1), ("poly", 0.1, 1.05, 1, 2)], R) == 0, "different layers don't matter to each other")
```

**Line by line.** `dx` and `dy` are the gaps; 0 if the shapes overlap in that direction. Real programs handle billions of shapes with the same idea, but only compare neighbours (sorted by position). *tinychip* does it with a grid of boxes.
:::

:::quiz single
You see a poly line that crosses a diffusion area, although only a connection was wanted. What do you have?
- [ ] A harmless crossing
- [ ] A short circuit
- [x] An additional transistor
- [ ] A capacitor without effect
> That's why one crosses diffusion with metal.
:::

## 26.4 Yield and cost

Dust and flaws fall at random. With a density $D$ of defects and the area $A$:

$$Y = e^{-AD}\quad\text{(Poisson)},\qquad Y = \left(1+\frac{AD}\alpha\right)^{-\alpha}\ (\text{clustered, }\alpha\approx3).$$

A chip twice as large isn't twice as expensive, but much more. So today large processors are built from several small **chiplets** on a common carrier. And faulty parts are switched off: a processor with 7 working cores is sold as a cheaper model with 6.

**The money.** A set of masks costs from some ten thousand dollars (180 nm) to well over ten million (the newest processes). It's paid once, however many chips are made. That's why small series and students share a wafer (Module 34).

:::exercise What does a chip cost?
Write `dies(D, w, h)`: number of chips on a wafer of diameter D (mm) with $\frac{\pi(D/2)^2}{A}-\frac{\pi D}{\sqrt{2A}}$ (rounded down); `yield_(area_mm2, d0, alpha=3)` with d0 in defects per cm²; `cost(wafer_price, D, w, h, d0)`: price per *good* chip.

```python starter
import math

def dies(D, w, h):
    return int(math.pi * D ** 2 / 4 / (w * h))

def yield_(area_mm2, d0, alpha=3):
    return math.exp(-area_mm2 * d0)

def cost(wafer_price, D, w, h, d0):
    return wafer_price / dies(D, w, h)
```

```python solution
import math

def dies(D, w, h):
    A = w * h
    return int(math.pi * (D / 2) ** 2 / A - math.pi * D / math.sqrt(2 * A))

def yield_(area_mm2, d0, alpha=3):
    return (1 + area_mm2 / 100 * d0 / alpha) ** -alpha

def cost(wafer_price, D, w, h, d0):
    return wafer_price / (dies(D, w, h) * yield_(w * h, d0))
```

```python tests
check(dies(300, 10, 10) == 640, "1 cm²: 640 pieces, 66 less than without the edge")
check_close(yield_(100, 0.1), 0.9063, "small chip in a mature process", tol=1e-3)
check_close(yield_(800, 0.1), 0.4921, "the largest possible chip: half are faulty", tol=1e-3)
small, large = cost(15000, 300, 10, 10, 0.1), cost(15000, 300, 28, 28, 0.1)
check(large / small > 17, f"7.8 times the area costs {large / small:.0f} times as much")
```

**Line by line.** The second term in `dies` subtracts the incomplete chips at the round edge. mm² must be converted to cm²: factor 100. The disproportionate price of large chips is the economic reason for chiplets.
:::

:::quiz multi
Which statements are correct?
- [x] In a self-aligned process the gate itself serves as the mask for source and drain
- [x] Neighbouring metal layers usually run at right angles
- [ ] The length of a transistor is the width of its diffusion
- [x] A chip with double the area has a worse yield
> The diffusion's width is W.
:::

## Challenge questions

1. **Latch-up.** p-diffusion in the n-well, p-substrate and n-diffusion form a pnp and an npn transistor that feed each other. What can happen, and what does one do?

:::answer Answer
This is a **thyristor**: if a disturbance (a pin above the supply voltage) starts it, it conducts between supply and ground until the power is switched off, or the chip melts. Remedy: many contacts that tie well and substrate to their supplies (*taps*), so that no voltage of 0.6 V can build up; guard rings around input pads; insulating trenches. There are design rules that demand a tap every 20 µm or so.
:::

2. **How thin is thin?** A silicon atom's spacing is 0.235 nm. The gate insulator in 130 nm technology has 2.2 nm. How many atomic layers is that, and what follows?

:::answer Answer
About 9 to 10 layers. At 1.2 nm (5 layers) electrons tunnel through, and each layer less raises the current tenfold: the leakage of the gate became larger than that of the channel. So since 45 nm one takes materials with a higher permittivity (hafnium oxide): electrically thin, physically thick. That the *thickness* of films is controlled to a single atomic layer is perhaps the greatest achievement of this industry.
:::

## Plan your project: draw a transistor pair and simulate it

Draw an inverter as rectangles. Write a program that checks the rules, finds the transistors (poly over diffusion), follows the connections and writes a netlist. Simulate this netlist, not the one in your head. Then insert a mistake.

**What to build.** (1) The drawing. (2) Extraction of the devices with W and L. (3) Connectivity by *union–find*. (4) Simulation. (5) A drawing in text form.

**Milestones.** The extracted inverter inverts. A missing contact is found.

:::answer Full solution with line-by-line explanation
```python
from tinyspice import Circuit
from tinycells import MODELS

LAYOUT = [                                                  # layer, x0, y0, x1, y1 in um
    ("nwell", -0.5, 1.9, 2.5, 4.2),
    ("metal1", 0, -0.2, 2, 0.2), ("metal1", 0, 3.6, 2, 4.0),                         # rails: ground and supply
    ("ndiff", 0.4, 0.6, 1.6, 1.0), ("pdiff", 0.4, 2.3, 1.6, 3.2),                    # widths 0.4 and 0.9
    ("poly", 0.935, 0.35, 1.065, 3.45),                                              # one gate for both, L = 0.13
    ("poly", 0.3, 1.5, 1.0, 1.8), ("contact", 0.4, 1.57, 0.56, 1.73), ("metal1", 0.3, 1.45, 0.66, 1.85),        # input
    ("contact", 0.5, 0.72, 0.66, 0.88), ("metal1", 0.4, 0.0, 0.76, 1.0),             # source of the NMOS to ground
    ("contact", 0.5, 2.67, 0.66, 2.83), ("metal1", 0.4, 2.5, 0.76, 3.8),             # source of the PMOS to VDD
    ("contact", 1.34, 0.72, 1.5, 0.88), ("contact", 1.34, 2.67, 1.5, 2.83), ("metal1", 1.24, 0.6, 1.6, 2.95),   # output
]
LABELS = {"0": (1.0, 0.0), "vdd": (1.0, 3.8), "in": (0.5, 1.65), "out": (1.42, 1.8)}     # names at places on metal 1

def cut(a, b):
    x0, y0, x1, y1 = max(a[1], b[1]), max(a[2], b[2]), min(a[3], b[3]), min(a[4], b[4])
    return (x0, y0, x1, y1) if x1 >= x0 and y1 >= y0 else None

def extract(shapes, labels):
    polys = [s for s in shapes if s[0] == "poly"]
    parts, devices = [s for s in shapes if s[0] in ("poly", "metal1", "contact")], []
    for d in (s for s in shapes if s[0] in ("ndiff", "pdiff")):
        gates = sorted((g for p in polys if (g := cut(d, p)) and g[2] > g[0] and g[3] > g[1]))
        x = d[1]
        for g in gates:                                     # the gate cuts the diffusion into source and drain
            left = (d[0], x, d[2], g[0], d[4])
            parts.append(left)
            x = g[2]
            devices.append((d[0][0], g, left))
        parts.append((d[0], x, d[2], d[3], d[4]))
    parent = list(range(len(parts)))
    def find(i):
        while parent[i] != i: i = parent[i]
        return i
    joins = lambda a, b: a[0] == b[0] or ("contact" in (a[0], b[0]))      # a contact connects metal with whatever is below it
    for i, a in enumerate(parts):
        for j, b in enumerate(parts[:i]):
            if joins(a, b) and cut(a, b):
                parent[find(i)] = find(j)
    names = {}
    for n, (x, y) in labels.items():
        for i, p in enumerate(parts):
            if p[0] == "metal1" and p[1] <= x <= p[3] and p[2] <= y <= p[4]:
                if names.setdefault(find(i), n) != n:
                    print(f"SHORT between {n} and {names[find(i)]}")
    name = lambda i: names.get(find(i), f"n{find(i)}")
    lines = []
    for k, (kind, g, left) in enumerate(devices):
        s = parts.index(left)
        right = next(i for i, p in enumerate(parts) if p[0] == left[0] and abs(p[1] - g[2]) < 1e-9)
        gate = next(i for i, p in enumerate(parts) if p[0] == "poly" and (c := cut(p, ("", *g))) and c == g)
        body, model = ("0", "n1") if kind == "n" else ("vdd", "p1")
        lines.append(f"M{k} {name(right)} {name(gate)} {name(s)} {body} {model} w={g[3] - g[1]:.2f}u l={g[2] - g[0]:.2f}u")
    return lines

def picture(shapes, step=0.1):
    sign = {"nwell": ".", "ndiff": "n", "pdiff": "p", "poly": "|", "metal1": "=", "contact": "X"}
    for r in range(42, -4, -2):
        y, row = r * step, ""
        for c in range(-6, 27):
            hit = [s for s in shapes if s[1] <= (c + 0.5) * step <= s[3] and s[2] <= y <= s[4]]
            row += sign[max(hit, key=lambda s: list(sign).index(s[0]))[0]] if hit else " "
        print("   " + row)

picture(LAYOUT)
net = extract(LAYOUT, LABELS)
print("\n".join(net))

def test(net):
    c = Circuit(MODELS + "VDD vdd 0 1.2\nVIN in 0 0\nCL out 0 5f\nRL out 0 1e12\n" + "\n".join(net))
    r = c.dc("VIN", [0.0, 0.5, 0.6, 1.2])
    print("input 0, 0.5, 0.6, 1.2 V -> output", ", ".join(f"{v:.2f}" for v in r["out"]), "V")

test(net)
print("\nwithout the contact at the NMOS source:")
broken = [s for s in LAYOUT if s[:3] != ("contact", 0.5, 0.72)]
net = extract(broken, LABELS)
print("\n".join(net))
test(net)
```

**`cut`** is the intersection of two rectangles: poly ∩ diffusion = gate. Its height is W, its width L (because the diffusion runs horizontally).

**The diffusion** is cut into pieces at the gates: source and drain are *different* nodes, although they're drawn as *one* rectangle.

**Union–find** joins everything that touches: metal with metal, and contacts with whatever is above and below.

**Reading the results.** The program finds two transistors with exactly the sizes of the course library's inverter, and it inverts. Without the contact the source of the NMOS hangs on a node of its own (n…), and the output never gets to 0. In the drawing the mistake is a missing speck of 0.16 µm; the comparison of extracted netlist and target netlist (**LVS**, *layout versus schematic*) finds it at once. No layout leaves a company without having passed DRC and LVS.
:::
