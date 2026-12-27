---
title: "Oscillators, Clocks and Phase-Locked Loops"
part: Part III · Analog
focus: ★★☆ Core
time: 8 h
summary: Everything digital needs a beat. How a circuit makes a signal out of nothing but DC; ring, relaxation, LC and quartz oscillators; why each beat jitters a little; and the phase-locked loop, which makes a precise clock of several gigahertz from a slow quartz. Project - simulate a PLL from the first cycle to the lock.
---

An amplifier whose output drives its own input: in Module 14 that was an accident. Here it's the aim.

## 16.1 What it takes

A loop with gain $T(j\omega)$ oscillates at the frequency at which the phase is $0°$ (or 360°) and $|T| = 1$ (**Barkhausen**). In practice one makes $|T|$ larger than 1, e.g. 2 to 3. Then noise grows exponentially, until the amplifier reaches its limits and the *average* gain has fallen to 1. Every oscillator is thus nonlinear: only that defines its amplitude.

**Relaxation oscillator.** A capacitor is charged until an upper threshold is reached, then discharged until a lower one. With an op-amp (or the famous timer 555). Simple, exact to some per cent.

:::widget schematic Op-amp oscillator
:::

**Ring oscillator.** An odd number $N$ of inverters in a ring: $f = \dfrac1{2Nt_d}$. No coil, tiny, tunable over a wide range by the supply. The first circuit on every new process, since its frequency measures the speed of the transistors.

**LC oscillator.** A resonant circuit loses energy per cycle; two cross-coupled transistors act as a *negative resistance* $-2/g_m$ and replace it. $f = \dfrac1{2\pi\sqrt{LC}}$. The condition: $g_m>\dfrac{2}{R_p}$ with $R_p = Q\omega L$. For radio: little noise.

**Quartz.** A crystal swings mechanically, with $Q\approx10^5$. Its frequency is exact to 20 ppm: a minute per month. Each device has one.

:::exercise Which frequency?
Write `ring(N, td)`, `relaxation(R, C, low, high, VL, VH)`: a capacitor is charged via R towards VH up to the threshold `high`, then discharged towards VL down to `low`; and `min_gm(L, C, Q)`: the smallest transconductance of each of the two cross-coupled transistors.

```python starter
import math

def ring(N, td):
    return 1 / (N * td)

def relaxation(R, C, low, high, VL, VH):
    return 1 / (R * C)

def min_gm(L, C, Q):
    return 1 / Q
```

```python solution
import math

def ring(N, td):
    return 1 / (2 * N * td)

def relaxation(R, C, low, high, VL, VH):
    up = math.log((VH - low) / (VH - high))
    down = math.log((high - VL) / (low - VL))
    return 1 / (R * C * (up + down))

def min_gm(L, C, Q):
    w = 1 / math.sqrt(L * C)
    return 2 / (Q * w * L)
```

```python tests
check_close(ring(11, 10e-12) / 1e9, 4.545, "11 stages of 10 ps", tol=0.001)
check_close(relaxation(10e3, 1e-7, -6, 6, -12, 12), 1 / (2e-3 * math.log(3)), "the op-amp oscillator above: 455 Hz", tol=1e-6)
check_close(relaxation(1e3, 1e-6, 5 / 3, 10 / 3, 0, 5), 721.35, "555 style: thresholds at 1/3 and 2/3", tol=0.01)
check_close(min_gm(1e-9, 1e-12, 10) * 1e3, 6.32, "5 GHz with a poor on-chip coil", tol=0.01)
```

**Line by line.** In the ring an edge must go round *twice* until the original state returns: hence the factor 2. The exponential charging curve gives the logarithms (Module 4). On-chip coils have $Q\approx10$, that's why the oscillator of a radio needs a lot of current.
:::

## 16.2 Tunable, and never perfect

A **VCO** (voltage-controlled oscillator) has $f = f_0+K_{VCO}V$: a ring with controllable current, or an LC circuit with a varactor (a capacitor that depends on the voltage).

**Jitter and phase noise.** Noise shifts each edge a little. In a free-running oscillator the errors *accumulate*: after $n$ cycles the uncertainty is $\sqrt n\,\sigma$. In a frequency spectrum the sharp line becomes a hill, given in dBc/Hz at a distance from the carrier. For an LC oscillator, Leeson's formula says: proportional to $\dfrac1{Q^2}\left(\dfrac{f_0}{\Delta f}\right)^2\dfrac1P$. For a processor jitter is lost cycle time (Module 29), for a radio lost signal quality (Module 36).

:::quiz single
A ring oscillator of a chip runs at 2.1 GHz in the morning and at 1.9 GHz after an hour of load. Why?
- [ ] The capacitors have aged
- [x] The chip is warmer and the supply voltage a little lower, so the inverters are slower
- [ ] That's phase noise
- [ ] A cycle was lost
> That's why such a clock must be regulated.
:::

## 16.3 The phase-locked loop

Wanted: 2 GHz, as exact as a quartz of 25 MHz. The idea: divide the output of a VCO by $N = 80$ and compare the result with the quartz. If it's late, raise the voltage of the VCO.

- **Phase detector with charge pump**: compares the edges. If the divided clock is late, a current $+I_p$ flows for the duration of the difference, if early $-I_p$.
- **Loop filter**: a capacitor $C$ collects this charge; a resistor $R$ in series with it gives an immediate reaction (a zero, for stability!); a small capacitor $C_2$ smooths.
- **VCO** and **divider** by $N$.

Since phase is the *integral* of frequency, the loop has two integrators, thus −180° of phase from the start. Without the resistor it would oscillate for ever. With it,

$$\omega_n = \sqrt{\frac{I_pK_{VCO}}{NC}}\ \ (K_{VCO}\text{ in Hz/V}),\qquad\zeta = \frac{R}2C\,\omega_n .$$

Choose $\zeta\approx1$ and the loop bandwidth below a tenth of the reference frequency: the loop looks only once per reference cycle.

Inside its bandwidth the PLL follows the quartz and suppresses the noise of the VCO; outside, the VCO is on its own. With changing division (79, 80, 81, …, controlled by a delta-sigma modulator) one gets fractions: a *fractional-N* PLL.

:::exercise Choose R and C
Write `loop(Ip, Kvco, N, fn, zeta)`: return (C, R) so that the natural frequency is `fn` (in Hz) with damping `zeta`. Kvco in Hz/V.

```python starter
import math

def loop(Ip, Kvco, N, fn, zeta):
    C = Ip * Kvco / (N * fn ** 2)
    R = zeta / (C * fn)
    return C, R
```

```python solution
import math

def loop(Ip, Kvco, N, fn, zeta):
    w = 2 * math.pi * fn
    C = Ip * Kvco / (N * w ** 2)
    R = 2 * zeta / (C * w)
    return C, R
```

```python tests
C, R = loop(50e-6, 1e9, 80, 500e3, 1.0)
check_close([C * 1e12, R / 1e3], [63.3, 10.05], "63 pF and 10 kΩ", tol=0.05)
w = math.sqrt(50e-6 * 1e9 / (80 * C))
check_close([w / 2 / math.pi, R / 2 * C * w], [500e3, 1.0], "inserted backwards", tol=1e-6)
C2, _ = loop(50e-6, 1e9, 80, 250e3, 1.0)
check_close(C2 / C, 4, "half the bandwidth: four times the capacitor")
```

**Line by line.** 63 pF is a large capacitor on a chip: often larger than the rest of the PLL. Hence digital PLLs, in which a number takes the place of the voltage.
:::

:::quiz multi
Which statements are correct?
- [x] Without the resistor in the loop filter a charge-pump PLL would be unstable (undamped)
- [x] A PLL can multiply a frequency without losing its long-term accuracy
- [ ] A larger bandwidth always reduces the jitter of the output
- [x] In a ring with an even number of simple inverters nothing oscillates; it's a memory
> With a larger bandwidth more noise of the reference and the detector gets through.
:::

## Challenge questions

1. **It doesn't start in the simulator.** Your ring oscillator remains at half the supply voltage in the transient simulation. Why, and what helps?

:::answer Answer
The simulator starts at the operating point, and the exactly symmetric one, with all nodes at the switching point, is an equilibrium: unstable, but without noise nothing disturbs it. In reality thermal noise is enough to start it within nanoseconds. Remedy: an initial condition (`.ic v(a)=0`), a small pulse, or ramping up the supply.
:::

2. **Recovering the clock.** A cable or a hard disk delivers only data, no clock. How does the receiver know when to sample?

:::answer Answer
A PLL compares its own clock with the *edges of the data* and aligns itself in the middle between them (*clock and data recovery*). For this there must be enough edges: therefore the data are coded so that long runs of equal bits don't occur (8b/10b, scrambling). USB, Ethernet, PCIe, SATA: all of them work like this.
:::

## Plan your project: a PLL locks

Simulate the PLL from the text (reference 25 MHz, N = 80, output 2 GHz) event by event, starting at 1.7 GHz. Not with SPICE (that would be millions of steps), but as a behavioural model: phases, charges, edges.

**What to build.** (1) A VCO with phase accumulation. (2) The three-state phase detector. (3) Charge pump and filter with R, C and C₂. (4) Frequency over time; lock time; the effect of a wrong R. (5) Jitter of a free and a locked VCO with noise.

**Milestones.** Lock within a few µs; without R no lock.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import plot

def pll(R, C, C2, Ip=50e-6, K=1e9, N=80, fref=25e6, f0=1.7e9, stop=8e-6, sigma=0.0, closed=True, start_v=0.0, seed=0):
    dt = 0.25e-9
    rng = np.random.default_rng(seed)
    n = int(stop / dt)
    kick = sigma * np.sqrt(dt) * rng.normal(size=n)         # random steps of the phase, in cycles
    vc = vz = start_v                                       # voltages of C2 and C
    pr = pv = 0.0                                           # phases of reference and divided VCO, in cycles
    up = dn = 0
    freq, err = np.empty(n), []
    for k in range(n):
        f = f0 + K * vc
        freq[k] = f
        pr += fref * dt
        pv += (f * dt + kick[k]) / N
        if pr >= 1:
            pr -= 1
            up = 1
            err.append(((pv + 0.5) % 1 - 0.5) / fref - pr / fref)
        if pv >= 1:
            pv -= 1
            dn = 1
        if up and dn:
            up = dn = 0                                     # both edges seen: reset
        i = Ip * (up - dn) if closed else 0.0
        ir = (vc - vz) / R
        vc += (i - ir) * dt / C2
        vz += ir * dt / C
    return np.arange(n) * dt, freq, np.array(err)

w = 2 * np.pi * 500e3
C = 50e-6 * 1e9 / (80 * w ** 2)
R = 2 / (C * w)
print(f"C = {1e12 * C:.0f} pF, R = {R / 1e3:.1f} kOhm")
for name, r in (("damping 1  ", R), ("R/5        ", R / 5), ("nearly no R", 100.0)):
    t, f, _ = pll(r, C, C / 15)
    smooth = np.convolve(f, np.ones(160) / 160, "valid")    # mean over one reference period
    bad = np.flatnonzero(np.abs(smooth - 2e9) > 2e6)
    state = f"locked to 0.1 % after {1e6 * t[bad[-1]]:.2f} us" if bad[-1] < len(smooth) - 400 else "not locked after 8 us"
    print(f"{name}: {state}, highest frequency {smooth.max() / 1e9:.3f} GHz")
    if r != R / 5:
        plot(1e6 * t[:len(smooth):40], smooth[::40] / 1e9, title=f"{name}: GHz over us")

late = lambda e: e[len(e) // 2:]
_, _, free = pll(R, C, C / 15, sigma=1500, closed=False, start_v=0.3, stop=16e-6)
_, _, lock = pll(R, C, C / 15, sigma=1500, start_v=0.3, stop=16e-6)
print(f"timing error against the reference: free {1e12 * np.std(late(free)):.0f} ps, locked {1e12 * np.std(late(lock)):.0f} ps")
```

**The detector** has three states: *up*, *down*, *nothing*. The edge that comes first switches its current on, the second one switches everything off. So it also notices wrong *frequencies*, not only phases.

**`pv`** counts in cycles of the *divided* clock: the division by $N$ is simply a division of the phase.

**The mean over a reference period** is needed because the voltage jumps by $I_pR$ during each correction. These ripples are the reason for $C_2$, and in a radio they'd appear as unwanted lines beside the carrier.

**The noise** is a random walk of the phase. Free, the error grows without limit; locked, it's pulled back.

**Reading the results.** With the right resistor the loop reaches its target in a few µs with one overshoot. With too small a one it swings around the target for a long time, and with nearly none it doesn't settle. The timing error of the locked VCO stays small for ever, that of the free one grows with the root of time. This is why an exact clock can be made from a bad oscillator and a good quartz.
:::
