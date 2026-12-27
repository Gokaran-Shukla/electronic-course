---
title: "Semiconductors and the Diode"
part: Part II · Devices
focus: ★★★ Essential
time: 7 h
summary: Why silicon can be made to conduct by a few foreign atoms, what happens where two differently doped pieces meet, and why current then flows in only one direction. The diode equation and its small-signal resistance; breakdown and Zener diodes; light out and light in; the rectifier. Project - a mains power supply from the transformer to the smooth DC voltage.
---

All parts up to now were linear. With them alone you can't amplify, calculate or store a bit. For that you need parts whose resistance depends on the voltage. They're made of semiconductors.

## 7.1 Silicon and doping

Each silicon atom holds on to four neighbours with its four outer electrons. In a perfect cold crystal all electrons are bound: an insulator. An energy of 1.12 eV (the **band gap**) sets one free. It leaves a **hole**, a missing electron, which moves through the crystal like a positive charge. At room temperature heat frees

$$n_i\approx10^{10}\ \text{per cm}^3$$

electrons and as many holes. That's one in $5\cdot10^{12}$ atoms. The number rises steeply with temperature: it doubles about every 8 °C.

**Doping** changes everything. Replace one atom in a million by phosphorus, which has five outer electrons: the fifth is free. The silicon is now **n-type**. With boron, which has three, a hole appears: **p-type**. In both cases

$$n\cdot p = n_i^2 .$$

With $N_D = 10^{17}$ donors per cm³ there are $n = 10^{17}$ electrons, and only $p = 10^3$ holes. One foreign atom among 500 000 raises the conductivity ten-million-fold. That's why chip factories need the cleanest rooms in the world.

**Current** flows for two reasons: **drift** in an electric field, with $J = q(n\mu_n+p\mu_p)E$, and **diffusion** from places with many carriers to places with few, $J = qD\,\frac{dn}{dx}$. The two are related (Einstein): $D/\mu = kT/q = V_T$, the **thermal voltage**, 25.85 mV at 300 K. You'll meet this number in every transistor formula.

:::exercise How well does it conduct?
Write `resistivity(Nd, Na, mun=1350, mup=480)` in Ωcm for silicon at 300 K with donors Nd and acceptors Na (per cm³; the mobilities are in cm²/Vs). Opposite dopants compensate each other. Use $n_i = 10^{10}$ and the neutrality $n-p = N_D-N_A$ together with $np = n_i^2$.

```python starter
import math

def resistivity(Nd, Na, mun=1350, mup=480):
    q = 1.602e-19
    n, p = Nd, Na
    return 1 / (q * (n * mun + p * mup))
```

```python solution
import math

def resistivity(Nd, Na, mun=1350, mup=480):
    q, ni = 1.602e-19, 1e10
    net = abs(Nd - Na)
    many = net / 2 + math.sqrt((net / 2) ** 2 + ni ** 2)
    few = ni ** 2 / many
    n, p = (many, few) if Nd >= Na else (few, many)
    return 1 / (q * (n * mun + p * mup))
```

```python tests
check_close(resistivity(0, 0) / 1e5, 3.411, "pure silicon: 340 kΩcm", tol=0.01)
check_close(resistivity(1e15, 0), 4.624, "one donor in 50 million atoms: 4.6 Ωcm", tol=0.01)
check_close(resistivity(0, 1e15), 13.0, "holes are slower", tol=0.01)
check_close(resistivity(2e15, 1e15), resistivity(1e15, 0), "the difference counts", tol=1e-6)
check_close(resistivity(1e15, 1e15) / 1e5, 3.411, "exactly compensated: like pure silicon", tol=0.01)
```

**Line by line.** The quadratic equation for the majority carriers contains both limits: for strong doping $n = N_D$, without doping $n = n_i$. The minority carriers follow from the product. (In reality the mobility falls at high doping. That's neglected here.) That silicon can be *re-doped* from p to n by adding more donors is the basis of all chip manufacturing (Module 26).
:::

## 7.2 The pn junction

Join p and n silicon. Electrons diffuse to the p side, holes to the n side, and they annihilate each other. The fixed charged dopant atoms stay behind and build up an electric field that stops the diffusion. A **depletion zone** without free carriers arises, and across it lies the **built-in voltage**

$$V_{bi} = V_T\ln\frac{N_AN_D}{n_i^2}\approx0.7\ldots0.9\ \text V .$$

(You can't measure it with a voltmeter: the contacts to the wires compensate it.)

- **Forward** (plus at p): the barrier gets lower, carriers flow over it. Their number grows *exponentially* with the voltage.
- **Reverse** (plus at n): the barrier gets higher. Only the few minority carriers flow: practically nothing.

$$\boxed{\;I = I_S\left(e^{V/nV_T}-1\right)\;}$$

$I_S\approx10^{-15}$ A, $n$ between 1 and 2. Rules that follow from the exponential function:

- **60 mV more: ten times the current** (for $n = 1$).
- For usual currents the voltage is always about **0.6–0.7 V**.
- It falls by **2 mV per degree**. A diode is a thermometer.

The depletion zone is also a capacitor, whose capacitance falls with the reverse voltage. With it radios are tuned (Module 16).

:::quiz single
At 1 mA there are 0.60 V at a diode (n = 1). What voltage is there at 100 mA?
- [ ] 60 V
- [ ] 1.2 V
- [x] About 0.72 V
- [ ] 0.60 V
> Two powers of ten: 2 · 60 mV.
:::

## 7.3 Calculating with diodes

**First approximation:** off below 0.7 V, and above it a battery of 0.7 V. Assume a state, calculate, check whether the assumption was right.

**Exactly:** Newton's method. In each step the curve is replaced by its tangent. For the node equation $\frac{U-V}R = I(V)$: $V\leftarrow V-\dfrac{f(V)}{f'(V)}$.

**For small signals** around an operating point the diode is a resistor:

$$r_d = \frac{dV}{dI} = \frac{nV_T}I .$$

At 1 mA: 26 Ω. The resistance is set by the current! That's the seed of all amplification.

:::exercise Newton at a diode
Find the operating point of a diode in series with R at the voltage U: write `diode(U, R, Is=1e-14, n=1.0)` that returns (V, I, r_d). Start at 0.6 V. Limit each step to at most 0.1 V, so that the exponential function doesn't explode.

```python starter
import math
VT = 0.02585

def diode(U, R, Is=1e-14, n=1.0):
    V = 0.7
    I = (U - V) / R
    return V, I, n * VT / I
```

```python solution
import math
VT = 0.02585

def diode(U, R, Is=1e-14, n=1.0):
    V = 0.6
    for _ in range(200):
        e = math.exp(V / (n * VT))
        f = Is * (e - 1) - (U - V) / R
        slope = Is * e / (n * VT) + 1 / R
        step = max(-0.1, min(0.1, f / slope))
        V -= step
        if abs(step) < 1e-12:
            break
    I = (U - V) / R
    return V, I, n * VT / (I + Is)
```

```python tests
from tinyspice import Circuit
V, I, rd = diode(5, 1000)
check_close(I, 1e-14 * (math.exp(V / VT) - 1), "both laws are fulfilled", tol=1e-9)
r = Circuit("V1 a 0 5\nR1 a b 1k\nD1 b 0 DX\n.model DX D(is=1e-14 n=1)", temp=26.83).op()
check_close(V, r["b"], "as in the simulator", tol=1e-3)
V2, I2, _ = diode(5.01, 1000)
check_close((V2 - V) / (I2 - I), rd, "the small-signal resistance predicts a small change", tol=0.02)
V, I, _ = diode(-5, 1000)
check(abs(I) < 1e-13 and abs(V + 5) < 1e-6, "in reverse nothing flows")
```

**Line by line.** $f$ is the sum of the currents leaving the node, and it must be zero. The limit on the step is needed: at 5 V the exponential would be $e^{193}$. Every simulator contains a cleverer version of this brake (Module 10).
:::

## 7.4 Special diodes

- **Zener diode.** At a certain reverse voltage the junction breaks down, without damage as long as the power stays small. The voltage hardly depends on the current: a simple reference. About 5.6 V is the best choice, since two effects with opposite temperature behaviour cancel each other there.
- **Schottky diode.** Metal on a semiconductor: only 0.2–0.4 V, and very fast. For switching power supplies.
- **LED.** In crystals like GaN an electron that meets a hole gives its energy away as light: $\lambda = 1240\ \text{nm}/E_g$ (in eV). The larger the gap, the bluer the light and the higher the voltage (red 1.8 V, blue 3 V). Silicon doesn't glow; its band structure forbids it.
- **Photodiode, solar cell.** The reverse: light creates pairs, and the field separates them. A current $I_{ph}$ flows in reverse direction.

:::quiz multi
Which statements are correct?
- [x] The forward voltage of a diode falls when it gets warmer
- [x] A white LED can't work from a single 1.5 V battery without a converter
- [ ] A Zener diode is destroyed as soon as it breaks down
- [x] The small-signal resistance halves when the current doubles
> Breakdown is harmless if a resistor limits the current.
:::

## 7.5 The rectifier

Make DC from AC. Four diodes as a **bridge** turn both half waves in the same direction, and a large capacitor bridges the gaps:

:::widget schematic Power supply: bridge rectifier
:::

The capacitor is charged only near the peaks, and the load discharges it in between. The **ripple** is approximately

$$\Delta U\approx\frac{I}{2fC}$$

(two charging pulses per period). The peak reverse voltage at each diode is about the peak of the AC voltage. And the charging pulses are short and high: many times the load current.

## Challenge questions

1. **A diode as a thermometer.** Drive a diode with a constant current, once with $I$ and once with $8I$. Show that the *difference* of the voltages gives the absolute temperature, without knowing anything about the diode.

:::answer Answer
$V = nV_T\ln(I/I_S)$. The difference: $\Delta V = nV_T\ln8 = \frac{nk}q T\ln8$. $I_S$, which depends on size, doping and temperature, cancels. At 300 K: 53.8 mV, i.e. 0.179 mV per kelvin. Exactly this happens in the temperature sensor of every processor, and in the bandgap reference (Module 12).
:::

2. **Two LEDs in parallel.** Why shouldn't one connect two LEDs in parallel to a common resistor?

:::answer Answer
Their forward voltages always differ a little, say by 60 mV. Because of the exponential function, one of them then gets several times the current of the other. It warms up, its voltage falls, and it takes even more. Either each gets its own resistor, or one connects them in *series*. The same is true for diodes and bipolar transistors in general.
:::

## Plan your project: a power supply

Design a power supply that gives at least 8 V at 200 mA from a transformer (9 V RMS, 50 Hz, winding resistance 1 Ω). How large must the capacitor be? What current pulses flow through the diodes?

**What to build.** (1) An estimate of the capacitor by formula. (2) The bridge circuit in the simulator for several capacitors. (3) Lowest voltage, ripple, highest diode current, power in each diode.

**Milestones.** The estimate of the ripple is on the safe side, by less than a factor of 1.5.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, plot

peak = 9 * np.sqrt(2)
top = peak - 2 * 0.8 - 0.8                                  # two diodes are always in the path; the winding takes some too
print(f"peak of the AC voltage {peak:.1f} V, behind the bridge about {top:.1f} V")
C_est = 0.2 / (2 * 50 * (top - 8))
print(f"estimated: C = {1e6 * C_est:.0f} uF")

for C in (470e-6, 1000e-6, 2200e-6, 4700e-6):
    c = Circuit(f"""
    V1 t1 t2 sin(0 {peak} 50)
    RW t1 a 1
    D1 a out DR
    D2 t2 out DR
    D3 0 a DR
    D4 0 t2 DR
    C1 out 0 {C}
    IL out 0 0.2
    .model DR D(is=1e-9 n=1.8)
    .ic v(out)=9
    """)
    r = c.tran(0.1, 5e-5)
    late = r.t > 0.06
    u, i1 = r["out"][late], r.i("D1")[late]
    print(f"C = {1e6 * C:5.0f} uF: {u.min():5.2f} … {u.max():5.2f} V, ripple {np.ptp(u):.2f} V (formula {0.2 / (100 * C):.2f} V), "
          f"diode peak {i1.max():.2f} A, power per diode {np.mean(i1 * (r['a'] - r['out'])[late]):.2f} W")
    if C == 1000e-6:
        plot(1000 * r.t[late], u, title="output with 1000 uF, over ms")
```

**`V1 t1 t2`**: the secondary winding has no connection to ground. Only the bridge decides which end is minus.

**`IL`** is a load that draws a constant current, like a regulator behind it (Module 17).

**The formula** assumes that the capacitor discharges during a full half period (10 ms). In reality it's recharged for part of the time, so the real ripple is smaller.

**Reading the results.** From about 1000 µF on, the voltage stays above 8 V. A larger capacitor makes the ripple smaller, but the charging pulses shorter and higher: several times the load current. They heat the transformer and the diodes and pollute the grid (Module 5). So one doesn't make the capacitor as large as possible, but lets a regulator remove the rest of the ripple.
:::
