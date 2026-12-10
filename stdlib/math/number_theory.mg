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

 
// Overflow-safe modular addition for canonical residues 0 <= a,b < modulus.
// The subtraction form avoids evaluating a+b when it could exceed i32.
fn add_mod_i32(a: i32, b: i32, modulus: i32) -> i32 {
  if modulus <= 0 || a < 0 || b < 0 || a >= modulus || b >= modulus {
    return -1
  }
  if a >= modulus - b {
    return a - (modulus - b)
  }
  return a + b
}

// Overflow-safe modular multiplication using at most 31 add/double rounds
// for the positive signed-i32 domain. No wider integer or runtime intrinsic.
fn mul_mod_i32(a: i32, b: i32, modulus: i32) -> i32 {
  if a < 0 || b < 0 || modulus <= 0 {
    return -1
  }
  let x: i32 = a % modulus
  let y: i32 = b
  let result: i32 = 0
  while y > 0 {
    if y % 2 != 0 {
      result = add_mod_i32(result, x, modulus)
      if result < 0 { return -1 }
    }
    y = y / 2
    if y > 0 {
      x = add_mod_i32(x, x, modulus)
      if x < 0 { return -1 }
    }
  }
  return result
}

// Modular exponentiation by repeated squaring. Work is bounded by 31 rounds.
fn pow_mod_i32(base: i32, exponent: i32, modulus: i32) -> i32 {
  if base < 0 || exponent < 0 || modulus <= 0 {
    return -1
  }
  let result: i32 = 1 % modulus
  let factor: i32 = base % modulus
  let power: i32 = exponent
  while power > 0 {
    if power % 2 != 0 {
      result = mul_mod_i32(result, factor, modulus)
      if result < 0 { return -1 }
    }
    power = power / 2
    if power > 0 {
      factor = mul_mod_i32(factor, factor, modulus)
      if factor < 0 { return -1 }
    }
  }
  return result
}


// Exact signed-i32 factorial. 13! exceeds INT32_MAX, so the supported
// nonnegative domain is exactly [0, 12]. No overflow or unbounded work.
fn factorial_i32(n: i32) -> i32 {
  if n < 0 || n > 12 {
    return -1
  }
  let result: i32 = 1
  let factor: i32 = 2
  while factor <= n {
    result = result * factor
    factor = factor + 1
  }
  return result
}

// Exact binomial coefficient C(n,k) for values that fit signed i32.
// Symmetry reduces k to min(k,n-k). If reduced k > 16, the smallest
// possible central coefficient is C(34,17), which exceeds INT32_MAX.
// Each recurrence step cancels gcd(result, denominator) before multiplying,
// avoiding intermediate overflow when the final coefficient is representable.
fn binomial_i32(n: i32, k_input: i32) -> i32 {
  if n < 0 || k_input < 0 || k_input > n {
    return -1
  }
  let k: i32 = k_input
  if k > n - k {
    k = n - k
  }
  if k == 0 {
    return 1
  }
  if k > 16 {
    return -1
  }

  let result: i32 = 1
  let index: i32 = 1
  while index <= k {
    let numerator: i32 = n - k + index
    let divisor: i32 = gcd_i32(result, index)
    if divisor <= 0 {
      return -1
    }
    let denominator: i32 = index / divisor
    if numerator % denominator != 0 {
      return -1
    }
    let reduced_numerator: i32 = numerator / denominator
    let reduced_result: i32 = result / divisor
    if reduced_numerator > 0 && reduced_result > 2147483647 / reduced_numerator {
      return -1
    }
    result = reduced_result * reduced_numerator
    index = index + 1
  }
  return result
}

fn verify_combinatorics_i32() -> i32 {
  if factorial_i32(0) != 1 { return 151 }
  if factorial_i32(1) != 1 { return 152 }
  if factorial_i32(5) != 120 { return 153 }
  if factorial_i32(12) != 479001600 { return 154 }
  if factorial_i32(13) != -1 { return 155 }
  if factorial_i32(-1) != -1 { return 156 }
  if binomial_i32(5, 2) != 10 { return 157 }
  if binomial_i32(33, 16) != 1166803110 { return 158 }
  if binomial_i32(2147483647, 1) != 2147483647 { return 159 }
  if binomial_i32(10, 0) != 1 { return 160 }
  if binomial_i32(10, 10) != 1 { return 161 }
  if binomial_i32(34, 17) != -1 { return 162 }
  if binomial_i32(2147483647, 2) != -1 { return 163 }
  if binomial_i32(4, 5) != -1 { return 164 }
  if binomial_i32(-1, 0) != -1 { return 165 }
  return 0
}

fn verify_modular_arithmetic_i32() -> i32 {
  if add_mod_i32(8, 9, 10) != 7 { return 131 }
  if add_mod_i32(0, 0, 1) != 0 { return 132 }
  if add_mod_i32(10, 0, 10) != -1 { return 133 }
  if mul_mod_i32(2, 10, 1000) != 20 { return 134 }
  if mul_mod_i32(2147483646, 2147483645, 2147483647) != 2 { return 135 }
  if mul_mod_i32(2147483647, 2147483647, 1) != 0 { return 136 }
  if mul_mod_i32(-1, 2, 7) != -1 { return 137 }
  if mul_mod_i32(2, 3, 0) != -1 { return 138 }
  if pow_mod_i32(2, 10, 1000) != 24 { return 139 }
  if pow_mod_i32(7, 0, 13) != 1 { return 140 }
  if pow_mod_i32(7, 20, 1) != 0 { return 141 }
  if pow_mod_i32(2, 31, 2147483647) != 1 { return 142 }
  if pow_mod_i32(2, -1, 7) != -1 { return 143 }
  if pow_mod_i32(2, 3, 0) != -1 { return 144 }
  return 0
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
  let status_prime: i32 = verify_primality_i32()
  if status_prime != 0 { return status_prime }
  let status_modular: i32 = verify_modular_arithmetic_i32()
  if status_modular != 0 { return status_modular }
  return verify_combinatorics_i32()
}
