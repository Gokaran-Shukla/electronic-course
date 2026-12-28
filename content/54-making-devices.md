---
title: "Making Semiconductor Devices"
part: Part X · Making Components and Tools
focus: ★★ Core
time: 8 h
summary: From sand to a transistor, with numbers. Growing oxide by the clock, shooting ions to a chosen depth, letting them spread by heat; light that draws lines smaller than its wavelength; etching, polishing, and the complete recipe of a MOSFET in 35 steps. Why some chips on each wafer are dead, and what that means for the price. Project - make a bipolar transistor on the computer and find the oven time that gives the wanted gain.
---

The [Fab Lab](../fab.html) shows every step of this module as a picture. Keep it open in a second window: change a line, press *Make the wafer*, look.

## 54.1 From sand to wafer

Quartz sand is reduced with coal to raw silicon, purified as a gas (trichlorosilane, distilled like brandy), and deposited again: one foreign atom in ten billion remains. In a crucible at 1414 °C a seed crystal touches the melt and is pulled out slowly while turning (**Czochralski**): two metres of single crystal, 300 mm thick, 100 kg and more. Diamond wire saws it into discs of 0.775 mm, which are polished until no hill is higher than some atoms.

Some devices get another layer of crystal: **epitaxy**. Gas brings silicon atoms, and they continue the lattice of the wafer, with a doping that you choose. All power devices, LEDs and gallium nitride transistors begin like this.

## 54.2 Four things that one can do with a wafer

**1. Grow oxide.** Hot silicon with oxygen becomes SiO₂. The oxygen must first diffuse through the oxide that's already there, so growth slows down (**Deal and Grove**, 1965):

$$x^2+A\,x=B\,(t+\tau)$$

At the beginning $x$ grows with $t$, later with $\sqrt t$. Steam is ten times faster than dry oxygen, but dry oxide is better: gate oxide is grown dry, thick isolation with steam. Of each nanometre of oxide 0.44 nm was silicon before: the surface sinks.

**2. Add a layer.** From gas at 400–800 °C (CVD), by knocking metal atoms off a plate (sputtering), atom layer by atom layer (ALD), or from a liquid by current (copper).

**3. Put in foreign atoms.** An accelerator shoots **ions** at the wafer. Their energy sets the mean depth $R_p$, the current times the time sets the dose exactly. Boron with 30 keV gets some 90 nm deep, heavy arsenic only 20 nm. Ions destroy the crystal: heat (1000 °C for a second) repairs it, and makes the dopants move:

$$\sqrt{Dt}\quad\text{with}\quad D=D_0\,e^{-E_a/kT}$$

**4. Take something away.** Acids etch in all directions, also under the mask. **Plasma** etches straight down, because an electric field pulls the ions vertically. And **CMP** (polishing with slurry) makes the surface flat again: without it no chip could have more than three metal layers.

:::exercise The oven clock
Dry oxidation: $B=772\,e^{-1.23/kT}$ µm²/h, $B/A=6.23\cdot10^6\,e^{-2.0/kT}$ µm/h (kT in eV, $k=8.617\cdot10^{-5}$ eV/K); the first 25 nm are there "at once". Write `thickness(T, minutes)` in nm, for T in °C, and `minutes_for(T, nm)`: the time for a wanted thickness.

```python starter
from math import exp, sqrt

def rates(T):
    kT = 8.617e-5 * (T + 273.15)
    B = 772 * exp(-1.23 / kT)
    return B / (6.23e6 * exp(-2.0 / kT)), B            # A, B

def thickness(T, minutes):
    A, B = rates(T)
    return 1000 * sqrt(B * minutes / 60)

def minutes_for(T, nm):
    return 0
```

```python solution
from math import exp, sqrt

def rates(T):
    kT = 8.617e-5 * (T + 273.15)
    B = 772 * exp(-1.23 / kT)
    return B / (6.23e6 * exp(-2.0 / kT)), B            # A, B

def thickness(T, minutes):
    A, B = rates(T)
    x0 = 0.025
    c = x0 ** 2 + A * x0 + B * minutes / 60
    return 1000 * (-A + sqrt(A * A + 4 * c)) / 2

def minutes_for(T, nm):
    A, B = rates(T)
    x, x0 = nm / 1000, 0.025
    return 60 * (x * x + A * x - x0 * x0 - A * x0) / B
```

```python tests
check_close(thickness(1000, 60), 69.7, "one hour at 1000 °C: 70 nm", tol=0.3)
check_close(thickness(1000, 0), 25, "the fast beginning", tol=1e-6)
check_close(thickness(1000, minutes_for(1000, 100)), 100, "there and back", tol=1e-6)
check(thickness(1000, 240) < 3 * thickness(1000, 60), "four times the time gives much less than four times the thickness")
check(minutes_for(1100, 100) < 0.4 * minutes_for(1000, 100), "100 °C more: more than twice as fast")
```

**Line by line.** The law is a quadratic equation in x: solve it for x (thickness) or simply read it backwards for t (time). The start value `x0` moves the zero of the clock: it's the $\tau$ of the formula. At high temperature diffusion helps both terms, so 100 °C make the difference between an hour and 25 minutes.
:::

## 54.3 Drawing with light

A **mask** carries the pattern of one layer. A lens projects it, four times smaller, on **photoresist**. The smallest line is

$$\text{CD}=k_1\frac{\lambda}{NA}$$

| Light | λ | NA | $k_1$ | smallest line |
|---|---|---|---|---|
| krypton fluoride | 248 nm | 0.8 | 0.4 | 124 nm |
| argon fluoride, water below the lens | 193 nm | 1.35 | 0.28 | 40 nm |
| EUV (tin plasma, mirrors in vacuum) | 13.5 nm | 0.33 | 0.35 | 14 nm |

For finer lines before EUV one used tricks: exposing twice, or growing **spacers** on both sides of a line and then removing the line: two lines instead of one. Each trick costs masks. A modern chip needs 60 to 100 of them, and every one must hit the one before within 2 nm.

:::quiz single
Why is the gate used as the mask for its own source and drain (self-aligned)?
- [x] Because then no second mask has to meet it exactly
- [ ] Because polysilicon attracts ions
- [ ] Because the source would otherwise be too deep
- [ ] To save photoresist
> The ions simply don't get through the gate. The channel is always exactly as long as the gate, even if the mask lies a little wrong. This idea of 1966 made small transistors possible.
:::

## 54.4 The recipe of a MOSFET

Open [NMOS transistor](../fab.html?show=NMOS%20transistor) and step through it:

1. **Islands**: etch trenches, fill them with oxide, polish. Neighbours are now insulated.
2. **Threshold**: a small dose of boron near the surface.
3. **Gate oxide**: the most delicate layer, grown in minutes. Then polysilicon, exposed and etched.
4. **Extensions**: shallow arsenic next to the gate.
5. **Spacers**: nitride all over, then etched straight down: walls remain at the gate.
6. **Deep source and drain**, a flash of heat.
7. **Silicide**: metal reacts with all bare silicon. No mask needed.
8. **Contacts and wires**: glass, holes, tungsten, polish, metal. Repeat ten to fifteen times.

Four masks in our recipe; a real CMOS process of this kind needs about 25, because wells, PMOS, and several thresholds are added.

:::exercise How deep is the junction?
An implant (dose in cm⁻², range `rp`, spread `drp`, in cm) gives a bell curve. After an anneal the spread becomes $\sqrt{\Delta R_p^2+2Dt}$. Write `profile(x, dose, rp, drp, dt)` (concentration in cm⁻³, `dt` is D·t in cm²; ignore the surface), and `junction(dose, rp, drp, dt, background)`: the depth **below the peak** at which the concentration has fallen to the background.

```python starter
from math import exp, sqrt, pi, log

def profile(x, dose, rp, drp, dt):
    return dose * exp(-(x - rp) ** 2 / (2 * drp ** 2))

def junction(dose, rp, drp, dt, background):
    return rp + 3 * drp
```

```python solution
from math import exp, sqrt, pi, log

def profile(x, dose, rp, drp, dt):
    s = sqrt(drp ** 2 + 2 * dt)
    return dose / (sqrt(2 * pi) * s) * exp(-(x - rp) ** 2 / (2 * s ** 2))

def junction(dose, rp, drp, dt, background):
    s = sqrt(drp ** 2 + 2 * dt)
    peak = dose / (sqrt(2 * pi) * s)
    if peak <= background: return None
    return rp + s * sqrt(2 * log(peak / background))
```

```python tests
um = 1e-4
check_close(profile(0.1 * um, 1e13, 0.1 * um, 0.03 * um, 0), 1.33e18, "the peak", tol=0.01e18)
j0 = junction(1e13, 0.1 * um, 0.03 * um, 0, 1e15)
check_close(j0 / um, 0.2137, "0.21 µm without heat", tol=0.001)
check_close(profile(j0, 1e13, 0.1 * um, 0.03 * um, 0), 1e15, "there both concentrations are equal", tol=1e9)
check(junction(1e13, 0.1 * um, 0.03 * um, 1e-10, 1e15) > 2 * j0, "heat moves it down")
check(junction(1e9, 0.1 * um, 0.03 * um, 0, 1e15) is None, "too small a dose makes no junction")
```

**Line by line.** The area under the curve is the dose: no atom gets lost, so a wider curve is a lower one. Two bell curves one after the other (implant, diffusion) add their *squares* of the width: hence $\Delta R_p^2+2Dt$. The junction lies where the two dopings cancel; the logarithm shows why ten times the dose moves it only a little.
:::

## 54.5 The dead chips

Dust, scratches, a misplaced ion: with $D$ defects per cm² and the area $A$ the share of good chips is about

$$Y=e^{-AD}\qquad\text{(Poisson)},\qquad Y=\left(1+\frac{AD}{\alpha}\right)^{-\alpha}\qquad\text{(defects in clusters, }\alpha\approx2\text{–}3)$$

At 0.1 defects per cm² a chip of 1 cm² survives with 90 %, one of 8 cm² with 45 %. So the price of silicon grows much faster than its area. Three answers: **redundancy** (spare rows in memories, spare cores in GPUs), **chiplets**, and selling the half-broken ones as the smaller model.

:::quiz multi
Which statements are right?
- [x] Each nanometre of grown oxide uses up about half a nanometre of silicon
- [x] Plasma etching gives vertical walls, wet etching undercuts the mask
- [ ] A chip of twice the area costs exactly twice as much
- [x] Ion implantation needs an anneal, because it damages the crystal
> The larger chip has the lower yield, and fewer fit at the round edge of the wafer.
:::

## Challenge questions

1. **Order matters.** Why isn't aluminium, a much better conductor than polysilicon, used as the gate and applied before the source and drain implant?

:::answer Answer
After the implant the crystal must be repaired at 1000 °C, but aluminium melts at 660 °C. So for decades the gate was polysilicon, which bears the heat. The first MOSFETs had aluminium gates that were applied *afterwards*: then the gate had to overlap source and drain generously, because of the inaccurate masks, and the overlap was a capacitance that made them slow. Since 2007 metal gates are back: a dummy gate of polysilicon bears the heat and is then etched out and replaced by metal ("gate last"). The heat budget decides the order of the whole process: hot steps first.
:::

2. **Four good chips.** A wafer costs 15 000 dollars. Chip X has 600 mm² and D = 0.1 per cm². Alternatively it's cut into four chiplets of 160 mm² each (a little extra area for the connections), tested before mounting. Compare the silicon cost, with 70 000 mm² of usable area and Poisson yield.

:::answer Answer
Large chip: 116 fit, $Y=e^{-0.6}=0.549$: 64 good ones, 234 dollars each. Chiplets: 437 fit, $Y=e^{-0.16}=0.852$: 372 good ones, 40 dollars each, 161 for four. That's 31 % less, although more silicon is used, because only *tested* chiplets are combined. Against this stand the package (interposer, bumps), its own yield, and the energy of the connections. With mature processes (D = 0.05) the difference melts to 14 %; at the beginning of a new process (D = 0.3) it's a factor of 2.3.
:::

## Plan your project: make a transistor

You run the oven. Make an npn transistor in one dimension: n-type collector, boron base, arsenic emitter. Then calculate its gain from the profile, and find the right emitter anneal.

**What to build.** (1) Implantation as bell curves. (2) Diffusion in time steps, with a surface that nothing leaves. (3) Junctions from the net doping. (4) The gain from the number of dopants in emitter and base (**Gummel numbers**). (5) A sweep of the oven time.

**Milestones.** A base width between 0.2 and 0.5 µm; the oven time for a gain of 150, at 1000 °C and at 1100 °C; the explanation of why too much heat destroys the transistor.

:::answer Full solution with line-by-line explanation
```python
import numpy as np

um = 1e-4                                       # everything in cm
x = np.linspace(0, 2.0 * um, 801)
dx = x[1] - x[0]
ATOM = {"B": (0.76, 3.46), "As": (22.9, 4.1)}   # D0 in cm2/s, activation energy in eV
Nc = 5e15                                       # collector: phosphorus everywhere

def implant(dose, rp, drp):
    c = np.exp(-(x - rp) ** 2 / (2 * drp ** 2))
    return c * dose / (np.sum(c) * dx)          # normalised: exactly the dose stays in the wafer

def diffuse(c, atom, T, seconds, steps=60):
    D0, Ea = ATOM[atom]
    D = D0 * np.exp(-Ea / (8.617e-5 * (T + 273.15)))
    a = D * (seconds / steps) / dx ** 2
    n = c.size                                  # implicit steps: stable for any length
    M = np.diag(np.full(n, 1 + 2 * a)) - np.diag(np.full(n - 1, a), 1) - np.diag(np.full(n - 1, a), -1)
    M[0, 0] = M[-1, -1] = 1 + a                 # nothing leaves at the ends
    inv = np.linalg.inv(M)
    for _ in range(steps): c = inv @ c
    return c

mu_n = lambda N: 65 + 1349 / (1 + (N / 8.5e16) ** 0.72)
mu_p = lambda N: 48 + 423 / (1 + (N / 2.2e17) ** 0.72)
gap = lambda N: np.exp(0.018 * np.log(np.maximum(1, N / 1e17)) / 0.02585)      # heavy doping narrows the band gap

def analyse(B, As):
    net = As + Nc - B
    s = np.flatnonzero(np.diff(np.sign(net)) != 0)
    if len(s) != 2: return None                 # we need exactly two junctions
    e, c = s
    base, emit = slice(e + 1, c + 1), slice(0, e + 1)
    Nb, Ne = np.maximum(-net[base], 1e14), np.maximum(net[emit], 1e14)
    w = x[c] - x[e]
    left = np.sqrt(2 * 11.7 * 8.854e-14 * 5.7 / 1.602e-19 / Nc)                  # depletion layer at 5 V, on the collector side
    if np.sum(Nb) * dx < 1.5 * Nc * left: return None                            # its charge would empty the base: punch-through
    Gb = np.sum(Nb / gap(Nb) / mu_n(Nb)) * dx   # Gummel numbers, weighted with mobility and band gap
    Ge = np.sum(Ne / gap(Ne) / mu_p(Ne)) * dx
    return x[e] / um, w / um, Ge / Gb, Nb.max()

boron = diffuse(implant(8e12, 0.16 * um, 0.055 * um), "B", 1000, 900)
arsenic = implant(5e15, 0.050 * um, 0.016 * um)
for T, times in ((1000, (1, 5, 15, 30, 60, 90, 120, 180, 240)), (1100, (2, 5, 10, 15, 20, 30, 45))):
    print(f"--- {T} C\n   time   emitter depth   base width   gain")
    choice = None
    for minutes in times:
        r = analyse(diffuse(boron, "B", T, 60 * minutes), diffuse(arsenic, "As", T, 60 * minutes))
        if r is None: print(f"{minutes:4d} min   no transistor: punch-through"); continue
        print(f"{minutes:4d} min   {r[0]:.3f} um        {r[1]:.3f} um     {r[2]:4.0f}")
        if r[2] >= 150 and choice is None: choice = minutes
    print("the first time with a gain of 150:", choice, "min")
```

**`implant`** normalises the curve on the grid: the machine counts ions, so the dose is the one number that's exact.

**`diffuse`** solves $\partial C/\partial t=D\,\partial^2C/\partial x^2$ with implicit steps: the matrix says "the new values must fit together", and that stays stable for any step. The first and last row have only one neighbour: nothing leaves.

**`analyse`** looks for changes of sign of the net doping: exactly two make an npn transistor.

**Gummel numbers.** The electron current through the base is inversely proportional to the number of dopants there, the useless hole current to the number in the emitter. So the gain is their ratio, weighted with the mobilities and with the band-gap narrowing (which heavy emitters suffer from: it's the reason why the gain isn't in the thousands).

**Punch-through.** The collector voltage opens a depletion layer; its charge must be found in the base too. If the base has too few dopants, the layer reaches the emitter: a permanent short circuit.

**Reading the results.** Arsenic is driven deeper with time and eats the boron from above: fewer dopants remain in the base, so the gain rises. At 1100 °C the same happens some ten times faster, and then suddenly nothing works any more: the base has too few dopants left to stop the collector's field. Why not simply take the largest gain? Because a nearly empty base also means a low breakdown voltage and a low Early voltage. And look at how steep the curve is: some minutes, or a few degrees, change the gain by half. That's why its value scatters by a factor of three between wafers, and why good circuits never depend on it.
:::
