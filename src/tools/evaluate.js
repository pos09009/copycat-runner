/**
 * evaluate.js — 몬테카를로 평가: 모델별 생존 점수 비교 (기능 F7)
 *
 * 실행: node src/tools/evaluate.js   (먼저 ./build/train → choose_tau.js 실행)
 * 출력: results/model_comparison.csv   모델별 평균·표준편차·95% 신뢰구간 (테스트 맵 100개)
 *       results/survival_by_seed.csv   맵마다 모델별 생존 시간 (히스토그램·상자그림용)
 *       results/same_map_vs_me.csv     내가 플레이한 맵에서 AI와 나(고스트) 비교
 *
 * 테스트 맵은 학습·τ 선택에 한 번도 쓰지 않은 시드라서, 처음 보는 맵에서의 실력을 잰다.
 * 평균의 95% 신뢰구간 = 평균 ± 1.96 · 표준편차 / √N  (5강 가우시안, 중심극한정리)
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame, RULES_VERSION } = require('../js/game.js');
const { makeRandomAgent, makeModelAgent, playOnce } = require('../js/ml/agents.js');
const { SoftmaxRegression } = require('../js/ml/softmax.js');
const { MLP } = require('../js/ml/mlp.js');
const { TRAINED_MODELS } = require('../js/ml/trained_models.js');
const EVAL = require('./eval_config.js');

const ROOT = path.join(__dirname, '..', '..');
const RESULTS_DIR = path.join(ROOT, 'results');
const DATA_DIR = path.join(ROOT, 'data');

const MODEL_CLASSES = { softmax: SoftmaxRegression, mlp: MLP };
function loadModel(name) {
  const entry = TRAINED_MODELS[name];
  return { ...entry, model: MODEL_CLASSES[entry.model.type].fromJSON(entry.model) };
}

const runs = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'))
  .flatMap(f => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')).runs || [])
  .filter(r => r.rulesVersion === RULES_VERSION);

// 랜덤 AI: 사람 기록에서 행동별 프레임 비율을 그대로 사용
const counts = [0, 0, 0];
for (const r of runs) for (const ch of r.actions) counts[ch.charCodeAt(0) - 48]++;
const total = counts.reduce((a, b) => a + b, 0);
const humanActionProbs = counts.map(c => c / total);

let randomSeed = 1;
const agents = {
  random: () => makeRandomAgent(humanActionProbs, randomSeed++),
};
for (const name of Object.keys(TRAINED_MODELS)) {
  const m = loadModel(name);
  agents[name] = () => makeModelAgent(m.model, m.featureSet, m.tau);
}

function stats(times) {
  const n = times.length;
  const mean = times.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(times.reduce((a, t) => a + (t - mean) ** 2, 0) / (n - 1));
  const sorted = [...times].sort((a, b) => a - b);
  return { n, mean, sd, ci95: 1.96 * sd / Math.sqrt(n), median: sorted[n >> 1], min: sorted[0], max: sorted[n - 1] };
}

// ── 1) 테스트 맵 100개 ──
const bySeed = {};
// me = 내 실제 플레이 기록 (테스트 맵이 아니라 내가 플레이한 맵이지만 같은 분포에서 뽑힌 맵)
const summary = ['model,n,mean_s,sd_s,ci95_s,median_s,min_s,max_s,vs_random'];
const results = {};
for (const [name, factory] of Object.entries(agents)) {
  bySeed[name] = EVAL.TEST_SEEDS.map(seed => playOnce(RunnerGame, factory(), seed, EVAL.MAX_TIME).time);
  results[name] = stats(bySeed[name]);
}
const human = stats(runs.map(r => r.survival));
for (const [name, s] of [...Object.entries(results), ['me', human]]) {
  const ratio = s.mean / results.random.mean;
  summary.push(`${name},${s.n},${s.mean.toFixed(3)},${s.sd.toFixed(3)},${s.ci95.toFixed(3)},${s.median.toFixed(3)},${s.min.toFixed(3)},${s.max.toFixed(3)},${ratio.toFixed(2)}`);
  console.log(`${name.padEnd(22)} 평균 ${s.mean.toFixed(2)}초 ± ${s.ci95.toFixed(2)} (표준편차 ${s.sd.toFixed(2)}, 중앙값 ${s.median.toFixed(2)})  랜덤 대비 ${ratio.toFixed(2)}배`);
}

// ── 2) 내가 플레이한 맵에서 같은 맵 대결 (이 맵들은 학습에 쓰였으니 참고용) ──
const sameMap = ['seed,me_s,' + Object.keys(agents).map(n => `${n}_s`).join(',')];
const sameMapMeans = Object.fromEntries(Object.keys(agents).map(n => [n, 0]));
for (const r of runs) {
  const row = [r.seed, r.survival.toFixed(3)];
  for (const [name, factory] of Object.entries(agents)) {
    const t = playOnce(RunnerGame, factory(), r.seed, EVAL.MAX_TIME, { SPAWN_RATE: r.spawnRate }).time;
    sameMapMeans[name] += t / runs.length;
    row.push(t.toFixed(3));
  }
  sameMap.push(row.join(','));
}
console.log(`같은 맵(${runs.length}개) 평균: 나 ${human.mean.toFixed(2)}초, ` +
  Object.entries(sameMapMeans).map(([n, v]) => `${n} ${v.toFixed(2)}초`).join(', '));

const seedCsv = ['seed,' + Object.keys(bySeed).join(',')];
EVAL.TEST_SEEDS.forEach((seed, i) => seedCsv.push(`${seed},${Object.values(bySeed).map(t => t[i].toFixed(3)).join(',')}`));

fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.writeFileSync(path.join(RESULTS_DIR, 'model_comparison.csv'), summary.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'survival_by_seed.csv'), seedCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'same_map_vs_me.csv'), sameMap.join('\n') + '\n');
