/**
 * softmax.js — 소프트맥스 회귀의 순전파 (브라우저 게임용)
 *
 * 학습(경사하강법)은 C++로 한다: src/cpp/softmax.hpp, src/cpp/train.cpp (7강과 같은 언어).
 * 여기서는 C++이 저장한 가중치(W, b)를 불러와 매 프레임 확률만 계산한다.
 *
 *   z_k = w_k · x + b_k,   p_k = e^{z_k} / Σ_j e^{z_j}     (k = 0 가만히, 1 점프, 2 숙이기)
 */

class SoftmaxRegression {
  constructor(W, b) {
    this.W = W;   // K × D
    this.b = b;   // K
  }

  /** 클래스별 확률 p (C++ SoftmaxRegression::forward 와 같은 계산) */
  predictProba(x) {
    const z = this.W.map((w, k) => w.reduce((s, wi, i) => s + wi * x[i], this.b[k]));
    const zMax = Math.max(...z);                    // 오버플로 방지: 가장 큰 값을 빼도 결과는 같다
    const e = z.map(v => Math.exp(v - zMax));
    const sum = e.reduce((s, v) => s + v, 0);
    return e.map(v => v / sum);
  }

  static fromJSON(o) {
    return new SoftmaxRegression(o.W, o.b);
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SoftmaxRegression };
}
