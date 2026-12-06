/**
 * rng_check.js — 5강 난수 분포를 이론값과 비교하는 검증 스크립트
 *
 * 실행: node src/tools/rng_check.js
 * 출력: results/rng_check_summary.txt, results/rng_exponential_hist.csv,
 *       results/rng_type_ratio_by_n.csv, results/rng_gap_by_time.csv
 *
 * 검증 항목
 *   1) 지수분포  : 표본 평균·분산 vs 이론 1/α, 1/α²  + 히스토그램 vs 이론 pdf α e^(-αt)
 *   2) 가우시안  : 표본 평균·분산 vs 설정한 μ, σ²
 *   3) cdf 샘플링: 시행 횟수 N별 종류 비율 오차 (N이 커질수록 0에 가까워져야 함)
 *   4) 실제 게임 : 정규화 간격 (간격−MIN_GAP)·α(t) ~ Exp(1), 시간 구간별 평균 간격 vs MIN_GAP + 1/α(t)
 */
const fs = require('fs');
const path = require('path');
const { SeededRandom } = require('../js/rng.js');
const { RunnerGame, CONFIG, OBSTACLE_NAMES } = require('../js/game.js');
const { makePlayer } = require('./expert_player.js');

const RESULTS_DIR = path.join(__dirname, '..', '..', 'results');
const SEED = 2026;
const N = 100000;
const GAME_RUNS = 100;   // [4] 실제 게임 검증에 쓰는 판 수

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

// ── 4) 실제 게임 속 장애물 간격 (빈도 α(t)가 시간에 따라 커짐) ──
// 간격 = MIN_GAP + Exp(α(t)) 이므로 정규화한 값 z = (간격 − MIN_GAP)·α(t) 는 Exp(1)을 따라야 한다
// → E[z] = 1, Var[z] = 1. 또 10초 구간별 평균 간격을 이론값 MIN_GAP + 1/α(t) 와 비교한다.
const spawns = [];
for (let s = 1; s <= GAME_RUNS; s++) {
  const game = new RunnerGame(s);
  const player = makePlayer(0, 0, 1000 + s);   // 실수 없는 모범 플레이어로 끝까지 진행
  while (!game.dead && game.time < CONFIG.MAX_TIME) game.step(player(game));
  spawns.push(...game.spawnLog);
}
const z = meanVar(spawns.map(x => (x.gap - CONFIG.MIN_SPAWN_GAP) * x.rate));
log(`[4] 게임 속 장애물 간격 (${GAME_RUNS}판, ${spawns.length}개), z = (간격 − MIN_GAP)·α(t)`);
log(`    E[z] 측정 ${z.mean.toFixed(4)}  이론 1  오차 ${pct(z.mean, 1)}`);
log(`    Var[z] 측정 ${z.variance.toFixed(4)}  이론 1  오차 ${pct(z.variance, 1)}`);
const BIN_S = 10;
const gapCsv = ['time_bin_start_s,count,measured_mean_gap_s,theory_mean_gap_s'];
log(`    시간 구간별 평균 간격 (측정 / 이론)`);
for (let t0 = 0; t0 < CONFIG.MAX_TIME; t0 += BIN_S) {
  const inBin = spawns.filter(x => x.time >= t0 && x.time < t0 + BIN_S);
  if (!inBin.length) continue;
  const measured = inBin.reduce((a, x) => a + x.gap, 0) / inBin.length;
  const theory = inBin.reduce((a, x) => a + CONFIG.MIN_SPAWN_GAP + 1 / x.rate, 0) / inBin.length;
  gapCsv.push(`${t0},${inBin.length},${measured.toFixed(4)},${theory.toFixed(4)}`);
  log(`      ${String(t0).padStart(3)}~${String(t0 + BIN_S).padEnd(3)}초  ${measured.toFixed(3)} / ${theory.toFixed(3)}  (${inBin.length}개)`);
}

fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.writeFileSync(path.join(RESULTS_DIR, 'rng_check_summary.txt'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'rng_exponential_hist.csv'), histCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'rng_type_ratio_by_n.csv'), ratioCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'rng_gap_by_time.csv'), gapCsv.join('\n') + '\n');
console.log(`\n결과 저장: ${RESULTS_DIR}`);
