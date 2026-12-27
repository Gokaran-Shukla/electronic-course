---
title: "Noise and Distortion"
part: Part III · Analog
focus: ★★☆ Core
time: 7 h
summary: The lower and the upper limit of every signal. Where noise comes from - heat, the grain of charge, defects; how to calculate with densities; why the first stage decides everything; noise figure; harmonics and intermodulation; dynamic range. Project - find the noise budget of a microphone amplifier and halve it.
---

Turn up an amplifier without a signal: it hisses. That isn't bad workmanship. It's the motion of atoms. This module shows how small a signal may be, and how large.

## 15.1 Three sources

**Thermal noise.** The electrons in each resistor jitter with the temperature. Between its ends lies a random voltage with the density

$$\boxed{\;\overline{v_n^2} = 4kTR\ \text{per hertz}\;}\qquad1\ \text k\Omega\to4.07\ \text{nV}/\sqrt{\text{Hz}}\text{ at 300 K}.$$

It's *white*: equally strong at all frequencies. Remember 1 kΩ → 4 nV/√Hz, and scale with the root.

**Shot noise.** Charge comes in grains. A current over a barrier (diode, transistor) has $\overline{i_n^2} = 2qI$.

**Flicker noise (1/f).** Defects catch electrons and release them later, on all time scales. Density $\propto1/f$. In MOSFETs it's large, smaller with a large gate area: $\overline{v_n^2} = \dfrac K{WLC_{ox}f}$.

A MOSFET in saturation has the channel noise $\overline{i_n^2} = 4kT\gamma g_m$ with $\gamma\approx2/3$ (more in short channels). As a voltage at its gate: $4kT\gamma/g_m$. So *more transconductance, less noise*, and transconductance costs current.

## 15.2 Calculating with noise

- Independent sources: add the **squares**. 3 nV and 4 nV together make 5 nV. The largest dominates; ignore everything below a third of it.
- Through a circuit: $S_{out} = |H(f)|^2S_{in}$.
- Total: integrate over frequency. A first-order low-pass with corner $f_c$ has the **noise bandwidth** $\frac\pi2f_c$.

**The formula kT/C.** Resistor and capacitor: $4kTR\cdot\frac\pi2\cdot\frac1{2\pi RC}$:

$$\boxed{\;\overline{v^2} = \frac{kT}C\;}$$

$R$ has cancelled. Each sampled voltage has this noise: 1 pF gives 64 µV. It decides how large the capacitors of an analog-to-digital converter must be.

:::exercise Adding noise
Write `rn(R, T=300)`: density in V/√Hz. `total(densities)`: the sum of independent densities. `rms(density, fc)`: effective value behind a first-order low-pass with corner fc. And `ktc(C)`.

```python starter
import math
K = 1.380649e-23

def rn(R, T=300):
    return 4 * K * T * R

def total(densities):
    return sum(densities)

def rms(density, fc):
    return density * math.sqrt(fc)

def ktc(C, T=300):
    return K * T / C
```

```python solution
import math
K = 1.380649e-23

def rn(R, T=300):
    return math.sqrt(4 * K * T * R)

def total(densities):
    return math.sqrt(sum(d * d for d in densities))

def rms(density, fc):
    return density * math.sqrt(math.pi / 2 * fc)

def ktc(C, T=300):
    return math.sqrt(K * T / C)
```

```python tests
from tinyspice import Circuit
import numpy as np
check_close(rn(1000) * 1e9, 4.07, "1 kΩ: 4 nV per root hertz", tol=0.01)
check_close(total([3e-9, 4e-9]), 5e-9, "squares add", tol=1e-15)
check_close(rms(rn(5e3), 1 / (2 * math.pi * 5e3 * 1e-12)) * 1e6, ktc(1e-12) * 1e6, "kT/C from the integral", tol=1e-6)
f = np.logspace(2, 10, 2000)
n = Circuit("V1 a 0 0\nR1 a b 5k\nC1 b 0 1p", temp=26.85).noise("b", f)
check_close(math.sqrt(np.trapezoid(np.asarray(n) ** 2, f)) * 1e6, ktc(1e-12) * 1e6, "and from the simulator (µV)", tol=0.5)
```

**Line by line.** Noise densities are *powers* per hertz; for voltages one takes the root, hence the strange unit V/√Hz. Forgetting to square when adding is the classical error.
:::

:::quiz single
An amplifier has 10 nV/√Hz of input noise. Its input is driven by a source with 100 kΩ. What dominates?
- [ ] The amplifier
- [x] The source resistance: 40 nV/√Hz
- [ ] Both equally
- [ ] Nothing, since noise averages out
> Then a better amplifier changes nothing. First look at the source.
:::

## 15.3 The first stage decides

Two stages with gains $A_1,A_2$ and input noises $n_1,n_2$: referred to the input,

$$n^2 = n_1^2+\frac{n_2^2}{A_1^2}+\dots$$

With enough gain at the beginning, everything after it is unimportant. So the first transistor gets most of the current, and nothing lossy may stand before it. (A lossy cable before the antenna amplifier can't be made good again by anything; Friis' formula, Module 36.)

**Noise figure**: how much does the amplifier worsen the signal-to-noise ratio? $F = 1+\dfrac{\text{noise of the amplifier}}{\text{noise of the source}}$, $NF = 10\log F$. 0 dB is perfect; good radio receivers reach 1 dB.

## 15.4 Distortion: the upper limit

A real curve bends: $y = a_1x+a_2x^2+a_3x^3$. With $x = \hat x\cos\omega t$ there appear **harmonics** at $2\omega,3\omega$:

$$HD_2 = \frac{a_2\hat x}{2a_1},\qquad HD_3 = \frac{a_3\hat x^2}{4a_1} .$$

Double the amplitude, and HD₂ doubles, HD₃ quadruples. Differential circuits cancel the even ones.

**Intermodulation** is worse. Two neighbouring signals at $f_1,f_2$ give products at $2f_1-f_2$ and $2f_2-f_1$: right beside them, where no filter helps. Two strong stations cover a weak one. The measure is the **third-order intercept point** IP3, the (extrapolated) amplitude at which the product would be as large as the signal: $A_{IP3} = \sqrt{\frac43\left|\frac{a_1}{a_3}\right|}$.

:::exercise Measure harmonics
Write `harmonics(y, n)`: `y` contains samples over exactly one period (or an integer number, given as `periods`). Return the amplitudes of the first n harmonics. And `thd(y)`: root of the sum of the squares of the harmonics 2…10 over the first.

```python starter
import numpy as np

def harmonics(y, n, periods=1):
    Y = np.abs(np.fft.rfft(y))
    return Y[1:n + 1]

def thd(y, periods=1):
    h = harmonics(y, 10, periods)
    return h[1:].sum() / h[0]
```

```python solution
import numpy as np

def harmonics(y, n, periods=1):
    Y = 2 * np.abs(np.fft.rfft(y)) / len(y)
    return Y[periods * np.arange(1, n + 1)]

def thd(y, periods=1):
    h = harmonics(y, 10, periods)
    return np.sqrt((h[1:] ** 2).sum()) / h[0]
```

```python tests
import numpy as np
t = np.arange(1024) / 1024 * 2 * np.pi
x = 0.1 * np.cos(4 * t)
y = 10 * x + 5 * x ** 2 + 20 * x ** 3
h = harmonics(y, 3, periods=4)
check_close(h, [1 + 0.75 * 20 * 1e-3, 0.025, 0.005], "a polynomial, calculated by hand", tol=1e-9)
sq = np.sign(np.sin(t + 1e-6))
check_close(thd(sq), 0.4283, "a square wave: 43 % up to the 10th harmonic", tol=0.01)
check(thd(np.sin(t)) < 1e-12, "a clean sine wave")
```

**Line by line.** The cube also contributes to the fundamental: $\frac34a_3\hat x^3$. With negative $a_3$ (as in real amplifiers, which run into their limits) the gain falls at large amplitudes: *compression*.
:::

## 15.5 Dynamic range

From below noise limits, from above distortion. The distance in dB is the **dynamic range**. A human ear has 120 dB, a CD 96 dB, a good op-amp 110 dB. On a chip with 1 V of supply, 90 dB means a noise below 10 µV in total: that needs large capacitors ($kT/C$) and thus current. Fundamental: *4 times the power per bit (6 dB) more*. Digital circuits need only a little more per bit. That's why everything is converted to digital as early as possible (Module 18).

:::quiz multi
Which statements are correct?
- [x] Four equal amplifiers in parallel, outputs averaged, halve the noise
- [x] Flicker noise becomes smaller with a larger gate area
- [ ] A capacitor makes thermal noise
- [x] A perfectly symmetric differential amplifier has no even harmonics
> An ideal capacitor makes no noise; it only stores that of the resistor.
:::

## Challenge questions

1. **How weak may it be?** A GPS signal arrives with $10^{-16}$ W in 2 MHz bandwidth. How does this compare with thermal noise?

:::answer Answer
$kTB = 1.38\cdot10^{-23}\cdot300\cdot2\cdot10^6 = 8\cdot10^{-15}$ W. The signal is 80 times *weaker* than the noise. It's received nevertheless because each bit is spread over 20 000 known pulses: correlation adds the signal 20 000 times coherently, the noise only like the root. The gain is 43 dB. If you know what you're looking for, you can hear below the noise.
:::

2. **Is cooling worth it?** Radio telescopes cool their amplifiers to 15 K. By how much does the noise fall?

:::answer Answer
The noise *power* by a factor of 300/15 = 20 (13 dB), the voltage by 4.5. Since the sky itself has only a few kelvin, the measuring time falls with the *square* of the total noise temperature: from a year to a few days. At your desk it's useless, because the source itself is at 300 K.
:::

## Plan your project: a noise budget

A microphone (600 Ω, 1 mV RMS at normal speech) goes to a MOSFET stage, followed by an op-amp with 20 nV/√Hz. Audio band 20 Hz to 20 kHz. Get from the simulator a list of which part contributes how much, improve the worst first, and reach a signal-to-noise ratio of 70 dB... or show why it's impossible.

**What to build.** (1) Netlist with 1/f noise. (2) A budget per part, integrated over the band. (3) Three improvements, one after the other. (4) The theoretical limit by the microphone itself.

**Milestones.** Know the limit before you optimise.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit

f = np.logspace(np.log10(20), np.log10(20e3), 200)
limit = np.sqrt(4 * 1.38e-23 * 300 * 600 * 20e3)
print(f"the microphone alone: {1e9 * limit:.0f} nV, at best {20 * np.log10(1e-3 / limit):.0f} dB")

def stage(name, W, L, ID, RD, RB, RS=0.0):
    k = 100e-6 * W / L
    c = Circuit(f"""
    VDD vdd 0 12
    VS s 0 ac 1
    RMIC s m 600
    CIN m g 10u
    VB bias 0 {0.7 + np.sqrt(2 * ID / k) + ID * RS}
    RBIAS bias g {RB}
    M1 d g q 0 N w={W}u l={L}u
    RSRC q 0 {max(RS, 1e-3)}
    RD vdd d {RD}
    RNEXT nn 0 {(20e-9) ** 2 / (4 * 1.38e-23 * 300):.0f}
    E1 out 0 a 0 1
    G1 0 a d 0 1
    G2 0 a nn 0 1
    RA a 0 1k
    .model N NMOS(vto=0.7 kp=100u lambda=0.02 cox=2m kf=3e-26)""", temp=26.85)
    gain = np.abs(c.ac(f)["out"])
    n = c.noise("out", f)
    A = gain[len(f) // 2]
    parts = {k: np.sqrt(np.trapezoid(np.asarray(v) / gain ** 2, f)) for k, v in n.parts.items()}
    tot = np.sqrt(np.trapezoid((np.asarray(n) / gain) ** 2, f))
    best = sorted(parts.items(), key=lambda q: -q[1])[:5]
    print(f"{name}: gain {A / 1000:5.1f}, noise {1e9 * tot:5.0f} nV, SNR {20 * np.log10(1e-3 / tot):.1f} dB  | " + ", ".join(f"{k} {1e9 * v:.0f}" for k, v in best))

stage("first design           ", 100, 2, 0.5e-3, 10e3, 47e3, RS=1000)
stage("without source resistor", 100, 2, 0.5e-3, 10e3, 47e3)
stage("bias with 1 MOhm       ", 100, 2, 0.5e-3, 10e3, 1e6)
stage("large, more current    ", 4000, 2, 2e-3, 3e3, 1e6)
```

**The limit first**: the thermal noise of the 600 Ω of the microphone in 20 kHz is about 0.45 µV. Not even a perfect amplifier can do better than 67 dB. So 70 dB are *impossible* at this level, and you can stop looking.

**`RNEXT`**: a resistor whose thermal noise is just 20 nV/√Hz stands for the noise of the next stage. (It's a noise model, not a real part.)

**`n.parts`** gives the contribution of each part. Divided by the gain, everything is referred to the input.

**Reading the results.** The source resistor stabilises the operating point (Module 8), but it noises and costs gain. Bridged by a capacitor it would do no harm. The bias resistor is only dangerous if it's small: its noise is short-circuited by the microphone, the larger it is, the better. At the end there remain the channel noise ($g_m$ helps, i.e. width and current) and the 1/f noise (area helps). With the last variant the amplifier adds hardly anything to what the microphone itself makes.
:::
