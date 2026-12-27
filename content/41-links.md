---
title: "Fast Links: PCI Express, USB, SATA and Ethernet"
part: Part VII · Inside a Computer
focus: ★★☆ Core
time: 7 h
summary: Everything in a computer that isn't soldered to the processor hangs on a few pairs of wires. Why parallel buses died out; how a SerDes turns 32 bits into one and back; getting the clock out of the data; codes that keep the balance; rescuing an eye that has closed on the way; packets and checksums. Project - a link over a bad line, with equaliser and eye diagram.
---

A flat cable with 40 wires once led to the hard disk, a slot with 120 contacts to the graphics card. Today two *pairs* are enough for more. The reason is physics.

## 41.1 Why serial?

In a parallel bus all bits must arrive *at the same time*. At 100 MHz a millimetre more or less doesn't matter. At 5 GHz a bit is 3 cm long on the board, and lines of different length, crosstalk and a common clock make it impossible.

A serial link sends the bits one after the other over a **differential pair** and *without a clock line*. Several such **lanes** side by side needn't be aligned: each one delivers its own stream, and the receiver puts them in order afterwards with a small buffer.

| Link | per lane and direction | Lanes |
|---|---|---|
| USB 2.0 | 0.48 Gbit/s | 1, both directions in turn |
| SATA | 6 Gbit/s | 1 |
| USB 3.2 / USB4 | 5–40 Gbit/s | 1–2 |
| PCI Express 4 / 5 / 6 | 16 / 32 / 64 Gbit/s | 1, 4, 16 |
| Ethernet in data centres | 100–200 Gbit/s | 1–8 |

## 41.2 The SerDes

**Transmitter**: 32 bits at 1 GHz → multiplexers in a tree → 1 bit at 32 GHz → driver: a differential pair (Module 12) that steers a current of some mA into 50 Ω on both sides. Swing below 1 V.

**Receiver**: terminating resistors → amplifier with adjustable high-frequency boost → **sampler** (a clocked sense amplifier, as in memories) → demultiplexer → 32 bits.

**Clock recovery** (CDR): the receiver samples twice per bit: in the middle (data) and at the edge. If the sample at the edge equals the *previous* bit, the clock is too early; if it equals the *following* one, too late. A loop shifts the phase. This is a PLL whose reference is the data (Module 16).

:::exercise Early or late?
Alexander's phase detector: `a` and `b` are two successive data bits, `t` the sample at the edge between them. Write `vote(a, t, b)`: −1 if the clock is too early, +1 if too late, 0 if there's no edge. And `lock(phase_error, steps)`: a loop that in each step moves the phase by −0.01·sign (in bit lengths); start with the given error, return the error at the end. (Clock too late = positive error.)

```python starter
def vote(a, t, b):
    return 1 if t == b else -1

def lock(phase_error, steps):
    return phase_error
```

```python solution
def vote(a, t, b):
    if a == b:
        return 0
    return 1 if t == b else -1

def lock(phase_error, steps):
    for _ in range(steps):
        a, b = 0, 1
        t = b if phase_error > 0 else a
        phase_error -= 0.01 * vote(a, t, b)
    return phase_error
```

```python tests
check([vote(0, 0, 1), vote(0, 1, 1), vote(1, 1, 0), vote(1, 0, 0)] == [-1, 1, -1, 1], "both kinds of edges")
check(vote(1, 1, 1) == 0 and vote(0, 0, 0) == 0, "without an edge there's nothing to learn")
check(abs(lock(0.3, 100)) <= 0.011 and abs(lock(-0.4, 100)) <= 0.011, "it locks from both sides, and then jumps back and forth by one step")
```

**Line by line.** The detector knows only the *direction*, not the size of the error (*bang-bang*). That's enough, and it needs nothing but flip-flops and two XORs. Without edges in the data the loop goes blind: that's the reason for the next section.
:::

## 41.3 Codes

A long run of equal bits has two bad effects: no edges for the clock, and a DC part that can't pass the coupling capacitors. Three remedies:

- **8b/10b**: each byte becomes 10 bits with at most five equal bits in a row, and as many ones as zeros on average. Costs 20 % (USB 3.0, SATA, PCIe 1/2).
- **Scrambling + 128b/130b**: XOR with a pseudo-random sequence (LFSR, Module 30), plus two bits of header. Costs only 1.5 % (from PCIe 3 on).
- **PAM4**: four levels instead of two, two bits per symbol. Half the bandwidth, but a third of the distance between levels: 9.5 dB less signal-to-noise ratio. Then error correction is always necessary (PCIe 6, fast Ethernet).

:::exercise Scrambler
A scrambler with the polynomial x⁷ + x⁴ + 1: a 7-bit state s (list, s[0] the newest). In each step k = s[6] ^ s[3]; the output is bit ^ k; then k is shifted in as the new s[0]. Write `scramble(bits, state)`: the output list (the state is copied). The same function unscrambles.

```python starter
def scramble(bits, state=(1, 1, 1, 1, 1, 1, 1)):
    return [b ^ 1 for b in bits]
```

```python solution
def scramble(bits, state=(1, 1, 1, 1, 1, 1, 1)):
    s, out = list(state), []
    for b in bits:
        k = s[6] ^ s[3]
        out.append(b ^ k)
        s = [k] + s[:-1]
    return out
```

```python tests
z = scramble([0] * 1000)
run = max(len(r) for r in "".join(map(str, z)).replace("1", "1 ").replace("0", "0").split())
longest = max(len(x) for v in "01" for x in "".join(map(str, z)).split("1" if v == "0" else "0"))
check(longest == 7 and abs(sum(z) - 500) < 20, "a thousand zeros become a lively pattern, with at most 7 equal bits in a row")
import random
random.seed(1)
d = [random.randint(0, 1) for _ in range(500)]
check(scramble(scramble(d)) == d, "applied twice: the original")
check(scramble([0] * 127) == scramble([0] * 254)[127:], "the sequence repeats after 127 bits")
```

**Line by line.** XOR with the same sequence twice cancels. Sender and receiver only have to start with the same state. A malicious sender could choose data that just cancel the sequence: a long run of zeros is improbable, but not impossible. Therefore every block also carries two header bits with a guaranteed edge.
:::

## 41.4 When the eye closes

Lay all bits on top of each other: you get the **eye diagram**. The open area in the middle is the reserve in time and voltage.

A long line attenuates high frequencies (skin effect, losses in the board: 20–35 dB at half the bit rate!). A single 1 between zeros hardly gets up, and a bit still has remains of the previous ones in it (**intersymbol interference**). The eye closes completely. It's opened again by:

- **FFE** (transmitter): send edges with more strength than repeated bits.
- **CTLE** (receiver): an amplifier with a zero, which raises the high frequencies (and the noise with them).
- **DFE** (receiver): the previous bits have already been decided, thus known *without noise*; subtract their remains. The difficulty: the decision must be ready within one bit length (30 ps at 32 Gbit/s).

All coefficients are found by the receiver itself, during **link training** at the start.

## 41.5 Packets

Above the bits lies a protocol, similar to the internet: **packets** with header, data and checksum (**CRC**). The receiver acknowledges, the sender keeps a copy until then, and repeats it if something went wrong. The processor doesn't notice any of this. For the software a PCIe device is still memory: *writing to an address* becomes a packet that finds its way through switches.

**CRC**: the packet as a polynomial is divided by a fixed one; the remainder is sent along. As a circuit: a shift register with some XORs. A 32-bit CRC detects every burst of up to 32 wrong bits, and other errors with a probability of $1-2^{-32}$.

**USB** has one master (*host*), who asks everybody in turn: "Anything new?" A mouse can't speak up by itself. **USB-C** can be plugged in both ways, because all contacts exist twice; a resistor on the CC pin shows which way round, and through the same pin charger and device negotiate the voltage (5 to 48 V).

:::quiz single
A PCIe 4.0 slot with 16 lanes: how much data per second in one direction (128b/130b)?
- [ ] 16 GB/s
- [x] About 31.5 GB/s
- [ ] 64 GB/s
- [ ] 256 GB/s
> 16 Gbit/s · 16 lanes / 8 · 128/130 = 31.5 GB/s, less the packet headers.
:::

:::quiz multi
Which statements are correct?
- [x] A modern serial link has no separate clock line for the data
- [x] A decision-feedback equaliser doesn't amplify the noise
- [ ] With PAM4 the eye becomes larger
- [x] If a CRC fails, the packet is repeated without the program noticing
> With PAM4 there are three small eyes on top of each other.
:::

## Challenge questions

1. **Why capacitors?** Every PCIe pair runs through a small capacitor of 220 nF. What for?

:::answer Answer
They separate the DC levels: transmitter and receiver may have different supply voltages and grounds that differ a little, and each sets its own favourite operating point. A plugged-in card can't push a direct current into a chip that's switched off. The price: the code must have no DC part (8b/10b or scrambling), since otherwise the level would drift away (*baseline wander*).
:::

2. **Light.** When does glass fibre replace copper?

:::answer Answer
Copper loses more with *frequency × length*; 200 Gbit/s get about 1–3 m far. Fibre loses 0.2–0.4 dB per *kilometre*, but the conversion costs energy (laser, photodiode, amplifiers: some 10 pJ/bit) and money. So the border moves closer to the chip with each generation: from the cellar to the rack, now to the board, and soon into the package of the processor (*co-packaged optics*).
:::

## Plan your project: across a bad line

Simulate 16 Gbit/s over a lossy line. The line: a pulse response with a long tail. Show the eye before and after FFE, CTLE and DFE, and let the DFE find its coefficients itself (LMS).

**What to build.** (1) Pulse response of a line with skin effect. (2) Random bits, noise. (3) Eye height as a number for each variant. (4) LMS: change each coefficient a little in the direction that makes the error smaller.

**Milestones.** Without equalisation the eye is closed (negative height), afterwards clearly open.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import plot

rng = np.random.default_rng(5)
OS = 16                                                     # samples per bit
n = 6000
bits = rng.integers(0, 2, n) * 2 - 1

# the line in the frequency domain: loss grows with the root of f (skin effect) and with f (board material)
M = 64 * OS
f = np.fft.rfftfreq(M, 1 / OS)                              # in units of the bit rate; 0.5 is the fastest pattern 0101
loss_db = 17 * np.sqrt(f / 0.5) + 8 * f / 0.5
delay = 6.0
# minimum-phase response: the phase follows from the loss (Hilbert transform via the cepstrum)
mag = np.maximum(10 ** (-loss_db / 20), 1e-6)
full = np.concatenate([np.log(mag), np.log(mag[-2:0:-1])])
cep = np.fft.ifft(full).real
cep[1:M // 2] *= 2; cep[M // 2 + 1:] = 0
h = np.fft.ifft(np.exp(np.fft.fft(cep))).real               # answer to a very short pulse
print(f"loss at half the bit rate: {17 + 8} dB")

def send(levels):
    x = np.repeat(levels, OS).astype(float)
    y = np.convolve(x, h)[:len(x)]
    return y + rng.normal(0, 0.004, len(y))

def boost(y):                                               # CTLE: attenuates low frequencies, passes high ones
    Y, g = np.fft.rfft(y), np.fft.rfftfreq(len(y), 1 / OS)
    return np.fft.irfft(Y * 0.9 * (1 + 1j * g / 0.05) / (1 + 1j * g / 0.4) / (1 + 1j * g / 0.9), len(y))

def sample(y):
    """Best sampling time: bit delay and phase with the largest mean amplitude."""
    best = max(((np.mean(y[p + d * OS::OS][:n - 50] * bits[:n - 50]), p + d * OS) for p in range(OS) for d in range(8)))
    s = y[best[1]::OS]
    return s, best[1]

def eye(v, b):                                              # smallest "1" minus largest "-1", relative to the mean amplitude
    k = slice(len(v) // 2, len(v))                          # the first half is for training
    a = np.mean(np.abs(v[k]))
    return (v[k][b[k] > 0].min() - v[k][b[k] < 0].max()) / (2 * a)

def dfe(s, taps=6, mu=0.002):
    w, level, out = np.zeros(taps), np.mean(np.abs(s)), []
    past = np.zeros(taps)
    for v in s:
        z = v - w @ past                                    # subtract what the known bits have left behind
        d = 1.0 if z >= 0 else -1.0
        err = z - level * d
        w += mu * err * past                                # LMS: every coefficient a small step
        level += mu * err * d
        past = np.concatenate([[d], past[:-1]])
        out.append(z)
    return np.array(out), w

ffe = bits * 0.75 - 0.25 * np.concatenate([[0], bits[:-1]])                     # repeated bits are sent more weakly
variants = [("nothing             ", bits, False, False), ("FFE                 ", ffe, False, False),
            ("FFE + CTLE          ", ffe, True, False), ("FFE + CTLE + DFE    ", ffe, True, True)]
for name, x, ctle, use_dfe in variants:
    y = send(x)
    if ctle: y = boost(y)
    s, at = sample(y)
    m = min(len(s), n - 50)
    v, b = s[:m], bits[:m]
    if use_dfe: v, w = dfe(v)
    wrong = np.mean(np.sign(v[m // 2:]) != b[m // 2:])
    print(f"{name}: eye opening {100 * eye(v, b):5.0f} %, wrong bits {100 * wrong:.2f} %")
print("coefficients found by the DFE:", np.round(w / np.mean(np.abs(v)), 3))
v, b = np.asarray(v), b
lev = v / np.mean(np.abs(v))
plot(np.arange(150), lev[-150:], title="decision voltage of the last 150 bits (should stay near +1 and -1)")
```

**The line** is given by its loss in dB. Its phase isn't free: a real, causal line has the *minimum phase* belonging to its loss. The three lines with `cep` calculate it.

**`sample`** plays the role of the clock recovery: it looks for the best moment.

**`dfe`** decides bit by bit, subtracts the remains of the last six bits, and learns the size of these remains while running. `err` is the distance to the expected level.

**Reading the results.** After 25 dB of loss the eye is closed, and a noticeable part of the bits is wrong. Each measure opens it further. With all three together not a single wrong bit is left. Exactly this chain works in every PCIe slot, and it's adjusted anew every time you switch on. A plug with a little dirt in it can be compensated as well: the link then runs, but at a lower speed.
:::
