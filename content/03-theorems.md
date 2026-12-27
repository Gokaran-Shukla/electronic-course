---
title: "Thinking in Equivalents: Thévenin, Superposition, Controlled Sources"
part: Part I · Circuits
focus: ★★★ Essential
time: 5 h
summary: However complicated a circuit is, seen from two terminals it looks like one source and one resistor. Superposition; Thévenin and Norton, with three ways to find them; loading and matching; controlled sources, the model behind all amplifiers; input and output resistance. Project - find the equivalent of an unknown black box by measuring.
---

The matrix solves every circuit, but it explains nothing. Engineers think in *equivalents*: they replace whole parts of a circuit by something simple. This module gives you the tools.

## 3.1 Superposition

A circuit of resistors and sources is **linear**: the matrix equation $A\mathbf x = \mathbf z$ is. So the effect of several sources is the sum of the effects of the single ones. Switch off all but one, calculate, add up.

*Switching off* means: a voltage source becomes a wire (0 V), a current source becomes a gap (0 A).

**Example.** Two sources $U_1,U_2$ through $R_1,R_2$ to one point, and $R_3$ from there to ground. With equal resistors, each one alone gives $U/3$. Together: $(U_1+U_2)/3$. The circuit *adds*.

Power isn't linear ($U^2$): powers mustn't be superposed.

## 3.2 Thévenin and Norton

**Theorem.** Seen from two terminals, any circuit of resistors and sources behaves like a single voltage source $U_{th}$ in series with a resistor $R_{th}$ (Thévenin), or like a current source $I_N$ parallel to the same resistor (Norton), with

$$\boxed{\;U_{th} = \text{voltage without load},\qquad I_N = \text{short-circuit current},\qquad R_{th} = \frac{U_{th}}{I_N}\;}$$

*Why?* Because of linearity the voltage at the terminals is a linear function of the current drawn there: $U = U_{th}-R_{th}I$. A straight line needs two numbers.

**Three ways to $R_{th}$:** (1) open voltage divided by short-circuit current; (2) switch off all independent sources and calculate the resistance looking in; (3) connect a test source and calculate $\Delta U/\Delta I$. The third works always, with controlled sources too.

**The divider once more:** $U_{th} = U\frac{R_2}{R_1+R_2}$, $R_{th} = R_1\|R_2$. Now the load is trivial: a second divider of $R_{th}$ and $R_L$.

:::exercise Two points of a line
Write `thevenin(measure)`: `measure(I)` returns the voltage at the terminals of an unknown box while the current I is drawn from it. Use two measurements. Return (Uth, Rth).

```python starter
def thevenin(measure):
    U = measure(0)
    return U, U
```

```python solution
def thevenin(measure):
    U0 = measure(0.0)
    I = 1e-3
    return U0, (U0 - measure(I)) / I
```

```python tests
from tinyspice import Circuit
check_close(thevenin(lambda I: 5 - 50 * I), (5, 50), "a source of 5 V with 50 Ω")
def box(I):
    return Circuit(f"V1 a 0 12\nR1 a b 3k\nR2 b 0 6k\nR3 b c 1k\nIL c 0 {I}").op()["c"]
check_close(thevenin(box), (8, 3000), "8 V, and 3k || 6k + 1k", tol=1e-3)
def amp(I):
    return Circuit(f"V1 a 0 1\nR1 a b 1k\nR2 b c 9k\nE1 d 0 0 b 100k\nR3 d c 100\nIL c 0 {I}").op()["c"]
U, R = thevenin(amp)
check(abs(U + 9) < 1e-2 and 0 < R < 0.02, "with an amplifier inside: tiny output resistance")
```

**Line by line.** The voltage falls linearly with the current drawn; the slope is $-R_{th}$. The box doesn't have to be opened. The last test shows feedback at work: 100 Ω inside, but only some hundredths of an ohm are seen from outside (Module 14).
:::

## 3.3 Loading and matching

Connect a load $R_L$ to a source with $U_{th},R_{th}$:

- **Voltage arrives** if $R_L\gg R_{th}$. For signals from stage to stage one wants this: *low output resistance, high input resistance*.
- **The most power arrives** if $R_L = R_{th}$. From $P = U_{th}^2\frac{R_L}{(R_{th}+R_L)^2}$ and $dP/dR_L = 0$. This **matching** is used where power is scarce (antennas, Module 36) or where reflections do harm (Module 35). But only 50 % efficiency: one doesn't run a power plant like that.

:::quiz single
A sensor supplies 100 mV and has an internal resistance of 10 kΩ. Which input resistance should the amplifier have?
- [ ] 100 Ω, so that much current flows
- [ ] exactly 10 kΩ
- [x] 1 MΩ or more
- [ ] It doesn't matter
> Only then nearly all of the 100 mV arrives. At 10 kΩ half is lost.
:::

## 3.4 Controlled sources

A **controlled source** gives a voltage or a current that depends on another voltage or current in the circuit. There are four:

| | controlled by a voltage | controlled by a current |
|---|---|---|
| gives a voltage | $\mu\,v$ (SPICE: E) | $r\,i$ (H) |
| gives a current | $g_m\,v$ (G) | $\beta\,i$ (F) |

They're no parts that one can buy. They're *models*: a transistor for small signals is a voltage-controlled current source with a few resistors around it. The energy comes from the power supply, not from the control.

**Example.** A current source $g_mv_{in}$ into the resistor $R_D$: $v_{out} = -g_mR_Dv_{in}$. That's an amplifier. With $g_m = 5$ mS and $R_D = 2$ kΩ the gain is −10.

:::exercise Gain, input and output resistance
An amplifier model: input resistance Rin; the voltage v at it controls a current gm·v that is drawn from the output node to ground; at the output lies Ro to ground. The signal source has the resistance Rs, the load is RL. Write `gain(Rs, Rin, gm, Ro, RL)` = v(out)/v(source).

```python starter
def gain(Rs, Rin, gm, Ro, RL):
    return -gm * RL
```

```python solution
def gain(Rs, Rin, gm, Ro, RL):
    arrives = Rin / (Rs + Rin)
    out = Ro * RL / (Ro + RL)
    return -arrives * gm * out
```

```python tests
from tinyspice import Circuit
check_close(gain(0, 1e9, 5e-3, 2000, 1e12), -10, "without any loss", tol=1e-5)
check_close(gain(1000, 1000, 5e-3, 2000, 2000), -2.5, "half lost at the input, half at the output")
c = Circuit("V1 s 0 1\nRs s a 2k\nRin a 0 8k\nG1 out 0 a 0 4m\nRo out 0 10k\nRL out 0 5k")
check_close(gain(2000, 8000, 4e-3, 10e3, 5e3), c.op()["out"], "as in the simulator", tol=1e-6)
```

**Line by line.** Three factors: the divider at the input, the amplifier itself, the parallel circuit at the output. This picture (input resistance, controlled source, output resistance) describes *every* amplifier for small signals, whatever is inside.
:::

:::quiz multi
Which statements about Thévenin equivalents are correct?
- [x] The equivalent behaves like the original for every load
- [ ] It also shows the right power loss inside the original circuit
- [x] It exists only for linear circuits, or for small changes around an operating point
- [x] For a battery it's a good model: open-circuit voltage and internal resistance
> Without a load, no power is lost in the Thévenin equivalent, but in the real divider there is. The equivalence holds only for the outside.
:::

## Challenge questions

1. **A ladder for numbers.** An R-2R ladder: from the end, each step consists of a series resistor R and a resistor 2R that goes to a switch, either 0 V or $U$. Show that each switch counts twice as much as the one before it.

:::answer Answer
Look from any node towards the end of the ladder. At the end there are 2R (termination) parallel to 2R (switch) = R. Plus the series resistor R = 2R. So at each node one sees the same again: 2R. By Thévenin, each step halves the voltage of everything before it and adds half of its own switch: $U_k = \frac12(U_{k-1}+b_kU)$. The last switch has the weight 1/2, the one before it 1/4, and so on: $U_{out} = U\sum b_k2^{k-n-1}$. That's a digital-to-analog converter with only two resistor values (Module 18).
:::

2. **Is there more than linear?** For a lamp or a diode there's no Thévenin equivalent. What can one do instead?

:::answer Answer
Replace the *linear* rest of the circuit by its Thévenin equivalent, and then find the intersection of two curves: the straight line $U = U_{th}-R_{th}I$ (the *load line*) and the characteristic of the element. That's how one designs transistor circuits graphically (Modules 7 to 9). And for small changes around the operating point, any smooth characteristic is a straight line. There everything from this module holds again.
:::

## Plan your project: the black box

You get a box with four terminals: input and output. You may only apply voltages and measure. Find out its complete small-signal model: input resistance, output resistance, gain without load. The box is given as a function in the solution; write your measurements so that they'd also work in the laboratory.

**What to build.** (1) Measure the input resistance with a known series resistor. (2) The open-circuit gain. (3) The output resistance with a load. (4) A prediction for a new situation, and the check.

**Milestones.** The prediction agrees within 0.1 %.

:::answer Full solution with line-by-line explanation
```python
from tinyspice import Circuit

def box(Rs, RL, Us=0.01):
    """The laboratory: a source with series resistor Rs at the input, a load RL at the output. Gives the voltages (input, output)."""
    r = Circuit(f"""
    VS s 0 {Us}
    RS s in {Rs}
    R1 in 0 47k
    R2 in x 12k
    R3 x 0 3.3k
    G1 y 0 x 0 25m
    R4 y 0 4.7k
    R5 y out 680
    RL out 0 {RL}
    """).op()
    return r["in"], r["out"]

far, near = 1e12, 1e-3                                     # practically no load; practically no series resistor

test = 10e3
vin, _ = box(test, far)
Rin = test * vin / (0.01 - vin)                            # divider of the test resistor and Rin
vin, vout = box(near, far)
A = vout / vin                                             # gain without load
load = 5e3
_, loaded = box(near, load)
Rout = load * (vout - loaded) / loaded                     # divider of Rout and the load
print(f"model: Rin = {Rin / 1000:.3f} kΩ, gain = {A:.3f}, Rout = {Rout:.1f} Ω")

for Rs, RL in ((600, 8000), (50e3, 1000)):
    guess = 0.01 * Rin / (Rs + Rin) * A * RL / (Rout + RL)
    real = box(Rs, RL)[1]
    print(f"source {Rs:7.0f} Ω, load {RL:5.0f} Ω: predicted {1000 * guess:9.4f} mV, measured {1000 * real:9.4f} mV")
```

**Rin.** The known resistor and the unknown one form a divider. Measure the voltage in the middle, and solve for the unknown.

**Rout.** The same from the other side: how much does the output voltage fall under a known load?

**Reading the results.** Three numbers replace nine parts, and predict the behaviour in situations that you've never measured. That's how data sheets work, and how engineers think: *what does the next stage see?*
:::
