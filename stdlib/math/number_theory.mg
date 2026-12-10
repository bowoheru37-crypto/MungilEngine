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
  if gcd_i32(48, 18) != 6 { return 101 }
  if gcd_i32(0, 0) != 0 { return 102 }
  if gcd_i32(0, 19) != 19 { return 103 }
  if gcd_i32(81, 27) != 27 { return 104 }
  if gcd_i32(2147483647, 2147483646) != 1 { return 105 }
  if gcd_i32(-1, 2) != -1 { return 106 }

  if isqrt_i32(-1) != -1 { return 107 }
  if isqrt_i32(0) != 0 { return 108 }
  if isqrt_i32(1) != 1 { return 109 }
  if isqrt_i32(2) != 1 { return 110 }
  if isqrt_i32(2147395599) != 46339 { return 111 }
  if isqrt_i32(2147395600) != 46340 { return 112 }
  if isqrt_i32(2147395601) != 46340 { return 113 }
  if isqrt_i32(2147483647) != 46340 { return 114 }
  return 0
}
