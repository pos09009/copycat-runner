/**
 * mlp_sweep.js — MLP 구조(은닉층 수·크기) 실험의 평가
 *
 * 실행: ./build/train sweep   (C++: 은닉층 1·2개 × 8·16·32·64 × 초기화 시드 3개 학습)
 *       node src/tools/mlp_sweep.js
 * 출력: results/mlp_sweep.csv
 *
 * 각 모델을 검증 맵(800001~800030)에서 플레이시켜 평균 생존을 잰다.
 * 테스트 맵은 쓰지 않는다 (구조 고르기도 "튜닝"이므로 검증 맵에서만 한다).
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame } = require('../js/game.js');
const { MLP } = require('../js/ml/mlp.js');
const { makeModelAgent, playOnce } = require('../js/ml/agents.js');
const EVAL = require('./eval_config.js');

const ROOT = path.join(__dirname, '..', '..');
const WEIGHTS_FILE = path.join(ROOT, 'results', 'mlp_sweep_weights.json');
const TAUS = [0.05, 0.08, 0.1, 0.15, 0.2];

if (!fs.existsSync(WEIGHTS_FILE)) {
  console.error('results/mlp_sweep_weights.json 이 없어요. 먼저 ./build/train sweep 을 실행하세요.');
  process.exit(1);
}
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;

const csv = ['layers,hidden,params,init_seed,val_loss,best_tau,validation_mean_survival_s'];
for (const e of JSON.parse(fs.readFileSync(WEIGHTS_FILE, 'utf8'))) {
  const model = MLP.fromJSON(e.model);
  const params = model.W.reduce((s, W, l) => s + W.length * W[0].length + model.b[l].length, 0);
  let best = { tau: 0, s: -1 };
  for (const tau of TAUS) {
    const s = mean(EVAL.VALIDATION_SEEDS.map(sd => playOnce(RunnerGame, makeModelAgent(model, 'base', tau), sd, EVAL.MAX_TIME).time));
    if (s > best.s) best = { tau, s };
  }
  csv.push(`${e.layers},${e.hidden},${params},${e.seed},${e.valLoss.toFixed(5)},${best.tau},${best.s.toFixed(3)}`);
  console.log(`은닉층 ${e.layers}개 × ${String(e.hidden).padStart(2)}  (파라미터 ${params})  시드 ${e.seed}: 검증 비용 ${e.valLoss.toFixed(4)}, τ ${best.tau}, 검증 맵 ${best.s.toFixed(2)}초`);
}
fs.writeFileSync(path.join(ROOT, 'results', 'mlp_sweep.csv'), csv.join('\n') + '\n');
