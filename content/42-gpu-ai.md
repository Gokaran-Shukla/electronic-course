---
title: "Graphics Chips and AI Accelerators"
part: Part VII · Inside a Computer
focus: ★★★ Essential
time: 7 h
summary: Why a graphics chip multiplies a hundred times more than a processor, on the same area. Many simple units under one command; the path of a triangle to the pixel; the systolic array, in which data flow through a field of multipliers like blood; short number formats and their adders; why memory, not calculation, sets the limit. Project - a systolic array in Verilog that multiplies matrices, checked and turned into a layout.
---

A processor core uses 95 % of its area and energy to find out *what* it should do next. If one does the same thing with a million data, this effort is wasted. That's the idea behind graphics chips (GPU) and AI accelerators.

## 42.1 One command, many hands

**SIMD** (*single instruction, multiple data*): one instruction is fetched and decoded once, and executed by 32 or 64 calculating units at the same time. A GPU has some hundred such groups: over 10 000 units.

What if the data need different branches (`if`)? A **mask**: one bit per unit says whether it takes part. First all execute the `then` branch (some are asleep), then all the `else` branch. Both cost time.

**Waiting** is bridged by quantity: each group has 16–64 *threads* ready. If one waits for memory (500 clocks!), the next one runs. No branch prediction, no reordering, small caches. In return a huge register file: up to 20 MB on the whole chip, more than all the caches.

| | processor | GPU |
|---|---|---|
| goal | one task as fast as possible | as many tasks as possible |
| units | 100 | 10 000 |
| clock | 5 GHz | 2 GHz |
| memory bandwidth | 100 GB/s | 1–10 TB/s |
| useful share of the energy | a few % | 30–50 % |

:::exercise Masks
Write `simd_if(x, cond, then, other)`: execute `then` for the elements with cond(x) true and `other` for the rest, the way a SIMD unit does: *each function is called once with the entire vector* (NumPy), and the mask chooses. If no element needs a branch, it must not be executed at all. Return (result, number of branches executed).

```python starter
import numpy as np

def simd_if(x, cond, then, other):
    r = np.where(cond(x), then(x), other(x))
    return r, 2
```

```python solution
import numpy as np

def simd_if(x, cond, then, other):
    m = cond(x)
    r, n = np.zeros(len(x)), 0
    if m.any():
        r = np.where(m, then(x), r)
        n += 1
    if not m.all():
        r = np.where(m, r, other(x))
        n += 1
    return r, n
```

```python tests
import numpy as np
x = np.array([1.0, -2.0, 3.0, -4.0])
r, n = simd_if(x, lambda v: v > 0, lambda v: v * 10, lambda v: -v)
check_close(r, [10, 2, 30, 4], "both branches"); check(n == 2, "both cost time")
r, n = simd_if(np.abs(x), lambda v: v > 0, lambda v: v * 10, lambda v: -v)
check_close(r, [10, 20, 30, 40], "all agree"); check(n == 1, "then only one branch runs")
r, n = simd_if(-np.abs(x), lambda v: v > 0, lambda v: v * 10, lambda v: -v)
check(n == 1 and r[0] == 1.0, "likewise if nobody wants the first one")
```

**Line by line.** For the programmer it looks as if each element ran its own program. The hardware pays for both branches as soon as they disagree. So one sorts the data beforehand if possible, such that neighbours take the same way.
:::

## 42.2 From the triangle to the pixel

What the name "graphics" stands for. A picture consists of some million triangles, 60 to 240 times a second:

1. **Vertex stage**: turn and move each corner: a 4 × 4 matrix times a vector.
2. **Rasteriser** (fixed circuit): which pixels lie inside? For each edge the sign of $E = (x-x_0)\Delta y-(y-y_0)\Delta x$. Moving on by a pixel only means adding $\Delta y$: *no multiplication*. So 16 pixels per clock are tested with nothing but adders.
3. **Depth test**: is something nearer already there? A comparison per pixel with the **Z-buffer**.
4. **Pixel stage** (shader): colour, light, textures. Texture units read 4 to 8 neighbouring points and average them: circuits of their own.
5. **Framebuffer**: the finished picture in memory, from where the display controller fetches it (Module 44).

The programmable stages 1 and 4 used to be separate; today they're the same units. When researchers noticed that one can also do physics with them, the GPU became a universal calculating machine.

:::quiz single
Why is the rasteriser still a fixed circuit, when nearly everything else is programmable?
- [x] It's so simple that adders and comparators do it hundreds of times more economically than a program
- [ ] Nobody has written the program yet
- [ ] Triangles can't be calculated in software
- [ ] Because of patents
> Fixed functions pay off where the task never changes.
:::

## 42.3 The systolic array

Neural networks consist almost entirely of matrix multiplications: $C_{ij} = \sum_kA_{ik}B_{kj}$. With normal units, *each* multiplication fetches two numbers from registers and writes one back: ten times the energy of the multiplication itself.

The idea (Kung and Leiserson, 1978; used in Google's TPU): a field of $n\times n$ cells. Each has a multiplier, an adder and three registers. In each clock:

$$c\leftarrow c+a\cdot b,\qquad a\to\text{to the right neighbour},\qquad b\to\text{to the neighbour below}.$$

The rows of $A$ come in from the left, the columns of $B$ from above, each delayed by one clock against the previous one. So $a_{ik}$ and $b_{kj}$ meet *exactly* in the cell $(i,j)$. A number is fetched from memory **once** and used $n$ times. No addresses, no control inside, only short wires. After $3n-2$ clocks everything is finished.

A field of 256 × 256 executes 65 536 multiplications per clock.

:::exercise When do they meet?
In the array with the element $a_{ik}$ entering row i at the clock $i+k$ (at column 0) and moving one column per clock, and $b_{kj}$ entering column j at the clock $j+k$: write `meet(i, j, k)`: the clock at which a_ik and b_kj are in the cell (i, j), as a tuple of both times. `clocks(n)`: the number of clocks until the last cell has finished; `use(n, m)`: the share of the units that are busy on average if m matrices follow each other directly (each new one n clocks after the previous one).

```python starter
def meet(i, j, k):
    return i + k, j + k

def clocks(n):
    return n * n

def use(n, m):
    return 1.0
```

```python solution
def meet(i, j, k):
    return i + k + j, j + k + i

def clocks(n):
    return meet(n - 1, n - 1, n - 1)[0] + 1

def use(n, m):
    return m * n ** 3 / (n * n * (clocks(n) + (m - 1) * n))
```

```python tests
check(all(len(set(meet(i, j, k))) == 1 for i in range(5) for j in range(5) for k in range(5)), "they always meet at the same time")
check(clocks(2) == 4 and clocks(256) == 766, "3n − 2 clocks")
check_close(use(4, 1), 0.4, "a single small matrix: 40 % busy")
check(use(256, 100) > 0.97, "in a steady stream practically all the time")
```

**Line by line.** $a$ needs $j$ steps to the right, $b$ needs $i$ steps down: both are there at $i+j+k$. The symmetric formula is the proof that the array works. The weakness: filling and emptying. For small matrices or irregular shapes the array is badly used.
:::

## 42.4 Fewer bits

The area of a multiplier grows with the square of the bits. For *training* 16 bits are enough (**bfloat16**: 8 bits of exponent, 7 of mantissa: the range of a 32-bit number with little precision). For *using* a network, 8 or 4 bits.

| Operation | Energy (about, 7 nm) |
|---|---|
| multiply 8-bit integers | 0.07 pJ |
| multiply 16-bit floating point | 0.3 pJ |
| multiply 32-bit floating point | 1.3 pJ |
| read 8 bytes from a small SRAM | 1–2 pJ |
| read 8 bytes from HBM | 200 pJ |

The accumulator needs *more* bits than the inputs: $2\cdot8+\log_2n$.

## 42.5 The memory wall

$$\text{attainable speed} = \min\left(\text{peak},\ \text{bandwidth}\times\frac{\text{operations}}{\text{byte}}\right)$$

(**roofline**). If a program does only 2 operations per byte fetched, then at 3 TB/s it can never do more than 6 Tera operations, even if the chip could do 1000. That's why HBM stacks sit around every AI chip (Module 40), and cost more than the chip itself.

New ideas: calculating *inside* the memory: the weights are stored as conductances, voltages are applied, and Ohm's and Kirchhoff's laws do multiplication and addition (Modules 1 and 2!). The difficulty is the accuracy of the analog values and the converters at the edge.

:::quiz multi
Which statements are correct?
- [x] A GPU hides waiting for memory by switching to other threads
- [x] In a systolic array each number is fetched once and used many times
- [ ] More calculating units always make a program faster
- [x] The accumulator of an 8-bit multiplier needs far more than 8 bits
> If the bandwidth is the limit, additional units are of no use.
:::

## Challenge questions

1. **How much is a watt?** A chip does 500 · 10¹² operations with 8 bits per second at 300 W. How much energy per operation, and how does it compare with the multiplier alone?

:::answer Answer
0.6 pJ per operation, against about 0.1 pJ for multiplier and adder. So "only" a factor of 6 is lost for data transport, control and leakage. In a general processor it's a factor of 100 to 1000. That's the whole reason for special chips. The brain gets along with some 10 fJ per synaptic event.
:::

2. **Zeros.** In many networks half of the values are zero. How can a chip use that, and what makes it difficult?

:::answer Answer
Simple: if an input is 0, don't switch the multiplier (*zero gating*): saves energy, not time. Difficult: *skip* zeros, so that the unit does something useful instead. For this one must store the positions of the non-zeros, and pair the right partners, and then the units have different amounts of work. In a systolic array with its rigid beat that's nearly impossible, so sparse accelerators have more flexible networks, which cost area themselves.
:::

## Plan your project: a systolic array

Build a 3 × 3 array in Verilog with 4-bit inputs and 10-bit accumulators. Test it with 200 random pairs of matrices, and let *tinychip* determine the area and clock rate of a single cell.

**What to build.** (1) The cell. (2) The array with `generate`. (3) The staggered feeding. (4) Comparison with NumPy. (5) One cell as a chip.

**Milestones.** All products correct, one matrix after the other without a pause.

:::answer Full solution with line-by-line explanation
```python
import numpy as np
from tinychip import Chip
from tinyverilog import Simulator

CELL = """
module mac_cell(input clk, input clear, input [3:0] ain, input [3:0] bin, output reg [3:0] a, output reg [3:0] b, output reg [9:0] c);
  wire [7:0] p = {4'b0, ain & {4{bin[0]}}} + {3'b0, ain & {4{bin[1]}}, 1'b0} + {2'b0, ain & {4{bin[2]}}, 2'b0} + {1'b0, ain & {4{bin[3]}}, 3'b0};
  always @(posedge clk) begin
    a <= ain; b <= bin;                                 // pass on to the neighbours
    c <= (clear ? 10'd0 : c) + {2'b0, p};               // the first product of a new matrix replaces the old sum
  end
endmodule
"""
ARRAY = CELL + """
module array #(parameter N = 3)(input clk, input [4*N-1:0] left, input [4*N-1:0] top, input start, output [10*N*N-1:0] result);
  wire [3:0] h [0:N*(N+1)-1];  wire [3:0] v [0:N*(N+1)-1];
  reg [2*N-1:0] go;                                     // the start signal travels along the diagonals
  always @(posedge clk) go <= {go[2*N-2:0], start};
  wire [2*N:0] clr = {go, start};
  genvar i, j;
  generate
    for (i = 0; i < N; i = i + 1) begin : edge_
      assign h[i*(N+1)] = left[4*i +: 4];
      assign v[i] = top[4*i +: 4];
    end
    for (i = 0; i < N; i = i + 1) begin : row
      for (j = 0; j < N; j = j + 1) begin : col
        mac_cell u(.clk(clk), .clear(clr[i+j]), .ain(h[i*(N+1)+j]), .bin(v[i*N+j]), .a(h[i*(N+1)+j+1]), .b(v[(i+1)*N+j]), .c(result[10*(i*N+j) +: 10]));
      end
    end
  endgenerate
endmodule
"""
N, rng = 3, np.random.default_rng(0)
pairs = [(rng.integers(0, 16, (N, N)), rng.integers(0, 16, (N, N))) for _ in range(200)]
sim = Simulator(ARRAY, top="array", trace=False)
sim["clk"], sim["left"], sim["top"], sim["start"] = 0, 0, 0, 1
sim.clock("clk", 3 * N)                                     # flush: after switching on, all registers are unknown

def feed(t):
    """What enters at the clock t: row i of A and column j of B are delayed by i and j clocks."""
    left = top = 0
    for q in range(N):
        m, k = divmod(t - q, N)
        if 0 <= m < len(pairs):
            left |= int(pairs[m][0][q, k]) << 4 * q
            top |= int(pairs[m][1][k, q]) << 4 * q
    return left, top

wrong, seen = 0, np.zeros((len(pairs), N, N), int)
total = N * len(pairs) + 2 * N
for t in range(total):
    sim["left"], sim["top"] = feed(t)
    sim["start"] = int(t % N == 0 and t // N < len(pairs))
    sim.clock("clk")
    r = sim["result"]
    for i in range(N):
        for j in range(N):                                  # cell (i, j) has finished matrix m after the clock m N + (N - 1) + i + j
            m, rest = divmod(t - (N - 1) - i - j, N)
            if rest == 0 and 0 <= m < len(pairs):
                seen[m, i, j] = r >> 10 * (i * N + j) & 1023
for m, (A, B) in enumerate(pairs):
    wrong += int((seen[m] != (A @ B) % 1024).sum())
print(f"{len(pairs)} products of {N} x {N} matrices in {total} clocks: {wrong} wrong values")
print(f"{len(pairs) * N ** 3 / total / N ** 2 * 100:.0f} % of all multipliers busy on average")

c = Chip(CELL, top="mac_cell", period=2.5)
c.synthesize(); c.map_cells(); c.buffer(); c.place(); c.clock_tree(); c.route(); c.timing(); c.power()
area = c.W * c.H
print(f"one cell: {sum(c.kinds.values())} gates, {area:.0f} um², {c.fmax:.0f} MHz, {sum(c.power_uw):.0f} uW")
print(f"on 1 cm² there would be room for {1e8 / area / 1e3:.0f} thousand of them: {1e8 / area * c.fmax * 1e6 / 1e12:.0f} million million multiplications per second, "
      f"at {1e8 / area * sum(c.power_uw) / 1e6 * c.fmax / 400:.0f} W")
```

**The cell** (`mac_cell`, since `cell` alone is a reserved word in Verilog) multiplies by adding four shifted rows, adds up, and passes its inputs on. Not a single control signal, except `clear`.

**`clear`** runs along the diagonals with a delay of $i+j$, exactly like the data: each cell gets the order "new matrix" together with the first pair of it. So the next matrix can follow without a gap.

**`feed`**: row $i$ starts $i$ clocks later. This staggering is the only thing the outside has to take care of.

**Reading the results.** 200 matrices leave the array, one every three clocks. The estimate for a square centimetre shows what's behind the big numbers in the news: even in this old invented process there would be tens of thousands of cells. A modern process packs about a hundred times as many, and runs them faster. What the estimate leaves out: memory, wires, supply. That's where the difficulty lies, not in multiplying.
:::
