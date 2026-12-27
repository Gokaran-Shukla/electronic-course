---
title: "Keyboard, Mouse, Display, Sound, Network"
part: Part VII · Inside a Computer
focus: ★★★ Essential
time: 7 h
summary: The parts through which you and the world talk to the computer. The key matrix and its ghosts; the mouse that takes a thousand photographs a second; touch as a change of capacitance; how a picture gets onto the glass, line by line; sound from numbers, and the amplifier that switches; the camera pixel; plugs that isolate. Project - a display controller in Verilog that writes text on the screen from a character memory.
---

Electronics that calculates is invisible. What you see and touch are its edges: keys, light, sound. Each one hides a small, clever circuit.

## 44.1 The keyboard

100 keys with a line each would be 100 contacts. So they sit in a **matrix**, e.g. 8 rows × 16 columns: 24 lines. A small controller pulls one row after the other to 0 and reads the columns (with pull-up resistors): a pressed key connects its row with its column. A thousand rounds per second.

**Ghosts.** If three corners of a rectangle are pressed, current finds a way through the three keys, and the fourth *seems* pressed. A **diode** at each key prevents it (good keyboards), or the controller recognises the situation and ignores further keys.

**Bouncing.** A contact closes and opens several times within 1–5 ms:

:::widget schematic Push button with bounce filter
:::

In software: a key counts as pressed only when it's been read the same several times in a row.

:::exercise Scan the matrix
Write `scan(pressed, rows, cols, diodes)`: `pressed` is a set of (r, c). For each row r (pulled to 0), find all the columns that go to 0; without diodes the current spreads through all pressed keys in both directions (row→column→row …); with diodes only directly. Return the set of keys that the controller believes to be pressed.

```python starter
def scan(pressed, rows, cols, diodes=False):
    return set(pressed)
```

```python solution
def scan(pressed, rows, cols, diodes=False):
    seen = set()
    for r in range(rows):
        low_r, low_c = {r}, set()
        while True:
            c_new = {c for a, c in pressed if a in low_r} - low_c
            low_c |= c_new
            r_new = set() if diodes else {a for a, c in pressed if c in low_c} - low_r
            low_r |= r_new
            if not c_new and not r_new:
                break
        seen |= {(r, c) for c in low_c}
    return seen
```

```python tests
three = {(0, 0), (0, 1), (1, 0)}
check(scan({(2, 3)}, 4, 4) == {(2, 3)}, "one key")
check(scan({(0, 0), (1, 1)}, 4, 4) == {(0, 0), (1, 1)}, "two keys are never a problem")
check(scan(three, 4, 4) == three | {(1, 1)}, "three corners: the ghost appears at the fourth")
check(scan(three, 4, 4, diodes=True) == three, "diodes drive it away")
```

**Line by line.** Row 1 is pulled low; key (1,0) pulls column 0 low; key (0,0) pulls row 0 low; key (0,1) pulls column 1 low. The controller sees: row 1, column 1. With diodes the current can't flow from the column back into a row.
:::

## 44.2 Mouse and touch

**Optical mouse**: an LED or laser lights the table at a flat angle; a tiny camera (30 × 30 pixels) takes 1000 to 10 000 pictures per second; a fixed circuit finds the shift between two pictures by comparing them at all neighbouring positions (**correlation**) and choosing the best match. The sum of the shifts goes over USB.

**Touchscreen**: transparent rows and columns of conductive lines. Where they cross there's a capacitance of about 1 pF. A finger takes away some 0.1–0.3 pF of it, because it's grounded through your body. The controller drives the rows with a pattern and measures the charge at the columns (transimpedance amplifier with a capacitor as the feedback, then an ADC). The *centre of gravity* of the changes gives the position to 0.1 mm, although the lines are 4 mm apart.

## 44.3 The display

**Liquid crystal (LCD)**: light behind, two polarisers crossed at 90°, between them a liquid whose molecules turn the light, depending on the voltage. Each pixel is a light valve in three colours. At each pixel sits a **thin-film transistor** (TFT) and a storage capacitor: *that's a DRAM cell* (Module 40)! Row by row the gate line is raised, and all columns write their voltages at the same time.

**OLED**: each pixel glows by itself. Light needs *current*, so there are at least two transistors: one stores the voltage, the second makes a current of it (Module 9). Since the thresholds of the transistors differ, real pixels have 6 or 7 with which this error is measured and subtracted.

**The picture signal** goes line by line, from left to right, at a fixed beat. For historical reasons (the electron beam of picture tubes had to fly back) there are pauses at the end of each line and picture: *blanking*, with the **sync** pulses in it.

| Resolution | whole line incl. pauses | lines | pictures/s | pixel clock |
|---|---|---|---|---|
| 640 × 480 | 800 | 525 | 60 | 25.2 MHz |
| 1920 × 1080 | 2200 | 1125 | 60 | 148.5 MHz |
| 3840 × 2160 | 4400 | 2250 | 60 | 594 MHz |

The **display controller** reads the framebuffer from main memory (4K at 60 Hz: 2 GB/s, without ever being late), and sends it over HDMI or DisplayPort: serial links as in Module 41.

:::exercise Where's the beam?
VGA 640 × 480: line: 640 visible, 16 front porch, 96 sync, 48 back porch (800). Picture: 480 visible, 10, 2 sync, 33 (525). Write `vga(n)`: for the pixel clock n (from 0): (x, y, visible, hsync, vsync), with the sync signals active *low* (0 during the pulse).

```python starter
def vga(n):
    x, y = n % 640, n // 640
    return x, y, True, 1, 1
```

```python solution
def vga(n):
    x, y = n % 800, n // 800 % 525
    h = 0 if 656 <= x < 752 else 1
    v = 0 if 490 <= y < 492 else 1
    return x, y, x < 640 and y < 480, h, v
```

```python tests
check(vga(0) == (0, 0, True, 1, 1), "top left")
check(vga(700) == (700, 0, False, 0, 1), "during the horizontal sync")
check(vga(800 * 490 + 5)[4] == 0 and vga(800 * 492)[4] == 1, "vertical sync: two lines")
check(sum(vga(n)[2] for n in range(800 * 525)) == 640 * 480, "307 200 visible pixels per picture")
check(vga(800 * 525) == vga(0), "and again from the top")
```

**Line by line.** Two counters and some comparators, no more. At 25.2 MHz the picture starts anew 60 times a second. You'll build exactly this in Verilog in the project.
:::

## 44.4 Sound

**Out**: numbers (48 000 per second, 16–24 bits) → delta-sigma DAC (Module 18) → amplifier. Headphones: a class AB amplifier: two transistors, one pushes, one pulls:

:::widget schematic Push-pull output stage
:::

Look at the signal: around zero there's a kink (**crossover distortion**), since both transistors need 0.6 V. The remedy: a small bias voltage between the bases, plus feedback with an op-amp.

**Loudspeakers**: **class D**: the output only switches between plus and minus at 300 kHz–2 MHz, and the duty cycle follows the sound. It's a buck converter (Module 17) whose target is music. Efficiency 90 % instead of 50 %. That's why a phone can be so loud.

**In**: microphone → low-noise amplifier (Module 15) → delta-sigma ADC.

## 44.5 Camera and network

**Camera pixel**: a photodiode, whose charge is collected during the exposure, and four transistors: transfer, reset, follower, row selection. *Correlated double sampling*: measure right after the reset, measure again with the charge, subtract: so the $kT/C$ noise of the reset (Module 15) disappears. At the lower end of each column sits an ADC: thousands at the same time.

**Wired network**: four pairs in the cable, each in *both directions at the same time* (an echo canceller subtracts what one sends oneself). A small **transformer** at each socket isolates the device: the earths of two buildings may differ by many volts.

**Wireless**: Module 36.

:::quiz single
Why does a touchscreen not work with normal gloves?
- [ ] The pressure is too small
- [x] The finger is too far away, so it hardly changes the capacitance
- [ ] The glove is too warm
- [ ] The glove blocks the light
> A capacitance falls with the distance. Gloves with conductive threads bring the "finger" back to the glass.
:::

:::quiz multi
Which statements are correct?
- [x] A pixel of an LCD contains a transistor and a capacitor like a DRAM cell
- [x] Diodes in a keyboard matrix prevent ghosts
- [ ] A class D amplifier needs a large heat sink
- [x] The blanking interval in the picture signal comes from the time of picture tubes
> Today sound data travel in these pauses.
:::

## Challenge questions

1. **From key to pixel.** You press a key, and 50 ms later the letter appears. Where does the time go?

:::answer Answer
Travel of the key and debouncing 5 ms, matrix scan 1 ms, USB poll 1–8 ms, operating system 1 ms, program 1–20 ms, waiting for the next picture 0–16 ms, drawing 5–16 ms, transfer line by line up to 16 ms, liquid crystal 2–10 ms. The *calculation* takes the least time. That's why gamers have keyboards and monitors with 1000 and 240 Hz, and why an Apple II from 1977 reacted faster than many a computer today.
:::

2. **Flicker.** Some people get headaches from certain displays at low brightness. Why?

:::answer Answer
The brightness is often set by PWM: the backlight (or the OLED) is switched on and off at 200–500 Hz. The eye sees no flicker, but with every movement of the gaze a chain of ghost images appears. Better: PWM at over 2 kHz, or a real change of the current. The latter is difficult for OLEDs at small brightness, since the transistors then work near the threshold, where their differences show most (Module 9).
:::

## Plan your project: text on the screen

Build a text display controller in Verilog: a character memory (8 columns × 2 lines), a character generator with 5 × 7 dots (cells of 8 × 8 pixels), counters for a small picture of 64 × 16 visible pixels with blanking, and sync signals. Catch the pixels in Python and show the picture.

**What to build.** (1) Two counters with sync. (2) Character memory → font ROM → shift register. (3) Two clocks of delay through the memories: take care that the picture isn't shifted. (4) A cursor that blinks from picture to picture.

**Milestones.** "HELLO" is readable, and exactly 64 × 16 pixels are visible.

:::answer Full solution with line-by-line explanation
```python
from tinyverilog import Simulator

FONT = {" ": [0] * 7, "H": [17, 17, 17, 31, 17, 17, 17], "E": [31, 16, 16, 30, 16, 16, 31], "L": [16, 16, 16, 16, 16, 16, 31],
        "O": [14, 17, 17, 17, 17, 17, 14], "V": [17, 17, 17, 17, 17, 10, 4], "S": [15, 16, 16, 14, 1, 1, 30], "I": [14, 4, 4, 4, 4, 4, 14],
        "!": [4, 4, 4, 4, 4, 0, 4], "3": [30, 1, 1, 14, 1, 1, 30], "7": [31, 1, 2, 4, 8, 8, 8], "C": [14, 17, 16, 16, 16, 17, 14]}
CODES = {c: k for k, c in enumerate(FONT)}
TEXT = ["HELLO !", "VLSI 37"]

rom = "\n".join(f"      7'd{8 * CODES[c] + r}: glyph = 5'd{row};" for c, rows in FONT.items() for r, row in enumerate(rows))
ram = "\n".join(f"    text[{8 * y + x}] = {CODES[ch]};" for y, line in enumerate(TEXT) for x, ch in enumerate(line.ljust(8)))

SRC = f"""
module display(input clk, input rst, output reg pixel, output reg visible, output reg hsync, output reg vsync, output reg [3:0] frame);
  // 64 visible + 16 pause = 80 clocks per line; 16 visible + 4 pause = 20 lines
  reg [6:0] x; reg [4:0] y;
  wire last_x = (x == 7'd79), last_y = (y == 5'd19);
  always @(posedge clk)
    if (rst) begin x <= 0; y <= 0; frame <= 0; end
    else begin
      x <= last_x ? 7'd0 : x + 7'd1;
      if (last_x) y <= last_y ? 5'd0 : y + 5'd1;
      if (last_x & last_y) frame <= frame + 4'd1;
    end

  // first clock: which character stands here?
  reg [3:0] text [0:15];
  reg [3:0] ch; reg [2:0] row1, col1; reg vis1, hs1, vs1, cur1;
  always @(posedge clk) begin
    ch <= text[{{y[3], x[5:3]}}];
    row1 <= y[2:0]; col1 <= x[2:0];
    vis1 <= (x < 7'd64) & (y < 5'd16);
    hs1 <= !(x >= 7'd68 & x < 7'd76);
    vs1 <= !(y == 5'd17);
    cur1 <= (x[5:3] == 3'd7) & (y[3] == 1'b1) & frame[0];         // the cursor: last place of the second line, blinking
  end

  // second clock: which dots does this line of the character have?
  reg [4:0] glyph;
  always @* begin
    glyph = 5'd0;
    case ({{ch, row1}})
{rom}
      default: glyph = 5'd0;
    endcase
  end
  wire [7:0] dots = {{1'b0, glyph, 2'b00}};
  always @(posedge clk) begin
    pixel <= vis1 & (dots[3'd7 - col1] | (cur1 & row1 == 3'd6));
    visible <= vis1; hsync <= hs1; vsync <= vs1;
  end
  initial begin
{ram}
  end
endmodule
"""
sim = Simulator(SRC, top="display", trace=False)
sim["clk"], sim["rst"] = 0, 1
sim.clock("clk", 3)
sim["rst"] = 0

line, picture, count, hs, frames = "", [], 0, 0, 0
for t in range(2 * 80 * 20 - 4):                            # two pictures
    sim.clock("clk")
    if sim["visible"]:
        line += "#" if sim["pixel"] else "."
        count += 1
    elif line:
        picture.append(line)
        line = ""
    hs += sim["hsync"] == 0
    if len(picture) == 16:
        frames += 1
        print(f"picture {frames}:")
        if frames == 1: print("\n".join("   " + p for p in picture))
        else: print("   (second text line) " + "\n                      ".join(picture[12:16]))
        picture = []
print(f"{count} visible pixels in {frames} pictures of 64 x 16; horizontal sync active for {hs / 40:.0f} clocks per line")
```

**Counters** `x` and `y` are the whole beat of the picture. Everything else hangs on them.

**A character memory** needs only 1 byte for 64 pixels: that's how the first PCs managed with 4 kB for a screen. `x[5:3]` is the column of the character, `x[2:0]` the dot in it: dividing by 8 costs nothing in hardware.

**Two clocks of delay**: the memory answers after one clock, the output register needs another one. So *everything* that belongs to this pixel (`visible`, `hsync`, …) must be delayed by the same amount. If one forgets this, the picture stands crooked by two pixels.

**The cursor** uses the lowest bit of the picture counter.

**Reading the results.** Text appears. With 640 × 480 instead of 64 × 16 and a pixel clock of 25 MHz, it would be a real VGA output: connect it with three resistors to a monitor and it runs. In Module 45 a processor writes into this character memory.
:::
