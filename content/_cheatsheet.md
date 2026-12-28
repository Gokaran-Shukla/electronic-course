# Cheat sheet

<p class="lede">The formulas and rules of the course on one page.</p>

## Circuits

| Quantity | Formula |
|---|---|
| Ohm, power | $U = RI$, $\ P = UI = RI^2 = U^2/R$ |
| Parallel | $R_1R_2/(R_1+R_2)$ |
| Divider | $U\,R_2/(R_1+R_2)$ |
| Thévenin | $U_{th}$ = open voltage, $\ R_{th} = U_{th}/I_{short}$ |
| Capacitor, inductor | $i = C\dot u$, $\ u = L\dot i$; $\ W = \frac12CU^2,\ \frac12LI^2$ |
| Charging | $u = U_1+(U_0-U_1)e^{-t/\tau}$, $\ \tau = RC$ or $L/R$; half after $0.69\,\tau$ |
| Impedance | $R,\ 1/j\omega C,\ j\omega L$ |
| Corner, resonance | $1/2\pi RC$, $\ 1/2\pi\sqrt{LC}$, $\ Q = \frac1R\sqrt{L/C}$ (series) |
| Rise time and bandwidth | $t_r = 0.35/B$ |
| Decibels | −3 dB = 0.707, −6 dB = ½, −20 dB = 1/10 |

## Devices

| Quantity | Formula |
|---|---|
| Diode | $I_S(e^{V/nV_T}-1)$, $V_T$ = 26 mV; 60 mV per decade; −2 mV/K |
| Bipolar | $I_C = I_Se^{V_{BE}/V_T}$, $\ g_m = I_C/V_T$, $\ r_\pi = \beta/g_m$, $\ r_o = V_A/I_C$ |
| MOSFET, linear | $k(V_{ov}V_{DS}-V_{DS}^2/2)$, $\ R_{on} = 1/kV_{ov}$ |
| MOSFET, saturation | $\frac k2V_{ov}^2(1+\lambda V_{DS})$, $\ g_m = 2I_D/V_{ov}$, $\ r_o = 1/\lambda I_D$ |
| Below threshold | at least 60 mV per decade at room temperature |

## Analog

| Quantity | Formula |
|---|---|
| Gain of a stage | $-G_mR_{out}$ |
| Looking into drain, source | $r_o(1+g_mR_S)$, $\ 1/g_m$ |
| Gain × bandwidth | $g_m/2\pi C_L$ |
| Miller | $C(1+A)$ at the input |
| Two-stage op-amp | $f_u = g_{m1}/2\pi C_c$, $\ SR = I_{SS}/C_c$, $\ g_{m2}/2\pi C_L\gtrsim2f_u$ |
| Op-amp circuits | $-R_2/R_1$, $\ 1+R_2/R_1$ |
| Feedback | $A/(1+A\beta)$; phase margin ≥ 60° |
| Noise | $4kTR$ per Hz: 1 kΩ → 4 nV/√Hz; $\ kT/C$: 1 pF → 64 µV |
| Matching | $\sigma\propto1/\sqrt{WL}$ |
| Buck, boost | $DV_{in}$, $\ V_{in}/(1-D)$ |
| Converter | $6.02N+1.76$ dB |

## Digital and chip

| Quantity | Formula |
|---|---|
| Gate delay | $d = gh+p$ in units of $\tau$; best effort per stage about 4 |
| Path | $\hat f = (GBH)^{1/N}$, $\ D = N\hat f+P$ |
| Power | $\alpha CV^2f+VI_{leak}$ |
| Setup | $T\geq t_{cq}+t_{logic,max}+t_{su}+t_{skew}$ |
| Hold | $t_{cq}+t_{logic,min}\geq t_h+t_{skew}$ |
| Carry tree | $(G_h+P_hG_l,\ P_hP_l)$ |
| Yield | $(1+AD/\alpha)^{-\alpha}$ |
| Rail | drop grows with the square of the length |
| Line | $Z_0 = \sqrt{L/C}$, 7 ps/mm, $\ \Gamma = (Z_L-Z_0)/(Z_L+Z_0)$ |
| Radio | noise floor $-174$ dBm/Hz $+10\log B+NF$ |

## Verilog

```verilog
always @(posedge clk or negedge rst_n)      // registers: only <=
  if (!rst_n) q <= 0; else q <= next;
always @* begin next = q; ... end           // logic: only =, with a default first
if (out !== expected) $display("ERROR");    // !== also notices x
```

## Inside a computer and a phone

| Thing | Rule |
|---|---|
| Load line | $V=V_0-R_{LL}I$, about 0.5 mΩ |
| Clocks per instruction | $CPI=1+\sum$ (frequency of a stall × its length) |
| Mean memory time | hit time + miss rate × miss penalty |
| DRAM read signal | $\Delta V=\dfrac{V_{DD}}{2}\cdot\dfrac{C_S}{C_S+C_{BL}}$ |
| Roofline | speed = min(peak, bandwidth × operations per byte) |
| Pixel in triangle | all three edge functions have the same sign |
| Coupled resonant coils | $\eta=\dfrac{x}{(1+\sqrt{1+x})^2},\ x=k^2Q_1Q_2$ |
| Light noise | $SNR=\sqrt N$ for $N$ photons |

## Parts, process and tools

| What | Formula |
|---|---|
| Film resistor | sheet resistance × squares |
| Ceramic capacitor under voltage | $C_0/(1+(V/dE_{1/2})^2)$ |
| Electrolytic | oxide 1.4 nm per volt; 10 °C less = twice the life |
| Power inductor | $N=LI/(BA)$, gap $=\mu_0N^2A/L-l/\mu_r$ |
| Quartz (AT cut) | thickness = 1661 / f |
| Oxide growth | $x^2+Ax=B(t+\tau)$; 0.44 nm of silicon per nm |
| Implant and heat | width$^2=\Delta R_p^2+2Dt$ |
| Smallest line | $k_1\lambda/NA$ |
| Yield | $e^{-AD}$ |
| Breakdown of a silicon junction | $60\,(N/10^{16})^{-3/4}$ V |

The design suite: [parts](component.html) → [schematic](schematic.html) → [SPICE](spice.html) → [board](board.html) or [Verilog](verilog.html) → [chip](vlsi.html), [layout](layout.html), [process](fab.html), [fields](field.html).

## When something goes wrong

| Symptom | Look at |
|---|---|
| "singular matrix" | a node without a path to ground, a loop of voltage sources |
| simulation doesn't converge | M is milli, not mega; ideal parts; missing `.ic` |
| the oscillator doesn't start in the simulator | give it an initial condition |
| the amplifier oscillates | capacitive load, long feedback, missing capacitor at the supply |
| the offset has always the same sign | layout, heat, voltage drop in a wire |
| `x` in the simulation | a register without reset |
| works slowly, not fast | setup |
| never works | hold |
| works on the bench, not at the customer's | supply, temperature, static electricity |
| only sometimes wrong | a signal crossing between two clocks without a synchroniser |
