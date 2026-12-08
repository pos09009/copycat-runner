/**
 * game_gap_check.js — 게임(JS) 안의 난수가 C++ 검증과 같은지, 장애물 간격이 설계대로인지 확인
 *
 * 실행: ./build/rng_check            (C++: 5강 분포 검증, results/rng_sequence_cpp.csv 생성)
 *       node src/tools/game_gap_check.js
 * 출력: results/game_gap_check.txt, results/rng_gap_by_time.csv
 *
 * 검증 항목
 *   0) 같은 수열: 브라우저 게임의 rng.js가 C++ rng.hpp와 같은 시드에서 같은 난수 1000개를 내는가
 *      → 같으면 C++에서 한 분포 검증(rng_check.cpp)이 게임에도 그대로 적용된다
 *   4) 실제 게임: 정규화 간격 (간격−조합별 최소간격)·α(t) ~ Exp(1), 시간 구간별 평균 간격 vs 최소간격 + 1/α(t)
 */
const fs = require('fs');
const path = require('path');
const { SeededRandom } = require('../js/rng.js');
const { RunnerGame, CONFIG } = require('../js/game.js');

const RESULTS_DIR = path.join(__dirname, '..', '..', 'results');
const SEED = 2026;
const GAME_RUNS = 100;   // [4] 실제 게임 검증에 쓰는 판 수

function meanVar(xs) {
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  const v = xs.reduce((s, x) => s + (x - m) * (x - m), 0) / xs.length;
  return { mean: m, variance: v };
}
const pct = (measured, theory) => (100 * Math.abs(measured - theory) / theory).toFixed(3) + '%';

const lines = [];
const log = s => { console.log(s); lines.push(s); };

// ── 0) C++과 같은 수열인지 ──
const seqFile = path.join(RESULTS_DIR, 'rng_sequence_cpp.csv');
if (fs.existsSync(seqFile)) {
  const rows = fs.readFileSync(seqFile, 'utf8').trim().split('\n').slice(1).map(l => l.split(','));
  const [a, b, c, d] = [0, 1, 2, 3].map(() => new SeededRandom(SEED));
  let sameInt = 0, maxRel = 0;
  for (const [, u32, ex, ga, di] of rows) {
    if (a.nextUint32() === Number(u32) && d.discrete(CONFIG.TYPE_PDF) === Number(di)) sameInt++;
    maxRel = Math.max(maxRel,
      Math.abs(b.exponential(CONFIG.SPAWN_RATE) - Number(ex)) / Math.abs(Number(ex)),
      Math.abs(c.gaussian(CONFIG.CACTUS_H[0], CONFIG.CACTUS_H[1]) - Number(ga)) / Math.abs(Number(ga)));
  }
  log(`[0] C++(rng.hpp)과 JS(rng.js) 비교, 시드 ${SEED}, 난수 ${rows.length}개`);
  log(`    정수 난수·종류 샘플링 일치 ${sameInt}/${rows.length},  지수·가우시안 최대 상대 차이 ${maxRel.toExponential(1)}`);
} else {
  log('[0] results/rng_sequence_cpp.csv 가 없어 C++ 비교를 건너뜀 (먼저 ./build/rng_check 실행)');
}

// ── 4) 실제 게임 속 장애물 간격 (빈도 α(t)가 시간에 따라 커짐) ──
// 간격 = 최소간격(조합별) + Exp(α(t)) 이므로 z = (간격 − 최소간격)·α(t) 는 Exp(1)을 따라야 한다
// → E[z] = 1, Var[z] = 1. 또 10초 구간별 평균 간격을 이론값 최소간격 + 1/α(t) 와 비교한다.
const spawns = [];
for (let s = 1; s <= GAME_RUNS; s++) {
  const game = new RunnerGame(s);
  // 장애물 생성은 플레이어 행동과 무관하므로 월드만 끝까지 진행한다
  while (game.time < CONFIG.MAX_TIME) game.stepWorld();
  spawns.push(...game.spawnLog);
}
const z = meanVar(spawns.map(x => (x.gap - x.minGap) * x.rate));
log(`[4] 게임 속 장애물 간격 (${GAME_RUNS}판, ${spawns.length}개), z = (간격 − 조합별 최소간격)·α(t)`);
log(`    E[z] 측정 ${z.mean.toFixed(4)}  이론 1  오차 ${pct(z.mean, 1)}`);
log(`    Var[z] 측정 ${z.variance.toFixed(4)}  이론 1  오차 ${pct(z.variance, 1)}`);
const BIN_S = 10;
const gapCsv = ['time_bin_start_s,count,measured_mean_gap_s,theory_mean_gap_s'];
log(`    시간 구간별 평균 간격 (측정 / 이론)`);
for (let t0 = 0; t0 < CONFIG.MAX_TIME; t0 += BIN_S) {
  const inBin = spawns.filter(x => x.time >= t0 && x.time < t0 + BIN_S);
  if (!inBin.length) continue;
  const measured = inBin.reduce((a, x) => a + x.gap, 0) / inBin.length;
  const theory = inBin.reduce((a, x) => a + x.minGap + 1 / x.rate, 0) / inBin.length;
  gapCsv.push(`${t0},${inBin.length},${measured.toFixed(4)},${theory.toFixed(4)}`);
  log(`      ${String(t0).padStart(3)}~${String(t0 + BIN_S).padEnd(3)}초  ${measured.toFixed(3)} / ${theory.toFixed(3)}  (${inBin.length}개)`);
}

fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.writeFileSync(path.join(RESULTS_DIR, 'game_gap_check.txt'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'rng_gap_by_time.csv'), gapCsv.join('\n') + '\n');
console.log(`\n결과 저장: ${RESULTS_DIR}`);
