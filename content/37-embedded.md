---
title: "Sensors, Microcontrollers and a Complete Device"
part: Part VI · Systems
focus: ★★★ Capstone
time: 8 h
summary: Bringing it all together. Sensors for light, temperature, force and motion; buses that connect chips with two or three wires; registers, interrupts and timers, the border between software and hardware; control loops; how to live for years on a coin cell; and the plan with which to approach any circuit. Project - a thermostat from the sensor to the heater, everything simulated together.
---

A device senses something, thinks, and acts. You now have all the pieces: analog circuits for the first, digital ones for the second, power electronics for the third. This module joins them.

## 37.1 Sensing

| Quantity | Sensor | Signal | Circuit |
|---|---|---|---|
| temperature | NTC, diode, platinum | resistance, 2 mV/K | divider, bridge |
| light | photodiode | pA–mA | transimpedance amplifier |
| force, pressure | strain gauge | mV | bridge + instrumentation amplifier |
| motion | MEMS (a mass on silicon springs) | fF | capacitance to voltage |
| magnetic field | Hall element, TMR | mV | differential amplifier |
| sound | MEMS microphone | capacitance | built in |

The chain is always: sensor → amplifier → filter → converter → calibration in software. Think *backwards*: which resolution do I need → how many bits → how much noise is allowed → which gain.

## 37.2 Talking

| Bus | Wires | Speed | For |
|---|---|---|---|
| **UART** | 2 | 0.1–1 Mbit/s | debugging, modules |
| **SPI** | 3 + 1 per device | 10–100 Mbit/s | memories, converters, displays |
| **I²C** | 2 for all | 0.1–1 Mbit/s | many slow sensors |
| **CAN** | 1 pair | 1–8 Mbit/s | cars: robust, with priorities |
| **USB** | 1 pair | up to Gbit/s | the outside world |

**I²C**: both lines are *open drain*: devices can only pull down, a resistor pulls up. So nobody can destroy anybody, and the lines are an AND of all. Start (data falls while the clock is high), 7 address bits, read/write, acknowledge by the receiver, data. Rise time: $R\cdot C_{bus}$ limits the speed.

:::quiz single
On an I²C bus everything stays at 0 V. What's the most likely cause?
- [x] The pull-up resistors are missing (or a device holds the line down)
- [ ] The address is wrong
- [ ] The clock is too fast
- [ ] Two devices have the same address
> With wrong addresses only the acknowledge would be missing; the lines would still move.
:::

:::exercise SPI, bit by bit
SPI in mode 0: the master puts out a bit on MOSI (highest first) while the clock is low; at the rising edge *both* sides sample. Master and slave are two shift registers in a ring. Write `transfer(m, s)`: after 8 clocks return (byte received by the master, byte received by the slave), and the list of the MOSI bits. Do it with shift registers, not by swapping.

```python starter
def transfer(m, s):
    mosi = []
    for _ in range(8):
        mosi.append(m & 1)
        m >>= 1
    return s, m, mosi
```

```python solution
def transfer(m, s):
    mosi = []
    for _ in range(8):
        a, b = m >> 7 & 1, s >> 7 & 1
        mosi.append(a)
        m = (m << 1 & 0xFF) | b
        s = (s << 1 & 0xFF) | a
    return m, s, mosi
```

```python tests
r = transfer(0xA5, 0x3C)
check(r[0] == 0x3C and r[1] == 0xA5, "the contents have been exchanged")
check(r[2] == [1, 0, 1, 0, 0, 1, 0, 1], "highest bit first")
check(all(transfer(a, 255 - a)[:2] == (255 - a, a) for a in range(256)), "all bytes")
```

**Line by line.** SPI *always* exchanges: whoever wants to read must send something, and whoever sends gets something back. In hardware each side is a shift register of 8 flip-flops. That's the reason for its speed and simplicity.
:::

## 37.3 Software meets hardware

A microcontroller: processor (Module 25), flash, SRAM, and **peripherals** on a common bus. Each one has **registers** at fixed addresses. `*(volatile uint32_t*)0x40020014 = 1` switches on an LED. `volatile` tells the compiler not to optimise this away.

- **Interrupt**: an event interrupts the program, a short function runs, then it goes on. Rules: keep it short; protect shared data; never wait inside.
- **Timer**: counts clocks: exact times, and **PWM** (a pulse with variable duty cycle) for motors, light and converters.
- **DMA**: copies data without the processor.
- **Watchdog**: restarts the device if the software hangs.

**Real time** doesn't mean fast, but *punctual*. With periodic tasks and priorities by rate, everything is guaranteed punctual if the utilisation stays below $n(2^{1/n}-1)$ (→ 69 %).

## 37.4 Control

The loop of Module 14 in software: **PID**.

$$u = K_pe+K_i\int e\,dt+K_d\frac{de}{dt} .$$

Details that decide: limit the integral when the output is at its limit (**anti-windup**), otherwise it overshoots for a long time; take the derivative of the *measured value*, not of the error (no kick when the target changes); a constant sampling time.

:::exercise Anti-windup
Write a class `PI(kp, ki, dt, lo, hi)` with `step(error)`: returns the output limited to [lo, hi]. The integral may only change if the output isn't at its limit, or if the change leads away from the limit.

```python starter
class PI:
    def __init__(self, kp, ki, dt, lo, hi):
        self.kp, self.ki, self.dt, self.lo, self.hi, self.i = kp, ki, dt, lo, hi, 0.0
    def step(self, e):
        self.i += self.ki * e * self.dt
        return min(max(self.kp * e + self.i, self.lo), self.hi)
```

```python solution
class PI:
    def __init__(self, kp, ki, dt, lo, hi):
        self.kp, self.ki, self.dt, self.lo, self.hi, self.i = kp, ki, dt, lo, hi, 0.0
    def step(self, e):
        new = self.i + self.ki * e * self.dt
        u = self.kp * e + new
        if self.lo <= u <= self.hi or (u > self.hi and e < 0) or (u < self.lo and e > 0):
            self.i = new
        return min(max(self.kp * e + self.i, self.lo), self.hi)
```

```python tests
def heat(c, target=60.0, n=6000):
    T, top = 20.0, 0.0
    for _ in range(n):
        T += (c.step(target - T) * 50 - (T - 20)) / 100 * 0.5      # at full power 50 degrees warmer in the end
        top = max(top, T)
    return T, top
T, top = heat(PI(0.1, 0.002, 0.5, 0, 1))
check_close(T, 60.0, "the target is reached exactly", tol=0.05)
check(top < 62.5, f"overshoot small: {top:.1f} °C")
class Naive(PI):
    def step(self, e):
        self.i += self.ki * e * self.dt
        return min(max(self.kp * e + self.i, self.lo), self.hi)
check(heat(Naive(0.1, 0.002, 0.5, 0, 1))[1] > top + 1, "without the limit it overshoots more")
```

**Line by line.** While the heater already runs at full power, a growing integral changes nothing: it only collects debts that must be paid back later as overshoot. The condition "leads away from the limit" is needed so that it can get out again.
:::

## 37.5 Years on a coin cell

A CR2032 has 220 mAh. For two years that's 12.5 µA on average. The recipe: **sleep**. Wake up every minute for 5 ms at 8 mA: 0.67 µA on average; plus sleep current 1–2 µA. So it's *not* the active current that matters, but what flows while sleeping: the pull-up resistors, the regulator, a sensor that somebody forgot to switch off, the self-discharge.

:::quiz multi
Which statements are correct?
- [x] With battery devices the sleep current often determines the lifetime
- [x] I²C needs pull-up resistors
- [ ] An interrupt routine should wait until the sensor has finished
- [x] Registers of peripherals must be accessed as `volatile`
> While it waits, nothing else runs.
:::

## 37.6 How to approach any circuit

You now know all the building blocks. The last two parts of the course walk through a computer, a graphics chip and a phone with them. For that you need the method. For **reading** an unknown circuit:

1. Find supply, ground, inputs, outputs.
2. Divide into blocks: what's a mirror, a differential pair, a filter, a register?
3. DC first: voltages and currents at rest.
4. Then the signal: gain, frequencies, times.
5. Ask of each part: *what happens without it?*

For **designing**:

1. Write the specification with numbers. 2. Look at what others have done. 3. Block diagram with a budget (gain, noise, time, power). 4. Calculate each block by hand. 5. Simulate; if hand and computer disagree, find out why. 6. Vary: temperature, tolerances, worst cases. 7. Layout with parasitics, simulate again. 8. Let somebody else check. 9. Build, measure, compare. 10. Write down what you've learned.

No course makes you able to build *everything*: a modern processor is the work of a thousand people over years. But you now know every floor of the building, and can walk into any room and understand what's being done there.

## Challenge questions

1. **Where's the mistake?** A temperature logger shows values that are 3 °C too high as soon as the radio transmits. Name three possible causes and a test for each.

:::answer Answer
(1) Self-heating: the radio warms the board. Test: does the error come slowly (minutes) and fade slowly? (2) The supply sags while transmitting, and the converter uses it as its reference. Test: measure the reference; or a ratiometric connection (sensor divider and converter from the same voltage). (3) The radio signal is rectified in the sensor amplifier (its junctions are nonlinear). Test: does the error change if you touch or shield the sensor's cable? A small capacitor at the input helps. *Change one thing at a time.*
:::

2. **FPGA, microcontroller or own chip?** Choose: (a) a coffee machine, 100 000 pieces; (b) a radar signal processor, 50 pieces, 10 billion operations/s; (c) a hearing aid, a million pieces, 1 mW.

:::answer Answer
(a) Microcontroller for under one dollar: slow, simple, changeable. (b) FPGA: enormous parallelism, no mask costs. (c) Own chip: only there do 1 mW and the size fit, and a million pieces pay for the development. The questions are always the same: number of pieces, speed, power, how probable are changes, how much time is there?
:::

## Plan your project: a complete thermostat

A heater for a small incubator: NTC sensor → divider → 12-bit ADC → microcontroller with PI controller → PWM → MOSFET → heater → box → back to the sensor. Simulate all of it together: circuit parts with *tinyspice*, the controller in *Verilog*, the box as a thermal model. Target 37.0 °C, room 20 °C, the lid is opened after a while.

**What to build.** (1) The sensor with its divider and its error in counts per degree. (2) The controller as hardware in fixed point. (3) The output stage: check temperature and voltage at the MOSFET. (4) The closed loop.

**Milestones.** ±0.2 °C in the steady state, and recovery after opening the lid.

:::answer Full solution with line-by-line explanation
```python
import math
import numpy as np
from tinyspice import Circuit, plot
from tinyverilog import Simulator

# ------------------------------------------------ 1. sensor: NTC 10k (B = 3950) above, 5.1k below, 12 bits, 3.3 V
ntc = lambda T: 10e3 * math.exp(3950 * (1 / (T + 273.15) - 1 / 298.15))
adc = lambda T: round(4095 * 5.1e3 / (5.1e3 + ntc(T)))
target = adc(37.0)
print(f"37.0 °C = {target} counts, {adc(37.5) - adc(36.5)} counts per degree -> resolution {1 / (adc(37.5) - adc(36.5)):.3f} °C")

# ------------------------------------------------ 2. output stage: 12 V, heater 14.4 ohm (10 W), logic-level MOSFET, 1 kHz PWM
c = Circuit("""
VS bat 0 12
RH bat d 14.4
M1 d g 0 0 NM w=1 l=1u
VG u 0 pulse(0 3.3 10u 50n 50n 0.5m 1m)
RG u g 100
RP g 0 10k
CG g 0 1n
.model NM NMOS(vto=1.4 kp=20u lambda=0.01)
""")
r = c.tran(1.5e-3, 1e-6)
i = (r["bat"] - r["d"]) / 14.4
on = (r.t > 0.2e-3) & (r.t < 0.4e-3)
p = r["d"] * i
print(f"heater current {i[on].mean():.2f} A, voltage at the MOSFET {1000 * r['d'][on].mean():.0f} mV, its mean power {1000 * np.mean(p[r.t < 1e-3]):.0f} mW: no heat sink needed")

# ------------------------------------------------ 3. PI controller in hardware, fixed point with 8 fractional bits
CTRL = """
module pi(input clk, input rst_n, input tick, input [11:0] meas, input [11:0] goal, output reg [7:0] duty);
  // duty = Kp*e + integral;  Kp = 1.25 per count, Ki = 0.016 per count and tick (one tick per second)
  wire signed [12:0] e = $signed({1'b0, goal}) - $signed({1'b0, meas});
  reg  signed [19:0] integ;
  wire signed [19:0] ex = e;                                  // sign-extended
  wire signed [19:0] inew = integ + (ex <<< 2);
  wire signed [19:0] u = (ex <<< 8) + (ex <<< 6) + inew;
  wire over = (u > 20'sd65280), under = (u < 0);
  always @(posedge clk)
    if (!rst_n) begin integ <= 0; duty <= 0; end
    else if (tick) begin
      if (!(over && e > 0) && !(under && e < 0)) integ <= inew;     // anti-windup
      duty <= over ? 8'd255 : under ? 8'd0 : u[15:8];
    end
endmodule"""
ctl = Simulator(CTRL, trace=False)
ctl["goal"], ctl["tick"], ctl["rst_n"], ctl["meas"] = target, 1, 0, 0
ctl.clock("clk", 2)
ctl["rst_n"] = 1

# ------------------------------------------------ 4. the box: heater plate and air as two heat stores, the sensor is slow
rng = np.random.default_rng(0)
plate = air = sensor = 20.0
log = []
for s in range(3600):
    lid = 6.0 if 2000 <= s < 2060 else 1.0                  # the lid is open for a minute
    ctl["meas"] = max(0, min(4095, adc(sensor) + int(round(rng.normal(0, 1)))))
    ctl.clock("clk")
    P = 10.0 * ctl["duty"] / 256
    for _ in range(4):                                      # 0.25 s per step
        q1, q2 = 0.5 * (plate - air), 0.15 * lid * (air - 20)
        plate += (P - q1) / 40 * 0.25
        air += (q1 - q2) / 25 * 0.25
        sensor += (air - sensor) / 8 * 0.25
    log.append((air, ctl["duty"]))
T, D = np.array(log).T
reached = np.flatnonzero(np.abs(T - 37) < 0.3)[0]
print(f"37 °C reached after {reached} s, highest value {T[:2000].max():.2f} °C, steady state {T[1200:2000].mean():.2f} ± {T[1200:2000].std():.3f} °C at {100 * D[1200:2000].mean() / 256:.0f} % power")
back = 2060 + np.flatnonzero(np.abs(T[2060:] - 37) > 0.2)[-1]
print(f"lid open: down to {T[2000:2200].min():.1f} °C, back within 0.2 °C after {back - 2060} s")
plot(np.arange(3600)[::10], T[::10], title="air temperature over seconds")
```

**The sensor** isn't linear. Since the target is converted into counts *too*, this doesn't matter: the controller compares counts with counts, and the resolution near 37 °C is good.

**The output stage**: a MOSFET with a low threshold, directly driven by 3.3 V. `RG` limits the current from the pin, `RP` keeps the gate at 0 while the controller starts (otherwise the heater could be on!).

**The controller in Verilog** multiplies by shifting: 256 + 64 = 1.25·256. The clock would be much faster; `tick` comes once a second. It would run through the VLSI House and become a chip of some hundred gates.

**The box** has two heat stores and a slow sensor: three poles. That's why the gain can't be chosen as high as you like (Module 14).

**Reading the results.** The temperature is reached with a small overshoot and then held to a few hundredths of a degree, although the ADC has noise, and although nobody has measured the box exactly: feedback pays the bill. After the lid has been opened, it recovers by itself. Sensor, amplifier, converter, logic, power stage and control in one simulation: that's what's called a *system*. You built every part of it.
:::
