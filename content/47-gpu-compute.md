---
title: "A Complete GPU II: Shader Cores, Memory and Power"
part: Part VII · Inside a Computer
focus: ★★★ Essential
time: 9 h
summary: The other half of a graphics chip, the half that calculates. Inside a processing block with its warps, scheduler, register banks and mask stack; matrix units; shared memory and atomic operations; crossbar, L2 and stacked memory; many chips joined to one; what the graphics card around the chip has to do. Project - a small shader core in Verilog with eight lanes and four warps that draws the Mandelbrot set.
---

This module opens one of the hundred processing blocks of a GPU. At the end you'll have built one yourself that runs real programs on 32 threads.

## 47.1 A processing block

What a program for a GPU says: "do this for a million elements". The hardware packs 32 of them (**threads**) to a **warp** (AMD: *wavefront*). A warp has *one* program counter. The block holds many warps ready:

| Unit | Size (typical) | Task |
|---|---|---|
| instruction cache, decoder | 128 kB | one instruction for 32 threads |
| **warp scheduler** | 4 per block, 16 warps each | choose a warp that isn't waiting, every clock |
| **scoreboard** | bits per register | which registers are still awaited? |
| **register file** | 256 kB | 64 registers × 32 threads × 32 bits per warp and more |
| arithmetic units | 128 lanes | add, multiply, FMA with 16/32 bits |
| special functions | 16 | 1/x, √x, sin, 2ˣ by table and interpolation |
| **matrix unit** | 4 | 512–1024 multiplications with 8 bits per clock |
| load/store unit | 16–32 addresses | memory |
| L1 cache / shared memory | 128–256 kB | fast memory of the block |
| texture units, ray unit | 4, 1 | Module 46 |

**No forwarding, no prediction.** After an instruction the warp simply waits, and another one takes its turn. 16 warps ready and 10 clocks of delay: always somebody has work. That's called **fine-grained multithreading**, and it turns *delay* into nothing, as long as there are enough warps.

## 47.2 Registers in banks

An instruction like `a = b*c + d` needs three operands for 32 threads: 3 · 1024 bits per clock. A memory with so many doors would be monstrous (Module 39: area ∝ ports²). So the register file is divided into 4–8 **banks**, each with only *one* read port. If the three operands lie in different banks: fine. If two lie in the same: **conflict**, one more clock. An **operand collector** gathers them, for several instructions at the same time. The compiler distributes the registers cleverly.

:::exercise Bank conflicts
Register r of warp w lies in bank (r + w) mod 4. Write `clocks(ops, w)`: `ops` is the list of source registers of one instruction; the number of clocks for reading (the largest number of *different* registers in one bank; at least 1). And `average(prog, warps)`: the mean over all instructions and warps.

```python starter
def clocks(ops, w):
    return len(ops)

def average(prog, warps):
    return sum(clocks(o, 0) for o in prog) / len(prog)
```

```python solution
from collections import Counter

def clocks(ops, w):
    c = Counter((r + w) % 4 for r in set(ops))
    return max(c.values(), default=1)

def average(prog, warps):
    return sum(clocks(o, w) for o in prog for w in range(warps)) / len(prog) / warps
```

```python tests
check(clocks([0, 1, 2], 0) == 1, "three banks at the same time")
check(clocks([0, 4, 8], 0) == 3, "all in one bank")
check(clocks([5, 5], 1) == 1, "the same register is read only once")
check(average([[0, 4, 1], [2, 3, 7], [1, 2, 3]], 4) == 5 / 3, "a program with two conflicts")
check(average([[0, 5, 2], [2, 3, 8], [1, 2, 3]], 4) == 1, "the compiler renumbers the registers: no conflicts left")
```

**Line by line.** The shift by the warp number doesn't change the number of conflicts within an instruction, but it spreads the load of different warps over the banks: r0 is used by everybody all the time.
:::

## 47.3 Branches: the mask stack

32 threads, one program counter, and an `if`: some want to go left, others right.

1. Calculate the condition: 32 bits, the **mask**.
2. Push the old mask and the meeting point onto a stack.
3. Execute one side with the mask, then the other side with the inverse mask.
4. At the meeting point fetch the old mask again.

Loops: whoever has finished falls asleep; the loop runs until the mask is empty. *The slowest thread determines the time of all 32.*

Newer GPUs give each thread its own program counter, but group equal ones together: more flexible, the same costs.

:::quiz single
A warp has 32 threads. 31 leave a loop after 10 rounds, one needs 1000. How well are the units used?
- [ ] 97 %
- [x] About 4 %
- [ ] 50 %
- [ ] 100 %, since others take over
> (31·10 + 1000)/(32·1000) = 4 %. Other *warps* run in between, but the lanes of this warp stay empty.
:::

## 47.4 Memory

- **Coalescing**: 32 threads give 32 addresses. If they lie in the same 128-byte line, it becomes *one* access. If they're scattered, 32. The program decides about a factor of 32.
- **Shared memory** within the block: threads of a group exchange data, synchronised by **barriers**.
- **Atomic operations** (add, compare and swap) are executed by a small adder *at the L2 cache*, so that thousands of threads can increase the same counter.
- **Crossbar**: connects 100 blocks with 40–100 cache slices: thousands of wires, some 10 mm long. It needs 10–15 % of the area and much energy.
- **L2**: 40–100 MB or more; one slice per memory channel, so the data needn't be kept in agreement between them.
- **HBM or GDDR** (Module 40), with error correction for data centres.

**Many GPUs** are joined by serial links (NVLink and similar: 100–200 Gbit/s per pair, thousands of pairs), so that a network that's too large for one chip can be distributed.

## 47.5 The card

The chip takes 300–1000 W. Around it: a VRM with 12 to 30 phases (Module 38); memory chips in a ring, all within 3 cm; a 16-pin plug with 600 W: 50 A over six pairs of small contacts (if one has bad contact, the others carry too much, and it melts: therefore the load must be measured *per wire*); fans or water cooling; a vapour chamber on the chip; a flash chip with the firmware; HDMI and DisplayPort drivers.

**Clock and voltage** are adjusted thousands of times per second: up as long as temperature, current and power allow it. The limit is nearly always the power, not the transistors.

:::exercise Where's the limit?
Write `attainable(peak, bandwidth, ops_per_byte)` (roofline; in Tera operations and TB/s) and `best_clock(limit_W, leak_W, C, f_max, V_of_f)`: the highest clock rate in steps of 50 MHz (from 500 to f_max, in MHz) for which leak + C·V²·f stays within the limit (C in W per V² and MHz); `V_of_f` is a function.

```python starter
def attainable(peak, bandwidth, ops_per_byte):
    return peak

def best_clock(limit_W, leak_W, C, f_max, V_of_f):
    return f_max
```

```python solution
def attainable(peak, bandwidth, ops_per_byte):
    return min(peak, bandwidth * ops_per_byte)

def best_clock(limit_W, leak_W, C, f_max, V_of_f):
    good = [f for f in range(500, f_max + 1, 50) if leak_W + C * V_of_f(f) ** 2 * f <= limit_W]
    return max(good, default=None)
```

```python tests
check(attainable(60, 3, 0.25) == 0.75, "adding two vectors: a hundredth of the peak, the memory limits")
check(attainable(60, 3, 100) == 60, "large matrix products: the full speed")
V = lambda f: max(0.7, 0.7 + (f - 1500) / 1000 * 0.35)
check(best_clock(450, 60, 0.2, 3000, V) == 2150, "at 450 W")
check(best_clock(300, 60, 0.2, 3000, V) == 1800, "a third less power: only a sixth less speed")
```

**Line by line.** Below some frequency the voltage can't fall any further; above it $P\propto f\,V(f)^2$ grows steeply. The last test shows the reason why data centres run their GPUs below the maximum: the last 20 % of speed cost a third of the energy.
:::

:::quiz multi
Which statements are correct?
- [x] A GPU hides delays by switching between many warps
- [x] Accesses of the 32 threads to the same line are combined to one
- [ ] Each thread has its own instruction decoder
- [x] The register file of a GPU is larger than its first-level cache in many designs
> One decoder for all 32: that's the source of the efficiency.
:::

## Challenge questions

1. **How many warps?** A memory access takes 400 clocks, and every 10th instruction is one. How many warps does a scheduler need to stay busy?

:::answer Answer
A warp does 10 instructions (10 clocks) and then waits for 400. So one needs $1+400/10 = 41$ warps. That's more than the usual 16 per scheduler. Consequences: the caches must catch most accesses (with 80 % hits only every 50th instruction waits long: 9 warps are enough), or the program does more calculations per access. *Little's law*: number in flight = rate × delay. It holds for GPUs, supermarkets and motorways.
:::

2. **Random numbers and reproducibility.** The same program gives slightly different sums on a GPU from run to run. A hardware fault?

:::answer Answer
No. Floating-point addition isn't associative: $(a+b)+c\neq a+(b+c)$ in the last digits. The order in which thousands of threads add into the same counter depends on who arrives first. Remedies: a fixed order (tree-shaped summation), integers or fixed point. Real faults exist too: in clusters with ten thousand GPUs there's some defective unit nearly every day; that's why one writes checkpoints.
:::

## Plan your project: a shader core of your own

Build a core with 8 lanes and 4 warps (32 threads): one instruction per clock, warps take turns, a mask per warp, 8 registers of 16 bits per thread. Write a program for it that calculates the Mandelbrot set in fixed-point numbers, one pixel per thread.

**What to build.** (1) An instruction format. (2) The core with `generate`. (3) Memory for the result. (4) The program with a loop in which finished threads fall asleep. (5) Comparison with Python, and the use of the lanes.

**Milestones.** The picture is recognisable and agrees with the model pixel by pixel.

:::answer Full solution with line-by-line explanation
```python
from tinyverilog import Simulator

W, H, ROUNDS = 64, 24, 20                                   # 1536 pixels = 48 passes of 32 threads
# instruction: [19:16] operation, [15:12] destination, [11:8] a, [7:4] b, or [7:0] constant
OPS = dict(add=0, sub=1, mul=2, addi=3, movi=4, id=5, keep_lt=6, store=7, loop=8, all=9, end=10)

SRC = """
module lane(input clk, input [1:0] warp, input run, input [3:0] op, input [3:0] rd, input [3:0] ra, input [3:0] rb, input [7:0] imm,
            input [15:0] id, output [15:0] a, output less);
  reg signed [15:0] r [0:31];                                    // 4 warps with 8 registers each: the warp number is part of the address
  wire signed [15:0] x = r[{warp, ra[2:0]}], y = r[{warp, rb[2:0]}], old = r[{warp, rd[2:0]}];
  wire signed [31:0] p = x * y;                                  // 4.12 fixed point: 12 fractional bits
  wire signed [15:0] c = {{8{imm[7]}}, imm};
  // saturating arithmetic: results that are too large stay at the limit instead of turning negative
  wire signed [31:0] lx = x, ly = y, shifted = p >>> 12;          // lines of their own keep everything signed
  wire signed [31:0] big = (op == 4'd2) ? shifted : (op == 4'd1) ? lx - ly : lx + ly;
  wire signed [15:0] lim = (big > 32'sd32767) ? 16'h7FFF : (big < -32'sd32768) ? 16'h8000 : big[15:0];
  reg signed [15:0] res;
  always @*
    case (op)
      4'd0, 4'd1, 4'd2: res = lim;  4'd3: res = old + c;
      4'd4: res = {imm, 8'd0};  4'd5: res = id;  default: res = 16'd0;
    endcase
  always @(posedge clk) if (run & op < 4'd6) r[{warp, rd[2:0]}] <= res;
  assign a = x; assign less = x < y;
endmodule

module shader(input clk, input rst, input [15:0] base, output done, output reg [15:0] issued, output reg [15:0] useful);
  reg [19:0] rom [0:63]; reg [15:0] out [0:2047];
  reg [5:0] pc [0:3]; reg [7:0] mask [0:3]; reg [7:0] count [0:3]; reg [3:0] stopped;
  reg [1:0] w;                                                   // the scheduler: the warps simply take turns
  assign done = &stopped;
  wire [19:0] ins = rom[pc[w]];
  wire [3:0] op = ins[19:16];
  wire go = !rst & !stopped[w];
  wire [7:0] m = mask[w];
  wire [7:0] less; wire [15:0] a [0:7];
  genvar g;
  generate
    for (g = 0; g < 8; g = g + 1) begin : lanes
      lane u(.clk(clk), .warp(w), .run(go & m[g]), .op(op), .rd(ins[15:12]), .ra(ins[11:8]), .rb(ins[7:4]), .imm(ins[7:0]),
             .id(base + {11'd0, w, 3'd0} + g[15:0]), .a(a[g]), .less(less[g]));
    end
  endgenerate
  wire [7:0] next_mask = m & less;
  integer k;
  always @(posedge clk)
    if (rst) begin
      w <= 0; stopped <= 0; issued <= 0; useful <= 0;
      for (k = 0; k < 4; k = k + 1) begin pc[k] <= 0; mask[k] <= 8'hFF; count[k] <= 0; end
    end
    else begin
      w <= w + 2'd1;
      if (go) begin
        issued <= issued + 16'd8;
        useful <= useful + m[0] + m[1] + m[2] + m[3] + m[4] + m[5] + m[6] + m[7];
        pc[w] <= pc[w] + 6'd1;
        case (op)
          4'd6: mask[w] <= next_mask;                            // whoever doesn't fulfil a < b falls asleep
          4'd7: for (k = 0; k < 8; k = k + 1) if (m[k]) out[base[10:0] + {w, 3'd0} + k] <= a[k];
          4'd8: begin                                            // loop: back, as long as somebody is awake and rounds are left
                  count[w] <= count[w] + 8'd1;
                  if (m != 0 & count[w] + 8'd1 < ins[15:8]) pc[w] <= ins[5:0];
                end
          4'd9: mask[w] <= 8'hFF;                                // wake everybody up
          4'd10: stopped[w] <= 1;
          default: ;
        endcase
      end
    end
INIT
endmodule"""

def asm(text):
    words, labels = [], {}
    for ln in text.strip().splitlines():
        t = ln.split("#")[0].replace(",", " ").split()
        if t and t[0].endswith(":"): labels[t.pop(0)[:-1]] = len(words)
        if not t: continue
        op, a = t[0], [int(x[1:]) if x[0] == "r" and x[1:].isdigit() else x for x in t[1:]]
        w = OPS[op] << 16
        if op in ("add", "sub", "mul"): w |= a[0] << 12 | a[1] << 8 | a[2] << 4
        elif op in ("addi", "movi"): w |= a[0] << 12 | int(a[1]) & 255
        elif op == "id": w |= a[0] << 12
        elif op == "keep_lt": w |= a[0] << 8 | a[1] << 4
        elif op == "store": w |= a[0] << 8
        elif op == "loop": w |= int(a[0]) << 8 | labels[a[1]]
        words.append(w)
    return words

# The thread number n has bits yyyyyxxxxxx. x and y are cut out by multiplying (4.12 format: a factor of 1/64 shifts right by 6).
PROGRAM = f"""
        id   r0                 # thread number
        movi r1 0
        addi r1 64              # 64/4096 = 1/64
        mul  r2 r0 r1           # r2 = n / 64 = y
        add  r4 r2 r2           # 2 y
        add  r4 r4 r4
        add  r4 r4 r4
        add  r4 r4 r4
        add  r4 r4 r4
        add  r4 r4 r4           # 64 y
        sub  r0 r0 r4           # x = n - 64 y
        add  r0 r0 r0           # cr = 192 x - 8960, i.e. -2.19 to 0.77 in units of 1/4096
        add  r1 r0 r0
        add  r0 r0 r1           # 6 x
        add  r0 r0 r0
        add  r0 r0 r0
        add  r0 r0 r0
        add  r0 r0 r0
        add  r0 r0 r0           # 192 x
        movi r1 -35             # -35 * 256 = -8960
        add  r0 r0 r1
        add  r1 r4 r4           # ci = 384 y - 4352, i.e. -1.06 to 1.09: first 128 y
        add  r4 r1 r1           # 256 y
        add  r1 r1 r4           # 384 y
        movi r4 -17             # -4352
        add  r1 r1 r4
        movi r2 0               # zr
        movi r3 0               # zi
        movi r7 0               # number of rounds
again:  mul  r4 r2 r2           # zr²
        mul  r5 r3 r3           # zi²
        add  r6 r4 r5
        sub  r4 r4 r5           # zr² - zi²
        movi r5 64              # 4.0 = 16384
        keep_lt r6 r5           # whoever has escaped falls asleep
        addi r7 1
        mul  r3 r2 r3
        add  r3 r3 r3
        add  r3 r3 r1           # zi = 2 zr zi + ci
        add  r2 r4 r0           # zr = zr² - zi² + cr
        loop {ROUNDS} again
        all                     # everybody awake again
        store r7
        end
"""
words = asm(PROGRAM)
init = "".join(f"  initial rom[{k}] = 20'h{w:05x};\n" for k, w in enumerate(words))
sim = Simulator(SRC.replace("INIT", init), top="shader", trace=False, max_events=10 ** 9)
sim["clk"] = 0
clocks = issued = useful = 0
for base in range(0, W * H, 32):
    sim["base"], sim["rst"] = base, 1
    sim.clock("clk")
    sim["rst"] = 0
    while not sim["done"]:
        sim.clock("clk"); clocks += 1
    issued += sim["issued"]; useful += sim["useful"]
out = sim["out"]

s16 = lambda v: max(-32768, min(32767, v))                    # saturate
def model(n):
    x, y = n % 64, n // 64
    cr, ci = s16(192 * x - 8960), s16(384 * y - 4352)
    zr = zi = k = 0
    for _ in range(ROUNDS):
        a, b = s16(zr * zr >> 12), s16(zi * zi >> 12)
        if not s16(a + b) < 16384: break
        k += 1
        zr, zi = s16(a - b + cr), s16(2 * s16(zr * zi >> 12) + ci)
    return k
wrong = sum(out[n] != model(n) for n in range(W * H))
shade = " .,:;-=+*oxOX%$&@#"
for y in range(H):
    print("   " + "".join("#" if out[64 * y + x] == ROUNDS else shade[min(out[64 * y + x], 16)] for x in range(W)))
print(f"{len(words)} instructions of program; {wrong} of {W * H} pixels differ from the model")
print(f"{clocks} clocks, {100 * useful / issued:.0f} % of the lane time did useful work")
```

**The register file**: `r[{warp, ra}]`. Changing the warp costs nothing: it's just two address bits. That's the secret of switching threads in every clock.

**`keep_lt`** shrinks the mask, `loop` checks whether anybody is still awake, `all` wakes everybody up. For this program that's enough. A stack of masks would allow nested branches.

**Saturation** (`lim`): $z^2$ of an escaping thread can leave the range of 16 bits. Without the limit the number would turn negative, and the thread would seem to have come back. Graphics chips can do this in every instruction at no extra cost.

**One instruction, eight results**: the decoder exists once, `lane` eight times. For 32 lanes you'd change *one number*.

**The program** begins with arithmetic: getting x and y from the thread number, without division or shift instructions, only by adding and multiplying by 1/64. Then follows the well-known iteration $z\leftarrow z^2+c$.

**Reading the results.** The Mandelbrot set, drawn by a GPU that you've written yourself. The lane use is below 100 %: at the edge of the set, some threads wait for their neighbours. In real GPUs that's the main loss with irregular programs. The difference between yours and a big one: 100 000 times more lanes, floating point, and fifteen years of work on the compiler. The principle is complete.
:::
