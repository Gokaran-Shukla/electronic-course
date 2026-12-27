---
title: "The Whole Computer: From the Button to the Answer"
part: Part VII · Inside a Computer
focus: ★★★ Capstone
time: 9 h
summary: All the parts are on the table, now they're put together. How the processor finds its devices by addresses; what a chipset does; interrupts and direct memory access; protection of programs from each other; the first second after switching on, step by step; the way of a single key press through the entire machine. Project - a complete computer in Verilog with processor, memory, screen, keyboard and timer, running a pocket calculator.
---

In 1977 a computer consisted of a processor, some memory chips and a few dozen logic gates, and one person could understand it completely. It's still built the same way. There's just more of everything. In this module you build such a machine, and then translate it into the size of today.

The [Computer map](../computer.html) shows the parts, and lets you follow a key press on its way.

## 45.1 Everything is an address

The processor only knows "read address" and "write address". What's behind it is decided by the **address decoder**, simple logic on the upper address bits:

| Address | Device |
|---|---|
| `0000–0FFF` | memory |
| `1000–11FF` | screen: one word per character |
| `2000` | keyboard: status (1 = a key is waiting) |
| `2004` | keyboard: the character (reading takes it out) |
| `2008` | timer: clocks since the start |

Writing the number 72 to address `1000` puts an "H" at the top left. That's all there is to it: **memory-mapped I/O**. In a PC the map is larger, and the devices are told their addresses at startup (*enumeration*: PCI Express asks each slot "who are you, how much room do you need?").

:::exercise The address decoder
Write `decode(addr)` for the table above, returning ("ram", index), ("screen", index), ("kbd_status", 0), ("kbd_data", 0), ("timer", 0) or ("none", 0); index = number of the word within the device. All accesses are to whole words (4 bytes). The lowest two bits are ignored.

```python starter
def decode(addr):
    if addr < 0x1000:
        return "ram", addr
    if addr < 0x2000:
        return "screen", addr
    return "none", 0
```

```python solution
def decode(addr):
    word = addr >> 2
    if addr >> 12 == 0:
        return "ram", word & 1023
    if addr >> 9 == 0x1000 >> 9:
        return "screen", word & 127
    return {0x2000 >> 2: "kbd_status", 0x2004 >> 2: "kbd_data", 0x2008 >> 2: "timer"}.get(word, "none"), 0
```

```python tests
check(decode(0x10) == ("ram", 4) and decode(0xFFC) == ("ram", 1023), "memory")
check(decode(0x1000) == ("screen", 0) and decode(0x1080) == ("screen", 32) and decode(0x11FF) == ("screen", 127), "screen: 4 lines of 32")
check([decode(a)[0] for a in (0x2000, 0x2004, 0x2008, 0x200C, 0x1200)] == ["kbd_status", "kbd_data", "timer", "none", "none"], "devices and gaps")
```

**Line by line.** Comparing the upper bits is one gate per device in hardware. What should happen with an access to "none"? Good machines report an error (*bus error*), simple ones return something random: the origin of many a mysterious crash.
:::

## 45.2 The middlemen

- **Memory controller, graphics, PCI Express for graphics card and SSD**: on the processor chip today, since every centimetre costs time.
- **Chipset** (PCH): a second chip for everything slower: USB, SATA, network, sound, clock, firmware. Connected by a few PCIe-like lanes.
- **Embedded controller**: a small microcontroller that always runs: power button, fans, battery, keyboard of a laptop.
- **On-chip network**: rings or meshes connect cores, caches and controllers, with routers as in the internet.

**DMA** (*direct memory access*): the network card writes a packet into memory *by itself*, and only then reports. The processor would be far too expensive for copying.

**Interrupt**: "I've finished!" In former times a wire per device; today a message written to a special address (MSI). The processor saves its program counter, jumps to a service routine and returns afterwards. Without interrupts it would have to keep asking (*polling*), as our small machine does: it spends most of its time asking "is there a key?"

## 45.3 Living together

Hundreds of programs run on one processor, and none of them may disturb the others. For this, hardware is necessary:

- **Two modes**: programs run in *user mode*; certain instructions (devices, page tables) are allowed only in *kernel mode*. The way in leads only through defined gates (`ecall`).
- **Virtual memory**: each program sees its own memory from address 0 on. The **MMU** translates each address with a table (TLB, Module 39). What's not in the table doesn't exist for the program.
- **Timer interrupt**: every few milliseconds the operating system gets the processor back, whether the program likes it or not.

:::exercise Translate an address
Pages of 4096 bytes. `table` is a dict: virtual page → (physical page, writable). Write `translate(addr, write, table)`: return the physical address, or the string `"page fault"` (page missing) or `"protection fault"` (write to a page that isn't writable).

```python starter
def translate(addr, write, table):
    page, writable = table[addr // 4096]
    return page + addr % 4096
```

```python solution
def translate(addr, write, table):
    vpage, offset = addr >> 12, addr & 4095
    if vpage not in table:
        return "page fault"
    page, writable = table[vpage]
    if write and not writable:
        return "protection fault"
    return page << 12 | offset
```

```python tests
A = {0: (7, False), 1: (3, True)}
B = {0: (7, False), 1: (9, True)}
check(translate(0x0010, False, A) == 0x7010, "program code")
check(translate(0x1234, True, A) == 0x3234 and translate(0x1234, True, B) == 0x9234, "same address, different programs, different places")
check(translate(0x0010, False, B) == 0x7010, "the common program code exists only once")
check(translate(0x0010, True, A) == "protection fault" and translate(0x5000, False, A) == "page fault", "the two alarms")
```

**Line by line.** A page fault isn't always a mistake: the operating system can now fetch the page from the SSD, enter it in the table and repeat the instruction. The program notices nothing except the time. So memory can be larger than what's built in.
:::

:::quiz single
A program writes to a wild address, and only this program crashes, not the entire computer. Thanks to which circuit?
- [ ] The cache
- [x] The MMU: the page isn't in its table, an alarm goes to the operating system
- [ ] The power supply
- [ ] The error correction of the memory
> On home computers of the 1980s, without an MMU, everything stood still in such a case.
:::

## 45.4 The first second

1. **Button.** The embedded controller switches on the power supply (Module 38). Voltages come up in order.
2. **Reset ends.** A small security processor starts first, checks the signature of the firmware and lets the large cores go.
3. **First instruction**: from a fixed address, at which the flash chip with the firmware (**UEFI**) lies, connected by SPI (Module 37). There's no main memory yet! The first program uses the cache as its memory.
4. **Memory training** (Module 40): find the delays for each line. Up to seconds.
5. **Enumeration**: PCI Express trains its links (Module 41), each device gets its addresses. USB devices report.
6. **Graphics** gets a picture mode: the first image.
7. **Boot loader**: the firmware reads the first program from the SSD (Module 43) into main memory and jumps there.
8. **Operating system**: page tables, drivers, other cores, the first programs.

## 45.5 The way of a key press

Key closes → matrix scan (44.1) → debounced → USB packet (41.5) → USB controller writes it into main memory by DMA → interrupt → the core stops its program → driver → operating system → window system → your program → decides to draw an "a" → writes commands for the GPU → GPU draws the letter from triangles or bitmaps (42.2) → framebuffer → display controller reads it line by line (44.3) → DisplayPort → panel → TFTs → light → your eye.

Some 10 billion transistor switchings, 50 milliseconds. You now know the circuit at every single station.

:::quiz multi
Which statements are correct?
- [x] After reset the first instructions come from a flash chip, not from main memory
- [x] With DMA, devices write into memory without the processor copying
- [ ] Each device has its own instruction in the processor
- [x] The timer interrupt makes it possible to take the processor away from a program that hangs
> Loading and storing are enough for all devices.
:::

## Challenge questions

1. **What's a phone?** How does the inside of a phone differ from that of a PC?

:::answer Answer
In arrangement, not in kind. Nearly everything sits on *one* chip (system on a chip): fast and economical cores, GPU, AI unit, image processor for the camera, modem, video circuits, security processor. The memory is stacked directly on top of it (LPDDR). There's one power management chip with 20–30 converters. Everything is sorted by energy: each block has its own supply that's switched off when it isn't needed (Module 31). The special circuits do what a PC does in software, because in this way a film costs milliwatts.
:::

2. **From 4 kB to 16 GB.** What would you have to add to the computer of the project so that Linux runs on it?

:::answer Answer
Hardware: supervisor mode with its control registers, interrupts and exceptions, a timer with interrupt, an MMU with page tables (Sv32), atomic instructions, multiplication (or its emulation), at least some 8 MB of RAM (so a DRAM controller, and caches so that it doesn't crawl), a UART and storage. That's a few thousand lines of Verilog, and individuals have done it: there are small RISC-V cores which start Linux on a cheap FPGA. The jump is large, but it consists of known steps.
:::

## Plan your project: a computer of your own

Put together: the RISC-V core of Module 25, 4 kB of memory, a screen of 4 lines × 32 characters, a keyboard with a queue (FIFO), and a timer. Write a program in assembly: a pocket calculator that reads `12+34+5=` from the keyboard, shows everything on the screen, and writes the answer behind it.

**What to build.** (1) Address decoder and devices. (2) The program with subroutines. (3) A test: "press" keys at random times, read the screen. (4) How much time does the processor spend waiting?

**Milestones.** Several calculations one below the other, all correct.

:::answer Full solution with line-by-line explanation
```python
import random
import re
from tinyverilog import Simulator

# ------------------------------------------------------------------ the machine
MACHINE = """
module core(input clk, input rst, output [31:0] pc_out, input [31:0] ins,
            output [31:0] addr, output [31:0] wdata, output we, output re, input [31:0] rdata);
  reg [31:0] pc; reg [31:0] x [0:31]; assign pc_out = pc;
  wire [6:0] op = ins[6:0]; wire [2:0] f3 = ins[14:12]; wire [4:0] rd = ins[11:7], rs1 = ins[19:15], rs2 = ins[24:20];
  wire isR = op == 7'h33, isI = op == 7'h13, isL = op == 7'h03, isS = op == 7'h23, isB = op == 7'h63, isJ = op == 7'h6F, isJR = op == 7'h67, isU = op == 7'h37;
  wire [31:0] immI = {{20{ins[31]}}, ins[31:20]}, immS = {{20{ins[31]}}, ins[31:25], ins[11:7]};
  wire [31:0] immB = {{20{ins[31]}}, ins[7], ins[30:25], ins[11:8], 1'b0}, immJ = {{12{ins[31]}}, ins[19:12], ins[20], ins[30:21], 1'b0};
  wire [31:0] a = (rs1 == 0) ? 32'd0 : x[rs1], r2 = (rs2 == 0) ? 32'd0 : x[rs2], b = isR ? r2 : isS ? immS : immI;
  wire [31:0] sra = $signed(a) >>> b[4:0];
  wire lt = $signed(a) < $signed(b), ltu = a < b;
  reg [31:0] y;
  always @* begin
    y = a + b;
    if (isR | isI) case (f3)
      3'd0: y = (isR & ins[30]) ? a - b : a + b;   3'd1: y = a << b[4:0];   3'd2: y = {31'd0, lt};   3'd3: y = {31'd0, ltu};
      3'd4: y = a ^ b;   3'd5: y = ins[30] ? sra : a >> b[4:0];   3'd6: y = a | b;   3'd7: y = a & b;
    endcase
  end
  wire cond = f3[2] ? (f3[1] ? a < r2 : $signed(a) < $signed(r2)) : a == r2;
  assign addr = y; assign wdata = r2; assign we = isS & !rst; assign re = isL & !rst;
  wire [31:0] pc4 = pc + 4;
  wire [31:0] next = (isB & (cond ^ f3[0])) ? pc + immB : isJ ? pc + immJ : isJR ? {y[31:1], 1'b0} : pc4;
  wire [31:0] res = isL ? rdata : (isJ | isJR) ? pc4 : isU ? {ins[31:12], 12'd0} : y;
  always @(posedge clk) if (rst) pc <= 0; else begin pc <= next; if ((isR | isI | isL | isJ | isJR | isU) & rd != 0) x[rd] <= res; end
endmodule

module keyboard(input clk, input rst, input strobe, input [7:0] key, input take, output waiting, output [7:0] first);
  reg [7:0] q [0:7]; reg [3:0] head, tail;                    // a queue for eight keys: the program may be busy
  assign waiting = head != tail; assign first = q[head[2:0]];
  always @(posedge clk)
    if (rst) begin head <= 0; tail <= 0; end
    else begin
      if (strobe & (tail - head) != 4'd8) begin q[tail[2:0]] <= key; tail <= tail + 4'd1; end
      if (take & waiting) head <= head + 4'd1;
    end
endmodule

module computer(input clk, input rst, input strobe, input [7:0] key);
  wire [31:0] pc, addr, wdata; wire we, re, waiting; wire [7:0] first;
  reg [31:0] rom [0:255]; reg [31:0] ram [0:1023]; reg [7:0] screen [0:127]; reg [31:0] timer;
  // the address decoder: one comparison per device
  wire sel_ram = addr[31:12] == 20'd0, sel_scr = addr[31:9] == 23'h8, sel_dev = addr[31:4] == 28'h200;
  wire [31:0] rdata = sel_ram ? ram[addr[11:2]] : sel_scr ? {24'd0, screen[addr[8:2]]}
                    : (sel_dev & addr[3:2] == 2'd0) ? {31'd0, waiting} : (sel_dev & addr[3:2] == 2'd1) ? {24'd0, first}
                    : (sel_dev & addr[3:2] == 2'd2) ? timer : 32'd0;
  core cpu(clk, rst, pc, rom[pc[9:2]], addr, wdata, we, re, rdata);
  keyboard kbd(clk, rst, strobe, key, re & sel_dev & addr[3:2] == 2'd1, waiting, first);
  always @(posedge clk) begin
    if (we & sel_ram) ram[addr[11:2]] <= wdata;
    if (we & sel_scr) screen[addr[8:2]] <= wdata[7:0];
    timer <= rst ? 32'd0 : timer + 32'd1;
  end
INIT
endmodule
"""

# ------------------------------------------------------------------ the program
PROGRAM = """
        lui  x20, 2             # x20 = 0x2000: the devices
        lui  x10, 1             # x10 = 0x1000: place of the cursor on the screen
        addi x8, x0, 256        # welcome text in memory, ends with 0
hello:  lw   x6, 0(x8)
        beq  x6, x0, line
        jal  x1, putc
        addi x8, x8, 4
        jal  x0, hello
line:   jal  x1, newline
        addi x12, x0, 0         # x12: sum so far
        addi x13, x0, 0         # x13: number being typed
key:    lw   x5, 0(x20)         # has a key been pressed?
        beq  x5, x0, key
        lw   x6, 4(x20)
        jal  x1, putc           # show it
        addi x7, x0, 43         # '+'
        beq  x6, x7, plus
        addi x7, x0, 61         # '='
        beq  x6, x7, equals
        addi x6, x6, -48        # a digit: number = 10 number + digit
        slli x7, x13, 3
        slli x13, x13, 1
        add  x13, x13, x7
        add  x13, x13, x6
        jal  x0, key
plus:   add  x12, x12, x13
        addi x13, x0, 0
        jal  x0, key
equals: add  x12, x12, x13
        addi x8, x0, 320        # table 10000, 1000, 100, 10, 1, 0
        addi x9, x0, 0          # has a digit been shown already?
digit:  lw   x7, 0(x8)
        beq  x7, x0, line
        addi x6, x0, 48
count:  blt  x12, x7, show      # how often does it fit? division by subtracting
        sub  x12, x12, x7
        addi x6, x6, 1
        addi x9, x0, 1
        jal  x0, count
show:   addi x11, x0, 1
        beq  x7, x11, print     # the last digit is always shown
        beq  x9, x0, skip       # no zeros in front
print:  jal  x1, putc
skip:   addi x8, x8, 4
        jal  x0, digit
putc:   sw   x6, 0(x10)         # subroutine: character x6 at the cursor
        addi x10, x10, 4
        jalr x0, 0(x1)
newline: andi x10, x10, -128    # subroutine: beginning of the next line
        addi x10, x10, 128
        jalr x0, 0(x1)
"""
R3 = {"add": (0, 0), "sub": (32, 0)}
I3 = {"addi": 0, "andi": 7, "slli": 1}
B3 = {"beq": 0, "bne": 1, "blt": 4, "bge": 5}

def assemble(text):
    lines, labels = [], {}
    for ln in text.splitlines():
        ln = ln.split("#")[0].strip()
        if ":" in ln:
            name, ln = ln.split(":"); labels[name] = 4 * len(lines); ln = ln.strip()
        if ln: lines.append(ln)
    out = []
    for k, ln in enumerate(lines):
        op, *a = re.split(r"[\s,()]+", ln.rstrip(") "))
        r = lambda s: int(s[1:])
        n = lambda s: labels[s] - 4 * k if s in labels else int(s, 0)
        if op in R3: f7, f3 = R3[op]; w = f7 << 25 | r(a[2]) << 20 | r(a[1]) << 15 | f3 << 12 | r(a[0]) << 7 | 0x33
        elif op in I3: w = (n(a[2]) & 0xFFF) << 20 | r(a[1]) << 15 | I3[op] << 12 | r(a[0]) << 7 | 0x13
        elif op == "lw": w = (n(a[1]) & 0xFFF) << 20 | r(a[2]) << 15 | 2 << 12 | r(a[0]) << 7 | 0x03
        elif op == "sw": v = n(a[1]) & 0xFFF; w = (v >> 5) << 25 | r(a[0]) << 20 | r(a[2]) << 15 | 2 << 12 | (v & 31) << 7 | 0x23
        elif op in B3: v = n(a[2]); w = (v >> 12 & 1) << 31 | (v >> 5 & 63) << 25 | r(a[1]) << 20 | r(a[0]) << 15 | B3[op] << 12 | (v >> 1 & 15) << 8 | (v >> 11 & 1) << 7 | 0x63
        elif op == "jal": v = n(a[1]); w = (v >> 20 & 1) << 31 | (v >> 1 & 1023) << 21 | (v >> 11 & 1) << 20 | (v >> 12 & 255) << 12 | r(a[0]) << 7 | 0x6F
        elif op == "jalr": w = (n(a[1]) & 0xFFF) << 20 | r(a[2]) << 15 | r(a[0]) << 7 | 0x67
        elif op == "lui": w = n(a[1]) << 12 | r(a[0]) << 7 | 0x37
        out.append(w)
    return out, labels

# ------------------------------------------------------------------ switch it on and type
words, labels = assemble(PROGRAM)
data = {64 + k: ord(c) for k, c in enumerate("READY")} | {69: 0} | {80 + k: v for k, v in enumerate((10000, 1000, 100, 10, 1, 0))}
init = "".join(f"  initial rom[{k}] = 32'h{w:08x};\n" for k, w in enumerate(words)) + "".join(f"  initial ram[{k}] = {v};\n" for k, v in data.items())
init += "  integer q; initial for (q = 0; q < 128; q = q + 1) screen[q] = 32;"
sim = Simulator(MACHINE.replace("INIT", init), top="computer", trace=False)
sim["clk"], sim["rst"], sim["strobe"], sim["key"] = 0, 1, 0, 0
sim.clock("clk", 3)
sim["rst"] = 0

rng = random.Random(3)
typed = "12+34+5=999+1=40000+2027="
clocks = waiting = 0
def run(n):
    global clocks, waiting
    for _ in range(n):
        waiting += sim["pc"] in (labels["key"], labels["key"] + 4)
        sim.clock("clk"); clocks += 1
run(80)
for ch in typed:
    sim["key"], sim["strobe"] = ord(ch), 1                  # the keyboard controller delivers a key
    run(1)
    sim["strobe"] = 0
    run(rng.choice([1, 2, 60, 150]) + (200 if ch == "=" else 0))
run(300)

s = "".join(map(chr, sim["screen"]))
print("+" + "-" * 32 + "+")
for k in range(4): print("|" + s[32 * k:32 * k + 32] + "|")
print("+" + "-" * 32 + "+")
print(f"{len(words)} instructions of program, {clocks} clocks, {100 * waiting / clocks:.0f} % of them waiting for a key; timer shows {sim['timer']}")
```

**`sel_ram`, `sel_scr`, `sel_dev`**: the address decoder. The multiplexer `rdata` lets exactly one device answer.

**The keyboard** has a queue: reading the character takes it out (`take`). If the program is just busy with calculating, no key gets lost. In the test some keys follow each other within two clocks.

**The program** uses subroutines: `jal x1, putc` stores the return address in x1, `jalr x0, 0(x1)` jumps back. The number is built up digit by digit (·10 = ·8 + ·2), and taken apart again by subtracting powers of ten.

**Waiting**: the loop at `key` asks again and again. A better machine would sleep and be woken by an interrupt.

**Reading the results.** On the screen stands `12+34+5=51`. Behind it stand your gates, your processor, your instruction encoding, your address decoder, your keyboard queue, your program. *That's a computer, and you know every bit in it.* Module 33 has shown how to make a layout from Verilog, Module 34 how to make a chip from a layout, and Modules 38 to 44 what belongs around it.
:::
