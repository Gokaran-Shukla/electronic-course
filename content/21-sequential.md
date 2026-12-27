---
title: "Flip-Flops, State Machines and Timing"
part: Part IV · Digital
focus: ★★★ Essential
time: 8 h
summary: A circuit that remembers. From two inverters in a ring to the latch and the flip-flop; why everything marches to one clock; setup, hold, and how fast the clock may be; state machines, the universal recipe for every control; metastability and the dangerous border between two clocks. Project - a traffic light and a vending machine from the state diagram to tested Verilog.
---

Combinational logic forgets everything at once. To count, to wait, to run a program, a circuit must have a *past*.

## 21.1 Remembering

**Two inverters in a ring.** If one is 0, the other is 1, and this state holds itself. There are two stable states: one bit. That's how the fast memories work (Module 23).

**Latch.** With a switch in the ring you can write: while the *enable* signal is 1, the output follows the input (transparent); at 0 it holds.

**Flip-flop** (D-FF). Two latches in series with opposite enable. The first is open while the clock is 0, the second while it's 1. So the output takes over the input **only at the rising edge**, and is deaf the rest of the time.

:::widget schematic Counter from flip-flops
:::

**Synchronous design**: *all* flip-flops hang on the *same* clock. Between them lies combinational logic. At each edge all take over their new values at the same time; then the signals run, glitch, calm down, and wait for the next edge. This discipline makes billions of transistors manageable. Break it only if you know exactly why.

## 21.2 How fast?

Three times of the flip-flop: $t_{cq}$ (clock to output), **setup** $t_{su}$ (the input must be stable before the edge), **hold** $t_h$ (and stay stable after it).

$$\boxed{\;T\geq t_{cq}+t_{logic,max}+t_{su}+t_{skew}\;}\qquad\boxed{\;t_{cq}+t_{logic,min}\geq t_h+t_{skew}\;}$$

- **Setup**: the *slowest* path determines the clock rate. If violated: lower the clock.
- **Hold**: the *fastest* path mustn't overtake. This doesn't depend on the clock rate! A chip with hold violations is scrap. Therefore delay cells are inserted.
- **Skew**: the clock arrives at different flip-flops at different times.

**Pipelining**: cut a long path with registers into $n$ pieces. Each result takes longer, but a new one comes with each clock. Like a conveyor belt.

:::exercise The fastest clock
Write `fmax(tcq, tsu, skew, paths)` (paths: list of logic delays in ps; return GHz), `hold_ok(tcq, th, skew, paths)`, and `pipeline(total, n, tcq, tsu)`: (clock rate in GHz, latency in ps) if logic of `total` ps is cut into n equal pieces.

```python starter
def fmax(tcq, tsu, skew, paths):
    return 1000 / max(paths)

def hold_ok(tcq, th, skew, paths):
    return tcq > th

def pipeline(total, n, tcq, tsu):
    return n * 1000 / total, total
```

```python solution
def fmax(tcq, tsu, skew, paths):
    return 1000 / (tcq + max(paths) + tsu + skew)

def hold_ok(tcq, th, skew, paths):
    return tcq + min(paths) >= th + skew

def pipeline(total, n, tcq, tsu):
    T = total / n + tcq + tsu
    return 1000 / T, n * T
```

```python tests
check_close(fmax(60, 40, 20, [300, 380, 90]), 2.0, "500 ps in total: 2 GHz")
check(not hold_ok(60, 50, 40, [10, 300]) and hold_ok(60, 50, 40, [40, 300]), "the shortest path counts")
f1, l1 = pipeline(1000, 1, 60, 40)
f5, l5 = pipeline(1000, 5, 60, 40)
check_close([f5 / f1, l5], [3.667, 1500], "five stages: not five times as fast, and the single result later", tol=1e-3)
```

**Line by line.** Each additional stage costs $t_{cq}+t_{su}$ again. So there's a best depth. Processors went up to 31 stages in 2004 and returned to 10–20, since deep pipelines suffer from wrong guesses (Module 25).
:::

:::quiz single
A finished chip fails at 1 GHz, but works at 800 MHz. Another one of a different design fails at every clock rate. What are the likely causes?
- [x] The first violates setup, the second hold
- [ ] The first violates hold, the second setup
- [ ] Both violate setup
- [ ] Both have too much leakage
> Only setup depends on the period.
:::

## 21.3 State machines

The recipe for every control, from the lift to the network card: a **finite state machine** (FSM).

1. List the **states**: what must the circuit remember?
2. Draw the transitions: in state S with input x → next state.
3. Outputs: from the state alone (**Moore**: calm) or also from the input (**Mealy**: a clock earlier, but glitches).
4. Encode: binary (few flip-flops) or **one-hot** (one per state, fast).
5. Hardware: a state register, plus combinational logic for next state and outputs.

In Verilog, always in this form:

```verilog
always @(posedge clk or negedge rst_n)
  if (!rst_n) state <= IDLE;
  else        state <= next;

always @* begin
  next = state;                 // default: stay. Forgetting this creates a latch!
  case (state)
    IDLE: if (start) next = RUN;
    RUN:  if (done)  next = IDLE;
    default: next = IDLE;       // from forbidden states back home
  endcase
end
```

:::exercise Recognise a pattern
Build a Moore machine that reports 1 as soon as the last bits were 1011 (overlaps count). Give the table `NEXT[state] = (next on 0, next on 1)` with the states 0 … 4 ("so many bits of the pattern are already right"), and write `detect(bits)`: the list of outputs after each bit.

```python starter
NEXT = {0: (0, 1), 1: (0, 2), 2: (0, 3), 3: (0, 4), 4: (0, 0)}

def detect(bits):
    s, out = 0, []
    for b in bits:
        s = NEXT[s][b]
        out.append(int(s == 4))
    return out
```

```python solution
NEXT = {0: (0, 1), 1: (2, 1), 2: (0, 3), 3: (2, 4), 4: (2, 1)}

def detect(bits):
    s, out = 0, []
    for b in bits:
        s = NEXT[s][b]
        out.append(int(s == 4))
    return out
```

```python tests
check(detect([1, 0, 1, 1]) == [0, 0, 0, 1], "found")
check(detect([1, 0, 1, 1, 0, 1, 1]) == [0, 0, 0, 1, 0, 0, 1], "with overlap")
import random
random.seed(1)
bits = [random.randint(0, 1) for _ in range(3000)]
want = [int(bits[max(0, k - 3):k + 1] == [1, 0, 1, 1]) for k in range(3000)]
check(detect(bits) == want, "3000 random bits")
```

**Line by line.** The art is in the *failures*: in state 3 (seen: 101) a 0 comes: 1010. The last two, 10, are a new beginning: state 2, not 0. The question is always: which is the longest end that is also a beginning of the pattern?
:::

## 21.4 Metastability

If the input changes *exactly* at the edge, the flip-flop may balance between 0 and 1, like a ball on the top of a hill. It decides some time, but nobody can say when. The probability that it's still undecided after the time $t$ falls exponentially:

$$MTBF = \frac{e^{t/\tau}}{T_w\,f_{clk}\,f_{data}} .$$

Within *one* clock domain correct timing excludes this. But each signal from outside (button, network) and each border between two clocks is in danger.

**Rule**: each asynchronous signal passes through **two flip-flops** in series (*synchroniser*). The first may waver; it has a whole clock to calm down. For several bits that belong together, never one synchroniser per bit (they could arrive in different cycles!), but Gray code, a handshake, or a FIFO with two clocks.

:::exercise How long does it hold?
Write `mtbf_years(slack_ps, tau_ps, Tw_ps, fclk, fdata, stages)`: `stages` flip-flops in series; the first has `slack_ps` to settle, and each additional one after the second another `slack_ps`. (With 1 flip-flop there's no settling time.)

```python starter
import math

def mtbf_years(slack_ps, tau_ps, Tw_ps, fclk, fdata, stages=2):
    t = slack_ps * stages
    s = math.exp(t / tau_ps) / (Tw_ps * fclk * fdata)
    return s / 3.156e7
```

```python solution
import math

def mtbf_years(slack_ps, tau_ps, Tw_ps, fclk, fdata, stages=2):
    t = slack_ps * (stages - 1)
    s = math.exp(t / tau_ps) / (Tw_ps * 1e-12 * fclk * fdata)
    return s / 3.156e7
```

```python tests
one = mtbf_years(900, 20, 20, 1e9, 1e8, 1) * 3.156e7
check(one < 1e-5, "without a synchroniser: two million times per second")
two = mtbf_years(900, 20, 20, 1e9, 1e8, 2)
check(1e5 < two < 1e6, "with two flip-flops at 1 GHz: hundreds of thousands of years")
check(mtbf_years(300, 20, 20, 3e9, 1e8, 2) < 0.1, "at 3 GHz two aren't enough")
check_close(mtbf_years(300, 20, 20, 3e9, 1e8, 3) / mtbf_years(300, 20, 20, 3e9, 1e8, 2), math.exp(15), "a third one helps: three million times longer", tol=1)
```

**Line by line.** The exponential function decides everything: 100 ps more at τ = 20 ps are a factor of 150. The danger never disappears completely. But at $10^5$ years per device, and a million devices sold, there are still ten failures per year: for cars and aeroplanes one takes three stages.
:::

:::quiz multi
Which statements are correct?
- [x] In a synchronous circuit glitches between clock edges do no harm
- [ ] A hold violation can be healed by a slower clock
- [x] Forgetting a default assignment in combinational Verilog creates an unwanted latch
- [x] A button must be synchronised, and debounced as well
> A mechanical button bounces for some milliseconds: one press looks like twenty.
:::

## Challenge questions

1. **Divide the clock by three**, with a duty cycle of exactly 50 %.

:::answer Answer
A counter 0,1,2 gives a signal with 1/3 or 2/3 duty cycle. Take the output "counter = 0" with a flip-flop on the rising edge, and the same delayed by half a period with a flip-flop on the *falling* edge. The OR of both is high for 1.5 of 3 periods. Such things belong into special, carefully checked clock circuits and not into normal logic.
:::

2. **Reset: synchronous or asynchronous?** What's the danger when an asynchronous reset is released?

:::answer Answer
Switching it on is harmless and works even without a clock. But if it's *released* near a clock edge, some flip-flops start one cycle earlier than others, or become metastable (the *recovery* time was violated), and the state machine wakes up in a forbidden state. Usual solution: asynchronous assertion, synchronous release: a reset synchroniser of two flip-flops, whose first input is constantly 1.
:::

## Plan your project: a vending machine

A machine sells a drink for 1.50. It accepts 0.50, 1.00 and 2.00 (one coin per clock), gives change in 0.50 coins, and has a "return" button. Write the state machine in Verilog with a test bench that compares it with a model for 2000 random actions.

**What to build.** (1) The state: the amount (in halves) and what's being paid out. (2) Verilog in the form of 21.3. (3) A self-checking test bench: a second, simple description of the same behaviour, and a check in each cycle that no money disappears.

**Milestones.** 2000 steps, no difference: money in = drinks + change + credit, always.

:::answer Full solution with line-by-line explanation
```python
from tinyverilog import simulate

SRC = """
module vending(input clk, input rst_n, input [2:0] coin, input ret, output reg drink, output reg change, output reg [3:0] credit);
  // coin: one-hot 0.50 / 1.00 / 2.00; credit in units of 0.50; change gives one 0.50 coin per clock
  localparam COLLECT = 2'd0, SERVE = 2'd1, PAY = 2'd2;
  reg [1:0] state, next;
  reg [3:0] sum;

  always @* begin                              // money that has just been put in
    sum = credit;
    if (state == COLLECT)
      case (coin)
        3'b001: sum = credit + 1;
        3'b010: sum = credit + 2;
        3'b100: sum = credit + 4;
        default: sum = credit;
      endcase
  end

  always @* begin
    next = state;
    case (state)
      COLLECT: if (sum >= 3) next = SERVE;
               else if (ret && sum != 0) next = PAY;
      SERVE:   next = (credit > 3) ? PAY : COLLECT;
      PAY:     if (credit <= 1) next = COLLECT;
      default: next = COLLECT;
    endcase
  end

  always @(posedge clk or negedge rst_n)
    if (!rst_n) begin state <= COLLECT; credit <= 0; drink <= 0; change <= 0; end
    else begin
      state  <= next;
      drink  <= (state == SERVE);
      change <= (state == PAY) && (credit != 0);
      case (state)
        COLLECT: credit <= sum;
        SERVE:   credit <= credit - 3;
        PAY:     if (credit != 0) credit <= credit - 1;
        default: credit <= 0;
      endcase
    end
endmodule

module tb;
  reg clk = 0, rst_n = 0, ret = 0; reg [2:0] coin = 0;
  wire drink, change; wire [3:0] credit;
  integer seed = 7, k, r, in = 0, drinks = 0, coins = 0, errors = 0, returns = 0;
  vending dut(clk, rst_n, coin, ret, drink, change, credit);
  always #5 clk = ~clk;
  initial begin
    #12 rst_n = 1;
    for (k = 0; k < 2000; k = k + 1) begin
      @(negedge clk);                          // change the inputs far away from the active edge
      r = $random(seed) & 15;
      coin = 0; ret = 0;
      if (dut.state == 0) begin                // the slot is open only while collecting
        if (r < 3) coin = 1; else if (r < 5) coin = 2; else if (r < 7) coin = 4;
        else if (r == 7) begin ret = 1; returns = returns + 1; end
      end
      in = in + (coin == 1) + 2 * (coin == 2) + 4 * (coin == 4);
      @(posedge clk); #1;
      drinks = drinks + drink; coins = coins + change;
      if (in != 3 * drinks + coins + credit + ((dut.state == 9) ? 1 : 0)) begin
        if (errors < 5) $display("step %0d: in %0d, drinks %0d, change %0d, credit %0d", k, in, drinks, coins, credit);
        errors = errors + 1;
      end
      if (credit > 6) begin $display("credit too large"); errors = errors + 1; end
    end
    $display("%0d drinks, %0d coins of change, %0d returns, %0d halves put in, errors: %0d", drinks, coins, returns, in, errors);
    $finish;
  end
endmodule
"""
print(simulate(SRC))
```

**Three states** are enough, because the amount is held in a counter (`credit`). A machine with one state for each amount would be possible, but larger. *State = control register + data registers.*

**`sum`** is the credit *including* the coin just inserted: so the decision falls in the same clock.

**Outputs from flip-flops** (`drink`, `change`): free of glitches. A glitch here would give away drinks.

**The test bench** sets the inputs at the *falling* edge and looks shortly after the rising one. So it never competes with the flip-flops.

**The invariant** "money in = 3·drinks + change + credit" is checked after *every* clock. One sentence that must always be true finds more mistakes than a hundred hand-written examples. Such sentences are called *assertions*, and they're the core of modern verification (Module 30).

**Reading the results.** Hundreds of drinks and coins, no error. Now insert a mistake on purpose, for example `credit <= 0` in SERVE, and see how quickly the test finds it. A test that has never failed hasn't been tested.
:::
