---
title: "Voltage, Current, Resistance, Power"
part: Part I · Circuits
focus: ★★★ Start here
time: 5 h
summary: What flows in a wire, what drives it, and what it costs. Charge and current; voltage as energy per charge; Ohm's law and what resistance is; power and heat; resistors in series and parallel; the voltage divider, the most used circuit of all; real parts with their tolerances. Project - choose a resistor for an LED, and check everything that could go wrong.
---

Electronics is the art of moving small charges so that they do something useful: switch on a light, amplify a voice, add two numbers. This course begins with a battery and a resistor. It ends with a chip that you've designed yourself.

## 1.1 Current and voltage

**Charge** $Q$ is measured in coulombs. One electron carries $-1.6\cdot10^{-19}$ C. **Current** is charge per time:

$$I = \frac{dQ}{dt},\qquad1\ \text{A} = 1\ \text{C/s} .$$

By agreement, current flows from plus to minus, although the electrons in a metal move the other way. All formulas and symbols use this direction. It makes no difference to any result.

**Voltage** between two points is the energy per charge that's released when charge moves from one to the other:

$$U_{ab} = \frac{W}{Q},\qquad1\ \text{V} = 1\ \text{J/C} .$$

A voltage always exists *between two points*. If one says "this point is at 5 V", the second point is **ground**, a point of the circuit that's called 0 V.

A picture that helps: water. Voltage is the difference in height, current is the amount flowing per second, a resistor is a narrow pipe. The picture fails in many places (cut a wire, and no charge runs out), but for the first steps it's good.

| Where | Voltage | Current |
|---|---|---|
| nerve cell | 0.1 V | nA |
| logic inside a modern processor | 0.7 V | 100 A in total |
| USB charger | 5–20 V | 1–5 A |
| LED | 2–3 V | 10 mA |
| car starter | 12 V | 200 A |
| socket in the wall | 230 V or 120 V | up to 16 A |

:::warn Your body is a resistor too
Above about 50 V, current through the body becomes dangerous, and mains voltage can kill. A few tens of milliamperes through the heart are enough. In this course you build with batteries and low-voltage supplies. Don't open devices connected to the mains, and be careful with large capacitors: they keep their charge after switching off.
:::

## 1.2 Ohm's law

For most materials the current is proportional to the voltage:

$$\boxed{\;U = R\,I\;}$$

$R$ is the **resistance** in ohms (Ω), $G = 1/R$ the conductance in siemens (S). For a wire of length $l$ and cross-section $A$,

$$R = \rho\,\frac lA .$$

The resistivity $\rho$ of copper is $1.7\cdot10^{-8}$ Ωm. On a chip one uses the **sheet resistance** $R_\square = \rho/d$ for a layer of thickness $d$: a square of any size has the same resistance, and one simply counts squares, $R = R_\square\cdot l/w$.

Ohm's law isn't a law of nature like the conservation of energy, but a property of materials. Diodes and transistors don't obey it. That's what makes them interesting.

## 1.3 Power

Charge that passes through a voltage releases energy:

$$P = U\,I = R\,I^2 = \frac{U^2}R .$$

In a resistor all of it becomes heat. A small resistor in the usual size can stand 0.25 W. More, and it burns. Check this for *each* part. It's forgotten more often than anything else.

The energy bill: 1 kWh = 3.6 MJ. A phone battery with 4000 mAh at 3.8 V contains 15 Wh.

:::exercise Heat and hours
Write `burned(U, R, limit)`: True if a resistor R at the voltage U gets more than `limit` watts. And `hours(mAh, U, P)`: how long a battery with this capacity and voltage can supply the power P (in W).

```python starter
def burned(U, R, limit=0.25):
    return U / R > limit

def hours(mAh, U, P):
    return mAh / P
```

```python solution
def burned(U, R, limit=0.25):
    return U ** 2 / R > limit

def hours(mAh, U, P):
    return mAh / 1000 * U / P
```

```python tests
check(not burned(5, 1000), "5 V at 1 kΩ: 25 mW, harmless")
check(burned(12, 220), "12 V at 220 Ω: 0.65 W, too much for a small one")
check(not burned(12, 220, 1.0), "a 1 W type can stand it")
check_close(hours(4000, 3.8, 1.9), 8.0, "a phone that draws 1.9 W lasts 8 hours")
```

**Line by line.** Power needs the voltage twice: once as the driving force, once through the current that it causes. A battery's energy is capacity times voltage: 4 Ah · 3.8 V = 15.2 Wh.
:::

## 1.4 Series, parallel, divider

**In series** the same current flows through all, and the voltages add: $R = R_1+R_2$.

**In parallel** all have the same voltage, and the currents add: $\dfrac1R = \dfrac1{R_1}+\dfrac1{R_2}$, so $R = \dfrac{R_1R_2}{R_1+R_2}$. The result is always smaller than the smallest one.

**The voltage divider.** Two resistors in series at the voltage $U$. The same current $I = U/(R_1+R_2)$ flows through both, so

$$\boxed{\;U_2 = U\,\frac{R_2}{R_1+R_2}\;}$$

You'll meet this formula in every module. But it holds only if nothing is connected to the output. A load $R_L$ lies parallel to $R_2$ and pulls the voltage down.

:::widget schematic Voltage divider
:::

Try it: change a resistor, then add a third one parallel to the lower one, and watch the voltage fall. (Pick *Resistor*, drag from grid point to grid point.)

:::quiz single
A divider of two 10 kΩ resistors at 10 V gives 5 V. You connect a load of 10 kΩ to the output. What's the voltage then?
- [ ] Still 5 V
- [x] 3.33 V
- [ ] 2.5 V
- [ ] 6.67 V
> The load and the lower resistor together have 5 kΩ. 10 V · 5/(10 + 5) = 3.33 V. A divider isn't a power supply.
:::

:::exercise Combine and divide
Write `parallel(*rs)` for any number of resistors, and `divider(U, R1, R2, RL)`: the output voltage with a load RL (`None` means no load).

```python starter
def parallel(*rs):
    return sum(rs) / len(rs)

def divider(U, R1, R2, RL=None):
    return U * R2 / (R1 + R2)
```

```python solution
def parallel(*rs):
    return 1 / sum(1 / r for r in rs)

def divider(U, R1, R2, RL=None):
    low = R2 if RL is None else parallel(R2, RL)
    return U * low / (R1 + low)
```

```python tests
check_close(parallel(100, 100), 50, "two equal ones: half")
check_close(parallel(1000, 1000, 500), 250, "three")
check_close(divider(10, 10e3, 10e3), 5, "without a load")
check_close(divider(10, 10e3, 10e3, 10e3), 10 / 3, "with a load", tol=1e-9)
from tinyspice import Circuit
c = Circuit("V1 a 0 9\nR1 a b 4.7k\nR2 b 0 2.2k\nR3 b 0 10k")
check_close(divider(9, 4700, 2200, 10000), c.op()["b"], "the circuit simulator agrees", tol=1e-6)
```

**Line by line.** In parallel, *conductances* add. The load changes the lower resistor of the divider, that's all. The last test uses the simulator of this course: you'll build its core in the next module.
:::

## 1.5 Real parts

Resistors can't be bought in every value. They come in series such as **E12**: 1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2, times powers of ten. The steps are about 20 %, because the parts once had a tolerance of ±10 %, and so every produced value fits somewhere. Today 1 % is normal.

Units are written with prefixes: 4.7 kΩ, often as "4k7". m = 10⁻³, µ = 10⁻⁶, n = 10⁻⁹, p = 10⁻¹², f = 10⁻¹⁵. In electronics they span everything from femtoampere to gigahertz. Get used to calculating with kΩ and mA: volts divided by kΩ gives mA.

:::quiz multi
Which statements are correct?
- [x] In a series circuit the same current flows through every part
- [x] The total resistance of a parallel circuit is smaller than its smallest resistor
- [ ] A resistor with twice the resistance at the same voltage gets twice as hot
- [x] A voltage is always measured between two points
> P = U²/R: twice the resistance at the same voltage means *half* the power. At the same current it would be twice.
:::

## Challenge questions

1. **A long cable.** You feed 5 V through 10 m of thin two-wire cable (0.14 mm² copper) to a device that draws 1 A. What arrives?

:::answer Answer
There and back are 20 m of wire: $R = 1.7\cdot10^{-8}\cdot20/(0.14\cdot10^{-6}) = 2.4\ \Omega$. At 1 A that's a loss of 2.4 V. Only 2.6 V arrive, and 2.4 W heat the cable. Remedies: thicker wire, or a higher voltage and a converter at the end (Module 17). That's why power is transmitted at 400 kV, and why USB chargers go up to 20 V.
:::

2. **Measuring changes the thing measured.** A voltmeter has an internal resistance of 10 MΩ. When does it falsify a measurement?

:::answer Answer
When the circuit's own resistance isn't much smaller. At a divider of two 10 MΩ resistors, the meter lies parallel to the lower one and shows a third instead of half. Rule: with a source resistance of 1 % of the meter's, the error is 1 %. An ammeter is the opposite: it's put *into* the line and should have as little resistance as possible.
:::

## Plan your project: a resistor for an LED

A red LED should light with about 10 mA from a 9 V battery. It needs about 1.8 V (between 1.6 and 2.2 V, depending on the piece). Choose the resistor from the E12 series, and check the worst cases: battery between 9.5 V (new) and 6.5 V (old), resistor ±5 %.

**What to build.** (1) The formula. (2) The nearest E12 value. (3) A table of the worst cases for current and power. (4) A check with the simulator.

**Milestones.** Between 5 and 15 mA in all the cases, and the resistor stays far below 0.25 W.

:::answer Full solution with line-by-line explanation
```python
from itertools import product
from tinyspice import Circuit

E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2]
values = [m * 10 ** k for k in range(0, 7) for m in E12]

ideal = (9 - 1.8) / 10e-3                                   # the resistor takes what the LED leaves
R = min(values, key=lambda r: abs(r - ideal) / r)
print(f"ideal {ideal:.0f} ohm, chosen {R:.0f} ohm, nominal current {1000 * (9 - 1.8) / R:.1f} mA")

print("battery   LED    R       current   power in R")
cases = []
for U, Uf, tol in product((9.5, 6.5), (1.6, 2.2), (0.95, 1.05)):
    I = (U - Uf) / (R * tol)
    cases.append((I, U, Uf, R * tol, I * I * R * tol))
for I, U, Uf, r, P in sorted(cases):
    print(f" {U:4.1f} V  {Uf:.1f} V  {r:4.0f} Ω   {1000 * I:5.1f} mA   {1000 * P:4.0f} mW")

c = Circuit(f"""
V1 bat 0 9
R1 bat a {R}
D1 a 0 LED
.model LED D(is=1e-18 n=1.9)
""")
r = c.op()
print(f"simulated: LED at {r['a']:.2f} V, {1000 * r.i('R1'):.2f} mA")
```

**`ideal`.** The LED keeps its voltage nearly constant (Module 7 explains why). So the resistor gets the rest, and Ohm's law gives the value.

**`product`** makes all combinations of the extreme values. For such a simple formula the worst cases lie at the corners.

**The simulation** uses a model of the LED instead of a fixed voltage.

**Reading the results.** The current varies by more than a factor of two, mostly because of the battery. For an indicator light that's fine: the eye hardly notices. If the brightness must be constant, one needs a current source (Module 12). And what if there's no resistor at all? Then only the tiny resistance of battery and wires limits the current, and the LED dies in a flash.
:::
