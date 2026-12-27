---
title: "Placement and Routing"
part: Part V · The Chip
focus: ★★★ Essential
time: 7 h
summary: A million cells look for their places, and ten million connections for their way. The floorplan; what a good placement is; simulated annealing and the quadratic method; the maze router, and how nets that quarrel learn to give way; congestion. Project - place and route a small circuit yourself and see it as a picture.
---

The netlist says *what* is connected with what. Now everything needs a place. In a modern chip the wires determine speed and power, not the gates. So the placement decides whether the chip becomes good.

## 28.1 The floorplan

First by hand (or with a program and much experience): how large is the core? Where are the pins, the memories, the big blocks? Where does the supply run?

**Utilisation**: cell area divided by core area. 60–80 % is normal; the rest is needed for wires, clock buffers and later repairs. At 95 % the routing fails.

Core area = cell area / utilisation. The rows have the height of the cells (Module 26).

## 28.2 Placement

**The measure**: for each net the smallest rectangle around its pins; half the perimeter is the length that the wire needs at least (**HPWL**). Minimise the sum, with no two cells overlapping.

**Simulated annealing.** Swap two cells at random. If it gets better: keep it. If it gets worse by $\Delta$: keep it nevertheless with the probability $e^{-\Delta/T}$. Start hot (nearly everything is allowed), cool down slowly. So the search gets out of bad valleys, like atoms finding a crystal. Simple, very good for up to some ten thousand cells. *tinychip* does this.

**Quadratic placement.** For millions of cells: put springs in place of the nets and minimise $\sum(x_i-x_j)^2$: a linear system (the same matrix as in Module 2!). The cells then clump in the middle, and one pushes them apart step by step. The newest methods describe density as electric charge, and calculate on graphics cards.

:::exercise Wire length and swapping
Write `hpwl(pos, nets)`: `pos[cell] = (x, y)`, `nets` is a list of lists of cells. And `delta(pos, nets, a, b)`: the change of the length when a and b swap places (without changing `pos`).

```python starter
def hpwl(pos, nets):
    total = 0
    for n in nets:
        for a, b in zip(n, n[1:]):
            total += abs(pos[a][0] - pos[b][0]) + abs(pos[a][1] - pos[b][1])
    return total

def delta(pos, nets, a, b):
    return 0
```

```python solution
def hpwl(pos, nets):
    total = 0
    for n in nets:
        xs, ys = [pos[c][0] for c in n], [pos[c][1] for c in n]
        total += max(xs) - min(xs) + max(ys) - min(ys)
    return total

def delta(pos, nets, a, b):
    touched = [n for n in nets if a in n or b in n]
    new = dict(pos)
    new[a], new[b] = pos[b], pos[a]
    return hpwl(new, touched) - hpwl(pos, touched)
```

```python tests
pos = {"a": (0, 0), "b": (3, 0), "c": (1, 2), "d": (5, 5)}
check(hpwl(pos, [["a", "b"], ["a", "b", "c"]]) == 3 + 5, "bounding boxes")
nets = [["a", "d"], ["b", "c"], ["c", "d"]]
before = hpwl(pos, nets)
d = delta(pos, nets, "a", "c")
pos2 = {**pos, "a": pos["c"], "c": pos["a"]}
check(d == hpwl(pos2, nets) - before and d != 0, "the difference")
check(pos["a"] == (0, 0), "nothing was changed")
```

**Line by line.** For two or three pins HPWL is exactly the length of the shortest possible wire with right angles. Only the nets touched by the swap are recalculated: otherwise annealing would be thousands of times slower.
:::

:::quiz single
An annealer at temperature T = 0 accepts only improvements. What does one get?
- [ ] The best placement, faster
- [x] A local optimum, usually clearly worse
- [ ] Never an end
- [ ] A random placement
> The occasional steps uphill are the whole point.
:::

## 28.3 Routing

The chip is covered with a grid: several layers, each with a preferred direction. Occupied points are walls.

**Lee's algorithm** (1961): let a wave run from the start: all neighbours get 1, their neighbours 2, … until it reaches the goal. Then go back downhill. It finds a shortest way *if one exists*. **A*** is the same with a sense of direction: look first where the distance so far plus the remaining distance is smallest.

**The problem** is the order: the first net takes the best way and blocks the second one.

**Negotiation** (PathFinder, 1995): let all nets take their best way, even across each other. Then make the contested points more expensive, and route again. And again. Nets that have an alternative give way; those that don't, pay. After some rounds nobody quarrels any more. Beautiful, and it's used in nearly all routers.

:::exercise Lee's wave
Write `route(grid, start, goal)`: `grid` is a list of strings, `#` is blocked. Return the list of points (row, column) of a shortest way, or `None`.

```python starter
def route(grid, start, goal):
    path, (r, c) = [start], start
    while (r, c) != goal:
        r += (goal[0] > r) - (goal[0] < r)
        c += (goal[1] > c) - (goal[1] < c)
        path.append((r, c))
    return path
```

```python solution
from collections import deque

def route(grid, start, goal):
    prev, todo = {start: None}, deque([start])
    while todo:
        p = todo.popleft()
        if p == goal:
            path = []
            while p is not None:
                path.append(p)
                p = prev[p]
            return path[::-1]
        r, c = p
        for q in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            if 0 <= q[0] < len(grid) and 0 <= q[1] < len(grid[0]) and grid[q[0]][q[1]] != "#" and q not in prev:
                prev[q] = p
                todo.append(q)
    return None
```

```python tests
g = ["......", ".####.", "....#.", ".##.#.", "......"]
p = route(g, (2, 3), (0, 3))
ok = lambda p: all(abs(a[0] - b[0]) + abs(a[1] - b[1]) == 1 for a, b in zip(p, p[1:])) and all(g[r][c] != "#" for r, c in p)
check(p[0] == (2, 3) and p[-1] == (0, 3) and ok(p), "a legal way")
check(len(p) == 9, "and a shortest one: 8 steps")
check(route(["..#.", "..#."], (0, 0), (0, 3)) is None, "no way: None")
check(len(route(["..."], (0, 0), (0, 2))) == 3, "straight ahead")
```

**Line by line.** `prev` is at the same time the list of visited points and the way back. The queue guarantees that points are visited in the order of their distance: whoever arrives first has arrived by a shortest way.
:::

## 28.4 Congestion and repairs

If too many wires want to go through a region (**congestion**), the router makes detours: longer wires, larger delays. So good placers spread cells where many wires are expected. In practice the steps are repeated: place, estimate, buffer, place again.

Special wires come first: **power grid** (Module 31), **clock** (Module 29), sensitive analog signals (Module 32).

**Antenna effect.** During manufacturing a long piece of metal that's connected only to a gate collects charge from the plasma and can destroy the gate insulator. Remedy: jump to a higher layer near the gate, or add a small diode.

:::quiz multi
Which statements are correct?
- [x] In modern processes wires contribute more to delay than gates
- [x] A core filled to 95 % can hardly be routed
- [ ] A maze router always finds the best solution for all nets together
- [x] In negotiated routing, contested places become more expensive in each round
> It finds the best way for *one* net, given the others.
:::

## Challenge questions

1. **How long are wires?** Rent's rule says: a block of $g$ gates has about $T = t\,g^p$ connections to the outside, $p\approx0.6$–0.7. What follows for the number of wiring layers?

:::answer Answer
For $p>0.5$ the number of connections grows faster than the *perimeter* of the block ($\propto\sqrt g$). So the larger a chip, the longer the mean wire, and the more layers one needs: 5–6 at a million gates, 12–15 today. The upper layers are thicker and wider: for the long distances. If circuits were flat like $p = 0.5$, two layers would be enough for ever.
:::

2. **Machine learning.** In 2021 a learned placer for memories made headlines. What makes the task attractive for it, and what's the difficulty in comparing?

:::answer Answer
Attractive: enormous search space, a clear measure, and simulation costs time. Difficult: classical methods were developed over 40 years; whether the new one is better depends on the test cases, the computing time allowed, the starting point and the tool that does the rest. The claims of that work have been disputed publicly by other researchers. Good practice: open test cases, equal computing time, and final quality (timing, power) instead of only wire length.
:::

## Plan your project: your own place & route

Take a 4-bit adder, let the course tool do the synthesis, and do the rest yourself: placement by annealing on a grid of sites, then routing on two layers (one horizontal, one vertical) with negotiation. Draw the result.

**What to build.** (1) Netlist from `Chip`. (2) Annealing with cooling. (3) A* or Dijkstra with prices. (4) Rounds until no point is used twice. (5) A picture in text form.

**Milestones.** Wire length less than half of the random start; no conflicts.

:::answer Full solution with line-by-line explanation
```python
import heapq
import math
import random
from tinychip import Chip

chip = Chip("module add(input [3:0] a, input [3:0] b, output [4:0] s); assign s = a + b; endmodule")
chip.synthesize(); chip.map_cells()
cells = [c.name for c in chip.cells]
nets = []
for n, (driver, sinks, port) in chip.nets().items():
    pins = [driver.name] if driver else []
    pins += [c.name for c, _ in sinks]
    if len(set(pins)) > 1:
        nets.append(list(dict.fromkeys(pins)))
print(f"{len(cells)} cells, {len(nets)} nets between them")

# ------------------------------------------------- placement
rng = random.Random(3)
side = math.ceil(math.sqrt(len(cells) * 1.3))
sites = [(x, y) for x in range(side) for y in range(side)]
rng.shuffle(sites)
place = dict(zip(cells, sites))
free = sites[len(cells):]
of = {c: [n for n in nets if c in n] for c in cells}

def length(ns):
    t = 0
    for n in ns:
        xs, ys = [place[c][0] for c in n], [place[c][1] for c in n]
        t += max(xs) - min(xs) + max(ys) - min(ys)
    return t

start, T = length(nets), 5.0
while T > 0.05:
    for _ in range(60 * len(cells)):
        a = rng.choice(cells)
        if free and rng.random() < 0.3:                     # move into an empty site
            k = rng.randrange(len(free))
            old = length(of[a])
            place[a], free[k] = free[k], place[a]
            d = length(of[a]) - old
            if d > 0 and rng.random() >= math.exp(-d / T):
                place[a], free[k] = free[k], place[a]
        else:                                               # swap two cells
            b = rng.choice(cells)
            ns = of[a] + [n for n in of[b] if a not in n]
            old = length(ns)
            place[a], place[b] = place[b], place[a]
            d = length(ns) - old
            if d > 0 and rng.random() >= math.exp(-d / T):
                place[a], place[b] = place[b], place[a]
    T *= 0.85
print(f"wire length (HPWL): random {start}, after annealing {length(nets)}")

# ------------------------------------------------- routing: 6 tracks per site, layer 0 horizontal, layer 1 vertical
S = 6
N = side * S
slot = {c: iter([(1, 1), (4, 1), (1, 4), (4, 4), (2, 3)]) for c in cells}
pins = []
for n in nets:
    ps = []
    for c in n:
        dx, dy = next(slot[c])                              # each connection of a cell gets its own point
        ps.append((place[c][0] * S + dx, place[c][1] * S + dy))
    pins.append(ps)
owner = {(x, y, 1): k for k, ps in enumerate(pins) for x, y in ps}
history, use, routes = {}, {}, [set() for _ in nets]

def connect(k, price):
    tree = {(*pins[k][0], 1)}
    for goal in pins[k][1:]:
        dist, prev, heap = {p: 0 for p in tree}, {}, [(0, p) for p in tree]
        while heap:
            d, p = heapq.heappop(heap)
            if d > dist[p]: continue
            if p == (*goal, 1): break
            x, y, z = p
            steps = [(x, y, 1 - z)] + ([(x + 1, y, 0), (x - 1, y, 0)] if z == 0 else [(x, y + 1, 1), (x, y - 1, 1)])
            for q in steps:
                if not (0 <= q[0] < N and 0 <= q[1] < N) or owner.get(q, k) != k: continue
                c = d + (3 if q[2] != z else 1) + history.get(q, 0) + price * use.get(q, 0)
                if c < dist.get(q, 1e9):
                    dist[q], prev[q] = c, p
                    heapq.heappush(heap, (c, q))
        while p not in tree:
            tree.add(p)
            p = prev[p]
    return tree

for turn in range(1, 60):
    for k in range(len(nets)):
        for p in routes[k]: use[p] -= 1
        routes[k] = connect(k, 0.5 * turn)
        for p in routes[k]: use[p] = use.get(p, 0) + 1
    clash = [p for p, u in use.items() if u > 1]
    for p in clash: history[p] = history.get(p, 0) + 1
    if turn < 4 or not clash: print(f"round {turn}: {len(clash)} contested points")
    if not clash: break

points = sum(len(r) for r in routes)
vias = sum((x, y, 0) in r and (x, y, 1) in r for r in routes for x, y in {(p[0], p[1]) for p in r})
print(f"{points} grid points of wire, {vias} vias")
used = [{(x, y) for r in routes for x, y, z in r if z == l} for l in (0, 1)]
pinset = {p for ps in pins for p in ps}
for y in range(N - 1, -1, -1):
    print("".join("o" if (x, y) in pinset else "+" if (x, y) in used[0] and (x, y) in used[1] else "-" if (x, y) in used[0] else "|" if (x, y) in used[1] else " " for x in range(N)))
```

**Annealing.** The temperature falls by 15 % per stage; per stage each cell is tried about 60 times. Empty sites take part: otherwise the cells couldn't move apart.

**`connect`** builds a tree: from the *whole* part connected so far to the next pin. A step along the layer costs 1, a via 3, plus the price of the place.

**Two prices**: `use` (who's there now?) grows with the rounds, `history` remembers where there was quarrelling before. Both together prevent two nets from swapping places for ever.

**The picture**: `-` lower layer, `|` upper layer, `+` both at this place (a via, or two different nets crossing on different layers), `o` pins.

**Reading the results.** Annealing shortens the wires to less than half. The first round has many conflicts, and after some rounds of negotiation there are none left. What *tinychip* does in addition: rows with real cell widths, four layers, pins at the edge, and the design rules. The principle is what you've just written.
:::
