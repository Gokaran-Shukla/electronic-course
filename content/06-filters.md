---
title: "Frequency Response and Filters"
part: Part I · Circuits
focus: ★★★ Essential
time: 7 h
summary: Every circuit treats low and high notes differently. Transfer functions, decibels and Bode diagrams that one can draw by hand; low-pass, high-pass, band-pass; resonance and quality; filters of higher order, Butterworth and Chebyshev; poles, and how they connect frequency with time. Project - design a filter that takes the hum out of a heart signal.
---

A loudspeaker box sends the low notes to the large cone and the high ones to the small one. A receiver picks one station out of hundreds. An input of a chip ignores the noise of the power supply. All of them are filters, wanted or unwanted.

## 6.1 The transfer function

Output divided by input as a function of frequency: $H(j\omega) = \underline U_{out}/\underline U_{in}$. For the RC low-pass:

$$H = \frac1{1+j\omega RC},\qquad|H| = \frac1{\sqrt{1+(f/f_c)^2}},\qquad f_c = \frac1{2\pi RC} .$$

At the **corner frequency** $f_c$ the amplitude has fallen to $1/\sqrt2$, the power to half, the phase is −45°.

**Decibels.** Gains span many powers of ten, so one takes the logarithm:

$$G = 20\log_{10}|H|\ \text{dB}.$$

Learn these: −3 dB = 0.707, −6 dB = ½, −20 dB = 1/10, −40 dB = 1/100. The product of two stages becomes a *sum* in dB.

## 6.2 Bode diagrams by hand

Plot dB and phase over the logarithm of the frequency. Then a low-pass consists of two straight lines: horizontal at 0 dB up to $f_c$, then falling by **20 dB per decade**. The real curve is at most 3 dB below, at the corner.

Write any transfer function as a product of such factors:

$$H = K\,\frac{(1+j\omega/\omega_{z1})\cdots}{(1+j\omega/\omega_{p1})(1+j\omega/\omega_{p2})\cdots}$$

Each **pole** $\omega_p$ bends the curve down by 20 dB/decade and turns the phase by −90° in total (beginning a decade before the corner). Each **zero** $\omega_z$ does the opposite. With this one reads amplifiers like a map (Module 14).

:::widget bode
:::

:::exercise A Bode curve from poles and zeros
Write `H(f, K, zeros, poles)`: the complex transfer function for corner frequencies in Hz. And `slope(f, zeros, poles)`: the slope of the straight-line approximation at f in dB per decade.

```python starter
import numpy as np

def H(f, K, zeros, poles):
    h = K
    for p in poles:
        h = h / (1 + f / p)
    return h

def slope(f, zeros, poles):
    return -20 * len(poles)
```

```python solution
import numpy as np

def H(f, K, zeros, poles):
    h = complex(K)
    for z in zeros:
        h *= 1 + 1j * f / z
    for p in poles:
        h /= 1 + 1j * f / p
    return h

def slope(f, zeros, poles):
    return 20 * sum(f > z for z in zeros) - 20 * sum(f > p for p in poles)
```

```python tests
import numpy as np
check_close(abs(H(1000, 1, [], [1000])), 1 / np.sqrt(2), "−3 dB at the pole")
check_close(np.degrees(np.angle(H(1000, 1, [], [1000]))), -45, "and −45°")
check_close(20 * np.log10(abs(H(1e5, 100, [], [1e2, 1e3]))), 40 - 60 - 40, "two poles: 60 dB and 40 dB lost", tol=0.01)
check(slope(500, [], [100, 1000]) == -20 and slope(5000, [2000], [100, 1000]) == -20, "the slopes")
from tinyspice import Circuit
c = Circuit("V1 a 0 ac 1\nR1 a b 9k\nR2 b c 1k\nC1 c 0 100n")
f = 700.0
check_close(H(f, 1, [1 / (2 * np.pi * 1e3 * 1e-7)], [1 / (2 * np.pi * 1e4 * 1e-7)]), c.ac([f])["b"][0], "a network with a zero", tol=1e-6)
```

**Line by line.** Without the `1j` one adds amplitudes that aren't in phase. In the last test the capacitor sees 9k + 1k (the pole); and at the frequency at which $R_2$ equals the impedance of the capacitor, the curve stops falling (the zero).
:::

## 6.3 Resonance

A series circuit of R, L and C has the impedance $R+j(\omega L-\frac1{\omega C})$. At $\omega_0 = 1/\sqrt{LC}$ the reactances cancel. Only $R$ remains: the current is at its maximum, and at L and C there are voltages that are $Q$ times *larger* than the source.

$$Q = \frac{\omega_0L}R,\qquad\text{bandwidth}\ \Delta f = \frac{f_0}Q .$$

A radio tunes to a station like this. Coils reach $Q\approx100$, quartz crystals $10^5$ (Module 16).

:::quiz single
A circuit should pass 10.7 MHz with a bandwidth of 200 kHz. Which Q is needed?
- [ ] 2.1
- [x] 54
- [ ] 200
- [ ] 10.7
> 10.7 / 0.2 = 53.5.
:::

## 6.4 Steeper filters

One RC gives 20 dB per decade. Two in series give 40, but with a soft corner (−6 dB). With **complex poles** (with L and C, or with an amplifier, Module 13) one can shape the corner. The classical choices for order $n$:

- **Butterworth**: as flat as possible. $|H|^2 = \dfrac1{1+(f/f_c)^{2n}}$. The poles lie evenly on a half circle.
- **Chebyshev**: small ripples allowed, therefore steeper.
- **Bessel**: the shape of a pulse is preserved best.

A filter of order $n$ needs $n$ energy stores, and one builds it from second-order sections with

$$H(s) = \frac{\omega_0^2}{s^2+\frac{\omega_0}Qs+\omega_0^2},\qquad Q_k = \frac1{2\cos\theta_k}.$$

For a Butterworth filter of 4th order: $Q$ = 0.541 and 1.307.

:::exercise Butterworth
Write `order(f_pass, f_stop, damping_dB)`: the smallest order n of a Butterworth filter with the corner f_pass that attenuates at least `damping_dB` at f_stop. And `qs(n)` for even n: the list of the Q values of the second-order sections, ascending: $Q_k = 1/(2\cos\theta_k)$ with $\theta_k = \frac{(2k-1)\pi}{2n}$, k = 1 … n/2.

```python starter
import math

def order(f_pass, f_stop, damping_dB):
    return math.ceil(damping_dB / 20)

def qs(n):
    return [0.707] * (n // 2)
```

```python solution
import math

def order(f_pass, f_stop, damping_dB):
    need = 10 ** (damping_dB / 10) - 1
    return math.ceil(math.log(need) / (2 * math.log(f_stop / f_pass)) - 1e-9)

def qs(n):
    return sorted(1 / (2 * math.cos((2 * k - 1) * math.pi / (2 * n))) for k in range(1, n // 2 + 1))
```

```python tests
check(order(1000, 10000, 20) == 1 and order(1000, 10000, 40) == 2, "a decade away: 20 dB per order")
check(order(1000, 2000, 40) == 7, "an octave away 40 dB: order 7")
check_close(qs(2), [math.sqrt(0.5)], "second order: 0.707")
check_close(qs(4), [0.5412, 1.3066], "fourth order", tol=1e-4)
f = 1.7
h = 1
for q in qs(6):
    s = 1j * f
    h /= s * s + s / q + 1
check_close(abs(h) ** 2, 1 / (1 + f ** 12), "the product of the sections has the Butterworth shape", tol=1e-9)
```

**Line by line.** From $1+(f_s/f_c)^{2n}\geq10^{D/10}$ follows n. The sections have *different* Q: one a soft corner, another a resonance peak, and together they're flat. Three sections with Q = 0.707 each wouldn't be.
:::

## 6.5 Poles and time

The same poles determine the behaviour in time. A pole at $s = -a\pm j\omega_d$ means a contribution $e^{-at}\cos(\omega_dt)$. Hence:

- Rise time and bandwidth: $t_r\approx\dfrac{0.35}{B}$ (10 % to 90 %).
- All poles in the left half plane: everything dies away, the circuit is **stable**. A pole on the right: it grows, the circuit oscillates.
- Steep filters ring.

:::quiz multi
Which statements are correct?
- [x] A gain of −20 dB means that a tenth of the voltage arrives
- [x] An oscilloscope with 100 MHz bandwidth shows an infinitely fast edge as about 3.5 ns
- [ ] Two equal RC low-passes in series have −3 dB at the same frequency as one
- [x] At resonance the voltage at a capacitor can be larger than that of the source
> Two in series: already −6 dB there (and even more, since the second one loads the first).
:::

## Challenge questions

1. **A capacitor that is none.** A real capacitor has a series inductance of 1 nH and a series resistance of 20 mΩ. What does a 100 nF capacitor look like at 1 GHz?

:::answer Answer
Its own resonance lies at $1/(2\pi\sqrt{10^{-9}\cdot10^{-7}}) = 16$ MHz. Above that it's an inductor: at 1 GHz $|Z| = 6.3\ \Omega$, while the ideal one would have 1.6 mΩ. So next to a fast chip one puts several capacitors of different, small sizes, as close as possible, since it's the length of the leads that makes the inductance (Module 35).
:::

2. **No ideal filter.** Why can't one build a filter that passes everything below 1 kHz and nothing above it?

:::answer Answer
Its answer to a pulse would be $\sin(x)/x$, which extends infinitely far into the *past*: it would have to react before the pulse arrives. Real filters can come close at the price of delay and ringing. Digital filters working on recorded data may look into the "future", and so can do more.
:::

## Plan your project: a clean heart signal

A heart signal contains frequencies from 0.5 to 40 Hz and amplitudes of 1 mV. Added to it is hum of 50 Hz (0.5 mV) and noise of muscles above 100 Hz. Design: a high-pass at 0.5 Hz (against slow drift), a Butterworth low-pass of 4th order at 40 Hz, and a notch at 50 Hz. Simulate as circuits with ideal amplifiers between the sections.

**What to build.** (1) A test signal with pulses. (2) Second-order sections as R-L-C circuits followed by buffers (E sources). (3) The Bode curve. (4) The signal before and after.

**Milestones.** The hum falls by more than a factor of 50, the pulses remain.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, db, plot

def lowpass(k, a, b, f0, Q, R=1e3):                       # series R, L; C to ground: w0 = 1/sqrt(LC), Q = w0 L / R
    w = 2 * np.pi * f0
    L = Q * R / w
    return f"R{k} {a} x{k} {R}\nL{k} x{k} y{k} {L}\nC{k} y{k} 0 {1 / (w * w * L)}\nE{k} {b} 0 y{k} 0 1\n"

def notch(k, a, b, f0, Q, R=1e3):                         # series R; L and C in series to ground: a short circuit at f0
    w = 2 * np.pi * f0
    L = R / (w / Q)                                       # bandwidth R / L
    return f"R{k} {a} y{k} {R}\nL{k} y{k} z{k} {L}\nC{k} z{k} 0 {1 / (w * w * L)}\nE{k} {b} 0 y{k} 0 1\n"

rng = np.random.default_rng(0)
t = np.arange(0, 3, 1e-3)
beat = np.exp(-(((t % 0.8) - 0.3) / 0.012) ** 2) + 0.2 * np.exp(-(((t % 0.8) - 0.55) / 0.04) ** 2)
hum = 0.5 * np.sin(2 * np.pi * 50 * t)
muscle = 0.15 * np.sin(2 * np.pi * 180 * t + 3 * np.sin(2 * np.pi * 1.3 * t))
drift = 0.8 * np.sin(2 * np.pi * 0.08 * t)
def netlist(y):
    pwl = " ".join(f"{a:.4g} {b:.5g}" for a, b in zip(t, y))
    return (f"V1 in 0 ac 1 pwl({pwl})\nCh in h 10u\nRh h 0 {1 / (2 * np.pi * 0.5 * 10e-6)}\nE0 a 0 h 0 1\n"
            + lowpass(1, "a", "b", 40, 0.5412) + lowpass(2, "b", "c", 40, 1.3066) + notch(3, "c", "out", 50, 1.0))

c = Circuit(netlist(beat + hum + muscle + drift))
f = np.array([0.05, 0.5, 5, 20, 40, 50, 100, 180])
for fi, h in zip(f, c.ac(f)["out"]):
    print(f"{fi:6.2f} Hz: {db(h):7.1f} dB")

r = c.tran(2.9, 1e-3)
clean = Circuit(netlist(beat)).tran(2.9, 1e-3)
late = r.t > 1.2
print(f"disturbance before: {np.std((hum + muscle + drift)[:len(r.t)][late]):.3f} mV, after: {np.std((r['out'] - clean['out'])[late]):.3f} mV (pulse {clean['out'][late].max():.2f} mV)")
plot(r.t[late], r["in"][late], title="before")
plot(r.t[late], r["out"][late], title="after")
```

**The sections** are separated by ideal buffers (gain 1), so that they don't load each other. In practice these are op-amps, and one avoids the huge inductors with the circuits of Module 13.

**`notch`**: at 50 Hz the series circuit of L and C is a short circuit, and the signal vanishes.

**The comparison** with the filtered *clean* signal separates the remaining disturbance from the change of the pulse itself.

**Reading the results.** Hum and muscles are practically gone. The pulse has become lower and a little broader, because its steep edges contain frequencies above 40 Hz. Every filter costs signal. For a pulse counter this doesn't matter; for a diagnosis medical devices use a wider band (up to 150 Hz) and remove the hum in another way. This is a teaching example, not a medical device.
:::
