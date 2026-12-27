---
title: "The Bipolar Transistor"
part: Part II · Devices
focus: ★★★ Essential
time: 7 h
summary: A small current controls a large one. How two junctions back to back become an amplifier; the exponential law and the current gain; off, active, saturated; biasing that doesn't care about the individual transistor; the small-signal model with transconductance I/VT. Project - switch a motor, and design a microphone amplifier with a guaranteed operating point.
---

In 1947 at Bell Labs, Bardeen and Brattain saw a signal come out of a piece of germanium larger than it went in. Shockley then explained the version that is used to this day: the bipolar junction transistor, BJT.

## 8.1 How it works

Three layers, n-p-n: **emitter**, **base**, **collector**. The base is very thin, below a micrometre. The junction from base to emitter is forward biased, and the emitter sends electrons into the base. There they'd like to recombine with holes, but the base is too thin: 99 % of them reach the other side before that happens, and the field of the collector junction pulls them over.

So the base–emitter voltage controls the stream by the diode law, but the stream leaves through the *collector*:

$$\boxed{\;I_C = I_S\,e^{V_{BE}/V_T}\;},\qquad I_B = \frac{I_C}\beta,\qquad I_E = I_C+I_B .$$

The current gain $\beta$ is typically 100 to 300. The **pnp** transistor is the same with all the signs reversed.

**Three regions:**

| | base–emitter | base–collector | use |
|---|---|---|---|
| **off** | off | off | open switch |
| **active** | on (0.7 V) | off | amplifier: $I_C = \beta I_B$ |
| **saturated** | on | on | closed switch: $V_{CE}\approx0.2$ V |

:::widget schematic LED with a transistor switch
:::

## 8.2 The transistor as a switch

A microcontroller output gives 3.3 V and at most a few mA. A motor needs 500 mA at 12 V. A transistor in between does it. For a reliable switch it must be *saturated*. So give it much more base current than necessary. Rule: $I_B = I_C/10$.

$$R_B = \frac{V_{in}-0.7}{I_C/10}.$$

The power in the switch is only $V_{CE,sat}\cdot I_C$. A half-open switch, on the other hand, burns: $6\ \text V\cdot0.25\ \text A = 1.5$ W.

:::quiz single
A transistor (β = 100) switches a lamp of 100 mA at 12 V. The base gets 0.5 mA. What happens?
- [ ] The lamp lights at full brightness
- [x] The lamp lights dimly, and the transistor gets hot
- [ ] Nothing at all
- [ ] The base–emitter junction breaks down
> At most 100 · 0.5 mA = 50 mA flow. The transistor stays in the active region, and half the voltage remains at it.
:::

:::exercise Which region?
A circuit: supply VCC with RC at the collector, emitter at ground, base through RB at the voltage VB. Write `bjt(VB, RB, VCC, RC, beta)` that returns (region, IC, VCE) with the simple model: V_BE = 0.7 V, V_CE,sat = 0.2 V.

```python starter
def bjt(VB, RB, VCC, RC, beta):
    IB = (VB - 0.7) / RB
    IC = beta * IB
    return "active", IC, VCC - IC * RC
```

```python solution
def bjt(VB, RB, VCC, RC, beta):
    if VB <= 0.7:
        return "off", 0.0, VCC
    IC = beta * (VB - 0.7) / RB
    VCE = VCC - IC * RC
    if VCE < 0.2:
        return "saturated", (VCC - 0.2) / RC, 0.2
    return "active", IC, VCE
```

```python tests
r = bjt(0.4, 10e3, 5, 1000, 100)
check(r[0] == "off" and r[2] == 5, "below 0.7 V nothing flows")
r = bjt(1.7, 100e3, 10, 5000, 100)
check(r[0] == "active", "active"); check_close(r[1:], (1e-3, 5.0), "1 mA, 5 V", tol=1e-9)
r = bjt(3.3, 1000, 12, 120, 100)
check(r[0] == "saturated", "a good switch"); check_close(r[1], 11.8 / 120, "only the resistor limits the current")
from tinyspice import Circuit
s = Circuit("VB a 0 1.7\nRB a b 100k\nVC c 0 10\nRC c k 5k\nQ1 k b 0 QN\n.model QN NPN(bf=100 is=1e-14)").op()
check_close(bjt(1.7, 100e3, 10, 5000, 100)[2], s["k"], "the simulator with the full model says nearly the same", tol=0.5)
```

**Line by line.** Assume "active", calculate, and check. If the result violates the assumption, it was a different region. A collector–emitter voltage of −20 V, as the starter would give, is impossible: a transistor isn't a source.
:::

## 8.3 Biasing

An amplifier should rest in the middle of the active region. The bad way: a resistor from the supply to the base, $I_C = \beta I_B$. But $\beta$ varies by a factor of three from piece to piece, and rises by 0.5 % per degree. In one circuit it would work, in the next one not.

**The good way**: a voltage divider holds the base, and an emitter resistor measures the current:

$$V_E = V_B-0.7\ \text V,\qquad I_C\approx I_E = \frac{V_E}{R_E} .$$

$\beta$ has disappeared. If the transistor wants to carry more, $V_E$ rises, $V_{BE}$ falls and brakes it: **feedback** (Module 14). Rules of thumb: $V_E\approx1$ V or more; the current in the divider about ten times the base current.

This is a central idea of the whole field: *design so that badly known parameters drop out*.

## 8.4 Small signals

Around the operating point the exponential curve is a straight line with the slope

$$\boxed{\;g_m = \frac{\partial I_C}{\partial V_{BE}} = \frac{I_C}{V_T}\;}\qquad(1\ \text{mA}\to39\ \text{mS}).$$

The **transconductance** depends only on the current: not on size, material or manufacturer. The model for small signals: between base and emitter the resistor $r_\pi = \beta/g_m$; from collector to emitter the source $g_mv_{be}$, and parallel to it $r_o = V_A/I_C$ (Early effect: the collector voltage makes the base a little thinner).

With a collector resistor, the voltage gain is $A = -g_mR_C = -\dfrac{I_CR_C}{V_T}$. With 5 V at the resistor: −193. With an emitter resistor (not bridged by a capacitor) it's only

$$A\approx-\frac{R_C}{R_E+1/g_m},$$

but it doesn't depend on the transistor, and the distortion is far smaller.

:::widget schematic Transistor amplifier
:::

:::exercise Design a stage
Write `design(VCC, IC, gain)` for the circuit with a divider and an emitter resistor RE without a capacitor. Requirements: V_E = 1.0 V; the collector rests in the middle between VCC and V_E; the gain with an emitter resistor split into RE1 (not bridged) and RE2 (bridged by a capacitor) is −gain. Take the current of the divider as 10·IC/100. Return a dict with RC, RE1, RE2, R1 (top), R2 (bottom). V_BE = 0.65 V, V_T = 25.85 mV; neglect the base current.

```python starter
def design(VCC, IC, gain):
    RC = VCC / 2 / IC
    RE = 1.0 / IC
    return {"RC": RC, "RE1": RC / gain, "RE2": RE, "R1": 10e3, "R2": 10e3}
```

```python solution
def design(VCC, IC, gain):
    RC = (VCC - 1.0) / 2 / IC
    RE1 = RC / gain - 0.02585 / IC
    RE2 = 1.0 / IC - RE1
    Idiv = IC / 10
    R2 = 1.65 / Idiv
    return {"RC": RC, "RE1": RE1, "RE2": RE2, "R1": (VCC - 1.65) / Idiv, "R2": R2}
```

```python tests
from tinyspice import Circuit
d = design(12, 1e-3, 20)
check_close([d["RC"], d["RE1"], d["RE1"] + d["RE2"]], [5500, 249.15, 1000], "the resistors", tol=0.5)
def build(d, bf):
    return Circuit(f"VC c 0 12\nVS s 0 ac 1\nC1 s b 100u\nR1 c b {d['R1']}\nR2 b 0 {d['R2']}\nQ1 k b e QN\nRC c k {d['RC']}\nRE1 e f {d['RE1']}\nRE2 f 0 {d['RE2']}\nC2 f 0 10m\n.model QN NPN(bf={bf} is=1e-14)")
for bf in (100, 300):
    c = build(d, bf)
    check_close(c.op()["k"], 6.5, f"operating point with β = {bf}", tol=0.9)
    check_close(abs(c.ac([1000])["k"][0]), 20, f"gain with β = {bf}", tol=1.0)
```

**Line by line.** The bridged part of the emitter resistor sets the DC current but doesn't cost gain. $1/g_m = V_T/I_C = 26\ \Omega$ acts like an additional emitter resistor. The tests build the circuit with two very different transistors, and both fit: that was the aim.
:::

:::quiz multi
Which statements are correct?
- [x] The transconductance of a bipolar transistor depends only on current and temperature
- [ ] A good design relies on β = 200
- [x] In saturation the collector current is smaller than β times the base current
- [x] The emitter follower has a gain near 1, but it lowers the output resistance
> Data sheets often guarantee only a minimum for β.
:::

## Challenge questions

1. **Follower.** The signal enters at the base and leaves at the emitter. Voltage gain about 1. What's it good for?

:::answer Answer
It changes resistances. Looking into the base one sees $r_\pi+(\beta+1)R_E$, about β times the load. Looking into the emitter: $1/g_m+R_{source}/\beta$, i.e. the source resistance divided by β. Thus a weak source can drive a heavy load. Two in a row (*Darlington*) reach β². The end stages of all audio amplifiers are followers.
:::

2. **Thermal runaway.** Why do power transistors die suddenly?

:::answer Answer
At constant $V_{BE}$ the current rises with temperature by about 8 % per degree (−2 mV/°C against 26 mV per factor e). More current, more heat, more current. If the cooling can't keep up, it runs away. Hence emitter resistors and thermal coupling of the bias to the transistor. MOSFETs in saturation at high current behave the other way round, and are therefore easier to connect in parallel.
:::

## Plan your project: motor and microphone

**Part A.** A microcontroller output (3.3 V, source resistance 50 Ω, at most 20 mA) should switch a small motor: 12 V, 150 mA, 30 mH. Calculate RB, check that the transistor saturates even at β = 80, and that no spike arises.

**Part B.** Amplify a microphone (2 mV peak, 600 Ω) by 100 with one stage at 9 V. Prove by simulation of 50 random transistors and resistors that the operating point is always in the active region.

**Milestones.** A: V_CE below 0.4 V. B: gain within ±15 % for all.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinyspice import Circuit

RB = (3.3 - 0.8) / (0.15 / 10)
print(f"A: base resistor about {RB:.0f} ohm; at 50 ohm source resistance use 120")
c = Circuit("""
VCC bat 0 12
RM bat x 80
LM x k 30m
DF k bat DX
VG g 0 pulse(0 3.3 0.2m 1u 1u 3m 10m)
RS g h 50
RB h b 120
Q1 k b 0 QN
.model QN NPN(bf=80 is=1e-13)
.model DX D(is=1e-9 n=1.6)
""")
r = c.tran(5e-3, 2e-6)
k = np.argmin(np.abs(r.t - 3.0e-3))
print(f"   on: V_CE = {r['k'][k]:.2f} V at {1000 * r.i('Q1')[k]:.0f} mA, base current {1000 * (r['g'] - r['h'])[k] / 50:.1f} mA; highest voltage when switching off: {r['k'].max():.1f} V")

rng = np.random.default_rng(3)
VCC, IC, gain = 9.0, 0.5e-3, 100 * 1.15                    # reserve: the microphone's own resistance costs some signal
RC = 3.6 / IC
RE1 = RC / gain - 0.02585 / IC
RE2 = 1.0 / IC - RE1
R2 = 1.62 / 50e-6
R1 = (VCC - 1.62) / 50e-6
print(f"B: RC = {RC:.0f}, RE1 = {RE1:.1f}, RE2 = {RE2:.0f}, R1 = {R1 / 1000:.0f}k, R2 = {R2 / 1000:.1f}k")
gains, rest = [], []
for _ in range(50):
    x = lambda v: v * (1 + rng.uniform(-0.01, 0.01))
    c = Circuit(f"""
    VCC c 0 {VCC}
    VS s 0 ac 1
    RS s m 600
    C1 m b 10u
    R1 c b {x(R1)}
    R2 b 0 {x(R2)}
    Q1 k b e QN
    RC c k {x(RC)}
    RE1 e f {x(RE1)}
    RE2 f 0 {x(RE2)}
    C2 f 0 470u
    .model QN NPN(bf={rng.uniform(120, 400)} is={10 ** rng.uniform(-14.5, -13.5)} vaf=80)
    """)
    op = c.op()
    rest.append(op["k"] - op["e"])
    gains.append(abs(c.ac([1000])["k"][0]))
print(f"   50 random circuits: V_CE {min(rest):.2f} … {max(rest):.2f} V, gain {min(gains):.0f} … {max(gains):.0f}")
```

**Part A.** The base current is a tenth of the collector current. The diode `DF` catches the current of the coil (Module 4): the voltage at switching off rises only to 13 V instead of hundreds.

**Part B, `gain`** is chosen larger, because the input resistance of the stage (some 20 kΩ) forms a divider with the microphone.

**The random circuits** vary the resistors by 1 %, β by more than a factor of three, and $I_S$ by a factor of ten. That's a *Monte Carlo simulation*, and it answers the question that counts in production: does it work for *all* pieces?

**Reading the results.** The operating point moves by some tenths of a volt, the gain by some per cent. Without the emitter resistor the same variation of β would have driven half of the circuits into saturation.
:::
