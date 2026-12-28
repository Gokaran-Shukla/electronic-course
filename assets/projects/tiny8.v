// tiny8: an 8-bit processor with four registers. One instruction per clock.
//   op rd rs imm      15..12  11..10  9..8  7..0
module tiny8(input clk, input rst_n, input [15:0] ins, input [7:0] rdata,
             output reg [7:0] pc, output [7:0] addr, output [7:0] wdata, output we);
  localparam LDI = 0, MOV = 1, ADD = 2, SUB = 3, AND = 4, OR = 5, XOR = 6, SHR = 7,
             ADDI = 8, LD = 9, ST = 10, JMP = 11, JZ = 12, JC = 13, JNZ = 14, HALT = 15;
  reg [7:0] r0, r1, r2, r3; reg z, c;
  wire [3:0] op = ins[15:12]; wire [1:0] rd = ins[11:10], rs = ins[9:8]; wire [7:0] imm = ins[7:0];

  // register file: two read ports
  wire [7:0] a = rd[1] ? (rd[0] ? r3 : r2) : (rd[0] ? r1 : r0);
  wire [7:0] b = rs[1] ? (rs[0] ? r3 : r2) : (rs[0] ? r1 : r0);

  // arithmetic: one adder for ADD, SUB and ADDI
  wire sub = op == SUB;
  wire [7:0] y = op == ADDI ? imm : sub ? ~b : b;
  wire [8:0] sum = {1'b0, a} + {1'b0, y} + {8'b0, sub};
  reg [7:0] res;
  always @* case (op)
    LDI: res = imm;
    MOV: res = b;
    AND: res = a & b;
    OR:  res = a | b;
    XOR: res = a ^ b;
    SHR: res = {1'b0, b[7:1]};
    LD:  res = rdata;
    default: res = sum[7:0];
  endcase
  wire write = op < ST;
  wire jump = op == JMP | (op == JZ & z) | (op == JC & c) | (op == JNZ & ~z);

  assign addr = b; assign wdata = a; assign we = op == ST;

  always @(posedge clk)
    if (!rst_n) pc <= 0;
    else if (jump) pc <= imm;
    else if (op != HALT) pc <= pc + 8'd1;

  always @(posedge clk)
    if (!rst_n) begin r0 <= 0; r1 <= 0; r2 <= 0; r3 <= 0; z <= 0; c <= 0; end
    else if (write) begin
      case (rd) 0: r0 <= res; 1: r1 <= res; 2: r2 <= res; default: r3 <= res; endcase
      z <= res == 0;
      c <= (op == SHR) ? b[0] : sum[8];
    end
endmodule
