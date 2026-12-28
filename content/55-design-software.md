---
title: "How Design Software Works"
part: Part X · Making Components and Tools
focus: ★★ Core
time: 9 h
summary: Behind every chip stand programs, and behind every program a handful of ideas that fit on a page. A list of rectangles as a chip; a line that sweeps over it and finds every violation; a flood that finds the nets; a wave that finds the way through a maze; a crystal that cools and thereby sorts a million cells. And the question that all of it serves: is what I've drawn the circuit that I wanted? Project - your own checker for chip layouts, with design rules, circuit extraction and a comparison with the netlist.
---

This module opens the [design suite](../suite.html): each of its programs does what's explained here. The source code is open; after this module you can read it, and change it.

## 55.1 A chip is a list of rectangles

A layout is nothing but a list: *layer, left, bottom, right, top*. A million transistors are some ten million entries. The file format (GDSII, 1978) stores exactly this, plus a trick: a cell is written once and then only called, with a position and a mirror flag. So a memory with a billion cells fits into some megabytes. The **hierarchy** is the most important data structure of the whole trade.

What do the programs need to know from the list?

- **Where are two shapes too close, or one too narrow?** Design-rule check (DRC).
- **What's connected with what?** Extraction.
- **Is this the circuit that I wanted?** Layout versus schematic (LVS).
- **Where should the cells and wires go?** Placement and routing.

## 55.2 Dividing the plane

The simple way is to compare each rectangle with every other: $n^2/2$ comparisons. With $10^4$ rectangles it's a second, with $10^7$ a year.

**Better: cut the plane along all edges.** Collect all x-coordinates and all y-coordinates, sort them: a grid of tiles whose lines lie only where something begins or ends. In each tile nothing changes: note as bits which layers lie there. Then:

- **DRC width**: walk along each row; a run of "metal" that's too short is a violation. The same for columns.
- **DRC spacing**: a run of "no metal" that's too short.
- **Connection**: neighbouring tiles with the same metal belong together.
- **Transistor**: a tile with polysilicon *and* active area is a gate.

This grid is what our [Layout Studio](../layout.html) uses. Large programs let a **sweep line** move over the chip and keep only the shapes that it touches right now: the time grows like $n\log n$.

:::quiz single
Why does the grid have lines only at the edges of the shapes, and not every nanometre?
- [x] Between two neighbouring edges nothing changes, so one tile says everything
- [ ] Because the computer can't count in nanometres
- [ ] Because design rules are multiples of the edges
- [ ] To make the layout look better
> 22 µm × 24 µm in nanometres would be 500 million points; the edges of a small SRAM make some hundred thousand tiles.
:::

## 55.3 Who belongs to whom: union-find

Take $n$ pieces of metal and a list of touching pairs. Which pieces are one net? The classic answer has six lines: each piece points to a "boss"; whoever has no boss is the root of its net. Two pieces that touch: connect their roots. While searching shorten the path. Practically every step then takes constant time.

:::exercise Six lines that hold a chip together
Write `nets(n, pairs)`: for each of n pieces the number of its net; nets are numbered 0, 1, 2 … in the order of their first piece. It must also work for a chain of 100 000 pieces (so no recursion).

```python starter
def nets(n, pairs):
    net = list(range(n))
    for a, b in pairs:
        net[b] = net[a]
    return net
```

```python solution
def nets(n, pairs):
    boss = list(range(n))
    def root(a):
        while boss[a] != a:
            boss[a] = boss[boss[a]]                   # shorten the path on the way
            a = boss[a]
        return a
    for a, b in pairs:
        boss[root(a)] = root(b)
    number, out = {}, []
    for a in range(n):
        out.append(number.setdefault(root(a), len(number)))
    return out
```

```python tests
check(nets(5, [(0, 1), (3, 4), (1, 3)]) == [0, 0, 1, 0, 0], "two groups that are joined later")
check(nets(4, []) == [0, 1, 2, 3], "nothing touches")
check(nets(4, [(2, 3), (0, 3)]) == [0, 1, 0, 0], "numbered by the first piece")
n = 100000
r = nets(n, [(k, k + 1) for k in range(n - 1)])
check(set(r) == {0}, "a chain of 100 000 pieces is one net")
```

**Line by line.** The starter fails because joining two *pieces* isn't enough: their whole groups must be joined, so one connects the *roots*. `boss[boss[a]]` jumps over one level each time; the tree stays flat all by itself. `setdefault` gives each new root the next free number.
:::

## 55.4 The wave in the maze: routing

How does a wire find its way? **Lee's algorithm** (1961) is a wave: from the start each free neighbour gets the number 1, their neighbours 2, … until the wave arrives. Then walk back along falling numbers. If a way exists, it finds a shortest one.

Two improvements make it useful:

- **A***: expand first where the way so far plus the straight distance to the goal is smallest.
- **Negotiation** (PathFinder, 1995): wires that are laid early block those that come later. So first let *all* wires cross without regard. Then every crossing gets a price that rises with each round, and all wires are laid again. Whoever has an alternative gives way. After some dozens of rounds nobody crosses any more. Our VLSI House and Board Studio work in this way.

:::exercise Lee's wave
`grid` is a list of strings; `#` is blocked. Write `route(grid, start, goal)`: the list of places `(row, column)` of a shortest way including both ends, or `None`. Only four directions.

```python starter
def route(grid, start, goal):
    way = [start]
    r, c = start
    while c != goal[1]:
        c += 1 if goal[1] > c else -1
        way.append((r, c))
    while r != goal[0]:
        r += 1 if goal[0] > r else -1
        way.append((r, c))
    return way
```

```python solution
from collections import deque

def route(grid, start, goal):
    came = {start: None}
    wave = deque([start])
    while wave:
        p = wave.popleft()
        if p == goal: break
        for d in ((0, 1), (1, 0), (0, -1), (-1, 0)):
            q = (p[0] + d[0], p[1] + d[1])
            if 0 <= q[0] < len(grid) and 0 <= q[1] < len(grid[0]) and grid[q[0]][q[1]] != "#" and q not in came:
                came[q] = p
                wave.append(q)
    if goal not in came: return None
    way = [goal]
    while way[-1] != start: way.append(came[way[-1]])
    return way[::-1]
```

```python tests
g = ["......",
     ".####.",
     ".#..#.",
     ".#.##.",
     "......"]
w = route(g, (0, 0), (4, 5))
check(len(w) == 10 and w[0] == (0, 0) and w[-1] == (4, 5), "a shortest way has 10 places")
check(all(g[r][c] != "#" for r, c in w), "never through a wall")
check(all(abs(a[0] - b[0]) + abs(a[1] - b[1]) == 1 for a, b in zip(w, w[1:])), "without jumps")
check(len(route(g, (2, 3), (0, 0))) == 10, "out of the cave")
check(route([".#.", ".#."], (0, 0), (0, 2)) is None, "no way: say so")
```

**Line by line.** The queue makes it a wave: places are processed in the order of their distance. `came` does two jobs: it remembers the way back, and it marks what has already been visited. The first arrival is always a shortest way.
:::

## 55.5 Cooling down: placement

500 cells on 500 places: more arrangements than atoms in the universe. **Simulated annealing** imitates a cooling crystal: swap two cells. If the wires get shorter, keep it. If they get longer by $\Delta$, keep it anyway with the probability $e^{-\Delta/T}$. At the beginning T is large (everything moves), at the end small (only improvements).

The length of a net is estimated by **half the perimeter** of the box around its pins: exact for two and three pins, and it can be updated in no time.

Large chips are placed as an equation instead: each net is a spring, and the cells take the positions with the least energy; then a second force pushes them apart until they no longer overlap.

## 55.6 The question behind it all: LVS

Extraction gives a list of transistors with net names like `n17`. The schematic has a list with names like `carry`. Are they the same circuit? It's the question whether two **graphs** are equal, and there's an elegant way to answer it by **colouring**:

1. All nets get the same colour, except for the pins with known names (vdd, gnd, a, y).
2. Each transistor gets a colour from its type and the colours at its connections. (Source and drain may be swapped, so sort them.)
3. Each net gets a new colour from its old one and the colours of all transistors that hang on it.
4. Repeat until nothing changes. In both circuits the same colours must appear equally often.

If not, the devices with the lonely colours are close to the mistake. That's how the message comes about: "only in the layout: nMOS with gate b".

:::quiz multi
Which statements are right?
- [x] LVS must not care about the names of internal nets
- [x] A layout can pass the DRC and still be the wrong circuit
- [ ] A layout that passes LVS certainly has no DRC violations
- [x] Source and drain of a transistor may be swapped without changing the circuit
> The checks answer different questions: can the factory make it, and is it what I wanted? One needs both, and the simulation with the extracted wires as a third.
:::

## 55.7 From here to the professional tools

What do the large programs have that ours don't?

- **Certified rules**: several thousand from the factory, with exceptions for corners, long parallel lines and densities.
- **Certified models**: BSIM with hundreds of parameters, for five corners and all temperatures.
- **Size**: a billion shapes, on hundreds of computers, by hierarchy.
- **Physics**: 3D capacitances, voltage drop, electromigration, heat, optics.

What do the free tools have? More than one would think: with Yosys, OpenROAD, Magic, KLayout, Netgen and ngspice, and the open processes of SkyWater (130 nm), GlobalFoundries (180 nm) and IHP (130 nm), people have made real chips without a single licence. Module 34 shows the way. The files of our suite (SPICE, Verilog, GDSII, Gerber) are the same formats.

## Challenge questions

1. **The connected chip that isn't.** Two pieces of the net `gnd` in a layout both carry the label "gnd", but no metal connects them. The extraction joins nets with equal names, and LVS reports "equal". Is that good?

:::answer Answer
No, it's one of the most expensive mistakes there is: the program *believed* a label instead of the metal. On the chip one half has no ground. Good programs join equal names only if one asks for it (for blocks that get connected outside), and give a warning otherwise. Our Layout Studio says: "gnd is in 2 pieces that aren't connected". The general rule: a checker must never use the information that it's supposed to check.
:::

2. **Symmetry.** In the colouring method the two inverters of an SRAM cell get exactly the same colours, forever. Is that a problem?

:::answer Answer
Not for the comparison: both circuits have two devices of each colour, the numbers agree. But one can't say *which* transistor corresponds to which: the choice is free, because the circuit is symmetrical. If the program needs a one-to-one assignment (for example to transfer names), it picks one pair arbitrarily, gives it a new colour of its own, and continues: everything else then follows. In rare, highly regular graphs the colouring can overlook a difference; circuits of transistors with named pins practically never are of this kind.
:::

## Plan your project: your own layout checker

A program that reads a list of rectangles and answers the three questions: does it obey the rules, which circuit is it, and is it the right one?

**What to build.** (1) The grid of tiles with one bit per layer. (2) DRC for width and spacing. (3) Extraction: nets by union-find over metal, contacts, polysilicon and active area (which the gate interrupts), and the transistors with W and L. (4) LVS by colouring. (5) A test with a correct NAND gate and three broken ones.

**Milestones.** The correct NAND passes all. A thin wire, forgotten contacts and a wrong circuit are found, each by the right check.

:::answer Full solution with line-by-line explanation
```python
from collections import Counter, defaultdict

LAYER = {n: 1 << k for k, n in enumerate(("nwell", "diff", "poly", "contact", "metal"))}
RULE = {"poly": (130, 180), "metal": (200, 200), "diff": (200, 240)}      # smallest width, smallest gap in nm

class Grid:                                                 # tiles between all edges, one bit per layer
    def __init__(self, shapes):
        self.xs = sorted({v for s in shapes for v in (s[1], s[3])})
        self.ys = sorted({v for s in shapes for v in (s[2], s[4])})
        ix, iy = ({v: k for k, v in enumerate(a)} for a in (self.xs, self.ys))
        self.nx, self.ny = len(self.xs) - 1, len(self.ys) - 1
        self.m = [[0] * self.nx for _ in range(self.ny)]
        for l, x0, y0, x1, y1 in shapes:
            for j in range(iy[y0], iy[y1]):
                for i in range(ix[x0], ix[x1]): self.m[j][i] |= LAYER[l]

def drc(shapes):
    g, bad = Grid(shapes), set()
    for turn in (0, 1):                                     # rows first, then columns
        rows = g.m if not turn else [list(r) for r in zip(*g.m)]
        pos = g.xs if not turn else g.ys
        for row in rows:
            for l, (width, gap) in RULE.items():
                on, start, end = False, 0, None
                for i in range(len(row) + 1):
                    now = i < len(row) and bool(row[i] & LAYER[l])
                    if now and not on:
                        start = pos[i]
                        if end is not None and start - end < gap: bad.add(f"{l}: gap {start - end}, at least {gap}")
                    if on and not now:
                        end = pos[i]
                        if end - start < width: bad.add(f"{l}: width {end - start}, at least {width}")
                    on = now
    return sorted(bad)

def extract(shapes, labels):
    g = Grid(shapes); B = LAYER
    sheet = {"metal": lambda v: v & B["metal"], "poly": lambda v: v & B["poly"],
             "sd": lambda v: v & B["diff"] and not v & B["poly"], "gate": lambda v: v & B["diff"] and v & B["poly"]}
    boss = {}
    def root(a):
        while boss[a] != a: boss[a] = boss[boss[a]]; a = boss[a]
        return a
    for j in range(g.ny):
        for i in range(g.nx):
            v = g.m[j][i]
            here = [k for k, f in sheet.items() if f(v)]
            for k in here: boss[k, i, j] = (k, i, j)
            for k in here:                                  # the same sheet in the tile to the left and below
                for q in ((k, i - 1, j), (k, i, j - 1)):
                    if q in boss: boss[root((k, i, j))] = root(q)
            if v & B["contact"] and "metal" in here:        # a contact joins metal with what lies below
                for k in ("poly", "sd"):
                    if k in here and "gate" not in here: boss[root((k, i, j))] = root(("metal", i, j))
    tile = lambda a, v: max(k for k in range(len(a) - 1) if a[k] <= v)
    name = {root(("metal", tile(g.xs, x), tile(g.ys, y))): n for n, x, y in labels}
    free = iter(range(10 ** 6))
    net = lambda k: name.setdefault(root(k), None) or name.__setitem__(root(k), f"n{next(free)}") or name[root(k)]
    gates = defaultdict(list)
    for k, i, j in list(boss):
        if k == "gate": gates[root((k, i, j))].append((i, j))
    fets = []
    for tiles in gates.values():
        side = defaultdict(float); area = 0
        for i, j in tiles:
            w, h = g.xs[i + 1] - g.xs[i], g.ys[j + 1] - g.ys[j]; area += w * h
            for q, edge in (((i - 1, j), h), ((i + 1, j), h), ((i, j - 1), w), ((i, j + 1), w)):
                if ("sd",) + q in boss: side[root(("sd",) + q)] += edge
        ends = list(side)
        W = sum(side.values()) / 2                          # the edge towards source and drain, counted twice
        i, j = tiles[0]
        d, s = (net(e) for e in (ends * 2)[:2]) if ends else ("open", "open")
        fets.append(("p" if g.m[j][i] & B["nwell"] else "n", net(("poly", i, j)), d, s, round(W), round(area / W) if W else 0))
    return fets

def lvs(a, b, pins):
    def colours(c):                                         # the four steps of section 55.6
        col = {n: n if n in pins else "net" for t in c for n in t[1:4]}
        for _ in range(8):
            dev = [(t[0], col[t[1]], *sorted((col[t[2]], col[t[3]])), t[4], t[5]) for t in c]
            hang = defaultdict(list)
            for t, d in zip(c, dev):
                hang[t[1]].append(("g", d)); hang[t[2]].append(("s", d)); hang[t[3]].append(("s", d))
            col = {n: hash((col[n], tuple(sorted(map(repr, hang[n]))))) for n in col}
        return Counter((t[0], col[t[1]], *sorted((col[t[2]], col[t[3]])), t[4], t[5]) for t in c)
    return colours(a) == colours(b)

# ------------------------------------------------ a NAND gate: two gates across two strips
def nand():
    s = [("diff", 0, 0, 1500, 800), ("diff", 0, 1500, 1500, 2300), ("nwell", -300, 1200, 1800, 2600),
         ("poly", 400, -200, 530, 2500), ("poly", 970, -200, 1100, 2500)]
    col = lambda x, y0, y1: [("metal", x - 120, y0, x + 120, y1)] + [("contact", x - 80, y, x + 80, y + 160) for y in range(y0 + 100, y1 - 200, 400)]
    s += col(180, 0, 800) + col(1320, 0, 800)                              # NMOS: ground at the left, output at the right
    s += col(180, 1500, 2300) + col(750, 1500, 2300) + col(1320, 1500, 2300)     # PMOS: supply, output, supply
    s += [("metal", -200, -900, 1700, -700), ("metal", -140, -700, 60, 240), ("metal", -140, 0, 300, 240)]     # ground rail, and round input a to the source
    s += [("metal", 60, 2300, 300, 2800), ("metal", 1200, 2300, 1440, 2800), ("metal", -200, 2800, 1700, 3000)]      # supply rail
    s += [("metal", 630, 1000, 870, 1500), ("metal", 630, 1000, 1440, 1240), ("metal", 1200, 800, 1440, 1240)]       # output
    for x in (465, 1035): s += [("poly", x - 140, -480, x + 140, -200), ("contact", x - 80, -420, x + 80, -260), ("metal", x - 100, -440, x + 100, -240)]
    lab = [("gnd", 700, -800), ("vdd", 700, 2900), ("a", 465, -340), ("b", 1035, -340), ("y", 1000, 1100)]
    return s, lab

wanted = [("n", "a", "gnd", "x", 800, 130), ("n", "b", "x", "y", 800, 130), ("p", "a", "vdd", "y", 800, 130), ("p", "b", "y", "vdd", 800, 130)]
PINS = ("a", "b", "y", "vdd", "gnd")
s, lab = nand()
thin = [q if q != ("metal", 630, 1000, 1440, 1240) else ("metal", 630, 1100, 1440, 1240) for q in s]
lost = [q for q in s if not (q[0] == "contact" and q[1] == 670 and q[2] > 1500)]

for title, shapes, labels in (("correct", s, lab), ("thin wire", thin, lab), ("contacts forgotten", lost, lab)):
    fets = extract(shapes, labels)
    print(f"{title:20s} DRC: {drc(shapes) or 'clean'}   LVS: {'equal' if lvs(fets, wanted, PINS) else 'DIFFERENT'}")
nor = [("n", "a", "gnd", "y", 800, 130), ("n", "b", "gnd", "y", 800, 130), ("p", "a", "vdd", "x", 800, 130), ("p", "b", "x", "y", 800, 130)]
print(f"{'against a NOR':20s} LVS: {'equal' if lvs(extract(s, lab), nor, PINS) else 'DIFFERENT'}")
for t in extract(s, lab): print("  %sMOS  gate %-3s  %s - %s   W = %d nm, L = %d nm" % t)
```

**`Grid`**: the sets of all edges give the lines; `|=` writes the bits of a layer into all tiles of a rectangle. Overlapping rectangles merge by themselves.

**`drc`** walks along each row and measures runs. `zip(*g.m)` turns the grid, so the same code checks the columns.

**`extract`**: four "sheets" are made from the bits. The trick is `sd`: active area *without* polysilicon. The gate cuts the strip into source and drain; nobody has to say where they are. A contact joins the metal with polysilicon or active area below it.

**W and L**: the gate touches source and drain with its two long edges, so W is half of their sum, and L is the area divided by W. This works for bent gates as well.

**`lvs`** is the colouring. `hash` turns the whole neighbourhood into one number; eight rounds are enough for the colour of a pin to travel through a small cell.

**The four tests**: the thin wire breaks a rule but is the right circuit. The forgotten contacts obey all rules, but the circuit is wrong. And the NAND isn't a NOR. Each check finds what the other one can't see.

**Where to go from here.** Add capacitances (area times a constant per layer), and you have a parasitic extraction. The Layout Studio does all this with eleven layers and three metals in about 330 lines: [open it](../layout.html), draw, and look at the same messages from the other side.
:::
