---
title: "Differential Pairs, Current Mirrors, and an Op-Amp Inside"
part: Part III · Analog
focus: ★★★ Essential
time: 9 h
summary: On a chip two equal transistors are cheap and exact resistors are expensive. All analog chip design follows from that. The current mirror; the differential pair, which amplifies differences and ignores what both inputs have in common; references that don't depend on temperature; from them a complete operational amplifier. Project - design a two-stage op-amp to a specification.
---

A resistor on a chip is wrong by 20 %. But two resistors side by side are *equal* to 0.1 %. The same for transistors. The art of analog chips is therefore: rely only on *ratios* and *differences*.

## 12.1 The current mirror

Transistor 1 has gate and drain connected and carries the reference current. So its $V_{GS}$ adjusts itself to this current. Transistor 2 gets the same $V_{GS}$ and hence carries

$$I_2 = I_1\,\frac{(W/L)_2}{(W/L)_1} .$$

Threshold, mobility, temperature: everything cancels. So from *one* good reference one makes all the currents of a chip. Errors arise from different $V_{DS}$ (λ: remedy cascode or long transistors) and from random mismatch:

$$\sigma\!\left(\frac{\Delta I}I\right)\approx\frac{2}{V_{ov}}\,\frac{A_{VT}}{\sqrt{WL}},\qquad A_{VT}\approx\text{1 mV·µm per nm of oxide thickness (rule of thumb)}.$$

**Pelgrom's law**: matching improves with the *root of the area*. Twice as exact costs four times the area. For mirrors choose a large $V_{ov}$; for differential pairs a small one.

## 12.2 The differential pair

Two equal transistors share a current source $I_{SS}$ at their sources. If the input voltages are equal, each gets $I_{SS}/2$. A difference $v_{id}$ steers the current from one to the other. The outputs move oppositely, and

$$A_d = g_mR_D,\qquad g_m = \sqrt{k\,I_{SS}} .$$

What both inputs share (hum, noise of the supply, ground offsets) doesn't change the distribution. The **common-mode rejection** is limited only by the output resistance of the current source and by mismatch.

The pair steers the current completely at $|v_{id}| = \sqrt2V_{ov}$. For more, it's a switch: that's why no signal may be larger, and why the *slew rate* exists (below).

:::exercise Large signals at the pair
Write `pair(vid, Iss, k)`: the difference of the drain currents $I_1-I_2$ from the square law: $\Delta I = \frac k2v_{id}\sqrt{\frac{4I_{SS}}k-v_{id}^2}$ as long as $|v_{id}|\leq\sqrt{2I_{SS}/k}$, otherwise ±Iss. And `cmrr_db(gm, Rss, mismatch)`: $20\log_{10}\frac{2g_mR_{SS}}{\text{mismatch}}$.

```python starter
import math

def pair(vid, Iss, k):
    return k / 2 * vid * math.sqrt(4 * Iss / k - vid ** 2)

def cmrr_db(gm, Rss, mismatch):
    return 20 * math.log10(2 * gm * Rss)
```

```python solution
import math

def pair(vid, Iss, k):
    if abs(vid) >= math.sqrt(2 * Iss / k):
        return math.copysign(Iss, vid)
    return k / 2 * vid * math.sqrt(4 * Iss / k - vid ** 2)

def cmrr_db(gm, Rss, mismatch):
    return 20 * math.log10(2 * gm * Rss / mismatch)
```

```python tests
from tinyspice import Circuit
k, Iss = 2e-3, 1e-4
check_close(pair(1e-4, Iss, k) / 1e-4, math.sqrt(k * Iss), "small signals: g_m", tol=1e-7)
check_close(pair(1.0, Iss, k), Iss, "fully steered")
check_close(pair(-0.1, Iss, k), -pair(0.1, Iss, k), "odd")
r = Circuit("VA a 0 1.1\nVB b 0 1.0\nVD d 0 2\nV1 d d1 0\nV2 d d2 0\nM1 d1 a s 0 N w=10u l=1u\nM2 d2 b s 0 N w=10u l=1u\nIS s 0 100u\n.model N NMOS(vto=0.5 kp=200u)").op()
check_close(pair(0.1, Iss, k) * 1e6, (r.i("V1") - r.i("V2")) * 1e6, "as in the simulator (µA)", tol=0.05)
check_close(cmrr_db(1e-3, 1e5, 0.01), 86.02, "1 % mismatch", tol=0.01)
```

**Line by line.** Outside the range the root would be imaginary or the current would fall again: nonsense. The curve is flattened at the ends, but symmetric. Therefore a differential circuit produces only *odd* harmonics (Module 15).
:::

## 12.3 With a mirror as load: the OTA

Replace the two resistors by a PMOS current mirror. It turns the current of the left half around and adds it to the right half: a single output that uses both halves. Gain

$$A = g_m\,(r_{on}\|r_{op}),$$

30–40 dB with five transistors. This **five-transistor OTA** is the most frequent amplifier on chips.

:::quiz single
Why does one use a differential pair with a mirror instead of a single transistor, although it needs twice the current for the same g_m?
- [ ] It's faster
- [x] Its operating point is defined by the pair itself, and disturbances on both inputs cancel
- [ ] It makes less noise
- [ ] It needs less voltage
> The noise is even larger (four transistors contribute), and it needs more headroom.
:::

## 12.4 Two stages and slew rate

For more gain a common-source stage follows. $A = g_{m1}R_1\cdot g_{m2}R_2$, 70–80 dB. But now there are two nodes with a high resistance, thus two poles: with feedback that oscillates (Module 14). Remedy: a capacitor $C_c$ across the second stage. By the Miller effect it appears $g_{m2}R_2$ times larger at the first node and pushes the first pole far down, the second one up (*pole splitting*):

$$f_u = \frac{g_{m1}}{2\pi C_c},\qquad f_{p2}\approx\frac{g_{m2}}{2\pi C_L},\qquad\text{condition: }f_{p2}\gtrsim2\,f_u .$$

A zero in the right half plane at $g_{m2}/(2\pi C_c)$ disturbs; a resistor of $1/g_{m2}$ in series with $C_c$ removes it.

**Slew rate.** For a large jump at the input the pair steers its *whole* current, and no more. It charges $C_c$:

$$SR = \frac{I_{SS}}{C_c} .$$

So a large signal is slower than the bandwidth promises: a sine wave of amplitude $\hat U$ needs $2\pi f\hat U<SR$.

## 12.5 A voltage that doesn't care about temperature

$V_{BE}$ falls by 2 mV/K. The difference of two $V_{BE}$ at different current densities rises: $\Delta V_{BE} = V_T\ln N$ (Module 7, challenge). Add both with suitable weights:

$$V_{ref} = V_{BE}+m\,V_T\ln N\approx1.2\ \text V .$$

That's (not by accident) nearly the band gap of silicon: hence **bandgap reference**. It's in every chip.

:::exercise Bandgap
$V_{BE}(T) = V_{G0}-(V_{G0}-V_{BE0})\frac T{T_0}-(\eta-1)\frac{kT}q\ln\frac T{T_0}$ with V_G0 = 1.205 V, V_BE0 = 0.65 V at T0 = 300 K, η = 4. Write `vref(T, m, N)`, and `best_m(N)`: the factor m that makes the slope zero at 300 K.

```python starter
import math
K = 8.617e-5

def vbe(T, VG=1.205, V0=0.65, eta=4, T0=300.0):
    return VG - (VG - V0) * T / T0 - (eta - 1) * K * T * math.log(T / T0)

def vref(T, m, N=8):
    return vbe(T) + m * K * T * math.log(N)

def best_m(N=8):
    return 10.0
```

```python solution
import math
K = 8.617e-5

def vbe(T, VG=1.205, V0=0.65, eta=4, T0=300.0):
    return VG - (VG - V0) * T / T0 - (eta - 1) * K * T * math.log(T / T0)

def vref(T, m, N=8):
    return vbe(T) + m * K * T * math.log(N)

def best_m(N=8):
    slope = (vbe(300.01) - vbe(299.99)) / 0.02
    return -slope / (K * math.log(N))
```

```python tests
m = best_m(8)
check_close(m, 11.77, "resistor ratio", tol=0.02)
check_close((vref(301, m) - vref(299, m)) / 2, 0, "flat at 300 K", tol=1e-6)
check_close(vref(300, m), 1.283, "somewhat above the band gap", tol=0.002)
V = [vref(T, m) for T in range(233, 399, 5)]
check(max(V) - min(V) < 6e-3, "from −40 to 125 °C less than 6 mV of change")
check(max(vbe(233) - vbe(398), 0) > 0.25, "the diode alone: more than 250 mV")
```

**Line by line.** The falling and the rising part cancel to first order. The curvature remains, because $V_{BE}$ isn't quite a straight line. Good references also correct that. $N = 8$ is popular for a reason of layout: eight equal transistors can be arranged symmetrically around the ninth (Module 32).
:::

:::quiz multi
Which statements are correct?
- [x] A mirror with ratio 1:10 is best made of 1 and 10 *equal* transistors
- [x] The slew rate can be raised by more current in the input pair
- [ ] A larger C_c makes the op-amp faster and more stable
- [x] Twice as good matching costs four times the area
> A larger C_c is more stable, but slower.
:::

## Challenge questions

1. **Does it start?** Many reference circuits have a second operating point in which *all* currents are zero. Why, and what does one do?

:::answer Answer
Such circuits bias themselves: the mirror gives the current that generates the voltage that sets the mirror. Zero fulfils all equations. In the simulation one often doesn't notice, because the simulator finds the desired point. On the real chip a fraction stays dead when switched on. Hence a *start-up circuit*, which gives a small current until the right operating point is reached. And simulate *switching on* the supply, not only the operating point.
:::

2. **Offset.** The input pair has $\sigma(V_{th})$ = 1 mV. How does one get below 10 µV?

:::answer Answer
By area alone it would need 10 000 times as much. Instead: measure and subtract (*auto-zero*): in a first phase, short the inputs and store the error on a capacitor; in the second phase subtract it. Or *chopping*: swap the inputs periodically and the outputs as well; the offset becomes a high frequency that one filters out. Both also remove the 1/f noise (Module 15).
:::

## Plan your project: an op-amp on paper and in the simulator

Specification: supply 1.8 V, load 2 pF, gain ≥ 60 dB, unity-gain frequency 20 MHz, phase margin ≥ 60°, slew rate ≥ 15 V/µs, power ≤ 0.6 mW. Process as in Module 11, with L = 0.5 µm: λ = 0.08/0.1.

**What to build.** (1) The recipe: $C_c$ → $I_{SS}$ → $g_{m1}$ → W/L → second stage. (2) The netlist. (3) Bode diagram with phase margin. (4) The step response as a follower, with the slew rate.

**Milestones.** All points fulfilled, power included.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, db

CL, fu, kn, kp = 2e-12, 20e6 * 1.2, 270e-6, 70e-6
Cc = 0.35 * CL                                              # rule: more than 0.22 CL for 60 degrees
Iss = 15e6 * Cc * 1.5                                       # slew rate with reserve
gm1 = 2 * np.pi * fu * Cc
S1 = gm1 ** 2 / (kn * Iss)                                  # gm = sqrt(k Iss)
S3 = Iss / (kp * 0.3 ** 2)                                  # mirror with Vov = 0.3 V
gm3 = kp * S3 * 0.3
gm6 = 2 * np.pi * CL * 2.5 * fu                             # second pole at 2.5 fu
S6 = S3 * gm6 / gm3                                         # same Vov as the mirror: no systematic offset
I6 = Iss / 2 * S6 / S3
S5 = 2 * Iss / (kn * 0.2 ** 2)
S7 = S5 * I6 / Iss
Rz = 1 / gm6
print(f"Cc = {1e12 * Cc:.2f} pF, Iss = {1e6 * Iss:.1f} uA, gm1 = {1e6 * gm1:.0f} uS, gm6 = {1e6 * gm6:.0f} uS, I6 = {1e6 * I6:.0f} uA")
print("W/L:", ", ".join(f"{n} = {s:.1f}" for n, s in (("pair", S1), ("mirror", S3), ("source", S5), ("M6", S6), ("M7", S7))))

def amp(inputs):
    w = lambda s: f"w={0.5 * s}u l=0.5u"
    return Circuit(f"""
    VDD vdd 0 1.8
    IB vdd b {Iss}
    M8 b b 0 0 N {w(S5)}
    M5 s b 0 0 N {w(S5)}
    M1 x inn s 0 N {w(S1)}
    M2 y inp s 0 N {w(S1)}
    M3 x x vdd vdd P {w(S3)}
    M4 y x vdd vdd P {w(S3)}
    M6 out y vdd vdd P {w(S6)}
    M7 out b 0 0 N {w(S7)}
    RZ y z {Rz}
    CC z out {Cc}
    CL out 0 {CL}
    {inputs}
    .model N NMOS(vto=0.45 kp=270u lambda=0.08 cox=8m cgso=0.3n cgdo=0.3n)
    .model P PMOS(vto=-0.45 kp=70u lambda=0.1 cox=8m cgso=0.3n cgdo=0.3n)""")

c = amp("VP inp 0 0.9 ac 1\nLF out inn 1meg\nCF inn 0 1")     # closed for DC, open for the signal
f = np.logspace(1, 9, 500)
h = c.ac(f)["out"]
g = db(h)
k = np.flatnonzero(g < 0)[0]
phase = np.degrees(np.unwrap(np.angle(h)))
P = 1.8 * -c.op().i("VDD")
print(f"gain {g[0]:.1f} dB, unity gain at {f[k] / 1e6:.1f} MHz, phase margin {180 + phase[k] - phase[0]:.0f}°, power {1e3 * P:.2f} mW")

c = amp("VP inp 0 pulse(0.8 1.2 0.1u 1n 1n 0.4u 1u)\nVF out inn 0")
r = c.tran(1.0e-6, 1e-9)
o = r["out"]
rising = (r.t > 0.1e-6) & (r.t < 0.3e-6) & (o > 0.88) & (o < 1.08)
sr = np.polyfit(r.t[rising], o[rising], 1)[0]
print(f"slew rate {sr / 1e6:.0f} V/us, final value {np.interp(0.49e-6, r.t, o):.4f} V, overshoot {1000 * (o[(r.t > 0.1e-6) & (r.t < 0.5e-6)].max() - np.interp(0.49e-6, r.t, o)):.0f} mV")
```

**The recipe** goes from the output to the current: the load gives $C_c$; slew rate and $C_c$ give the current; the unity-gain frequency gives $g_{m1}$ and hence the size of the pair. The second stage must be so strong that its pole lies at 2.5 times the unity-gain frequency.

**`S6`**: M6 gets the same $V_{GS}$ as the mirror transistors. Then its current matches that of M7 without a systematic error.

**`LF` and `CF`** close the loop for DC (operating point) and open it for the signal: that's how one measures the open-loop gain in a simulator.

**Reading the results.** Every line of the specification is fulfilled, and you know for each transistor why it has its size. In a real process you'd now follow with corners, mismatch and the layout (Module 32), and the recipe would remain the same.
:::
