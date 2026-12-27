---
title: "The MOSFET"
part: Part II · Devices
focus: ★★★ Essential
time: 8 h
summary: The device of which more have been made than of anything else in history. A gate that needs no current; threshold, linear region and saturation; the square law and where it fails; transconductance, output resistance, capacitances; what happened when transistors became smaller, up to FinFETs. Project - read the parameters of an unknown transistor from its curves, as is done for every new process.
---

A phone contains tens of billions of transistors. Practically all of them are MOSFETs. They won against the bipolar transistor for a simple reason: the control electrode is *insulated*. Holding a switch closed costs nothing.

## 9.1 How it works

On p-type silicon lies a thin layer of insulator (SiO₂ or similar), and on it a conducting plate, the **gate**. Left and right of it are two n-type regions, **source** and **drain**. The fourth connection is the silicon itself, the **body**.

- Gate at 0 V: between source and drain there are two diodes back to back. Off.
- Gate positive: holes are pushed away, electrons are attracted. From the **threshold voltage** $V_{th}$ on, there are so many electrons under the gate that a thin n-type **channel** arises. On.

More voltage, more electrons: per area $Q = C_{ox}(V_{GS}-V_{th})$. So gate and channel are simply a capacitor whose second plate conducts current. The excess $V_{ov} = V_{GS}-V_{th}$ is called the **overdrive voltage**.

The **p-channel** transistor (PMOS) is the same with reversed signs, in n-type silicon. Its holes are 2 to 4 times slower.

## 9.2 The square law

The charge per length in the channel, times its velocity, gives the current. Integrated from source to drain ($k = \mu C_{ox}\frac WL$):

$$\boxed{\;I_D = \begin{cases}0&V_{GS}\le V_{th}\ \text{(off)}\\[2pt]k\left(V_{ov}V_{DS}-\tfrac12V_{DS}^2\right)&V_{DS}<V_{ov}\ \text{(linear)}\\[2pt]\tfrac k2V_{ov}^2\,(1+\lambda V_{DS})&V_{DS}\ge V_{ov}\ \text{(saturation)}\end{cases}\;}$$

*Why does the current saturate?* Near the drain the voltage between gate and channel is only $V_{GS}-V_{DS}$. If it falls below $V_{th}$, the channel is pinched off there. More drain voltage then drops across the pinched-off piece and hardly changes the current. $\lambda$ describes the small remaining influence, and it's larger for short channels ($\lambda\propto1/L$).

:::warn Saturation means two different things
A *bipolar* transistor in saturation is a closed switch. A *MOSFET* in saturation is an amplifier. The names were chosen unluckily.
:::

- For small $V_{DS}$ it's a resistor: $R_{on} = \dfrac1{kV_{ov}}$. That's the switch of digital circuits.
- In saturation it's a current source controlled by the gate. That's the amplifier.

:::widget mosfet
:::

:::exercise The square law
Write `ids(vgs, vds, vth, k, lam)` for an NMOS transistor. Take care that the current is continuous at the border: use the factor (1 + λ·vds) in both regions. For negative vds, source and drain swap their roles.

```python starter
def ids(vgs, vds, vth=0.5, k=1e-3, lam=0.0):
    ov = vgs - vth
    return k / 2 * ov ** 2 * (1 + lam * vds)
```

```python solution
def ids(vgs, vds, vth=0.5, k=1e-3, lam=0.0):
    if vds < 0:
        return -ids(vgs - vds, -vds, vth, k, lam)
    ov = vgs - vth
    if ov <= 0:
        return 0.0
    if vds < ov:
        i = k * (ov * vds - vds ** 2 / 2)
    else:
        i = k * ov ** 2 / 2
    return i * (1 + lam * vds)
```

```python tests
check(ids(0.3, 1) == 0, "off")
check_close(ids(1.5, 2) * 1e3, 0.5, "saturation: 0.5 mA")
check_close(ids(1.5, 0.1) * 1e3, 0.095, "linear")
check_close(ids(1.5, 0.999999) * 1e3, ids(1.5, 1.000001) * 1e3, "continuous", tol=1e-6)
check_close(ids(1.5, -0.1) * 1e3, -0.105, "backwards: symmetrical")
from tinyspice import Circuit
c = Circuit("VD d 0 1.2\nVG g 0 1.1\nM1 d g 0 0 N w=10u l=1u\n.model N NMOS(vto=0.5 kp=100u lambda=0.05)")
check_close(ids(1.1, 1.2, 0.5, 1e-3, 0.05) * 1e6, -c.op().i("VD") * 1e6, "as in the simulator", tol=0.01)
```

**Line by line.** For negative drain voltage the drain becomes the source: the gate voltage relative to the *new* source is $v_{GS}-v_{DS}$. A MOSFET is built symmetrically and has no preferred direction. (In discrete power transistors the body is connected to the source inside, therefore they contain a diode.)
:::

## 9.3 Small signals

In saturation:

$$g_m = \frac{\partial I_D}{\partial V_{GS}} = kV_{ov} = \sqrt{2kI_D} = \frac{2I_D}{V_{ov}},\qquad r_o = \frac1{\lambda I_D} .$$

Three forms of the same thing, each useful at another time. Compare with the bipolar transistor: $I_C/V_T$. At the same current the MOSFET has less: with $V_{ov}$ = 0.2 V, it's $I_D/0.1$ V, a quarter. The ratio $g_m/I_D$ says how much gain one gets for a given current, and it has become the central number of analog design (Module 12).

The largest gain that a single transistor can give is $g_mr_o = \dfrac2{\lambda V_{ov}}$, the **intrinsic gain**: 100 for long channels, only 5–10 for the shortest.

The **body effect**: a voltage between source and body raises the threshold: $V_{th} = V_{th0}+\gamma(\sqrt{2\phi+V_{SB}}-\sqrt{2\phi})$.

:::quiz single
You double the width W of a transistor and keep the current the same. What happens to g_m (square law)?
- [ ] It stays the same
- [x] It rises by a factor of √2
- [ ] It doubles
- [ ] It halves
> $g_m = \sqrt{2kI_D}$ with $k\propto W$.
:::

## 9.4 Below threshold

"Off" isn't quite off. Below the threshold the current falls exponentially, like that of a bipolar transistor:

$$I_D\approx I_0\,e^{(V_{GS}-V_{th})/nV_T},\qquad n\approx1.2\ldots1.5 .$$

For ten times less current one must lower the gate by $S = nV_T\ln10\geq60$ mV. This **subthreshold slope** can't be better than 60 mV per decade at room temperature: it's thermodynamics. The consequences:

- With $V_{th}$ = 0.3 V and $S$ = 90 mV, a factor of only 2000 lies between "at threshold" and "off".
- So one can't lower the threshold at will, and thus not the supply voltage either. Therefore clock rates have hardly risen since 2005.
- Billions of transistors that are nearly off draw amperes: **leakage**.

:::exercise On and off
Write `on_off(vdd, vth, n, k, I0)`: ratio of on-current (square law in saturation at vgs = vdd) to off-current (subthreshold at vgs = 0). And `min_vth(limit, n, I0)`: the lowest threshold at which the off-current stays below `limit`.

```python starter
import math
VT = 0.02585

def on_off(vdd, vth, n=1.4, k=1e-3, I0=1e-7):
    return (k / 2 * (vdd - vth) ** 2) / 1e-12

def min_vth(limit, n=1.4, I0=1e-7):
    return 0.7
```

```python solution
import math
VT = 0.02585

def on_off(vdd, vth, n=1.4, k=1e-3, I0=1e-7):
    on = k / 2 * (vdd - vth) ** 2
    off = I0 * math.exp(-vth / (n * VT))
    return on / off

def min_vth(limit, n=1.4, I0=1e-7):
    return n * VT * math.log(I0 / limit)
```

```python tests
check(3e8 < on_off(1.2, 0.45) < 1e9, "1.2 V with a threshold of 0.45 V: factor of some hundred million")
check(on_off(0.5, 0.15) < 1e5, "low voltages: a bad switch")
check_close(min_vth(1e-10), 0.25, "100 pA per transistor", tol=0.001)
check_close(min_vth(1e-11) - min_vth(1e-10), 1.4 * VT * math.log(10), "one decade less: 83 mV more")
check_close(I0_check := 1e-7 * math.exp(-min_vth(1e-10) / (1.4 * VT)), 1e-10, "check", tol=1e-15)
```

**Line by line.** The logarithm comes from the exponential function; it makes the leakage current a stubborn opponent. With a billion transistors of 100 pA each, 0.1 A flows without anything being calculated.
:::

## 9.5 Capacitances, and transistors that got smaller

The gate is a capacitor: $C_{gs}\approx\frac23WLC_{ox}$ in saturation, plus overlaps $C_{gd}$, plus the junctions. The speed of the device alone is given by the **transit frequency**

$$f_T\approx\frac{g_m}{2\pi C_{gg}} = \frac{3\mu V_{ov}}{4\pi L^2}:$$

half the length, four times as fast (as long as the electrons don't reach their saturation velocity).

**Dennard's scaling** (1974): make all lengths and voltages smaller by $1/s$. Then speed grows by $s$, density by $s^2$, and power per area stays the same. That was the engine of Moore's law until about 2005. Then the voltage couldn't fall any further (9.4). Since then there have been more transistors, but hardly faster ones.

**Short channels** misbehave: velocity saturation makes $I_D\propto V_{ov}$ instead of $V_{ov}^2$; the drain influences the threshold (*DIBL*); electrons tunnel through the insulator. The answer was more control by the gate: insulators with higher permittivity (2007), gates around three sides of a **fin** (*FinFET*, 2011), then gates all around thin sheets (*nanosheets*, from about 2022). The names of the processes ("3 nm") haven't been a length in the transistor for a long time.

:::quiz multi
Which statements are correct?
- [x] A MOSFET used as a switch has a resistance that falls with rising gate voltage
- [x] In a static state practically no gate current flows
- [ ] With better technology the subthreshold slope of a normal MOSFET can fall to 20 mV per decade
- [x] A PMOS transistor conducts when its gate is sufficiently *below* its source
> 60 mV per decade at 300 K is the limit for any device whose current flows over a thermal barrier.
:::

## Challenge questions

1. **A touch kills.** The gate insulator of an input is 3 nm thick and breaks down at about 1 V/nm. The gate capacitance is 10 fF. How much charge destroys it?

:::answer Answer
3 V · 10 fF = 30 fC: about 190 000 electrons. A person walking over a carpet carries 100 pF at some thousand volts: $10^{-7}$ C, ten million times as much. Therefore each pad of a chip has protection diodes (*ESD protection*), and one works with a wrist strap.
:::

2. **Diode-connected.** You connect gate and drain. Which region, and which resistance for small signals?

:::answer Answer
$V_{DS} = V_{GS}>V_{GS}-V_{th}$: always in saturation (if it conducts at all). Then $I = \frac k2(V-V_{th})^2$, and for small signals the resistance is $1/g_m$ (parallel to $r_o$). This "diode" translates a current into a voltage. If one gives this voltage to the gate of a second equal transistor, it carries the same current: the current mirror (Module 12).
:::

## Plan your project: extract the parameters

A new process: you get one transistor (W = 10 µm, L = 1 µm) and may measure currents. Determine $V_{th}$, $k' = \mu C_{ox}$, $\lambda$ and $\gamma$. Then predict the current of a transistor with *different* dimensions at a different operating point, and measure to check.

**What to build.** (1) Measure $I_D$ over $V_{GS}$ in saturation, and plot $\sqrt{I_D}$: a straight line whose zero is the threshold. (2) Two points at different $V_{DS}$ for λ. (3) The threshold with a voltage at the body for γ.

**Milestones.** The prediction agrees within 2 %.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit

SECRET = ".model NX NMOS(vto=0.482 kp=215u lambda=0.073 gamma=0.41 phi=0.8)"      # pretend that you can't see this

def measure(vgs, vds, vbs=0.0, W=10, L=1):
    r = Circuit(f"VD d 0 {vds}\nVG g 0 {vgs}\nVB b 0 {vbs}\nM1 d g 0 b NX w={W}u l={L}u\n{SECRET}").op()
    return -r.i("VD")

def threshold(vbs):
    vg = np.linspace(0.9, 1.5, 7)
    root = np.sqrt([measure(v, 2.0, vbs) for v in vg])
    slope, start = np.polyfit(vg, root, 1)
    return -start / slope, slope

vth, slope = threshold(0.0)
i1, i2 = measure(1.2, 1.5), measure(1.2, 2.5)               # I = I0 (1 + lam V): two points give the straight line
lam = (i2 - i1) / (i1 * 2.5 - i2 * 1.5)
kp = 2 * slope ** 2 / (1 + lam * 2.0) / 10                  # W/L = 10
vth1, _ = threshold(-1.0)
gamma = (vth1 - vth) / (np.sqrt(0.8 + 1.0) - np.sqrt(0.8))
print(f"threshold {vth:.4f} V, k' = {1e6 * kp:.1f} uA/V², lambda = {lam:.4f} /V, gamma = {gamma:.3f} √V")

def predict(vgs, vds, W, L):
    ov = vgs - vth
    i = ov * vds - vds ** 2 / 2 if vds < ov else ov ** 2 / 2
    return kp * W / L * i * (1 + lam * vds)

for vgs, vds, W in ((0.8, 1.0, 40), (1.8, 0.3, 4), (1.0, 3.0, 25)):
    p, m = predict(vgs, vds, W, 1), measure(vgs, vds, 0, W, 1)
    print(f"W = {W:2d} um, VGS = {vgs} V, VDS = {vds} V: predicted {1e6 * p:8.2f} uA, measured {1e6 * m:8.2f} uA ({100 * (p / m - 1):+.2f} %)")
```

**`threshold`** fits a straight line to $\sqrt{I_D}$. Extended to zero it cuts the axis at $V_{th}$. The points are taken well above the threshold, where the square law holds.

**λ** follows from two points: the straight line through them hits the voltage axis at $-1/\lambda$.

**`kp`**: the slope of the root is $\sqrt{\frac{k'}2\frac WL(1+\lambda V_{DS})}$. Don't forget the last factor.

**Reading the results.** Four numbers predict every operating point. Real models of modern transistors (*BSIM*) have hundreds of parameters, extracted from thousands of measurements in the same way. The manufacturer delivers them as the **PDK**, the *process design kit*, and each chip designer relies on them.
:::
