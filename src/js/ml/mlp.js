/**
 * mlp.js — MLP의 순전파 (브라우저 게임용)
 *
 * 학습(역전파, 미니배치 경사하강법)은 C++로 한다: src/cpp/mlp.hpp, src/cpp/train.cpp (7강과 같은 언어).
 * 여기서는 C++이 저장한 가중치를 불러와 매 프레임 확률만 계산한다.
 *
 *   은닉층: h = tanh(W·(이전 층 출력) + b),   출력층: softmax
 */

class MLP {
  constructor(sizes, W, b) {
    this.sizes = sizes;   // [입력 D, 은닉1, ..., 출력 K]
    this.W = W;           // W[l][j][i]
    this.b = b;           // b[l][j]
  }

  /** 클래스별 확률 p (C++ MLP::forward 와 같은 계산) */
  predictProba(x) {
    let a = x;
    const last = this.W.length - 1;
    for (let l = 0; l <= last; l++) {
      const input = a;
      a = this.W[l].map((row, j) => row.reduce((s, w, i) => s + w * input[i], this.b[l][j]));
      if (l < last) {
        a = a.map(Math.tanh);
      } else {
        const m = Math.max(...a);
        const e = a.map(v => Math.exp(v - m));
        const sum = e.reduce((s, v) => s + v, 0);
        a = e.map(v => v / sum);
      }
    }
    return a;
  }

  static fromJSON(o) {
    return new MLP(o.sizes, o.W, o.b);
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MLP };
}
