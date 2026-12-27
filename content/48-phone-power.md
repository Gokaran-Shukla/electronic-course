---
title: "Inside a Mobile Phone I: System, Battery and Charging"
part: Part VIII · Inside a Mobile Phone
focus: ★★★ Essential
time: 7 h
summary: A computer, a camera, a radio station and a dozen sensors, in 8 millimetres and with 5 watts. The board and its chips; the system on a chip and its islands; the battery, its voltage and its protection; charging in stages, fast charging with charge pumps, charging without a wire; the power management chip with thirty supplies; heat. Project - a fuel gauge that finds the right charge level even though its current sensor lies.
---

No device contains so many different circuits in so little space as a phone. All parts of this course meet here: analog, digital, radio, power, sensors. The [phone map](../computer.html?map=phone) shows them on one drawing.

## 48.1 What's inside

Half of the volume is battery, a fifth the camera. The electronics sits on a board of the size of two postage stamps, often in two layers on top of each other:

| Chip | Task | Module |
|---|---|---|
| **SoC** with memory on top | everything digital | 25, 39, 42 |
| **Flash** (UFS) | storage, 2–4 GB/s | 43 |
| **PMIC** (1–4 pieces) | 20–40 supplies, clocks, power button | 17, 38 |
| **Charger** | battery, USB-C, wireless | here |
| **Modem**, transceiver | mobile network | 36, 49 |
| **Front-end modules** | power amplifiers, filters, switches | 49 |
| **WiFi, Bluetooth, UWB, GNSS, NFC** | short range and position | 49 |
| **Audio** | microphones, loudspeakers, vibration | 44, 49 |
| **Sensors** | motion, pressure, light, fingerprint | 49 |

**The board** has 10–12 layers with laser-drilled vias; parts of 0.4 × 0.2 mm (*01005*); chips without a package, turned over and soldered directly. Over sensitive blocks sit soldered metal lids against interference (Module 35).

## 48.2 The system on a chip

20 billion transistors on 100–140 mm², in the newest process, since every milliwatt counts. Blocks:

- **Cores of different sizes**: 1–2 fast ones (4 GHz, 5 W), 4–6 medium, 2–4 small ones (1.5 GHz, 0.1 W). The fast ones calculate 5 times as fast, but need 50 times the power. The operating system assigns each task the smallest core that's fast enough.
- **GPU** (Module 46), **AI unit** (a systolic array, Module 42).
- **Image signal processor** (ISP), video engine, display controller: fixed circuits.
- **Always-on island**: a tiny processor with its own SRAM and a clock of some MHz listens for "hey …", counts steps, shows the clock on the screen. Below 1 mW.
- **Secure enclave**: a separate processor with its own memory for keys, fingerprint and payment. The rest of the chip can only send it questions.

Each block has its own supply that can be adjusted or switched off (**power domains**, Module 31). 20–30 such islands are normal. A phone in your pocket has more than 95 % of its chip switched off.

:::quiz single
Decoding a film on the fast processor cores costs 3 W, in the video engine 0.1 W. Why?
- [ ] The video engine has a lower quality
- [x] A fixed circuit doesn't need to fetch, decode and schedule instructions, and has exactly the data paths that it needs
- [ ] The video engine isn't charged to the battery
- [ ] It works with another film format
> Module 39: around an addition, 99 % of the energy goes into the administration.
:::

## 48.3 The battery

**Lithium-ion**: when charging, lithium ions migrate through the electrolyte into the graphite; when discharging, back into the metal oxide. Voltage: 4.45 V when full, 3.0 V when empty, flat in between.

**Circuit model**: a voltage source $U_0(SOC)$ that depends on the state of charge (SOC), in series with $R_0$ (50–100 mΩ) and one or two RC elements (diffusion, with time constants of seconds to minutes).

**Protection.** Too full, too empty, too hot or too much current: lithium can deposit as metal, form needles and short-circuit the cell from the inside. So on *each* cell sits a small board: a chip that measures voltage and current, and two MOSFETs in series (*back to back*, since one alone has a body diode that conducts in one direction). Below 2.5 V it disconnects the cell; an entirely dead cell mustn't be charged any more.

:::exercise Constant current, constant voltage
Charging: first a constant current I until the *terminal* voltage reaches Vmax, then constant voltage until the current has fallen to Iend. Cell: U0(s) = 3.4 + 0.9·s (s = SOC from 0 to 1), internal resistance R, capacity Q in Ah. Write `charge(I, Vmax, Iend, R, Q, dt=1.0)`: simulate from s = 0 in steps of dt seconds; return (minutes, final s, share of the time in the constant-current phase).

```python starter
def charge(I, Vmax, Iend, R, Q, dt=1.0):
    t = Q / I * 60
    return t, 1.0, 1.0
```

```python solution
def charge(I, Vmax, Iend, R, Q, dt=1.0):
    s, t, cc = 0.0, 0.0, 0.0
    while True:
        u0 = 3.4 + 0.9 * s
        i = min(I, (Vmax - u0) / R)
        if i < Iend:
            break
        cc += dt * (i == I)
        s += i * dt / 3600 / Q
        t += dt
    return t / 60, s, cc / t
```

```python tests
t, s, cc = charge(2.5, 4.3, 0.25, 0.08, 5.0)
check_close([t, s], [154.7, 0.978], "5 Ah at 2.5 A: two hours at constant current would be enough, but the end takes time", tol=0.5)
t2, s2, cc2 = charge(10, 4.3, 0.25, 0.08, 5.0)
check(t2 > t / 3 and cc2 < 0.2, f"four times the current: {t2:.0f} min, not a quarter, since the constant-voltage phase begins early")
check(charge(10, 4.3, 0.25, 0.02, 5.0)[0] < 0.75 * t2, "a cell with a quarter of the resistance charges much faster")
```

**Line by line.** At high current the internal resistance pushes the terminal voltage up to the limit early, although the cell isn't nearly full. From then on the current falls exponentially with $\tau = RQ'/0.9$. That's why every advertisement says "50 % in 15 minutes" and is silent about the rest.
:::

## 48.4 Charging fast, and charging without a wire

**Fast**: 5 V × 3 A = 15 W are the limit of simple USB. More power needs more voltage in the *cable* (9, 12, 20 V: less current, less loss). Phone and charger negotiate it over the CC line of USB-C (*Power Delivery*).

In the phone, 20 V → 4 V must be converted with very little heat. A buck converter reaches 93 %: at 60 W that would be 4 W of heat in the phone: too much. The solution: a **charge pump** (Module 17) with the fixed ratio 2:1 or 4:1: two capacitors are charged in series and discharged in parallel, by nothing but switches: **97–98 %**. The *charger* does the fine regulation, by adjusting its voltage in steps of 20 mV as the phone orders.

Another trick: two half batteries, in series while charging, in parallel while in use.

**Wireless (Qi)**: two flat coils, 5 mm apart, at 85–205 kHz (or 360 kHz with magnets that align them). Coupling $k\approx0.3$–0.7. Both sides are brought into **resonance** with capacitors, so that the poor coupling matters less. The phone talks back by **load modulation**: it switches a small load on and off, and the charger sees this as a change of its own current. (The same as in NFC, Module 49.)

:::exercise Link efficiency
Two resonant coils with the quality factors Q1, Q2 and the coupling k: the highest possible efficiency is $\eta = \dfrac{x}{(1+\sqrt{1+x})^2}$ with $x = k^2Q_1Q_2$. Write `best_eta(k, Q1, Q2)` and `heat(P_out, etas)`: the total heat if the power P_out arrives at the end of a chain with the given efficiencies.

```python starter
def best_eta(k, Q1, Q2):
    return k

def heat(P_out, etas):
    return sum(P_out * (1 - e) for e in etas)
```

```python solution
from math import sqrt, prod

def best_eta(k, Q1, Q2):
    x = k * k * Q1 * Q2
    return x / (1 + sqrt(1 + x)) ** 2

def heat(P_out, etas):
    return P_out / prod(etas) - P_out
```

```python tests
check_close(best_eta(0.5, 100, 40), 0.9387, "well aligned: 94 %", tol=1e-3)
check_close(best_eta(0.1, 100, 40), 0.7299, "2 cm beside it: 73 %", tol=1e-3)
check_close(heat(15, [0.98]), 0.306, "by cable with a charge pump: 0.3 W of heat", tol=1e-3)
check_close(heat(15, [0.9, 0.92, 0.95]), 4.07, "wireless with transmitter, coils and rectifier: 4 W", tol=0.01)
```

**Line by line.** Efficiencies multiply. With 4 W of heat the phone gets so warm that it reduces the charging power by itself. Charging without a wire is therefore convenient, but slower, and harder on the battery.
:::

## 48.5 Thirty supplies from one battery

The **PMIC**: buck converters for everything that draws much (cores 0.4–1.1 V, memory), LDOs behind them for sensitive circuits (radio, camera), boost converters for display and flash light, a **buck-boost** for 3.3 V (the battery is sometimes above, sometimes below it). In addition: the sequence at switching on, a 32 kHz and a 38.4 MHz oscillator, ADCs for temperatures, the power button, the vibration motor.

All coils together take as much area as the chip itself.

**Heat**: no fan; a graphite foil and a thin vapour chamber spread the heat over the whole back. More than 4–5 W can't be given off in the long run without the surface getting unpleasantly hot (43 °C). That's the real limit for every phone, and why benchmarks fall after three minutes.

:::quiz multi
Which statements are correct?
- [x] A charge pump with a fixed ratio is more efficient than a buck converter
- [x] The protection circuit in the battery needs two transistors, because each contains a diode
- [ ] In the constant-voltage phase the current rises
- [x] Small cores do the same work with less energy, but more slowly
> It falls, until the cell is full.
:::

## Challenge questions

1. **"20 %" and off.** Why does the display often jump from 15 % to 0 in old phones?

:::answer Answer
The capacity has shrunk and the internal resistance grown (e.g. from 80 to 200 mΩ). At a peak of 4 A the voltage falls by 0.8 V: from 3.6 to 2.8 V, below the limit. The phone must switch off, although charge is left. At the same time the gauge calculates with an outdated capacity. Some manufacturers slow down the processor of old phones, so that the peaks get smaller. Technically sensible, but one should say so.
:::

2. **How long does it last?** A phone has 19 Wh. Average: standby 25 mW, screen on (4 h per day) 1.2 W, phone calls (30 min) 0.8 W, camera (10 min) 3 W. How many days?

:::answer Answer
Per day: $24\cdot0.025+4\cdot1.2+0.5\cdot0.8+\frac16\cdot3 = 0.6+4.8+0.4+0.5 = 6.3$ Wh: three days. In reality one or two, since in the background messages, position and backups are running. The screen takes the largest share: half of it light, half for the calculations of what's being shown. With OLED, dark pixels cost nothing: a dark design saves 20–40 % at high brightness.
:::

## Plan your project: a fuel gauge

How full is the battery? The voltage alone isn't enough (flat curve, voltage drop under load); counting the current alone isn't either (small errors add up). Combine both: a **Kalman filter**. The current sensor has an unknown offset of 20 mA and noise.

**What to build.** (1) A cell model with $U_0(s)$, $R_0$ and an RC element. (2) A day with a changing load. (3) Pure counting and the voltage method. (4) The filter that also estimates the offset.

**Milestones.** Error of the filter below 2 %, although it starts with a completely wrong value.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import plot

rng = np.random.default_rng(2)
Q, R0, R1, TAU = 5.0 * 3600, 0.07, 0.04, 60.0               # what the filter believes (5 Ah in coulombs)
Q_real, R0_real, R1_real, TAU_real = 0.96 * Q, 0.082, 0.05, 80.0    # the real cell has aged a little

def u0(s):                                                  # open-circuit voltage: steep at the ends, flat in the middle
    s = np.clip(s, 0.001, 1)
    return 3.55 + 0.55 * s + 0.12 * np.log(s + 0.02) + 0.25 * s ** 6

def slope(s): return (u0(s + 1e-4) - u0(s - 1e-4)) / 2e-4

# ---------------------------------------------------------- one day in the life of a phone, one value every 5 s
dt, n = 5.0, 14 * 720
load = np.full(n, 0.03)
k = 0
while k < n:                                                # screen on: 0.3 to 1.2 A for some minutes
    k += int(rng.exponential(200))
    d = int(rng.exponential(90)) + 10
    load[k:k + d] = rng.uniform(0.3, 1.2)
    k += d
true, u1, V, I = np.empty(n), 0.0, np.empty(n), np.empty(n)
s = 0.95
for k in range(n):
    s -= load[k] * dt / Q_real
    u1 += dt / TAU_real * (R1_real * load[k] - u1)
    true[k] = s
    V[k] = u0(s) - R0_real * load[k] - u1 + rng.normal(0, 0.005)      # what the ADC measures
    I[k] = load[k] + 0.020 + rng.normal(0, 0.01)                 # the current sensor: 20 mA too much
print(f"the day ends with {100 * true[-1]:.1f} % charge")

# ---------------------------------------------------------- method 1: only counting;  method 2: only voltage
START = 0.60                                                # the gauge has just been restarted and guesses wrongly
count = START - np.cumsum(I) * dt / Q
grid = np.linspace(0, 1, 1001)
volt = np.interp(V + R0 * I, u0(grid), grid)

# ---------------------------------------------------------- method 3: Kalman filter with the states [charge, u1, offset]
x = np.array([START, 0.0, 0.0])
P = np.diag([0.3 ** 2, 0.02 ** 2, 0.03 ** 2])               # how uncertain is each value?
F = np.array([[1, 0, dt / Q], [0, 1 - dt / TAU, -dt / TAU * R1], [0, 0, 1]])
QN = np.diag([1e-9, 1e-7, 1e-12])                          # what may change by itself from step to step
kal, off = np.empty(n), np.empty(n)
for k in range(n):
    i = I[k] - x[2]                                         # current, corrected by the estimated offset
    x = np.array([x[0] - i * dt / Q, x[1] + dt / TAU * (R1 * i - x[1]), x[2]])        # predict
    P = F @ P @ F.T + QN
    H = np.array([slope(x[0]), -1.0, R0])                   # how the voltage depends on each state
    guess = u0(x[0]) - R0 * (I[k] - x[2]) - x[1]
    S = H @ P @ H + 0.02 ** 2
    K = P @ H / S                                           # trust in the measurement compared with the prediction
    x = x + K * (V[k] - guess)
    P = P - np.outer(K, H @ P)
    x[0] = np.clip(x[0], 0, 1)
    kal[k], off[k] = x[0], x[2]

h = n // 14
for name, e in (("counting only", count - true), ("voltage only", volt - true), ("Kalman filter", kal - true)):
    print(f"{name:14s}: error after 5 min {100 * abs(e[60]):5.1f} %, after 1 h {100 * abs(e[h]):5.1f} %, at the end {100 * abs(e[-1]):5.1f} %, largest in the last 12 h {100 * np.abs(e[2 * h:]).max():5.1f} %")
print(f"offset of the current sensor found: {1000 * off[-1]:.1f} mA (true: 20 mA)")
plot(np.arange(n)[::60] * dt / 3600, 100 * true[::60], 100 * kal[::60], title="charge in % over hours: * true, o Kalman filter")
```

**Counting** never forgets its wrong start, and loses 20 mA · 14 h = 0.28 Ah (5.6 %) in addition.

**The real cell** differs from the model in the filter: 4 % less capacity, more resistance. A method that works only with perfect knowledge would be worthless.

**The voltage method** knows nothing of the RC element and jumps with each change of the load; in the flat middle 5 mV of noise are already a per cent.

**The Kalman filter** predicts with the cell model, compares the predicted with the measured voltage, and corrects *all* the states, each according to how uncertain it is. `K` is the share of trust. It even estimates the offset of the sensor, which nobody has measured: because in the long run counting and voltage contradict each other. (Only roughly here: the aged capacity looks similar to a wrong current, and the filter can't tell the two apart in a single day.)

**`H`** contains the slope of the voltage curve. Where the curve is flat, a voltage says little, and the filter relies more on counting all by itself.

**Reading the results.** Within minutes the wrong start is forgotten, and the error stays below 2 %. The same algorithm finds the position of your phone from satellites, motion sensors and WiFi (Module 49), and brought Apollo to the moon.
:::
