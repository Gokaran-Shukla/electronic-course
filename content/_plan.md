## Study plan

The course takes about **410 hours**, from the first battery to a finished chip layout and on to every circuit in a computer, a phone, a car, a TV, a router and medical devices. Everything runs in the browser. You need no parts, no licence and no installation. (Building real circuits beside it is a good idea all the same: a breadboard, a multimeter and a 5 V supply are enough for the first half.)

| Part | Modules | Level | Hours |
|---|---|---|---|
| I · Circuits | 01–06 | Beginner | 36 h |
| II · Devices | 07–10 | Core | 30 h |
| III · Analog | 11–18 | Core | 62 h |
| IV · Digital | 19–25 | Core | 55 h |
| V · The Chip | 26–34 | Advanced | 65 h |
| VI · Systems | 35–37 | Advanced | 22 h |
| VII · Inside a Computer | 38–47 | Advanced | 76 h |
| VIII · Inside a Mobile Phone | 48–49 | Advanced | 16 h |
| IX · Inside More Machines | 50–52 | Advanced | 22 h |
| X · Making Components and Tools | 53–55 | Advanced | 24 h |

**Eight ways through the course**

| You want to | Read | Time |
|---|---|---|
| build circuits with ready-made parts | 1, 2, 3, 4, 6, 7, 8, 9, 13, 17, 20, 35, 37 | 13 weeks at 1 h/day |
| design analog chips | 1–4, 6, 7, 9–16, 18, 26, 32 | 18 weeks at 1 h/day |
| design digital chips | 1, 2, 4, 9, 19–31, 33, 34 | 20 weeks at 1 h/day |
| make parts, transistors and design tools | 1, 4, 7–9, 26, 53–55, the [atlas](components.html) and the [suite](suite.html) | 9 weeks at 1 h/day |
| see a chip being made this weekend | 19, 20, 24, 26, 33 and the [VLSI House](vlsi.html) | 2 days |
| understand a computer down to the transistor | 1, 2, 4, 9, 17, 19–25, 38–45 and the [maps](computer.html) | 21 weeks at 1 h/day |
| understand graphics chips and phones | 9, 17, 20–25, 36, 42, 46–49 and the [maps](computer.html) | 16 weeks at 1 h/day |
| understand cars, TVs, routers, medical devices | 9, 13, 15, 17, 18, 36, 50–52 and the [maps](computer.html) | 10 weeks at 1 h/day |
| everything | 1–55 | 14 months at 1 h/day |

**The nine programs of the [design suite](suite.html)**

- [Schematic Studio](schematic.html): draw a circuit and watch the currents flow, in real time.
- [SPICE Studio](spice.html): netlists, sweeps, Bode diagrams, noise, tolerances.
- [Verilog Studio](verilog.html): write hardware, simulate it, look at the waveforms.
- [VLSI House](vlsi.html): Verilog in, chip layout out, with timing, power, design rules and a GDSII file.
- [Layout Studio](layout.html): draw the masks yourself, check them, compare them with the netlist; memory compiler.
- [Board Studio](board.html): circuit boards from the netlist to the Gerber files.
- [Fab Lab](fab.html): the wafer from the side after every step of the factory.
- [Component Lab](component.html): design the parts themselves.
- [Field Lab](field.html): the impedance of tracks and cables.

**The seven maps**: [computer](computer.html), [graphics chip](computer.html?map=gpu), [phone](computer.html?map=phone), [electric car](computer.html?map=car), [television](computer.html?map=tv), [router](computer.html?map=router), [medical devices](computer.html?map=medical). Click a part and see the circuits inside it.

**The method that works**

1. **Estimate, then run.** Before pressing ▶ Run, write down what you expect. A factor of two is good enough. Wrong estimates are where learning happens.
2. **Solve every exercise yourself first.** Each starter contains a typical mistake. Read the line-by-line explanation even if you passed.
3. **Turn the knobs.** Take each circuit into the Schematic or SPICE Studio, change one value and watch.
4. **Build each project before opening the solution.**
5. **Once a week**, repeat questions in the [Practice Arena](arena.html).

**What you need.** School mathematics; complex numbers and derivatives help from Module 4 on, and are explained where they appear. For the exercises, Python at the level of functions and loops: the [Python course](https://gokaran-shukla.github.io/python-course/) covers it.

**What the course can and can't do.** After it you can read circuit diagrams, analyse and design the usual analog and digital circuits, and take a small design from the idea to a layout. The simulators are small but honest: their results have been compared with ngspice, Icarus Verilog and Yosys. The process "tiny130" is invented for teaching. For a chip that's really manufactured you use the same Verilog with an open process kit and the free tools of Module 34. And a processor for a phone remains the work of a thousand people.
