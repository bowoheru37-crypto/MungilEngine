module std.math.number_theory

// Integer-only, allocation-free helpers for the existing i32 language profile.
// Domain: 0 <= a,b,n <= 2_147_483_647. Invalid negative input returns -1.
// This source module uses only core language constructs: it adds no runtime ABI,
// heap allocation, intrinsic, bytecode opcode, or platform dependency.

fn gcd_i32(a: i32, b: i32) -> i32 {
  if a < 0 || b < 0 {
    return -1
  }

  let x: i32 = a
  let y: i32 = b
  while y != 0 {
    let remainder: i32 = x % y
    x = y
    y = remainder
  }
  return x
}

// Floor square root, computed with division-based comparisons so midpoint
// multiplication cannot overflow the signed 32-bit domain.
fn isqrt_i32(n: i32) -> i32 {
  if n < 0 {
    return -1
  }
  if n < 2 {
    return n
  }

  let low: i32 = 1
  let high: i32 = 46340
  while low < high {
    let midpoint: i32 = low + ((high - low + 1) / 2)
    if midpoint <= n / midpoint {
      low = midpoint
    } else {
      high = midpoint - 1
    }
  }
  return low
}

fn main() -> i32 {
  let gcd_a: i32 = gcd_i32(48, 18)
  let gcd_zero: i32 = gcd_i32(0, 0)
  let gcd_invalid: i32 = gcd_i32(-1, 2)
  let sqrt_zero: i32 = isqrt_i32(0)
  let sqrt_two: i32 = isqrt_i32(2)
  let sqrt_square: i32 = isqrt_i32(2147395600)
  let sqrt_max: i32 = isqrt_i32(2147483647)
  let sqrt_invalid: i32 = isqrt_i32(-1)

  return gcd_a + gcd_zero + gcd_invalid + sqrt_zero + sqrt_two +
    sqrt_square + sqrt_max + sqrt_invalid
}
