# Electronics Mastery: from Ohm's law to your own chip

An interactive, open course in **55 modules (~410 hours)** with **an open design suite in the browser**. You begin with a battery and a resistor. You end with a processor that you've designed yourself, as a chip layout with timing, power and design rules checked. Then you look inside a computer, a graphics chip, a mobile phone, an electric car, a TV, a router and medical devices, circuit by circuit.

**▶ Open the course website: https://gokaran-shukla.github.io/electronic-course/**

## The seven maps

Clickable maps of a **computer**, a **graphics chip**, a **mobile phone**, an **electric car**, a **television**, a **WiFi router** and **medical devices**: every part, the circuits inside it, typical numbers, and the module that explains it.

## The design suite (open source, MIT license)

| Studio | What it does |
|---|---|
| **Schematic Studio** | draw a circuit and watch the currents flow in real time, with an oscilloscope |
| **SPICE Studio** | operating point, sweeps, Bode diagrams, transients, noise, tolerances |
| **Verilog Studio** | an event-driven simulator with four-valued logic and waveforms |
| **VLSI House** | Verilog in, layout out: synthesis, placement, clock tree, routing, timing, power, DRC, LVS, GDSII |
| **Layout Studio** | draw masks by hand; design rules, circuit extraction with wire capacitances, layout versus schematic, GDSII in and out, SRAM compiler |
| **Board Studio** | two-layer circuit boards: placement, autorouting, rule check, Gerber X2, drill, parts list |
| **Fab Lab** | process simulation: oxidation, deposition, lithography, etching, implantation, diffusion, polishing |
| **Component Lab** | 24 component designers with SPICE models |
| **Field Lab** | 2D field solver for the impedance of tracks, pairs, cables and chip wires |

Finished projects made with the suite are in `assets/projects/`: an 8-bit processor, a four-lane shader core and an SRAM array, each as GDSII.

The simulators are plain Python and JavaScript, small enough to be read: [`tinyspice.py`](assets/tinyspice.py), [`tinyverilog.py`](assets/tinyverilog.py), [`tinycells.py`](assets/tinycells.py), [`tinychip.py`](assets/tinychip.py), [`livesim.js`](assets/livesim.js). They've been compared with ngspice, Icarus Verilog and Yosys. The process "tiny130" is invented for teaching and can't be manufactured. Module 34 shows the way to real silicon.

## Contents

**Part I · Circuits**

- 01 Voltage, Current, Resistance, Power
- 02 Kirchhoff's Laws and How to Solve Any Circuit
- 03 Thinking in Equivalents: Thévenin, Superposition, Controlled Sources
- 04 Capacitors, Inductors and Time
- 05 Alternating Current and Phasors
- 06 Frequency Response and Filters

**Part II · Devices**

- 07 Semiconductors and the Diode
- 08 The Bipolar Transistor
- 09 The MOSFET
- 10 How a Circuit Simulator Works

**Part III · Analog**

- 11 Single-Stage Amplifiers
- 12 Differential Pairs, Current Mirrors, and an Op-Amp Inside
- 13 Circuits with Operational Amplifiers
- 14 Feedback and Stability
- 15 Noise and Distortion
- 16 Oscillators, Clocks and Phase-Locked Loops
- 17 Power Supplies and Converters
- 18 Between Analog and Digital: Data Converters

**Part IV · Digital**

- 19 CMOS Gates: Delay, Power, Size
- 20 Boolean Algebra and Combinational Logic
- 21 Flip-Flops, State Machines and Timing
- 22 Arithmetic Circuits
- 23 Memories
- 24 Verilog and Test Benches
- 25 Build a Processor

**Part V · The Chip**

- 26 How a Chip Is Made, and How It's Drawn
- 27 Synthesis: From Verilog to Gates
- 28 Placement and Routing
- 29 Timing Closure and the Clock
- 30 Verification and Test
- 31 Low Power and the Power Grid
- 32 Analog Layout and Matching
- 33 Capstone: Your Own Chip, from the Idea to the GDS File
- 34 Real Silicon: Open Tools, Shared Wafers, First Light

**Part VI · Systems**

- 35 Boards, Cables and Signal Integrity
- 36 Radio: Circuits at Gigahertz
- 37 Sensors, Microcontrollers and a Complete Device

**Part VII · Inside a Computer**

- 38 The Motherboard: Power, Reset and Clock
- 39 Inside the Processor: Registers, Pipeline, Cache
- 40 Main Memory: From the Cell to the DDR Module
- 41 Fast Links: PCI Express, USB, SATA and Ethernet
- 42 Graphics Chips and AI Accelerators
- 43 Storage: SSD and Hard Disk
- 44 Keyboard, Mouse, Display, Sound, Network
- 45 The Whole Computer: From the Button to the Answer
- 46 A Complete GPU I: The Graphics Pipeline
- 47 A Complete GPU II: Shader Cores, Memory and Power

**Part VIII · Inside a Mobile Phone**

- 48 Inside a Mobile Phone I: System, Battery and Charging
- 49 Inside a Mobile Phone II: Radio, Camera, Sensors, NFC

**Part IX · Inside More Machines**

- 50 Inside an Electric Car
- 51 Inside a TV and a WiFi Router
- 52 Inside Medical Devices

**Part X · Making Components and Tools**

- 53 Passive Parts From the Inside
- 54 Making Semiconductor Devices
- 55 How Design Software Works

## In every module

Explanations from the beginning, quizzes, exercises with automatic tests (each starter contains a typical mistake), a project with a complete solution explained line by line, and challenge questions with answers. Fifty sources are merged chapter by chapter: each module ends with what they agree on, what each one adds and where they differ. All texts, programs and exercises are original.

## Build

```bash
npm install --prefix tools katex   # once, for the formulas
pip install markdown pygments numpy
python3 tools/build.py      # content/ -> docs/
python3 tools/check.py      # runs every program, exercise and project
```

## Author

Gokaran Shukla · gokaran.shukla@gmail.com
