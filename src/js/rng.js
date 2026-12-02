/**
 * rng.js — 시드를 정할 수 있는 난수 생성기 (5강 Random processing)
 *
 * 왜 직접 만드나?
 *   JS의 Math.random()은 시드를 정할 수 없어서, 같은 맵을 다시 만들 수 없다.
 *   강의의 srand(seed) + rand() 처럼 "같은 시드 → 같은 난수열"이 되어야
 *   모든 AI가 똑같은 장애물 배치에서 공정하게 대결할 수 있다.
 *
 * 구현한 분포 (강의 슬라이드 대응)
 *   uniform()      : [0, 1) 균등분포              — rand() / RAND_MAX
 *   exponential(a) : 지수분포 (도착 간격, E=1/a)   — Inter-arrival time
 *   gaussian(m, s) : 가우시안 N(m, s²)            — normal_distribution
 *   discrete(pdf)  : 이산 분포, pdf → cdf 샘플링   — Monte Carlo for tetris 예제
 */

// 선형 합동 생성기(LCG) 상수: x_{n+1} = (A * x_n + C) mod 2^32  (Numerical Recipes)
const LCG_A = 1664525;
const LCG_C = 1013904223;
const TWO_POW_32 = 4294967296;

class SeededRandom {
  /** @param {number} seed 정수 시드 (강의의 srand(seed)) */
  constructor(seed = 1) {
    this.seed(seed);
  }

  /** 시드를 다시 설정한다. 같은 시드면 이후 난수열이 처음부터 똑같이 반복된다. */
  seed(seed) {
    // >>> 0 : 32비트 부호 없는 정수로 맞춘다
    this.state = (Math.floor(seed) >>> 0);
  }

  /** 다음 32비트 정수 상태. Math.imul로 32비트 곱셈 오버플로를 C++과 같게 처리한다. */
  nextUint32() {
    this.state = (Math.imul(LCG_A, this.state) + LCG_C) >>> 0;
    return this.state;
  }

  /** [0, 1) 균등분포 */
  uniform() {
    return this.nextUint32() / TWO_POW_32;
  }

  /** [min, max) 균등분포 */
  range(min, max) {
    return min + (max - min) * this.uniform();
  }

  /**
   * 지수분포 — 역변환 샘플링(inverse CDF)
   *   cdf F(t) = 1 - e^(-a t)  →  t = -ln(1 - u) / a,  u ~ U[0,1)
   *   E[T] = 1/a, Var[T] = 1/a²
   * @param {number} rate a (초당 평균 등장 횟수)
   */
  exponential(rate) {
    const u = this.uniform();          // 0 <= u < 1 이므로 1-u > 0, log가 안전
    return -Math.log(1 - u) / rate;
  }

  /**
   * 가우시안 N(mean, std²) — Box-Muller 변환
   *   균등 난수 두 개 u1, u2로 표준정규 z = sqrt(-2 ln u1) * cos(2π u2) 를 만든다.
   */
  gaussian(mean = 0, std = 1) {
    const u1 = 1 - this.uniform();     // (0, 1] : log(0) 방지
    const u2 = this.uniform();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + std * z;
  }

  /**
   * 이산 분포 샘플링 — 강의의 테트리스 예제와 같은 방법
   *   pdf를 누적해 cdf를 만들고, u가 처음으로 cdf[i]보다 작아지는 i를 고른다.
   * @param {number[]} pdf 각 항목의 확률(합이 1이 아니어도 비율로 정규화)
   * @returns {number} 고른 인덱스
   */
  discrete(pdf) {
    const total = pdf.reduce((s, p) => s + p, 0);
    const u = this.uniform() * total;
    let cdf = 0;
    for (let i = 0; i < pdf.length; i++) {
      cdf += pdf[i];
      if (u < cdf) return i;
    }
    return pdf.length - 1;             // 부동소수 오차 대비
  }
}

// 브라우저(<script>)와 Node.js(require) 양쪽에서 쓰기 위한 내보내기
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SeededRandom };
}
