---
title: "Inside the Processor: Registers, Pipeline, Cache"
part: Part VII · Inside a Computer
focus: ★★★ Essential
time: 9 h
summary: The circuits that make a processor fast. The register file with its many doors; the short cuts between the pipeline stages; how a cache finds something in one clock; the search memory that translates addresses; schedulers that look for work; how execution units share the heat. Project - a RISC-V processor with a five-stage pipeline, forwarding and branches in Verilog, checked against a model.
---

In Module 25 you built a processor that does one instruction per clock. It's correct, but slow: the clock must wait for the longest way. Now you look at the circuits that real cores use, block by block.

## 39.1 The register file

32 registers of 64 bits, and in a wide core 200 to 500 of them. In *one* clock 10–20 values are read and 5–10 written. The cell is an SRAM cell (Module 23) with additional doors:

- **Read port**: two transistors in series (one controlled by the stored bit, one by the word line) that pull a precharged line down. Reading doesn't touch the bit.
- **Write port**: two access transistors.

Each port needs its own word line and bit line. So the cell grows in width *and* height: **the area grows with the square of the number of ports**. That's one of the hard limits on how many instructions a core can do per clock. Remedy: several copies with fewer read ports each.

:::widget schematic SRAM cell (six transistors)
:::

Press a button: the cell flips and keeps its state.

## 39.2 The pipeline and its short cuts

Between the stages lie registers (Module 25.3). An instruction carries everything it needs along with it: values, destination register, control bits.

**Forwarding** is a comparator and a multiplexer. For each operand:

$$\text{if (rd in MEM = rs) take it from MEM; else if (rd in WB = rs) take it from WB; else from the register file.}$$

The order matters: the *younger* value wins. And x0 must never be forwarded.

In a core that does 6 instructions per clock, each of the 12 operands must be compared with some 20 results: 240 comparators, and multiplexers with 20 inputs at the most critical place. This **bypass network** often determines the clock rate.

:::exercise The forwarding unit
Write `forward(rs, mem, wb, regs)`: `mem` and `wb` are the instructions in these stages, as tuples (writes, rd, value, is_load). Return the operand's value, or the string `"stall"` if the value is that of a load that's only now in MEM (its data aren't there yet).

```python starter
def forward(rs, mem, wb, regs):
    if wb[0] and wb[1] == rs:
        return wb[2]
    if mem[0] and mem[1] == rs:
        return mem[2]
    return regs[rs]
```

```python solution
def forward(rs, mem, wb, regs):
    if rs == 0:
        return 0
    if mem[0] and mem[1] == rs:
        return "stall" if mem[3] else mem[2]
    if wb[0] and wb[1] == rs:
        return wb[2]
    return regs[rs]
```

```python tests
R = [0, 10, 20, 30]
no = (False, 0, 0, False)
check(forward(2, no, no, R) == 20, "from the register file")
check(forward(2, (True, 2, 77, False), no, R) == 77, "from the stage before")
check(forward(2, (True, 2, 77, False), (True, 2, 55, False), R) == 77, "both write x2: the younger one counts")
check(forward(2, (True, 2, None, True), (True, 2, 55, False), R) == "stall", "a load: wait, don't take the older value")
check(forward(0, (True, 0, 99, False), no, R) == 0, "x0 is always zero")
```

**Line by line.** The classical mistake is the order (starter): then after `add x2…; add x2…; sub …, x2` the older value is used. It appears only if the same register is written twice in a row: random tests find it, hand-written ones often don't.
:::

## 39.3 How a cache finds something

An address is cut into three parts:

$$\underbrace{\text{tag}}_{\text{which one?}}\ \underbrace{\text{index}}_{\text{which row?}}\ \underbrace{\text{offset}}_{\text{which byte?}}$$

**Set-associative**, e.g. 8 ways: the index selects a row in *all eight* ways at the same time. Eight tags come out, eight comparators (XOR + NOR) check them, and the hit controls a multiplexer. For speed, the data are read *in parallel* with the tags, and thrown away for seven of the ways: fast, but wasteful. Larger caches (L2, L3) first look at the tags, then read only the right way.

**Which line has to go?** The one that hasn't been used for the longest time (**LRU**). Exact LRU for 8 ways needs 28 bits per row, the usual approximation as a tree only 7.

**Writing.** Usually *write-back*: change only the cache and set a **dirty** bit; write to memory when the line is replaced. With several cores, each line needs a state (**MESI**: modified, exclusive, shared, invalid), so that nobody reads an old value.

:::exercise A cache with LRU
Write a class `Cache(size, line, ways)` with `access(addr)` → True (hit) or False (miss, the line is then loaded). All sizes in bytes. In each set the line that hasn't been used for the longest time is replaced.

```python starter
class Cache:
    def __init__(self, size, line, ways):
        self.line, self.sets = line, size // line
        self.data = {}
    def access(self, addr):
        n = addr // self.line
        s = n % self.sets
        hit = self.data.get(s) == n
        self.data[s] = n
        return hit
```

```python solution
class Cache:
    def __init__(self, size, line, ways):
        self.line, self.ways, self.sets = line, ways, size // line // ways
        self.data = [[] for _ in range(self.sets)]          # each set: list of lines, the most recently used one last
    def access(self, addr):
        n = addr // self.line
        s = self.data[n % self.sets]
        hit = n in s
        if hit:
            s.remove(n)
        elif len(s) == self.ways:
            s.pop(0)
        s.append(n)
        return hit
```

```python tests
c = Cache(1024, 64, 2)
check([c.access(a) for a in (0, 32, 64, 0)] == [False, True, False, True], "neighbours share a line")
c = Cache(1024, 64, 2)
seq = [0, 512, 0, 1024, 0, 512]
check([c.access(a) for a in seq] == [False, False, True, False, True, False], "three lines fight for two places: the oldest one goes")
def rate(ways, n):
    c = Cache(32768, 64, ways)
    a = [r * 4096 + k * 64 for _ in range(4) for k in range(8) for r in range(n)]
    return sum(c.access(x) for x in a) / len(a)
check(rate(8, 8) == 0.75 and rate(8, 9) == 0, "steps of 4096 bytes: eight lines fit into eight ways, with nine there is not a single hit")
```

**Line by line.** The last test is a real trap: matrices whose rows lie exactly 4096 bytes apart all fall into the same sets, and with nine rows LRU always throws out exactly the line that's needed next. Programs then run several times slower, for no visible reason. A matrix with 513 instead of 512 columns cures it.
:::

## 39.4 The search memory

Programs use **virtual** addresses; a table in memory translates them to physical ones, page by page (4 kB). Looking it up for each access would take four memory accesses. So the last 64 translations are kept in the **TLB**, a **content-addressable memory** (CAM): you don't put in an address, but the *content*, and *all* rows compare at the same time.

The CAM cell: an SRAM cell plus an XOR. All cells of a row hang on a precharged **match line**. If a single bit differs, it pulls the line down. What remains high is the hit. Fast, but each search switches all the lines: CAMs are among the hottest places on a chip.

The same circuit is found in the **scheduler**: some 100–200 instructions wait for their operands. Whenever a result is ready, its number is sent to all of them (**wake-up**), and each one compares. Then an **arbiter** chooses from all the ready ones (**select**). Both must happen within *one* clock, otherwise dependent instructions couldn't follow each other directly. This loop is, beside the bypass network, the narrowest place of every fast core.

:::quiz single
Why does a processor not simply have a first-level cache of 1 MB instead of 48 kB?
- [ ] It would be too expensive
- [x] A larger array has longer lines and more rows: access would take 10 clocks instead of 4–5
- [ ] The address isn't long enough
- [ ] Programs aren't that large
> Hence the hierarchy: small and fast, medium, large and slow.
:::

## 39.5 The execution units

A core has several of each: 4–6 integer units (adder, logic, shifter: Module 22), 2–4 for load and store, 2–4 vector units of 128–512 bits. A vector unit is many multipliers side by side that all execute the *same* instruction.

A division unit is rare and slow, therefore compilers replace divisions by constants with multiplications.

**Where does the energy go?** A 64-bit addition needs some 0.1 pJ; the *instruction* around it 10–50 pJ: fetching, decoding, renaming, scheduling, registers, bypass. That's the real reason for vectors and for special units (Module 42): one instruction, much work.

:::quiz multi
Which statements are correct?
- [x] A CAM compares the searched word with all rows at the same time
- [x] In a set-associative cache several tags are compared in parallel
- [ ] With forwarding there are never waiting cycles any more
- [x] The area of a register file grows about with the square of the number of ports
> After a load, one cycle of waiting remains.
:::

## Challenge questions

1. **Two threads, one core.** With *hyper-threading* a core shows itself as two. Which circuits are doubled, which are shared?

:::answer Answer
Doubled: what makes up the state: program counter, the assignment of registers, control registers (some 5 % of the area). Shared: caches, execution units, scheduler, predictors. If one thread waits for memory, the other one uses the units. The gain is 20–30 %, not 100 %. The shared caches are also a leak through which one thread can learn something about the other; that's why some cloud providers switch it off.
:::

2. **6 GHz and no more.** Why have clock rates hardly risen for 20 years?

:::answer Answer
Three walls. Power: $V$ can't fall any further because of the 60 mV per decade (Module 9), and more frequency needs more voltage, so $P\propto f^3$ near the limit. Wires: they don't get faster with smaller dimensions. And the loops within a clock (bypass, wake-up/select, cache access) can't be cut into stages without losing instructions per clock. Progress comes from more instructions per clock, more cores and special units.
:::

## Plan your project: a pipelined RISC-V

Extend the core from Module 25 to five stages: IF, ID, EX, MEM, WB. With forwarding, one waiting cycle after a load whose value is used at once, and a decision on branches in EX (two instructions are thrown away). Test with random programs that contain loads, stores and branches, and measure the CPI.

**What to build.** (1) The pipeline registers. (2) Hazard logic. (3) A model that executes one instruction after the other. (4) Comparison of registers and memory.

**Milestones.** No difference in 40 random programs. CPI between 1.2 and 1.6.

:::answer Full solution with line-by-line explanation
```python
import random
from tinyverilog import Simulator

PIPE = """
module pipe(input clk, input rst, output [31:0] pc_out, input [31:0] ins_in,
            output [31:0] addr, output [31:0] wdata, output we, input [31:0] rdata, output reg done, output reg [31:0] retired);
  reg [31:0] x [0:31];
  // ---------------------------------------------------------------- IF
  reg [31:0] pc; assign pc_out = pc;
  reg [31:0] d_pc, d_ins; reg d_v;                               // IF/ID
  // ---------------------------------------------------------------- ID
  wire [6:0] op = d_ins[6:0];
  wire [4:0] rs1 = d_ins[19:15], rs2 = d_ins[24:20];
  wire isR = op == 7'h33, isI = op == 7'h13, isL = op == 7'h03, isS = op == 7'h23, isB = op == 7'h63, isJ = op == 7'h6F, isH = op == 7'h73;
  wire [31:0] imm = isS ? {{20{d_ins[31]}}, d_ins[31:25], d_ins[11:7]}
                  : isB ? {{20{d_ins[31]}}, d_ins[7], d_ins[30:25], d_ins[11:8], 1'b0}
                  : isJ ? {{12{d_ins[31]}}, d_ins[19:12], d_ins[20], d_ins[30:21], 1'b0}
                  : {{20{d_ins[31]}}, d_ins[31:20]};
  // ID/EX
  reg e_v, e_R, e_L, e_S, e_B, e_J, e_H, e_wr; reg [2:0] e_f3; reg e_alt; reg [4:0] e_rd, e_rs1, e_rs2; reg [31:0] e_pc, e_a, e_b, e_imm;
  // EX/MEM and MEM/WB
  reg m_v, m_L, m_S, m_H, m_wr; reg [4:0] m_rd; reg [31:0] m_y, m_d;
  reg w_v, w_H, w_wr; reg [4:0] w_rd; reg [31:0] w_y;

  // the instruction in EX is a load, and the one in ID wants its result: wait one clock
  wire use2 = isR | isS | isB;
  wire stall = d_v & e_v & e_L & e_rd != 0 & (e_rd == rs1 | (use2 & e_rd == rs2));

  // ---------------------------------------------------------------- EX
  wire [31:0] a = (m_wr & m_rd == e_rs1) ? m_y : (w_wr & w_rd == e_rs1) ? w_y : e_a;       // the younger value first
  wire [31:0] r2 = (m_wr & m_rd == e_rs2) ? m_y : (w_wr & w_rd == e_rs2) ? w_y : e_b;
  wire [31:0] b = e_R ? r2 : e_imm;
  wire lt = $signed(a) < $signed(b), ltu = a < b;
  wire [31:0] sra = $signed(a) >>> b[4:0];
  reg [31:0] y;
  always @* begin
    y = a + b;
    if (e_J) y = e_pc + 4;
    else if (!e_L & !e_S)
      case (e_f3)
        3'd0: y = e_alt ? a - b : a + b;
        3'd1: y = a << b[4:0];
        3'd2: y = {31'd0, lt};
        3'd3: y = {31'd0, ltu};
        3'd4: y = a ^ b;
        3'd5: y = e_alt ? sra : a >> b[4:0];
        3'd6: y = a | b;
        3'd7: y = a & b;
      endcase
  end
  wire c = e_f3[2] ? (e_f3[1] ? a < r2 : $signed(a) < $signed(r2)) : a == r2;
  wire go = e_v & (e_J | (e_B & (c ^ e_f3[0])));                 // jump: the two younger instructions are wrong
  // ---------------------------------------------------------------- MEM
  assign addr = m_y; assign wdata = m_d; assign we = m_v & m_S;
  wire [31:0] m_res = m_L ? rdata : m_y;

  always @(posedge clk)
    if (rst) begin pc <= 0; d_v <= 0; e_v <= 0; e_wr <= 0; e_L <= 0; m_v <= 0; m_wr <= 0; w_v <= 0; w_wr <= 0; done <= 0; retired <= 0; end
    else begin
      if (go) pc <= e_pc + e_imm; else if (!stall) pc <= pc + 4;
      if (go) d_v <= 0;
      else if (!stall) begin d_v <= 1; d_ins <= ins_in; d_pc <= pc; end

      e_v <= d_v & !stall & !go;
      e_R <= isR; e_L <= isL & !stall; e_S <= isS; e_B <= isB; e_J <= isJ; e_H <= isH;
      e_wr <= (isR | isI | isL | isJ) & d_ins[11:7] != 0;
      e_f3 <= d_ins[14:12]; e_alt <= d_ins[30] & (isR | d_ins[14:12] == 3'd5);
      e_rd <= d_ins[11:7]; e_rs1 <= rs1; e_rs2 <= rs2; e_pc <= d_pc; e_imm <= imm;
      // reading a register that is being written in the same clock: take the new value
      e_a <= (rs1 == 0) ? 0 : (w_wr & w_rd == rs1) ? w_y : x[rs1];
      e_b <= (rs2 == 0) ? 0 : (w_wr & w_rd == rs2) ? w_y : x[rs2];

      m_v <= e_v; m_L <= e_L; m_S <= e_S; m_H <= e_H; m_wr <= e_v & e_wr; m_rd <= e_rd; m_y <= y; m_d <= r2;
      w_v <= m_v; w_H <= m_H; w_wr <= m_wr; w_rd <= m_rd; w_y <= m_res;
      if (w_wr) x[w_rd] <= w_y;
      if (w_v) retired <= retired + 1;
      if (w_v & w_H) done <= 1;
    end
endmodule

module soc;
  reg clk = 0, rst = 1; wire [31:0] pc, addr, wdata, retired; wire we, done;
  reg [31:0] rom [0:255]; reg [31:0] ram [0:63]; integer clocks = 0;
  pipe cpu(clk, rst, pc, rom[pc[9:2]], addr, wdata, we, ram[addr[7:2]], done, retired);
  always #5 clk = ~clk;
  always @(posedge clk) begin if (we) ram[addr[7:2]] <= wdata; if (!rst) clocks <= clocks + 1; if (done) $finish; end
  initial #12 rst = 0;
INIT
endmodule
"""
M32 = 0xFFFFFFFF
sg = lambda v: v - 2 ** 32 if v >> 31 else v
ALU = {"add": (0, 0), "sub": (32, 0), "sll": (0, 1), "slt": (0, 2), "sltu": (0, 3), "xor": (0, 4), "srl": (0, 5), "sra": (32, 5), "or": (0, 6), "and": (0, 7)}
F = {"add": lambda a, b: a + b, "sub": lambda a, b: a - b, "xor": lambda a, b: a ^ b, "or": lambda a, b: a | b, "and": lambda a, b: a & b,
     "slt": lambda a, b: int(sg(a) < sg(b)), "sltu": lambda a, b: int(a < b), "sll": lambda a, b: a << (b & 31), "srl": lambda a, b: a >> (b & 31), "sra": lambda a, b: sg(a) >> (b & 31)}
BR = {0: lambda a, b: a == b, 1: lambda a, b: a != b, 4: lambda a, b: sg(a) < sg(b), 5: lambda a, b: sg(a) >= sg(b), 6: lambda a, b: a < b, 7: lambda a, b: a >= b}

def encode(i):
    k = i[0]
    if k == "alu": _, op, rd, a, b = i; f7, f3 = ALU[op]; return f7 << 25 | b << 20 | a << 15 | f3 << 12 | rd << 7 | 0x33
    if k == "addi": _, rd, a, v = i; return (v & 0xFFF) << 20 | a << 15 | rd << 7 | 0x13
    if k == "lw": _, rd, v = i; return v << 20 | 2 << 12 | rd << 7 | 0x03
    if k == "sw": _, b, v = i; return (v >> 5) << 25 | b << 20 | 2 << 12 | (v & 31) << 7 | 0x23
    if k == "br": _, f3, a, b, v = i; return (v >> 12 & 1) << 31 | (v >> 5 & 63) << 25 | b << 20 | a << 15 | f3 << 12 | (v >> 1 & 15) << 8 | (v >> 11 & 1) << 7 | 0x63
    return 0x73                                             # halt

def model(prog, x, ram):
    x, ram, pc, n = x[:], ram[:], 0, 0
    while prog[pc][0] != "halt":
        i, n, nxt = prog[pc], n + 1, pc + 1
        if i[0] == "alu": rd, v = i[2], F[i[1]](x[i[3]], x[i[4]])
        elif i[0] == "addi": rd, v = i[1], x[i[2]] + i[3]
        elif i[0] == "lw": rd, v = i[1], ram[i[2] // 4]
        elif i[0] == "sw": ram[i[2] // 4] = x[i[1]]; rd = 0
        else: rd, nxt = 0, pc + (i[4] // 4 if BR[i[1]](x[i[2]], x[i[3]]) else 1)
        if rd: x[rd] = v & M32
        pc = nxt
    return x, ram, n + 1

rng = random.Random(4)
def random_program(n):
    r = lambda: rng.randrange(6)                            # few registers: so there are many dependencies
    p = []
    for k in range(n):
        z = rng.random()
        if z < 0.45: p.append(("alu", rng.choice(list(ALU)), r(), r(), r()))
        elif z < 0.6: p.append(("addi", r(), r(), rng.randint(-2048, 2047)))
        elif z < 0.75: p.append(("lw", r(), 4 * rng.randrange(8)))
        elif z < 0.87: p.append(("sw", r(), 4 * rng.randrange(8)))
        else: p.append(("br", rng.choice(list(BR)), r(), r(), 4 * rng.randint(1, min(4, n - k))))
    return p + [("halt",)] + [("addi", 1, 1, 1)] * 5         # behind the end: must have no effect

bad = clocks = done = 0
for _ in range(40):
    prog = random_program(60)
    x0, ram0 = [0] + [rng.choice([rng.getrandbits(32), rng.randrange(9)]) for _ in range(31)], [rng.getrandbits(32) for _ in range(64)]
    init = "".join(f"  initial rom[{k}] = 32'h{encode(i):08x};\n" for k, i in enumerate(prog))
    init += "".join(f"  initial cpu.x[{k}] = 32'h{v:08x};\n" for k, v in enumerate(x0)) + "".join(f"  initial ram[{k}] = 32'h{v:08x};\n" for k, v in enumerate(ram0))
    s = Simulator(PIPE.replace("INIT", init), top="soc", trace=False)
    s.run(20000)
    x, ram, n = model(prog, x0, ram0)
    # instructions behind the halt may still have been fetched, but they must not have written anything before it
    bad += sum(a != b for a, b in zip(s["cpu.x"][2:], x[2:])) + sum(a != b for a, b in zip(s["ram"], ram))
    clocks += s["clocks"]; done += n
print(f"{done} instructions in 40 random programs: {bad} differences in registers and memory")
print(f"CPI = {clocks / done:.2f}")
```

**The pipeline registers** are named after the stage that reads them: `d_`, `e_`, `m_`, `w_`. Each carries a valid bit `v`: a bubble is an instruction with `v = 0`.

**`stall`** holds PC and IF/ID, and sends a bubble into EX. **`go`** throws away the two instructions that were fetched wrongly.

**Three ways to the operand**: from MEM, from WB, and "written in the same clock" when reading the registers. If you forget the third one, only programs fail in which exactly two instructions lie between writing and reading.

**The random programs** use only six registers, so that nearly every instruction depends on one of the previous ones. With 32 registers, most of the mistakes would hardly ever show up.

**Reading the results.** The pipeline computes exactly like the simple model. It needs a little more than one clock per instruction, because of the loads and the branches; but the clock can be three to four times as fast. Real cores guess the branches (Module 25) and bring the CPI below 1 by starting several instructions per clock.
:::
