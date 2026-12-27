---
title: "Inside Medical Devices"
part: Part IX · Inside More Machines
focus: ★★ Core
time: 7 h
summary: Circuits that listen to the body, and some that speak to it. The ECG and its millivolt under a volt of mains hum; the finger clip that measures oxygen with two LEDs; ultrasound with a hundred and twenty-eight loudspeakers; magnetic resonance, where a radio receiver becomes a camera; the pacemaker with ten years on one battery; the defibrillator. And the rules that make sure that a device never hurts. Project - a heartbeat detector that finds the pulse in a noisy, wandering signal.
---

Map: [medical devices](../computer.html?map=medical).

:::warn This module explains how the devices work, so that you understand them. It isn't medical advice, and home-built circuits must never be connected to a person while they're connected to the mains, not even through a computer. Section 52.5 explains why.
:::

## 52.1 A millivolt from the heart: the ECG

With each beat a wave of voltage runs over the heart. On the skin about **1 mV** remains, between 0.05 and 150 Hz. The problems:

- **Mains hum**: the body is an antenna; it hangs at 1 V and more at 50/60 Hz: a thousand times the signal. But it's (nearly) the *same* on both arms: a **common-mode** signal.
- **Electrodes** are little batteries: up to 300 mV of direct voltage that changes slowly.
- **Muscles** make noise from 20 Hz on.

**The circuit**: an instrumentation amplifier (Module 13) with an input resistance over 10 MΩ and a common-mode rejection of 100 dB. [Run it](../schematic.html?show=ECG%20amplifier%3A%20heartbeat%20out%20of%20hum): 1 V of hum disappears, 20 mV of pulse remain. In the first stage the gain is only 5–10, because of the electrode voltage. After it a high-pass at 0.05 Hz, then an ADC with 24 bits (delta-sigma, Module 18).

**The driven right leg**: measure the common-mode voltage, invert and amplify it, and give it back to the body through a third electrode (via a large protective resistor). A feedback loop with the human as a part: the hum falls by another factor of 100.

**EEG** (brain): 10–100 µV, the same circuits, with less noise. **EMG** (muscles): 0.1–5 mV.

:::quiz single
The two electrodes have different contact resistances: 10 kΩ and 60 kΩ. Why does the hum increase although the amplifier has an excellent common-mode rejection?
- [x] The input resistance of the amplifier forms unequal dividers, and so common-mode turns into a difference
- [ ] The amplifier gets too warm
- [ ] The resistors produce hum
- [ ] It doesn't increase
> With 10 MΩ at the input: 50 kΩ/10 MΩ = 0.5 % of one volt = 5 mV: five times the signal. Hence input resistances of 1 GΩ and more, and electrode gel.
:::

## 52.2 Light through the finger: the pulse oximeter

Blood with oxygen is bright red, without it dark red. Two LEDs, red (660 nm) and infrared (940 nm), shine alternately through the finger, a photodiode receives the light.

- **Photodiode + transimpedance amplifier**: some 100 nA to volts (Module 13).
- **Time slots**: red, dark, infrared, dark: 500 times per second. The dark value is subtracted: so the room light drops out.
- The trick: skin, bone and veins absorb constantly; only the *arteries* pulsate, by 1–2 %. So take the ratio of the pulsating to the constant part (AC/DC) for both colours: everything that doesn't pulsate cancels, also the thickness of the finger and the brightness of the LEDs.

$$R=\frac{(AC/DC)_{660}}{(AC/DC)_{940}},\qquad SpO_2\approx110-25R$$

The numbers come from comparisons with blood samples. The method has limits: cold fingers, movement, nail varnish, and it's less accurate with dark skin, which was tested too rarely for a long time.

:::exercise From two curves to a percentage
Write `ratio(red, ir)`: from two lists of light values over some heartbeats: AC = (largest − smallest), DC = mean. And `spo2(red, ir)`: by the formula above, limited to 0…100.

```python starter
def ratio(red, ir):
    return (max(red) - min(red)) / (max(ir) - min(ir))

def spo2(red, ir):
    return 110 - 25 * ratio(red, ir)
```

```python solution
def ratio(red, ir):
    f = lambda x: (max(x) - min(x)) / (sum(x) / len(x))
    return f(red) / f(ir)

def spo2(red, ir):
    return min(100.0, max(0.0, 110 - 25 * ratio(red, ir)))
```

```python tests
from math import sin, pi
t = [k / 100 for k in range(300)]
beat = [sin(2 * pi * 1.2 * x) for x in t]
def finger(r, bright, thick):
    return [bright * thick * (1 - 0.01 * r * b) for b in beat], [2 * bright * thick * (1 - 0.01 * b) for b in beat]
check_close(ratio(*finger(0.5, 1, 1)), 0.5, "the ratio", tol=2e-3)
check_close(spo2(*finger(0.5, 1, 1)), 97.5, "97.5 %: normal", tol=0.05)
check_close(spo2(*finger(0.5, 0.3, 0.2)), 97.5, "weaker LEDs and a thicker finger change nothing", tol=0.05)
check(spo2(*finger(0.2, 1, 1)) == 100, "never more than 100 %")
```

**Line by line.** Dividing by the mean makes the result independent of everything constant. A measurement that only needs *ratios* is almost always better than one that needs absolute values: the same thought as in Module 18 (ratiometric converters) and in the load cell of Module 37.
:::

## 52.3 Hearing pictures: ultrasound

A probe with 128–256 piezo elements sends pulses of 2–15 MHz and listens to the echoes. 1540 m/s in tissue: 1 cm of depth = 13 µs there and back.

- **Transmitter**: pulses of ±100 V, each element with its own delay of some ns: the waves meet at a focus. The direction is steered purely electronically.
- **Transmit/receive switch**: protects the receiver from 100 V, and 10 µs later lets 10 µV through.
- **Receiver**: per channel an LNA, a **time-gain amplifier** (echoes from the depth are weaker: 1 dB per cm and MHz; so the gain rises during the reception by 40–80 dB), an ADC with 12–14 bits and 50 MHz.
- **Beamformer**: for each point of the picture, all channels are shifted by the right delay and added: digital, some $10^{10}$ additions per second.
- **Doppler**: the frequency shift of the echoes shows the speed of the blood.

All in one chip with thousands of vibrating membranes instead of crystals: such a probe fits on a phone.

## 52.4 A radio that sees: magnetic resonance

In a field of 1.5 T (a superconducting coil, 4 K) hydrogen nuclei precess with 42.58 MHz per tesla: at **63.9 MHz**. A short radio pulse tips them; then they themselves radiate and are received by coils: µV signals, LNA, I/Q receiver (Module 36).

**Where does the signal come from?** A second, weak field that rises from left to right (**gradient**): then nuclei on the right precess *faster*. The place has become a frequency, and a Fourier transform is the picture. Gradient amplifiers are the strongest class D amplifiers there are: 1000 V, 900 A, switched within 200 µs. They make the loud knocking.

:::exercise A picture from a radio signal
One dimension: protons with the density `rho[k]` at the positions x_k = (k − n/2)·dx, gradient G (T/m). The received signal (after mixing with the central frequency) is $s(t)=\sum\rho_ke^{-i\gamma Gx_kt}$ with $\gamma=2\pi\cdot42.58\cdot10^6$. Write `signal(rho, dx, G, t)` for an array of times, and `image(s)`: the density back from n samples at the times $t_m=(m-n/2)\,\Delta t$ with $\gamma G\,dx\,\Delta t=2\pi/n$.

```python starter
import numpy as np
GAMMA = 2 * np.pi * 42.58e6

def signal(rho, dx, G, t):
    x = np.arange(len(rho)) * dx
    return np.array([np.sum(rho * np.cos(GAMMA * G * x * tt)) for tt in t])

def image(s):
    return np.abs(np.fft.fft(s))
```

```python solution
import numpy as np
GAMMA = 2 * np.pi * 42.58e6

def signal(rho, dx, G, t):
    x = (np.arange(len(rho)) - len(rho) // 2) * dx
    return np.exp(-1j * GAMMA * G * np.outer(t, x)) @ rho

def image(s):
    return np.abs(np.fft.fftshift(np.fft.ifft(np.fft.ifftshift(s))))
```

```python tests
import numpy as np
n, dx, G = 64, 2e-3, 10e-3
rho = np.zeros(n); rho[12:20] = 1.0; rho[30:34] = 0.4; rho[45] = 2.0
dt = 2 * np.pi / (n * GAMMA * G * dx)
t = (np.arange(n) - n // 2) * dt
s = signal(rho, dx, G, t)
check_close(image(s), rho, "the density profile comes back exactly", tol=1e-9)
check_close(1e6 * n * dt, 1174, "all of it within 1.2 ms", tol=2)
k = np.abs(t) < 9 * dt
check(np.abs(image(np.where(k, s, 0)) - rho).max() > 0.5, "with a quarter of the samples the picture is blurred: fine details are in the late samples")
```

**Line by line.** The signal *is* the Fourier transform of the body. For two dimensions one repeats this with different gradients in the second direction and fills a plane line by line ("k-space"). Modern scanners measure only a quarter of the lines and calculate the rest, with several coils or trained networks.
:::

## 52.5 Devices that act, and rules that protect

**Pacemaker**: listens for the heart's own signal (an amplifier with 1 µA!), and gives a pulse only if it doesn't come: 2–5 V for 0.4 ms, from a capacitor. Total consumption 10–20 µA: ten years from 1 Ah. The lower limits of Module 31 in their purest form: 32 kHz clock, transistors below threshold, everything asleep between two beats.

**Defibrillator**: a capacitor of 100–200 µF is charged to 1500–2000 V in seconds (flyback converter), and discharged through coil and chest: 150–200 J in 10 ms. An H-bridge reverses the direction halfway (biphasic: needs less energy). [Run a simplified one](../schematic.html?show=Defibrillator%3A%20charge%2C%20then%20shock).

**Insulin pump, hearing aid, cochlear implant**: small computers with sensors, motors or electrodes, supplied by coils through the skin (Module 48).

**Protection of the patient.** On dry skin 50 V are barely dangerous. But through electrodes with gel, or a wire that leads to the heart, **50 µA** can be fatal. So:

- The part that touches the patient is **isolated** from everything else: 5000 V of test voltage; energy through a small transformer, data through light or capacitors.
- Leakage currents through the *capacitance* of the isolation (100 pF at 230 V, 50 Hz: 7 µA) are limited to 10 µA for direct contact with the heart, even if one part fails.
- Two independent barriers everywhere. A device must be safe with *any single fault*, and must notice the fault.
- A defibrillator may be used on a person who is connected to other devices: their inputs must withstand 5000 V.

:::quiz multi
Which statements are correct?
- [x] In magnetic resonance a gradient turns position into frequency
- [x] The pulse oximeter only uses the pulsating part of the light
- [ ] An ordinary mains adapter is good enough as isolation for an ECG
- [x] A pacemaker manages with some microamperes
> Ordinary adapters allow leakage currents of up to 250–500 µA, and may fail with a single fault.
:::

## Challenge questions

1. **A watch as an ECG.** A smartwatch has one electrode on the back and one on the crown, for a finger of the other hand. No third electrode, dry contacts. What makes it possible all the same?

:::answer Answer
The watch is battery-operated and small: it has only some pF to earth, so it *floats along* with the body's hum, and hardly any common-mode voltage arises. The dry contacts have some 100 kΩ to MΩ: hence input stages with over 1 GΩ and less than 1 pF, placed directly behind the electrode. The rest is done by digital filters and by averaging. It's one lead instead of twelve: enough for the rhythm (atrial fibrillation), not for an infarction. In the first seconds one sees the baseline drift: the electrode voltages settle.
:::

2. **Loud knocking.** Why must the gradient coils of an MRI scanner be switched so quickly, and what limits the speed?

:::answer Answer
The nuclei's signal fades within 10–100 ms, and in this time as many lines as possible must be recorded. Technically: $U=L\,dI/dt$: 300 µH, 900 A in 200 µs: 1350 V. Biologically: a rapidly changing field induces voltages in the *body*; at more than about 50–200 T/m per ms it makes nerves twitch. So today the patient, not the amplifier, is the limit. The noise is the force on the coils in the 1.5 T field: a loudspeaker of the weight of a car.
:::

## Plan your project: find the heartbeats

A synthetic ECG: 60 s with a varying rhythm, plus wandering baseline, hum, muscle noise and two bursts of movement. Find all the beats.

**What to build.** (1) The signal. (2) Filters with integer-friendly formulas, as they run in a watch: band-pass, derivative, square, moving average. (3) An adaptive threshold with a refractory time of 200 ms. (4) Count hits and errors; calculate heart rate and its variability.

**Milestones.** At least 98 % of the beats found, at most one false alarm.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import plot

rng = np.random.default_rng(11)
FS, T = 250, 60.0
t = np.arange(int(FS * T)) / FS

# ---------------------------------------------------------- a heart with a breathing rhythm
beats, x = [], 0.5
while x < T - 0.5:
    beats.append(x)
    x += 0.85 + 0.07 * np.sin(2 * np.pi * 0.25 * x) + rng.normal(0, 0.02)
beats = np.array(beats)
bump = lambda c, w, a: a * np.exp(-((t - c) / w) ** 2)
ecg = sum(bump(b - 0.17, 0.025, 0.12) - bump(b - 0.03, 0.010, 0.12) + bump(b, 0.011, 1.0) - bump(b + 0.03, 0.011, 0.25) + bump(b + 0.25, 0.05, 0.30) for b in beats)
noise = (0.6 * np.sin(2 * np.pi * 0.2 * t) + 0.3 * np.sin(2 * np.pi * 0.05 * t + 1)     # breathing moves the baseline
         + 0.25 * np.sin(2 * np.pi * 50 * t) + rng.normal(0, 0.06, t.size))            # hum and muscles
for c in (20.0, 41.0):                                      # movement of the electrodes
    noise += 1.2 * np.exp(-((t - c) / 0.5) ** 2) * np.sin(2 * np.pi * 3 * t)
raw = ecg + noise                                           # in mV

# ---------------------------------------------------------- filters that need hardly more than additions
def mean(x, n):                                             # moving average of n values, delay (n - 1)/2
    c = np.cumsum(np.concatenate([np.zeros(n), x]))
    return (c[n:] - c[:-n]) / n

y = mean(raw, 5)                                            # 5 values = 20 ms = one period of the hum: a zero at 50 Hz
y = mean(y, 5)
low = mean(y, 25)
band = y - np.concatenate([low[12:], np.full(12, low[-1])])  # subtract the slow part: a band-pass of about 7-20 Hz
d = np.zeros_like(band)
d[4:] = (2 * band[4:] + band[3:-1] - band[1:-3] - 2 * band[:-4]) / 8         # slope
e = mean(d * d, 30)                                         # energy of the slope in 120 ms

# ---------------------------------------------------------- adaptive threshold (Pan and Tompkins, 1985)
sig, noi = e[:2 * FS].max() * 0.5, e[:2 * FS].mean()
found, last = [], -FS
for k in range(1, e.size - 1):
    if e[k] >= e[k - 1] and e[k] > e[k + 1]:                # a local maximum
        thr = noi + 0.30 * (sig - noi)
        if e[k] > thr and k - last > 0.2 * FS:              # high enough, and the heart can beat again
            a = max(0, k - 45)
            found.append(a + np.argmax(band[a:k]))          # the exact place: the highest point shortly before
            last = k
            sig = 0.875 * sig + 0.125 * min(e[k], 3 * sig)
        elif e[k] <= thr:
            noi = 0.875 * noi + 0.125 * e[k]
found = (np.array(found) - 4) / FS                         # the two averages have delayed everything by 4 samples

# ---------------------------------------------------------- comparison with the truth
hit = sum(np.abs(found - b).min() < 0.06 for b in beats)
false = sum(np.abs(beats - f).min() > 0.06 for f in found)
snr = 10 * np.log10(np.mean(ecg ** 2) / np.mean(noise ** 2))
print(f"signal-to-noise ratio of the raw signal: {snr:.1f} dB")
print(f"{beats.size} beats, {hit} found ({100 * hit / beats.size:.1f} %), {false} false alarms")
rr, rt = np.diff(found), np.diff(beats)
print(f"heart rate {60 / rr.mean():.1f} per minute (true {60 / rt.mean():.1f}), variability {1000 * rr.std():.0f} ms (true {1000 * rt.std():.0f} ms)")
s = slice(int(5.0 * FS), int(8.0 * FS), 6)
plot(t[s], raw[s], title="raw signal in mV")
plot(t[s], 1000 * e[s], title="after the filters")
```

**`mean(raw, 5)`**: an average over exactly one period of the hum (20 ms at 50 Hz) is a notch filter without a single multiplication. In countries with 60 Hz choose another sampling rate.

**`y - low`**: subtracting a slow average is a high-pass: the breathing disappears. `low[12:]` compensates its delay.

**Slope, square, average**: the *steep* part of the ECG is the beat (QRS complex). The square makes everything positive and prefers large values; the average turns the two flanks into a single hill.

**The threshold** follows both the height of the beats and the level of the noise. So it works for weak and strong signals without any adjustment, and recovers after a disturbance.

**The exact place** isn't the top of the hill but the highest point of the filtered signal just before it. Otherwise the two flanks of the beat would compete, and the variability would come out wrong.

**Refractory time**: the heart can't beat again within 200 ms. Biological knowledge replaces electronics.

**Reading the results.** The noise is stronger than the signal, and nevertheless practically all beats are found. This algorithm of 1985 needs less than a microwatt as a circuit, and it's still inside many pacemakers and watches.
:::
