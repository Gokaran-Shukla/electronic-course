---
title: "Boolean Algebra and Combinational Logic"
part: Part IV · Digital
focus: ★★★ Essential
time: 7 h
summary: Thinking with zeros and ones. Numbers in binary, two's complement; truth tables, laws, De Morgan; how to get the smallest circuit from a table, with Karnaugh maps and with a program; the standard blocks from which all chips are composed - multiplexer, decoder, encoder; hazards. Project - a program that minimises logic, tried on a seven-segment display.
---

George Boole wrote an algebra of thought in 1854. In 1937, in his master's thesis, Claude Shannon noticed that it describes switches. Since then one can *calculate* circuits.

## 20.1 Numbers

$n$ wires carry $2^n$ patterns. As a number: $\sum b_i2^i$. Hexadecimal combines four bits: `1010 1111` = `AF`.

**Negative numbers: two's complement.** The highest bit counts $-2^{n-1}$. With 8 bits: −128 … 127. To negate: invert all bits and add 1. The beauty of it: *the same adder* works for signed and unsigned numbers.

**Overflow.** 127 + 1 = −128 with 8 bits. Hardware doesn't warn by itself. When extending to more bits, copy the sign bit.

**Fixed point.** Put an imaginary point somewhere: Q4.4 means 4 bits before and 4 after it. Most signal processing on chips calculates like this. Floating point costs ten times as much.

## 20.2 The algebra

AND ($AB$), OR ($A+B$), NOT ($\bar A$). Laws as with numbers, and some unusual ones: $A+A = A$, $A+AB = A$, $A+BC = (A+B)(A+C)$, and the most important, **De Morgan**:

$$\overline{AB} = \bar A+\bar B,\qquad\overline{A+B} = \bar A\,\bar B .$$

It turns AND–OR into NAND–NAND: *draw the circuit with AND and OR, then replace all gates by NANDs*. The two inversions between the stages cancel.

**NAND is enough for everything.** $\bar A = \overline{AA}$, and with NOT and NAND you have AND and OR.

:::exercise Two's complement
Write `to_bits(x, n)`: the n-bit pattern of the integer x as a string (error `ValueError` if it doesn't fit), and `from_bits(s)`, signed. And `add(a, b, n)`: return (the n-bit signed result, overflow yes/no).

```python starter
def to_bits(x, n):
    return format(abs(x), f"0{n}b")

def from_bits(s):
    return int(s, 2)

def add(a, b, n):
    return a + b, False
```

```python solution
def to_bits(x, n):
    if not -2 ** (n - 1) <= x < 2 ** (n - 1):
        raise ValueError(f"{x} needs more than {n} bits")
    return format(x % 2 ** n, f"0{n}b")

def from_bits(s):
    return int(s, 2) - (2 ** len(s) if s[0] == "1" else 0)

def add(a, b, n):
    s = from_bits(format((a + b) % 2 ** n, f"0{n}b"))
    return s, s != a + b
```

```python tests
check(to_bits(-1, 8) == "11111111" and to_bits(-128, 8) == "10000000" and to_bits(5, 4) == "0101", "patterns")
check(all(from_bits(to_bits(x, 6)) == x for x in range(-32, 32)), "there and back")
check(add(100, 27, 8) == (127, False) and add(127, 1, 8) == (-128, True) and add(-100, -100, 8) == (56, True), "with overflow")
check_raises(lambda: to_bits(128, 8), ValueError, "128 doesn't fit into 8 signed bits")
```

**Line by line.** Two's complement is calculating modulo $2^n$; Python's `%` already gives the right positive remainder. Overflow occurs only if both have the same sign and the result has the other one.
:::

## 20.3 From the table to the circuit

Every function of $n$ inputs can be written as a **truth table** with $2^n$ rows. For each row with a 1, take an AND of all inputs (inverted where they are 0), and connect them by OR: **sum of products**. Always possible, but usually far too large.

**Simplify** by $AB+A\bar B = A$: two terms that differ in one variable merge. In a **Karnaugh map** such neighbours lie side by side (order 00, 01, 11, 10!). Look for the largest rectangles of $2^k$ ones; each is a product; cover all ones with as few as possible. Where the output doesn't matter (**don't care**), choose what's convenient.

By hand that works up to 4, at most 5 variables. For more there are programs (project).

:::quiz single
$F = AB+\bar AC+BC$. Which term is superfluous?
- [ ] AB
- [ ] ĀC
- [x] BC
- [ ] None
> If B = C = 1, then AB or ĀC is already 1, whatever A is. (*Consensus* theorem.) But see section 20.5: the superfluous term can be useful.
:::

## 20.4 Standard blocks

- **Multiplexer** (MUX): chooses one of several inputs. $Y = \bar SA+SB$. The hardware form of *if*.
- **Decoder**: $n$ bits → one of $2^n$ lines. Selects the memory row, the register, the device.
- **Priority encoder**: the number of the highest line that's 1. For interrupts and floating point.
- **Comparator**, **shifter** (a tree of multiplexers: $\log_2n$ levels), **parity** (a tree of XORs).

A table of $2^k$ bits with a multiplexer can represent *any* function of $k$ inputs. This is the **LUT**, and a chip full of them, with programmable wires in between, is an **FPGA**: hardware that you can change within seconds.

:::exercise Blocks without if
Describe with only `&`, `|`, `^` and `1 ^ x` on single bits (0/1): `mux(s, a, b)`; `decoder(a1, a0)`, which returns the list of the 4 outputs; `priority(d)` for the list d[0..3]: return (valid, y1, y0) with the highest index that is 1. Comparison operators and `if` aren't allowed.

```python starter
def mux(s, a, b):
    return b if s else a

def decoder(a1, a0):
    return [a1 & a0] * 4

def priority(d):
    return 0, 0, 0
```

```python solution
def mux(s, a, b):
    return ((1 ^ s) & a) | (s & b)

def decoder(a1, a0):
    n1, n0 = 1 ^ a1, 1 ^ a0
    return [n1 & n0, n1 & a0, a1 & n0, a1 & a0]

def priority(d):
    valid = d[0] | d[1] | d[2] | d[3]
    y1 = d[3] | d[2]
    y0 = d[3] | ((1 ^ d[2]) & d[1])
    return valid, y1, y0
```

```python tests
from itertools import product
check(all(mux(s, a, b) == (b if s else a) for s, a, b in product((0, 1), repeat=3)), "multiplexer")
check(all(decoder(a >> 1, a & 1) == [int(k == a) for k in range(4)] for a in range(4)), "decoder")
ok = True
for d in product((0, 1), repeat=4):
    v, y1, y0 = priority(d)
    hi = max([k for k in range(4) if d[k]], default=None)
    ok &= (v == 0) if hi is None else (v == 1 and 2 * y1 + y0 == hi)
check(ok, "priority encoder, all 16 inputs")
class Bit(int):
    """A bit that notices when it is used in a condition."""
    def __bool__(self):
        raise TypeError("no if on signals")
    __and__ = __rand__ = lambda a, b: Bit(int(a) & int(b))
    __or__ = __ror__ = lambda a, b: Bit(int(a) | int(b))
    __xor__ = __rxor__ = lambda a, b: Bit(int(a) ^ int(b))
check(int(mux(Bit(1), Bit(0), Bit(1))) == 1 and int(priority([Bit(0), Bit(1), Bit(0), Bit(0)])[2]) == 1, "without if")
```

**Line by line.** y0 must be 1 for index 3 or 1; but 1 counts only if 2 isn't set (3 is already covered). Hardware always calculates *everything* at the same time, also the branch that isn't needed; a multiplexer then chooses.
:::

## 20.5 Hazards

Signals take time. With $Y = \bar SA+SB$ and $A = B = 1$, $Y$ should stay 1 when $S$ changes. But $\bar S$ comes later than $S$: for a moment both products are 0, and $Y$ dips. Such a **glitch** (hazard) costs energy, and in a clock or a reset line it's fatal. The "superfluous" term $AB$ covers the gap.

In synchronous circuits (Module 21) one waits until everything has calmed down, and only then looks. That's the main reason for the clock.

:::quiz multi
Which statements are correct?
- [x] With NAND gates alone every logic function can be built
- [x] In two's complement there's one more negative number than positive ones
- [ ] The circuit with the fewest gates is always the fastest
- [x] A 4-input LUT can realise any of 65 536 functions
> $2^{2^4} = 65536$.
:::

## Challenge questions

1. **How many are needed?** Shannon showed that most functions of $n$ inputs need about $2^n/n$ gates. So 64-bit adders would be impossible. Why do they exist all the same?

:::answer Answer
"Most functions" are random tables without any structure. What we want to calculate has a lot of structure, and an adder needs only about $5n$ gates. (Interesting: nobody has yet been able to *prove* for a specific useful function that it needs more than about $5n$ gates. That's one of the great open questions of computer science.)
:::

2. **Gray code.** A rotary encoder reads three bits. Between 011 and 100 all three change, but not at exactly the same moment. What goes wrong, and what does one do?

:::answer Answer
For a moment any combination can appear, e.g. 111. In **Gray code** (000, 001, 011, 010, 110, …) neighbours differ in only one bit; so one reads either the old or the new value, never nonsense. Conversion: $g = b\oplus(b\gg1)$. The same trick is used to pass counters between two clock domains (Module 21), and the Karnaugh map has it in its axes.
:::

## Plan your project: a logic minimiser

Write the Quine–McCluskey method: find all prime implicants, then a small cover. Apply it to the seven segments of a digit display (inputs 0–9; 10–15 don't care). Compare with the unsimplified form, and verify with the Verilog simulator of the course.

**What to build.** (1) Merge terms that differ in one bit, until nothing changes. (2) Choose a cover: first the essential ones, then greedily. (3) Produce Verilog. (4) Verify all ten digits.

**Milestones.** About half of the products disappear, and many of the rest are shared.

:::answer Full solution with line-by-line explanation
```python
from tinyverilog import simulate

def primes(ones, dc, n):
    """All prime implicants as pairs (value, mask); mask bits are 'any'."""
    level = {(m, 0) for m in ones | dc}
    result = set()
    while level:
        merged, new = set(), set()
        for v, m in level:
            for b in range(n):
                bit = 1 << b
                if not m & bit and (v ^ bit, m) in level:
                    new.add((v & ~bit, m | bit))
                    merged |= {(v, m), (v ^ bit, m)}
        result |= level - merged
        level = new
    return result

def minimise(ones, dc, n):
    P = primes(ones, dc, n)
    covers = {p: {m for m in ones if (m & ~p[1]) == p[0]} for p in P}
    left, chosen = set(ones), []
    for m in ones:                                          # essential: only one prime implicant covers m
        who = [p for p in P if m in covers[p]]
        if len(who) == 1 and who[0] not in chosen:
            chosen.append(who[0])
    for p in chosen:
        left -= covers[p]
    while left:
        best = max(sorted(P), key=lambda p: (len(covers[p] & left), bin(p[1]).count("1")))
        chosen.append(best)
        left -= covers[best]
    return chosen

SEG = {0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg"}
dc = set(range(10, 16))

def product_text(p):
    v, m = p
    t = [("" if v >> b & 1 else "~") + f"d[{b}]" for b in (3, 2, 1, 0) if not m >> b & 1]
    return "(" + " & ".join(t) + ")" if t else "1'b1"

lines, before, after, shared = [], 0, 0, set()
for s in "abcdefg":
    ones = {k for k, v in SEG.items() if s in v}
    c = minimise(ones, dc, 4)
    before += len(ones); after += len(c); shared |= set(c)
    lines.append(f"  assign {s} = {' | '.join(map(product_text, c))};")
print("\n".join(lines))
print(f"products: {before} without, {after} with simplification, {len(shared)} different ones (they can be shared)")

out = simulate("module seg(input [3:0] d, output a, b, c, d1, e, f, g);\n" + "\n".join(lines).replace("assign d =", "assign d1 =") + """
endmodule
module tb;
  reg [3:0] d; wire a, b, c, d1, e, f, g; integer k;
  seg dut(d, a, b, c, d1, e, f, g);
  initial for (k = 0; k < 10; k = k + 1) begin d = k; #1; $display("%0d %b%b%b%b%b%b%b", k, a, b, c, d1, e, f, g); end
endmodule""")
ok = True
rows = [ln.split() for ln in out.strip().splitlines()]
for k, bits in rows:
    ok &= "".join(s for s, x in zip("abcdefg", bits) if x == "1") == SEG[int(k)]
print("Verilog check of all ten digits:", "correct" if ok and len(rows) == 10 else "WRONG")
for r in (lambda b: [" _ " if b[0] == "1" else "   ", ("|" if b[5] == "1" else " ") + ("_" if b[6] == "1" else " ") + ("|" if b[1] == "1" else " "), ("|" if b[4] == "1" else " ") + ("_" if b[3] == "1" else " ") + ("|" if b[2] == "1" else " ")],):
    pic = [r(b) for _, b in rows]
    for line in range(3):
        print(" ".join(p[line] for p in pic))
```

**(value, mask)**: a term like `1-0-` is stored as value 1000 and mask 0101. Two terms with the same mask and one different bit merge.

**Don't cares** take part in the merging but needn't be covered: that makes the rectangles larger.

**The cover** is a hard problem in general (set cover, NP-complete). Greedy choice is nearly always good enough.

**Reading the results.** Half of the products are gone, and of the rest only about 15 are different. Real synthesis programs (Module 27) go further: they don't stay with two levels, but look for common parts in many levels, because a NAND with eight inputs would be slow. The first step is still this one.
:::
