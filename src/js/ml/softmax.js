/**
 * softmax.js — 소프트맥스 회귀 (다중 클래스 로지스틱 회귀, 7강 확장)
 *
 * 7강의 로지스틱 회귀는 "합격/불합격" 두 클래스를 sigmoid로 분류했다.
 * 여기서는 행동이 세 가지(가만히·점프·숙이기)라서 sigmoid를 softmax로 넓힌다.
 *
 *   점수      z_k = w_k · x + b_k                      (k = 0, 1, 2)
 *   확률      p_k = e^{z_k} / Σ_j e^{z_j}               (softmax, 합이 1)
 *   비용      L = −(1/N) Σ_n c_{y_n} · log p_{y_n}  +  (λ/2)‖W‖²
 *             (c_k: 클래스 가중치. 드문 행동(점프·숙이기)을 틀리면 더 큰 벌점)
 *   기울기    ∂L/∂w_k = (1/N) Σ_n c_{y_n} (p_k − [y_n = k]) x_n  +  λ w_k
 *   갱신      w_k ← w_k − η ∂L/∂w_k                      (경사하강법)
 *
 * 클래스가 2개이면 softmax 회귀는 7강의 로지스틱 회귀와 정확히 같아진다.
 */

class SoftmaxRegression {
  /**
   * @param {number} numFeatures D
   * @param {number} numClasses K
   */
  constructor(numFeatures, numClasses = 3) {
    this.D = numFeatures;
    this.K = numClasses;
    this.W = Array.from({ length: this.K }, () => new Array(this.D).fill(0));
    this.b = new Array(this.K).fill(0);
  }

  /** 클래스별 확률 p (길이 K) */
  predictProba(x) {
    const z = this.W.map((w, k) => w.reduce((s, wi, i) => s + wi * x[i], this.b[k]));
    const zMax = Math.max(...z);                    // 오버플로 방지: 가장 큰 값을 빼도 결과는 같다
    const e = z.map(v => Math.exp(v - zMax));
    const sum = e.reduce((s, v) => s + v, 0);
    return e.map(v => v / sum);
  }

  /** 가장 확률이 큰 클래스 */
  predict(x) {
    const p = this.predictProba(x);
    return p.indexOf(Math.max(...p));
  }

  /**
   * 전체 배치 경사하강법으로 학습한다.
   * @param {number[][]} X 특징
   * @param {number[]} y 정답 클래스
   * @param {object} opt { epochs, lr, l2, classWeights, onEpoch(epoch, loss) }
   * @returns {number[]} epoch별 비용
   */
  fit(X, y, opt = {}) {
    const { epochs = 300, lr = 0.5, l2 = 1e-4, classWeights = null, onEpoch = null } = opt;
    const N = X.length;
    const cw = classWeights || new Array(this.K).fill(1);
    const losses = [];
    for (let epoch = 0; epoch < epochs; epoch++) {
      const gW = Array.from({ length: this.K }, () => new Array(this.D).fill(0));
      const gb = new Array(this.K).fill(0);
      let loss = 0;
      for (let n = 0; n < N; n++) {
        const x = X[n], c = cw[y[n]];
        const p = this.predictProba(x);
        loss -= c * Math.log(Math.max(p[y[n]], 1e-12));
        for (let k = 0; k < this.K; k++) {
          const err = c * (p[k] - (k === y[n] ? 1 : 0));   // softmax + cross-entropy의 기울기
          gb[k] += err;
          for (let i = 0; i < this.D; i++) gW[k][i] += err * x[i];
        }
      }
      let reg = 0;
      for (let k = 0; k < this.K; k++) {
        this.b[k] -= lr * gb[k] / N;
        for (let i = 0; i < this.D; i++) {
          reg += this.W[k][i] ** 2;
          this.W[k][i] -= lr * (gW[k][i] / N + l2 * this.W[k][i]);
        }
      }
      losses.push(loss / N + 0.5 * l2 * reg);
      if (onEpoch) onEpoch(epoch, losses[epoch]);
    }
    return losses;
  }

  toJSON() {
    return { type: 'softmax', D: this.D, K: this.K, W: this.W, b: this.b };
  }

  static fromJSON(o) {
    const m = new SoftmaxRegression(o.D, o.K);
    m.W = o.W;
    m.b = o.b;
    return m;
  }
}

/** 클래스 가중치 c_k = N / (K · n_k): 개수가 적은 클래스일수록 크게 (균형 맞추기) */
function balancedClassWeights(y, K = 3) {
  const counts = new Array(K).fill(0);
  for (const c of y) counts[c]++;
  return counts.map(n => (n > 0 ? y.length / (K * n) : 0));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SoftmaxRegression, balancedClassWeights };
}
