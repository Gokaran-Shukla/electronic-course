---
title: "Inside a TV and a WiFi Router"
part: Part IX · Inside More Machines
focus: ★★ Core
time: 7 h
summary: Two boxes that everybody has and nobody opens. The television - tuner, decoder, picture processor, eight million pixels and a backlight that thinks along. The router - WiFi with hundreds of carriers and several antennas, a switch that forwards packets at wire speed, address tables that answer in a nanosecond, glass fibre. Project - a complete OFDM radio link through a room full of echoes.
---

Maps: [television](../computer.html?map=tv) and [router](../computer.html?map=router).

## 51.1 From the antenna to the picture

1. **Tuner**: an LNA, a mixer, a PLL, converters (Module 36): one chip for antenna, cable and satellite. Or the signal comes by HDMI, USB, network.
2. **Demodulator**: OFDM or QAM, error correction. Up to 100 Mbit/s per channel.
3. **Decoder**: 8K film has 48 Gbit/s uncompressed, 50 Mbit/s compressed: a factor of 1000. The decoder rebuilds each block from earlier pictures (motion vectors), adds the inverse transform of the remainder, and smooths the edges between blocks. Fixed circuits, 1–2 W (Module 46).
4. **Picture processor**: scale to the panel's resolution, calculate intermediate pictures, improve contrast; today with a small AI unit.
5. **Timing controller** (*T-CON*) and drivers.

**HDMI**: three (from 2.1 on: four) pairs with up to 12 Gbit/s each: SerDes and equalisers as in Module 41. Beside them a slow I²C bus over which the TV tells what it can display, and an encryption unit.

## 51.2 Eight million valves

- **LCD**: a white or blue backlight, in front of it liquid crystals between crossed polarisers: a light valve controlled by a voltage. Each pixel: one TFT and a capacitor, i.e. a DRAM cell (Module 44). The polarity is reversed with each picture, or the crystals would decompose.
- **Row drivers** are shift registers made of TFTs right on the glass; **column drivers**: chips with 960 DACs of 10 bits each. At 4K and 120 Hz a row has 3.8 µs.
- **Backlight**: strings of LEDs, each with a constant-current regulator ([run it](../schematic.html?show=LED%20backlight%20with%20constant%20current)), dimmed by PWM. **Local dimming**: 500 to 5000 zones that are only as bright as their part of the picture needs. So black becomes black.
- **OLED**: each pixel shines by itself; a driving transistor per pixel sets the current ([run it](../schematic.html?show=OLED%20pixel%3A%20write%20once%2C%20glow%20on)). Transistors differ and age. So the TV measures them all while it's off, and stores 33 million correction values.

:::exercise Local dimming
A picture is a list of rows with brightnesses 0…1. The backlight has zones of `z` × `z` pixels. The brightness of a pixel = (light of the zone) × (opening of the valve), and a closed valve still lets through 1/1000. Write `dim(img, z)`: return (`light`, `out`): the light per zone = its brightest pixel; the picture that results if each valve is opened as well as possible (between 0.001 and 1).

```python starter
def dim(img, z):
    H, W = len(img), len(img[0])
    light = [[1.0 for _ in range(W // z)] for _ in range(H // z)]
    out = [[max(v, 0.001) for v in row] for row in img]
    return light, out
```

```python solution
def dim(img, z):
    H, W = len(img), len(img[0])
    light = [[max(img[y][x] for y in range(Y, Y + z) for x in range(X, X + z)) for X in range(0, W, z)] for Y in range(0, H, z)]
    out = []
    for y in range(H):
        row = []
        for x in range(W):
            b = light[y // z][x // z]
            row.append(b * min(1.0, max(0.001, img[y][x] / b)) if b > 0 else 0.0)
        out.append(row)
    return light, out
```

```python tests
img = [[0, 0, 0, 0], [0, 0, 0, 1.0], [0, 0, 0.2, 0.1], [0, 0, 0, 0]]
light, out = dim(img, 2)
check(light == [[0, 1.0], [0, 0.2]], "each zone as bright as its brightest pixel")
check_close(out[1], [0, 0, 0.001, 1.0], "a black pixel beside a bright one still glows a little: the halo")
check_close(out[0][:2], [0, 0], "in a black zone it's really black")
check_close(sum(map(sum, light)) / 4, 0.3, "and the backlight needs only 30 % of the power")
```

**Line by line.** The "halo" around bright objects on a dark background is exactly this 1/1000 inside a bright zone. More and smaller zones make it narrower; in the limit of one zone per pixel one has an OLED.
:::

## 51.3 WiFi: many slow carriers instead of one fast one

In a room the signal arrives over many paths, spread over 50–200 ns. A single carrier with 100 million symbols per second would be smeared over 20 symbols. **OFDM**: divide the data onto hundreds to thousands of carriers, each one slow. One symbol lasts 3.2–12.8 µs; the echoes disturb only its beginning.

- The transmitter: an inverse FFT adds all carriers at once. The receiver: an FFT separates them (Module 15).
- **Guard interval**: the end of each symbol is copied in front of it. As long as all echoes are shorter, the carriers stay exactly separate, and the channel is just *one complex factor per carrier*. Divide by it: done.
- **MIMO**: several antennas and data streams (Module 49). **Beamforming**: the antennas transmit with phases chosen so that the waves add up at the receiver.
- **Power amplifier**: many carriers sometimes add up to high peaks: a linear amplifier with much reserve, and so with a poor efficiency.
- Three radios: 2.4 GHz (far, slow), 5 GHz, 6 GHz (320 MHz wide channels, up to 10 Gbit/s).

:::quiz single
A receiver in an OFDM system wants to undo the echoes of a room. What does it need?
- [ ] A filter with hundreds of coefficients
- [x] One division per carrier
- [ ] A second antenna
- [ ] A slower clock
> The guard interval turns the convolution into a circular one, and the Fourier transform turns that into a product.
:::

## 51.4 Forwarding packets

A router with 10 Gbit/s receives up to 15 million packets per second: 67 ns for each. No processor asks an operating system in that time.

- **Switch chip**: for each packet it looks up the destination address (48 bits) in a table of 8000 to 32 000 entries: a **hash** gives the row, four comparators check the candidates, as in a cache (Module 39). It *learns* by itself: the source address of each packet tells behind which port that device is.
- **Packet memory**: a few megabytes of SRAM, organised as linked lists of 128-byte cells; per port several queues with priorities.
- **Routing table**: "all addresses that begin with these 20 bits: go there". The *longest* matching prefix wins. In large routers a **TCAM** does this: a search memory whose cells can also store "don't care"; all entries compare at the same time (Module 39), and a priority encoder picks the longest.
- **NAT**: all devices at home share one address outside. A table translates ports; the processor sets up each connection, afterwards a hardware table does it alone.

:::exercise The longest prefix
Addresses are integers of 32 bits. A table contains entries (prefix, length, port): an address matches if its uppermost `length` bits agree with those of the prefix. Write `route(table, addr)`: the port of the longest matching entry, or `None`. And `ip("10.1.2.3")`: the integer.

```python starter
def ip(s):
    return int(s.replace(".", ""))

def route(table, addr):
    for prefix, length, port in table:
        if addr >> (32 - length) == prefix >> (32 - length):
            return port
```

```python solution
def ip(s):
    n = 0
    for part in s.split("."):
        n = n << 8 | int(part)
    return n

def route(table, addr):
    best, out = -1, None
    for prefix, length, port in table:
        mask = (1 << 32) - (1 << (32 - length))
        if (addr ^ prefix) & mask == 0 and length > best:
            best, out = length, port
    return out
```

```python tests
T = [(ip("0.0.0.0"), 0, "internet"), (ip("192.168.0.0"), 16, "home"), (ip("192.168.7.0"), 24, "guests"), (ip("192.168.7.9"), 32, "printer")]
check(ip("192.168.1.10") == 0xC0A8010A, "192.168.1.10 as a number")
check(route(T, ip("8.8.8.8")) == "internet", "nothing special: the default route")
check(route(T, ip("192.168.1.10")) == "home" and route(T, ip("192.168.7.20")) == "guests", "the longer prefix wins")
check(route(T, ip("192.168.7.9")) == "printer" and route(T[1:], ip("8.8.8.8")) is None, "a single device; and no route at all")
```

**Line by line.** XOR marks the differing bits, the mask keeps those that count: exactly what a TCAM cell does with two bits of storage. The loop here takes time proportional to the table; the TCAM needs one clock, and pays with 100 times the power of an ordinary memory.
:::

## 51.5 The line to the world

- **Glass fibre**: a laser diode, modulated at 1–10 GHz; at the other end a photodiode and a **transimpedance amplifier**: some µA become some 100 mV (Module 13). In the house network (*GPON*) 32–64 houses share one fibre: each may send only in its time slot, in bursts, and the receiver has to find level and clock again within 100 ns.
- **DSL**: OFDM over an old telephone wire, up to 35 MHz, with a noise canceller for the crosstalk of all neighbours.
- **Power over Ethernet**: 48 V on the same wires as the data: the transformers' centre taps separate direct current from signal (Module 41).

:::quiz multi
Which statements are correct?
- [x] A switch learns from the sender addresses who sits where
- [ ] WiFi uses one very fast carrier
- [x] Each LCD pixel is electrically a DRAM cell
- [x] A TCAM can compare one address with thousands of entries in one clock
> Many slow ones. That's what makes it robust against echoes.
:::

## Challenge questions

1. **Upstairs.** Why is 5 GHz so much worse than 2.4 GHz behind two walls, though the router sends with the same power?

:::answer Answer
(1) The antenna: a λ/4 antenna at twice the frequency is half as long, and collects a quarter of the power (−6.4 dB). (2) Walls: absorption rises with frequency: brick 6 dB against 10–15 dB, concrete 15 against 30 dB. Two walls: 10–20 dB more. (3) Broader channels collect more noise: 80 instead of 20 MHz: 6 dB. Together 25–30 dB: a factor of 300 to 1000. In exchange the neighbours don't disturb either.
:::

2. **What does standby cost?** A TV must notice the remote control, the network and HDMI. Name the circuits that stay awake, and how one gets below 0.5 W.

:::answer Answer
Awake: an infrared receiver (photodiode, amplifier, 38 kHz filter: 1 mW), a microcontroller with a slow clock (1 mW), possibly Bluetooth (few mW), the network's wake-up detector (50–100 mW: the largest share). The main supply is off; a small flyback converter of its own delivers 5 V. Its own consumption (start-up resistor, feedback, no-load losses) must stay below 100 mW. At 0.5 W: 4.4 kWh per year, about one euro or dollar. Old devices with a simple transformer needed 10 W.
:::

## Plan your project: a radio link with echoes

Build an OFDM link: 64 carriers, QPSK, guard interval 16, through a channel with six echoes and noise.

**What to build.** (1) Transmitter: bits → symbols → inverse FFT → guard interval. (2) The channel. (3) Receiver: estimate the channel with two known training symbols, FFT, divide. (4) Error rate over the signal-to-noise ratio, with and without guard interval, with and without equalisation. (5) A single-carrier link for comparison.

**Milestones.** Below 1 error in 1000 bits at 25 dB with guard interval and equalisation; without them the link fails.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import plot

rng = np.random.default_rng(7)
N, SYM = 64, 400                                            # carriers, OFDM symbols per run
h = np.array([1, 0.5 - 0.4j, 0, -0.35j, 0.3, 0, 0.2 + 0.1j, 0, 0, -0.15])       # direct path and echoes, delays in samples
h = h / np.linalg.norm(h)

def qpsk(bits): return ((1 - 2.0 * bits[0::2]) + 1j * (1 - 2.0 * bits[1::2])) / np.sqrt(2)
def decide(z):
    out = np.empty(2 * z.size, int)
    out[0::2], out[1::2] = z.real < 0, z.imag < 0
    return out

def channel(x, snr):
    y = np.convolve(x, h)[:x.size]
    s = np.sqrt(10 ** (-snr / 10) / 2)
    return y + s * (rng.normal(size=y.size) + 1j * rng.normal(size=y.size))

def ofdm(snr, guard=16, equalise=True):
    bits = rng.integers(0, 2, 2 * N * SYM)
    train = qpsk(rng.integers(0, 2, 2 * N))                 # known to both sides
    X = np.vstack([train, train, qpsk(bits).reshape(SYM, N)])
    x = np.fft.ifft(X, axis=1) * np.sqrt(N)                 # all carriers at once
    if guard:
        x = np.hstack([x[:, -guard:], x])                   # the end of each symbol goes in front of it
    y = channel(x.ravel(), snr).reshape(SYM + 2, N + guard)[:, guard:]
    Y = np.fft.fft(y, axis=1) / np.sqrt(N)
    H = (Y[0] + Y[1]) / 2 / train if equalise else np.ones(N)
    return (decide((Y[2:] / H).ravel()) != bits).mean(), H

def single(snr):                                            # one fast carrier, no equaliser
    bits = rng.integers(0, 2, 2 * N * SYM)
    return (decide(channel(qpsk(bits), snr)) != bits).mean()

print("SNR   complete   no guard   no equaliser   single carrier      (share of wrong bits)")
for snr in (5, 10, 15, 20, 25, 30):
    print(f"{snr:3d}   {ofdm(snr)[0]:8.5f}   {ofdm(snr, guard=0)[0]:8.5f}   {ofdm(snr, equalise=False)[0]:12.5f}   {single(snr):14.5f}")
H = ofdm(35)[1]
true = np.fft.fft(h, N)
print(f"largest error of the channel estimate at 35 dB: {abs(H - true).max():.3f}")
print(f"weakest carrier: {20 * np.log10(abs(true).min()):.1f} dB, strongest: {20 * np.log10(abs(true).max()):.1f} dB")
plot(np.arange(N), 20 * np.log10(abs(true)), 20 * np.log10(abs(H)), title="the room seen by the 64 carriers in dB: * true, o measured")
```

**`ifft`**: one transform instead of 64 oscillators and mixers. Only this made OFDM affordable.

**`x[:, -guard:]`**: the copied end makes the symbol look periodic. The echoes of the *previous* symbol fall into the guard interval, which is thrown away.

**`H = … / train`**: two known symbols are enough to measure the whole room, and the mean of both halves the noise. In reality this is repeated for each packet, since somebody may be walking around.

**`Y / H`**: the equaliser: one complex division per carrier.

**Reading the results.** Without equalisation half of the carriers arrive with the wrong phase. Without the guard interval the errors stop falling, however strong the signal is: the symbols disturb each other. With both, only the weakest carriers make errors, some 15 dB below the strongest ones. In real systems an error-correcting code spreads each bit over many carriers and repairs these too.
:::
