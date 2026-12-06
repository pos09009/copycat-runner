/**
 * difficulty_check.js — 난이도 설계 검증 ("반응 속도"가 아니라 "컨트롤 정확도"가 중요한가?)
 *
 * 실행: node src/tools/difficulty_check.js
 * 출력: results/difficulty_reaction.csv, results/difficulty_timing_noise.csv
 *
 * 규칙 기반 "모범 플레이어"를 두 가지 방식으로 약하게 만들어 본다.
 *   1) 반응 지연: 장애물이 화면에 나타난 뒤 delay초가 지나야 인지
 *      → 속도가 느려서 반응 지연은 생존에 거의 영향이 없어야 한다.
 *   2) 타이밍 오차: 점프·숙이기를 누르는 시점이 매번 N(0, σ²)만큼 어긋남 (5강 가우시안)
 *      → σ가 커질수록, 그리고 장애물 빈도 α(t)가 커질수록 빨리 죽어야 한다.
 *   3) 전수 탐색(planner.js): 가능한 모든 입력을 다 따져 봐도 피할 수 없는 맵이 있는지 확인
 *      → 모든 맵을 끝까지 갈 수 있어야 "불공정한 맵이 없다"고 말할 수 있다.
 *   (1)·(2)의 모범 플레이어는 가장 가까운 장애물 하나만 보고 정해진 타이밍에 누르는 단순한 규칙이라,
 *    장애물이 촘촘해져 "점프 → 공중에서 ↓ → 숙이기" 같은 조합이 필요해지면 실수 없이도 죽는다.)
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame, CONFIG } = require('../js/game.js');
const { makePlayer } = require('./expert_player.js');
const { bestSurvival } = require('./planner.js');
const PLANNER_SEEDS = Number(process.env.PLANNER_SEEDS) || 30;

const RESULTS_DIR = path.join(__dirname, '..', '..', 'results');
const SEEDS = Number(process.env.SEEDS) || 50;
function evaluate(delay, sigma) {
  const times = [];
  for (let s = 1; s <= SEEDS; s++) {
    const game = new RunnerGame(s);
    const player = makePlayer(delay, sigma, 1000 + s);
    while (!game.dead && game.time < CONFIG.MAX_TIME) game.step(player(game));
    times.push(game.time);
  }
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const sd = Math.sqrt(times.reduce((a, t) => a + (t - mean) ** 2, 0) / times.length);
  return { mean, sd, min: Math.min(...times), max: Math.max(...times),
           cleared: times.filter(t => t >= CONFIG.MAX_TIME).length };
}

const row = r => `${r.mean.toFixed(2)},${r.sd.toFixed(2)},${r.min.toFixed(2)},${r.max.toFixed(2)},${r.cleared}`;
const show = r => `평균 ${r.mean.toFixed(1)}초 (표준편차 ${r.sd.toFixed(1)}, 최소 ${r.min.toFixed(1)}), 끝까지 생존 ${r.cleared}/${SEEDS}`;

console.log('[1] 반응 지연 (타이밍 오차 0)');
const reactionCsv = ['reaction_delay_s,mean_s,sd_s,min_s,max_s,cleared'];
for (const d of [0, 0.25, 0.5, 0.75, 1.0]) {
  const r = evaluate(d, 0);
  reactionCsv.push(`${d},${row(r)}`);
  console.log(`    지연 ${d.toFixed(2)}초 → ${show(r)}`);
}

console.log('[2] 타이밍 오차 σ (반응 지연 0)');
const noiseCsv = ['timing_sigma_s,mean_s,sd_s,min_s,max_s,cleared'];
for (const sigma of [0, 0.02, 0.04, 0.06, 0.08, 0.1]) {
  const r = evaluate(0, sigma);
  noiseCsv.push(`${sigma},${row(r)}`);
  console.log(`    σ ${sigma.toFixed(2)}초 → ${show(r)}`);
}

console.log(`[3] 전수 탐색: 완벽한 플레이로 끝까지(120초) 갈 수 있는 맵 (${PLANNER_SEEDS}개, 맵당 수 초 걸림)`);
const plannerCsv = ['seed,best_survival_s,cleared'];
let plannerCleared = 0;
for (let s = 1; s <= PLANNER_SEEDS; s++) {
  const r = bestSurvival(s, CONFIG.MAX_TIME);
  if (r.cleared) plannerCleared++;
  plannerCsv.push(`${s},${r.time.toFixed(2)},${r.cleared ? 1 : 0}`);
}
console.log(`    ${plannerCleared}/${PLANNER_SEEDS} 맵 끝까지 가능`);

fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.writeFileSync(path.join(RESULTS_DIR, 'difficulty_planner.csv'), plannerCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'difficulty_reaction.csv'), reactionCsv.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'difficulty_timing_noise.csv'), noiseCsv.join('\n') + '\n');
