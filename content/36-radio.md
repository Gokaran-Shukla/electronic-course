---
title: "Radio: Circuits at Gigahertz"
part: Part VI · Systems
focus: ★★☆ Core
time: 7 h
summary: How information gets through the air. Mixing, the central trick; modulation up to QAM; the budget from transmitter to receiver in decibels; low-noise amplifiers and matching with coils; mirror frequencies and why today's receivers use two branches; antennas. Project - a complete radio link in the computer, from bits to bits, with noise.
---

Take your phone out of your pocket: it contains more than ten radios (mobile, WiFi, Bluetooth, GPS, NFC). Each one receives signals weaker than a millionth of a millionth of a watt, beside transmitters a billion times stronger.

## 36.1 Mixing

Multiply two sine waves:

$$\cos\omega_1t\cdot\cos\omega_2t = \tfrac12\cos(\omega_1-\omega_2)t+\tfrac12\cos(\omega_1+\omega_2)t .$$

Sum and difference frequencies arise. So one can move a signal to any frequency: up for the transmitter (from audio to 2.4 GHz), down for the receiver (so that a converter can process it). A **mixer** is simply a switch that inverts the signal in time with a local oscillator (**LO**, from the PLL of Module 16).

*Why high frequencies at all?* The antenna must have about a quarter of the wavelength: 2.4 GHz → 3 cm; 1 kHz → 75 km. And there's more room for many users.

**The mirror.** Both $f_{LO}+f$ and $f_{LO}-f$ are moved to $f$. The unwanted one is the **image**. Remedy: a filter in front, or mix twice, once with cosine (**I**) and once with sine (**Q**). As a complex number $I+jQ$, positive and negative frequencies can be told apart. This **direct conversion** is standard today.

:::exercise Down and up
Write `down(x, f, fs)`: multiply the real signal x by $e^{-j2\pi ft}$ (complex result); and `tone(z, f, fs)`: the complex amplitude of z at the frequency f (mean of $z\,e^{-j2\pi ft}$).

```python starter
import numpy as np

def down(x, f, fs):
    t = np.arange(len(x)) / fs
    return x * np.cos(2 * np.pi * f * t)

def tone(z, f, fs):
    return np.mean(z)
```

```python solution
import numpy as np

def down(x, f, fs):
    t = np.arange(len(x)) / fs
    return x * np.exp(-2j * np.pi * f * t)

def tone(z, f, fs):
    t = np.arange(len(z)) / fs
    return np.mean(z * np.exp(-2j * np.pi * f * t))
```

```python tests
import numpy as np
fs, n = 1e6, 10000
t = np.arange(n) / fs
want, image = np.cos(2 * np.pi * 110e3 * t), np.cos(2 * np.pi * 90e3 * t)
z = down(want, 100e3, fs)
check_close(abs(tone(z, 10e3, fs)), 0.5, "110 kHz appears at +10 kHz", tol=1e-6)
check_close(abs(tone(z, -10e3, fs)), 0, "and not at −10 kHz", tol=1e-6)
z = down(image, 100e3, fs)
check_close(abs(tone(z, -10e3, fs)), 0.5, "the image at 90 kHz: at −10 kHz, separated", tol=1e-6)
```

**Line by line.** With the cosine alone (starter) both would lie at 10 kHz, on top of each other for ever. The second branch with the sine makes the difference between left and right visible. In hardware: two mixers whose clocks are shifted by a quarter of a period, and two converters.
:::

## 36.2 Modulation

Information changes amplitude, frequency or phase. Digital systems use points in the I/Q plane, the **constellation**: QPSK has 4 points (2 bits per symbol), 16-QAM 16 (4 bits), WiFi up to 4096 (12 bits). More points: more bits in the same bandwidth, but the points move closer together, and less noise is tolerated.

The absolute limit was found by **Shannon** in 1948:

$$C = B\log_2\left(1+\frac SN\right)\ \text{bit/s} .$$

Modern codes come within 1 dB of it.

:::quiz single
A channel has 20 MHz bandwidth and a signal-to-noise ratio of 30 dB. What's the highest possible data rate?
- [ ] 20 Mbit/s
- [ ] 600 Mbit/s
- [x] About 200 Mbit/s
- [ ] Unlimited with a clever code
> 20·10⁶ · log₂(1001) ≈ 199 Mbit/s.
:::

## 36.3 The link budget

Radio people calculate with **dBm**: decibels relative to 1 mW. 0 dBm = 1 mW, 20 dBm = 100 mW, −100 dBm = 0.1 pW. Then everything is a sum:

$$P_{rx} = P_{tx}+G_{tx}+G_{rx}-20\log_{10}\frac{4\pi d}\lambda .$$

**The noise floor**: $kT$ at room temperature is **−174 dBm/Hz**. In a bandwidth $B$, with the noise figure $NF$:

$$N = -174+10\log_{10}B+NF,\qquad\text{sensitivity} = N+SNR_{needed}.$$

**Friis**: in a chain, the noise of the later stages counts divided by the gain before them (Module 15):

$$F = F_1+\frac{F_2-1}{G_1}+\frac{F_3-1}{G_1G_2}+\dots$$

:::exercise How far does it reach?
Write `noise_figure(stages)`: `stages` is a list of (gain in dB, NF in dB); return the total NF in dB. `sensitivity(B, NF, snr)` in dBm; and `max_range(ptx, gains, sens, f)`: the distance in metres at which the received power falls to `sens` (free space, c = 3·10⁸).

```python starter
import math

def noise_figure(stages):
    return sum(nf for g, nf in stages)

def sensitivity(B, NF, snr):
    return -174 + B + NF + snr

def max_range(ptx, gains, sens, f):
    return 100.0
```

```python solution
import math

def noise_figure(stages):
    F, G = 1.0, 1.0
    for g, nf in stages:
        F += (10 ** (nf / 10) - 1) / G
        G *= 10 ** (g / 10)
    return 10 * math.log10(F)

def sensitivity(B, NF, snr):
    return -174 + 10 * math.log10(B) + NF + snr

def max_range(ptx, gains, sens, f):
    loss = ptx + gains - sens
    return 3e8 / f / (4 * math.pi) * 10 ** (loss / 20)
```

```python tests
good = noise_figure([(15, 1.5), (-7, 7), (30, 10)])
bad = noise_figure([(-7, 7), (15, 1.5), (30, 10)])
check_close(good, 4.72, "low-noise amplifier first", tol=0.02)
check(bad > 8, f"the lossy mixer first: {bad:.1f} dB")
s = sensitivity(1e6, 6, 10)
check_close(s, -98, "Bluetooth-like: −98 dBm")
check_close(max_range(0, 0, s, 2.45e9), 774, "1 mW reaches 770 m in free space", tol=1)
check_close(max_range(6, 0, s, 2.45e9) / max_range(0, 0, s, 2.45e9), 2.0, "6 dB more: twice the distance", tol=0.01)
```

**Line by line.** A passive lossy stage has a noise figure equal to its loss. In a building the walls take 5–15 dB each and the 770 m become 20 m. 6 dB for twice the distance: with four times the power, *or* with 6 dB less noise at the receiver, which is far cheaper.
:::

## 36.4 Matching and the front end

Every line between the stages has 50 Ω (Module 35), otherwise there are reflections. But the gate of a transistor is a capacitor. **Matching networks** of coils and capacitors transform one into the other, *without loss*. The L network: a series and a parallel reactance. From $R_{small}$ to $R_{large}$:

$$Q = \sqrt{\frac{R_{large}}{R_{small}}-1},\qquad X_{series} = QR_{small},\qquad X_{parallel} = \frac{R_{large}}Q .$$

How well it fits is given by $|S_{11}|$: the reflected part in dB. Below −10 dB: less than 10 % of the power comes back.

**LNA** (low-noise amplifier): a transistor with a small coil at its source, which produces a *real* input resistance $g_mL_s/C_{gs}$ without the noise of a resistor.

**PA** (power amplifier): 20–30 dBm with high efficiency, since it empties the battery. Conflict: efficient amplifiers distort, and QAM needs linearity. So the digital part distorts the signal in advance in the opposite sense.

:::quiz multi
Which statements are correct?
- [x] A mixer produces sum and difference of the frequencies
- [x] The first amplifier in a receiver determines most of the noise figure
- [ ] 3 dBm is three times as much power as 1 mW
- [x] With I and Q one can tell a signal from its image
> 3 dBm = 2 mW.
:::

## Challenge questions

1. **It hears itself.** In a direct-conversion receiver, a little of the LO leaks to the antenna input and is mixed with itself. What arises?

:::answer Answer
$\cos^2$ has a DC part: a constant voltage on the output, often a hundred times larger than the signal, right in the middle of the wanted band. Remedies: a high-pass (if the modulation has little content near zero), measuring and subtracting digitally, or a small intermediate frequency of 1–2 MHz (*low-IF*). In addition the flicker noise (Module 15) lies there. That's why this seemingly simplest receiver was built successfully only in the 1990s.
:::

2. **Many slow ones.** WiFi and 5G use OFDM: thousands of slow carriers side by side instead of one fast signal. Why?

:::answer Answer
Indoors the signal arrives on many ways (reflections) with delays of up to some 100 ns. With fast symbols (10 ns) they'd run into each other. With slow symbols (3–60 µs) the echo affects only the beginning, and one leaves this out (*guard interval*). The splitting is done by an FFT: cheap in digital logic. Bad carriers simply get fewer bits. The price: the sum of thousands of carriers has high peaks, and the PA must be able to handle them.
:::

## Plan your project: from bits to bits

Simulate a radio link: random bits → 16-QAM → pulse shaping → carrier → noise and an image signal → I/Q receiver → filter → decision. Measure the bit error rate over the SNR, and compare with theory.

**What to build.** (1) Mapping with Gray code. (2) Root-raised-cosine filter. (3) Transmitter at a carrier of ¼ of the sampling rate. (4) Receiver. (5) Error rate; constellation in text form.

**Milestones.** Within a factor of 1.5 of the theory.

:::answer Full solution with line-by-line explanation
```python
import math
import numpy as np

rng = np.random.default_rng(7)
SPS, SPAN, ROLL = 8, 10, 0.35                               # samples per symbol, length of the filter in symbols, roll-off

def rrc():
    t = np.arange(-SPAN * SPS // 2, SPAN * SPS // 2 + 1) / SPS
    h = np.zeros(len(t))
    for k, x in enumerate(t):
        if abs(x) < 1e-9: h[k] = 1 - ROLL + 4 * ROLL / np.pi
        elif abs(abs(4 * ROLL * x) - 1) < 1e-9: h[k] = ROLL / np.sqrt(2) * ((1 + 2 / np.pi) * np.sin(np.pi / 4 / ROLL) + (1 - 2 / np.pi) * np.cos(np.pi / 4 / ROLL))
        else: h[k] = (np.sin(np.pi * x * (1 - ROLL)) + 4 * ROLL * x * np.cos(np.pi * x * (1 + ROLL))) / (np.pi * x * (1 - (4 * ROLL * x) ** 2))
    return h / np.sqrt((h * h).sum())

H = rrc()
LEVEL = np.array([-3, -1, 3, 1]) / np.sqrt(10)              # Gray code: 00 01 11 10 lie side by side

def send(bits):
    b = bits.reshape(-1, 4)
    sym = LEVEL[2 * b[:, 0] + b[:, 1]] + 1j * LEVEL[2 * b[:, 2] + b[:, 3]]
    up = np.zeros(len(sym) * SPS, complex)
    up[::SPS] = sym
    base = np.convolve(up, H)
    n = np.arange(len(base))
    return np.sqrt(2) * np.real(base * np.exp(2j * np.pi * 0.25 * n))            # one real signal on the carrier

def receive(x, nsym):
    n = np.arange(len(x))
    z = np.sqrt(2) * x * np.exp(-2j * np.pi * 0.25 * n)                          # I and Q
    y = np.convolve(z, H)[len(H) - 1::SPS][:nsym]                                # matched filter, one value per symbol
    def bits(v):
        k = np.abs(v[:, None] - LEVEL[None, :]).argmin(1)
        return k >> 1, k & 1
    a, b = bits(y.real); c, d = bits(y.imag)
    return y, np.stack([a, b, c, d], 1).reshape(-1)

print("Eb/N0   measured     theory")
for ebn0 in (4, 6, 8, 10, 12):
    bits = rng.integers(0, 2, 200_000)
    x = send(bits)
    N0 = 1 / 4 / 10 ** (ebn0 / 10)                          # each symbol has the energy 1 and carries 4 bits
    x = x + rng.normal(0, np.sqrt(N0 / 2), len(x))
    y, out = receive(x, len(bits) // 4)
    ber = np.mean(out != bits)
    theory = 3 / 8 * math.erfc(math.sqrt(0.4 * 10 ** (ebn0 / 10)))
    print(f"{ebn0:3d} dB  {ber:.2e}   {theory:.2e}")

y, _ = receive(send(bits)[:4 * 3000 * SPS] + rng.normal(0, np.sqrt(0.0025 / 2), len(send(bits)))[:4 * 3000 * SPS], 2500)
print("\nconstellation at 20 dB:")
grid = np.zeros((17, 41), int)
for v in y:
    r, c = int(round(8 - v.imag * 7)), int(round(20 + v.real * 17))
    if 0 <= r < 17 and 0 <= c < 41: grid[r, c] += 1
for row in grid: print("   " + "".join(" .:+*#"[min(5, int(np.ceil(k / 12)))] for k in row))
```

**The filter** keeps the bandwidth small: rectangular symbols would occupy an infinitely wide spectrum. Half of it sits in the transmitter, half in the receiver: together they have zeros exactly at the neighbouring symbols, so that nothing runs into each other.

**Gray code**: neighbouring points differ in one bit only. The most frequent mistake (next to it) thus costs only one bit.

**Matched filter**: the same shape as the pulse. This gives the best possible signal-to-noise ratio at the moment of decision.

**The noise** has the density $N_0/2$ per real sample, matching the energy of the symbols.

**Reading the results.** The measured error rate lies on the theoretical curve. 2 dB more make the errors a factor of 5–20 rarer: this steep fall is why a radio link "works perfectly" or "not at all". A real system adds error correction, synchronisation of carrier and clock, and equalisation. The analog part, everything between antenna and converter, now has a clear task: *get the needed SNR to the decision with as little power as possible*.
:::
