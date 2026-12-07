/**
 * mlp_sweep.js — MLP 구조(은닉층 수·크기) 실험
 *
 * 실행: node src/tools/mlp_sweep.js   (몇 분 걸림)
 * 출력: results/mlp_sweep.csv
 *
 * 은닉층 1개/2개 × 노드 수 8/16/32/64 를 초기화 시드 3개로 학습해
 * 검증 비용과 검증 맵(800001~800030) 평균 생존을 비교한다.
 * 테스트 맵은 쓰지 않는다 (구조 고르기도 "튜닝"이므로 검증 맵에서만 한다).
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame, RULES_VERSION } = require('../js/game.js');
const { replayRun } = require('../js/recorder.js');
const { buildDataset } = require('../js/ml/features.js');
const { MLP } = require('../js/ml/mlp.js');
const { makeModelAgent, playOnce } = require('../js/ml/agents.js');
const EVAL = require('./eval_config.js');

const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'data');
const HIDDEN = [8, 16, 32, 64];
const LAYERS = [1, 2];
const INIT_SEEDS = [1, 2, 3];
const TAUS = [0.05, 0.08, 0.1, 0.15, 0.2];
const FIT = { epochs: 20, lr: 0.05, momentum: 0.9, batchSize: 64, l2: 1e-4 };

const runs = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'))
  .flatMap(f => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')).runs || [])
  .filter(r => r.rulesVersion === RULES_VERSION);
const train = buildDataset(runs.filter((_, i) => !EVAL.VALIDATION_RUN(i)), replayRun, 'base');
const val = buildDataset(runs.filter((_, i) => EVAL.VALIDATION_RUN(i)), replayRun, 'base');
const D = train.X[0].length;

const crossEntropy = (m, X, y) => X.reduce((s, x, n) => s - Math.log(Math.max(m.predictProba(x)[y[n]], 1e-12)), 0) / X.length;
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;

const csv = ['layers,hidden,params,init_seed,val_loss,best_tau,validation_mean_survival_s'];
for (const L of LAYERS) {
  for (const H of HIDDEN) {
    const sizes = [D, ...Array(L).fill(H), 3];
    for (const seed of INIT_SEEDS) {
      const model = new MLP(sizes, seed);
      model.fit(train.X, train.y, { ...FIT, seed });
      const params = model.W.reduce((s, W, l) => s + W.length * W[0].length + model.b[l].length, 0);
      let best = { tau: 0, s: -1 };
      for (const tau of TAUS) {
        const s = mean(EVAL.VALIDATION_SEEDS.map(sd => playOnce(RunnerGame, makeModelAgent(model, 'base', tau), sd, EVAL.MAX_TIME).time));
        if (s > best.s) best = { tau, s };
      }
      const vl = crossEntropy(model, val.X, val.y);
      csv.push(`${L},${H},${params},${seed},${vl.toFixed(5)},${best.tau},${best.s.toFixed(3)}`);
      console.log(`은닉층 ${L}개 × ${String(H).padStart(2)}  (파라미터 ${params})  시드 ${seed}: 검증 비용 ${vl.toFixed(4)}, τ ${best.tau}, 검증 맵 ${best.s.toFixed(2)}초`);
    }
  }
}
fs.writeFileSync(path.join(ROOT, 'results', 'mlp_sweep.csv'), csv.join('\n') + '\n');
