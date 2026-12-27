---
title: "The Motherboard: Power, Reset and Clock"
part: Part VII · Inside a Computer
focus: ★★★ Essential
time: 6 h
summary: What happens between pressing the power button and the first instruction. The power supply; the converters beside the processor that deliver 200 amperes at one volt, and why there are so many of them; the order in which voltages come up; the reset circuit; the quartz and the clock tree of a whole computer. Project - an eight-phase supply for a processor, with current ripple, load step and one phase that fails.
---

Open a computer and look at the board. The largest chip isn't surrounded by logic, but by rows of small grey cubes and cylinders: coils and capacitors. In this part you go through a computer component by component. For each one: what it does, which circuit is inside, and why it's built like that. The [Computer map](../computer.html) shows all of them on one picture.

## 38.1 From the socket to 12 volts

The power supply unit (PSU) makes 12 V DC from the mains. The chain:

1. **Filter**: coils and capacitors keep the switching noise out of the grid.
2. **Rectifier** (Module 7).
3. **Power factor correction** (PFC): a *boost converter* (Module 17) that draws a sine-shaped current and charges a large capacitor to about 390 V. Without it the current would come in short peaks (Module 5).
4. **Isolated converter**: transistors chop the 390 V at some 100 kHz, a small **transformer** brings it down to 12 V. It also separates the mains from everything you can touch. At 100 kHz a transformer of matchbox size is enough; at 50 Hz it would weigh several kilograms.
5. **Synchronous rectifier**: MOSFETs instead of diodes. At 50 A a diode would burn 25 W, a transistor with 1 mΩ only 2.5 W.
6. **Feedback** across the isolation, by an optocoupler (an LED and a phototransistor).

A second tiny converter always runs: **5 V standby**. It feeds the circuit that waits for the power button. That's why a computer that's "off" still draws about half a watt.

:::warn Don't open a power supply
The large capacitor holds nearly 400 V, even minutes after unplugging. That's deadly.
:::

## 38.2 200 amperes at one volt

A processor wants 0.6–1.4 V, and up to 200 A and more. This voltage can't be brought over cables: 1 mΩ would already lose 0.2 V. So the converter sits a few centimetres from the chip: the **VRM** (voltage regulator module), a buck converter from 12 V.

One coil can't do it. So one takes **several phases**: 6 to 20 equal buck converters in parallel, switched one after the other, shifted by $T/N$.

$$I_{phase} = \frac{I_{load}}N,\qquad f_{ripple} = N f_s,$$

and in the sum the ripples cancel to a large extent. At $D = k/N$ they cancel *completely*: for 12 phases and $D = 1/12$ (12 V → 1 V), in theory no ripple at all.

:::widget schematic VRM: two phases
:::

**What else is in it:**

- **Power stage**: two MOSFETs and their driver in one package, with current and temperature measurement.
- **Current balance**: the controller adjusts the duty cycle of each phase, so that all carry the same.
- **Load line**: the voltage is *allowed* to sink a little with the current (0.5–1 mΩ). It sounds wrong, but it halves the total swing when the load jumps up and down.
- **VID**: the processor itself tells the controller over a fast serial bus (SVID, SVI) which voltage it wants, thousands of times a second.
- **Phase shedding**: at low load most phases are switched off.

:::exercise Ripple of N phases
Write `ripple(N, D, Vin, L, f)`: the peak-to-peak ripple of the *sum* of the coil currents. Build one phase as a triangle (rising with (Vin−Vout)/L for the share D of the period, falling with Vout/L otherwise), sampled at 3600 points of a period, and add N copies shifted by T/N. Vout = D·Vin.

```python starter
import numpy as np

def ripple(N, D, Vin, L, f):
    return N * Vin * D * (1 - D) / (L * f)
```

```python solution
import numpy as np

def ripple(N, D, Vin, L, f):
    x = np.arange(3600) / 3600
    top = Vin * D * (1 - D) / (L * f)                       # ripple of one phase
    def one(shift):
        p = (x - shift) % 1.0
        return np.where(p < D, p / D, (1 - p) / (1 - D)) * top
    s = sum(one(k / N) for k in range(N))
    return float(np.ptp(s))
```

```python tests
one = ripple(1, 0.1, 12, 200e-9, 500e3)
check_close(one, 10.8, "one phase: 10.8 A", tol=0.02)
check(ripple(2, 0.5, 12, 200e-9, 500e3) < 0.02 * ripple(1, 0.5, 12, 200e-9, 500e3), "two phases at half the voltage: complete cancellation")
check(ripple(12, 1 / 12, 12, 200e-9, 500e3) < 0.1, "twelve phases at 12 V to 1 V: likewise")
check(ripple(8, 0.1, 12, 200e-9, 500e3) < one / 4, "eight phases: far less than one, although eight currents are added")
```

**Line by line.** The starter adds the ripples as if all the peaks came at the same time. Shifted, the rising part of one phase meets the falling parts of the others. The gain is used not only for smoothness: with less ripple one may choose smaller coils, and small coils let the current rise faster when the load jumps.
:::

## 38.3 In the right order

A board needs a dozen voltages: 12 V, 5 V, 3.3 V, 1.8 V, memory 1.1 V, processor core, graphics, … They must come up *one after the other* (**sequencing**). If the pads of a chip get their voltage before the core does, the outputs are undefined, two chips may work against each other, and in the worst case latch-up occurs (Module 26).

Each converter has two extra lines: **enable** (input) and **power good** (output, open drain: "my voltage is right"). Connect the *good* of the first to the *enable* of the second, and the order follows by itself. On modern boards a small controller does it and supervises everything.

**The power button** isn't a switch in the supply line. It only pulls a line to ground for a moment. A state machine that's fed by the standby voltage then pulls the line `PS_ON#` of the power supply low. "Hold for four seconds" is a counter in the same state machine.

:::quiz single
You press the button of a desktop computer, the fan twitches once and everything is off again. What's a typical reason?
- [ ] The quartz is broken
- [x] A supply line has a short circuit: "power good" doesn't come, or the overcurrent protection has reacted
- [ ] The hard disk is full
- [ ] The memory is too slow
> The protection acts within milliseconds. First unplug everything that isn't needed, then look for the short circuit.
:::

## 38.4 Reset

After switching on, all flip-flops stand at random values (Module 24). The **reset** signal must hold everything until all voltages are right *and* the clock is stable; typically 100 ms after "power good".

The simplest circuit is an RC and a comparator with hysteresis:

:::widget schematic Power-on reset
:::

Press the button: the capacitor is discharged, and the reset lasts for a defined time after you let go. Real boards use a **supervisor chip**: reference, comparator and timer in one. It also reacts to short dips of the supply (**brown-out**), which are more dangerous than a complete failure, since then part of the chip loses its memory and part of it doesn't.

:::exercise How long does the reset last?
A capacitor C is charged through R to `V`. The reset ends when `Vth` is reached. Write `reset_time(R, C, V, Vth)`. And `survives(dip_ms, R, C, V, Vlow)`: during a dip of the supply to 0 V the capacitor discharges through R (as in the simple circuit); return True if a reset is triggered, i.e. if the voltage falls below `Vlow` within the time of the dip.

```python starter
import math

def reset_time(R, C, V, Vth):
    return R * C

def survives(dip_ms, R, C, V, Vlow):
    return True
```

```python solution
import math

def reset_time(R, C, V, Vth):
    return R * C * math.log(V / (V - Vth))

def survives(dip_ms, R, C, V, Vlow):
    return V * math.exp(-dip_ms * 1e-3 / (R * C)) < Vlow
```

```python tests
check_close(reset_time(100e3, 1e-6, 3.3, 2.0) * 1000, 93.2, "100 kΩ and 1 µF: 93 ms", tol=0.1)
check(survives(200, 100e3, 1e-6, 3.3, 1.0), "a long failure triggers the reset")
check(not survives(20, 100e3, 1e-6, 3.3, 1.0), "a dip of 20 ms doesn't: the chip may have forgotten half, and nobody resets it")
```

**Line by line.** The second function shows the weakness of the simple circuit. With a diode parallel to the resistor the capacitor discharges quickly through the falling supply, and the dip is noticed. Better still is a supervisor chip for a few cents.
:::

## 38.5 The clock of a computer

One quartz of 25 MHz (or 24, or 38.4) is the pulse of the entire board. The quartz oscillator is an inverter with a resistor of 1 MΩ across it (so that it works in its linear range), the crystal between output and input, and two capacitors of some 10–20 pF. A **clock generator** with several PLLs (Module 16) makes from it:

| Clock | Frequency | For |
|---|---|---|
| reference | 100 MHz | processor, PCI Express |
| core | × 8…60 by a PLL inside the processor | up to 6 GHz |
| memory | × 24…40 | 2.4–4 GHz |
| USB | 48 MHz | |
| real-time clock | 32.768 kHz | date and time |

**32 768 = 2¹⁵**: fifteen flip-flops divide it to exactly one second. This tiny oscillator runs for years from a coin cell, with less than a microampere.

**Spread spectrum**: the 100 MHz are deliberately varied by 0.5 %, some 30 000 times per second. So the interference is spread over a band instead of a sharp line, and the device passes the EMC test (Module 35).

:::quiz multi
Which statements are correct?
- [x] Several phases reduce the ripple of the output current and spread the heat
- [x] A computer that's switched off still feeds a small circuit
- [ ] The clock of 5 GHz comes over the board from the clock generator
- [x] The reset must last until voltages and clock are stable
> Over the board come 100 MHz; the PLL sits on the processor.
:::

## Challenge questions

1. **Why 12 V, and why soon 48 V?** Why isn't the processor voltage made in the power supply, and why do data centres change over to 48 V?

:::answer Answer
Losses in cables go with $I^2R$. 200 W at 1 V would be 200 A, at 12 V 17 A, at 48 V 4 A: 16 times less loss than at 12 V. Above 60 V, rules for protection against touching would apply, so 48 V is the highest convenient value. The price: a converter from 48 V to 1 V has a duty cycle of 2 %, so usually one makes two steps, or uses a transformer.
:::

2. **The singing board.** Some computers whistle softly when scrolling. What sings?

:::answer Answer
Coils and ceramic capacitors. The load jumps with each frame, thousands of times a second: that's in the audible range. The magnetic force moves the winding (*coil whine*), and ceramic capacitors are piezoelectric: they change their thickness with the voltage and make the board vibrate like a loudspeaker. It's harmless. Glued coils and differently mounted capacitors help.
:::

## Plan your project: supply for a processor

Simulate a VRM with 8 phases: 12 V → 1.0 V, 500 kHz, 200 nH per phase, 4 mF at the output (0.2 mΩ). The controller measures once per phase step. Load step from 20 A to 150 A. Compare: 2 against 8 phases; with and without load line; and what happens if one phase fails.

**What to build.** (1) The exact switching with shifted phases. (2) A voltage controller that asks for a current, and a current controller in each phase. (3) The three comparisons.

**Milestones.** With eight phases the voltage stays above 0.88 V; the currents are balanced to a few amperes although the coils differ by 10 %.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import plot

def vrm(N, loadline=0.0, dead=None, seed=1, stop=400e-6, f=500e3, L0=200e-9, C=4e-3, ESR=0.2e-3):
    rng = np.random.default_rng(seed)
    T, fine = 1 / f, 160
    dt = T / fine
    L = L0 * (1 + rng.uniform(-0.1, 0.1, N))                # real coils differ, and so do the resistances
    R = 1.5e-3 * (1 + rng.uniform(-0.2, 0.2, N))
    alive = np.ones(N, bool)
    i, v, want = np.full(N, 20 / N), 1.0, 20.0              # want: total current that the voltage controller asks for
    duty = np.full(N, 1.0 / 12)
    gm = C * 2 * np.pi * 80e3                               # ampere per volt of error: crossover at 80 kHz
    phase = (np.arange(N) * fine / N).round().astype(int)
    t, vs, isum = np.arange(int(stop / dt)) * dt, [], []
    mean = np.zeros(N)
    for k in range(len(t)):
        load = 20.0 if t[k] < 100e-6 else 150.0
        if dead is not None and t[k] > 250e-6: alive[dead] = False
        pos = (k - phase) % fine
        vout = v + ESR * (i.sum() - load)
        for n in np.flatnonzero(pos == 0):                  # this phase begins its period: measure and decide
            e = 1.0 - loadline * i.sum() - vout
            want = np.clip(want + gm * e * 2 * np.pi * 5e3 * T / N, -50, 300)           # the slow integral part
            goal = (want + gm * e) / alive.sum()            # each phase gets the same share
            duty[n] = np.clip((vout + 0.5 * L0 / T * (goal - i[n])) / 12, 0, 0.9)
        on = (pos < duty * fine) & alive
        i = i + ((on * 12.0) - vout - i * R) / L * dt
        i = np.where(alive, i, np.maximum(i, 0) * 0.98)
        v += (i.sum() - load) / C * dt
        vs.append(vout); isum.append(i.sum())
        if k >= len(t) - 4 * fine: mean += i / (4 * fine)       # mean over the last four periods
    return t, np.array(vs), np.array(isum), mean

for N in (2, 8):
    t, v, s, i = vrm(N)
    calm = (t > 80e-6) & (t < 99e-6)
    after = (t > 100e-6) & (t < 240e-6)
    print(f"{N} phases: ripple of the sum {np.ptp(s[calm]):5.1f} A, lowest voltage after the load step {1000 * v[after].min():.0f} mV, {i.min():.1f} … {i.max():.1f} A per phase, {1.5e-3 * (i ** 2).sum():.0f} W of heat in the resistances")

t, v, s, i = vrm(8, loadline=0.4e-3)
after = (t > 100e-6) & (t < 240e-6)
print(f"with load line 0.4 mOhm: lowest {1000 * v[after].min():.0f} mV, final value {1000 * v[-1]:.0f} mV (target {1000 - 0.4 * 150:.0f} mV)")
plot(1e6 * t[::50], 1000 * v[::50], title="output in mV over us, with load line")

t, v, s, i = vrm(8, loadline=0.4e-3, dead=3)
late = t > 250e-6
print(f"phase 3 fails at 250 us: voltage at least {1000 * v[late].min():.0f} mV, the other seven now carry {np.delete(i, 3).mean():.1f} A each")
```

**`phase`** shifts each converter by $T/N$. **`pos == 0`**: each phase decides at the start of *its own* period. So the controller as a whole reacts N times per period: another advantage of many phases.

**Two loops**: the voltage controller doesn't set the duty cycle but the *current* it wants (`want`, `goal`). Each phase then steers its own coil towards an equal share. So the balance comes for free. Without it, the phase with the smallest resistance would take most of the current and overheat.

**The load line** lowers the target with the current. The voltage doesn't have to climb back after the step: it's already where it should be. When the load is released, it has room to jump up.

**Reading the results.** Eight phases have less ripple and hold the voltage at least as well. Above all they stay cool: a quarter of the current each means a sixteenth of the heat in each, a quarter in total. With two phases every coil would have to carry 75 A. If one phase fails, the others take over its share within microseconds, and the computer keeps running. That's why server supplies have one phase more than necessary.
:::
