/**
 * train_models.js — 내 플레이 기록으로 AI 모델을 학습한다
 *
 * 실행: node src/tools/train_models.js
 * 출력: src/js/ml/trained_models.js  (브라우저 게임이 불러가는 학습된 가중치)
 *       results/train_loss.csv        (epoch별 학습/검증 비용)
 *       results/tau_selection.csv     (문턱값 τ별 검증 맵 평균 생존)
 *       results/frame_metrics.csv     (검증 기록에서 행동별 재현율 등)
 *
 * 절차
 *   1) 기록을 재생해 (특징, 행동) 데이터를 만든다. 5판 중 1판은 검증용으로 뺀다.
 *   2) 경사하강법으로 학습하며 학습/검증 비용을 기록한다 (과적합 확인).
 *   3) 학습에 안 쓴 "검증 맵"에서 AI를 직접 플레이시켜 τ를 고른다.
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame } = require('../js/game.js');
const { replayRun } = require('../js/recorder.js');
const { buildDataset } = require('../js/ml/features.js');
const { SoftmaxRegression } = require('../js/ml/softmax.js');
const { MLP } = require('../js/ml/mlp.js');
const { makeModelAgent, playOnce } = require('../js/ml/agents.js');
const EVAL = require('./eval_config.js');

const ROOT = path.join(__dirname, '..', '..');
const RESULTS_DIR = path.join(ROOT, 'results');
const DATA_DIR = path.join(ROOT, 'data');
const MODEL_FILE = path.join(ROOT, 'src', 'js', 'ml', 'trained_models.js');

/** 학습할 모델 목록: 이름, 특징 세트, 모델 생성 함수, 학습 옵션 */
const MODEL_SPECS = [
  { name: 'softmax_base', featureSet: 'base', make: D => new SoftmaxRegression(D, 3), fit: { epochs: 600, lr: 1.0, l2: 1e-4 } },
  { name: 'softmax_timing', featureSet: 'timing', make: D => new SoftmaxRegression(D, 3), fit: { epochs: 600, lr: 1.0, l2: 1e-4 } },
  // MLP는 시간 구간 특징 없이 기본 특징만 준다 → 타이밍 구간을 은닉층이 스스로 배우는지 확인
  { name: 'mlp', featureSet: 'base', make: D => new MLP([D, 32, 32, 3], 1),
    fit: { epochs: 20, lr: 0.05, momentum: 0.9, batchSize: 64, l2: 1e-4, seed: 1 }, logEvery: 1 },
];

function loadRuns() {
  const { RULES_VERSION } = require('../js/game.js');
  return fs.readdirSync(DATA_DIR)
    .filter(f => f.endsWith('.json'))
    .flatMap(f => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')).runs || [])
    .filter(r => r.rulesVersion === RULES_VERSION);
}

function crossEntropy(model, X, y) {
  let s = 0;
  for (let n = 0; n < X.length; n++) s -= Math.log(Math.max(model.predictProba(X[n])[y[n]], 1e-12));
  return s / X.length;
}

function meanSurvival(agentFactory, seeds) {
  const t = seeds.map(seed => playOnce(RunnerGame, agentFactory(), seed, EVAL.MAX_TIME).time);
  return t.reduce((a, b) => a + b, 0) / t.length;
}

const runs = loadRuns();
const trainRuns = runs.filter((_, i) => !EVAL.VALIDATION_RUN(i));
const valRuns = runs.filter((_, i) => EVAL.VALIDATION_RUN(i));
console.log(`기록 ${runs.length}판 → 학습 ${trainRuns.length}판, 검증 ${valRuns.length}판`);

const lossCsv = ['model,epoch,train_loss,val_loss'];
const tauCsv = ['model,tau,validation_mean_survival_s'];
const metricCsv = ['model,val_loss,recall_none,recall_jump,recall_duck,press_frames_ratio'];
const trained = {};

for (const spec of MODEL_SPECS) {
  const train = buildDataset(trainRuns, replayRun, spec.featureSet);
  const val = buildDataset(valRuns, replayRun, spec.featureSet);
  const model = spec.make(train.X[0].length);
  const t0 = Date.now();
  model.fit(train.X, train.y, {
    ...spec.fit,
    onEpoch: epoch => {
      // 학습·검증 비용을 같은 시점(이번 갱신 후)에 같은 식(정규화항 없는 교차 엔트로피)으로 잰다
      if (epoch % (spec.logEvery || 20) === 0 || epoch === spec.fit.epochs - 1) {
        lossCsv.push(`${spec.name},${epoch + 1},${crossEntropy(model, train.X, train.y).toFixed(5)},${crossEntropy(model, val.X, val.y).toFixed(5)}`);
      }
    },
  });
  const valLoss = crossEntropy(model, val.X, val.y);
  console.log(`[${spec.name}] 특징 ${train.X[0].length}개, 학습 ${((Date.now() - t0) / 1000).toFixed(1)}초, 검증 비용 ${valLoss.toFixed(4)}`);

  // τ 고르기: 검증 맵에서 직접 플레이
  let best = { tau: null, survival: -1 };
  for (const tau of EVAL.TAU_GRID) {
    const s = meanSurvival(() => makeModelAgent(model, spec.featureSet, tau), EVAL.VALIDATION_SEEDS);
    tauCsv.push(`${spec.name},${tau},${s.toFixed(3)}`);
    if (s > best.survival) best = { tau, survival: s };
  }
  console.log(`    τ = ${best.tau} 선택 (검증 맵 평균 생존 ${best.survival.toFixed(2)}초)`);

  // 검증 기록에서 프레임 단위 재현율: 사람이 누른 프레임 근처(±3프레임)에서 AI도 같은 행동을 했는가
  const recall = [0, 0, 0], total = [0, 0, 0];
  let presses = 0;
  const pred = val.X.map(x => {
    const p = model.predictProba(x);
    const a = Math.max(p[1], p[2]) >= best.tau ? (p[1] >= p[2] ? 1 : 2) : 0;
    if (a) presses++;
    return a;
  });
  val.y.forEach((label, n) => {
    total[label]++;
    const lo = Math.max(0, n - 3), hi = Math.min(pred.length - 1, n + 3);
    const hit = label === 0 ? pred[n] === 0 : pred.slice(lo, hi + 1).includes(label);
    if (hit) recall[label]++;
  });
  const r = recall.map((c, k) => (total[k] ? c / total[k] : 0));
  metricCsv.push(`${spec.name},${valLoss.toFixed(5)},${r.map(v => v.toFixed(4)).join(',')},${(presses / pred.length).toFixed(5)}`);
  console.log(`    검증 기록 재현율: 가만히 ${(r[0] * 100).toFixed(1)}%, 점프 ${(r[1] * 100).toFixed(1)}%, 숙이기 ${(r[2] * 100).toFixed(1)}% (±3프레임)`);

  trained[spec.name] = { featureSet: spec.featureSet, tau: best.tau, model: model.toJSON(), trainedOn: trainRuns.length };
}

fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.writeFileSync(path.join(RESULTS_DIR, 'train_loss.csv'), lossCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'tau_selection.csv'), tauCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'frame_metrics.csv'), metricCsv.join('\n') + '\n');
// 랜덤 AI용: 사람 기록에서 행동별 프레임 비율 (브라우저 대결 모드에서 사용)
const counts = [0, 0, 0];
for (const r of runs) for (const ch of r.actions) counts[ch.charCodeAt(0) - 48]++;
const actionProbs = counts.map(c => +(c / counts.reduce((a, b) => a + b, 0)).toFixed(6));

fs.writeFileSync(MODEL_FILE,
  '// 자동 생성 파일: node src/tools/train_models.js 로 다시 만든다. 직접 고치지 말 것.\n' +
  `const TRAINED_MODELS = ${JSON.stringify(trained)};\n` +
  `const HUMAN_ACTION_PROBS = ${JSON.stringify(actionProbs)};\n` +
  "if (typeof module !== 'undefined' && module.exports) module.exports = { TRAINED_MODELS, HUMAN_ACTION_PROBS };\n");
console.log(`모델 저장: ${path.relative(ROOT, MODEL_FILE)}`);
