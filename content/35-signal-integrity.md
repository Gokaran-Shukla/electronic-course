---
title: "Boards, Cables and Signal Integrity"
part: Part VI · Systems
focus: ★★★ Essential
time: 7 h
summary: At high speed a wire is no longer a wire. Transmission lines, reflections and how to end a line; crosstalk; why the return current is more important than the outgoing one; decoupling capacitors; how to lay out a board that works the first time; interference that leaves the device. Project - a memory line of ten centimetres, simulated without and with termination.
---

You have your chip. It sits on a board, talks to a memory and gets power from a converter. On paper these are lines between boxes. In reality it's here that many projects fail, although every single part is all right.

## 35.1 When does a wire become a line?

Signals travel at a finite speed: on a board about half the speed of light, **15 cm per nanosecond**, 7 ps per millimetre. If the edge of a signal is so short that it has ended before the reflection from the far end is back, the wire must be treated as a **transmission line**. Rule of thumb:

$$l>\frac{t_{rise}}{6\,t_{pd}}:\qquad t_{rise} = 1\ \text{ns}\ \to\ l>2.5\ \text{cm} .$$

It's the *edge* that counts, not the clock rate! A chip that switches slowly but with 200 ps edges makes trouble too.

A line is a chain of small inductors and capacitors. Electrically it's described by two numbers: delay and **characteristic impedance**

$$Z_0 = \sqrt{\frac{L'}{C'}}\approx50\ \Omega .$$

*A wave running along the line sees a resistance of $Z_0$*, as if there were no end. It learns about the end only when it gets there. $Z_0$ depends on width and distance to the ground plane: wider or closer means lower.

## 35.2 Reflections

At a place where the resistance changes from $Z_0$ to $Z_L$, a part is reflected:

$$\boxed{\;\Gamma = \frac{Z_L-Z_0}{Z_L+Z_0}\;}$$

Open end: $\Gamma = +1$: the voltage doubles. Short circuit: −1. $Z_L = Z_0$: nothing. The wave runs back to the source, is reflected there too, and so on: *ringing* in the form of steps.

**Two remedies:**

- **Series termination**: a resistor at the *driver*, so that driver + resistor = $Z_0$. Half the voltage goes on its way, is doubled at the open end (= right!), and the returning wave is swallowed. Costs no DC power. For one receiver.
- **Parallel termination**: $Z_0$ to ground (or half the supply) at the *end*. Clean everywhere along the line, but permanent current. For fast buses.

Many chips have both built in.

:::exercise Bounce diagram
A driver (step from 0 to V, resistance Rs) feeds a line (Z0, delay T) with the load RL. Write `bounce(V, Rs, Z0, RL, n)`: the voltage at the *load* after 1, 2, …, n arrivals (at T, 3T, 5T, …). First wave: V·Z0/(Z0 + Rs).

```python starter
def bounce(V, Rs, Z0, RL, n):
    return [V * RL / (RL + Rs)] * n
```

```python solution
def bounce(V, Rs, Z0, RL, n):
    gl = (RL - Z0) / (RL + Z0)
    gs = (Rs - Z0) / (Rs + Z0)
    wave, u, out = V * Z0 / (Z0 + Rs), 0.0, []
    for _ in range(n):
        u += wave * (1 + gl)
        out.append(u)
        wave *= gl * gs
    return out
```

```python tests
check_close(bounce(3.3, 50, 50, 1e9, 3), [3.3, 3.3, 3.3], "series termination: right at once", tol=1e-5)
check_close(bounce(3.3, 0, 50, 50, 3), [3.3] * 3, "parallel termination")
b = bounce(3.3, 10, 50, 1e9, 6)
check_close(b[0], 5.5, "strong driver, open end: 5.5 V at a 3.3 V chip", tol=1e-4)
check(b[1] < 2.0, f"then back below the threshold: {b[1]:.2f} V")
check_close(bounce(5, 20, 50, 100, 200)[-1], 5 * 100 / 120, "in the end always the DC value", tol=1e-9)
```

**Line by line.** At each arrival the incoming wave plus its reflection is added. After a complete round trip the wave has the factor $\Gamma_L\Gamma_S$. The numbers of the third test are typical for a board without termination: the overshoot stresses the input, and the undershoot produces a second clock edge.
:::

:::quiz single
A clock line without termination works on the prototype. In the next batch the chip maker has shrunk its driver to a newer process. Suddenly there are errors. Why?
- [ ] The clock rate is different
- [x] The new chip has steeper edges, and so the line became "long"
- [ ] The line has a different impedance
- [ ] The new chip needs less voltage
> This has really happened to many companies.
:::

## 35.3 The way back

**Current flows in circles.** Every signal current returns to its source. Where? At high frequencies not on the way of the least resistance, but of the least *inductance*: directly *under* the signal line, in the ground plane.

If there's a slot in the plane, the return current must go around it: a large loop, thus inductance, crosstalk, an antenna. So the most important rule for boards:

> **A solid ground plane directly below the signals. Never route a fast line over a gap.**

Four-layer boards (signal, ground, supply, signal) cost hardly more than two layers today, and save weeks of searching.

**Crosstalk**: neighbouring lines couple through electric and magnetic fields. It falls with the square of the distance over the height: rule **3W** (centre distance three times the width). Or **differential pairs**: two lines with opposite signals; disturbances hit both, and the receiver takes the difference. USB, Ethernet, PCIe, HDMI: all differential.

## 35.4 Supply on the board

A chip draws its current in pulses. The converter is centimetres away and reacts within microseconds. In between, **decoupling capacitors** help. Each has an inductance (Module 6): the connection to the chip decides. Aim: from the chip's point of view the supply should have an impedance below

$$Z_{target} = \frac{\text{allowed ripple}}{\text{current step}}$$

at *all* frequencies. Large capacitors cover low frequencies, many small ones the middle, the capacitance on the chip the highest.

Practice: 100 nF at *each* supply pin, as close as possible, with short wide connections into the planes; some 10 µF nearby.

:::exercise How many capacitors?
A real capacitor: C in series with ESL and ESR. Write `z(f, C, L, R, n)`: absolute impedance of n equal ones in parallel; and `needed(f, C, L, R, target)`: the smallest n for which `z` ≤ target at the frequency f.

```python starter
import math

def z(f, C, L, R, n=1):
    return 1 / (2 * math.pi * f * C) / n

def needed(f, C, L, R, target):
    return 1
```

```python solution
import math

def z(f, C, L, R, n=1):
    w = 2 * math.pi * f
    return abs(complex(R, w * L - 1 / (w * C))) / n

def needed(f, C, L, R, target):
    return math.ceil(z(f, C, L, R) / target - 1e-9)
```

```python tests
f0 = 1 / (2 * math.pi * math.sqrt(1e-7 * 1e-9))
check_close(z(f0, 1e-7, 1e-9, 0.02), 0.02, "at the resonance only the resistance remains", tol=1e-9)
check_close(z(1e8, 1e-7, 1e-9, 0.02), 0.613, "100 nF with 1 nH at 100 MHz: 0.6 Ω", tol=1e-3)
check(needed(1e8, 1e-7, 1e-9, 0.02, 0.05) == 13, "for 50 mΩ thirteen of them")
check(needed(1e8, 1e-7, 0.4e-9, 0.02, 0.05) == 5, "mounted with less inductance: five")
check(needed(1e8, 1e-6, 1e-9, 0.02, 0.05) == 13, "ten times the capacitance changes nothing at 100 MHz")
```

**Line by line.** Above the resonance only the inductance counts. The capacity is irrelevant there! Shorter connections help more than larger capacitors. This is the most frequent misunderstanding about decoupling.
:::

## 35.5 Interference

Each loop with changing current radiates, proportional to **area × current × frequency²**. Each device must pass a test for this before it may be sold (**EMC**). What helps, in this order: small loops (ground plane!), slower edges where possible, filters at every cable, and last the metal box.

The other direction: a person's discharge brings 8 kV and 30 A within 1 ns. Protection diodes directly at the socket, before the signal goes on to the chip.

:::quiz multi
Which statements are correct?
- [x] The return current at high frequency flows directly below the signal line
- [x] Whether a wire is "long" depends on the steepness of the edges
- [ ] A larger decoupling capacitor is always better at high frequencies
- [x] Series termination belongs at the driver
> At the end it would only form a low-pass with the input.
:::

## Challenge questions

1. **Two grounds?** Many old books recommend separate planes for "analog ground" and "digital ground", joined at one point. When is this harmful?

:::answer Answer
As soon as a signal line crosses the gap: its return current must go around through the joint: the largest possible loop. In most cases *one* solid plane is better, with the parts *arranged* in such a way that digital currents don't flow below the analog area. The currents flow close to their signal lines anyway. The separation helps only against currents of low frequency (below some 10 kHz), which spread over the plane.
:::

2. **The probe.** You measure ringing on a clock line. A colleague says the ringing comes from your oscilloscope probe. How do you find out?

:::answer Answer
The ground lead of the probe (10–15 cm of wire: about 100 nH) forms a resonant circuit with the input capacitance (10 pF): 160 MHz. Remove the clip and use a short spring from the tip's ground ring directly to the ground beside the measuring point. If the ringing disappears, it was the probe. The probe also loads the circuit with 10 pF. *Measuring at high frequency is a circuit of its own.*
:::

## Plan your project: ten centimetres to the memory

A driver (3.3 V, 15 Ω, 0.5 ns edges) is connected with a memory input (5 pF) by 15 cm of line with 50 Ω. Simulate the line as a chain of LC pieces. Compare: no termination; series resistor; parallel termination; a slow driver. Judge over- and undershoot, and the DC power.

**What to build.** (1) L and C per piece from $Z_0$ and delay. (2) 40 pieces. (3) Four variants. (4) The comparison with the bounce diagram.

**Milestones.** Know what the best solution costs.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit, plot

LEN, Z0, TPD, N = 15.0, 50.0, 67e-12, 40                    # cm, ohm, s per cm, pieces
T = LEN * TPD
Ls, Cs = Z0 * T / N, T / Z0 / N
print(f"delay {1e9 * T:.2f} ns; each of {N} pieces has {1e9 * Ls:.2f} nH and {1e12 * Cs:.2f} pF")

def line(Rterm=0.0, Rpar=None, edge=0.5e-9):
    s = [f"V1 src 0 pulse(0 3.3 1n {edge} {edge} 9n 40n)", f"RD src a0 {15 + Rterm}"]
    for k in range(N):                                      # half a C at both ends of each piece
        s += [f"L{k} a{k} a{k + 1} {Ls}", f"Ca{k} a{k} 0 {Cs / 2}", f"Cb{k} a{k + 1} 0 {Cs / 2}"]
    s.append(f"CIN a{N} 0 5p")
    if Rpar: s.append(f"RP a{N} 0 {Rpar}")
    r = Circuit("\n".join(s)).tran(20e-9, 25e-12)
    return r.t, r[f"a{N}"]

for name, kw in (("no termination", {}), ("35 ohm at the driver", {"Rterm": 35}), ("50 ohm at the end", {"Rpar": 50}), ("slow driver, 5 ns edges", {"edge": 5e-9})):
    t, u = line(**kw)
    high = 3.3 * (50 / 65 if "Rpar" in kw else 1)
    on = (t > 1e-9) & (t < 10e-9)
    first = t[np.flatnonzero(u > 1.65)[0]]
    dip = u[on & (t > t[np.flatnonzero(u > 0.95 * high)[0]])].min()
    P = 3.3 ** 2 / 65 if "Rpar" in kw else 0.0
    print(f"{name:24s}: peak {u.max():.2f} V, then down to {dip:.2f} V, lowest {u.min():+.2f} V, half level after {1e9 * (first - 1e-9):.2f} ns, DC power {1000 * P:.0f} mW")
    if not kw or "Rterm" in kw:
        plot(1e9 * t, u, title=name + ": voltage at the memory over ns")
```

**The pieces**: a line is divided into N small ones, each shorter than the rise time (25 ps of delay against 500 ps). $L = Z_0T/N$, $C = T/(Z_0N)$.

**Judging**: a value below about 2 V after the edge is dangerous: the input could see a second edge.

**Reading the results.** Without termination more than 5 V reach a 3.3 V input. Afterwards it falls again to 2.1 V, close to the switching point: with a little noise, a clock would have two edges instead of one. When switching off, it goes to −1.8 V. 35 Ω at the driver (15 + 35 = 50) make a clean edge, at the price of a resistor worth less than a cent. The parallel termination is also usable, but it needs 168 mW permanently and lowers the level. The slow driver has no problem at all: *the slowest edge that's fast enough is the best one*. That's why many chips have adjustable drivers.
:::
