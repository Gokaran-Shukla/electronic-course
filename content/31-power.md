---
title: "Low Power and the Power Grid"
part: Part V · The Chip
focus: ★★☆ Core
time: 6 h
summary: Hundreds of amperes at less than a volt, brought to a billion transistors, and the heat taken away again. Why power limits everything today; the levers, from the algorithm to the transistor; the supply as a network of resistors and what happens when the voltage sags; capacitors, electromigration, heat. Project - calculate the voltage map of a chip and repair it.
---

A modern graphics chip takes 700 W at 0.8 V: nearly 900 A, more than the starter of a truck, through an area of 8 cm². Each milliohm in the supply would cost 0.9 V. That's more than there is. This module is about how it works anyway.

## 31.1 Power is the limit

Per area, a processor gives off more heat than a hotplate (100 W/cm² against 10). It must leave through the back of the chip. In a phone there are only 3–5 W altogether. So the question is no longer "how many transistors fit?", but "how many may switch at the same time?" The rest remains dark (**dark silicon**), and is filled with specialised units that are used only sometimes.

From Module 19: $P = \alpha CV^2f+VI_{leak}$. The levers, from strong to weak:

| Level | Measure | Saves |
|---|---|---|
| algorithm | calculate less, fewer bits, data nearby | 10–100× |
| architecture | specialised units, parallel and slow | 2–10× |
| registers | **clock gating** | 20–50 % |
| supply | several voltages, **DVFS**, **power gating** | 20–60 % |
| cells | high threshold wherever there's time | leakage by 5× |

**Moving data costs more than calculating.** In a 7 nm process, roughly: adding 32 bits 0.03 pJ; reading them from a small memory 0.5 pJ; from external DRAM over 100 pJ. Hence the whole art of AI chips: keep the data near the multiplier.

:::exercise Slow down or race?
A task needs `N` clock cycles and must be finished after `D` seconds. Clock and voltage are coupled: f = fmax·(V − 0.3)/(0.7) for V between 0.4 and 1.0 V. Switching energy per cycle: C·V². Leakage power: V·I0 while switched on; afterwards the block is switched off (power 0). Write `energy(V, N, D, C, fmax, I0)`: return the energy, or `inf` if it takes too long. And `best(N, D, C, fmax, I0)`: the best V in steps of 0.01.

```python starter
def energy(V, N, D, C, fmax, I0):
    return N * C * V ** 2

def best(N, D, C, fmax, I0):
    return 1.0
```

```python solution
def energy(V, N, D, C, fmax, I0):
    f = fmax * (V - 0.3) / 0.7
    t = N / f
    return N * C * V ** 2 + V * I0 * t if t <= D * (1 + 1e-9) else float("inf")

def best(N, D, C, fmax, I0):
    return min((round(0.4 + 0.01 * k, 2) for k in range(61)), key=lambda V: energy(V, N, D, C, fmax, I0))
```

```python tests
a = dict(N=1e9, C=1e-9, fmax=2e9)
check(best(D=0.5, I0=0.0, **a) == 1.0, "no time to lose: full speed")
check(best(D=1.0, I0=0.0, **a) == 0.65, "twice the time: as slow as allowed")
check_close(energy(0.65, D=1.0, I0=0.0, **a) / energy(1.0, D=1.0, I0=0.0, **a), 0.4225, "less than half the energy")
v = best(D=100, I0=0.5, **a)
check(0.4 < v < 0.7, f"with leakage and endless time: {v} V, not the lowest")
```

**Line by line.** Without leakage, the slower the better: just in time. With leakage each second costs, and below a certain voltage the task gets *more* expensive again: the **minimum-energy point**. Phones do both: slow down where possible, and otherwise finish quickly and switch off (*race to idle*).
:::

## 31.2 The grid

The supply comes through hundreds to thousands of contacts (bumps) spread over the surface and goes down through all metal layers: thick wide wires at the top, a finer grid below, the rails in the rows at the bottom. All of this is a network of resistors. The cells draw current from it.

$$G\,\mathbf v = \mathbf i\qquad\text{(Module 2, with }10^7\text{ to }10^9\text{ nodes)}$$

The difference to the target is the **IR drop**. Allowed: some 3–5 % each for supply and ground. Where the voltage is lower, the gates are slower, and the timing analysis was wrong.

**How does one solve something so large?** The matrix is symmetric and positive definite, with five entries per row. The **conjugate gradient** method needs only products "matrix times vector" and gets close in some hundred steps.

:::exercise A row of cells
A rail with n nodes in a chain, resistance `r` between neighbours, supplied at the left end (node 0 at V) and, if `both` is true, at the right end too (node n−1). Each inner node draws the current `i`. Write `rail(n, r, i, V, both)`: the array of node voltages. (Set up and solve the linear system; without `both`, the last node also draws i.)

```python starter
import numpy as np

def rail(n, r, i, V, both=False):
    return V - r * i * np.arange(n)
```

```python solution
import numpy as np

def rail(n, r, i, V, both=False):
    A, b = np.zeros((n, n)), np.full(n, -i, dtype=float)
    for k in range(n - 1):
        g = 1 / r
        A[k, k] += g; A[k + 1, k + 1] += g
        A[k, k + 1] -= g; A[k + 1, k] -= g
    for k in [0, n - 1] if both else [0]:
        A[k] = 0
        A[k, k], b[k] = 1, V
    return np.linalg.solve(A, b)
```

```python tests
import numpy as np
v = rail(11, 1.0, 1e-3, 1.0)
check_close(1.0 - v[-1], 55e-3, "fed from one side: r·i·(1 + 2 + … + 10)", tol=1e-9)
w = rail(11, 1.0, 1e-3, 1.0, both=True)
check(np.argmin(w) == 5, "fed from both sides: worst in the middle")
check_close((1 - w.min()) / (1 - v.min()), 12.5 / 55, "less than a quarter of the drop", tol=1e-6)
check_close(1 - rail(21, 1.0, 1e-3, 1.0)[-1], 0.21, "twice as long: four times the drop", tol=1e-9)
```

**Line by line.** The drop grows with the *square* of the length. So many feeding points are more important than thick wires. That's the reason for contacts over the *whole* surface (*flip chip*) instead of only at the edge.
:::

:::quiz single
Where does a processor's voltage usually sag most?
- [ ] At the edge of the chip
- [x] Where many active gates lie far from the next supply contact
- [ ] In the clock buffers only
- [ ] The same everywhere
> IR drop is current times resistance: both together count.
:::

## 31.3 Sudden loads

If a unit wakes up, the current jumps within a nanosecond. The inductance of the package holds against it: $\Delta V = L\,dI/dt$. With 10 pH and 50 A/ns that would be 0.5 V. **Decoupling capacitors** help out: on the chip (every empty place is filled with them), in the package, on the board. Each is responsible for its own time range: ns, tens of ns, µs (Module 35). That's why units are woken up in steps, not at once.

**Power gating**: a wide transistor (*sleep transistor*) cuts off an unused block. Before that, important states must be saved, and the outputs must be held at defined values (*isolation cells*).

## 31.4 Wear

**Electromigration**: electrons knock metal atoms along with them. At too high a current density the wire thins out until it breaks. Black's formula: $MTTF\propto J^{-2}e^{E_a/kT}$. So wires with constant direction of current (supply!) need a minimum width, and 10 °C more cost half of the lifetime.

Transistors age as well (their threshold rises by 10–50 mV in ten years). One designs with reserve.

**Heat**: $T = T_{ambient}+R_{th}P$. With 0.2 K/W a processor of 200 W gets 40 °C warmer than the air. And leakage grows with temperature, which makes it warmer still.

:::quiz multi
Which statements are correct?
- [x] Halving the voltage reduces the switching energy to a quarter
- [x] A longer rail with the same current per cell has a drop that grows with the square of its length
- [ ] Decoupling capacitors reduce the constant IR drop
- [x] Fetching data from external memory costs far more energy than calculating with them
> For constant currents, capacitors have no effect.
:::

## Challenge questions

1. **The supply from the back.** The newest processes bring the supply to the transistors from the *back* of the wafer. What are the advantages, what's difficult?

:::answer Answer
In front, supply and signals no longer compete for the same metal layers: more room, shorter signal wires; behind, wide thick wires with a small IR drop. Difficult: the wafer must be ground down to less than a micrometre and turned over; tiny contacts must meet the transistors from behind; the heat can no longer leave directly through the silicon; and in fault analysis one can no longer look at the transistors from behind.
:::

2. **How low can one go?** The theoretical minimum for erasing a bit is $kT\ln2$ (Landauer). How far are we from it?

:::answer Answer
$kT\ln2 = 2.9\cdot10^{-21}$ J at 300 K. A gate switching 0.1 fF at 0.7 V needs $5\cdot10^{-17}$ J: about 17 000 times as much. The limit is therefore not Landauer but reliability and speed: the signal must be far above the thermal noise ($CV^2\gg kT$), and leakage punishes slowness. A neuron in the brain, by the way, uses some $10^{-13}$ J per synaptic event... and gets by with 20 W for everything.
:::

## Plan your project: the voltage map

A chip of 40 × 40 grid nodes, 0.4 Ω between neighbours, 0.8 V. In total it draws 2.4 A, a quarter of this in a hot spot of 8 × 8 nodes. The supply contacts (0.05 Ω each) sit first only at the edge. Calculate the map with your own conjugate gradient solver, then distribute contacts over the surface, then place the same number better.

**What to build.** (1) Matrix-free product. (2) CG. (3) Three arrangements of contacts. (4) A map in text form.

**Milestones.** Worst drop below 5 % with only 16 contacts.

:::answer Full solution with line-by-line explanation
```python
import numpy as np

N, g, VDD = 40, 1 / 0.4, 0.8
load = np.full((N, N), 1.8 / (N * N - 64))
load[24:32, 6:14] = 0.6 / 64                                # the hot spot

def solve(pads, gp=1 / 0.05, tol=1e-9):
    P = np.zeros((N, N))
    for r, c in pads:
        P[r, c] += gp
    deg = np.full((N, N), 4.0)                              # number of neighbours
    deg[0] -= 1; deg[-1] -= 1; deg[:, 0] -= 1; deg[:, -1] -= 1
    D = g * deg + P
    def A(x):                                               # the matrix, without ever storing it
        y = D * x
        y[1:] -= g * x[:-1]; y[:-1] -= g * x[1:]
        y[:, 1:] -= g * x[:, :-1]; y[:, :-1] -= g * x[:, 1:]
        return y
    x = np.zeros((N, N))                                    # x: how far each node lies below VDD
    r = load.copy()                                         # residual of A x = load
    z = r / D
    p, rz, steps = z.copy(), (r * z).sum(), 0
    while np.sqrt((r * r).sum()) > tol * np.sqrt((load ** 2).sum()):
        q = A(p)
        a = rz / (p * q).sum()
        x += a * p
        r -= a * q
        z = r / D
        new = (r * z).sum()
        p, rz, steps = z + new / rz * p, new, steps + 1
    return x, steps

def show(name, pads, picture=False):
    drop, steps = solve(pads)
    at = np.unravel_index(drop.argmax(), drop.shape)
    print(f"{name:34s} {len(pads):3d} contacts: worst drop {1000 * drop.max():5.0f} mV = {100 * drop.max() / VDD:4.1f} % at {tuple(map(int, at))}, {steps} CG steps")
    if picture:
        marks = " .:-=+*#%@"
        for r in range(0, N, 2):
            print("   " + "".join("O" if any((r + a, c) in pads for a in (0, 1)) else marks[min(9, int(drop[r, c] / VDD * 100))] for c in range(N)))
        print("   each step of the scale: 1 %, O = contact")
    return drop

edge = [(0, c) for c in range(4, 40, 8)] + [(39, c) for c in range(4, 40, 8)] + [(r, 0) for r in (10, 20, 30)] + [(r, 39) for r in (10, 20, 30)]
show("only at the edge", edge, picture=True)
grid = [(r, c) for r in (4, 14, 25, 35) for c in (4, 14, 25, 35)]
show("4 x 4 over the surface", grid)

pads = list(grid)                                           # move each contact by one step as long as it helps
def quality(ps):
    d = solve(ps, tol=1e-5)[0]
    return d.max() + 0.02 * d.mean()
best = quality(pads)
for step in (3, 1):
    changed = True
    while changed:
        changed = False
        for k in range(len(pads)):
            for dr, dc in ((step, 0), (-step, 0), (0, step), (0, -step)):
                q = (pads[k][0] + dr, pads[k][1] + dc)
                if 0 <= q[0] < N and 0 <= q[1] < N and q not in pads:
                    trial = pads[:k] + [q] + pads[k + 1:]
                    v = quality(trial)
                    if v < best - 1e-6:
                        pads, best, changed = trial, v, True
show("the same 16, moved", pads, picture=True)
```

**The unknown** is the *drop* instead of the voltage: then VDD disappears from the equations, and the right-hand side is simply the current.

**`A`** never builds the matrix with 1600 × 1600 entries. Shifted arrays give the neighbours. This is how systems with a billion nodes are solved.

**`z = r / D`** is the simplest preconditioner (Jacobi): it helps because the nodes with contacts have much larger diagonal entries.

**The improvement** is a simple descent. Real tools place contacts and wires together with the cells.

**Reading the results.** Contacts at the edge leave the inside of the chip and above all the hot spot undersupplied: more than 10 % drop, and the logic there would be 20 % slower. Spread over the surface, the same number gives a fraction. Moved towards the hot spot, it gets better again, below the goal. The map shows it at once: it's also the picture that chip designers hang on the wall.
:::
