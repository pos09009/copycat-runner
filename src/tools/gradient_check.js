/**
 * gradient_check.js — MLP 역전파가 맞는지 수치 미분으로 확인
 *
 * 실행: node src/tools/gradient_check.js
 *
 * 역전파로 구한 기울기 ∂J/∂w 와, w를 ±ε 만큼 바꿔 본 비용 차이 (J(w+ε) − J(w−ε)) / 2ε 를 비교한다.
 * fit()을 "데이터 1개, 학습률 η, 모멘텀 0, 정규화 0"으로 한 번만 돌리면 w가 −η·∂J/∂w 만큼 바뀌므로,
 * 바뀐 양 ÷ (−η) 가 역전파 기울기다.
 */
const { MLP } = require('../js/ml/mlp.js');
const { SeededRandom } = require('../js/rng.js');

const rng = new SeededRandom(42);
const sizes = [5, 4, 3, 3];
const x = Array.from({ length: 5 }, () => rng.uniform());
const y = 2;
const loss = m => -Math.log(m.predictProba(x)[y]);
const copy = m => MLP.fromJSON(JSON.parse(JSON.stringify(m.toJSON())));

const base = new MLP(sizes, 7);
const LR = 1e-3, EPS = 1e-5;
const trained = copy(base);
trained.fit([x], [y], { epochs: 1, lr: LR, momentum: 0, batchSize: 1, l2: 0, seed: 1 });

let maxRel = 0, count = 0;
for (let l = 0; l < base.W.length; l++) {
  for (let j = 0; j < base.W[l].length; j++) {
    for (let i = 0; i < base.W[l][j].length; i++) {
      const backprop = (trained.W[l][j][i] - base.W[l][j][i]) / -LR;
      const plus = copy(base), minus = copy(base);
      plus.W[l][j][i] += EPS;
      minus.W[l][j][i] -= EPS;
      const numeric = (loss(plus) - loss(minus)) / (2 * EPS);
      const rel = Math.abs(backprop - numeric) / Math.max(1e-8, Math.abs(backprop) + Math.abs(numeric));
      maxRel = Math.max(maxRel, rel);
      count++;
    }
  }
}
console.log(`가중치 ${count}개 비교: 역전파 vs 수치 미분 최대 상대 오차 ${maxRel.toExponential(2)}`);
console.log(maxRel < 1e-5 ? '통과: 역전파 기울기가 수치 미분과 일치' : '실패: 역전파 확인 필요');
process.exitCode = maxRel < 1e-5 ? 0 : 1;
