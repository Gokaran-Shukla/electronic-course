---
title: "Kirchhoff's Laws and How to Solve Any Circuit"
part: Part I · Circuits
focus: ★★★ Essential
time: 6 h
summary: Two laws and one method are enough for every circuit with resistors and sources. Kirchhoff's current and voltage laws; nodal analysis step by step; the matrix that comes out, and how to fill it by looking at the circuit; voltage sources and modified nodal analysis; checking results. Project - write a circuit solver in fifty lines, the core of every simulator.
---

With series and parallel alone one gets stuck quickly: a bridge of five resistors is neither. Now comes a method that always works, for three resistors as well as for a million. It's the one that every simulator uses.

## 2.1 The two laws

**Current law (KCL).** At each node, what flows in flows out again: $\sum I = 0$. Charge can't pile up in a wire.

**Voltage law (KVL).** Once around any loop, the voltages add up to zero: $\sum U = 0$. Whoever returns to the starting point is at the same height as before.

A **node** is a piece of the circuit in which everything is connected by ideal wires. However long and branched the wire is, it's *one* node, with *one* voltage.

## 2.2 Nodal analysis

The idea: take the *node voltages* as the unknowns. Then the voltage law is fulfilled by itself, since each branch voltage is a difference of two node voltages. Only the current law remains, one equation for each node.

1. Choose a ground node: 0 V.
2. Name the voltages of the others $v_1,v_2,\dots$
3. For each node write: the sum of all currents *leaving* it is zero. Through a resistor between 1 and 2 the current $(v_1-v_2)/R$ leaves node 1.
4. Solve.

**Example.** 10 V through 1 kΩ to node $a$; from there 2 kΩ to ground and 1 kΩ to node $b$; from $b$ 1 kΩ to ground. In kΩ and mA:

$$a:\ \frac{v_a-10}1+\frac{v_a}2+\frac{v_a-v_b}1 = 0,\qquad b:\ \frac{v_b-v_a}1+\frac{v_b}1 = 0 .$$

From the second: $v_b = v_a/2$. Into the first: $2.5v_a-0.5v_a = 10$, so $v_a = 5$ V and $v_b = 2.5$ V.

**Always check.** Currents: into $a$ flow 5 mA, out go 2.5 mA + 2.5 mA. ✓

## 2.3 The matrix by looking

Sort the equations by the unknowns, and a pattern appears:

$$G\,\mathbf v = \mathbf i,\qquad G_{kk} = \text{sum of all conductances at node }k,\qquad G_{kl} = -(\text{conductance between }k\text{ and }l),$$

and $i_k$ is the current that sources push *into* node $k$. So one can fill the matrix without writing equations. Each resistor adds a small **stamp**:

$$\begin{array}{c|cc}&a&b\\\hline a&+g&-g\\b&-g&+g\end{array}$$

A program goes through the list of parts, adds each stamp, and lets a linear solver do the rest. That's all.

:::exercise Resistors and current sources
Write `solve(n, resistors, currents)`. Nodes are numbered 0 to n, with 0 as ground. `resistors` is a list of (a, b, R), `currents` a list of (a, b, I): the current I flows from node a *through the source* to node b. Return an array with the voltages of the nodes 0 to n.

```python starter
import numpy as np

def solve(n, resistors, currents):
    G, i = np.zeros((n + 1, n + 1)), np.zeros(n + 1)
    for a, b, R in resistors:
        G[a, a] += 1 / R
        G[b, b] += 1 / R
    for a, b, I in currents:
        i[b] += I
    v = np.zeros(n + 1)
    v[1:] = np.linalg.solve(G[1:, 1:], i[1:])
    return v
```

```python solution
import numpy as np

def solve(n, resistors, currents):
    G, i = np.zeros((n + 1, n + 1)), np.zeros(n + 1)
    for a, b, R in resistors:
        g = 1 / R
        G[a, a] += g
        G[b, b] += g
        G[a, b] -= g
        G[b, a] -= g
    for a, b, I in currents:
        i[a] -= I
        i[b] += I
    v = np.zeros(n + 1)
    v[1:] = np.linalg.solve(G[1:, 1:], i[1:])
    return v
```

```python tests
import numpy as np
check_close(solve(1, [(1, 0, 1000)], [(0, 1, 1e-3)]), [0, 1], "1 mA through 1 kΩ: 1 V")
v = solve(2, [(1, 0, 1e3), (1, 0, 2e3), (1, 2, 1e3), (2, 0, 1e3)], [(0, 1, 10e-3)])
check_close(v, [0, 5, 2.5], "the example, with 10 V and 1 kΩ replaced by 10 mA and 1 kΩ", tol=1e-9)
v = solve(3, [(1, 2, 100), (1, 3, 200), (2, 3, 500), (2, 0, 300), (3, 0, 400)], [(0, 1, 0.01)])
leave = v[2] / 300 + v[3] / 400
check_close(leave, 0.01, "a bridge: what goes in comes out again", tol=1e-9)
v = solve(2, [(1, 0, 100), (2, 0, 100)], [(1, 2, 0.02)])
check_close(v, [0, -2, 2], "a source between two nodes")
```

**Line by line.** Four entries per resistor: that's the stamp. The ground row and column are left out at the end, because the ground voltage is known. Without this the matrix would be singular: one could lift all the voltages by the same amount without changing any current.
:::

## 2.4 Voltage sources: MNA

An ideal voltage source has no conductance. Its current is unknown, its voltage known. **Modified nodal analysis** (Ho, Ruehli and Brennan, 1975) makes the *current* an additional unknown and adds one equation:

$$\begin{pmatrix}G&B\\B^T&0\end{pmatrix}\begin{pmatrix}\mathbf v\\\mathbf j\end{pmatrix} = \begin{pmatrix}\mathbf i\\\mathbf u\end{pmatrix} .$$

The new column says "the current $j$ leaves node $a$ and enters node $b$", the new row says "$v_a-v_b = U$". With the same trick one includes inductors and controlled sources. All SPICE programs work like this.

:::quiz single
A circuit has 7 nodes including ground, 12 resistors and 2 voltage sources. How large is the MNA system?
- [ ] 12 × 12
- [ ] 7 × 7
- [x] 8 × 8
- [ ] 14 × 14
> 6 unknown node voltages and 2 unknown source currents. The resistors add no unknowns.
:::

## 2.5 When there's no solution

- **A loop of voltage sources** (two batteries of 9 V and 12 V directly in parallel): contradiction. In reality the internal resistances limit an enormous current.
- **A node without a path to ground**: its voltage is undetermined. In a simulator this appears as "singular matrix". Add a very large resistor.
- **Mistakes in thinking.** Check the power: what the sources give, the resistors must take, $\sum U I = 0$ over all the parts (*Tellegen's theorem*). If that's wrong, the solution is wrong.

:::exercise Check a solution
Write `power_balance(v, resistors, sources)`: `v` are the node voltages; `resistors` as before; `sources` a list of (a, b, j): j is the current that flows from node a through the source to node b. Return (power taken by the resistors, power given by the sources).

```python starter
def power_balance(v, resistors, sources):
    taken = sum((v[a] - v[b]) / R for a, b, R in resistors)
    given = sum((v[a] - v[b]) * j for a, b, j in sources)
    return taken, given
```

```python solution
def power_balance(v, resistors, sources):
    taken = sum((v[a] - v[b]) ** 2 / R for a, b, R in resistors)
    given = sum((v[b] - v[a]) * j for a, b, j in sources)
    return taken, given
```

```python tests
from tinyspice import Circuit
t, g = power_balance([0, 9], [(1, 0, 90)], [(0, 1, 0.1)])
check_close([t, g], [0.9, 0.9], "9 V, 0.1 A")
c = Circuit("V1 1 0 12\nR1 1 2 100\nR2 2 0 200\nR3 2 3 50\nV2 3 0 5")
r = c.op()
v = [0, r["1"], r["2"], r["3"]]
t, g = power_balance(v, [(1, 2, 100), (2, 0, 200), (2, 3, 50)], [(0, 1, -r.i("V1")), (0, 3, -r.i("V2"))])
check_close(t, g, "two batteries: one of them is being charged, and the balance still holds", tol=1e-9)
check(-r.i("V2") * 5 < 0, "the 5 V battery takes power")
```

**Line by line.** A source gives power if its current leaves at the plus pole, so if it flows *upwards* through the source. SPICE counts the current of a source from plus to minus *through* the source, therefore the minus sign.
:::

:::quiz multi
Which statements are correct?
- [x] The conductance matrix of a circuit with resistors only is symmetric
- [x] A long wire with ten branches is one single node
- [ ] A battery always gives power
- [x] The choice of the ground node doesn't change any branch current
> A battery that's being charged takes power.
:::

## Challenge questions

1. **A cube of resistors.** The twelve edges of a cube are resistors of 1 Ω each. What's the resistance between two opposite corners?

:::answer Answer
Use the symmetry: 1 A enters at one corner and divides equally into three edges (1/3 A each), then each into two (1/6 A), then three meet again (1/3 A). Along one path: $1/3+1/6+1/3 = 5/6$. So $R = 5/6\ \Omega$. Test it with your `solve`: 8 nodes, 12 entries. Symmetry saves work, but the matrix doesn't need it.
:::

2. **A million nodes.** The power grid of a chip has $10^7$ nodes. A full matrix would have $10^{14}$ entries. How can one still solve it?

:::answer Answer
Each node is connected to about 4 others, so nearly all entries are zero. One stores only the others (a *sparse* matrix): $5\cdot10^7$ numbers. Solvers for such matrices choose a good order of elimination, or work iteratively. The matrix is symmetric and positive definite, so the conjugate gradient method works (see the course on parallel computing). Module 31 does it for a small grid.
:::

## Plan your project: a circuit solver

Write a function that reads a netlist as text with R, V and I, and gives all node voltages and source currents. Compare with the simulator of the course, for the Wheatstone bridge.

**What to build.** (1) The reader: each line is `name node node value`. (2) Numbering the nodes. (3) The stamps. (4) The comparison. (5) An application: which resistance change does a bridge with 5 V turn into 1 mV?

**Milestones.** Agreement to at least 9 digits.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, value

def solve(netlist):
    parts = [ln.split() for ln in netlist.strip().splitlines()]
    nodes = {n: k for k, n in enumerate(sorted({x for p in parts for x in p[1:3]} - {"0"}))}
    sources = [p[0] for p in parts if p[0][0] == "V"]
    N, M = len(nodes), len(sources)
    A, z = np.zeros((N + M, N + M)), np.zeros(N + M)
    for name, a, b, val in parts:
        i, j, x = nodes.get(a), nodes.get(b), value(val)
        if name[0] == "R":
            for p, q, s in ((i, i, 1), (j, j, 1), (i, j, -1), (j, i, -1)):
                if p is not None and q is not None:
                    A[p, q] += s / x
        elif name[0] == "I":
            if i is not None: z[i] -= x
            if j is not None: z[j] += x
        else:
            k = N + sources.index(name)
            for p, s in ((i, 1), (j, -1)):
                if p is not None:
                    A[p, k] += s
                    A[k, p] += s
            z[k] = x
    s = np.linalg.solve(A, z)
    return {n: s[k] for n, k in nodes.items()}, {n: s[N + k] for k, n in enumerate(sources)}

def bridge(dR):
    return f"""V1 top 0 5
R1 top l 1k
R2 l 0 1k
R3 top r 1k
R4 r 0 {1000 + dR}
R5 l r 10meg"""

v, i = solve(bridge(100))
ref = Circuit(bridge(100)).op()
for n in v:
    print(f"{n:4s} {v[n]:.9f} V   simulator {ref[n]:.9f} V")
print(f"source current {1000 * i['V1']:.6f} mA (negative: it flows out of the plus pole)")

for dR in (0, 0.1, 1, 10):
    v, _ = solve(bridge(dR))
    print(f"R4 changed by {dR:4.1f} ohm: bridge voltage {1000 * (v['r'] - v['l']):8.4f} mV")
```

**`nodes`** gives each name except "0" a number.

**The four entries** of a resistor are written as (row, column, sign). Whatever touches ground is left out.

**The voltage source** gets its own row and column behind the nodes.

**Reading the results.** Your fifty lines agree with the big program. The bridge turns a change of 1 Ω in 1000 into about 1.25 mV, and gives *zero* when nothing changes. That's why it's used in scales and pressure sensors: one measures the small change itself, not a small change of a large value.
:::
