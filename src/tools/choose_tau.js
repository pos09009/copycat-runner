/**
 * choose_tau.js — C++로 학습한 모델을 게임에 연결: 검증 맵에서 문턱값 τ를 고르고 게임용 파일을 만든다
 *
 * 실행: node src/tools/choose_tau.js   (먼저 ./build/train 으로 results/model_weights.json 생성)
 * 출력: src/js/ml/trained_models.js  (브라우저 게임이 불러가는 가중치 + τ)
 *       results/tau_selection.csv     (τ별 검증 맵 평균 생존)
 *       results/frame_metrics.csv     (검증 기록에서 행동별 재현율)
 *
 * 왜 τ가 필요한가: 사람은 장애물 하나에 한 번만 누르므로 점프·숙이기 확률은 대부분 프레임에서 작다.
 * "가장 큰 확률"을 고르면 영원히 '가만히'만 고른다. 그래서 확률이 τ를 넘는 순간 누르게 하고,
 * τ는 학습에 안 쓴 "검증 맵"(800001~800030)에서 AI를 직접 플레이시켜 가장 오래 버티는 값으로 고른다.
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame, RULES_VERSION } = require('../js/game.js');
const { replayRun } = require('../js/recorder.js');
const { buildDataset } = require('../js/ml/features.js');
const { SoftmaxRegression } = require('../js/ml/softmax.js');
const { MLP } = require('../js/ml/mlp.js');
const { makeModelAgent, playOnce } = require('../js/ml/agents.js');
const EVAL = require('./eval_config.js');

const ROOT = path.join(__dirname, '..', '..');
const RESULTS_DIR = path.join(ROOT, 'results');
const DATA_DIR = path.join(ROOT, 'data');
const WEIGHTS_FILE = path.join(RESULTS_DIR, 'model_weights.json');
const MODEL_FILE = path.join(ROOT, 'src', 'js', 'ml', 'trained_models.js');
const MODEL_CLASSES = { softmax: SoftmaxRegression, mlp: MLP };

if (!fs.existsSync(WEIGHTS_FILE)) {
  console.error('results/model_weights.json 이 없어요. 먼저 C++ 학습을 실행하세요: ./build/train');
  process.exit(1);
}
const weights = JSON.parse(fs.readFileSync(WEIGHTS_FILE, 'utf8'));

const runs = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'))
  .flatMap(f => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')).runs || [])
  .filter(r => r.rulesVersion === RULES_VERSION);
const valRuns = runs.filter((_, i) => EVAL.VALIDATION_RUN(i));

function meanSurvival(agentFactory, seeds) {
  const t = seeds.map(seed => playOnce(RunnerGame, agentFactory(), seed, EVAL.MAX_TIME).time);
  return t.reduce((a, b) => a + b, 0) / t.length;
}

const tauCsv = ['model,tau,validation_mean_survival_s'];
const metricCsv = ['model,val_loss,recall_none,recall_jump,recall_duck,press_frames_ratio'];
const trained = {};

for (const [name, entry] of Object.entries(weights)) {
  const model = MODEL_CLASSES[entry.model.type].fromJSON(entry.model);

  // τ 고르기: 검증 맵에서 직접 플레이
  let best = { tau: null, survival: -1 };
  for (const tau of EVAL.TAU_GRID) {
    const s = meanSurvival(() => makeModelAgent(model, entry.featureSet, tau), EVAL.VALIDATION_SEEDS);
    tauCsv.push(`${name},${tau},${s.toFixed(3)}`);
    if (s > best.survival) best = { tau, survival: s };
  }
  console.log(`[${name}] τ = ${best.tau} 선택 (검증 맵 평균 생존 ${best.survival.toFixed(2)}초)`);

  // 검증 기록에서 프레임 단위 재현율: 사람이 누른 프레임 근처(±3프레임)에서 AI도 같은 행동을 했는가
  const val = buildDataset(valRuns, replayRun, entry.featureSet);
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
  metricCsv.push(`${name},${entry.valLoss.toFixed(5)},${r.map(v => v.toFixed(4)).join(',')},${(presses / pred.length).toFixed(5)}`);
  console.log(`    검증 기록 재현율: 가만히 ${(r[0] * 100).toFixed(1)}%, 점프 ${(r[1] * 100).toFixed(1)}%, 숙이기 ${(r[2] * 100).toFixed(1)}% (±3프레임)`);

  trained[name] = { featureSet: entry.featureSet, tau: best.tau, model: entry.model };
}

// 랜덤 AI용: 사람 기록에서 행동별 프레임 비율 (브라우저 대결 모드에서 사용)
const counts = [0, 0, 0];
for (const r of runs) for (const ch of r.actions) counts[ch.charCodeAt(0) - 48]++;
const actionProbs = counts.map(c => +(c / counts.reduce((a, b) => a + b, 0)).toFixed(6));

fs.writeFileSync(path.join(RESULTS_DIR, 'tau_selection.csv'), tauCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'frame_metrics.csv'), metricCsv.join('\n') + '\n');
fs.writeFileSync(MODEL_FILE,
  '// 자동 생성 파일: ./build/train (C++ 학습) → node src/tools/choose_tau.js 로 다시 만든다. 직접 고치지 말 것.\n' +
  `const TRAINED_MODELS = ${JSON.stringify(trained)};\n` +
  `const HUMAN_ACTION_PROBS = ${JSON.stringify(actionProbs)};\n` +
  "if (typeof module !== 'undefined' && module.exports) module.exports = { TRAINED_MODELS, HUMAN_ACTION_PROBS };\n");
console.log(`게임용 모델 저장: ${path.relative(ROOT, MODEL_FILE)}`);
