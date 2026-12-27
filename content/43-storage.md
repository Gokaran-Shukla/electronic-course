---
title: "Storage: SSD and Hard Disk"
part: Part VII · Inside a Computer
focus: ★★☆ Core
time: 7 h
summary: Where the bits survive when the power goes. The flash cell and its threshold voltages; strings of two hundred cells on top of each other; why an SSD contains a computer of its own; wear, garbage and correction of thousands of errors; the hard disk with its head flying five nanometres above the disk, and the tunnelling sensor that reads it. Project - the controller of an SSD that copies less, spreads the wear, and lives longer.
---

Main memory forgets everything when it's switched off. For what should remain there are two technologies: trapped electrons and magnetised spots.

## 43.1 The flash cell

A MOSFET with an additional insulated layer between gate and channel (**charge trap**; formerly a *floating gate*). Electrons in it repel the channel's electrons: the threshold voltage rises.

- **Programming**: about 20 V at the gate; electrons tunnel through the oxide into the trap. In small steps: pulse, check, pulse, check (**ISPP**), until the threshold is right.
- **Erasing**: 20 V the other way round, for a whole block at once.
- **Reading**: apply a voltage to the gate; does the transistor conduct?

**Several bits per cell**: with 8 different thresholds a cell stores 3 bits (**TLC**), with 16 levels 4 bits (**QLC**). The distances between the levels are then only some 100 mV, and the distributions overlap.

**NAND string**: 100 to 300 cells *in series*, stacked vertically today: a hole through hundreds of layers, coated inside with oxide, trap and silicon. To read one cell, all the others get a high voltage so that they conduct in any case. The current is tiny (< 100 nA), and therefore reading takes 40–100 µs. Compensation: a **page** of 16 kB is read at once.

| | reads | programs | erases | cycles |
|---|---|---|---|---|
| SLC (1 bit) | 25 µs | 0.2 ms | 2 ms | 100 000 |
| TLC (3 bits) | 60 µs | 0.7 ms | 5 ms | 3 000 |
| QLC (4 bits) | 100 µs | 2 ms | 10 ms | 1 000 |

:::exercise Levels and errors
A cell has 2^b levels between 0 and 6 V, evenly spaced (first 0, last 6). The threshold voltage scatters with σ around its level; the reading thresholds lie in the middle. Write `raw_errors(b, sigma)`: the probability that a cell is read as the wrong level (averaged over all levels; the outer levels can only be mistaken on one side). Use `math.erfc`.

```python starter
import math

def raw_errors(b, sigma):
    d = 6 / 2 ** b
    return math.erfc(d / sigma)
```

```python solution
import math

def raw_errors(b, sigma):
    n = 2 ** b
    d = 6 / (n - 1)                                         # distance of the levels
    q = 0.5 * math.erfc(d / 2 / sigma / math.sqrt(2))       # beyond the middle, on one side
    return q * (2 * n - 2) / n
```

```python tests
check_close(raw_errors(1, 1.0), 0.00135, "one bit: 3 V on each side", tol=2e-5)
check(raw_errors(1, 0.15) < 1e-50, "practically never")
check_close(raw_errors(3, 0.15), 3.74e-3, "three bits: 0.4 % wrong", tol=2e-4)
check(raw_errors(4, 0.15) > 0.15, "four bits with the same scatter: useless, one must program much more carefully")
```

**Line by line.** With $n$ levels there are $n-1$ distances, and $2(n-1)$ borders for $n$ levels. With each additional bit the distance halves. So QLC needs very fine programming steps, and therefore time. The errors that remain nevertheless are corrected by the controller.
:::

## 43.2 A computer in the SSD

Three unpleasant properties: one writes *pages* (16 kB), but erases only *blocks* (some MB); a page can't be overwritten; each block survives only a few thousand cycles. The **controller** (several ARM or RISC-V cores with their own DRAM) hides all this:

- **Flash translation layer (FTL)**: a table: logical address → where is it really? Overwriting means: write to a new place, change the table, mark the old one as invalid. 1 GB of DRAM per TB.
- **Garbage collection**: choose a block with many invalid pages, copy the valid ones, erase it. Thus more is written than the user wanted: **write amplification** $WA\geq1$.
- **Wear levelling**: spread erasing evenly over all blocks.
- **Error correction**: **LDPC** codes correct more than 100 wrong bits per kilobyte. If that's not enough, read again with shifted thresholds.
- **SLC cache**: write quickly with one bit per cell, repack later when nothing else is going on. That's why an SSD gets slow after some 100 GB in one go.
- **Parallelism**: 8 channels with 4–16 chips each. A single chip delivers 0.2–0.5 GB/s, all together 7–14 GB/s.
- **Power failure**: large capacitors in server drives supply the energy to save the table.

:::quiz single
You delete a file of 10 GB on an SSD. Why does the system also send a command called TRIM?
- [ ] So that nobody can read the file
- [x] So that the controller knows that these pages are garbage and needn't copy them any more
- [ ] So that the cells are erased at once
- [ ] So that the address table gets smaller
> Without TRIM the drive only knows about garbage when the addresses are written again.
:::

## 43.3 The hard disk

Still the cheapest storage per terabyte. A disk turns at 7200 revolutions per minute; above it, on a cushion of air (or helium), flies a head at a distance of about **1–5 nm**. In proportion: a jumbo jet flying at full speed less than a millimetre above the ground.

- **Writing**: a coil in the head magnetises spots of 50 nm × 10 nm. In the newest drives a laser heats the spot for a nanosecond to some 400 °C (**HAMR**), since only then can very hard magnetic grains be turned over.
- **Reading**: a **magnetic tunnel junction**: two ferromagnetic layers, separated by 1 nm of MgO. If the magnetisations are parallel, more electrons tunnel than when they're opposite (**TMR**). One layer is fixed, the other one follows the field of the disk. The resistance changes by some 10–50 %, and an amplifier with less than 1 nV/√Hz makes a signal of it.
- **Positioning**: a coil in the field of permanent magnets (**voice coil**) moves the arm. Between the data lie position marks (**servo**). A control loop (Module 37) holds the head on a track of 50 nm, with 20 to 50 corrections per millisecond.
- **Motor**: brushless, three phases, a bridge of six MOSFETs.
- **Read channel**: the pulses of neighbouring bits overlap. Instead of deciding on each bit, one looks for the *most probable sequence* (Viterbi algorithm).

:::exercise How long does it take?
Write `disk_time(kB, rpm, seek_ms, MBps)`: average time in ms for a random access: seek + half a revolution + transfer. And `iops(t_ms, parallel=1)`: accesses per second. And `tmr_signal(R, tmr, I)`: the difference in voltage between parallel (R) and antiparallel (R·(1 + tmr)) at the current I.

```python starter
def disk_time(kB, rpm, seek_ms, MBps):
    return seek_ms + kB / MBps

def iops(t_ms, parallel=1):
    return 1 / t_ms

def tmr_signal(R, tmr, I):
    return R * I
```

```python solution
def disk_time(kB, rpm, seek_ms, MBps):
    half = 60000 / rpm / 2
    return seek_ms + half + kB / 1000 / MBps * 1000

def iops(t_ms, parallel=1):
    return parallel * 1000 / t_ms

def tmr_signal(R, tmr, I):
    return I * R * tmr
```

```python tests
t = disk_time(4, 7200, 8.5, 250)
check_close(t, 12.68, "4 kB from a hard disk: 12.7 ms", tol=0.01)
check_close(iops(t), 78.9, "79 per second", tol=0.1)
check_close(iops(0.07, 64) / iops(t), 11594, "an SSD with 64 chips working at the same time: ten thousand times more", tol=30)
check_close(disk_time(1e6, 7200, 8.5, 250), 4012.7, "but 1 GB in one piece takes only 4 s", tol=1)
check_close(tmr_signal(500, 0.3, 1e-4) * 1000, 15, "a read head: 15 mV")
```

**Line by line.** For small pieces the mechanics determine everything, for large ones the data rate. That's why hard disks are still used for films and backups, and SSDs for everything where many small things are fetched. The same distinction as with rows in DRAM, a million times slower.
:::

:::quiz multi
Which statements are correct?
- [x] A flash page can't be overwritten without erasing its block first
- [x] More bits per cell mean more errors and slower writing
- [ ] The read head of a modern hard disk is a small coil
- [x] The controller distributes the wear over all the blocks
> The coil only writes. Reading is done by a tunnel junction.
:::

## Challenge questions

1. **Forgetting.** An SSD lies in a drawer for two years. What can happen, and what makes it worse?

:::answer Answer
The trapped electrons leak out slowly, the thresholds sink, and at some point there are more errors than the code can correct. It's faster with worn-out cells (damaged oxide) and at high temperatures (roughly: 10 °C more halve the time). A new TLC drive keeps its data for years, one at the end of its life is guaranteed to do so only for a few months. In operation the controller reads everything through from time to time and rewrites weak pages (*refresh*). In the drawer nobody does that. For archives, hard disks or tapes are better.
:::

2. **Smallest magnet.** Why can't the magnetic spots be made as small as one likes?

:::answer Answer
The energy that holds the magnetisation of a grain is $K_uV$ (anisotropy times volume). If it approaches $kT$, heat turns the magnetisation over by itself (*superparamagnetism*). For ten years one needs $K_uV\gtrsim60\,kT$. Smaller $V$ requires a larger $K_u$: harder magnets such as FePt. These can't be written with the field of any coil... unless one heats them for a moment. That's exactly what HAMR does. Three requirements contradict each other: fine grains, stability, writability: the *trilemma* of magnetic recording.
:::

## Plan your project: the controller of an SSD

Simulate an SSD with 64 blocks of 64 pages, of which the user sees 85 %. The user writes 90 % of the time to only 10 % of the addresses. Compare: (a) simple garbage collection, (b) with separation of hot and cold data, (c) additionally with wear levelling. Measure write amplification and the spread of wear.

**What to build.** (1) The table and the lists. (2) Garbage collection. (3) Both improvements. (4) Lifetime: until the first block reaches 200 erasures (a small number, so that the simulation stays short).

**Milestones.** Every read gives what was written last. Lifetime at least 1.25 times as long.

:::answer Full solution with line-by-line explanation
```python
import random

BLOCKS, PAGES = 64, 64
USER = int(BLOCKS * PAGES * 0.85)

class SSD:
    def __init__(self, split=False, level=False):
        self.where = {}                                     # logical page -> (block, page)
        self.owner = [[None] * PAGES for _ in range(BLOCKS)]      # which logical page lies here (None: empty or garbage)
        self.data = [[None] * PAGES for _ in range(BLOCKS)]
        self.valid, self.wear = [0] * BLOCKS, [0] * BLOCKS
        self.free = list(range(BLOCKS))
        self.split, self.level = split, level
        self.open = {}                                      # stream -> [block, next page]
        self.host = self.flash = 0

    def place(self, lpn, value, stream):
        if stream not in self.open or self.open[stream][1] == PAGES:
            k = min(range(len(self.free)), key=lambda q: self.wear[self.free[q]]) if self.level else 0
            self.open[stream] = [self.free.pop(k), 0]
        b, p = self.open[stream]
        self.open[stream][1] += 1
        if lpn in self.where:                               # the old place becomes garbage
            ob, op = self.where[lpn]
            self.owner[ob][op] = None
            self.valid[ob] -= 1
        self.where[lpn], self.owner[b][p], self.data[b][p] = (b, p), lpn, value
        self.valid[b] += 1
        self.flash += 1

    def clean(self):
        busy = {o[0] for o in self.open.values()} | set(self.free)
        full = [b for b in range(BLOCKS) if b not in busy]
        victim = min(full, key=lambda b: self.valid[b])     # as little as possible to copy
        if self.level and max(self.wear) - min(self.wear[b] for b in full) > 20:
            victim = min(full, key=lambda b: self.wear[b])  # get a hardly used block, full of cold data, back into circulation
        for p in range(PAGES):
            if self.owner[victim][p] is not None:
                self.place(self.owner[victim][p], self.data[victim][p], "cold" if self.split else "all")
        self.wear[victim] += 1
        self.free.append(victim)

    def write(self, lpn, value):
        self.host += 1
        self.place(lpn, value, "hot" if self.split else "all")
        while len(self.free) < 3:
            self.clean()

    def read(self, lpn):
        b, p = self.where[lpn]
        return self.data[b][p]

def user(seed):
    rng = random.Random(seed)
    for lpn in range(USER): yield lpn, 0                    # first fill everything once
    n = 0
    while True:
        n += 1
        yield (rng.randrange(USER // 10) if rng.random() < 0.9 else rng.randrange(USER)), n

print("                         write amplification   wear (least … most)   life in drive fills until 200 erasures")
base = None
for name, kw in (("simple               ", {}), ("hot and cold separate", {"split": True}), ("+ wear levelling     ", {"split": True, "level": True})):
    d, truth = SSD(**kw), {}
    for lpn, v in user(1):
        d.write(lpn, v)
        truth[lpn] = v
        if max(d.wear) >= 200: break
    assert all(d.read(k) == v for k, v in truth.items())
    life = d.host / USER
    base = base or life
    print(f"{name}         {d.flash / d.host:5.2f}               {min(d.wear):3d} … {max(d.wear):3d}              {life:5.0f}   ({life / base:.1f} times)")
```

**`place`** never overwrites: the new version goes to the next free page, and the table shows where. The `assert` at the end checks the most important thing: that each address gives back what was written last.

**Hot and cold**: whatever has survived a garbage collection hasn't been changed for a long time: it's cold. If it's put into blocks of its own, then the blocks of hot data consist almost entirely of garbage when their turn comes, and nothing needs to be copied.

**Wear levelling**: cold data block their blocks for ever, so the others wear out in their place. Now and then such a block is therefore moved on purpose. That costs a few additional writes, and gains lifetime.

**Reading the results.** Separating reduces the copying, but the wear becomes *more uneven*: the cold blocks are never touched. Only both together make the drive live longest. In real controllers there are dozens of such rules; and the software in an SSD has more lines than the first operating systems for PCs.
:::
