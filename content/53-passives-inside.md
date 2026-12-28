---
title: "Passive Parts From the Inside"
part: Part X · Making Components and Tools
focus: ★★ Core
time: 7 h
summary: Resistors, capacitors, coils and crystals aren't symbols; they're pieces of ceramic, foil and wire with a factory behind them. How a sheet resistance becomes a value and a laser trims it; why a ceramic capacitor loses half its value under voltage; why the energy of an inductor sits in the air gap; how a slice of quartz gets its frequency. And why every part is three parts at once. Project - a measuring program that finds out what's inside five unknown parts.
---

Tools for this module: the [Component Atlas](../components.html) with 75 parts, and the [Component Lab](../component.html), where you can design 24 of them with your own numbers.

## 53.1 Resistors: counting squares

Take a film with the thickness $t$. A square piece of it has the resistance $\rho L/(tL)=\rho/t$, **whatever its size**: a longer square is also wider. This value is the **sheet resistance** $R_s$, in "ohms per square". Then

$$R=R_s\cdot\frac{\text{length}}{\text{width}}=R_s\cdot\text{number of squares}$$

The same formula counts for a film on ceramic, a copper track (0.5 mΩ per square), polysilicon on a chip and the ground plane of a board.

**How the factory hits 1 %.** Printing and firing scatter by ±20 %. So one prints a value that's *too low*, and a laser then cuts into the film while the value is measured. A cut can only make the path narrower: the value only rises. That's why the target of the print lies some 20 to 30 % below.

**What the data sheet says between the lines:**

- **Temperature coefficient**: 100 ppm/K × 60 K = 0.6 %. For a 0.1 % divider take two resistors from *one* chip: they drift together, and the ratio stays.
- **Voltage limit**: a large value reaches the voltage limit long before its power limit.
- **Noise**: $\sqrt{4kTRB}$ is the least that nature allows. Thick film adds noise that grows with the voltage. In a microphone amplifier take metal film.

:::quiz single
A film resistor of 0805 size and one of 1206 size have the same ratio of length to width and the same paste. How do they differ?
- [x] Same resistance, but the larger one bears more power and voltage
- [ ] The larger one has twice the resistance
- [ ] The larger one has half the resistance
- [ ] They're the same in every respect
> The number of squares is the same. The area gives the heat away, and the length holds the voltage.
:::

## 53.2 Capacitors: area, distance, and a material with moods

$C=\varepsilon_0\varepsilon_rA/d$ leaves three ways to more capacitance: more area (hundreds of layers, etched foil, sponge), less distance (a grown oxide: 1.4 nm per volt), or a better material.

**Barium titanate** has $\varepsilon_r$ of thousands, because its crystals contain small electric dipoles in domains that turn with the field. Whoever is already turned can't turn again: under DC voltage the capacitance falls. A useful approximation:

$$C(V)=\frac{C_0}{1+\left(\dfrac{V}{d\,E_{1/2}}\right)^2}$$

The *same* 10 µF in a smaller case has thinner layers, so a larger field, and loses more. [Try it](../component.html?part=mlcc).

**Electrolytic capacitors** win by area and thin oxide. Their liquid costs them series resistance and life: 10 °C less doubles the life.

**Film capacitors** heal themselves: a breakdown evaporates the thin metal around the hole. That's why they sit at the mains.

:::exercise The capacitor that isn't there
A supply needs `need` farads **at the voltage** `v`. The parts have `c0` farads without voltage, layers of `d` metres, and `e_half` volts per metre (the field that halves the value). Tolerance: up to `tol` below the nominal value. Write `effective(c0, v, d, e_half)` and `how_many(need, c0, v, d, e_half, tol)`: the number of parts in parallel.

```python starter
def effective(c0, v, d, e_half):
    return c0

def how_many(need, c0, v, d, e_half, tol):
    return round(need / effective(c0, v, d, e_half))
```

```python solution
from math import ceil

def effective(c0, v, d, e_half):
    return c0 / (1 + (v / d / e_half) ** 2)

def how_many(need, c0, v, d, e_half, tol):
    one = effective(c0, v, d, e_half) * (1 - tol)
    return ceil(need / one - 1e-9)
```

```python tests
check_close(effective(10e-6, 5, 1e-6, 5e6), 5e-6, "5 V on 1 µm: exactly the field that halves it", tol=1e-9)
check_close(effective(10e-6, 0, 1e-6, 5e6), 10e-6, "without voltage nothing is lost", tol=1e-12)
check(how_many(20e-6, 10e-6, 5, 1e-6, 5e6, 0.2) == 5, "five parts, not two")
check(how_many(20e-6, 10e-6, 5, 2.5e-6, 5e6, 0.2) == 3, "the larger case with thicker layers: three are enough")
```

**Line by line.** `v / d` is the field in the ceramic. The tolerance is applied *after* the voltage effect, because both happen at the same time. `ceil` rounds up: 4.2 parts means 5. The tiny 1e-9 keeps a calculation that should give exactly 4 from becoming 5 through rounding errors.
:::

## 53.3 Coils: the energy lives in the gap

A coil without a core has little inductance. A ferrite core with $\mu_r=2000$ leads the field, but **saturates** at about 0.35 T: all its little magnets point in one direction, and the inductance collapses within a few percent of current.

The energy per volume is $B^2/(2\mu_0\mu_r)$. Look at the denominator: with the same $B$ there are 2000 times *more* joules per volume in air than in ferrite. So one grinds a gap into the core. The gap stores the energy, the ferrite only leads the field there.

$$N=\frac{L\,I_{peak}}{B_{max}A},\qquad g=\frac{\mu_0N^2A}{L}-\frac{l_{core}}{\mu_r}$$

First formula: the core must not saturate. Second: with these turns the gap makes the inductance right.

:::exercise An inductor in four lines
Write `design(L, I, B, A, l_core, mu_r)`: returns `(N, gap, I_sat)`. N is rounded **up**; the gap in metres (never below 0); `I_sat` is the current at which the core reaches 0.39 T.

```python starter
from math import pi
MU0 = 4e-7 * pi

def design(L, I, B, A, l_core, mu_r):
    N = L * I / (B * A)
    gap = MU0 * N ** 2 * A / L
    return N, gap, I
```

```python solution
from math import pi, ceil
MU0 = 4e-7 * pi

def design(L, I, B, A, l_core, mu_r):
    N = ceil(L * I / (B * A) - 1e-9)
    gap = max(0.0, MU0 * N ** 2 * A / L - l_core / mu_r)
    return N, gap, 0.39 * N * A / L
```

```python tests
N, gap, isat = design(22e-6, 4, 0.3, 52e-6, 58e-3, 2000)
check(N == 6, "six turns")
check_close(gap * 1e3, 0.0779, "0.08 mm of gap", tol=0.001)
check_close(isat, 5.53, "saturates at 5.5 A", tol=0.01)
N2, gap2, _ = design(22e-6, 8, 0.3, 52e-6, 58e-3, 2000)
check(N2 == 12 and gap2 > 4 * gap, "twice the current: twice the turns, more than four times the gap")
check(design(10e-3, 0.01, 0.3, 52e-6, 58e-3, 2000)[1] == 0, "a small current needs no gap")
```

**Line by line.** $LI=NBA$ is the total flux, written in two ways. Rounding down would mean more than $B_{max}$. The core itself acts like an additional gap of $l_{core}/\mu_r$: 58 mm of ferrite count as much as 0.029 mm of air. The saturation current uses the real N, so it's a little better than demanded.
:::

**What gets hot.** Copper: $I^2R$. Core: every turn round the hysteresis loop costs energy, about $f^{1.4}B^{2.4}$. And in thick wires high-frequency current runs only at the surface (0.2 mm deep at 100 kHz): hence litz wire and flat coils.

## 53.4 Quartz: a bell with an electrical handle

A slice of quartz shakes in shear when voltage is applied. The thickness decides: $f=1661/t$ (AT cut; hertz and metres): 16 MHz needs 104 µm. Seen from outside, the crystal is a circuit: a huge coil (16 mH), a tiny capacitor (6 fF) and a resistance of 20 Ω in series, and parallel to all this the capacitance of the electrodes.

The quality factor is about 80 000: once pushed, it rings for ten thousands of periods. So noise and temperature of the amplifier hardly change the frequency. The cut at 35.25° puts the turning point of the temperature curve at 25 °C.

**The load capacitors** pull the frequency by some parts per million. A data sheet that says "10 pF load" means the series circuit of the two capacitors plus the board: with 5 pF of stray capacitance take $2\cdot(10-5)=10$ pF each.

:::quiz multi
Which statements are right?
- [x] A ceramic capacitor in a smaller case usually loses more of its value under the same voltage
- [x] The gap of a power inductor stores more energy than its core
- [ ] A laser trims a film resistor to a smaller value
- [x] Two resistors on one chip keep their ratio better than their values
> The laser can only take film away: the value rises.
:::

## 53.5 Every part is three parts

A real capacitor has leads: some nanohenries. A coil has windings side by side: some picofarads. A resistor has both. So:

| Part | at low frequency | above its resonance |
|---|---|---|
| 100 nF ceramic, 0603 | capacitor | from about 20 MHz an **inductor** |
| 100 µF electrolytic | capacitor | from some 10 kHz a **resistor** |
| 10 µH coil | inductor | from about 30 MHz a **capacitor** |
| 1 MΩ resistor | resistor | from about 1 MHz a **capacitor** (0.15 pF) |

The model for the first two is R, L and C in series; for the coil R, L and C in parallel. The project uses exactly this.

## Challenge questions

1. **Singing boards.** A laptop whistles softly when its processor changes load. No loudspeaker is involved. What sings, and what can one do?

:::answer Answer
The ceramic capacitors. Barium titanate is piezoelectric (electrostrictive): the ripple voltage changes the thickness of the part, the solder joints pass the force to the board, and the board is the loudspeaker. The converter itself runs at 500 kHz, but at light load it works in bursts, and the bursts come at some kilohertz: audible. Remedies: capacitors on both sides of the board opposite each other (the forces cancel), types with soft terminals, C0G or polymer capacitors, or a controller that keeps its bursts above 20 kHz.
:::

2. **The wrong core.** Somebody replaces the gapped ferrite core of a power supply by a ring core without a gap, "because the inductance gets twenty times larger". What happens at switch-on?

:::answer Answer
The inductance is indeed larger, but only for tiny currents. $B=LI/(NA)$: with twenty times the inductance the core saturates at a twentieth of the current. After some hundred nanoseconds the coil is only a piece of wire, the current rises with $V/L_{air}$, and the transistor sees almost a short circuit. More inductance isn't more storage: the stored energy $\frac12LI_{sat}^2$ has fallen to a twentieth.
:::

## Plan your project: what's in the box?

Five parts without a label. An instrument has measured the complex impedance of each at 60 frequencies, with 2 % of noise. The program must say what they are, and give the values of all three hidden elements.

**What to build.** (1) The two models: series and parallel. (2) A fit for each, without guessing start values: written cleverly, both models are *linear* in their unknowns. (3) A decision between the models. (4) A name and a value: what would you print on the part?

**Milestones.** All five recognised; the main value within 3 %; the resonance frequency within 5 %.

:::answer Full solution with line-by-line explanation
```python
import numpy as np

rng = np.random.default_rng(5)
f = np.logspace(3, 9, 60)                       # 1 kHz to 1 GHz
w = 2 * np.pi * f

def series(R, L, C):   return R + 1j * w * L + 1 / (1j * w * C)
def parallel(R, L, C): return 1 / (1 / R + 1 / (1j * w * L) + 1j * w * C)

box = {                                         # what's really inside (the program doesn't look here)
    "A": ("ceramic capacitor 100 nF", series(0.02, 0.8e-9, 100e-9)),
    "B": ("electrolytic capacitor 47 uF", series(0.35, 12e-9, 47e-6)),
    "C": ("coil 10 uH", parallel(9e3, 10e-6, 3e-12)),
    "D": ("resistor 1 Mohm", parallel(1e6, 1e3, 0.15e-12)),
    "E": ("resistor 0.1 ohm", series(0.1, 2e-9, 1.0)),
}
measured = {k: z * (1 + 0.02 * (rng.normal(size=f.size) + 1j * rng.normal(size=f.size))) for k, (_, z) in box.items()}

# ------------------------------------------------ a fit with a single matrix equation
def fit(z, model):
    if model == "series":                       # Z = R + L * (jw) + (1/C) * (1/jw)
        y, cols = z, [np.ones_like(w) + 0j, 1j * w, 1 / (1j * w)]
    else:                                       # Y = 1/R + (1/L) * (1/jw) + C * (jw)
        y, cols = 1 / z, [np.ones_like(w) + 0j, 1 / (1j * w), 1j * w]
    A = np.array(cols).T / np.abs(y)[:, None]   # relative errors: every frequency counts the same
    b = y / np.abs(y)
    A = np.concatenate([A.real, A.imag]); b = np.concatenate([b.real, b.imag])
    scale = np.linalg.norm(A, axis=0)
    p = np.linalg.lstsq(A / scale, b, rcond=None)[0] / scale
    err = np.sqrt(np.mean((A @ p - b) ** 2))
    p = np.maximum(p, 1e-18)                    # noise can make a tiny value negative
    return err, ((p[0], p[1], 1 / p[2]) if model == "series" else (1 / p[0], 1 / p[1], p[2]))

def unit(x, u):
    for m, s in ((1e6, "M"), (1e3, "k"), (1, ""), (1e-3, "m"), (1e-6, "u"), (1e-9, "n"), (1e-12, "p"), (1e-15, "f")):
        if x >= 0.9995 * m: return f"{x / m:.3g} {s}{u}"
    return f"{x:.2g} {u}"

def name(model, R, L, C):
    f0 = 1 / (2 * np.pi * np.sqrt(L * C))
    share = R / np.sqrt(L / C)                  # is the resistance large or small against the reactances?
    if model == "series":
        if 1 / (w[0] * C) < 0.1 * R: return f"resistor {unit(R, 'ohm')}, with {unit(L, 'H')} of lead"
        kind = "electrolytic" if share > 3 else "ceramic"
        return f"{kind} capacitor {unit(C, 'F')}, ESR {unit(R, 'ohm')}, ESL {unit(L, 'H')}, resonance {unit(f0, 'Hz')}"
    if L * w[-1] > 1e3 * R and w[0] * L > R: return f"resistor {unit(R, 'ohm')}, with {unit(C, 'F')} across it"
    return f"coil {unit(L, 'H')}, {unit(C, 'F')} between the turns, resonance {unit(f0, 'Hz')}, Q {R / np.sqrt(L / C):.0f}"

for k, z in measured.items():
    res = {m: fit(z, m) for m in ("series", "parallel")}
    m = min(res, key=lambda q: res[q][0])
    print(f"{k}: {name(m, *res[m][1])}")
    print(f"   truth: {box[k][0]}   (error series {res['series'][0]:.3f}, parallel {res['parallel'][0]:.3f})")
```

**`fit`**: the impedance of a series circuit is a sum of three terms, each with *one* unknown as a factor. That's a linear equation per frequency: 60 complex equations for 3 unknowns, solved by least squares in one step. For the parallel circuit the *admittance* has this form. Finding the right form is worth more than any clever optimiser.

**Dividing by `np.abs(y)`**: a capacitor has 1600 Ω at 1 kHz and 20 mΩ at resonance. Without the weights only the large values would count, and the resistance would drown.

**`scale`**: the columns differ by a factor of $10^{18}$ (jω against 1/jω). Normalising them keeps the computer's 16 digits useful.

**The decision** is simply: which model leaves the smaller error? With the wrong model the error is ten times larger.

**`name`**: a resistor is a part whose reactances don't matter in the measured range. Between ceramic and electrolytic the program looks at the resistance compared with $\sqrt{L/C}$: a ceramic capacitor rings at its resonance, an electrolytic doesn't.

**Reading the results.** With 2 % of noise in every single point, 60 points give the values to a fraction of a percent. An LCR meter, an impedance analyser and the test at the end of a factory line do exactly the same.
:::
