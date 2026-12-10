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


// Least common multiple for nonnegative signed-i32 values. The pre-multiply
// division check prevents overflow; -1 is returned for invalid/overflow input.
fn lcm_i32(a: i32, b: i32) -> i32 {
  if a < 0 || b < 0 {
    return -1
  }
  if a == 0 || b == 0 {
    return 0
  }
  let divisor: i32 = gcd_i32(a, b)
  if divisor <= 0 {
    return -1
  }
  let reduced: i32 = a / divisor
  if reduced > 2147483647 / b {
    return -1
  }
  return reduced * b
}

// Deterministic trial-division primality predicate for a deliberately small
// bounded domain. This keeps worst-case work inside the 4,096-step IR budget.
// Returns -1 outside [0, 10,000], 0 for composite/non-prime, and 1 for prime.
fn is_prime_bounded_i32(n: i32) -> i32 {
  if n < 0 || n > 10000 {
    return -1
  }
  if n < 2 {
    return 0
  }
  if n == 2 {
    return 1
  }
  if n % 2 == 0 {
    return 0
  }

  let divisor: i32 = 3
  while divisor <= n / divisor {
    if n % divisor == 0 {
      return 0
    }
    divisor = divisor + 2
  }
  return 1
}

fn verify_gcd_i32() -> i32 {
  if gcd_i32(48, 18) != 6 { return 101 }
  if gcd_i32(0, 0) != 0 { return 102 }
  if gcd_i32(0, 19) != 19 { return 103 }
  if gcd_i32(81, 27) != 27 { return 104 }
  if gcd_i32(2147483647, 2147483646) != 1 { return 105 }
  if gcd_i32(-1, 2) != -1 { return 106 }
  return 0
}

fn verify_isqrt_i32() -> i32 {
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

fn verify_lcm_i32() -> i32 {
  if lcm_i32(21, 6) != 42 { return 115 }
  if lcm_i32(0, 2147483647) != 0 { return 116 }
  if lcm_i32(2147483647, 1) != 2147483647 { return 117 }
  if lcm_i32(-1, 3) != -1 { return 118 }
  if lcm_i32(1073741824, 3) != -1 { return 119 }
  return 0
}

fn verify_primality_i32() -> i32 {
  if is_prime_bounded_i32(-1) != -1 { return 120 }
  if is_prime_bounded_i32(10001) != -1 { return 121 }
  if is_prime_bounded_i32(0) != 0 { return 122 }
  if is_prime_bounded_i32(1) != 0 { return 123 }
  if is_prime_bounded_i32(2) != 1 { return 124 }
  if is_prime_bounded_i32(3) != 1 { return 125 }
  if is_prime_bounded_i32(4) != 0 { return 126 }
  if is_prime_bounded_i32(97) != 1 { return 127 }
  if is_prime_bounded_i32(341) != 0 { return 128 }
  if is_prime_bounded_i32(9973) != 1 { return 129 }
  if is_prime_bounded_i32(9999) != 0 { return 130 }
  return 0
}

fn main() -> i32 {
  let status_gcd: i32 = verify_gcd_i32()
  if status_gcd != 0 { return status_gcd }
  let status_sqrt: i32 = verify_isqrt_i32()
  if status_sqrt != 0 { return status_sqrt }
  let status_lcm: i32 = verify_lcm_i32()
  if status_lcm != 0 { return status_lcm }
  return verify_primality_i32()
}
