---
title: "How a Circuit Simulator Works"
part: Part II · Devices
focus: ★★☆ Core
time: 8 h
summary: SPICE has been the most important tool of electronics since 1973, and its core fits on two pages. Newton's method for nonlinear parts and how to keep it from exploding; operating point, sweep, AC, transient and noise as five uses of the same matrix; time steps and errors; when it doesn't converge, and what to do. Project - your own simulator with diodes, transistors and time.
---

"No chip without simulation": making a set of masks costs up to many millions, and nobody can solder a wire inside. So everything must be right the first time. The program for it, SPICE, was written by Laurence Nagel at Berkeley. Nearly all of today's simulators descend from it. You already know the main part: the matrix from Module 2 and the time steps from Module 4. Nonlinear parts are still missing.

## 10.1 Newton with stamps

A diode has $I(V)$. At a guess $V_0$, replace it by the tangent:

$$I\approx I(V_0)+g\,(V-V_0),\qquad g = I'(V_0) .$$

That's a conductance $g$ parallel to a current source $I(V_0)-gV_0$. Both can be stamped into the matrix! So:

1. Guess all voltages.
2. Stamp all parts; nonlinear ones with their tangents at the guess.
3. Solve. This gives new voltages.
4. If they differ from the guess: back to 2.

For a transistor there are more tangents: $\partial I_D/\partial V_{GS} = g_m$ and $\partial I_D/\partial V_{DS} = g_{ds}$. These are exactly the small-signal values. So **AC analysis comes for free**: solve the DC problem, keep the last matrix, add $j\omega C$, and solve once for each frequency.

:::exercise One tangent
Write `diode_stamp(v, Is, n)`, returning (g, ieq): the conductance and the current of the replacement source at the guess v, so that the current is g·V + ieq near v. And `solve_series(U, R)`: iterate a diode in series with a resistor from v = 0.6 until the change is below 1e-9. Return (v, number of iterations).

```python starter
import math
VT = 0.02585

def diode_stamp(v, Is=1e-14, n=1.0):
    i = Is * (math.exp(v / (n * VT)) - 1)
    return i / v, 0.0

def solve_series(U, R):
    v = 0.6
    for k in range(1, 200):
        g, ieq = diode_stamp(v)
        new = (U / R - ieq) / (1 / R + g)
        if abs(new - v) < 1e-9:
            return new, k
        v = new
    return v, 200
```

```python solution
import math
VT = 0.02585

def diode_stamp(v, Is=1e-14, n=1.0):
    e = Is * math.exp(v / (n * VT))
    g = e / (n * VT)
    return g, (e - Is) - g * v

def solve_series(U, R):
    v = 0.6
    for k in range(1, 200):
        g, ieq = diode_stamp(v)
        new = (U / R - ieq) / (1 / R + g)
        if abs(new - v) < 1e-9:
            return new, k
        v = new
    return v, 200
```

```python tests
g, ieq = diode_stamp(0.65)
i = lambda v: 1e-14 * (math.exp(v / VT) - 1)
check_close(g * 0.65 + ieq, i(0.65), "the tangent touches the curve", tol=1e-12)
check_close(g, (i(0.6501) - i(0.6499)) / 0.0002, "with the right slope", tol=1e-3)
v, k = solve_series(1.0, 1000)
check_close((1.0 - v) / 1000, i(v), "a solution", tol=1e-9)
check(k <= 12, "in a few steps")
```

**Line by line.** The starter uses $I/V$ (the secant from zero) instead of the tangent. That also finds the solution, but crawls. Newton's method doubles the number of correct digits in each step near the solution.
:::

## 10.2 Why it explodes, and the brakes

Guess 0.6 V, but the linear solution says 3 V. $e^{3/0.026} = 10^{50}$. The next step leads into nowhere. Remedies:

- **Limiting.** Accept only a certain change per step at each junction. SPICE's trick: above a critical voltage don't take the new voltage, but the *logarithm* of it: the voltage at which the tangent's current would flow.
- **gmin.** A tiny conductance ($10^{-12}$ S) parallel to each junction, so that no node hangs in the air.
- **Stepping.** If it fails, make the problem easy: first large gmin, or supply voltage at 10 %. Solve, then change slowly to the real problem, with the last solution as the guess.

**If your simulation doesn't converge**, the reason is in this order: a mistake in the netlist (wrong node, M instead of meg); a node without a DC path; ideal parts without any resistance; missing initial conditions; steps too large.

:::quiz single
In SPICE you write a resistor as `R1 a b 1M`. How large is it?
- [ ] 1 megaohm
- [x] 1 milliohm
- [ ] 1 ohm
- [ ] An error message appears
> SPICE doesn't distinguish upper and lower case: M is milli. A megaohm is `1meg`. Generations of students have searched for this mistake.
:::

## 10.3 Time

For each time step the capacitors and coils become resistors and sources (Module 4), and then follows a full Newton iteration. How large may the step be? The program estimates the error of each step, e.g. from the third derivative, and adapts: small steps at edges, large ones in the calm.

**The trapezoidal rule** is exact to second order, but in rare cases "rings" from step to step: values jump up and down around the right curve. That isn't physics. **Backward Euler** never rings, but adds artificial damping: an ideal LC oscillator dies away.

:::exercise A lossless oscillator
An LC circuit without resistance: $C\dot u = -i,\ L\dot i = u$, start u = 1, i = 0. Write `steps(method, h, n, L, C)` for `"euler"` (backward) and `"trap"`; return the energy after n steps divided by the energy at the start. Solve the two linear equations for the new values.

```python starter
import numpy as np

def steps(method, h, n, L=1.0, C=1.0):
    x = np.array([1.0, 0.0])
    A = np.array([[0, -1 / C], [1 / L, 0]])
    for _ in range(n):
        x = x + h * A @ x
    return (C * x[0] ** 2 + L * x[1] ** 2) / C
```

```python solution
import numpy as np

def steps(method, h, n, L=1.0, C=1.0):
    x = np.array([1.0, 0.0])
    A = np.array([[0, -1 / C], [1 / L, 0]])
    I = np.eye(2)
    if method == "euler":
        M = np.linalg.inv(I - h * A)
    else:
        M = np.linalg.inv(I - h / 2 * A) @ (I + h / 2 * A)
    for _ in range(n):
        x = M @ x
    return (C * x[0] ** 2 + L * x[1] ** 2) / C
```

```python tests
check_close(steps("trap", 0.1, 1000), 1.0, "trapezoidal rule: the energy remains", tol=1e-9)
check(steps("euler", 0.1, 1000) < 1e-3, "backward Euler: the oscillation has died, although there's no resistance")
check_close(steps("euler", 0.1, 1), 1 / 1.01, "one step by hand", tol=1e-9)
check(steps("trap", 5.0, 100) < 1.0001, "stable with huge steps too")
```

**Line by line.** The starter, *forward* Euler, gains energy in every step and explodes. The three methods differ only in where the slope is taken: at the beginning, at the end, or as the mean of both. If your oscillator doesn't start in the simulator (Module 16), think of this first.
:::

## 10.4 What a simulation is worth

A simulator answers exactly the question asked. It doesn't know that

- your resistor burns (check the power yourself),
- the transistor model was made for another region,
- the lines on the board have inductance that you didn't enter,
- the circuit has a second operating point.

**Rule:** calculate by hand first, on a napkin, with 20 % accuracy. Then simulate. If the two differ by more than 30 %, understand why before going on. Those who only simulate turn knobs. Those who calculate design.

And simulate the variation: temperature −40 to 125 °C, supply ±10 %, slow and fast transistors (**corners**), random differences (**Monte Carlo**).

:::quiz multi
Which statements are correct?
- [x] AC analysis uses the circuit linearised at the operating point; so it never shows distortion
- [x] An oscillator that dies in simulation may do so because of the integration method
- [ ] If the simulator finds an operating point, it's the only one
- [x] Newton's method needs a good initial guess
> A flip-flop has three operating points: two stable ones and one in the middle. The simulator likes to find the unstable one.
:::

## Challenge questions

1. **Noise, all at once.** A circuit has 1000 noise sources, and you want the noise at one output. Do you have to solve the system 1000 times per frequency?

:::answer Answer
No: once. The *adjoint* system $A^T\mathbf y = \mathbf e_{out}$ gives in $\mathbf y$ the transfer from *every* place in the circuit to this output. The noise is then $\sum|y_a-y_b|^2S_k$. The same trick gives the derivative of an output with respect to all parameters (*sensitivity*) at the price of one solution. In machine learning it's called backpropagation.
:::

2. **A billion transistors.** Why can't one simulate a complete processor with SPICE?

:::answer Answer
Each time step needs the solution of a system with billions of unknowns, and one needs millions of steps for a microsecond. So one builds *layers of abstraction*: SPICE for single cells, tables of their delays, timing analysis with the tables (Module 29), logic simulation with zeros and ones (Module 24), and programs on models of the instruction set. Each layer is a thousand times faster than the one below it, and trusts it.
:::

## Plan your project: your own SPICE

Extend the solver of Module 2 by capacitors, diodes and MOSFETs, and by time. Simulate a CMOS inverter that drives a capacitor, and compare with the course's simulator.

**What to build.** (1) A list of parts as Python tuples. (2) A function that stamps everything. (3) Newton with a limit on the step. (4) Backward Euler. (5) The comparison.

**Milestones.** Under 80 lines; the delay agrees within a few per cent.

:::answer Full solution with line-by-line explanation
```python
import math
import numpy as np
from tinyspice import Circuit, cross

class Mini:
    def __init__(self, parts):
        self.parts = parts
        names = {n for p in parts for n in p[1] if n != "0"}
        self.node = {n: i for i, n in enumerate(sorted(names))}
        self.V = [p for p in parts if p[0] == "V"]
        self.N = len(self.node) + len(self.V)

    def newton(self, x, t, old=None, h=None):
        ix = lambda n: self.node.get(n, -1)
        for _ in range(200):
            A, z = np.zeros((self.N + 1, self.N + 1)), np.zeros(self.N + 1)      # the last row and column belong to ground
            full = np.append(x, 0.0)
            def cond(a, b, g):
                A[a, a] += g; A[b, b] += g; A[a, b] -= g; A[b, a] -= g
            def source(a, b, i):                            # current i from a to b through the part
                z[a] -= i; z[b] += i
            k = len(self.node)
            for kind, nodes, val in self.parts:
                n = [ix(q) for q in nodes]
                v = full[n]
                if kind == "R":
                    cond(n[0], n[1], 1 / val)
                elif kind == "C" and h:
                    o = np.append(old, 0.0)[n]
                    cond(n[0], n[1], val / h)
                    source(n[0], n[1], -val / h * (o[0] - o[1]))
                elif kind == "V":
                    A[n[0], k] += 1; A[n[1], k] -= 1; A[k, n[0]] += 1; A[k, n[1]] -= 1
                    z[k] += val(t) if callable(val) else val
                    k += 1
                elif kind == "D":
                    e = val * math.exp(min((v[0] - v[1]) / 0.02585, 60))
                    g = e / 0.02585 + 1e-12
                    cond(n[0], n[1], g)
                    source(n[0], n[1], e - val - g * (v[0] - v[1]))
                elif kind in "NP":                          # nodes: drain, gate, source; val = (k, vth, lambda)
                    s = 1 if kind == "N" else -1
                    d, g_, q = n
                    if s * (full[d] - full[q]) < 0:
                        d, q = q, d
                    beta, vth, lam = val
                    ds, ov = s * (full[d] - full[q]), s * (full[g_] - full[q]) - vth
                    i = gm = 0.0; gd = 1e-12
                    if ov > 0:
                        m = 1 + lam * ds
                        core, gm0, gd0 = (ov * ds - ds * ds / 2, ds, ov - ds) if ds < ov else (ov * ov / 2, ov, 0.0)
                        i, gm, gd = beta * core * m, beta * gm0 * m, gd + beta * (gd0 * m + core * lam)
                    cond(d, q, gd)
                    A[d, g_] += gm; A[d, q] -= gm; A[q, g_] -= gm; A[q, q] += gm
                    source(d, q, s * (i - gd * ds - gm * (ov + vth)))
            for i in range(len(self.node)):
                A[i, i] += 1e-12
            new = np.linalg.solve(A[:-1, :-1], z[:-1])
            dx = new - x
            nv = len(self.node)
            dx[:nv] = np.clip(dx[:nv], -0.4, 0.4)           # the brake: only for voltages
            x = x + dx
            if np.abs(dx[:nv]).max() < 1e-7:
                return x
        raise RuntimeError("no convergence")

    def op(self):
        return self.newton(np.zeros(self.N), 0.0)

    def tran(self, stop, h):
        x, out = self.op(), []
        for t in np.arange(1, round(stop / h) + 1) * h:
            x = self.newton(x, t, x, h)
            out.append(x)
        return np.arange(1, len(out) + 1) * h, np.array(out)

d = Mini([("V", ("a", "0"), 5.0), ("R", ("a", "b"), 1000), ("D", ("b", "0"), 1e-14)])
print(f"diode: {d.op()[d.node['b']]:.5f} V, course simulator {Circuit('V1 a 0 5' + chr(10) + 'R1 a b 1k' + chr(10) + 'D1 b 0 DX' + chr(10) + '.model DX D(is=1e-14)', temp=26.83).op()['b']:.5f} V")

pulse = lambda t: 1.2 * min(max((t - 0.1e-9) / 0.05e-9, 0), 1) if t < 1e-9 else 1.2 * (1 - min((t - 1e-9) / 0.05e-9, 1))
inv = Mini([("V", ("vdd", "0"), 1.2), ("V", ("in", "0"), pulse),
            ("N", ("out", "in", "0"), (2e-3, 0.35, 0.1)), ("P", ("out", "in", "vdd"), (1.6e-3, 0.35, 0.1)), ("C", ("out", "0"), 50e-15)])
t, x = inv.tran(2e-9, 2e-12)
out, vin = x[:, inv.node["out"]], x[:, inv.node["in"]]
r = Circuit("""VDD vdd 0 1.2
VIN in 0 pulse(0 1.2 0.1n 0.05n 0.05n 0.85n 5n)
M1 out in 0 0 N w=10u l=1u
M2 out in vdd vdd P w=10u l=1u
C1 out 0 50f
.model N NMOS(vto=0.35 kp=200u lambda=0.1)
.model P PMOS(vto=-0.35 kp=160u lambda=0.1)""").tran(2e-9, 2e-12)
for edge, name in (("fall", "output falls"), ("rise", "output rises")):
    other = "rise" if edge == "fall" else "fall"
    a = cross(t, out, 0.6, edge) - cross(t, vin, 0.6, other)
    b = cross(r.t, r["out"], 0.6, edge) - cross(r.t, r["in"], 0.6, other)
    print(f"{name}: delay {1e12 * a:.1f} ps, course simulator {1e12 * b:.1f} ps")
```

**The extra row and column** for ground are the simplest trick: every stamp may write, and at the end one cuts the last row and column off.

**The MOSFET** swaps drain and source if the voltage is reversed, so that $v_{ds}\geq0$. `s` = ±1 turns a PMOS into an NMOS with negated voltages. The tangents are $g_m$ and $g_d$.

**`np.clip`** is the brake: at most 0.4 V per iteration.

**`tran`** calls Newton for every time step, with the last solution as the guess. So usually 2–4 iterations are enough.

**Reading the results.** The same voltages, and delays within a few per cent. The differences come from the integration method. What the big programs have in addition: sparse matrices, adaptive steps, models with hundreds of parameters, and fifty years of experience with circuits that don't converge.
:::
