// tinygpu: a graphics processor in two parts. The rasteriser finds the covered pixels, four at a time;
// the shader core runs one program on four pixels at once (SIMD).

// one lane of the shader: accumulator, one register, and a mask that switches it off
module lane(input clk, start, hit, input [1:0] id, input [2:0] op, input [3:0] imm, x, y, output reg [3:0] acc, output reg on);
  reg [3:0] r;
  wire [3:0] m = op == 3 ? r : op == 4 ? ~r : imm;
  wire [3:0] sum = acc + m + {3'b0, op == 4};
  always @(posedge clk)
    if (start) begin on <= hit; acc <= 0; r <= 0; end
    else if (on) case (op)
      0: acc <= {x[3:2], id};            // the position of this pixel
      1: acc <= y;
      2, 3, 4: acc <= sum;               // add a constant, add r, subtract r
      5: r <= acc;
      6: acc <= {1'b0, acc[3:1]};        // half
      7: if (acc < imm) on <= 0;         // discard the pixel: the "if" of a shader
    endcase
endmodule

module shader(input clk, start, input [3:0] hit, input [2:0] op, input [3:0] imm, x, y, output [15:0] colour, output [3:0] on);
  lane l0(clk, start, hit[0], 2'd0, op, imm, x, y, colour[3:0],   on[0]);
  lane l1(clk, start, hit[1], 2'd1, op, imm, x, y, colour[7:4],   on[1]);
  lane l2(clk, start, hit[2], 2'd2, op, imm, x, y, colour[11:8],  on[2]);
  lane l3(clk, start, hit[3], 2'd3, op, imm, x, y, colour[15:12], on[3]);
endmodule
