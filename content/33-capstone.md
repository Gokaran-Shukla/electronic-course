---
title: "Capstone: Your Own Chip, from the Idea to the GDS File"
part: Part V · The Chip
focus: ★★★ Capstone
time: 12 h
summary: Everything at once. You specify a small computer, write it in Verilog, test it, let the tools turn it into gates, cells and wires, analyse timing and power, check the layout, and simulate the gates with the wire delays. At the end there's a file that a chip factory could read. Project - a 4-bit processor of 170 cells and 1700 transistors that computes a program on your layout.
---

You know all the steps now. In this module you go through them once from beginning to end, as in a real project, only smaller. The course's own tool chain (*tinychip*) does the work. You've programmed each of its steps yourself in the past modules.

## 33.1 What a project looks like

| Phase | Share of the time | Result |
|---|---|---|
| specification | 10 % | what it should do, how fast, how large, which pins |
| RTL (Verilog) | 20 % | the design |
| verification | 40 % | trust |
| physical design | 25 % | layout that meets its timing |
| signoff | 5 % | all checks green → tape-out |

The most expensive mistakes are made in the first phase. Write the specification so precisely that somebody else could build the chip from it.

## 33.2 The specification

**tiny4**: a processor with 4-bit data. Accumulator `A`, register `B`, carry `C`, program counter with 4 bits. The program comes from outside: the chip puts out the address `pc`, and receives the 8-bit instruction `ins` = (code, operand n).

| Code | Name | Effect |
|---|---|---|
| 0 | `LDI n` | A = n |
| 1 | `ADDI n` | A = A + n, C = carry |
| 2 | `ADD` | A = A + B, C = carry |
| 3 | `SUB` | A = A − B, C = 1 if no borrow |
| 4 | `TAB` | B = A |
| 5 | `AND` | A = A & B |
| 6 | `XOR` | A = A ^ B |
| 7 | `IN` | A = inputs |
| 8 | `OUT` | outputs = A |
| 9 | `JMP n` | pc = n |
| 10 | `JC n` | if C: pc = n |
| 11 | `JZ n` | if A = 0: pc = n |
| 12 | `SWAP` | exchange A and B |
| 15 | `HALT` | stay |

One instruction per clock. Goal: 300 MHz. Everything not mentioned does nothing.

:::exercise The model first
Before the Verilog comes the model (the *golden reference*). Write `run(program, inputs=0, steps=100)`: `program` is a list of up to 16 pairs (code, n); empty places are HALT. Return (A, B, C, pc, list of all values put out). Everything starts at 0.

```python starter
def run(program, inputs=0, steps=100):
    A = B = C = pc = 0
    out = []
    program = program + [(15, 0)] * (16 - len(program))
    for _ in range(steps):
        op, n = program[pc]
        pc = (pc + 1) % 16
        if op == 0: A = n
        elif op == 1: A = A + n
        elif op == 8: out.append(A)
        elif op == 9: pc = n
    return A, B, C, pc, out
```

```python solution
def run(program, inputs=0, steps=100):
    A = B = C = pc = 0
    out = []
    program = program + [(15, 0)] * (16 - len(program))
    for _ in range(steps):
        op, n = program[pc]
        nxt = (pc + 1) % 16
        if op == 0: A = n
        elif op in (1, 2):
            s = A + (n if op == 1 else B)
            A, C = s % 16, s // 16
        elif op == 3:
            s = A + (15 - B) + 1
            A, C = s % 16, s // 16
        elif op == 4: B = A
        elif op == 5: A &= B
        elif op == 6: A ^= B
        elif op == 7: A = inputs
        elif op == 8: out.append(A)
        elif op == 9: nxt = n
        elif op == 10 and C: nxt = n
        elif op == 11 and A == 0: nxt = n
        elif op == 12: A, B = B, A
        elif op == 15: nxt = pc
        pc = nxt
    return A, B, C, pc, out
```

```python tests
check(run([(0, 9), (1, 9), (8, 0)])[:3] == (2, 0, 1), "9 + 9 = 2 with carry")
check(run([(0, 5), (4, 0), (0, 3), (3, 0)])[:3] == (14, 5, 0), "3 − 5 = −2, borrow")
fib = [(0, 1), (4, 0), (0, 0), (8, 0), (2, 0), (12, 0), (10, 8), (9, 3), (8, 0)]
check(run(fib)[4] == [0, 1, 1, 2, 3, 5, 8, 13], "the Fibonacci numbers up to 13")
check(run([(7, 0), (11, 4), (1, 15), (9, 1), (15, 0)], inputs=6)[0] == 0, "counting down from the input to 0")
```

**Line by line.** Subtraction is adding the complement plus 1, as in the hardware (Module 22), and so the carry gets its meaning: 1 = no borrow. The Fibonacci program adds and swaps in turns until the sum no longer fits into 4 bits. It has 9 instructions, and you'll soon run it on your layout.
:::

## 33.3 The checklist before tape-out

- [x] Every register that controls something has a reset.
- [x] No latches, no combinational loops, one clock.
- [x] Random programs: Verilog = model.
- [x] Netlist = Verilog (equivalence).
- [x] Setup and hold positive, at all corners.
- [x] DRC clean, LVS clean.
- [x] Gate simulation with delays: the chip runs a program.
- [x] Is there a way to look inside if something goes wrong? (Scan, test outputs.)
- [x] Has somebody *else* looked at it?

:::quiz single
The gate simulation with delays shows `x` in all registers after switching on, although the Verilog simulation worked. The most likely reason?
- [ ] The router made a mistake
- [x] A register without a reset, which happened to be 0 in the first simulation
- [ ] The clock is too fast
- [ ] The library is faulty
> A classic. `initial` blocks set values in simulation that no chip knows.
:::

:::quiz multi
Which checks compare what with what?
- [x] LVS: the drawn layout with the netlist
- [x] Equivalence check: the gate netlist with the Verilog
- [ ] DRC: the layout with the specification
- [x] Static timing analysis: all path delays with the clock period
> DRC compares the layout with the rules of the factory. Whether the chip does what the *customer* wants is checked by none of these.
:::

:::exercise Read a report
The tools write long reports, and one must pick out what counts. Write `verdict(report)`: `report` is the text of `chip.report()`. Return a list of problems (empty = ready for tape-out), chosen from: `"routing"` (conflicts left), `"setup"` (slack negative), `"hold"` (hold slack negative), `"equivalence"` (DIFFERENT occurs), `"drc"` (violations), `"lvs"` (errors in the comparison of layout and netlist).

```python starter
import re

def verdict(report):
    bad = []
    if "conflicts" in report:
        bad.append("routing")
    if "-" in report:
        bad.append("setup")
    return bad
```

```python solution
import re

def verdict(report):
    bad = []
    if "conflicts left" in report:
        bad.append("routing")
    m = re.search(r"timing: slack (-?\d+) ps.*hold slack (-?\d+) ps", report)
    if int(m.group(1)) < 0:
        bad.append("setup")
    if int(m.group(2)) < 0:
        bad.append("hold")
    if "DIFFERENT" in report:
        bad.append("equivalence")
    if re.search(r"design rules:.*violations", report):
        bad.append("drc")
    if re.search(r"layout against netlist:.*errors", report):
        bad.append("lvs")
    return bad
```

```python tests
from tinychip import Chip
SRC = "module t(input clk, input rst_n, output reg [3:0] q); always @(posedge clk) if (!rst_n) q <= 0; else q <= q + 3; endmodule"
check(verdict(Chip(SRC, period=2.0).build().report()) == [], "a healthy chip")
check(verdict(Chip(SRC, period=0.3).build().report()) == ["setup"], "0.3 ns is too much to ask")
fake = "routing: 9 nets, 3 conflicts left\ntiming: slack 12 ps at 2 ns, fastest clock 9 MHz, hold slack -4 ps, clock skew 3 ps\ndesign rules: 9 metal shapes, 2 violations, first: spacing\nlayout against netlist: 1 errors, first: net a is open"
check(verdict(fake) == ["routing", "hold", "drc", "lvs"], "several problems at once")
```

**Line by line.** Regular expressions pick the numbers out of the text. In companies exactly such scripts run every night over the reports of all blocks, and in the morning there's a table with green and red fields.
:::

## 33.4 And in reality?

What your chip lacks compared with a real one:

- **Pads**: cells at the edge with contacts of 60 µm, strong drivers and protection against static electricity.
- **Real cells**: *tiny130* is invented, and the inside of its cells is only sketched in the layout. A factory would refuse it. With an open process you take its cells and rules, and the open tools (Module 34). Your Verilog remains the same.
- **Corners, scan, clock gating, filler cells, metal density, seal ring** and much more.

But the *path* is the same, step by step.

## Challenge questions

1. **Smaller.** The chip has too many flip-flops. How do you build a processor with 4-bit data and fewer than 10 of them?

:::answer Answer
Put the registers outside: the chip then has only the program counter and a few state bits, and fetches the accumulator from external memory, over several clocks per instruction. Or calculate *serially*, one bit per clock, with a single full adder: the registers become shift registers, which can lie in a cheap memory. The first pocket calculators did this, and there's a serial RISC-V core today (SERV) with only a few hundred gates. Area against time: the oldest exchange in chip design.
:::

2. **How sure are you?** Your chip has passed 10 000 random programs. What could still be wrong?

:::answer Answer
Whatever is wrong in the model *and* in the Verilog, since both came from the same head: a misunderstood specification. Behaviour outside of the tests: reset in the middle of the operation, inputs that change at a bad moment, codes 13 and 14. Everything that simulation doesn't model: supply noise, temperature, crosstalk. So have the specification read by somebody else, test the reset at random times, treat the inputs with synchronisers, and leave some reserve.
:::

## Plan your project: tiny4

Go the whole way: Verilog → random test against the model → chip → report → gate simulation with the calculated delays of cells and wires → run the Fibonacci program on it → GDS file.

**What to build.** (1) The Verilog. (2) A test bench in Python with 60 random programs. (3) `Chip(...).build()`. (4) An event-driven simulation of the netlist with delays. (5) The clock rate at which the layout fails.

**Milestones.** All checks green. The numbers 0 1 1 2 3 5 8 13 come out of your layout. (In the browser the whole program takes up to a minute. You can also put the Verilog into the [VLSI House](../vlsi.html), example "tiny4", and look at every step.)

:::answer Full solution with line-by-line explanation
```python
import heapq
import random
from tinycells import FUNC
from tinychip import Chip, LIB, R_WIRE
from tinyverilog import Simulator

TINY4 = """
module tiny4(input clk, input rst_n, input [7:0] ins, input [3:0] in, output reg [3:0] pc, output reg [3:0] out);
  reg [3:0] a, b; reg c;
  wire [3:0] op = ins[7:4], n = ins[3:0];
  wire sub = (op == 4'd3), imm = (op == 4'd1);
  wire [3:0] y = imm ? n : sub ? ~b : b;
  wire [4:0] sum = {1'b0, a} + {1'b0, y} + {4'b0, sub};       // one adder for three instructions
  wire arith = (op == 4'd1) | (op == 4'd2) | sub;
  wire jump = (op == 4'd9) | (op == 4'd10 & c) | (op == 4'd11 & a == 4'd0);
  always @(posedge clk)
    if (!rst_n) begin pc <= 0; out <= 0; a <= 0; b <= 0; c <= 0; end
    else begin
      if (jump) pc <= n;
      else if (op != 4'd15) pc <= pc + 4'd1;
      if (arith) c <= sum[4];
      if (op == 4'd8) out <= a;
      if (op == 4'd4 | op == 4'd12) b <= a;
      case (op)
        4'd0: a <= n;
        4'd1, 4'd2, 4'd3: a <= sum[3:0];
        4'd5: a <= a & b;
        4'd6: a <= a ^ b;
        4'd7: a <= in;
        4'd12: a <= b;
        default: a <= a;
      endcase
    end
endmodule"""

# ------------------------------------------------------------------ 1. random programs: Verilog against the model
def model(program, inputs, steps):
    A = B = C = pc = out = 0
    for _ in range(steps):
        op, n = program[pc]
        nxt = (pc + 1) % 16
        if op == 0: A = n
        elif op in (1, 2, 3):
            s = A + (n if op == 1 else B if op == 2 else 16 - B)
            A, C = s % 16, s // 16
        elif op == 4: B = A
        elif op == 5: A &= B
        elif op == 6: A ^= B
        elif op == 7: A = inputs
        elif op == 8: out = A
        elif op == 9 or op == 10 and C or op == 11 and A == 0: nxt = n
        elif op == 12: A, B = B, A
        elif op == 15: nxt = pc
        pc = nxt
        yield A, B, C, pc, out

rng = random.Random(1)
errors = steps = 0
for _ in range(60):
    program, inputs = [(rng.randrange(16), rng.randrange(16)) for _ in range(16)], rng.randrange(16)
    s = Simulator(TINY4, trace=False)
    s["rst_n"], s["in"], s["ins"] = 0, inputs, 0
    s.clock("clk", 2)
    s["rst_n"] = 1
    for want in model(program, inputs, 25):
        op, n = program[s["pc"]]
        s["ins"] = op * 16 + n
        s.clock("clk")
        errors += tuple(s[k] for k in ("a", "b", "c", "pc", "out")) != want
        steps += 1
print(f"{steps} random instructions: {errors} differences between Verilog and model")

# ------------------------------------------------------------------ 2. the chip
chip = Chip(TINY4, top="tiny4", period=3.3, utilization=0.55).build()
print(chip.report().split("critical path:")[0])
print("READY FOR TAPE-OUT" if chip.ok() else "NOT READY")

# ------------------------------------------------------------------ 3. the layout computes: gates with delays from the routing
def gates_with_delay(program, period_ps, cycles):
    nets = chip.nets()
    wire = lambda n: chip.info[n]
    delay = {c: LIB[c.kind][0] + LIB[c.kind][1] * wire(c.out)[0] + 0.5 * R_WIRE * wire(c.out)[1] * wire(c.out)[0] for c in chip.cells}
    val = {n: 0 for n in nets}
    val.update(zero=0, one=1)
    heap, count, shown, seq, before = [], 0, [], 0, -1
    last = {}
    def later(t, n, v):
        nonlocal seq
        seq += 1
        last[n] = seq                                       # a newer value cancels an older one that hasn't arrived yet
        heapq.heappush(heap, (t, seq, n, v))
    for c in chip.cells:
        if not c.is_ff(): later(0, c.out, FUNC[c.kind](*[val[p] for p in c.pins]))
    for k in range(cycles):
        later_edge = (k + 1) * period_ps
        for v, t in ((1, later_edge), (0, later_edge + period_ps / 2)):
            seq += 1
            heapq.heappush(heap, (t, seq, chip.clock_net, v))
    pc_nets = [f"pc[{i}]" for i in range(4)]
    def drive(t):                                           # the program memory outside the chip answers after 300 ps
        op, n = program[sum(val[p] << i for i, p in enumerate(pc_nets))]
        for i in range(8):
            v = (op * 16 + n) >> i & 1
            later(t + 300, f"ins[{i}]", v)
    drive(0)
    while heap:
        t, s, n, v = heapq.heappop(heap)
        if n != chip.clock_net and last.get(n, s) != s or val[n] == v: continue
        if n == chip.clock_net and v:
            count += 1
            if count == 3: later(t + 100, "rst_n", 1)
        val[n] = v
        if n in pc_nets: drive(t)
        for c, j in nets[n][1]:
            if c.is_ff():
                if j == 1 and v:
                    later(t + delay[c], c.out, val[c.pins[0]])
            else:
                later(t + delay[c], c.out, FUNC[c.kind](*[val[p] for p in c.pins]))
        if n == chip.clock_net and v and count > 3:
            pcv = sum(val[p] << i for i, p in enumerate(pc_nets))
            if program[(pcv - 1) % 16][0] == 8 and pcv != before: shown.append(sum(val[f"out[{i}]"] << i for i in range(4)))
            before = pcv
    return shown

fib = [(0, 1), (4, 0), (0, 0), (8, 0), (2, 0), (12, 0), (10, 8), (9, 3), (8, 0)]
fib += [(15, 0)] * (16 - len(fib))
for p in (3300, 2500, 2000, 1500, 1000):
    v = gates_with_delay(fib, p, 48)
    print(f"period {p} ps ({1e6 / p:4.0f} MHz): {v} {'<- Fibonacci' if v == [0, 1, 1, 2, 3, 5, 8, 13] else ''}")

data = chip.gds()
print(f"GDS file: {len(data)} bytes, {len(chip.shapes())} rectangles. The VLSI House offers it for download, and KLayout opens it.")
```

**The Verilog** uses *one* adder for three instructions, with multiplexers in front of it. Three adders would have been easier to write, and a third larger.

**The random programs** also contain the codes 13 and 14: they must do nothing. The specification says so, and the test checks it.

**`build()`** runs synthesis, mapping, placement, clock tree, routing, timing, equivalence, power, DRC and LVS. You've built all of these yourself in a simple form.

**The delay simulation** is event-driven (Module 24): a priority queue of future changes. Each cell reacts after its own delay, calculated from its real load and wire length. If its input changes again before the output has reacted, the old event is cancelled.

**`drive`** plays the program memory outside the chip, which needs 300 ps to answer.

**Reading the results.** On the layout that you've generated, a program that you've written runs through gates that you've had chosen, and the Fibonacci numbers come out. At the planned clock rate and also somewhat above it. Beyond that, wrong numbers appear. So now you've designed a computer completely, from the instruction set to the last wire. Everything that follows is more of the same: larger, faster, and with more people.
:::
