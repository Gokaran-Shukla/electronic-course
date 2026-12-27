---
title: "Feedback and Stability"
part: Part III · Analog
focus: ★★★ Essential
time: 8 h
summary: Give away gain and get everything else for it - accuracy, bandwidth, linearity, the right resistances. And the price, which is that a delayed correction can become an oscillation. The loop gain as the central quantity; Bode's criterion and phase margin; what the margin means in time; compensation. Project - tame an amplifier that oscillates with a capacitive load.
---

In 1927, on the ferry to work, Harold Black had the idea that changed electronics: make an amplifier with far too much gain, and use the surplus to correct its own mistakes. The patent office didn't believe him at first.

## 14.1 The equation

An amplifier $A$, whose output is returned to the input through a network $\beta$ and subtracted there:

$$\boxed{\;\frac{V_{out}}{V_{in}} = \frac{A}{1+A\beta}\;\xrightarrow{A\beta\gg1}\;\frac1\beta\;}$$

$T = A\beta$ is the **loop gain**: go once around the loop and see how much comes back. If it's large, only $\beta$ counts, i.e. two resistors. $A$ may vary by a factor of ten, depend on temperature and voltage: it doesn't matter. Error: about $1/T$.

**What feedback does**, each time by the factor $1+T$:

- Changes of the gain become smaller.
- The bandwidth becomes larger (gain × bandwidth remains).
- Distortions generated inside become smaller.
- Resistances change in the desired direction: measuring the *voltage* at the output lowers the output resistance; measuring the *current* raises it. Subtracting *voltages* at the input raises the input resistance; subtracting *currents* lowers it.

What feedback does *not* improve: noise referred to the input, and everything that lies outside the loop.

:::exercise Accuracy
Write `closed(A, beta)`, and `needed_loop_gain(error)`: the loop gain T needed so that the closed-loop gain deviates from 1/β by at most `error` (relative). And `sensitivity(A, beta, dA)`: the relative change of the closed gain if A changes by the relative amount dA (exactly).

```python starter
def closed(A, beta):
    return 1 / beta

def needed_loop_gain(error):
    return 1 / error

def sensitivity(A, beta, dA):
    return dA
```

```python solution
def closed(A, beta):
    return A / (1 + A * beta)

def needed_loop_gain(error):
    return 1 / error - 1

def sensitivity(A, beta, dA):
    return closed(A * (1 + dA), beta) / closed(A, beta) - 1
```

```python tests
check_close(closed(1e5, 0.01), 99.90, "gain 100 with an op-amp of 100 dB", tol=0.001)
check_close(needed_loop_gain(0.001), 999, "0.1 % needs T = 999")
check_close(sensitivity(1e5, 0.01, 0.5), 3.33e-4, "50 % more A: only 0.03 % more gain", tol=1e-5)
check_close(sensitivity(10, 0.01, 0.5), 0.4348, "without loop gain nothing helps", tol=1e-3)
```

**Line by line.** From $\frac{T}{1+T} = 1-\text{error}$. In the third test the change shrinks by $1+T = 1001$ (approximately: exactly by 1.5 more, since the change isn't small).
:::

## 14.2 When the correction comes too late

Each pole in $A$ turns the phase by up to −90°. If the phase of $T$ reaches **−180°**, minus becomes plus: the correction amplifies the error. If $|T|\geq1$ at that frequency, the circuit oscillates.

So look at the Bode diagram of $T(j\omega)$:

- **Crossover frequency** $f_c$: $|T| = 1$ (0 dB).
- **Phase margin** $PM = 180°+\arg T(f_c)$: how far is it still to the catastrophe?

$$\text{stable: }PM>0,\qquad\text{good: }PM\geq60° .$$

(This holds for loops that are stable by themselves and cross 0 dB once. The general criterion is Nyquist's: how often does $T$ go around the point −1?)

**What the margin means in time** (for a loop with two poles): 

| Phase margin | $Q$ of the closed loop | Overshoot of a step |
|---|---|---|
| 76° | 0.5 | 0 % |
| 65° | 0.7 | 4 % |
| 45° | 1.2 | 23 % |
| 20° | 2.9 | 57 % |
| 0° | ∞ | oscillates |

:::quiz single
An op-amp is stable as a follower (gain 1). Is it also stable as an amplifier with gain 10?
- [x] Yes, even more so
- [ ] No, more gain means more danger
- [ ] That can't be said
- [ ] Only with a capacitor
> With gain 10, β = 1/10: the loop gain is ten times *smaller* and crosses 1 at a lower frequency, where the phase has turned less. The follower is the hardest case.
:::

:::exercise Phase margin
Write `margin(T, f)` for an array of the complex loop gain and the frequencies: return (crossover frequency, phase margin in degrees). Interpolate over the logarithm of the frequency.

```python starter
import numpy as np

def margin(T, f):
    k = np.argmin(np.abs(np.abs(T) - 1))
    return f[k], np.degrees(np.angle(T[k]))
```

```python solution
import numpy as np

def margin(T, f):
    mag = 20 * np.log10(np.abs(T))
    ph = np.degrees(np.unwrap(np.angle(T)))
    k = np.flatnonzero((mag[:-1] > 0) & (mag[1:] <= 0))[0]
    w = mag[k] / (mag[k] - mag[k + 1])
    lf = np.log10(f[k]) + w * np.log10(f[k + 1] / f[k])
    return 10 ** lf, 180 + ph[k] + w * (ph[k + 1] - ph[k])
```

```python tests
import numpy as np
f = np.logspace(0, 9, 901)
T = 1e5 / (1 + 1j * f / 10)
fc, pm = margin(T, f)
check_close([fc / 1e6, pm], [1.0, 90], "one pole: 90° margin", tol=0.05)
T2 = T / (1 + 1j * f / 1e6)
fc, pm = margin(T2, f)
check_close([fc / 1e6, pm], [0.786, 51.8], "a second pole at the unity-gain frequency", tol=0.1)
fc, pm = margin(T / (1 + 1j * f / 1e5) ** 2, f)
check(pm < 0, "two more poles at 100 kHz: unstable")
```

**Line by line.** `np.unwrap` matters: the angle jumps from −180° to +180°, and with three poles the margin would seem to be positive.
:::

## 14.3 Compensation

A circuit with too many poles near each other must be made stable:

1. **Dominant pole.** Push one pole so far down that the gain has fallen to 1 *before* the second one acts. Safe, but slow. With the Miller effect the capacitor becomes small enough for a chip (Module 12).
2. **A zero** just above the crossover gives phase back (*lead*). A small capacitor parallel to the feedback resistor does this.
3. **Move the disturbing pole up**, by more current or smaller nodes.

Typical troublemakers: a **capacitive load** (a metre of cable has 100 pF) forms an additional pole with the output resistance. The remedy: some tens of ohms between output and cable. And the **input capacitance** together with large feedback resistors: 100 kΩ and 5 pF give a pole at 300 kHz.

## 14.4 Feedback is everywhere

The phase-locked loop (Module 16), each switching regulator (Module 17), the delta-sigma converter (Module 18), the cruise control in your car, blood sugar: the mathematics is the same. A quantity is measured, compared with the target, corrected. And always the danger is *delay*.

:::quiz multi
Which statements are correct?
- [x] With high loop gain only the feedback network determines the gain
- [ ] Feedback improves the noise referred to the input
- [x] A capacitive load at the output of an op-amp can make it oscillate
- [x] A pure delay in the loop reduces the phase margin without changing the gain
> A delay τ turns the phase by −360°·f·τ.
:::

## Challenge questions

1. **Measuring without opening.** The loop gain can be calculated from the closed loop's response. How do you find the phase margin of a finished amplifier in the laboratory with a square-wave generator?

:::answer Answer
Apply a small step (small, so that no slew rate appears), and look at the overshoot. From the table: 23 % means about 45°, 4 % means 65°. If it rings with several visible periods, it's below 30°. The ringing frequency is near the crossover frequency. Quick, and nothing needs to be opened.
:::

2. **Positive feedback on purpose.** Name three useful applications.

:::answer Answer
Oscillators (Module 16), Schmitt triggers, and *memory*: two inverters in a ring, each holding the other in its state (Module 21). Also sense amplifiers, which blow up a difference of 50 mV to full logic levels within 100 ps (Module 23): exponential growth is the fastest amplification of all.
:::

## Plan your project: calm it down

An op-amp (gain $10^5$, poles at 20 Hz and 3 MHz, output resistance 100 Ω) works as a follower. With a cable of 1 nF at its output it rings badly. Compare: without a load; with the cable; with 100 Ω in series; with series resistor and feedback after the resistor for DC, before it for high frequencies.

**What to build.** (1) The model of the op-amp in SPICE. (2) Loop gain and phase margin for each variant, by cutting the loop with a huge L and C. (3) The step response.

**Milestones.** Margin and overshoot fit the table. The final variant has an exact DC value even with a load of 1 kΩ.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, plot

OPAMP = """
G1 0 a P N 1m
R1 a 0 100meg
C1 a 0 79.577p
E2 b 0 a 0 1
R2 b c 1k
C2 c 0 53.05p
E3 d 0 c 0 1
RO d out 100
"""                                                         # 1 mS · 100 MOhm = 100 000; poles at 20 Hz and 3 MHz

VARIANTS = {
    "no load        ": ("", "out", ""),
    "cable 1 nF     ": ("CK out 0 1n", "out", ""),
    "100 ohm        ": ("RS out k 100\nCK k 0 1n", "out", ""),
    "double feedback": ("RS out k 100\nCK k 0 1n", None, "RF k fb 10k\nCF out fb 100p"),
}

def margin(T, f):
    mag, ph = np.abs(T), np.degrees(np.unwrap(np.angle(T)))
    k = np.flatnonzero((mag[:-1] > 1) & (mag[1:] <= 1))[0]
    return f[k], 180 + ph[k] - round(ph[0] / 360) * 360

f = np.logspace(1, 8, 1400)
for name, (load, tap, extra) in VARIANTS.items():
    tap = tap or "fb"
    end = "k" if "RS" in load else "out"
    amp = OPAMP.replace(" P N", " p n")
    c = Circuit(f"{amp}\n{load}\nRL {end} 0 1k\n{extra}\nVP p 0 0\nLB {tap} n 1e9\nCB n s 1e9\nVS s 0 ac 1")
    T = -c.ac(f)[tap]                                       # what comes back when 1 V is fed in
    fc, pm = margin(T, f)
    c = Circuit(f"{amp}\n{load}\nRL {end} 0 1k\n{extra}\nVP p 0 pulse(0 0.1 0.2u 1n 1n 100u)\nVF {tap} n 0")
    r = c.tran(6e-6, 5e-9)
    y = r[end]
    final = 0.1 * (1 if tap == "fb" or end == "out" else 1000 / 1100)
    print(f"{name}: crossover {fc / 1e6:.2f} MHz, phase margin {pm:3.0f}°, overshoot {100 * (y.max() / final - 1):4.0f} %, value at the load after 6 us {1000 * y[-1]:.2f} mV")
    if name.startswith("cable"):
        plot(1e6 * r.t, 1000 * y, title="with the cable, in mV over us")
```

**The model.** A transconductance into R and C gives gain and first pole; a second RC with a buffer the second pole. `RO` is the output resistance, which together with the cable makes the third.

**Cutting the loop**: `LB` is a short circuit for DC (so the operating point is right) and open for signals. `CB` feeds in the test signal. What arrives at the tap is $-T$.

**Double feedback.** `RF` takes the DC value at the load, *behind* the 100 Ω: exact. `CF` takes the high frequencies directly from the output, in front of the resistor, where the phase is still good.

**Reading the results.** The cable costs a large part of the phase margin, and the output rings. 100 Ω calm it down, but the load of 1 kΩ then gets a tenth too little. The last variant is both: calm and exact. This circuit is in the data sheets of many op-amps, under "driving capacitive loads". Now you know why it works.
:::
