---
title: "Between Analog and Digital: Data Converters"
part: Part III · Analog
focus: ★★☆ Core
time: 8 h
summary: The world is continuous, computers count. Sampling and what gets lost; quantisation noise and the 6 dB per bit; digital-to-analog converters; analog-to-digital with flash, successive approximation, pipeline and delta-sigma, and which one for what; errors and calibration. Project - a 12-bit SAR converter with realistic errors, and its calibration.
---

Every microphone, every camera pixel, every antenna ends at an analog-to-digital converter (ADC). It decides how good the digital part can become at all.

## 18.1 Sampling

Look at a signal only at the times $nT$, $f_s = 1/T$. A sine wave of frequency $f$ then gives exactly the same samples as one of $f_s-f$. So:

$$\boxed{\;f_{max}<\frac{f_s}2\;}\qquad\text{(Nyquist, Shannon)}$$

Whatever lies above is folded back (**aliasing**) and can never be removed. Therefore an analog low-pass belongs *before* every ADC. Below half the sampling rate nothing is lost: the signal can be reconstructed exactly.

**Jitter.** If the clock is uncertain by $\sigma_t$, a steep signal gives an error: $SNR = -20\log_{10}(2\pi f\sigma_t)$. At 100 MHz, 1 ps limits it to 64 dB, no matter how good the converter is.

## 18.2 Quantisation

$N$ bits: $2^N$ steps of $\Delta = V_{ref}/2^N$ (1 **LSB**). The rounding error lies uniformly between $\pm\Delta/2$, with the effective value $\Delta/\sqrt{12}$. Against a full-scale sine wave:

$$\boxed{\;SNR = 6.02\,N+1.76\ \text{dB}\;}$$

Backwards, one gets from the measured ratio (with distortion: SINAD) the **effective number of bits**: $ENOB = (SINAD-1.76)/6.02$. A "16-bit" converter with 12.5 effective bits is no rarity.

:::exercise Aliasing and effective bits
Write `alias(f, fs)`: the frequency (0 … fs/2) at which a signal f appears after sampling. And `enob(y, cycles)`: `y` contains a sampled sine wave with a whole number of cycles; signal power is in that one FFT bin, everything else except DC is noise and distortion.

```python starter
import numpy as np

def alias(f, fs):
    return f % fs

def enob(y, cycles):
    P = np.abs(np.fft.rfft(y)) ** 2
    return 10 * np.log10(P[cycles] / P.sum()) / 6.02
```

```python solution
import numpy as np

def alias(f, fs):
    r = f % fs
    return min(r, fs - r)

def enob(y, cycles):
    P = np.abs(np.fft.rfft(y)) ** 2
    noise = P[1:].sum() - P[cycles]
    return (10 * np.log10(P[cycles] / noise) - 1.76) / 6.02
```

```python tests
import numpy as np
check_close([alias(30, 48), alias(47, 48), alias(100, 48)], [18, 1, 4], "folded back")
n = np.arange(4096)
x = np.sin(2 * np.pi * 127 * n / 4096)
for bits in (6, 8, 10):
    q = np.round(x * (2 ** (bits - 1) - 0.5) - 0.5) + 0.5
    check_close(enob(q, 127), bits, f"an ideal {bits}-bit converter", tol=0.12)
check(enob(x + 0.01 * x ** 3, 127) < 9, "distortion costs bits as well")
```

**Line by line.** 127 is a prime number and has no common divisor with 4096: so each sample hits a different phase, and the energy of the sine lies exactly in one bin. With a "crooked" number of cycles it would leak into all bins and pretend noise.
:::

## 18.3 Digital to analog

- **R-2R ladder** (Module 3): two resistor values.
- **Capacitor array**: charges instead of currents; no static power; capacitors match best on a chip.
- **Current sources**: 1, 2, 4, 8 … units switched to the output: fast, for radio.

**Errors.** DNL: deviation of a step from 1 LSB. INL: deviation of the curve from the straight line. The critical place is the middle: 0111→1000 switches *all* bits. If the largest is 1 % too small, the output goes *down*: not monotonic. Remedy: build the upper bits from equal units (**thermometer code**), which are switched on one after another.

## 18.4 Analog to digital: four architectures

| | principle | speed | bits | where |
|---|---|---|---|---|
| **Flash** | $2^N-1$ comparators at once | GHz | 4–8 | fast links |
| **SAR** | binary search with one comparator | 10 kHz–500 MHz | 8–18 | microcontrollers, sensors, everywhere |
| **Pipeline** | several coarse stages, each passes on the amplified rest | 10 MHz–GHz | 10–14 | radio, cameras |
| **Delta-sigma** | one bit, but very often, and pushing the noise away | up to some MHz | 16–24 | audio, measuring |

**SAR** (*successive approximation*): "Larger than half? Yes. Larger than three quarters? No. …" $N$ questions for $N$ bits. Needs only a comparator, a capacitor array and a little logic: no amplifier. The most economical architecture, a few fJ per conversion step.

**Delta-sigma.** A one-bit converter in a loop with an integrator. The integrator adds up the errors, and the loop keeps their sum small. So the error at *low* frequencies is suppressed, and pushed to high ones. A digital filter then cuts them off. With the oversampling ratio $OSR$ and order $L$ of the loop one gains $(L+\frac12)$ bits per doubling of the sampling rate.

:::quiz single
A battery monitor must measure 0–5 V with 16 bits, ten times per second. Which architecture?
- [ ] Flash
- [ ] Pipeline
- [x] Delta-sigma
- [ ] R-2R ladder
> Slow and exact: the classical home of delta-sigma. A flash converter with 16 bits would need 65 535 comparators.
:::

:::exercise A delta-sigma modulator
Write `modulator(x)` of first order: an integrator adds $x_n-y_{n-1}$, and the output $y_n$ is +1 if the integrator is ≥ 0, otherwise −1. (Start: integrator 0, y = 0.) Return the array of ±1.

```python starter
import numpy as np

def modulator(x):
    return np.where(np.asarray(x) >= 0, 1.0, -1.0)
```

```python solution
import numpy as np

def modulator(x):
    s, y, out = 0.0, 0.0, []
    for v in x:
        s += v - y
        y = 1.0 if s >= 0 else -1.0
        out.append(y)
    return np.array(out)
```

```python tests
import numpy as np
y = modulator(np.full(10000, 0.3))
check(set(np.unique(y)) <= {-1.0, 1.0}, "only one bit")
check_close(y.mean(), 0.3, "but the mean is right", tol=1e-3)
n = 65536
x = 0.7 * np.sin(2 * np.pi * 7 * np.arange(n) / n)
P = np.abs(np.fft.rfft(modulator(x))) ** 2
low, high = P[20:200].mean(), P[-5000:].mean()
check(high / low > 1e4, "the noise has moved to high frequencies")
```

**Line by line.** The difference between input and output is added up. If the output was too large for a while, the sum gets negative and the output is corrected. In the frequency domain the error is multiplied by $1-z^{-1}$: zero at DC. Two integrators do it even better.
:::

:::quiz multi
Which statements are correct?
- [x] One bit more means 6 dB more signal-to-noise ratio
- [ ] Aliasing can be removed afterwards with a digital filter
- [x] A SAR converter with 12 bits compares about 12 times per sample
- [x] In a delta-sigma converter a coarse quantiser is enough, since speed replaces accuracy
> What's been folded back looks like a real signal.
:::

## Challenge questions

1. **Adding noise makes it better?** An 8-bit converter measures a DC voltage that lies between two steps. Averaging a thousand samples gives always the same step. What helps?

:::answer Answer
A little noise (*dither*) of about 1 LSB before the converter. Then it jumps between the two steps with a probability that depends on the exact position, and the mean gives the fraction. 4 times as many samples give one more bit (3 dB per doubling). Without noise the error is not random, and averaging is useless. In audio one adds dither on purpose.
:::

2. **Two at a time.** Two equal ADCs alternate, to reach double the rate (*time interleaving*). The second one has an offset of 1 mV. What does one see in the spectrum?

:::answer Answer
A line at $f_s/2$: the error alternates with every sample. A difference in *gain* makes mirror images of the signal at $f_s/2-f$, and so does a difference in timing, growing with the frequency. All fast converters today (up to 64 interleaved) contain digital calibration against it.
:::

## Plan your project: a SAR converter with errors

A 12-bit SAR with a capacitor array: unit capacitor 1 fF with 1 % random error (so $\sigma$ falls with the root of the size), comparator noise 100 µV, kT/C noise, reference 1 V. Determine the ENOB of ten random chips. Then calibrate: measure the real weights and calculate with them.

**What to build.** (1) The array with random errors. (2) The conversion as a loop. (3) ENOB by FFT. (4) Weights from a least-squares fit to a known sine wave.

**Milestones.** After calibration more than half a bit better, for the poor chips.

:::answer Full solution with line-by-line explanation
```python
import numpy as np

rng = np.random.default_rng(4)
BITS, N, CYC = 12, 8192, 1021
kT = 1.38e-23 * 300

def make_chip(sigma=0.03):
    ideal = 2.0 ** np.arange(BITS - 1, -1, -1)              # 2048 … 1 units, and one more unit to complete the array
    c = ideal * (1 + sigma * rng.normal(size=BITS) / np.sqrt(ideal))
    return c / (c.sum() + 1 + sigma * rng.normal())         # real weights as fractions of the reference

def convert(v, w, cnoise=100e-6, Ctot=4096e-15):
    v = v + np.sqrt(kT / Ctot) * rng.normal(size=len(v))
    code, level = np.zeros((len(v), BITS)), np.zeros(len(v))
    for k in range(BITS):
        higher = v + cnoise * rng.normal(size=len(v)) >= level + w[k]
        code[:, k] = higher
        level += higher * w[k]
    return code

def enob(y):
    P = np.abs(np.fft.rfft(y)) ** 2
    return (10 * np.log10(P[CYC] / (P[1:].sum() - P[CYC])) - 1.76) / 6.02

phase = 2 * np.pi * CYC * np.arange(N) / N
v = 0.5 + 0.495 * np.sin(phase)
print(f"kT/C noise {1e6 * np.sqrt(kT / 4096e-15):.0f} uV, one LSB = {1e6 / 4096:.0f} uV")
ideal = 2.0 ** -np.arange(1, BITS + 1)
print(f"ideal weights: {enob(convert(v, ideal) @ ideal):.2f} effective bits")
print("chip   before   after calibration")
before, after = [], []
for chip in range(10):
    w = make_chip()
    B = convert(v, w)
    # calibration with a sine wave of known frequency but unknown amplitude, phase and offset
    B1 = convert(v, w)
    M = np.column_stack([B1[:, 1:], np.sin(phase), np.cos(phase), np.ones(N)])
    sol = np.linalg.lstsq(M, -B1[:, 0], rcond=None)[0]      # the weight of the largest bit is set to 1
    est = np.concatenate([[1.0], sol[:BITS - 1]])
    before.append(enob(B @ ideal)); after.append(enob(B @ est))
    print(f"{chip:3d}    {before[-1]:6.2f}   {after[-1]:6.2f}")
print(f"mean   {np.mean(before):6.2f}   {np.mean(after):6.2f};  worst chip {min(before):.2f} -> {min(after):.2f}")
```

**`make_chip`**: a capacitor of $m$ units has a relative error of $\sigma/\sqrt m$ (Pelgrom, Module 12). The solution uses 3 % for the unit, so that the effect is clear; with 1 % the chips are nearly good without calibration. Try it.

**`convert`** makes the binary search for all samples at the same time. The comparator noise is new for each decision.

**The calibration** solves for the weights: "bits times weights = sine wave". Neither amplitude nor phase has to be known, they're fitted too. Only the frequency must be.

**Reading the results.** Even with ideal weights, noise costs nearly one bit. The random chips lose up to a bit or more; with the measured weights nearly everything comes back. That's how one builds today: *small, imprecise analog circuits, and digital correction*, since digital gates have become practically free.
:::
