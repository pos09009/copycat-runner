/**
 * mlp.js — 다층 퍼셉트론(MLP) 직접 구현: 은닉층 + 역전파 (7강 MLP 확장)
 *
 * 구조:  입력 x (D) → [은닉층: h = tanh(W1 x + b1)] × L → 출력 z = W_out h + b_out → softmax → p
 *
 * 순전파(forward): 층마다  a = W·(이전 층 출력) + b,  h = tanh(a)   (마지막 층은 softmax)
 * 비용:            L = −log p_정답  (소프트맥스 회귀와 같은 교차 엔트로피)
 * 역전파(backprop): 연쇄 법칙(chain rule)으로 출력 쪽부터 기울기를 거꾸로 전달
 *   출력층 δ = p − onehot(y)                       (softmax + 교차 엔트로피의 기울기)
 *   은닉층 δ = (W_다음ᵀ δ_다음) ⊙ (1 − h²)          (tanh의 미분 = 1 − tanh²)
 *   ∂L/∂W = δ · (이전 층 출력)ᵀ,  ∂L/∂b = δ
 * 갱신: 미니배치 경사하강법 + 모멘텀  v ← μv − η·기울기,  W ← W + v
 *
 * 소프트맥스 회귀는 은닉층이 0개인 MLP와 같다. 은닉층의 tanh(비선형) 덕분에
 * "닿기 0.1~0.3초 전에만 점프" 같은 구간 모양의 결정 경계를 스스로 만들 수 있다.
 */

const MlpDeps = (typeof module !== 'undefined' && module.exports)
  ? require('../rng.js')
  : { SeededRandom };

class MLP {
  /**
   * @param {number[]} sizes 층 크기 [입력 D, 은닉1, ..., 출력 K]
   * @param {number} seed 가중치 초기화용 시드 (재현성)
   */
  constructor(sizes, seed = 1) {
    this.sizes = sizes;
    const rng = new MlpDeps.SeededRandom(seed);
    this.W = [];
    this.b = [];
    for (let l = 0; l < sizes.length - 1; l++) {
      const nIn = sizes[l], nOut = sizes[l + 1];
      const std = Math.sqrt(1 / nIn);   // Xavier 초기화: 층을 지나도 값의 크기가 비슷하게 유지되도록
      this.W.push(Array.from({ length: nOut }, () => Array.from({ length: nIn }, () => rng.gaussian(0, std))));
      this.b.push(new Array(nOut).fill(0));
    }
  }

  /** 순전파. 층별 출력(활성값)을 모두 돌려준다: acts[0] = x, acts[마지막] = softmax 확률 */
  forward(x) {
    const acts = [x];
    const last = this.W.length - 1;
    for (let l = 0; l <= last; l++) {
      const W = this.W[l], b = this.b[l], input = acts[l];
      const a = W.map((row, j) => row.reduce((s, w, i) => s + w * input[i], b[j]));
      if (l < last) {
        acts.push(a.map(Math.tanh));
      } else {
        const m = Math.max(...a);
        const e = a.map(v => Math.exp(v - m));
        const sum = e.reduce((s, v) => s + v, 0);
        acts.push(e.map(v => v / sum));
      }
    }
    return acts;
  }

  predictProba(x) {
    const acts = this.forward(x);
    return acts[acts.length - 1];
  }

  predict(x) {
    const p = this.predictProba(x);
    return p.indexOf(Math.max(...p));
  }

  /**
   * 미니배치 경사하강법으로 학습
   * @param {object} opt { epochs, lr, momentum, batchSize, l2, seed, onEpoch(epoch) }
   */
  fit(X, y, opt = {}) {
    const { epochs = 50, lr = 0.05, momentum = 0.9, batchSize = 64, l2 = 1e-4, seed = 1, onEpoch = null } = opt;
    const rng = new MlpDeps.SeededRandom(seed);
    const L = this.W.length;
    const vW = this.W.map(W => W.map(row => row.map(() => 0)));
    const vb = this.b.map(b => b.map(() => 0));
    const order = X.map((_, i) => i);

    for (let epoch = 0; epoch < epochs; epoch++) {
      // 매 epoch 데이터 순서를 섞는다 (Fisher-Yates, 시드 고정)
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng.uniform() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      for (let start = 0; start < order.length; start += batchSize) {
        const batch = order.slice(start, start + batchSize);
        const gW = this.W.map(W => W.map(row => row.map(() => 0)));
        const gb = this.b.map(b => b.map(() => 0));
        for (const n of batch) {
          const acts = this.forward(X[n]);
          // 출력층 δ = p − onehot(y)
          let delta = acts[L].map((p, k) => p - (k === y[n] ? 1 : 0));
          for (let l = L - 1; l >= 0; l--) {
            const input = acts[l];
            for (let j = 0; j < delta.length; j++) {
              gb[l][j] += delta[j];
              const g = gW[l][j];
              for (let i = 0; i < input.length; i++) g[i] += delta[j] * input[i];
            }
            if (l > 0) {
              // 이전(은닉) 층으로 δ 전달: (Wᵀ δ) ⊙ tanh'
              const prev = new Array(input.length).fill(0);
              for (let j = 0; j < delta.length; j++) {
                const row = this.W[l][j];
                for (let i = 0; i < input.length; i++) prev[i] += row[i] * delta[j];
              }
              delta = prev.map((v, i) => v * (1 - input[i] * input[i]));
            }
          }
        }
        const m = batch.length;
        for (let l = 0; l < L; l++) {
          for (let j = 0; j < this.W[l].length; j++) {
            const row = this.W[l][j], v = vW[l][j], g = gW[l][j];
            for (let i = 0; i < row.length; i++) {
              v[i] = momentum * v[i] - lr * (g[i] / m + l2 * row[i]);
              row[i] += v[i];
            }
            vb[l][j] = momentum * vb[l][j] - lr * gb[l][j] / m;
            this.b[l][j] += vb[l][j];
          }
        }
      }
      if (onEpoch) onEpoch(epoch);
    }
  }

  toJSON() {
    return { type: 'mlp', sizes: this.sizes, W: this.W, b: this.b };
  }

  static fromJSON(o) {
    const m = new MLP(o.sizes);
    m.W = o.W;
    m.b = o.b;
    return m;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MLP };
}
