---
title: "Verilog and Test Benches"
part: Part IV · Digital
focus: ★★★ Essential
time: 8 h
summary: Chips are written, not drawn. A language in which everything happens at the same time; wires and registers; the one rule about = and <= that avoids most mistakes; parameters and generate; what can become hardware and what can't; test benches that check themselves; how a simulator thinks. Project - a UART, transmitter and receiver, tested against each other with wrong clocks.
---

A processor has billions of transistors, but its description has "only" some hundred thousand lines. They're written in Verilog, SystemVerilog or VHDL. This module teaches Verilog, enough for real designs.

Open the [Verilog Studio](../verilog.html) beside it: there you see the waveforms too.

## 24.1 Everything at once

```verilog
module half_adder(input a, input b, output s, output c);
  assign s = a ^ b;      // these two lines work at the same time,
  assign c = a & b;      // for ever, in any order
endmodule
```

It looks like a program, but it's a *circuit*. `assign` isn't an instruction that's executed once. It's a gate that's always there.

**Values**: `0`, `1`, `x` (unknown), `z` (not driven). **Vectors**: `[7:0]`. **Numbers**: `8'hFF`, `4'b1010`, `10'd512`: width, base, value. Always give the width.

**Operators**: as in C, plus: `{a, b}` join; `{4{a}}` repeat; `&v`, `|v`, `^v` reduce to one bit; `v[7:4]` part; `>>>` arithmetic shift (with `signed`).

**Instances**: `half_adder u1(.a(x), .b(y), .s(s1), .c(c1));` connect by name, not by position.

## 24.2 always, = and <=

```verilog
always @* begin                 // combinational: whenever any input changes
  y = a;                        // "=" blocking: one after the other
  if (s) y = b;
end

always @(posedge clk) begin     // flip-flops
  q1 <= d;                      // "<=" non-blocking: read all first, then write all
  q2 <= q1;                     // gets the OLD q1: a shift register
end
```

:::warn The rule
**In clocked blocks only `<=`. In combinational blocks only `=`. Never mix. Assign each signal in only one always block.** With `=` in the clocked block above, `q2` would get the new `q1`, and one flip-flop would be missing.
:::

`reg` doesn't mean register! It means only "gets its value in an always block". Whether a flip-flop arises depends on `posedge`.

**An unwanted latch** arises when a combinational block doesn't assign a value in some branch. Remedy: a default at the beginning (Module 21).

:::exercise A shift register, right
The module `delay3` should delay the input by three clocks. There's a mistake in it that you know now. Find it, and add the synchronous reset `rst`, which sets everything to 0. (Change the text of `SRC`.)

```python starter
SRC = """
module delay3(input clk, input rst, input d, output reg q);
  reg a, b;
  always @(posedge clk) begin
    a = d;
    b = a;
    q = b;
  end
endmodule
"""
```

```python solution
SRC = """
module delay3(input clk, input rst, input d, output reg q);
  reg a, b;
  always @(posedge clk)
    if (rst) begin
      a <= 0; b <= 0; q <= 0;
    end else begin
      a <= d;
      b <= a;
      q <= b;
    end
endmodule
"""
```

```python tests
from tinyverilog import simulate
out = simulate(SRC + """
module tb;
  reg clk = 0, rst = 1; reg [15:0] data = 16'b1011001110001011; wire q; reg d = 0; integer k;
  delay3 dut(clk, rst, d, q);
  always #5 clk = ~clk;
  initial begin
    @(negedge clk); $display("r%b", q); rst = 0;
    for (k = 0; k < 16; k = k + 1) begin d = data[k]; @(negedge clk); $write("%b", q); end
    $display(""); $finish;
  end
endmodule""")
lines = out.split()
check(lines[0] == "r0", "the reset works")
data = "1011001110001011"[::-1]
check(lines[1] == "00" + data[:14], "three flip-flops: the bit put in before edge 1 comes out after edge 3")
```

**Line by line.** With `=` the new value runs through all three lines in the same instant: one flip-flop instead of three. With `<=` all right-hand sides are read first. The order of the lines no longer matters, as in real hardware.
:::

## 24.3 Larger designs

```verilog
module fifo #(parameter W = 8, parameter D = 4)      // width and depth can be chosen
  (input clk, input rst_n, input [W-1:0] din, ...);
  reg [W-1:0] mem [0:D-1];                           // a memory
  localparam A = $clog2(D);                          // address bits
```

`generate for` builds many copies. `function` for pure calculations. For state machines the form of Module 21.

**What can be synthesised?** Not: `#10` delays, `initial` (except on FPGAs), `$display`, loops with an unknown number of rounds, division (possible, but huge). *Think of the hardware first, then write.* If you can't draw what a line should become, the tool will surprise you.

:::quiz single
What arises from `always @* if (en) y = d;`?
- [ ] A multiplexer
- [ ] A flip-flop
- [x] A latch
- [ ] An error message
> If `en` is 0, `y` must keep its old value: that needs memory. Some tools warn; the simulator doesn't.
:::

## 24.4 Test benches

The test bench is a module without ports. It makes the clock, drives inputs, and **checks by itself**. Looking at waveforms doesn't scale: a design has thousands of tests, run every night.

Pattern:

```verilog
module tb;
  reg clk = 0; always #5 clk = ~clk;       // clock
  ...
  dut u(...);                              // device under test
  initial begin
    reset; repeat (1000) begin
      drive random inputs (at negedge);
      compute what should come (model);
      @(posedge clk); #1;
      if (out !== expected) $display("ERROR at %0t", $time);
    end
    $finish;
  end
endmodule
```

Three ingredients: **random inputs** (you don't think of the nasty cases yourself), a **model** (as simple as possible), and `!==`, which also notices `x`.

## 24.5 How the simulator thinks

Time stands still until all events of an instant have been processed. Order: *active* events (assign, blocking), then *all* non-blocking assignments at once, and again, until nothing changes (**delta cycles**). Only then does time move to the next event. So "simultaneous" is reproducible, *if* you keep the rule from 24.2. If you break it, the result depends on the order of execution, and may differ from one simulator to the next: a **race**.

:::exercise An event simulator in miniature
Write the core of a simulator: `run(blocks, state, clock_cycles)`: `blocks` is a list of functions; each gets the state (dict) and returns a dict of new values. In each clock cycle call *all* of them with the same old state, and only then store everything. Return the list of states after each cycle (copies).

```python starter
def run(blocks, state, clock_cycles):
    out = []
    for _ in range(clock_cycles):
        for b in blocks:
            state.update(b(state))
        out.append(dict(state))
    return out
```

```python solution
def run(blocks, state, clock_cycles):
    out, state = [], dict(state)
    for _ in range(clock_cycles):
        updates = {}
        for b in blocks:
            updates.update(b(state))
        state.update(updates)
        out.append(dict(state))
    return out
```

```python tests
swap = [lambda s: {"a": s["b"]}, lambda s: {"b": s["a"]}]
r = run(swap, {"a": 1, "b": 2}, 3)
check([(x["a"], x["b"]) for x in r] == [(2, 1), (1, 2), (2, 1)], "two registers swap their contents every clock")
r2 = run(swap[::-1], {"a": 1, "b": 2}, 3)
check(r == r2, "the order of the blocks doesn't matter")
count = [lambda s: {"q": (s["q"] + 1) % 4, "wrap": int(s["q"] == 3)}]
check([x["wrap"] for x in run(count, {"q": 0, "wrap": 0}, 8)] == [0, 0, 0, 1, 0, 0, 0, 1], "a counter")
```

**Line by line.** The starter behaves like blocking assignments: the second block already sees the change by the first, and the value is copied instead of swapped. Swapping two registers without an auxiliary variable is impossible in software, and quite natural in hardware.
:::

:::quiz multi
Which statements are correct?
- [x] Several always blocks run at the same time
- [x] `!==` recognises an unknown value, `!=` doesn't
- [ ] `reg` always creates a flip-flop
- [x] A test bench may use language features that can't become hardware
> `x != 0` gives x, and `if (x)` counts as false: the mistake is overlooked.
:::

## Challenge questions

1. **x is a friend.** After switching on, all registers in the simulation are `x`. On the FPGA everything worked at once. Should you initialise the registers in the test bench?

:::answer Answer
No. The `x` shows that your circuit relies on a value nobody has set. On a chip, a flip-flop wakes up in a random state: it works in the laboratory on Monday and not on Tuesday. The right remedy is a reset for all registers that control something. (Pure data registers may do without; then nothing may depend on them before they've been written.)
:::

2. **Two languages.** Python and Verilog describe the same UART. What can one do that the other can't?

:::answer Answer
Verilog describes *structure and time*: it can be turned into gates, and has parallelism as the normal case. Python describes *procedures*: ideal for models and tests. That's why many teams write their test benches in Python (*cocotb*) and the design in Verilog. Languages like Chisel or Amaranth go further and *generate* Verilog from a program. The hardware thinking remains yours.
:::

## Plan your project: a UART

Two chips talk over one wire: idle = 1, start bit 0, eight data bits (the lowest first), stop bit 1. Each bit lasts `DIV` clocks. Write transmitter and receiver. The receiver has its own clock that's a little off. How far off may it be?

**What to build.** (1) Transmitter: a shift register with a counter. (2) Receiver: synchroniser, find the start edge, sample in the middle of each bit. (3) Test with random bytes. (4) Increase the difference of the clocks until errors appear.

**Milestones.** ±3 % of tolerance, as in theory (nearly half a bit in ten bits).

:::answer Full solution with line-by-line explanation
```python
from tinyverilog import simulate

DUT = """
module tx #(parameter DIV = 16)(input clk, input rst_n, input go, input [7:0] data, output line, output busy);
  reg [9:0] sh; reg [3:0] left; reg [4:0] t;
  assign line = (left == 0) | sh[0];                  // idle: 1
  assign busy = (left != 0);
  always @(posedge clk)
    if (!rst_n) begin left <= 0; t <= 0; sh <= 0; end
    else if (!busy) begin
      if (go) begin sh <= {1'b1, data, 1'b0}; left <= 10; t <= 0; end
    end
    else if (t == DIV - 1) begin t <= 0; sh <= sh >> 1; left <= left - 1; end
    else t <= t + 1;
endmodule

module rx #(parameter DIV = 16)(input clk, input rst_n, input line, output reg [7:0] data, output reg valid);
  reg s1, s2; reg run; reg [4:0] t; reg [3:0] n;
  always @(posedge clk) begin s1 <= line; s2 <= s1; end      // two flip-flops against metastability
  always @(posedge clk)
    if (!rst_n) begin run <= 0; valid <= 0; t <= 0; n <= 0; data <= 0; end
    else begin
      valid <= 0;
      if (!run) begin
        if (!s2) begin run <= 1; t <= DIV / 2 - 2; n <= 0; end        // the edge was seen: go to the middle of the bit
      end
      else if (t != 0) t <= t - 1;
      else begin
        t <= DIV - 1; n <= n + 1;
        if (n == 0) begin if (s2) run <= 0; end                       // only a glitch
        else if (n <= 8) data <= {s2, data[7:1]};
        else begin run <= 0; valid <= s2; end                         // the stop bit must be 1
      end
    end
endmodule
"""

def test(period_rx, bytes_=60):
    return simulate(DUT + f"""
module tb;
  reg c1 = 0, c2 = 0, rst_n = 0, go = 0; reg [7:0] d = 0; wire line, busy, valid; wire [7:0] q;
  integer k, seed = 11, sent = 0, got = 0, bad = 0; reg [7:0] queue [0:255];
  tx a(c1, rst_n, go, d, line, busy);
  rx b(c2, rst_n, line, q, valid);
  always #500 c1 = ~c1;
  always #{period_rx} c2 = ~c2;
  always @(posedge c2) if (rst_n && valid) begin
    if (q !== queue[got]) bad = bad + 1;
    got = got + 1;
  end
  initial begin
    repeat (4) @(negedge c1); rst_n = 1;
    for (k = 0; k < {bytes_}; k = k + 1) begin
      @(negedge c1); d = $random(seed); queue[sent] = d; sent = sent + 1; go = 1;
      @(negedge c1); go = 0;
      while (busy) @(negedge c1);
      repeat (20) @(negedge c1);
    end
    repeat (60) @(negedge c1);
    $display("%0d %0d %0d", sent, got, bad); $finish;
  end
endmodule""", until=10 ** 9).split()

for off in (0, 2, 3, 4, 5, 7, -2, -3, -4, -5, -7):
    sent, got, bad = map(int, test(500 + 5 * off))
    print(f"receiver clock {-off:+3d} %: {sent} bytes sent, {got} received, {bad} wrong {'' if got == sent and not bad else '  <- fails'}")
```

**Transmitter.** Start bit, data and stop bit together in a 10-bit shift register: no state machine needed. `left` counts the bits.

**Receiver.** After the falling edge it waits half a bit and looks whether it's still 0 (otherwise it was a disturbance). Then once per bit. At each start edge it aligns itself anew: so the errors of the clocks don't add up beyond one byte.

**The two clocks** have different periods, and so their edges drift past each other: every phase relation occurs in the test.

**Reading the results.** Up to about ±4 % everything is right. In theory the last sample (the 10th bit) may shift by half a bit: 0.5/9.5 = 5.3 %, minus the uncertainty of finding the edge (1/16 of a bit) and the delay of the synchroniser. Since both sides may deviate, one demands ±2 % of each. A quartz reaches it with a factor of a thousand to spare, an RC oscillator only after calibration.
:::
