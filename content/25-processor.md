---
title: "Build a Processor"
part: Part IV · Digital
focus: ★★★ Essential
time: 10 h
summary: All the parts are there, so now they become a computer. What an instruction is; the RISC-V instruction set and its six formats; a processor that executes one instruction per clock; pipelining, hazards and branch prediction; caches. Project - a RISC-V core in Verilog that runs a real program and agrees with a model on random instructions.
---

A processor does something astonishingly simple: fetch an instruction, do it, go to the next. Everything else is for speed. In this module you'll build one that understands the real language **RISC-V**, the open instruction set that anyone may use.

## 25.1 Instructions

The state of the machine: 32 registers of 32 bits (`x0` is always 0), the **program counter** PC, and memory. An instruction changes this state. Examples:

| Assembly | Meaning |
|---|---|
| `addi x5, x0, 10` | x5 = 0 + 10 |
| `add x6, x5, x7` | x6 = x5 + x7 |
| `lw x8, 4(x5)` | x8 = memory[x5 + 4] |
| `sw x8, 0(x5)` | memory[x5] = x8 |
| `beq x5, x6, loop` | if x5 = x6, jump to loop |
| `jal x1, f` | x1 = PC + 4, jump to f (call) |
| `jalr x0, 0(x1)` | jump back (return) |

Only loads and stores touch the memory (*load–store architecture*). With about 40 instructions the base **RV32I** is complete: any C program can be translated into it.

**In bits.** Each instruction has 32. The fields always lie at the same places, so that the hardware can read the registers before it even knows what the instruction is:

```text
         31     25 24  20 19  15 14 12 11     7 6      0
R        funct7   | rs2  | rs1  | f3  |  rd    | opcode     add, sub, and, …
I        imm[11:0]       | rs1  | f3  |  rd    | opcode     addi, lw, jalr
S        imm[11:5]| rs2  | rs1  | f3  |imm[4:0]| opcode     sw
B        imm[12|10:5]|rs2| rs1  | f3  |imm[4:1|11]| opcode  beq, bne, blt
U        imm[31:12]                   |  rd    | opcode     lui
J        imm[20|10:1|11|19:12]        |  rd    | opcode     jal
```

The scrambled constants of B and J look crazy, but they save multiplexers: nearly every bit of the constant comes from the same place in all formats, and the sign is always bit 31.

:::exercise Encode instructions
Write `r_type(f7, rs2, rs1, f3, rd, op)`, `i_type(imm, rs1, f3, rd, op)` and `b_type(imm, rs2, rs1, f3, op)`; imm may be negative. Return a 32-bit integer.

```python starter
def r_type(f7, rs2, rs1, f3, rd, op):
    return f7 << 25 | rs2 << 20 | rs1 << 15 | f3 << 12 | rd << 7 | op

def i_type(imm, rs1, f3, rd, op):
    return imm << 20 | rs1 << 15 | f3 << 12 | rd << 7 | op

def b_type(imm, rs2, rs1, f3, op):
    return imm << 20 | rs2 << 20 | rs1 << 15 | f3 << 12 | op
```

```python solution
def r_type(f7, rs2, rs1, f3, rd, op):
    return f7 << 25 | rs2 << 20 | rs1 << 15 | f3 << 12 | rd << 7 | op

def i_type(imm, rs1, f3, rd, op):
    return (imm & 0xFFF) << 20 | rs1 << 15 | f3 << 12 | rd << 7 | op

def b_type(imm, rs2, rs1, f3, op):
    b = lambda hi, lo: (imm >> lo) & ((1 << (hi - lo + 1)) - 1)
    return (b(12, 12) << 31 | b(10, 5) << 25 | rs2 << 20 | rs1 << 15 | f3 << 12
            | b(4, 1) << 8 | b(11, 11) << 7 | op)
```

```python tests
check(hex(r_type(0, 7, 5, 0, 6, 0x33)) == "0x728333", "add x6, x5, x7")
check(hex(i_type(-1, 5, 0, 5, 0x13)) == "0xfff28293", "addi x5, x5, -1")
check(hex(b_type(-8, 0, 5, 1, 0x63)) == "0xfe029ce3", "bne x5, x0, -8")
check(hex(b_type(16, 6, 5, 0, 0x63)) == "0x628863", "beq x5, x6, 16")
```

**Line by line.** Negative numbers must be cut to the width of the field, otherwise the ones of the sign run over the whole word. Bit 0 of the jump distance isn't stored, since it's always 0.
:::

## 25.2 One instruction per clock

The data path, from left to right: **PC** → instruction memory → **register file** (two read ports, one write port) → **ALU** → data memory → back to the register file. Multiplexers choose: is the second operand of the ALU a register or a constant? Is the result from the ALU, from memory, or PC + 4? The **control unit** is a table: opcode → position of the multiplexers.

The slowest instruction (a load goes through everything) determines the clock. Everything else waits: that's wasteful.

:::quiz single
In a processor with one instruction per clock, memories need 250 ps, the ALU 200 ps, registers 100 ps (reading or writing). How fast can the clock be?
- [ ] 4 GHz
- [x] 1.1 GHz
- [ ] 2 GHz
- [ ] 1.5 GHz
> Load: 250 + 100 + 200 + 250 + 100 = 900 ps.
:::

## 25.3 The pipeline

Divide into five stages: **IF** fetch, **ID** decode and read registers, **EX** calculate, **MEM** memory, **WB** write back. Now five instructions are at work at the same time, and the clock follows the slowest *stage*. Problems, called **hazards**:

- **Data**: `add x5,…` then `sub …, x5`: the result isn't yet in the register file. Solution: **forwarding**, a short cut from the output of the ALU back to its input. Only after a *load* is one cycle of waiting unavoidable.
- **Control**: after a branch one doesn't know which instruction comes next. Solution: *guess* (**branch prediction**), and throw away if wrong.

$$CPI = 1+\text{(waiting per load)}\cdot p_{load}+\text{(penalty)}\cdot p_{branch}\cdot p_{wrong},\qquad t = N\cdot CPI\cdot T .$$

Modern processors go further: several instructions per clock (*superscalar*), in the order in which the data become ready (*out of order*), hundreds in flight. And prediction is right in more than 95 % of the cases.

:::exercise The two-bit predictor
Each branch has a counter 0–3; ≥ 2 means "will be taken". After each execution count up if it was taken, down if not (between 0 and 3). Write `predict(history, start=1)`: the number of wrong predictions for a list of 0/1. And `cpi(load, use, branch, wrong, penalty)`: base 1, plus load·use·1, plus branch·wrong·penalty.

```python starter
def predict(history, start=1):
    wrong, last = 0, start
    for taken in history:
        wrong += last != taken
        last = taken
    return wrong

def cpi(load, use, branch, wrong, penalty):
    return 1 + load + branch * penalty
```

```python solution
def predict(history, start=1):
    wrong, c = 0, start
    for taken in history:
        wrong += (c >= 2) != bool(taken)
        c = min(3, c + 1) if taken else max(0, c - 1)
    return wrong

def cpi(load, use, branch, wrong, penalty):
    return 1 + load * use + branch * wrong * penalty
```

```python tests
loop = ([1] * 9 + [0]) * 20
check(predict(loop) == 21, "a loop with 10 rounds: one mistake per loop, and one at the start")
check(predict([1, 0] * 50) >= 50, "alternating: the simple counter fails")
check_close(cpi(0.25, 0.4, 0.2, 0.1, 2), 1.14, "a good pipeline")
check(cpi(0.25, 0.4, 0.2, 0.1, 20) > 1.4, "with 20 stages wrong guesses are expensive")
```

**Line by line.** The two bits give inertia: a single exception (the end of the loop) doesn't change the opinion. With one bit there'd be *two* mistakes per loop. Alternating patterns need predictors with a memory for the history; today they resemble small neural networks.
:::

## 25.4 The cache

Main memory needs 80 ns: 250 clocks! A small fast memory holds copies of what was used last. An address is divided into *tag*, *index* and *offset*: the index chooses the line, the tag tells whether it's the right one. A **hit** costs 1–4 clocks, a **miss** hundreds.

$$t_{mean} = t_{hit}+(\text{miss rate})\cdot t_{miss} .$$

3 % misses at 80 ns are already 2.4 ns on average. So the *order* in which a program touches its data often matters more than the number of its calculations.

:::quiz multi
Which statements are correct?
- [x] In a five-stage pipeline each single instruction doesn't get finished sooner than without one
- [x] Forwarding avoids most waiting after arithmetic instructions
- [ ] A cache with 97 % hits is always good enough
- [x] RISC-V may be used by anyone without a licence fee
> The specification is open; a finished core may of course cost money.
:::

## Challenge questions

1. **Spectre.** Processors execute instructions *speculatively* after a predicted branch, and undo them if the guess was wrong. Why was that a security hole?

:::answer Answer
Registers are restored, but the *cache* isn't. If the wrongly executed instructions read a secret and access an address that depends on it, a line is loaded into the cache. By measuring access times one can find out which one, and thus the secret. In 2018 it became known that nearly all fast processors of the last 20 years were affected. The instruction set said nothing about time; time was a side channel.
:::

2. **Why not one big instruction?** Wouldn't it be better if one instruction could copy a whole string?

:::answer Answer
This was the view until 1980 (CISC): memory was small, and programs were written in assembly. Then compilers came, and measurements showed that they hardly used the complicated instructions, while these made all the others slower. Hence RISC: simple instructions of equal length, easy for a pipeline. x86 processors today translate their complicated instructions internally into simple ones. The specialised instructions come back in another form: vectors, matrices, cryptography, because there one instruction really does the work of a hundred.
:::

## Plan your project: a RISC-V core

Write a processor for the main part of RV32I in Verilog, one instruction per clock. Write an assembler in Python, let it calculate the prime numbers below 60, and compare it with a Python model on random programs.

**What to build.** (1) Assembler with labels. (2) The core: about 60 lines. (3) The program. (4) A model, and random instructions; compare all registers.

**Milestones.** Primes correct; 20 random programs without a difference.

:::answer Full solution with line-by-line explanation
```python
import random
import re
from tinyverilog import Simulator

# ---------------------------------------------------------------- assembler
OPS = {"add": (0, 0), "sub": (32, 0), "sll": (0, 1), "slt": (0, 2), "sltu": (0, 3), "xor": (0, 4), "srl": (0, 5), "sra": (32, 5), "or": (0, 6), "and": (0, 7)}
IMM = {"addi": 0, "slti": 2, "sltiu": 3, "xori": 4, "ori": 6, "andi": 7, "slli": 1, "srli": 5, "srai": 5}
BR = {"beq": 0, "bne": 1, "blt": 4, "bge": 5, "bltu": 6, "bgeu": 7}

def assemble(text):
    lines, labels = [], {}
    for ln in text.splitlines():
        ln = ln.split("#")[0].strip()
        while ":" in ln:
            name, ln = ln.split(":", 1)
            labels[name.strip()] = 4 * len(lines)
            ln = ln.strip()
        if ln:
            lines.append(ln)
    out = []
    for k, ln in enumerate(lines):
        op, *a = re.split(r"[\s,()]+", ln.rstrip(") "))
        r = lambda s: int(s[1:])
        n = lambda s: labels[s] - 4 * k if s in labels else int(s, 0)
        if op in OPS:
            f7, f3 = OPS[op]; w = f7 << 25 | r(a[2]) << 20 | r(a[1]) << 15 | f3 << 12 | r(a[0]) << 7 | 0x33
        elif op in IMM:
            v = (n(a[2]) & 0xFFF) | (0x400 if op == "srai" else 0)
            w = v << 20 | r(a[1]) << 15 | IMM[op] << 12 | r(a[0]) << 7 | 0x13
        elif op == "lw":
            w = (n(a[1]) & 0xFFF) << 20 | r(a[2]) << 15 | 2 << 12 | r(a[0]) << 7 | 0x03
        elif op == "sw":
            v = n(a[1]) & 0xFFF; w = (v >> 5) << 25 | r(a[0]) << 20 | r(a[2]) << 15 | 2 << 12 | (v & 31) << 7 | 0x23
        elif op in BR:
            v = n(a[2]); w = (v >> 12 & 1) << 31 | (v >> 5 & 63) << 25 | r(a[1]) << 20 | r(a[0]) << 15 | BR[op] << 12 | (v >> 1 & 15) << 8 | (v >> 11 & 1) << 7 | 0x63
        elif op == "jal":
            v = n(a[1]); w = (v >> 20 & 1) << 31 | (v >> 1 & 1023) << 21 | (v >> 11 & 1) << 20 | (v >> 12 & 255) << 12 | r(a[0]) << 7 | 0x6F
        elif op == "jalr":
            w = (n(a[1]) & 0xFFF) << 20 | r(a[2]) << 15 | r(a[0]) << 7 | 0x67
        elif op == "lui":
            w = (n(a[1]) & 0xFFFFF) << 12 | r(a[0]) << 7 | 0x37
        else:
            raise ValueError(ln)
        out.append(w)
    return out

# ---------------------------------------------------------------- the processor
CORE = """
module core(input clk, input rst, output [31:0] pc_out, input [31:0] ins,
            output [31:0] addr, output [31:0] wdata, output we, input [31:0] rdata);
  reg [31:0] pc; reg [31:0] x [0:31];
  assign pc_out = pc;
  wire [6:0] op = ins[6:0]; wire [2:0] f3 = ins[14:12];
  wire [4:0] rd = ins[11:7], rs1 = ins[19:15], rs2 = ins[24:20];
  wire isR = op == 7'h33, isI = op == 7'h13, isL = op == 7'h03, isS = op == 7'h23;
  wire isB = op == 7'h63, isJ = op == 7'h6F, isJR = op == 7'h67, isU = op == 7'h37;

  // constants: the sign is always bit 31
  wire [31:0] immI = {{20{ins[31]}}, ins[31:20]};
  wire [31:0] immS = {{20{ins[31]}}, ins[31:25], ins[11:7]};
  wire [31:0] immB = {{20{ins[31]}}, ins[7], ins[30:25], ins[11:8], 1'b0};
  wire [31:0] immJ = {{12{ins[31]}}, ins[19:12], ins[20], ins[30:21], 1'b0};

  // register file: x0 reads as zero
  wire [31:0] a = (rs1 == 0) ? 32'd0 : x[rs1];
  wire [31:0] r2 = (rs2 == 0) ? 32'd0 : x[rs2];

  // ALU
  wire [31:0] b = isR ? r2 : isS ? immS : immI;
  wire lt = $signed(a) < $signed(b), ltu = a < b;
  wire [31:0] sra = $signed(a) >>> b[4:0];             // on its own line, see below
  reg [31:0] y;
  always @* begin
    y = a + b;
    if (isR || isI)
      case (f3)
        3'd0: y = (isR && ins[30]) ? a - b : a + b;
        3'd1: y = a << b[4:0];
        3'd2: y = {31'd0, lt};
        3'd3: y = {31'd0, ltu};
        3'd4: y = a ^ b;
        3'd5: y = ins[30] ? sra : a >> b[4:0];
        3'd6: y = a | b;
        3'd7: y = a & b;
      endcase
  end

  // branches compare both registers
  wire blt = $signed(a) < $signed(r2), bltu = a < r2, beq = a == r2;
  wire cond = f3[2] ? (f3[1] ? bltu : blt) : beq;
  wire taken = isB && (cond ^ f3[0]);

  // memory, next PC, write-back
  assign addr = y; assign wdata = r2; assign we = isS && !rst;
  wire [31:0] pc4 = pc + 4;
  wire [31:0] next = taken ? pc + immB : isJ ? pc + immJ : isJR ? {y[31:1], 1'b0} : pc4;
  wire [31:0] res = isL ? rdata : (isJ || isJR) ? pc4 : isU ? {ins[31:12], 12'd0} : y;
  wire wr = (isR || isI || isL || isJ || isJR || isU) && rd != 0;
  always @(posedge clk)
    if (rst) pc <= 0;
    else begin pc <= next; if (wr) x[rd] <= res; end
endmodule

module soc;
  reg clk = 0, rst = 1; wire [31:0] pc, addr, wdata; wire we;
  reg [31:0] rom [0:255]; reg [31:0] ram [0:255];
  integer count = 0;
  core cpu(clk, rst, pc, rom[pc[9:2]], addr, wdata, we, ram[addr[9:2]]);
  always #5 clk = ~clk;
  always @(posedge clk) begin
    if (we) ram[addr[9:2]] <= wdata;
    if (we && addr == 32'd1020) $display("%0d", $signed(wdata));       // a store to 1020 prints a number
    count <= count + !rst;
    if (!rst && rom[pc[9:2]] == 32'h0000006F) begin $display("stop after %0d clocks", count); $finish; end
  end
  initial begin #12 rst = 0; end
INIT
endmodule
"""

def run(words, regs=None):
    init = "\n".join(f"  initial rom[{k}] = 32'h{w:08x};" for k, w in enumerate(words))
    init += "\n" + "\n".join(f"  initial cpu.x[{k}] = 32'h{(regs[k] if regs else 0):08x};" for k in range(32))
    init += "\n  integer q; initial for (q = 0; q < 256; q = q + 1) ram[q] = 0;"
    sim = Simulator(CORE.replace("INIT", init), top="soc")
    sim.run(10 ** 6)
    return sim

PRIMES = """
        addi x5, x0, 2          # candidate
        addi x9, x0, 60         # limit
next:   addi x6, x0, 2          # divisor
test:   beq  x6, x5, prime      # nothing found below: prime
        add  x7, x5, x0         # remainder by subtraction
sub1:   sub  x7, x7, x6
        beq  x7, x0, no         # divisible
        blt  x0, x7, sub1
        addi x6, x6, 1
        jal  x0, test
prime:  sw   x5, 1020(x0)
no:     addi x5, x5, 1
        blt  x5, x9, next
stop:   jal  x0, stop
"""
print(run(assemble(PRIMES)).output.replace("\n", " "))

# ---------------------------------------------------------------- the model, and random programs
def model(text, regs):
    x, M = list(regs), 0xFFFFFFFF
    s = lambda v: v - 2 ** 32 if v >> 31 else v
    f = {"add": lambda a, b: a + b, "sub": lambda a, b: a - b, "xor": lambda a, b: a ^ b, "or": lambda a, b: a | b, "and": lambda a, b: a & b,
         "slt": lambda a, b: s(a) < s(b), "sltu": lambda a, b: a < b, "sll": lambda a, b: a << (b & 31), "srl": lambda a, b: a >> (b & 31), "sra": lambda a, b: s(a) >> (b & 31)}
    lines, k = text.splitlines(), 0
    while k < len(lines) - 1:
        op, *a = re.split(r"[\s,]+", lines[k])
        k += 1
        if op in f:
            v = f[op](x[int(a[1][1:])], x[int(a[2][1:])])
        elif op in IMM:
            v = f[{"sltiu": "sltu", "slli": "sll", "srli": "srl", "srai": "sra"}.get(op, op[:-1])](x[int(a[1][1:])], int(a[2]) & M)
        else:                                               # a branch over the next instruction
            p, q = x[int(a[0][1:])], x[int(a[1][1:])]
            if {"beq": p == q, "bne": p != q, "blt": s(p) < s(q), "bge": s(p) >= s(q), "bltu": p < q, "bgeu": p >= q}[op]:
                k += 1
            continue
        if a[0] != "x0":
            x[int(a[0][1:])] = int(v) & M
    return x

random.seed(1)
wrong = total = 0
for _ in range(20):
    regs = [0] + [random.choice([random.getrandbits(32), random.randint(0, 40), 2 ** 31, 2 ** 32 - 1]) for _ in range(31)]
    prog, r = [], lambda: f"x{random.randint(0, 9)}"
    for _ in range(60):
        kind = random.random()
        if kind < 0.5: prog.append(f"{random.choice(list(OPS))} {r()}, {r()}, {r()}")
        elif kind < 0.85:
            op = random.choice(list(IMM))
            prog.append(f"{op} {r()}, {r()}, {random.randint(0, 31) if op in ('slli', 'srli', 'srai') else random.randint(-2048, 2047)}")
        else: prog.append(f"{random.choice(list(BR))} {r()}, {r()}, 8")
    text = "\n".join(prog + ["addi x0, x0, 0", "jal x0, 0"])
    sim, want = run(assemble(text), regs), model("\n".join(prog + ["addi x0, x0, 0", ""]), regs)
    wrong += sum(sim["cpu.x"][k] != want[k] for k in range(1, 32))
    total += 60
print(f"{total} random instructions in 20 programs: {wrong} registers differ from the model")
```

**The core** has no states except PC and registers. Everything else is combinational: from `ins` to `next` and `res` within one clock.

**`cond ^ f3[0]`**: the instruction set is built so that `bne`, `bge`, `bgeu` are the negations of `beq`, `blt`, `bltu`, and the lowest bit says so. One XOR instead of three more comparators.

**`sra`** has its own line for a good reason. In `c ? $signed(a) >>> n : a >> n` the second branch is unsigned, and then Verilog treats the *whole* expression as unsigned: `>>>` silently becomes a logical shift. The first version of this core had exactly this mistake. The random test found it at once (13 wrong registers), while the prime numbers came out right.

**`soc`** adds memories and the "print" address: writing to a certain address drives a device. That's how processors talk to the outside (*memory-mapped I/O*, Module 37).

**The random test** contains nasty values on purpose ($2^{31}$, $-1$, small ones), since mistakes with signs show only there. The model is written independently and in a completely different style. If both agree, a mistake would have to have been made twice.

**Reading the results.** Your processor calculates the prime numbers. The same 60 lines, with memories added, could run on an FPGA or be made as a chip. A core that starts Linux needs more: privileged modes, interrupts, virtual memory. But the heart is this one.
:::
