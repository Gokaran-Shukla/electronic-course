---
title: "A Complete GPU I: The Graphics Pipeline"
part: Part VII · Inside a Computer
focus: ★★★ Essential
time: 8 h
summary: Every block of a graphics chip that turns triangles into pictures. The command processor; geometry units; the rasteriser with its edge functions and tiles; early depth tests that avoid work; texture units, the memory's best customers; blending and compression; ray tracing units; the video engine. Project - a rasteriser with depth buffer in Verilog that draws overlapping triangles.
---

Module 42 showed the idea: many simple units under one command. Now you take a graphics chip apart completely. This module follows a *picture* through the chip, the next one a *calculation*. The [GPU map](../computer.html?map=gpu) shows all blocks on one drawing.

## 46.1 The chip from above

A large GPU has some 80 billion transistors on 600–800 mm². From the outside to the inside:

- **PCI Express interface** and **command processor**: read orders from main memory.
- **Clusters** (*GPC*): 6–12 pieces, each with its own rasteriser.
- In each cluster **processing blocks** (*SM*, *compute unit*): 60–200 on the whole chip. In each block: 128 calculating units, registers, a small cache, 4 texture units, 1 ray tracing unit.
- **ROPs** (*raster operations*): depth test and blending, 100–200 pixels per clock.
- **L2 cache** in slices, one per memory channel, and a **crossbar** that connects everybody with everybody.
- **Memory controllers**: 8–12 channels of GDDR or HBM.
- **Display and video engines**.

If a block is faulty, it's switched off, and the chip is sold as the next smaller model (Module 34).

## 46.2 Orders and geometry

The program on the processor doesn't draw anything itself. It writes a list of commands into a **ring buffer** in memory: "use this program, these textures, draw 30 000 triangles". Then it writes the new end position to a **doorbell** register. The **command processor** (a small RISC-V or similar core) fetches the list and distributes the work.

**Vertex stage**: for each corner a matrix times a vector gives $(x,y,z,w)$; then division by $w$ (perspective: things far away get smaller). Corners shared by several triangles are calculated only once: a small cache remembers the last ones.

**Throwing away**, before it costs anything: triangles outside the picture (*clipping*), those seen from behind (*backface culling*: the sign of the area), and those so small that they hit no pixel.

## 46.3 The rasteriser

For each edge from $(x_0,y_0)$ to $(x_1,y_1)$ the **edge function**

$$E(x,y) = (x-x_0)(y_1-y_0)-(y-y_0)(x_1-x_0)$$

is positive on one side and negative on the other. A pixel is inside if all three have the same sign. And $E$ is linear:

$$E(x+1,y) = E+\Delta y,\qquad E(x,y+1) = E-\Delta x .$$

So after the start only additions. In hardware: first **coarse**: is the 8 × 8 tile touched at all? Then **fine**: 64 pixels at once, each with its own small adder.

**Barycentric coordinates** fall out for free: $E_i$ divided by the area gives the weights with which depth, colour and texture position are interpolated between the corners.

**The rule for edges.** Two triangles share an edge. Each pixel exactly on it must belong to *exactly one* of them, otherwise there are gaps or double pixels. Rule (*top-left rule*): it belongs to the triangle for which this edge is a left or an upper one. As a circuit: subtract 1 at the other edges.

:::exercise Edge functions
Write `inside(tri, x, y)`: `tri` is a list of three integer corners in such an order that E is positive inside. Take E > 0, or E = 0 on a "top-left" edge. With E as above, an edge (dx, dy) = (x1−x0, y1−y0) counts as top-left if dy > 0, or dy = 0 and dx < 0. And `cover(tri, w, h)`: the set of covered pixels.

```python starter
def inside(tri, x, y):
    for k in range(3):
        (x0, y0), (x1, y1) = tri[k], tri[(k + 1) % 3]
        if (x - x0) * (y1 - y0) - (y - y0) * (x1 - x0) < 0:
            return False
    return True

def cover(tri, w, h):
    return {(x, y) for x in range(w) for y in range(h) if inside(tri, x, y)}
```

```python solution
def inside(tri, x, y):
    for k in range(3):
        (x0, y0), (x1, y1) = tri[k], tri[(k + 1) % 3]
        dx, dy = x1 - x0, y1 - y0
        e = (x - x0) * dy - (y - y0) * dx
        owner = dy > 0 or (dy == 0 and dx < 0)
        if e < 0 or (e == 0 and not owner):
            return False
    return True

def cover(tri, w, h):
    return {(x, y) for x in range(w) for y in range(h) if inside(tri, x, y)}
```

```python tests
def turn(t):
    (ax, ay), (bx, by), (cx, cy) = t
    return t if (cx - ax) * (by - ay) - (cy - ay) * (bx - ax) > 0 else [t[0], t[2], t[1]]
A, B, C, D = (0, 0), (10, 0), (10, 10), (0, 10)
one, two = cover(turn([A, B, C]), 12, 12), cover(turn([A, C, D]), 12, 12)
check(len(one & two) == 0, "no pixel twice on the common edge")
check(len(one | two) == 100, "and no gap: the square has exactly 100 pixels")
import random
random.seed(3)
ok = True
for _ in range(60):
    p, q, r, s = [(random.randrange(16), random.randrange(16)) for _ in range(4)]
    area = lambda a, b, c: (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])
    if area(p, q, r) * area(p, q, s) < 0:                  # r and s lie on opposite sides of the edge p-q
        ok &= not (cover(turn([p, q, r]), 16, 16) & cover(turn([p, q, s]), 16, 16))
check(ok, "random neighbours never overlap")
```

**Line by line.** For the neighbour the common edge runs in the *opposite* direction: `dy > 0` becomes `dy < 0`. So exactly one of the two is the owner. Without this rule, transparent surfaces show dark lines along all inner edges, since these pixels are mixed twice.
:::

## 46.4 Depth: the cheapest pixel is one that isn't drawn

The **Z-buffer** remembers the depth of the nearest surface for each pixel. Test *before* the expensive colour calculation (**early Z**). Better still: for each 8 × 8 tile remember the *farthest* depth (**hierarchical Z**): if a new triangle lies behind it, 64 pixels are thrown away with a single comparison. Games therefore draw from front to back.

Neighbouring depths lie on a plane. So a tile is stored as three numbers instead of 64 (**compression**): the memory bandwidth is the bottleneck, not calculating.

:::quiz single
A scene is drawn once from back to front and once from front to back. The picture is identical. Why is the second one faster?
- [ ] The matrices are simpler
- [x] Hidden pixels fail the depth test before their colour is calculated
- [ ] The triangles get smaller
- [ ] The display reads faster
> With back to front, each covered pixel is calculated completely and then painted over (*overdraw*).
:::

## 46.5 Textures, blending, rays, video

**Texture unit.** A pixel program asks for the colour at $(u,v)$. The unit calculates the addresses, fetches the 4 neighbouring points and mixes them: $c = (1-a)(1-b)c_{00}+a(1-b)c_{10}+(1-a)b\,c_{01}+ab\,c_{11}$ (**bilinear**), and that on two levels of detail (**mipmaps**: the picture in half, quarter, eighth size …; trilinear: 8 points). Textures are stored in compressed form (4–8 bits per pixel instead of 32) and in small squares instead of lines, so that neighbours in *both* directions lie in the same cache line. In software each access would be some 50 instructions.

**ROP**: writes the finished colours, mixes transparent ones ($c = \alpha c_{new}+(1-\alpha)c_{old}$), smooths edges (several samples per pixel).

**Ray tracing unit.** Which triangle does a ray hit first? The scene is packed into a tree of boxes (**BVH**). The unit walks through the tree: box test (6 subtractions, 6 multiplications, comparisons: does the ray enter all three slabs before it leaves the first?), then the triangle test. As a fixed circuit it does several hundred million rays per second, about ten times what the shader units could do.

**AI units** in graphics: calculate the picture in low resolution and with little light, let a neural network enlarge and denoise it. Cheaper than calculating every pixel.

**Video engine**: fixed circuits for H.264, HEVC and AV1: searching for movements, transforms, entropy coding. A film then costs a few watts instead of fifty.

:::exercise Texture filter
Write `bilinear(tex, u, v)`: `tex` is a list of rows (values), u, v in texel units, where the *centre* of texel (i, j) lies at (i + 0.5, j + 0.5). At the edges the outermost texel continues.

```python starter
def bilinear(tex, u, v):
    return tex[int(v)][int(u)]
```

```python solution
from math import floor

def bilinear(tex, u, v):
    h, w = len(tex), len(tex[0])
    u, v = u - 0.5, v - 0.5
    i, j = floor(u), floor(v)
    a, b = u - i, v - j
    get = lambda x, y: tex[min(max(y, 0), h - 1)][min(max(x, 0), w - 1)]
    top = (1 - a) * get(i, j) + a * get(i + 1, j)
    low = (1 - a) * get(i, j + 1) + a * get(i + 1, j + 1)
    return (1 - b) * top + b * low
```

```python tests
T = [[0, 10], [20, 30]]
check(bilinear(T, 0.5, 0.5) == 0 and bilinear(T, 1.5, 1.5) == 30, "at the centres: the values themselves")
check_close(bilinear(T, 1.0, 1.0), 15, "in the middle: the mean of all four")
check_close(bilinear(T, 1.0, 0.5), 5, "between two")
check_close([bilinear(T, 0.0, 0.0), bilinear(T, 2.0, 2.0)], [0, 30], "at the edge")
```

**Line by line.** The shift by half a texel is the usual mistake: without it the picture moves by half a pixel each time it's enlarged or reduced. In hardware: 3 mixers per channel, each with *one* multiplication: $p+a(q-p)$.
:::

:::quiz multi
Which statements are correct?
- [x] The rasteriser needs only additions per pixel after the setup of the triangle
- [x] Mipmaps avoid flicker of distant surfaces and save memory bandwidth
- [ ] The Z-buffer sorts the triangles by distance
- [x] Ray tracing units walk through a tree of boxes
> It sorts nothing. It only compares, pixel by pixel.
:::

## Challenge questions

1. **Phones do it differently.** Graphics units in phones first sort all triangles by tiles (*tile-based rendering*), and then draw tile after tile. What for?

:::answer Answer
Colour and depth of a tile (32 × 32 pixels) fit into a small SRAM on the chip. All the reading, comparing and mixing happens there; only the finished tile is written to main memory, *once*. Depth needn't be written at all. This saves most of the memory traffic, which costs 100 times as much energy as calculating (Module 31). The price: all triangles must be stored in between. For very fine geometry this gets expensive, hence large graphics cards, with their fast memories, draw directly.
:::

2. **How much bandwidth?** 4K, 120 pictures per second, each pixel is drawn 3 times on average, each time 4 bytes of depth are read and written, 4 bytes of colour written and 8 bytes of textures read. How much is that, and how does the chip manage?

:::answer Answer
$8.3\cdot10^6\cdot120\cdot3\cdot(4+4+4+8) = 60$ GB/s for the simplest case. Real games use 5 to 10 intermediate pictures with 8 bytes per pixel: many hundred GB/s. Remedies: lossless compression of colour and depth (factor 2–4), large caches, hierarchical Z, rendering fewer pixels and enlarging them with a neural network. That's why graphics cards have ten times the bandwidth of a processor.
:::

## Plan your project: draw triangles in hardware

Build in Verilog: setup of a triangle, a scanner over the picture (one pixel per clock), inside test with the edge functions, interpolation of the depth as a plane, Z-buffer and framebuffer. Draw a scene with triangles that penetrate each other, and compare with a model in Python.

**What to build.** (1) Setup: compute in Python what the "driver" would do. (2) The incremental scanner with adders only. (3) Z test. (4) Picture as text.

**Milestones.** Pixel by pixel equal to the model; number of pixels saved by the early test.

:::answer Full solution with line-by-line explanation
```python
import random
from tinyverilog import Simulator

W, H = 64, 24
SRC = """
module raster(input clk, input clear, input start,
              input signed [23:0] e0, input signed [23:0] e1, input signed [23:0] e2,          // edge functions at (0,0)
              input signed [11:0] ax0, input signed [11:0] ax1, input signed [11:0] ax2,       // change for one step in x
              input signed [11:0] ay0, input signed [11:0] ay1, input signed [11:0] ay2,       // and in y
              input signed [31:0] z0, input signed [23:0] zx, input signed [23:0] zy,          // depth as a plane, 8 fractional bits
              input [3:0] colour, output reg busy, output reg [15:0] drawn, output reg [15:0] hidden);
  reg [3:0] frame [0:1535]; reg [15:0] zbuf [0:1535];
  reg [5:0] x; reg [4:0] y;
  reg signed [23:0] r0, r1, r2, p0, p1, p2;            // values at the beginning of the line, and at the current pixel
  reg signed [31:0] rz, pz;
  wire in = !p0[23] & !p1[23] & !p2[23];               // the sign bits decide: nothing but three inverters and an AND
  wire [15:0] depth = pz[23:8];
  wire [10:0] at = {y, x};
  wire near = depth < zbuf[at];
  integer k;
  always @(posedge clk)
    if (clear) begin
      busy <= 0; drawn <= 0; hidden <= 0;
      for (k = 0; k < 1536; k = k + 1) begin frame[k] <= 0; zbuf[k] <= 16'hFFFF; end
    end
    else if (start) begin
      busy <= 1; x <= 0; y <= 0;
      r0 <= e0; r1 <= e1; r2 <= e2; p0 <= e0; p1 <= e1; p2 <= e2; rz <= z0; pz <= z0;
    end
    else if (busy) begin
      if (in & near) begin frame[at] <= colour; zbuf[at] <= depth; drawn <= drawn + 1; end
      if (in & !near) hidden <= hidden + 1;
      if (x == 6'd63) begin                            // next line: only additions
        x <= 0; y <= y + 5'd1;
        r0 <= r0 + ay0; r1 <= r1 + ay1; r2 <= r2 + ay2; rz <= rz + zy;
        p0 <= r0 + ay0; p1 <= r1 + ay1; p2 <= r2 + ay2; pz <= rz + zy;
        if (y == 5'd23) busy <= 0;
      end
      else begin x <= x + 6'd1; p0 <= p0 + ax0; p1 <= p1 + ax1; p2 <= p2 + ax2; pz <= pz + zx; end
    end
endmodule"""

def setup(tri):
    """The work of the driver or the setup unit: corners (x, y, depth) -> start values and steps."""
    a, b, c = tri
    area = (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])
    if area == 0: return None
    if area < 0: b, c, area = c, b, -area
    e, ax, ay = [], [], []
    for p, q in ((a, b), (b, c), (c, a)):
        dx, dy = q[0] - p[0], q[1] - p[1]
        own = dy > 0 or (dy == 0 and dx < 0)
        e.append(-p[0] * dy + p[1] * dx - (0 if own else 1))                     # top-left rule: subtract 1 at the other edges
        ax.append(dy); ay.append(-dx)
    # depth plane: z = z0 + zx x + zy y through the three corners
    ux, uy, uz, vx, vy, vz = b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]
    det = ux * vy - uy * vx
    zx, zy = (uz * vy - vz * uy) * 256 // det, (vz * ux - uz * vx) * 256 // det
    return e, ax, ay, a[2] * 256 - zx * a[0] - zy * a[1], zx, zy

sim = Simulator(SRC, top="raster", trace=False)
sim["clk"], sim["start"], sim["clear"] = 0, 0, 1
sim.clock("clk", 2)
sim["clear"] = 0
frame, zbuf, clocks = [[0] * W for _ in range(H)], [[65535] * W for _ in range(H)], 0

def draw(tri, colour):
    global clocks
    s = setup(tri)
    if s is None: return
    e, ax, ay, z0, zx, zy = s
    for k in range(3): sim[f"e{k}"], sim[f"ax{k}"], sim[f"ay{k}"] = e[k], ax[k], ay[k]
    sim["z0"], sim["zx"], sim["zy"], sim["colour"], sim["start"] = z0, zx, zy, colour, 1
    sim.clock("clk")
    sim["start"] = 0
    while sim["busy"]: sim.clock("clk"); clocks += 1
    for y in range(H):                                      # the model
        for x in range(W):
            if all(e[k] + ax[k] * x + ay[k] * y >= 0 for k in range(3)):
                z = (z0 + zx * x + zy * y) >> 8 & 0xFFFF
                if z < zbuf[y][x]: zbuf[y][x], frame[y][x] = z, colour

# two triangles that pass through each other, and a small one in front of everything
draw([(2, 2, 1000), (58, 6, 9000), (10, 22, 3000)], 1)
draw([(60, 1, 1000), (4, 12, 8000), (54, 22, 3000)], 2)
draw([(28, 8, 100), (36, 8, 100), (32, 14, 100)], 3)
mem = sim["frame"]
print("\n".join("   " + "".join(" .o#"[mem[64 * y + x]] for x in range(W)) for y in range(H)))
print(f"{sim['drawn']} pixels drawn, {sim['hidden']} thrown away by the depth test")
wrong = sum(mem[64 * y + x] != frame[y][x] for y in range(H) for x in range(W))

rng = random.Random(0)
for k in range(12):
    draw([(rng.randrange(W), rng.randrange(H), rng.randrange(20000)) for _ in range(3)], rng.randrange(1, 4))
mem = sim["frame"]
wrong += sum(mem[64 * y + x] != frame[y][x] for y in range(H) for x in range(W))
print(f"after 12 more random triangles: {wrong} pixels differ from the model")
print(f"{clocks} clocks for 15 triangles: a real rasteriser skips empty tiles and tests 64 pixels per clock")
```

**`setup`** is the only place with multiplications and a division. In a GPU this is a unit of its own that manages one triangle per clock.

**The scanner** has two sets of registers: the value at the beginning of the line and the one at the current pixel. At the end of the line it continues from the beginning, not from the end.

**`in`**: three sign bits. The top-left rule sits in the start value (−1), so that "greater than or equal to 0" is right everywhere.

**Depth** is a plane too, calculated with the same adder structure.

**Reading the results.** Two surfaces penetrate each other, and the line of intersection appears by itself, although nobody has calculated it: the depth test decides pixel by pixel. That's the charm of the Z-buffer, and the reason why this simple method from 1974 has beaten all clever ones.
:::
