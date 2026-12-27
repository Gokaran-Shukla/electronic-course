---
title: "Inside a Mobile Phone II: Radio, Camera, Sensors, NFC"
part: Part VIII · Inside a Mobile Phone
focus: ★★★ Essential
time: 9 h
summary: The parts that connect a phone with the world. The radio front end with its forest of filters; the modem; antennas in the frame; how a phone knows where it is; the camera from the lens to the finished picture; motion sensors made of silicon springs; microphones, vibration and fingerprint; the contactless card in the phone. Project - pay without contact, with two coils, a rectifier and load modulation, simulated in SPICE.
---

The first module on phones was about energy. This one is about the senses.

## 49.1 The way to the base station

In Module 36 you met a radio receiver. A phone must master 30 to 50 frequency bands from 600 MHz to 6 GHz (and in some countries 24–40 GHz), several of them at the same time.

**The front end**, from the antenna inwards:

1. **Antenna tuner**: switches and capacitors that match the antenna again and again, since your hand detunes it.
2. **Antenna switch**: transistors on an insulating substrate (*SOI*), with 0.3 dB of loss and very little distortion.
3. **Filters**: one for each band and direction, 60 to 100 of them. They're not made of coils, but of *sound*: a piezoelectric crystal (**SAW**, **BAW**) turns the signal into a mechanical oscillation. Sound is 100 000 times slower than light: at 2 GHz the wavelength is only 2 µm. Quality factors of 1000–3000, on 1 mm².
4. **Duplexer**: two filters that separate sending and receiving. It must keep one's own transmitter (+23 dBm) away from the receiver (−100 dBm): 12 powers of ten, at the same time, on the same antenna.
5. **LNA** for receiving, **power amplifier** (PA) for sending, made of GaAs or GaN instead of silicon because of the higher voltage and efficiency.

**Envelope tracking**: a PA is efficient only at full output. But the signals of 4G and 5G have high peaks and are usually far below. So a fast converter lets the *supply voltage* of the PA follow the envelope of the signal, with 100 MHz of bandwidth. Saves a third of the energy.

**Transceiver**: mixers, PLLs, converters (Module 36). **Modem**: digital: FFT for thousands of carriers, channel estimation, error correction with LDPC and polar codes, and a protocol stack of some million lines of software. It does more calculations per second than the main processor.

**MIMO**: four antennas at each end send four different data streams on the *same* frequency. In the receiver a 4 × 4 matrix equation is solved for each carrier: possible because each path through the room is different.

:::quiz single
Why are there around 80 filters in a phone?
- [x] For each frequency band and direction one is needed, and good filters can hardly be tuned
- [ ] As a reserve, in case some fail
- [ ] For better sound
- [ ] Because of the four antennas
> A filter whose frequency could be shifted freely with the same quality would be a dream of the industry.
:::

## 49.2 Where am I?

**GNSS** (GPS, Galileo, BeiDou, GLONASS): some 30 satellites per system send "it's now exactly …, and I'm at …" with atomic clocks. The receiver measures the arrival times. The difference is the distance: 1 ns = 30 cm. The phone's own clock is wrong, but by the *same* amount for all satellites. So there are four unknowns ($x,y,z$, clock error), and one needs four satellites.

The signal arrives with $10^{-16}$ W, below the noise. By comparing with the known code sequence (**correlation**, 1023 to 10 230 chips long) it's lifted out of it (Module 15).

:::exercise Position from distances
In the plane: satellites at known positions, measured distances that all contain the same unknown error b: $\rho_i = |\mathbf p-\mathbf s_i|+b$. Write `locate(sats, rho)`: Gauss–Newton from the start (0, 0, 0): linearise, solve the least-squares problem with `np.linalg.lstsq`, 10 rounds. Return (x, y, b).

```python starter
import numpy as np

def locate(sats, rho):
    w = 1 / np.asarray(rho)
    p = (np.asarray(sats) * w[:, None]).sum(0) / w.sum()
    return p[0], p[1], 0.0
```

```python solution
import numpy as np

def locate(sats, rho):
    sats, rho = np.asarray(sats, float), np.asarray(rho, float)
    x = np.zeros(3)
    for _ in range(10):
        d = x[:2] - sats
        r = np.sqrt((d ** 2).sum(1))
        J = np.column_stack([d / r[:, None], np.ones(len(r))])
        x = x + np.linalg.lstsq(J, rho - (r + x[2]), rcond=None)[0]
    return tuple(x)
```

```python tests
import numpy as np
S = [(-15, 20), (0, 26), (12, 22), (22, 9)]
true = np.array([1.5, -0.7])
d = [np.hypot(*(true - s)) + 0.9 for s in np.array(S, float)]
check_close(locate(S, d), [1.5, -0.7, 0.9], "position and clock error", tol=1e-6)
rng = np.random.default_rng(0)
err = lambda S: np.std([locate(S, [np.hypot(*(true - s)) + 0.9 + rng.normal(0, 1e-3) for s in np.array(S, float)])[:2] for _ in range(200)], axis=0).max()
near = [(10, 24), (11, 23.6), (12, 23), (13, 22.4)]
check(err(near) > 5 * err(S), f"{err(near) / err(S):.0f} times: satellites close together in the sky: the same measuring errors give a far worse position")
```

**Line by line.** Each round replaces the circles by their tangents (Newton, as in Module 10). `J` contains the directions to the satellites. If these are all similar, small errors are blown up: that's the *dilution of precision*, and the reason why the position is worse in narrow streets.
:::

In buildings: WiFi and mobile network (known positions of stations), **UWB** (pulses of 2 ns, distances to 10 cm), pressure sensor for the floor, motion sensors in between.

## 49.3 The camera

**Lens** → **sensor** → **image processor**.

- **Focus and stabilisation**: the lens (or the sensor) hangs on springs, moved by a coil in a magnetic field, controlled by Hall sensors and gyroscope: a voice coil as in a hard disk (Module 43), a thousand corrections per second.
- **Sensor**: 50–200 million pixels of 0.6–2 µm. Three chips on top of each other: photodiodes, transistors, and logic with memory, connected by millions of copper contacts. In front of the pixels small lenses and colour filters in the **Bayer pattern**: per 2 × 2 pixels one red, two green, one blue.
- **Electrons**: in dim light a pixel receives some 10 photons. The noise of light itself is $\sqrt N$ (shot noise, Module 15). No circuit can improve on that, only more light: larger pixels, longer exposure, or *several pictures added up*. That's why each photo today consists of 5 to 15 single ones, aligned and combined.
- **Image processor**: subtract the dark level, repair dead pixels, interpolate colours (**demosaicing**), white balance, reduce noise, tone curve, sharpen, compress. 2 billion pixels per second, as a fixed circuit.

:::exercise Demosaicing
A Bayer picture: a list of rows; even rows R G R G …, odd rows G B G B …. Write `green(raw, x, y)`: the green value at the pixel (x, y): itself if green, otherwise the mean of its up to four direct neighbours. And `snr_db(photons, frames)`: signal-to-noise ratio in dB when several pictures are added (only shot noise).

```python starter
import math

def green(raw, x, y):
    return raw[y][x]

def snr_db(photons, frames=1):
    return 20 * math.log10(photons * frames)
```

```python solution
import math

def green(raw, x, y):
    if (x + y) % 2 == 1:
        return raw[y][x]
    n = [raw[b][a] for a, b in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)) if 0 <= b < len(raw) and 0 <= a < len(raw[0])]
    return sum(n) / len(n)

def snr_db(photons, frames=1):
    total = photons * frames
    return 20 * math.log10(total / math.sqrt(total))
```

```python tests
R = [[90, 10, 92, 12], [14, 50, 16, 52], [94, 18, 96, 20]]
check(green(R, 1, 0) == 10, "a green pixel")
check(green(R, 1, 1) == (10 + 18 + 14 + 16) / 4, "at a blue pixel: the mean of four")
check(green(R, 0, 0) == (10 + 14) / 2, "in the corner")
check_close(snr_db(100), 20, "100 photons: 20 dB")
check_close(snr_db(10, 10), snr_db(100), "ten dark pictures are as good as one with ten times the light", tol=1e-9)
```

**Line by line.** Two thirds of the colours in every photo are invented, i.e. interpolated. At fine patterns (a striped shirt) this goes wrong visibly: *moiré*. Better methods look along edges instead of across them.
:::

## 49.4 Silicon that feels

**Accelerometer** (MEMS): a mass of silicon, some micrograms, hangs on etched springs. Combs of fingers form capacitors. An acceleration of 1 g shifts the mass by some 10 nm, and the capacitance changes by some fF. An amplifier with chopping (Module 12) measures down to $10^{-18}$ F.

**Gyroscope**: a mass vibrates at 20–30 kHz. If the phone turns, the **Coriolis force** $2m\,\mathbf v\times\boldsymbol\Omega$ pushes it sideways: measured in the same way, and separated from the drive by a synchronous demodulator (a mixer, Module 36).

**Sensor fusion**: the gyroscope is quick but drifts; the accelerometer always knows where "down" is, but shakes. Together: a Kalman filter again.

**Compass**: Hall or TMR sensors. **Pressure**: a membrane with strain gauges: 1 Pa resolution, 10 cm of height. **Microphones**: a membrane and a perforated plate as a capacitor, 2–4 of them, so that noises from a certain direction can be subtracted. **Vibration**: a mass on a spring, driven by a coil *exactly at its resonance* (150–230 Hz); the chip measures the voltage which the moving mass induces, and follows it.

**Fingerprint**: under the display: a light flash and a camera, or **ultrasound**: a piezo layer sends pulses of 10 MHz; between ridge and valley of the skin the echo differs. Capacitive ones measure the distance to the skin with 50 000 tiny plates.

## 49.5 The card in the phone: NFC

Reader and phone (or bank card) at up to 5 cm, at 13.56 MHz, with coupled coils: a *transformer* with bad coupling.

- **Energy**: the field of the reader induces some volts in the card's coil; resonance with a capacitor raises them; a rectifier supplies the chip. A bank card has no battery!
- **Reader → card**: the reader switches its field off for 3 µs at a time (Miller code).
- **Card → reader**: **load modulation**: the card connects an additional resistor to its coil, in time with an 847 kHz subcarrier. The reader feels it as a change of the voltage at *its* coil, by about a per cent. Filter, amplify, decide.
- **Security**: the secure element calculates an answer to a random number, with a key that never leaves the chip. Copying the radio signal is therefore useless.

:::quiz multi
Which statements are correct?
- [x] A bank card gets the energy for calculating from the reader's field
- [x] For a position with unknown clock error in space one needs at least four satellites
- [ ] The filters in a phone's front end are small coils
- [x] A camera sensor measures only one colour per pixel
> They work with sound waves in crystals.
:::

## Challenge questions

1. **Aeroplane mode?** At the edge of reception the phone gets warm and the battery empties. Why just there?

:::answer Answer
The base station orders the phone to raise its transmitting power until it's understood: from microwatts nearby to 200 mW at the edge. With an efficiency of 20–40 % the PA then needs up to 1 W. In addition slower and more robust modulation: the same data take ten times as long. And while searching for a network the receiver runs permanently. Without reception, aeroplane mode really saves a lot.
:::

2. **Take one away.** Manufacturers removed the headphone socket. Which circuits took over its tasks, and at what cost?

:::answer Answer
DAC and amplifier moved into the headphones; between them now lie Bluetooth transmitter, receiver, a codec that compresses the sound, and another battery on each side. Energy: a cable costs nothing, Bluetooth about 5–10 mW on each side. Delay: 0 against 40–200 ms. Gained: room for battery and antenna, one opening less for water. Technically it's an exchange of simplicity for space, and each such decision is a budget in milliwatts and cubic millimetres.
:::

## Plan your project: pay without contact

Simulate NFC in SPICE: the reader with 13.56 MHz, a resistor and a resonant coil; coupling $k$ = 0.02 to 0.2; the card with a resonant coil, rectifier, storage capacitor, load (the chip) and a transistor for load modulation. The card sends the bits 1 0 1 1 0. Recover them at the reader.

**What to build.** (1) Both resonant circuits. (2) Supply voltage of the card over the distance. (3) Load modulation. (4) In the reader: envelope, mean per bit, threshold.

**Milestones.** The card gets over 2 V for k = 0.1, and all bits arrive.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, plot

F = 13.56e6
L1, L2 = 1.0e-6, 2.5e-6                                     # coils of reader and card
C1, C2 = 1 / ((2 * np.pi * F) ** 2 * L1), 1 / ((2 * np.pi * F) ** 2 * L2)
BIT = 3e-6                                                  # shorter than in reality (9.4 us), so that the simulation stays short
BITS = [1, 0, 1, 1, 0]

def link(k, bits=(), stop=6e-6):
    pw = ["0 0"]
    for n, b in enumerate(bits):                            # gate voltage of the modulating transistor
        t0 = 6e-6 + n * BIT
        pw += [f"{t0:.4g} {5 * (bits[n - 1] if n else 0)}", f"{t0 + 5e-8:.4g} {5 * b}"]
    gate = "pwl(" + " ".join(pw) + ")" if bits else "0"
    c = Circuit(f"""
    V1 s 0 sin(0 5 {F})
    R1 s a 40
    C1 a b {C1}
    L1 b 0 {L1}
    RL1 b 0 2.5k
    L2 p q {L2}
    K1 L1 L2 {k}
    C2 p q {C2}
    D1 p vcc DS
    D2 q vcc DS
    D3 0 p DS
    D4 0 q DS
    CS vcc 0 3n
    RCH vcc 0 3k
    DZ 0 vcc DZ
    SM vcc m g 0 SW
    RM m 0 600
    VG g 0 {gate}
    .model DS D(is=1e-8 n=1.05 cjo=2p)
    .model DZ D(is=1e-12 n=1 bv=5.5)
    .model SW SW(ron=5 roff=10meg vt=2.5 vh=0.5)
    """)
    r = c.tran(stop, 4e-9, uic=True)
    return r

for k in (0.02, 0.05, 0.1, 0.2):
    r = link(k)
    print(f"coupling {k:.2f}: supply of the card {r['vcc'][-1]:.2f} V, power for the chip {1000 * r['vcc'][-1] ** 2 / 3000:.2f} mW")

r = link(0.1, BITS, 6e-6 + BIT * len(BITS))
t, u = r.t, r["b"]
print(f"supply of the card while sending: {r['vcc'][t > 5e-6].min():.2f} … {r['vcc'][t > 5e-6].max():.2f} V")
# ---------------------------------------------------------- the reader: amplitude of its own coil voltage
grid = np.arange(4e-6, t[-1], 1 / F / 16)
v = np.interp(grid, t, u)
m = 16 * 4                                                  # over four periods
c, s = np.cos(2 * np.pi * F * grid), np.sin(2 * np.pi * F * grid)
box = np.ones(m) / m
env = 2 * np.hypot(np.convolve(v * c, box, "same"), np.convolve(v * s, box, "same"))
means = [env[(grid > 6e-6 + (n + 0.4) * BIT) & (grid < 6e-6 + (n + 0.95) * BIT)].mean() for n in range(len(BITS))]
depth = (max(means) - min(means)) / np.mean(means)
middle = (max(means) + min(means)) / 2
high = [x > middle for x in means]
got = [int(x == high[0]) for x in high]                     # the first bit of every message is 1: this shows which level means what
print(f"carrier at the reader's coil {np.mean(means):.2f} V, modulation {100 * depth:.1f} %")
print("sent:    ", *BITS)
print("received:", *got, " correct" if got == BITS else " WRONG")
sel = (grid > 5e-6) & (grid < t[-1] - 4e-7)
plot(1e6 * grid[sel][::20], env[sel][::20], title="amplitude at the reader's coil in V over us")
```

**C1, C2** bring both sides into resonance at 13.56 MHz: only thus does a coupling of 5 % suffice.

**The bridge** `D1`–`D4` rectifies both half waves, `CS` stores, the Zener diode limits: very close to the reader the voltage would otherwise destroy the chip.

**`SM` and `RM`**: the "transmitter" of the card is a switch and a resistor. No oscillator, no amplifier, practically no energy.

**The start bit**: whether the amplitude rises or falls with the additional load depends on the tuning and the distance. So every message begins with a known bit.

**The reader** multiplies its coil voltage by cosine and sine of its own frequency and averages: an I/Q receiver (Module 36). The result is the amplitude, independent of the phase.

**Reading the results.** Even at small couplings the card gets some volts. The answer appears at the reader as a change of a few per cent on its own strong signal, and all the bits arrive. Now you know what happens in the 0.3 seconds when you hold a card to the terminal: energy, question, calculation and answer, all over the same two coils.
:::
