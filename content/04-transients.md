---
title: "Capacitors, Inductors and Time"
part: Part I · Circuits
focus: ★★★ Essential
time: 7 h
summary: Until now nothing took any time. Capacitors store charge, inductors store current, and both make circuits remember. The two laws; the RC circuit solved, and the time constant that decides the speed of every chip; the RL circuit and the spark when switching off; the RLC circuit that rings; and how a computer solves such circuits step by step. Project - drive a relay without killing the transistor.
---

A resistor reacts at once. But a flash needs seconds to load, a lamp goes out slowly, a radio finds one station among many. For all this one needs parts with a memory.

## 4.1 The capacitor

Two conducting plates with an insulator between them store charge in proportion to the voltage:

$$Q = C\,U,\qquad\boxed{\;I = C\,\frac{dU}{dt}\;},\qquad W = \tfrac12CU^2 .$$

Unit: farad (F). Usual values: 1 pF to 1000 µF. For plates $C = \varepsilon A/d$.

Three consequences to remember:

- **The voltage of a capacitor can't jump.** That would need an infinite current.
- With DC, after some time, no current flows: a gap.
- For quick changes it's nearly a wire.

On a chip *everything* is a capacitor: each gate, each wire. Charging them is the work of a computer.

## 4.2 The RC circuit

A capacitor is charged through a resistor from the voltage $U_0$. Current law: $\frac{U_0-u}R = C\frac{du}{dt}$. Solution, starting at $u = 0$:

$$\boxed{\;u(t) = U_0\left(1-e^{-t/\tau}\right),\qquad\tau = RC\;}$$

The **time constant** $\tau$: after $1\tau$ 63 %, after $3\tau$ 95 %, after $5\tau$ 99.3 %. In general, for any circuit with one capacitor: *final value + (initial value − final value) · e^(−t/τ)*, with $\tau = R_{th}C$, where $R_{th}$ is what the capacitor sees.

:::widget schematic RC: charging a capacitor
:::

**The 0.69 of the digital world.** A gate switches at half the voltage. $u = U_0/2$ is reached at $t = \tau\ln2 = 0.69\,RC$. This formula determines the speed of a processor (Module 19).

:::exercise When does it get there?
Write `u(t, U0, U1, R, C)`: the voltage of a capacitor that starts at `U0` and is charged through R towards `U1`. And `t_reach(level, U0, U1, R, C)`: the time at which `level` is reached.

```python starter
from math import exp, log

def u(t, U0, U1, R, C):
    return U1 * (1 - exp(-t / (R * C)))

def t_reach(level, U0, U1, R, C):
    return R * C * level / U1
```

```python solution
from math import exp, log

def u(t, U0, U1, R, C):
    return U1 + (U0 - U1) * exp(-t / (R * C))

def t_reach(level, U0, U1, R, C):
    return R * C * log((U1 - U0) / (U1 - level))
```

```python tests
check_close(u(0, 2, 5, 1e3, 1e-6), 2, "it starts where it was")
check_close(u(1e-3, 0, 5, 1e3, 1e-6), 5 * (1 - exp(-1)), "after one time constant: 63 %")
check_close(t_reach(0.6, 0, 1.2, 1e3, 10e-15), 0.693147e-11, "half: 0.69 RC", tol=1e-16)
check_close(t_reach(1, 5, 0, 10e3, 1e-6), 10e-3 * log(5), "discharging from 5 V to 1 V", tol=1e-9)
from tinyspice import Circuit, cross
r = Circuit("V1 a 0 pulse(1 4 0 1n 1n 1 2)\nR1 a b 2.2k\nC1 b 0 47n").tran(5e-4, 1e-6)
check_close(t_reach(3, 1, 4, 2200, 47e-9) * 1e6, cross(r.t, r["b"], 3) * 1e6, "the simulator agrees (in µs)", tol=0.05)
```

**Line by line.** Start and goal are arbitrary; only their *difference* decays. Solving for t gives the logarithm. A small exercise with large consequences: timers, debouncing of switches and reset circuits are calculated like this.
:::

## 4.3 The inductor

A coil stores energy in its magnetic field. The voltage at it is proportional to the *change* of the current:

$$\boxed{\;U = L\,\frac{dI}{dt}\;},\qquad W = \tfrac12LI^2 .$$

Unit: henry (H). It's the mirror image of the capacitor:

- **The current of an inductor can't jump.**
- With DC it's a wire; for quick changes a gap.
- With a resistor: $\tau = L/R$.

**The spark.** What happens if one interrupts the current of a coil? $dI/dt$ is enormous, and so is the voltage: hundreds or thousands of volts. In a car this ignites the petrol, and in your circuit it kills the transistor. Remedy: a **flyback diode** parallel to the coil, through which the current can run out.

:::quiz single
A relay coil carries 100 mA. The transistor switches off within 1 µs. L = 100 mH, no protection diode. Which voltage arises?
- [ ] 10 V
- [ ] 100 V
- [x] In theory 10 000 V; the transistor breaks down long before
- [ ] None, since no current flows any more
> L·ΔI/Δt = 0.1 · 0.1 / 10⁻⁶ = 10⁴ V.
:::

## 4.4 RLC: ringing

A capacitor and an inductor push energy back and forth, like a pendulum. The resistor takes some of it each time. In series:

$$\ddot u+\frac RL\dot u+\frac1{LC}u = \frac{U_0}{LC},\qquad\omega_0 = \frac1{\sqrt{LC}},\qquad Q = \frac1R\sqrt{\frac LC} .$$

The **quality factor** $Q$ decides: for $Q>\frac12$ it rings, at $Q = \frac12$ it goes to the goal as fast as possible without overshoot, below that it creeps. One sees about $Q$ oscillations.

:::widget schematic RLC: ringing
:::

Every wire has inductance (about 1 nH per mm) and every input a capacitance. So fast digital edges *always* ring a little (Module 35).

## 4.5 How a computer does it

Time goes in small steps $h$. Replace the derivative by a difference. For the capacitor with **backward Euler**:

$$i_{n+1} = C\,\frac{u_{n+1}-u_n}h = \underbrace{\frac Ch}_{G}\,u_{n+1}-\underbrace{\frac Ch\,u_n}_{I} .$$

But that's a conductance $G$ parallel to a current source $I$! So in each time step a capacitor becomes a resistor and a source with known values: the **companion model**. And resistors with sources you can already solve.

:::exercise Step by step
Simulate an RC circuit with backward Euler: source voltage `us` (an array, one value per step), start at 0. For each step solve the node equation $\frac{u_{n+1}-us_{n+1}}R+\frac Ch(u_{n+1}-u_n) = 0$. Return the array of u (same length as `us`; the first value belongs to the end of the first step).

```python starter
import numpy as np

def rc(us, R, C, h):
    u, out = 0.0, []
    for s in us:
        u = u + h / (R * C) * (s - u)
        out.append(u)
    return np.array(out)
```

```python solution
import numpy as np

def rc(us, R, C, h):
    G, u, out = C / h, 0.0, []
    for s in us:
        u = (s / R + G * u) / (1 / R + G)
        out.append(u)
    return np.array(out)
```

```python tests
import numpy as np
t = np.arange(1, 1001) * 1e-6
check_close(rc(np.ones(1000), 1e3, 1e-7, 1e-6), 1 - np.exp(-t / 1e-4), "close to the exact solution", tol=3e-3)
y = rc(np.ones(5), 1e3, 1e-9, 1e-5)
check(np.all(np.diff(y) >= 0) and abs(y[-1] - 1) < 1e-3, "steps ten times larger than the time constant: still stable")
check_close(rc(np.array([1.0]), 1.0, 1.0, 1.0), [0.5], "one step by hand")
```

**Line by line.** The starter is *forward* Euler: it takes the slope at the beginning of the step. With $h>2RC$ it explodes. In a chip there are time constants from femtoseconds to milliseconds at the same time (a *stiff* problem). Only methods that solve for the *new* value survive that. SPICE uses the trapezoidal rule, which is more exact than backward Euler and just as stable.
:::

:::quiz multi
What can't jump?
- [x] The voltage at a capacitor
- [ ] The current through a capacitor
- [x] The current through an inductor
- [ ] The voltage at a resistor
> What's tied to stored energy can't jump: ½CU² and ½LI².
:::

## Challenge questions

1. **Where did the energy go?** Charging a capacitor through a resistor from a source $U$: the source gives $QU = CU^2$, the capacitor gets $\frac12CU^2$. Does a smaller resistor help?

:::answer Answer
No! The loss is $\int RI^2dt = \int R\frac{U^2}{R^2}e^{-2t/RC}dt = \frac12CU^2$, independent of $R$. A smaller resistor means a larger current for a shorter time. That's why each switching of a logic gate costs the energy $CU^2$ per cycle, no matter how good the transistors are (Module 19). Only charging slowly in steps, or through an inductor (Module 17), reduces the loss.
:::

2. **A forgotten capacitor.** A capacitor of 470 µF in an old device is charged to 325 V. How dangerous is that? How long does a resistor of 100 kΩ need to make it safe (below 50 V)?

:::answer Answer
Energy: $\frac12\cdot470\cdot10^{-6}\cdot325^2 = 25$ J. That can be deadly. Discharge: $t = RC\ln(325/50) = 47\ \text s\cdot1.87 = 88$ s. The resistor has at first $325^2/10^5 = 1.1$ W: too much for a small one. Such *bleeder resistors* belong into every power supply. And one measures before touching, always.
:::

## Plan your project: switch a relay

A relay coil (12 V, 200 Ω, 150 mH) is switched by a transistor, here a simple switch. Simulate switching off (a) without protection, (b) with a diode, (c) with a diode and a Zener diode of 24 V in series. Compare the highest voltage at the switch and the time until the current has fallen to 10 % (the relay then lets go).

**What to build.** (1) The netlist with a switch controlled by a pulse. (2) Three variants. (3) The evaluation.

**Milestones.** (a) More than a thousand volts. (b) Only 13 V, but slow. (c) A good compromise.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit

def relay(protection):
    return Circuit(f"""
    V1 bat 0 12
    R1 bat x 200
    L1 x sw 150m
    S1 sw 0 g 0 SWM
    Cp sw 0 100p
    VG g 0 pulse(1 0 4m 100n 100n 1 2)
    {protection}
    .model SWM SW(ron=0.1 roff=10meg vt=0.5 vh=0.1)
    .model DX D(is=1n n=1.6)
    .model DZ D(is=1n n=1.6 bv=24)
    """)

for name, p in (("no protection   ", ""), ("diode           ", "D1 sw bat DX"), ("diode and Zener ", "D1 sw z DX\nD2 bat z DZ")):
    c = relay(p)
    r = c.tran(6e-3, 2e-6)
    after = r.t > 4e-3
    i = r.i("L1")
    peak = r["sw"][after].max()
    k = np.flatnonzero(after & (np.abs(i) < 0.1 * i[r.t < 4e-3][-1]))[0]
    print(f"{name} current before: {1000 * i[r.t < 4e-3][-1]:.0f} mA, highest voltage {peak:7.0f} V, current gone after {1000 * (r.t[k] - 4e-3):.3f} ms")
```

**`Cp`** is the capacitance of coil and switch. Without it the voltage would be infinite. With it the energy of the coil goes into the capacitor: $\frac12LI^2 = \frac12CU^2$, so $U = I\sqrt{L/C}$, some two thousand volts.

**The Zener diode** stands the other way round: it conducts only at 24 V. So the coil sees a larger opposing voltage, and the current falls faster ($dI/dt = -U/L$).

**Reading the results.** Without protection the switch would be destroyed. The diode limits the voltage to that of the battery plus 0.7 V, but then only the coil's own resistance brakes the current: slow. The Zener diode lets the voltage rise to a harmless value, and the relay lets go several times faster. A typical trade in electronics: speed against voltage.
:::
