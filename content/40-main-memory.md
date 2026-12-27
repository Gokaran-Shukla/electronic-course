---
title: "Main Memory: From the Cell to the DDR Module"
part: Part VII · Inside a Computer
focus: ★★★ Essential
time: 7 h
summary: Sixteen gigabytes on a green strip. How a DRAM chip is organised in banks, rows and columns; how the sense amplifier rescues 100 millivolts; the five commands of the whole business and their waiting times; why reading in sequence is ten times faster; how a line carries six billion bits per second; error correction. Project - a memory controller that sorts its orders and doubles the throughput.
---

In Module 23 you met the DRAM cell: a transistor and a leaking capacitor. A memory module contains more than a hundred billion of them. This module shows everything between this cell and the processor.

:::widget schematic DRAM cell: a bit that leaks away
:::

Close the write switch for a moment, open it again, and watch the bit disappear. In reality this takes up to some seconds, and the refresh comes every 32 to 64 ms.

## 40.1 Banks, rows, columns

A chip with 16 Gbit isn't one field, but many levels:

- **Mat**: 512 × 512 to 1024 × 1024 cells with their own sense amplifiers.
- **Bank**: many mats together; one row of a bank has 8192 bits (1 kB per chip).
- **Chip**: 16 to 32 banks that can work independently of each other.
- **Module** (DIMM): 8 chips side by side; each gives 8 of the 64 data bits. With error correction a ninth and tenth one.

**The folded pair.** A sense amplifier compares *two* bit lines. Both are precharged to $V_{DD}/2$. The cell changes one of them by about ±100 mV; the other is the reference. Two cross-coupled inverters (the ring from Module 21) get their supply only now, and tip over in the right direction: within some nanoseconds 100 mV become full levels. At the same time this **writes the bit back into the cell**. One amplifier per column, 8192 of them work at the same time. *The open row now lies in the amplifiers* (**row buffer**), and can be read as fast as SRAM.

## 40.2 Five commands

| Command | What happens | Then wait |
|---|---|---|
| **ACT** row | word line up, amplifiers latch the row | $t_{RCD}$ ≈ 14 ns |
| **RD** column | 8 or 16 values one after the other (*burst*) | $t_{CL}$ ≈ 14 ns until the first value |
| **WR** column | the same in the other direction | $t_{WR}$ ≈ 15 ns until it's safely in the cells |
| **PRE** | close the row, precharge the lines to $V_{DD}/2$ | $t_{RP}$ ≈ 14 ns |
| **REF** | refresh some rows | $t_{RFC}$ ≈ 300 ns, every 4–8 µs |

These times have hardly changed in 20 years: they come from the RC of the lines. Only the *data rate* has grown, from 0.4 to over 8 Gbit/s per pin, because more bits are fetched in parallel inside.

Hence three cases:

- **Row hit** (row already open): $t_{CL}$ = 14 ns
- **Bank empty**: $t_{RCD}+t_{CL}$ = 28 ns
- **Row conflict** (another row open): $t_{RP}+t_{RCD}+t_{CL}$ = 42 ns

The label "6000 CL30" means: 6000 Mbit/s per pin, 30 clocks of 3 GHz until the data come: 10 ns.

:::exercise Which case?
Write `latency(orders, tRCD, tCL, tRP)`: `orders` is a list of (bank, row). Return the list of the latencies when they're processed one after the other, with rows left open (*open page*). At the beginning all banks are empty.

```python starter
def latency(orders, tRCD=14, tCL=14, tRP=14):
    return [tRP + tRCD + tCL for _ in orders]
```

```python solution
def latency(orders, tRCD=14, tCL=14, tRP=14):
    open_row, out = {}, []
    for bank, row in orders:
        if bank not in open_row:
            out.append(tRCD + tCL)
        elif open_row[bank] == row:
            out.append(tCL)
        else:
            out.append(tRP + tRCD + tCL)
        open_row[bank] = row
    return out
```

```python tests
check(latency([(0, 5), (0, 5), (0, 6)]) == [28, 14, 42], "empty, hit, conflict")
check(latency([(0, 5), (1, 6), (0, 5), (1, 6)]) == [28, 28, 14, 14], "two banks keep their rows open")
seq = [(k // 128 % 16, k // 2048) for k in range(4096)]
import random
random.seed(0)
rnd = [(random.randrange(16), random.randrange(65536)) for _ in range(4096)]
a, b = sum(latency(seq)) / 4096, sum(latency(rnd)) / 4096
check(a < 14.5 and b > 41, f"in sequence {a:.1f} ns, at random {b:.1f} ns on average")
```

**Line by line.** A bank has exactly *one* row buffer. `seq` maps the addresses so that one row is read completely, and then the next *bank* follows. So the controller can open the next row in advance, while the previous one is still being read. This **address mapping** decides about much of the speed, and is chosen carefully.
:::

:::quiz single
Your program adds the elements of a large matrix, once row by row and once column by column. One is ten times faster. Which circuit is mainly to blame?
- [x] Cache lines and row buffers: neighbouring addresses come almost for free
- [ ] The adder
- [ ] The refresh
- [ ] The power supply
> In C, neighbours in a row lie next to each other in memory (in Fortran it's the columns).
:::

## 40.3 Six billion bits per second

The data line is a transmission line (Module 35) of 5–10 cm. How does it work at 6 Gbit/s, when the clock on it is only 3 GHz?

- **DDR** (*double data rate*): a value at each edge, the rising and the falling one.
- **Strobe**: the clock for the data (**DQS**) travels *together* with them, from whoever is sending. So the delays cancel. When reading, the edges come in line with the data, and the receiver must shift the strobe by a quarter of a period to hit the middle of the bit.
- **Fly-by**: the clock and address lines pass one chip after the other, so each chip gets them at a different time. When the computer starts, the controller measures for each group of 8 lines the right delay (**training**). That's a part of the seconds before the picture appears.
- **Termination on the chip** (ODT), switched on and off according to who is receiving.
- **Equalisation** (from DDR5 on): the receiver subtracts the remains of the previous bits (DFE, Module 41).

:::exercise Read training
A bit lasts `ui` ps. The receiver tries delays 0, step, 2·step, … and notes for each whether the test pattern was right. Write `train(ok, step)`: `ok` is a list of booleans; find the *longest* run of True and return the delay in its middle (in ps, as the mean of first and last delay of the run). Return None if nothing works.

```python starter
def train(ok, step):
    good = [k for k, v in enumerate(ok) if v]
    return good[0] * step if good else None
```

```python solution
def train(ok, step):
    best, start = None, None
    for k, v in enumerate(list(ok) + [False]):
        if v and start is None:
            start = k
        elif not v and start is not None:
            if best is None or k - start > best[1] - best[0] + 1:
                best = (start, k - 1)
            start = None
    return None if best is None else (best[0] + best[1]) / 2 * step
```

```python tests
check(train([0, 0, 1, 1, 1, 1, 1, 0, 0], 10) == 40, "the middle of the window")
check(train([1, 0, 0, 1, 1, 1, 0], 10) == 40, "a random hit at the edge doesn't count")
check(train([0] * 5, 10) is None, "nothing works: a broken line")
check(train([1, 1, 1], 5) == 5, "everything works")
```

**Line by line.** The first delay that works (starter) lies at the *edge* of the window: a little warmer, and it fails. The middle has the greatest distance from both sides. Controllers repeat this measurement while running, because the delays drift with temperature.
:::

## 40.4 Mistakes and their correction

Out of 16 GB some cells are always weak. Spare rows replace those found at the factory. In operation, radiation and leakage flip single bits: about once per year and module.

**ECC**: 8 check bits for 64 data bits: corrects one error, detects two (**SECDED**). It's a Hamming code (Module 23) plus one parity bit. Servers have it on the module. DDR5 chips additionally correct single bits *inside* the chip, because the cells have become so small that the manufacturer needs it to reach a good yield.

## 40.5 Relatives

- **LPDDR** (phones, laptops): soldered beside or on top of the processor, short lines, low voltage, deep sleep.
- **GDDR** (graphics): few chips with 32 wide and very fast lines each (over 20 Gbit/s).
- **HBM** (AI accelerators): 8–16 chips stacked on top of each other, connected by thousands of vertical holes through the silicon (**TSV**), 1024 or 2048 data lines on a silicon carrier. Over 1 TB/s per stack at a quarter of the energy per bit. Width instead of speed, since short lines cost nothing.

:::quiz multi
Which statements are correct?
- [x] Opening a row destroys the content of its cells, and the sense amplifiers write it back
- [x] The strobe travels with the data so that both have the same delay
- [ ] The first access has become ten times faster with each generation of DDR
- [x] HBM gets its bandwidth from many lines, not from very fast ones
> 14 ns were normal in 2005 already.
:::

## Challenge questions

1. **Asleep.** A laptop in standby keeps its memory for days. Who refreshes it, when the processor is off?

:::answer Answer
The chips themselves: **self-refresh**. Before switching off, the controller sends a command, and each chip then generates the refresh with its own oscillator, slower when it's cold (half as many leaks every 10 °C less). It needs some milliwatts per gigabyte. In "hibernation" the content is written to the SSD instead, and the memory is really switched off.
:::

2. **Bandwidth.** How much does a module with 6000 Mbit/s deliver at most, and why does one hardly ever reach it?

:::answer Answer
64 lines · 6 Gbit/s / 8 = 48 GB/s per module, two channels 96 GB/s. Losses: opening and closing rows, changing between reading and writing (the bus must turn round: some ns each time), refresh (4–8 % of the time), waiting for the right bank. A good controller reaches 80–90 % for sequential access, and at random with few orders in the queue below 20 %.
:::

## Plan your project: a clever memory controller

Simulate a controller with a queue. Simple strategy: first come, first served (FCFS). Clever one: **FR-FCFS**: among the waiting orders first those whose row is already open, otherwise the oldest one. Compare the throughput for sequential, random and mixed access (four programs at the same time).

**What to build.** (1) 16 banks with their times. (2) The data bus as a shared resource. (3) Both strategies. (4) Protection against starvation: nobody waits longer than 2 µs.

**Milestones.** At least 1.5 times the throughput for mixed access.

:::answer Full solution with line-by-line explanation
```python
import random

tRCD, tCL, tRP, tRAS, BURST = 14.0, 14.0, 14.0, 32.0, 2.67   # ns; one burst transfers 64 bytes

def controller(orders, clever, window=32, limit=2000.0):
    """orders: list of (bank, row). Returns GB/s, share of row hits, longest waiting time in ns."""
    row = [None] * 16                                       # open row of each bank
    ready = [0.0] * 16                                      # from when the bank accepts a column command
    since = [-1e9] * 16                                     # when its row was opened
    queue, nxt, bus, hits, longest = [], 0, 0.0, 0, 0.0
    now = 0.0
    while queue or nxt < len(orders):
        while nxt < len(orders) and len(queue) < window:
            queue.append((now, *orders[nxt])); nxt += 1
        # every bank may prepare the row that its oldest order needs, independently of the others
        seen = set()
        for t, b, r in queue:
            if b in seen: continue
            seen.add(b)
            waiting_hit = clever and any(q[1] == b and q[2] == row[b] for q in queue) and now - t < limit
            if row[b] != r and not waiting_hit and ready[b] <= now:
                start = now if row[b] is None else max(now, since[b] + tRAS) + tRP
                row[b], since[b], ready[b] = r, start, start + tRCD
        # choose the next burst
        fits = [q for q in queue if row[q[1]] == q[2] and ready[q[1]] <= now]
        pick = None
        if clever:
            pick = fits[0] if fits else None
        elif queue[0] in fits:
            pick = queue[0]
        if pick is None:                                    # nothing possible: go on to the next moment at which something changes
            now = min([ready[q[1]] for q in queue if ready[q[1]] > now] or [now + 1.0])
            continue
        queue.remove(pick)
        longest = max(longest, now - pick[0])
        start = max(now, bus)
        bus = start + BURST
        now = max(now, bus)                                 # the next column command follows one burst later
        hits += 1
    return 64 * len(orders) / (now + tCL), longest

rng = random.Random(2)
n = 6000
sequential = [(k // 128 % 16, k // 2048) for k in range(n)]
at_random = [(rng.randrange(16), rng.randrange(65536)) for _ in range(n)]
heads = [[rng.randrange(16), rng.randrange(65536), rng.randrange(128)] for _ in range(4)]
mixed = []
while len(mixed) < n:                                       # four programs, each reads in sequence at its own place
    h = heads[rng.randrange(4)]
    mixed.append((h[0], h[1]))
    h[2] += 1
    if h[2] == 128: h[0], h[2] = (h[0] + 1) % 16, 0
    if rng.random() < 0.005: h[0], h[1] = rng.randrange(16), rng.randrange(65536)
shared = [(b % 2, r) for b, r in mixed]                     # the same, but badly mapped: everything falls into two banks

print(f"limit of the bus: {64 / BURST:.0f} GB/s")
for name, o in (("sequential", sequential), ("random", at_random), ("mixed", mixed), ("mixed, 2 banks", shared)):
    a, w1 = controller(o, False)
    b, w2 = controller(o, True)
    print(f"{name:15s} first come first served {a:5.1f} GB/s | row hits first {b:5.1f} GB/s ({b / a:.1f} times), longest wait {w2:5.0f} ns")
```

**Banks work in parallel**: while one delivers data, others open their rows. Only the data bus is shared. That's the whole secret of the throughput.

**`waiting_hit`**: the clever strategy doesn't close a row as long as somebody in the queue still needs it, except if an order has waited longer than `limit`.

**Reading the results.** With sequential access both reach the limit. If several programs share the memory, the simple controller opens and closes the same rows again and again. The clever one collects orders for the open row first, and gets a multiple. The badly mapped case shows how important it is to spread the addresses over all the banks. With purely random access there are hardly any row hits to collect, but choosing whichever bank is ready still helps a lot. That works only because 32 orders are waiting at the same time. A program that needs each answer before it can ask the next question (a linked list!) gets one word per 42 ns, and no controller can help it.
:::
