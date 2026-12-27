---
title: "Circuits with Operational Amplifiers"
part: Part III · Analog
focus: ★★★ Essential
time: 7 h
summary: An amplifier with enormous gain, tamed by two resistors. The two golden rules and when they hold; amplify, add, subtract, integrate, filter, compare; instrumentation amplifiers for tiny signals; what the data sheet says and what it means - bandwidth, slew rate, offset, bias current. Project - an amplifier for a scale with a strain gauge.
---

In the last module you built an op-amp. Now it's a triangle in the schematic, costs a few cents, and you can make nearly anything from it. Most analog circuits on boards look like this.

## 13.1 The golden rules

$$V_{out} = A\,(V_+-V_-),\qquad A\approx10^5\ldots10^6 .$$

So an output of some volts means an input difference of microvolts. If a part of the output is fed back to the *minus* input, the op-amp regulates itself. Then:

1. **No current flows into the inputs.**
2. **The output does whatever is necessary to make both inputs equal.**

Rule 2 holds only with *negative* feedback, and only while the output isn't at the supply rail.

**Inverting amplifier.** Plus at ground, so minus is also at 0 V (**virtual ground**). $V_{in}/R_1$ flows in, and must go on through $R_2$:

$$V_{out} = -\frac{R_2}{R_1}V_{in} .$$

**Non-inverting amplifier.** The divider makes the output a fraction: $V_- = V_{out}\frac{R_1}{R_1+R_2} = V_{in}$, so

$$V_{out} = \left(1+\frac{R_2}{R_1}\right)V_{in} .$$

Its input resistance is enormous. With $R_2 = 0$: the **follower**.

:::widget schematic Op-amp amplifier (gain −10)
:::

:::quiz single
In the inverting amplifier with R1 = 1 kΩ and R2 = 10 kΩ, the supply is ±12 V. The input gets 2 V. What does the output show?
- [ ] −20 V
- [x] About −12 V
- [ ] +20 V
- [ ] 0 V
> It would need −20 V, but the supply doesn't allow that. The golden rule no longer holds; the minus input is no longer at 0 V.
:::

## 13.2 A building kit

- **Adder**: several resistors into the virtual ground. The currents add up without influencing each other. $V_{out} = -R_f\sum V_k/R_k$.
- **Difference amplifier**: four resistors, $V_{out} = \frac{R_2}{R_1}(V_b-V_a)$, if the ratios match *exactly*. With 1 % resistors the common-mode rejection is only about 40 dB.
- **Integrator**: capacitor instead of $R_2$. $V_{out} = -\frac1{RC}\int V_{in}dt$. (With a large resistor parallel to it, otherwise the offset drives it into the rail.)
- **Transimpedance amplifier**: a photodiode directly at the virtual ground, $V_{out} = -IR_f$.
- **Precision rectifier**: a diode inside the loop loses its 0.7 V.
- **Current source**: the op-amp controls a transistor until the voltage at a resistor equals the target.

:::exercise Golden rules in code
Write `summing(Rf, inputs)` for a list of (V, R), and `difference(Va, Vb, R1, R2, R3, R4)`: Va via R1 to the minus input, R2 from the output to the minus input; Vb via R3 to the plus input, R4 from there to ground. Use superposition or the golden rules; no resistors are assumed equal.

```python starter
def summing(Rf, inputs):
    return sum(Rf / R * V for V, R in inputs)

def difference(Va, Vb, R1, R2, R3, R4):
    return R2 / R1 * (Vb - Va)
```

```python solution
def summing(Rf, inputs):
    return -sum(Rf / R * V for V, R in inputs)

def difference(Va, Vb, R1, R2, R3, R4):
    plus = Vb * R4 / (R3 + R4)
    return plus * (1 + R2 / R1) - Va * R2 / R1
```

```python tests
check_close(summing(10e3, [(1, 10e3), (0.5, 5e3)]), -2, "two inputs with weights")
check_close(difference(1.0, 1.1, 1e3, 1e4, 1e3, 1e4), 1.0, "equal ratios: the difference counts", tol=1e-9)
cm = difference(1.0, 1.0, 1e3, 1.01e4, 1e3, 0.99e4)
check(5e-3 < abs(cm) < 5e-2, "1 % error: the common voltage gets through")
from tinyspice import Circuit
r = Circuit("VA a 0 1.3\nVB b 0 2.1\nR1 a m 2k\nR2 m o 9k\nR3 b p 3k\nR4 p 0 8k\nE1 o 0 p m 1e7").op()
check_close(difference(1.3, 2.1, 2e3, 9e3, 3e3, 8e3), r["o"], "with an op-amp of finite gain", tol=1e-4)
```

**Line by line.** For the plus input it's a non-inverting amplifier with gain $1+R_2/R_1$, for Va an inverting one. Superposition adds both. The third test shows how unforgiving the subtraction of two nearly equal large numbers is.
:::

## 13.3 Instrumentation amplifier

A strain gauge gives 2 mV, both wires lie at 2.5 V. Needed: a large gain for the difference, none for the common voltage, no load. Two non-inverting amplifiers share *one* resistor $R_G$; a difference amplifier follows:

$$A = 1+\frac{2R}{R_G} .$$

The first stage amplifies the difference by $A$, but passes the common voltage with a gain of exactly 1, whatever the resistors are. So the errors of the second stage weigh $A$ times less. One buys it finished, with trimmed resistors and 100 dB of rejection.

## 13.4 Filters without coils

An op-amp, two resistors and two capacitors give a second-order low-pass (**Sallen–Key**). With gain 1:

$$f_0 = \frac1{2\pi\sqrt{R_1R_2C_1C_2}},\qquad Q = \frac{\sqrt{R_1R_2C_1C_2}}{C_2(R_1+R_2)} .$$

For equal resistors: $Q = \frac12\sqrt{C_1/C_2}$. ($C_1$ goes to the output, $C_2$ to ground.) Butterworth: $C_1 = 2C_2$. Several sections in series give the filters of Module 6.

:::exercise Design a low-pass
Write `sallen_key(f0, Q, C2)`: return (R, C1) for equal resistors.

```python starter
import math

def sallen_key(f0, Q, C2):
    return 1 / (2 * math.pi * f0 * C2), C2
```

```python solution
import math

def sallen_key(f0, Q, C2):
    C1 = 4 * Q * Q * C2
    R = 1 / (2 * math.pi * f0 * math.sqrt(C1 * C2))
    return R, C1
```

```python tests
from tinyspice import Circuit
import numpy as np
R, C1 = sallen_key(1000, 1 / math.sqrt(2), 10e-9)
check_close([R, C1 * 1e9], [11253.95, 20], "Butterworth: C1 = 2 C2", tol=0.1)
R, C1 = sallen_key(5000, 1.3066, 1e-9)
c = Circuit(f"V1 in 0 ac 1\nR1 in x {R}\nR2 x p {R}\nC1 x out {C1}\nC2 p 0 1n\nE1 out 0 p out 1e6")
check_close(abs(c.ac([5000])["out"][0]), 1.3066, "at f0 the gain equals Q", tol=1e-3)
check_close(abs(c.ac([50])["out"][0]), 1, "passes low frequencies", tol=1e-3)
```

**Line by line.** Q decides the ratio of the capacitors, then f0 the resistor. High Q needs a large ratio: with Q = 5 it's already 100. Then one uses other circuits.
:::

## 13.5 What the data sheet says

| Property | Typical | Consequence |
|---|---|---|
| gain–bandwidth product | 1–100 MHz | at gain 100, a 1 MHz op-amp has only 10 kHz |
| slew rate | 0.5–1000 V/µs | large fast signals become triangles |
| offset | 1 µV–5 mV | is amplified along with the signal |
| input bias current | fA (CMOS)–µA (bipolar) | makes a voltage at large resistors |
| noise | 1–50 nV/√Hz | the limit for small signals (Module 15) |
| rail-to-rail | yes/no | how close to the supply voltages it works |

**Comparator.** If you only want to know which voltage is larger, use no feedback; but take a real comparator, op-amps are slow at that. Against chattering with noisy signals: a little *positive* feedback, the **Schmitt trigger** with two thresholds (hysteresis).

:::quiz multi
Which statements are correct?
- [x] Virtual ground holds only as long as the output isn't at its limit
- [x] An op-amp with 10 MHz gain–bandwidth product has 100 kHz bandwidth at a gain of 100
- [ ] A follower is useless since its gain is 1
- [x] Positive feedback makes a comparator with hysteresis
> The follower takes the load from the source.
:::

## Challenge questions

1. **One supply only.** You have only +5 V and want to amplify an audio signal around 0 V. How?

:::answer Answer
Create an artificial zero at 2.5 V (divider with a capacitor, or better with a follower). Couple the signal in through a capacitor, and refer everything to 2.5 V. The output swings around 2.5 V, and another capacitor removes the DC part. Pay attention to the reference: each disturbance on it appears at the output.
:::

2. **Where does the current go?** An inverting amplifier with gain −1 (two 10 kΩ) gets +5 V. 0.5 mA flow "into the virtual ground". Where do they go?

:::answer Answer
Through the feedback resistor into the *output* of the op-amp (at −5 V) and from there into the negative supply. Virtual ground isn't a ground: no current disappears there. Op-amp symbols are often drawn without supply pins, and then this current seems to vanish. For questions of ground layout you must draw the pins (Module 35).
:::

## Plan your project: a kitchen scale

A strain gauge bridge (350 Ω, supply 5 V) gives 10 mV at 5 kg, with both outputs around 2.5 V. An analog-to-digital converter needs 0 to 2.5 V. Disturbances: 50 Hz hum of 100 mV on both wires. Wanted: an error below 0.2 % of full scale (after taring the offset), bandwidth 5 Hz.

**What to build.** (1) Gain 250 with an instrumentation amplifier, op-amps with finite gain. (2) A Sallen–Key low-pass at 5 Hz. (3) A study of the resistor tolerances: which ones matter? (4) The hum at the output.

**Milestones.** Know which resistors must be exact.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit

rng = np.random.default_rng(1)

def scale(kg, hum=0.0, tol=(0, 0), rest=""):
    a = lambda r: r * (1 + rng.uniform(-tol[0], tol[0]))    # tolerance of the first stage
    b = lambda r: r * (1 + rng.uniform(-tol[1], tol[1]))    # and of the second one
    d = 350 * 2e-3 * kg / 5                                 # change of the bridge resistors
    return Circuit(f"""
    VB top cm0 5
    VH cm0 0 0 ac {hum}
    RB1 top p {350 - d}
    RB2 p cm0 {350 + d}
    RB3 top n {350 + d}
    RB4 n cm0 {350 - d}
    E1 o1 0 p q1 1e6
    E2 o2 0 n q2 1e6
    R1 o1 q1 {a(49.9e3)}
    RG q1 q2 {a(2 * 49.9e3 / 249)}
    R2 o2 q2 {a(49.9e3)}
    R3 o2 m {b(10e3)}
    R4 m o3 {b(10e3)}
    R5 o1 k {b(10e3)}
    R6 k 0 {b(10e3)}
    E3 o3 0 k m 1e6
    R7 o3 x 47k
    R8 x y 47k
    C1 x out {1 / (2 * np.pi * 5 * 47e3) * np.sqrt(2)}
    C2 y 0 {1 / (2 * np.pi * 5 * 47e3) / np.sqrt(2)}
    E4 out 0 y out 1e6
    {rest}""")

for kg in (0, 1, 5):
    print(f"{kg} kg: {scale(kg).op()['out']:+.4f} V")

for name, tol in (("first stage 1 %, second exact", (0.01, 0)), ("first exact, second 1 %", (0, 0.01)), ("both 0.1 %", (0.001, 0.001))):
    zero, span, hum = [], [], []
    for _ in range(40):
        state = rng.bit_generator.state
        z = scale(0, tol=tol).op()["out"]
        rng.bit_generator.state = state                     # the same piece again, with a load
        f = scale(5, tol=tol).op()["out"]
        rng.bit_generator.state = state
        h = abs(scale(0, hum=0.1, tol=tol).ac([50])["out"][0])
        zero.append(z); span.append((f - z) / 2.5); hum.append(h)
    print(f"{name:32s}: zero {1000 * np.std(zero):6.2f} mV, gain error {100 * np.std(span):.2f} %, hum at the output {1e3 * np.mean(hum):.3f} mV")
```

**The bridge** changes all four resistors, two up and two down: four times the signal of a single gauge, and temperature changes cancel.

**The random generator is reset** before each measurement, so that the *same* piece is measured empty, loaded and with hum.

**Reading the results.** Errors in the *first* stage change only the gain. That can be calibrated once with a known weight. Errors in the *second* stage let the common 2.5 V through: they shift the zero, and let the hum pass, although the low-pass still weakens it by a factor of 100. So the four resistors of the second stage must match each other exactly. That's why one buys the instrumentation amplifier as a finished chip with laser-trimmed resistors.
:::
