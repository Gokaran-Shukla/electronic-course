---
title: "Inside an Electric Car"
part: Part IX · Inside More Machines
focus: ★★★ Essential
time: 8 h
summary: A phone with 5000 times the power. The battery with its hundred cells in series and the electronics that keeps them equal; the inverter that makes three alternating currents out of one direct voltage; the motor and the mathematics that makes it as easy to control as a DC motor; charging at the wall and at the fast charger; brakes that give energy back; and why no fault may ever be dangerous. Project - a complete motor control with current loops and pulse-width modulation, which follows a torque command within a millisecond.
---

An electric car contains some 3000 chips. The [car map](../computer.html?map=car) shows the main ones. This module is about those that a computer doesn't have: hundreds of volts and hundreds of amperes.

## 50.1 The high-voltage side

| Part | Typical | Circuit |
|---|---|---|
| **Battery** | 400 or 800 V, 60–100 kWh | 96–200 cells in series, watched one by one |
| **Contactors** | switch 500 A | relays, with a resistor for gentle switching on |
| **Inverter** | 150–300 kW | six switches make three phases |
| **On-board charger** | 11 kW | power factor correction + isolated converter |
| **DC/DC converter** | 3 kW | 400 V → 12 V for lights, computers, everything else |
| **Heating, air conditioning** | 5 kW | another small inverter |

**Precharge.** The inverter has an input capacitor of 500 µF. Connecting it directly to 400 V would give a current of thousands of amperes for a moment, and the contactor would weld. So first a small contactor with a 50 Ω resistor closes; after $5RC = 125$ ms the capacitor is nearly full, and the main contactor closes without a spark.

**Isolation.** The high-voltage system isn't connected to the car's body. A monitor measures the resistance between them all the time (it has to be over 100 Ω per volt). So a single fault does nothing yet, and the car reports it.

## 50.2 A hundred cells in a row

In a series circuit the *weakest* cell decides: when it's empty, driving is over, and when it's full, charging is over, although the others could go on. So each cell is measured to 1–2 mV, by chips for 12–18 cells each. These sit at different voltages (up to 800 V above each other) and talk through small transformers or capacitors.

**Balancing.** Passive: a resistor of some 30 Ω per cell with a transistor slowly discharges the fullest ones (100 mA). Active: a small converter shifts charge to the emptiest ones; more expensive.

:::exercise The weakest cell
Cells in series have capacities `Q` (Ah) and states of charge `s` (0…1). Write `usable(Q, s)`: the charge in Ah that can be taken out until the first cell is empty, plus the charge that can be put in until the first one is full, i.e. the usable capacity of the whole row in its present state. And `balanced(Q)`: the usable capacity if all cells are full at the same time.

```python starter
def usable(Q, s):
    return min(Q)

def balanced(Q):
    return sum(Q) / len(Q)
```

```python solution
def usable(Q, s):
    out = min(q * x for q, x in zip(Q, s))
    room = min(q * (1 - x) for q, x in zip(Q, s))
    return out + room

def balanced(Q):
    return min(Q)
```

```python tests
Q, s = [60, 60, 57, 60], [0.80, 0.80, 0.80, 0.60]
check_close(usable(Q, s), 36 + 11.4, "one cell with a lower charge blocks the whole row")
check_close(balanced(Q), 57, "after balancing the smallest cell alone sets the limit")
check(usable(Q, s) < 0.85 * balanced(Q), "the lost range can be won back by balancing")
```

**Line by line.** Charge out: limited by the *smallest remaining* charge; charge in: by the *smallest room*. These needn't be the same cell. That's why a row whose cells drift apart loses much more than its worst cell is worth.
:::

## 50.3 Three phases out of one voltage

**The motor**: in the stator three coils, turned against each other by 120°. Three sine currents, shifted by a third of a period, produce a magnetic field of constant strength that *rotates*. The rotor carries permanent magnets, and follows.

**The inverter**: three half bridges. Each one connects its phase to plus or minus, 10 000 times per second (see the live [H-bridge](../schematic.html?show=H-bridge%3A%20alternating%20current%20from%20a%20battery)). The mean is set by the duty cycle; the coil of the motor averages the current. No filter is needed: the motor *is* the inductor.

- Between switching off one transistor and switching on the other a **dead time** of 0.5–2 µs; otherwise both would conduct for a moment: a short circuit across the battery.
- **IGBTs** or **silicon carbide MOSFETs**: SiC withstands ten times the field strength of silicon. So the transistor can be ten times as thin, with a much lower resistance, and it switches faster. Losses fall by half: 5 % more range.
- **Common-mode trick**: add the same voltage to all three phases, and nothing changes *between* them. With the right choice ("space vector modulation") one gets 15 % more output voltage.

:::quiz single
Why must there be a dead time between the two transistors of a half bridge?
- [x] Because no transistor switches off at once, and both together would short-circuit the battery
- [ ] So that the motor can cool down
- [ ] So that the microcontroller has time to calculate
- [ ] To make the motor quieter
> During the dead time the current flows on through a diode. The motor's coil insists on it.
:::

## 50.4 Turning with the rotor

Controlling three alternating currents whose frequency changes all the time is hard. The great trick (**field-oriented control**): describe the currents in a coordinate system that turns *with the rotor*. There they stand still.

$$\begin{pmatrix}i_\alpha\\i_\beta\end{pmatrix}=\frac23\begin{pmatrix}1&-\frac12&-\frac12\\0&\frac{\sqrt3}2&-\frac{\sqrt3}2\end{pmatrix}\begin{pmatrix}i_a\\i_b\\i_c\end{pmatrix},\qquad\begin{pmatrix}i_d\\i_q\end{pmatrix}=\begin{pmatrix}\cos\theta&\sin\theta\\-\sin\theta&\cos\theta\end{pmatrix}\begin{pmatrix}i_\alpha\\i_\beta\end{pmatrix}$$

- $i_q$, across the rotor's magnet, makes the **torque**: $T=\frac32p\,\psi\,i_q$ ($p$ pole pairs, $\psi$ flux of the magnet).
- $i_d$, along the magnet, makes none, only heat. So one sets $i_d=0$. At high speed one makes it *negative*: this weakens the field, the induced voltage falls, and the motor can run faster than the battery voltage would allow.

Two ordinary PI controllers for two DC values: that's all.

:::exercise Clarke and Park
Write `dq(ia, ib, ic, theta)` by the formulas above, and `abc(d, q, theta)`, the way back (without a common part).

```python starter
from math import sin, cos, sqrt, pi

def dq(ia, ib, ic, theta):
    a, b = ia, (ib - ic) / 2
    return a * cos(theta) + b * sin(theta), -a * sin(theta) + b * cos(theta)

def abc(d, q, theta):
    return d, q, -d - q
```

```python solution
from math import sin, cos, sqrt, pi

def dq(ia, ib, ic, theta):
    a = 2 / 3 * (ia - ib / 2 - ic / 2)
    b = (ib - ic) / sqrt(3)
    return a * cos(theta) + b * sin(theta), -a * sin(theta) + b * cos(theta)

def abc(d, q, theta):
    a, b = d * cos(theta) - q * sin(theta), d * sin(theta) + q * cos(theta)
    return a, -a / 2 + sqrt(3) / 2 * b, -a / 2 - sqrt(3) / 2 * b
```

```python tests
from math import cos, sin, pi
for t in (0.0, 0.7, 2.9, 5.1):
    i = [-100 * sin(t - k * 2 * pi / 3) for k in range(3)]
    check_close(list(dq(*i, t)), [0, 100], f"rotor at {t}: three alternating currents become one constant number", tol=1e-9)
x = abc(-30, 80, 1.234)
check_close(sum(x), 0, "the three currents add up to zero", tol=1e-9)
check_close(list(dq(*x, 1.234)), [-30, 80], "there and back", tol=1e-9)
```

**Line by line.** With three wires the sum of the currents is zero: two numbers contain everything. The first matrix picks them, the second one is a simple rotation by the rotor angle, which a sensor (resolver, or Hall sensors) delivers. Without the factor $\frac23$ the amplitude wouldn't be right.
:::

## 50.5 Charging, braking, and what mustn't fail

**At the wall (AC)**: the cable brings alternating current; the converter is in the car. Three stages: PFC (Module 38) → a DC link of 800 V → an isolated converter that matches the battery. In both directions, a car can also supply a house.

**At the fast charger (DC)**: the converters stand in the charging station, 150–350 kW, and go directly to the battery. Car and charger talk over the same line: the car orders voltage and current, every 100 ms, according to its cell temperatures. As with the phone: full power only up to about 60 %.

**Recuperation**: with $i_q$ negative the motor is a generator. The *same* inverter works as a boost converter and charges the battery. From 100 km/h, a car of 1.8 t has 0.19 kWh, of which 70 % come back.

**Safety.** If the inverter fails at high speed, the magnets keep on turning and induce more voltage than the battery stands. One answer: switch on all three lower transistors: the motor is short-circuited and brakes gently. For steering and brakes everything exists twice: two supplies, two processors in lockstep (Module 30), two sensors of different kinds. The rule book (ISO 26262) demands for the highest class less than one dangerous failure in $10^8$ hours.

:::quiz multi
Which statements are correct?
- [x] The motor's own inductance smooths the current of the inverter
- [x] A negative $i_d$ allows higher speeds
- [ ] Fast charging stations deliver alternating current
- [x] The weakest cell limits the entire row
> Direct current: the big converters are too heavy for the car.
:::

## Challenge questions

1. **Why 800 V?** Compare the losses in the charging cable for 200 kW at 400 V and at 800 V. Why aren't all cars built like this?

:::answer Answer
500 A against 250 A: with the same cable a quarter of the losses, or a cable with a quarter of the copper. Fast chargers are limited to 500 A by the plug, so above 200 kW there's no way around 800 V. On the other hand one needs transistors for 1200 V (SiC, more expensive), more cells in series to watch, larger safety distances. For a small car with 100 kW it isn't worth it.
:::

2. **Range in winter.** At 20 °C a car needs 16 kWh per 100 km at 100 km/h. The heater needs 4 kW. How much range is lost at 100 km/h, how much in town at 25 km/h (12 kWh/100 km)?

:::answer Answer
At 100 km/h: 4 kWh more per 100 km: 20 % less range. In town 100 km take 4 hours: 16 kWh more: consumption more than doubles! A heat pump (an air conditioner that runs backwards, driven by a small inverter) brings 4 kW of heat with 1.5 kW of electricity. A combustion engine doesn't have this problem, because it throws away 70 % of its energy as heat anyway.
:::

## Plan your project: a motor control

Simulate a motor for a car: $R=20$ mΩ, $L=0.2$ mH, $\psi=0.1$ Vs, $p=4$, battery 400 V. In the rotor's system:

$$L\dot i_d=v_d-Ri_d+\omega Li_q,\qquad L\dot i_q=v_q-Ri_q-\omega Li_d-\omega\psi$$

**What to build.** (1) The motor in small time steps. (2) The control at 10 kHz: measure, transform, two PI controllers with precontrol of the coupling terms, transform back, limit. (3) Pulse-width modulation with real switching. (4) A torque step, driving and braking.

**Milestones.** 90 % of the torque after less than 1 ms; energy flows back when braking.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import plot

R, L, PSI, PP, VDC = 0.020, 2e-4, 0.10, 4, 400.0
FS, SUB = 10_000, 50                                        # control at 10 kHz; 50 small steps in each period
TS, dt = 1 / FS, 1 / FS / SUB
J, DRAG = 0.20, 0.002                                       # inertia and friction, as seen by the motor
S3 = np.sqrt(3)

def dq(i, th):
    a, b = 2 / 3 * (i[0] - i[1] / 2 - i[2] / 2), (i[1] - i[2]) / S3
    return np.array([a * np.cos(th) + b * np.sin(th), -a * np.sin(th) + b * np.cos(th)])

def abc(v, th):
    a, b = v[0] * np.cos(th) - v[1] * np.sin(th), v[0] * np.sin(th) + v[1] * np.cos(th)
    return np.array([a, -a / 2 + S3 / 2 * b, -a / 2 - S3 / 2 * b])

BW = 2 * np.pi * 700                                        # wanted bandwidth of the current loop
KP, KI = BW * L, BW * R                                     # cancels the pole of the motor (Module 14)

i, integ = np.zeros(2), np.zeros(2)                         # true currents in the rotor's system, integrators
w, th, energy = 600.0, 0.0, 0.0                             # electrical speed (rad/s), angle, energy from the battery
duty = np.full(3, 0.5)
N = 400                                                     # 40 ms
rec = np.empty((N, 5))
for n in range(N):
    t = n * TS
    want = 250.0 if 0.002 <= t < 0.020 else (-200.0 if t >= 0.020 else 0.0)     # torque command in Nm: drive, then brake
    target = np.array([0.0, want / (1.5 * PP * PSI)])
    # ------------------------------------------------ the controller: once per period
    meas = dq(abc(i, th), th)                               # three current sensors and the angle sensor
    err = target - meas
    v = KP * err + integ + np.array([-w * L * meas[1], w * L * meas[0] + w * PSI])
    lim = VDC / S3
    size = np.hypot(*v)
    if size > lim:
        v *= lim / size                                     # more than the battery can give: shorten the vector
    else:
        integ += KI * TS * err                              # integrate only while there's no limit (anti-windup)
    ph = abc(v, th + 1.5 * w * TS)                          # it takes effect one period later, and the rotor turns on
    next_duty = np.clip(0.5 + (ph - (ph.max() + ph.min()) / 2) / VDC, 0, 1)
    # ------------------------------------------------ inverter and motor: 50 small steps
    for k in range(SUB):
        tri = abs(2 * (k + 0.5) / SUB - 1)                  # triangle between 0 and 1
        s = (duty > tri).astype(float)                      # six switches: three times upper or lower
        vabc = VDC * (s - s.mean())                         # the star point of the motor floats
        vd, vq = dq(vabc, th)
        di = np.array([vd - R * i[0] + w * L * i[1], vq - R * i[1] - w * L * i[0] - w * PSI]) / L
        energy += VDC * (s @ abc(i, th)) * dt               # current from the battery: phases that are switched to plus
        i = i + di * dt
        torque = 1.5 * PP * PSI * i[1]
        w += PP * (torque - DRAG * w) / J * dt
        th += w * dt
    duty = next_duty
    rec[n] = t, want, torque, w / PP * 30 / np.pi, energy

t = rec[:, 0]
k90 = np.argmax(rec[:, 2] > 0.9 * 250)
print(f"90 % of the torque after {1000 * (t[k90] - 0.002) + 0.1:.1f} ms")
sel = (t > 0.010) & (t < 0.019)
print(f"torque while driving: {rec[sel, 2].mean():.1f} Nm (command 250), ripple {rec[sel, 2].std():.1f} Nm")
print(f"speed: {rec[0, 3]:.0f} -> {rec[199, 3]:.0f} -> {rec[-1, 3]:.0f} rpm")
print(f"energy taken while driving {rec[199, 4] - rec[19, 4]:.0f} J, given back while braking {rec[199, 4] - rec[-1, 4]:.0f} J")
plot(1000 * t[::4], rec[::4, 2], rec[::4, 1], title="torque in Nm over ms: * motor, o command")
```

**KP, KI**: the motor is an $RL$ circuit with the time constant $L/R=10$ ms. The PI controller puts its zero exactly there; what remains is one integrator: a loop with a bandwidth that one can choose.

**The precontrol** `-w*L*iq …`: the two axes disturb each other through the rotation, and the magnet induces $\omega\psi$. All of this is known, so add it instead of waiting for the error.

**`1.5 * w * TS`**: calculated now, valid in the middle of the *next* period. At high speed the rotor turns by several degrees in this time; without this correction the control would become unstable.

**`(ph.max() + ph.min()) / 2`** is the common-mode trick from 50.3.

**`energy`**: when braking the current flows *into* the plus pole. No additional part was needed: the sign of one command turns a motor into a generator.

**Reading the results.** Torque follows within about a millisecond: a hundred times faster than a combustion engine. That's why an electric car can prevent its wheels from slipping before a driver notices anything.
:::
