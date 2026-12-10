# Mungil Portable Linear Algebra v1

**Status:** optional C99 fixed-size matrix library slice; not yet exposed as a .mg intrinsic or cross-backend ABI operation.

Source: portable-core/src/linear_algebra.c  
Header: portable-core/include/mungil/linear_algebra.h  
Tests: portable-core/tests/test_linear_algebra.c

## Implemented operations

- 4x4 determinant using pivoted elimination.
- 4x4 inverse using Gauss-Jordan elimination with scaled partial pivoting.
- Homogeneous point transformation with perspective division and scale-aware rejection of near-zero w.

## Numerical and resource policy

All inputs/intermediates must be finite. The inverse uses double intermediates over the existing float Mat4 ABI and rejects pivots below a row-scaled machine-epsilon threshold. It does not allocate, recurse or mutate inputs. Results are assembled in local storage and copied to caller outputs only on success. Singular, numerically unresolved or unrepresentable results fail closed. This is a fixed-size O(1) module with a small bounded stack footprint and no new dependencies.

Scaled partial pivoting is important: a global matrix norm can incorrectly reject well-conditioned matrices whose rows have very different scales. Tests therefore include a diagonal matrix with 1e20 and 1e-20 scales as well as singular and transform cases.

## References

1. N. J. Higham, Accuracy and Stability of Numerical Algorithms, 2nd ed., SIAM (2002): https://nhigham.com/accuracy-and-stability-of-numerical-algorithms/
2. N. Trefethen and D. Bau, Numerical Linear Algebra, SIAM: https://doi.org/10.1137/1.9781611977165
3. IEEE 754-2019: https://standards.ieee.org/ieee/754/6210/

## Boundaries

This slice does not provide general dense/sparse BLAS, eigenvalue or SVD decompositions, arbitrary dimensions, interval/error-certified linear algebra, or a `.mg` surface. Those require separately budgeted modules and shared numeric semantics. Existing math3d/Mat4 conventions remain column-major with column vectors.
