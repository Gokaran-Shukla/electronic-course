---
title: "Single-Stage Amplifiers"
part: Part III · Analog
focus: ★★★ Essential
time: 8 h
summary: Three ways to connect one transistor, and each has its own talent. Common source for gain, source follower for strength, common gate for speed; loads made of transistors; the cascode; why gain costs bandwidth, and how to find the poles by looking at the nodes; the Miller effect. Project - design a stage for given gain, bandwidth and current on an imagined 0.18 µm process.
---

An amplifier takes a small signal and gives back a larger copy. Nearly every amplifier, however big, is composed of the three basic stages of this module. If you know them by heart, you read a circuit diagram like a text.

## 11.1 One rule for everything

A single transistor stage always has the gain

$$\boxed{\;A = -G_m\,R_{out}\;}$$

$G_m$: how much current the signal produces when the output is short-circuited. $R_{out}$: resistance seen at the output, looking in, with the signal switched off. Two resistances occur again and again:

- **Looking into the drain** of a transistor with a resistor $R_S$ at its source: $r_o(1+g_mR_S)+R_S$. *Large.*
- **Looking into the source**: $1/g_m$ (if the drain sees a small resistance). *Small.*

With these two you find nearly every result without writing equations.

## 11.2 The three stages

| | common source | source follower | common gate |
|---|---|---|---|
| in → out | gate → drain | gate → source | source → drain |
| gain | $-g_m(R_D\|r_o)$ | $\dfrac{g_mR_S}{1+g_mR_S}\lesssim1$ | $+g_m(R_D\|r_o)$ |
| input resistance | ∞ | ∞ | $1/g_m$ |
| output resistance | $R_D\|r_o$ | $1/g_m\|R_S$ | $R_D\|\dots$ |
| used for | gain | driving loads, shifting levels | currents as inputs, cascode |

**The dilemma of the resistor load.** $g_m = 2I_D/V_{ov}$, so $|A| = \dfrac{2I_DR_D}{V_{ov}}$: twice the voltage across the resistor divided by the overdrive. With a supply of 1.8 V that isn't much more than 10. More gain needs a *current source* as load: a transistor in saturation. Then $|A| = g_m(r_{o1}\|r_{o2})$, about 30 to 50.

**Degeneration.** A resistor at the source gives $G_m = \dfrac{g_m}{1+g_mR_S}$: less gain, but nearly independent of the transistor (as in 8.3).

:::quiz single
A source follower is to drive a load of 100 Ω with a gain of at least 0.8. Which transconductance is necessary (no other source resistor)?
- [ ] 1 mS
- [ ] 8 mS
- [x] 40 mS
- [ ] 100 mS
> $g_mR/(1+g_mR) = 0.8$ gives $g_mR = 4$. Heavy loads need much current.
:::

:::exercise Gains by formula
Write `gm(I, Vov)`, `cs_gain(I, Vov, RD, lam, RS)` (common source with source resistor; take into account $r_o$ via the output resistance $R_D\|[r_o(1+g_mR_S)+R_S]$ and $G_m = \frac{g_mr_o}{R_S+r_o(1+g_mR_S)}$). Return a negative number.

```python starter
def gm(I, Vov):
    return I / Vov

def cs_gain(I, Vov, RD, lam, RS=0.0):
    return -gm(I, Vov) * RD
```

```python solution
def gm(I, Vov):
    return 2 * I / Vov

def cs_gain(I, Vov, RD, lam, RS=0.0):
    g, ro = gm(I, Vov), 1 / (lam * I)
    inner = ro * (1 + g * RS) + RS
    Gm = g * ro / inner
    return -Gm * RD * inner / (RD + inner)
```

```python tests
check_close(gm(1e-4, 0.2), 1e-3, "100 µA at 0.2 V: 1 mS")
check_close(cs_gain(1e-4, 0.2, 10e3, 0.0001), -10, "resistor load", tol=0.02)
check_close(cs_gain(1e-4, 0.2, 10e3, 0.1), -10 * 100 / 110, "with output resistance: 100k parallel", tol=1e-6)
from tinyspice import Circuit
c = Circuit("V1 vdd 0 1.8\nVG g 0 0.82 ac 1\nM1 d g s 0 N w=20u l=1u\nRS s 0 1k\nRD vdd d 5k\n.model N NMOS(vto=0.5 kp=250u lambda=0.1)")
op = c.op()
I = (1.8 - op["d"]) / 5e3
vov = 0.82 - op["s"] - 0.5
check_close(cs_gain(I, vov, 5e3, 0.1, 1e3), c.ac([10])["d"][0].real, "as in the simulator", tol=0.12)
```

**Line by line.** $G_m$ and $R_{out}$ separately, then multiply: the rule from 11.1. The small deviation from the simulator comes from $\lambda V_{DS}$, which the hand formulas for $g_m$ neglect.
:::

## 11.3 The cascode

Put a common-gate stage on top of the common-source stage. The upper transistor holds the drain of the lower one nearly constant and passes its current on. The output resistance becomes

$$R_{out}\approx g_{m2}r_{o2}\cdot r_{o1}:$$

an additional factor of $g_mr_o$, *without additional current*. Gain: $(g_mr_o)^2$, some thousand. The price: each transistor in the stack needs its $V_{ov}$, and the output can swing less. At 1 V of supply that hurts.

## 11.4 Bandwidth: one pole per node

Each node has a resistance $R$ and a capacitance $C$ to ground. As a first approximation, each node gives a pole at $1/(2\pi RC)$. The largest $RC$ wins and determines the bandwidth.

For a stage with load capacitance $C_L$:

$$|A|\cdot f_{3dB} = g_mR_{out}\cdot\frac1{2\pi R_{out}C_L} = \boxed{\;\frac{g_m}{2\pi C_L} = f_u\;}$$

$R_{out}$ has cancelled! The **gain–bandwidth product** depends only on transconductance and load. More gain by more resistance costs bandwidth in the same ratio. Only more $g_m$, thus more *current*, gives more of both.

**The Miller effect.** A capacitor $C_{gd}$ between input and output of a stage with gain $-A$ sees $(1+A)$ times the input voltage. So at the input it acts like

$$C_{in} = C_{gs}+(1+A)\,C_{gd} .$$

10 fF become 210 fF with a gain of 20, and together with the source resistance they spoil the bandwidth. The cascode heals this too: the lower drain hardly moves, so there is hardly any gain across $C_{gd}$.

:::exercise Two poles
Write `poles(Rs, Cgs, Cgd, gm, Rout, CL)`: return (gain at DC as a positive number, input pole with the Miller capacitance, output pole with CL + Cgd) in Hz.

```python starter
import math

def poles(Rs, Cgs, Cgd, gm, Rout, CL):
    A = gm * Rout
    return A, 1 / (2 * math.pi * Rs * (Cgs + Cgd)), 1 / (2 * math.pi * Rout * CL)
```

```python solution
import math

def poles(Rs, Cgs, Cgd, gm, Rout, CL):
    A = gm * Rout
    Cin = Cgs + (1 + A) * Cgd
    return A, 1 / (2 * math.pi * Rs * Cin), 1 / (2 * math.pi * Rout * (CL + Cgd))
```

```python tests
A, fin, fout = poles(10e3, 50e-15, 10e-15, 2e-3, 10e3, 100e-15)
check_close([A, fin / 1e6, fout / 1e6], [20, 61.2, 144.7], "gain, input pole, output pole in MHz", tol=0.1)
from tinyspice import Circuit, bandwidth
import numpy as np
c = Circuit("V1 s 0 ac 1\nRs s g 10k\nC1 g 0 50f\nC2 g d 10f\nG1 d 0 g 0 2m\nR2 d 0 10k\nC3 d 0 100f")
f = np.logspace(5, 10, 400)
exact = bandwidth(f, c.ac(f)["d"]) / 1e6
guess = 1 / math.sqrt(1 / fin ** 2 + 1 / fout ** 2) / 1e6
check(abs(guess / exact - 1) < 0.3, f"estimate {guess:.0f} MHz, exact {exact:.0f} MHz")
```

**Line by line.** The estimate treats both nodes separately. In reality the capacitor $C_{gd}$ couples them, and a zero arises at $g_m/(2\pi C_{gd})$. For a first design the estimate is enough; then one simulates.
:::

:::quiz multi
Which statements are correct?
- [x] A current-source load gives more gain than a resistor at the same voltage drop
- [ ] Doubling the load resistance doubles the gain–bandwidth product
- [x] A common-gate stage has no Miller effect
- [x] The cascode increases the gain without additional current
> At the common gate, input and output are separated by the grounded gate.
:::

## Challenge questions

1. **How much current must it be?** You need a gain–bandwidth product of 1 GHz at 1 pF load. Which current at $V_{ov}$ = 0.2 V? And in weak inversion?

:::answer Answer
$g_m = 2\pi\cdot10^9\cdot10^{-12} = 6.3$ mS. With $g_m/I_D = 2/V_{ov} = 10$/V: 630 µA. In weak inversion $g_m/I_D = 1/(nV_T)\approx28$/V, so 225 µA would be enough. But the transistor then becomes very wide, and its own capacitances exceed the load. Between the two lies the optimum, usually at $g_m/I_D\approx10$–20.
:::

2. **Without a signal.** Why does the output of a high-gain stage with a current-source load stand somewhere undefined?

:::answer Answer
Two current sources (the lower transistor and the load) lie in series and are supposed to carry *exactly* the same current. If they differ by 1 %, the output moves until one of them leaves saturation. High output resistance means that small differences in current become large voltages. So such stages always need feedback that sets the operating point (Modules 12 and 14).
:::

## Plan your project: design to specification

Process: NMOS $V_{th}$ = 0.45 V, $\mu C_{ox}$ = 270 µA/V², λ = 0.1/V at L = 0.36 µm; PMOS −0.45 V, 70 µA/V², 0.12/V. Supply 1.8 V. Wanted: gain at least 40, gain–bandwidth product 200 MHz at 1 pF, power below 0.5 mW. Design a common-source stage with a PMOS current source as load.

**What to build.** (1) $g_m$ from the bandwidth. (2) Current and overdrive from gain and power. (3) W/L of both transistors. (4) Simulation with a feedback that sets the operating point. (5) If the gain isn't enough: the cascode.

**Milestones.** Decide *by calculation* whether one simple stage can do it.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, db, bandwidth

gm = 2 * np.pi * 200e6 * 1.1e-12 * 1.1                      # 10 % reserve, 0.1 pF own capacitance
print(f"needed: gm = {1e3 * gm:.2f} mS")
for vov in (0.1, 0.15, 0.2, 0.3):
    I = gm * vov / 2
    print(f"  Vov = {vov:.2f} V: I = {1e6 * I:4.0f} uA, power {1e3 * 1.8 * I:.2f} mW, W/L = {gm / (270e-6 * vov):4.0f}, gain simple stage {2 / (vov * 0.22):.0f}")

vov = 0.15
I = gm * vov / 2
Wn = 2 * I / (270e-6 * vov ** 2) * 0.36
Wp = 2 * I / (70e-6 * 0.25 ** 2) * 0.36
print(f"chosen Vov = 0.15 V: I = {1e6 * I:.0f} uA, Wn = {Wn:.1f} um, Wp = {Wp:.1f} um (Vov 0.25 V)")

models = """.model N NMOS(vto=0.45 kp=270u lambda=0.1 cox=8m cgso=0.3n cgdo=0.3n)
.model P PMOS(vto=-0.45 kp=70u lambda=0.12 cox=8m cgso=0.3n cgdo=0.3n)"""
simple = Circuit(f"""
VDD vdd 0 1.8
VS s 0 ac 1
CS s g 1
RF out g 1g
M1 out g 0 0 N w={Wn}u l=0.36u
M2 out bp vdd vdd P w={Wp}u l=0.36u
M3 bp bp vdd vdd P w={Wp}u l=0.36u
IB bp 0 {I}
CL out 0 1p
{models}""")
f = np.logspace(3, 10, 300)
h = simple.ac(f)["out"]
fu = np.interp(0, -db(h), f)
print(f"simulated: operating point {simple.op()['out']:.2f} V, gain {abs(h[0]):.1f}, bandwidth {bandwidth(f, h) / 1e6:.2f} MHz, gain-bandwidth {fu / 1e6:.0f} MHz, "
      f"power of the stage {1e3 * 1.8 * I:.2f} mW")
```

**The table** is the actual design work: power and gain both improve with smaller overdrive; the price is a wide transistor with large capacitances.

**`2/(vov·0.22)`** is $g_m(r_{o1}\|r_{o2})$ with $\lambda_n+\lambda_p = 0.22$. One sees immediately that 0.3 V would never be enough for a gain of 40.

**`RF` and `CS`**: the trick for the operating point. For DC, the resistor of 1 GΩ connects output and gate, so that the stage finds its own operating point; for the signal the huge capacitor is a short circuit. Only in the simulator.

**Reading the results.** All goals are met, with a simple stage. If a gain of 1000 were needed, the calculation would show that no overdrive is enough, and you'd take a cascode or two stages (Module 12). The method is always the same: *speed determines $g_m$, power determines the current, both determine the overdrive, and from this follow W/L and the gain*.
:::
