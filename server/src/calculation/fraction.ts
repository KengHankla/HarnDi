// Exact rational numbers over BigInt. Money is kept exact until the final
// rounding step, so no per-person rounding happens along the way.

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    [x, y] = [y, x % y];
  }
  return x;
}

// Floor division for any sign of a, with b > 0.
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n ? q - 1n : q;
}

export class Frac {
  private constructor(
    readonly n: bigint,
    readonly d: bigint,
  ) {}

  static of(n: bigint | number, d: bigint | number = 1n): Frac {
    let N = BigInt(n);
    let D = BigInt(d);
    if (D === 0n) throw new RangeError('division by zero');
    if (D < 0n) {
      N = -N;
      D = -D;
    }
    const g = gcd(N, D);
    return new Frac(N / g, D / g);
  }

  static readonly ZERO = Frac.of(0n);

  add(o: Frac): Frac {
    return Frac.of(this.n * o.d + o.n * this.d, this.d * o.d);
  }

  sub(o: Frac): Frac {
    return Frac.of(this.n * o.d - o.n * this.d, this.d * o.d);
  }

  mul(o: Frac): Frac {
    return Frac.of(this.n * o.n, this.d * o.d);
  }

  div(o: Frac): Frac {
    return Frac.of(this.n * o.d, this.d * o.n);
  }

  sign(): -1 | 0 | 1 {
    return this.n === 0n ? 0 : this.n > 0n ? 1 : -1;
  }

  isInteger(): boolean {
    return this.d === 1n;
  }

  // Round to the nearest integer, ties toward +infinity (half-up).
  roundHalfUp(): bigint {
    return floorDiv(2n * this.n + this.d, 2n * this.d);
  }

  ceil(): bigint {
    return -floorDiv(-this.n, this.d);
  }

  toBigInt(): bigint {
    if (!this.isInteger()) throw new Error(`not an integer: ${this.n}/${this.d}`);
    return this.n;
  }
}
