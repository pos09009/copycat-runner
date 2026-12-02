/**
 * rng_check.js — 5강 난수 분포를 이론값과 비교하는 검증 스크립트
 *
 * 실행: node src/tools/rng_check.js
 * 출력: results/rng_check_summary.txt, results/rng_exponential_hist.csv,
 *       results/rng_type_ratio_by_n.csv
 *
 * 검증 항목
 *   1) 지수분포  : 표본 평균·분산 vs 이론 1/α, 1/α²  + 히스토그램 vs 이론 pdf α e^(-αt)
 *   2) 가우시안  : 표본 평균·분산 vs 설정한 μ, σ²
 *   3) cdf 샘플링: 시행 횟수 N별 종류 비율 오차 (N이 커질수록 0에 가까워져야 함)
 *   4) 실제 게임 : 게임 중 기록된 장애물 간격 평균 vs MIN_GAP + 1/α
 */
const fs = require('fs');
const path = require('path');
const { SeededRandom } = require('../js/rng.js');
const { RunnerGame, Action, ObstacleType, CONFIG, OBSTACLE_NAMES } = require('../js/game.js');

const RESULTS_DIR = path.join(__dirname, '..', '..', 'results');
const SEED = 2026;
const N = 100000;

function meanVar(xs) {
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  const v = xs.reduce((s, x) => s + (x - m) * (x - m), 0) / xs.length;
  return { mean: m, variance: v };
}
const pct = (measured, theory) => (100 * Math.abs(measured - theory) / theory).toFixed(3) + '%';

const lines = [];
const log = s => { console.log(s); lines.push(s); };

// ── 1) 지수분포 ──
const rng = new SeededRandom(SEED);
const alpha = CONFIG.SPAWN_RATE;
const expSamples = Array.from({ length: N }, () => rng.exponential(alpha));
const e = meanVar(expSamples);
log(`[1] 지수분포 (α=${alpha}, N=${N})`);
log(`    평균  측정 ${e.mean.toFixed(4)}  이론 ${(1 / alpha).toFixed(4)}  오차 ${pct(e.mean, 1 / alpha)}`);
log(`    분산  측정 ${e.variance.toFixed(4)}  이론 ${(1 / alpha ** 2).toFixed(4)}  오차 ${pct(e.variance, 1 / alpha ** 2)}`);

const BIN = 0.1, BINS = 50;
const counts = new Array(BINS).fill(0);
for (const t of expSamples) { const i = Math.floor(t / BIN); if (i < BINS) counts[i]++; }
const histCsv = ['t_center,measured_density,theory_density'];
counts.forEach((c, i) => {
  const t = (i + 0.5) * BIN;
  histCsv.push(`${t.toFixed(2)},${(c / (N * BIN)).toFixed(5)},${(alpha * Math.exp(-alpha * t)).toFixed(5)}`);
});

// ── 2) 가우시안 (선인장 높이 설정값) ──
const [mu, sigma] = CONFIG.CACTUS_H;
const g = meanVar(Array.from({ length: N }, () => rng.gaussian(mu, sigma)));
log(`[2] 가우시안 N(${mu}, ${sigma}²), N=${N}`);
log(`    평균  측정 ${g.mean.toFixed(4)}  이론 ${mu}  오차 ${pct(g.mean, mu)}`);
log(`    분산  측정 ${g.variance.toFixed(4)}  이론 ${sigma ** 2}  오차 ${pct(g.variance, sigma ** 2)}`);

// ── 3) cdf 샘플링: N별 비율 오차 ──
const pdf = CONFIG.TYPE_PDF;
const ratioCsv = ['n,' + OBSTACLE_NAMES.map(n => n + '_ratio').join(',') + ',max_abs_error'];
log(`[3] 장애물 종류 cdf 샘플링 (설정 pdf ${pdf.join(' : ')})`);
for (const n of [100, 1000, 10000, 100000]) {
  const r = new SeededRandom(SEED + n);
  const hits = new Array(pdf.length).fill(0);
  for (let i = 0; i < n; i++) hits[r.discrete(pdf)]++;
  const ratios = hits.map(h => h / n);
  const maxErr = Math.max(...ratios.map((x, i) => Math.abs(x - pdf[i])));
  ratioCsv.push(`${n},${ratios.map(x => x.toFixed(5)).join(',')},${maxErr.toFixed(5)}`);
  log(`    N=${String(n).padEnd(6)} 비율 ${ratios.map(x => x.toFixed(4)).join(' : ')}  최대 오차 ${maxErr.toFixed(4)}`);
}

// ── 4) 실제 게임 속 장애물 간격 ──
// 속도를 고려해 점프·숙이기 타이밍을 정하는 규칙 기반 플레이어로 오래 살아남게 해서 간격을 모은다.
function ruleBasedPlayer(game) {
  const o = game.observe();
  if (!o.next) return Action.NONE;
  const lead = o.speed * 0.12;   // 0.12초 앞에서 반응
  if (o.next.type === ObstacleType.BIRD) return o.next.dx < lead ? Action.DUCK : Action.NONE;
  return (o.next.dx > 0 && o.next.dx < lead + 10) ? Action.JUMP : Action.NONE;
}
const gaps = [];
for (let s = 1; s <= 30; s++) {
  const game = new RunnerGame(s);
  while (!game.dead && game.time < CONFIG.MAX_TIME) game.step(ruleBasedPlayer(game));
  gaps.push(...game.spawnLog.map(x => x.gap));
}
const gm = meanVar(gaps);
const theoryGap = CONFIG.MIN_SPAWN_GAP + 1 / alpha;
log(`[4] 게임 속 장애물 간격 (30판, ${gaps.length}개)`);
log(`    평균  측정 ${gm.mean.toFixed(4)}  이론 ${theoryGap.toFixed(4)}  오차 ${pct(gm.mean, theoryGap)}`);

fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.writeFileSync(path.join(RESULTS_DIR, 'rng_check_summary.txt'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'rng_exponential_hist.csv'), histCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'rng_type_ratio_by_n.csv'), ratioCsv.join('\n') + '\n');
console.log(`\n결과 저장: ${RESULTS_DIR}`);
