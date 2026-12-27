---
title: "Power Supplies and Converters"
part: Part III · Analog
focus: ★★★ Essential
time: 7 h
summary: Every circuit needs the right voltage, and every wrong one makes heat. Linear regulators and LDOs; switching converters down, up and both; how to size coil and capacitor; where the losses are; the control loop; charge pumps; batteries. Project - a buck converter from 12 V to 3.3 V with a closed loop that survives a load step.
---

A phone battery gives 3.0 to 4.4 V. The processor wants 0.75 V, the radio 1.8 V, the display 6 V, the USB port 5 V. So there are a dozen converters in it. They decide how long the battery lasts and how hot the phone gets.

## 17.1 Linear regulators

An op-amp compares a part of the output voltage with a reference (Module 12) and controls a transistor in series with the load. Simple, quiet, cheap. But the difference of the voltages is burned:

$$\eta = \frac{V_{out}}{V_{in}} .$$

From 12 V to 3.3 V at 1 A: 8.7 W of heat, 27 % efficiency. From 3.6 V to 3.3 V it's 92 %. A **low-dropout** regulator (LDO) uses a PMOS transistor as the series element and works with only 0.1–0.2 V of difference. Typical use: behind a switching converter, as a filter for sensitive analog circuits.

## 17.2 The buck converter

The trick: a *switch* has no losses, whether open or closed. Switch the input on and off, 500 000 times a second, with the duty cycle $D$. The mean is $D\cdot V_{in}$. A coil and a capacitor filter out the mean:

$$\boxed{\;V_{out} = D\,V_{in}\;}$$

*Why?* In the steady state the current of the coil must be the same after each period. So the mean voltage across it is zero (**volt-second balance**): $(V_{in}-V_{out})\,D = V_{out}(1-D)$.

:::widget schematic Buck converter
:::

While the switch is on, the current rises, otherwise it falls, through the diode or (better) through a second transistor. The ripple of the current:

$$\Delta I = \frac{V_{out}(1-D)}{L\,f},\qquad\Delta V = \frac{\Delta I}{8fC} .$$

Rule: choose $L$ so that $\Delta I$ is about 30 % of the largest load current. Higher frequency, smaller parts, but more switching losses.

:::exercise Size the parts
Write `buck(Vin, Vout, Imax, f, ripple_V)`: return (D, L, C) with ΔI = 0.3·Imax and the given output ripple (peak to peak, from the capacitor alone).

```python starter
def buck(Vin, Vout, Imax, f, ripple_V):
    D = Vout / Vin
    L = Vout / (0.3 * Imax * f)
    C = 0.3 * Imax / (f * ripple_V)
    return D, L, C
```

```python solution
def buck(Vin, Vout, Imax, f, ripple_V):
    D = Vout / Vin
    dI = 0.3 * Imax
    L = Vout * (1 - D) / (dI * f)
    C = dI / (8 * f * ripple_V)
    return D, L, C
```

```python tests
import numpy as np
D, L, C = buck(12, 3.3, 2, 500e3, 0.01)
check_close([D, L * 1e6, C * 1e6], [0.275, 7.975, 15.0], "12 V to 3.3 V at 2 A", tol=0.01)
from tinyspice import Circuit
r = Circuit(f"V1 x 0 pulse(0 12 0 1n 1n {D * 2e-6 - 1e-9} 2u)\nL1 x o {L}\nC1 o 0 {C}\nRL o 0 1.65\n.ic v(o)=3.3 i(L1)=1.7").tran(400e-6, 2e-8)
late = r.t > 380e-6
check_close(np.ptp(r.i("L1")[late]), 0.6, "ripple of the current in the simulator", tol=0.03)
```

**Line by line.** During the off-time $(1-D)/f$ the output voltage lies across the coil: that gives ΔI. The capacitor takes the triangle-shaped remainder; its charge per half period is $\frac12\cdot\frac{\Delta I}2\cdot\frac1{2f}$, therefore the 8.
:::

## 17.3 Up, and both

**Boost**: first load the coil from the input to ground, then let it discharge into the output. The coil pushes its current through, however high the output voltage is:

$$V_{out} = \frac{V_{in}}{1-D} .$$

**Buck–boost**: $|V_{out}| = V_{in}\dfrac D{1-D}$, up or down. **Flyback**: the coil gets a second winding: isolation from the mains. That's what's inside a USB charger.

**Charge pump**: only capacitors and switches: charge a capacitor to $V$, then lift its lower end by $V$: $2V$. For small currents on chips, e.g. for writing flash memory.

:::quiz single
A boost converter makes 5 V from 3.7 V. The load draws 2 A. What current does the battery supply (at 90 % efficiency)?
- [ ] 1.5 A
- [ ] 2 A
- [x] 3 A
- [ ] 2.7 A
> Power counts: 10 W / 0.9 / 3.7 V = 3.0 A.
:::

## 17.4 Where the losses are

- **Conduction**: $I^2R_{on}$ in switches and coil. Larger transistors are better.
- **Switching**: at each edge the transistor has voltage *and* current for some ns: $\frac12V_{in}I\,(t_r+t_f)f$.
- **Gates**: $Q_gV_gf$. Larger transistors are worse.
- The body diode during the dead time; the core of the coil; the controller itself.

The optimum lies where conduction and switching losses are equal. 90–95 % are normal. At small loads the fixed losses dominate, so good converters then skip pulses. New materials (GaN, SiC) switch faster and stand higher voltages.

:::exercise The best transistor
A switch of width w has $R_{on} = r/w$ and costs $e\cdot w$ joules per cycle for its gate. Write `loss(w, I, r, e, f)` and `best_width(I, r, e, f)`.

```python starter
import math

def loss(w, I, r, e, f):
    return I ** 2 * r * w + e * w * f

def best_width(I, r, e, f):
    return 1.0
```

```python solution
import math

def loss(w, I, r, e, f):
    return I ** 2 * r / w + e * w * f

def best_width(I, r, e, f):
    return I * math.sqrt(r / (e * f))
```

```python tests
w = best_width(2, 0.02, 1e-8, 1e6)
check_close(w, 2.8284, "best width", tol=1e-3)
check(loss(w, 2, 0.02, 1e-8, 1e6) < min(loss(w * 1.2, 2, 0.02, 1e-8, 1e6), loss(w / 1.2, 2, 0.02, 1e-8, 1e6)), "a minimum")
check_close(4 * 0.02 / w, 1e-8 * w * 1e6, "there both losses are equal", tol=1e-9)
check_close(loss(best_width(1, 0.02, 1e-8, 1e6), 1, 0.02, 1e-8, 1e6) * 2, loss(w, 2, 0.02, 1e-8, 1e6), "optimised losses grow only linearly with the current", tol=1e-9)
```

**Line by line.** $a/w+bw$ has its minimum at $\sqrt{a/b}$. This pattern appears everywhere in design: two costs, one falls and one rises. The best point is where they're equal.
:::

## 17.5 The loop

$D$ must be regulated: input and load change. The LC filter has two poles, thus −180° (Module 14). A controller of type "integrator + two zeros + poles" lifts the phase at the crossover, which lies at about $f/10$. An alternative is **current-mode control**: an inner loop controls the current of the coil and makes it a current source; the outer one then sees only one pole.

A **load step** shows whether everything is right: a processor wakes up and draws 50 A more within 100 ns. At first the capacitors supply it, then the loop follows. The dip is about $\Delta I\cdot\sqrt{L/C}$ for a fast loop, more for a slow one.

:::quiz multi
Which statements are correct?
- [x] Doubling the switching frequency halves the required inductance
- [x] An LDO is a good choice for 3.6 V → 3.3 V
- [ ] A switching converter is quieter than a linear regulator
- [x] In the ideal case a buck converter draws less current from its input than it gives at the output
> A buck converter is a "DC transformer".
:::

## Challenge questions

1. **No current allowed to flow back.** What happens in a buck converter with a diode if the load gets very small?

:::answer Answer
The coil's current falls to zero during the off-time, and the diode blocks: *discontinuous mode*. For a part of the period neither switch nor diode conducts. Volt-second balance then gives a voltage *above* $DV_{in}$, depending on the load: the loop must reduce $D$. With a second transistor instead of the diode the current could turn negative and carry energy back to the input: that keeps the formula, but wastes energy.
:::

2. **Batteries.** A lithium cell of 3000 mAh has 80 mΩ internal resistance. Why does a phone switch off at −10 °C with "20 %" left?

:::answer Answer
In the cold the internal resistance rises to several hundred mΩ. At a peak of 3 A the voltage breaks down by a volt, below the 3.0 V that the converters need as a minimum. The charge is still there, but it can't come out fast enough. After warming up the phone runs again.
:::

## Plan your project: 12 V to 3.3 V, regulated

Design a buck converter: 12 V → 3.3 V, up to 2 A, 500 kHz. Losses: switches 50 mΩ, coil 30 mΩ. Write a time simulation with the exact switching, add a controller, and test a load step from 0.5 to 2 A. Compare a pure integral controller with a better one.

**What to build.** (1) L, C from the exercise (more C for the load step). (2) A fast step-by-step simulation in Python. (3) Integral controller, then PID. (4) The dip and the settling.

**Milestones.** Dip below 150 mV; without the derivative part it's slow or it rings.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import plot

Vin, Vref, fs = 12.0, 3.3, 500e3
L, C, ESR, Rs, RL = 8e-6, 60e-6, 3e-3, 0.05, 0.03
f0 = 1 / (2 * np.pi * np.sqrt(L * C))
print(f"L = {1e6 * L:.0f} uH, C = {1e6 * C:.0f} uF: resonance at {f0 / 1e3:.1f} kHz")

def run(kp, ki, kd, periods=700, fine=40):
    T = 1 / fs
    dt = T / fine
    i, v, integ, last = 0.5, 3.3, (3.3 + 0.04) / 12, 0.0
    D, vs, loss, power = 0.28, [], 0.0, 0.0
    for p in range(periods):
        load = 0.5 if p < 200 else 2.0
        for s in range(fine):
            x = (s + 1) / fine
            on = min(max(D * fine - s, 0), 1)               # share of this small step in which the switch is on
            vout = v + ESR * (i - load)
            i += (on * Vin - i * (Rs + RL) - vout) / L * dt
            v += (i - load) / C * dt
            vs.append(vout)
            if p > 500:
                loss += i * i * (Rs + RL) * dt
                power += vout * load * dt
        e = Vref - vout                                     # one measurement per period, like a digital controller
        integ = min(max(integ + ki * e, 0), 1)
        D = min(max(integ + kp * e + kd * (e - last), 0.0), 0.95)
        last = e
    t = np.arange(len(vs)) * dt - 200 * T
    return t, np.array(vs), power / (power + loss)

for name, gains in (("integral only          ", (0.0, 0.0004, 0.0)), ("integral+proportional  ", (0.05, 0.0012, 0.0)), ("with derivative (PID)  ", (0.35, 0.03, 1.6))):
    t, v, eta = run(*gains)
    after = t > 0
    bad = np.flatnonzero(np.abs(v - Vref) > 0.033)
    settled = t[bad[-1]] * 1e6 if len(bad) else 0
    end = "" if settled < 900 else " (not settled)"
    print(f"{name}: dip {1000 * (Vref - v[after].min()):4.0f} mV, back within 1 % after {settled:4.0f} us{end}, conduction efficiency {100 * eta:.1f} %")
    if gains[1] != 0.0012:
        show = (t > -50e-6) & (t < 400e-6)
        plot(1e6 * t[show][::20], v[show][::20], title=name + "output in V over us")
```

**`on`** calculates the exact share of a small step during which the switch is closed. So the duty cycle has fine resolution, although the time grid is coarse.

**One measurement per period**: a digital controller. Its delay costs phase, and that limits how fast the loop can be.

**Integral**: removes the permanent error. **Proportional**: reacts at once. **Derivative**: reacts to the *speed* of the change, i.e. to the current in the capacitor; this supplies the phase that the LC filter takes.

**Reading the results.** The integrator alone must be extremely slow, otherwise it oscillates with the resonance: the dip is large and rings for a long time. With the proportional part it gets faster, but rings. The derivative damps, and the dip shrinks to a fraction. The remaining dip is a matter of the coil: its current can rise only by $(V_{in}-V_{out})/L$ = 1.1 A per µs.
:::
