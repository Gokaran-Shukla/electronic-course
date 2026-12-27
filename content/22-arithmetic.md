---
title: "Arithmetic Circuits"
part: Part IV · Digital
focus: ★★☆ Core
time: 7 h
summary: How a chip calculates. The full adder; why the carry is the problem, and three ways to outrun it; subtraction, comparison, shifting; multiplying as adding in a tree, Booth's trick; dividing; floating point in a nutshell. Project - a multiplier-accumulator, the heart of every AI chip, compared in four variants for speed and area.
---

A graphics chip does $10^{14}$ multiplications a second. Behind this there's nothing but AND and XOR, arranged cleverly. This module is about "cleverly".

## 22.1 Adding

**Full adder**: three bits in, two out:

$$s = a\oplus b\oplus c,\qquad c_{out} = ab+c\,(a\oplus b) .$$

$n$ of them in a chain: **ripple-carry adder**. Small, but in the worst case (1111 + 0001) the carry runs through all the positions: the delay grows like $n$. With 64 bits that's far too slow.

**The key**: for each position one knows *at once* whether it

- **generates** a carry: $g_i = a_ib_i$,
- **propagates** one: $p_i = a_i\oplus b_i$.

And for whole blocks too: a block generates if its upper half does, or if the lower half does and the upper one passes it on:

$$\boxed{\;(G,P) = (G_h+P_hG_l,\ P_hP_l)\;}$$

This operation is *associative*. So one can combine in a **tree**: all carries in $\log_2n$ steps. That's a **parallel-prefix adder** (Kogge–Stone, Brent–Kung, Sklansky: different trees with different amounts of wiring). 64 bits need only 6 levels.

:::exercise Prefix adder
Write `kogge_stone(a, b, n)`: lists g, p per bit; then for d = 1, 2, 4, … combine each position i ≥ d with position i − d (all at the same time!). Return (sum modulo 2^n, carry out, number of levels).

```python starter
def kogge_stone(a, b, n):
    g = [(a >> i) & (b >> i) & 1 for i in range(n)]
    p = [((a >> i) ^ (b >> i)) & 1 for i in range(n)]
    levels = 0
    for i in range(1, n):
        g[i] |= p[i] & g[i - 1]
        levels += 1
    carry = [0] + g
    s = sum((p[i] ^ carry[i]) << i for i in range(n))
    return s, carry[n], levels
```

```python solution
def kogge_stone(a, b, n):
    g = [(a >> i) & (b >> i) & 1 for i in range(n)]
    p0 = [((a >> i) ^ (b >> i)) & 1 for i in range(n)]
    p, d, levels = p0[:], 1, 0
    while d < n:
        g, p = ([g[i] | (p[i] & g[i - d]) if i >= d else g[i] for i in range(n)],
                [p[i] & p[i - d] if i >= d else p[i] for i in range(n)])
        d *= 2
        levels += 1
    carry = [0] + g
    s = sum((p0[i] ^ carry[i]) << i for i in range(n))
    return s, carry[n], levels
```

```python tests
import random
random.seed(2)
ok = True
for _ in range(500):
    a, b = random.getrandbits(32), random.getrandbits(32)
    s, c, l = kogge_stone(a, b, 32)
    ok &= (c << 32) + s == a + b
check(ok, "500 random sums with 32 bits")
check(kogge_stone(0xFFFFFFFF, 1, 32) == (0, 1, 5), "the worst case in 5 levels, not 32")
check(kogge_stone(1, 1, 64)[2] == 6, "64 bits: 6 levels")
```

**Line by line.** The new lists are calculated from the *old* ones (on the right-hand side of the assignment), as in hardware, where a level sees the outputs of the one before it. After the first level each position knows about 2 bits, then 4, 8, 16, 32.
:::

**Subtracting**: $a-b = a+\bar b+1$. XOR gates before the second input and a carry-in of 1: the same adder. **Comparing**: subtract and look at sign and overflow. **Shifting**: a tree of multiplexers.

:::quiz single
An adder for 16 bits needs 300 ps as a ripple-carry adder. What would you expect with 32 bits, for ripple carry and for a prefix adder that needs 120 ps for 16 bits?
- [ ] 600 ps and 240 ps
- [x] 600 ps and about 140–150 ps
- [ ] 300 ps and 120 ps
- [ ] 1200 ps and 480 ps
> Linear against logarithmic: only one level more (and longer wires).
:::

## 22.2 Multiplying

As at school: each digit of one number times the other, shifted, added. In binary "times a digit" is an AND. So $n^2$ AND gates and then: *add up n numbers*.

Adding them one after the other would mean $n$ carries running. Better: **carry-save**. A full adder turns three numbers into two (sum and carry) *without* any carry running: constant time! With a tree of these, $n$ numbers are reduced to 2 in about $\log_{1.5}n$ levels (**Wallace tree**), and only at the very end follows one fast adder.

**Booth's trick**: $0111_2 = 8-1$. Recode the multiplier in digits −2, −1, 0, 1, 2 with base 4: half as many rows.

:::exercise Carry-save
Write `csa(a, b, c)`: return (s, k) with s + k = a + b + c, using only bit operations on the whole numbers. And `multiply(a, b, n)`: partial products, reduced by `csa` to two; return (product, number of levels of the tree). In each level, group the numbers in threes; remaining ones are passed on.

```python starter
def csa(a, b, c):
    return a + b, c

def multiply(a, b, n):
    rows = [(a << i) if (b >> i) & 1 else 0 for i in range(n)]
    return sum(rows), n
```

```python solution
def csa(a, b, c):
    return a ^ b ^ c, ((a & b) | (c & (a ^ b))) << 1

def multiply(a, b, n):
    rows = [(a << i) if (b >> i) & 1 else 0 for i in range(n)]
    levels = 0
    while len(rows) > 2:
        new, k = [], 0
        while k + 2 < len(rows):
            new += csa(*rows[k:k + 3])
            k += 3
        rows = new + rows[k:]
        levels += 1
    return sum(rows), levels
```

```python tests
import random
random.seed(5)
s, k = csa(13, 27, 9)
check(s + k == 49 and s == 13 ^ 27 ^ 9, "three numbers become two")
check(all(multiply(a, b, 16)[0] == a * b for a, b in ((random.getrandbits(16), random.getrandbits(16)) for _ in range(200))), "200 products")
check(multiply(3, 5, 16)[1] == 6 and multiply(3, 5, 64)[1] == 10, "16 numbers in 6 levels, 64 in 10")
```

**Line by line.** `csa` is a row of full adders side by side; the carries aren't passed on to the neighbour but given out as a second number, shifted by one. In hardware the final `sum` of two numbers is a prefix adder.
:::

## 22.3 Dividing and the rest

**Division** can't be put into a tree: each digit of the result depends on the ones before it. Simple dividers give 1–2 bits per clock (32 clocks for 32 bits). Fast ones use Newton's method for $1/b$: $x\leftarrow x(2-bx)$ doubles the number of correct digits each time, and needs only multiplications.

**Floating point**: sign, exponent, mantissa: $\pm1.m\cdot2^{e}$. Multiplying: add exponents, multiply mantissas, normalise. *Adding* is harder: shift to the same exponent, add, normalise again, round. For AI one uses short formats, 16, 8 or even 4 bits, because the area of a multiplier grows with the *square* of the bits: a multiplier with 8 bits is about 9 times smaller than one with 24 (the mantissa of a 32-bit number).

:::quiz multi
Which statements are correct?
- [x] The same adder serves signed and unsigned numbers
- [x] In a carry-save adder the delay doesn't depend on the word length
- [ ] A divider can be made as fast as a multiplier by a tree
- [x] Halving the word length reduces the area of a multiplier to about a quarter
> That's why AI chips calculate with few bits.
:::

## Challenge questions

1. **Approximate or saturated?** When adding audio samples, 32767 + 1 must not become −32768. What does one do?

:::answer Answer
**Saturation**: on overflow, output the largest or smallest value. In hardware: overflow detection and a multiplexer. The wrap-around would be a loud crack; saturation is a slight distortion. All signal processors have such instructions. For addresses and counters, on the other hand, one wants the wrap-around.
:::

2. **Constant times.** How does one multiply by 255 or by 10 without a multiplier?

:::answer Answer
$255x = (x\ll8)-x$: one subtraction. $10x = (x\ll3)+(x\ll1)$: one addition. Shifts by a constant are only wires and cost nothing. A synthesis program does that by itself: `x * 10` in Verilog doesn't become a multiplier.
:::

## Plan your project: the heart of an AI chip

A multiply–accumulate unit (MAC): $acc\leftarrow acc+a\cdot b$ with 4-bit inputs and a 10-bit accumulator. Build in Verilog (a) the ripple-carry version, (b) one with carry-save. Let the course's chip tool (*tinychip*) synthesise both, and compare area, clock rate and power. Check against Python with random numbers.

**What to build.** (1) Two modules with the same ports. (2) A test bench with the same random inputs. (3) `Chip(...)` without the layout: only up to the netlist and timing.

**Milestones.** Both correct. Understand which is better, and why the difference is small at 4 bits.

:::answer Full solution with line-by-line explanation
```python
from tinyverilog import simulate
from tinychip import Chip
from tinycells import width

PORTS = "(input clk, input rst_n, input [3:0] a, input [3:0] b, output reg [9:0] acc);"
END = "\n  always @(posedge clk) if (!rst_n) acc <= 0; else acc <= next;\nendmodule\n"

RIPPLE = "module mac" + PORTS + """
  wire [9:0] next;
  wire [7:0] r0 = b[0] ? {4'b0, a} : 8'b0, r1 = b[1] ? {3'b0, a, 1'b0} : 8'b0;
  wire [7:0] r2 = b[2] ? {2'b0, a, 2'b0} : 8'b0, r3 = b[3] ? {1'b0, a, 3'b0} : 8'b0;
  assign next = acc + (((r0 + r1) + r2) + r3);        // four additions one after the other""" + END

SAVE = "module mac" + PORTS + """
  wire [9:0] next;
  wire [9:0] r0 = {6'b0, a & {4{b[0]}}}, r1 = {5'b0, a & {4{b[1]}}, 1'b0};
  wire [9:0] r2 = {4'b0, a & {4{b[2]}}, 2'b0}, r3 = {3'b0, a & {4{b[3]}}, 3'b0};
  wire [9:0] s1 = r0 ^ r1 ^ r2, m1 = (r0 & r1) | (r2 & (r0 ^ r1)), c1 = {m1[8:0], 1'b0};
  wire [9:0] s2 = s1 ^ c1 ^ r3, m2 = (s1 & c1) | (r3 & (s1 ^ c1)), c2 = {m2[8:0], 1'b0};
  wire [9:0] s3 = s2 ^ c2 ^ acc, m3 = (s2 & c2) | (acc & (s2 ^ c2)), c3 = {m3[8:0], 1'b0};
  assign next = s3 + c3;                              // only here does a carry run""" + END

TB = """
module tb;
  reg clk = 0, rst_n = 0; reg [3:0] a = 0, b = 0; wire [9:0] acc;
  integer k, seed = 3, model = 0, errors = 0;
  mac dut(clk, rst_n, a, b, acc);
  always #5 clk = ~clk;
  initial begin
    @(negedge clk); @(negedge clk); rst_n = 1;
    for (k = 0; k < 1000; k = k + 1) begin
      a = $random(seed); b = $random(seed);
      model = (model + a * b) % 1024;
      @(negedge clk);
      if (acc !== model) errors = errors + 1;
    end
    $display("1000 steps, %0d errors", errors); $finish;
  end
endmodule"""

for name, src in (("ripple carry", RIPPLE), ("carry save", SAVE)):
    print(f"{name}: {simulate(src + TB).strip()}")
    c = Chip(src, top="mac", period=3.0)
    c.synthesize(); c.map_cells(); c.buffer(); c.place(); c.clock_tree(); c.route(); c.timing(); c.power()
    area = sum(n * width(k) * 0.5 * 4 for k, n in c.kinds.items())
    print(f"   {sum(c.kinds.values())} cells, area {area:.0f} um², fastest clock {c.fmax:.0f} MHz, power {sum(c.power_uw.values()) if isinstance(c.power_uw, dict) else sum(c.power_uw):.0f} uW at 333 MHz")
```

**`RIPPLE`** adds one row after the other; each `+` is a chain. **`SAVE`** collects all five numbers (four rows and the accumulator) with three carry-save stages, and needs one real addition.

**The test bench** contains the model: one line of ordinary arithmetic. The comparison with `!==` also notices unknown values (x).

**The chip tool** goes through synthesis, placement and routing, and measures the slowest path including the wires. You'll build all these steps yourself in Part V.

**Reading the results.** Carry-save needs more gates in this naive form, and is only a little faster: with 4 bits, the ripple chains overlap (while the first is still running, the second begins), and the last addition remains in both. The advantage grows with the word length, since the tree grows logarithmically. *Always measure*: with small numbers the simple solution is often the best one.
:::
