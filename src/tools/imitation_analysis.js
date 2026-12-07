/**
 * imitation_analysis.js — AI가 "나를 얼마나 닮았나" 분석
 *
 * 실행: node src/tools/imitation_analysis.js   (먼저 ./build/train → choose_tau.js 실행)
 * 출력: results/press_timing.csv      누를 때 장애물까지 남은 시간(tti) 분포: 나 vs 각 AI
 *       results/press_timing_summary.csv  평균·표준편차
 *       results/death_causes.csv      무엇에 부딪혀 죽었나 (종류별 비율)
 *
 * 생존 시간만 보면 "잘하는 AI"인지는 알아도 "나를 닮은 AI"인지는 모른다.
 * 그래서 점프·숙이기를 누른 순간 장애물까지 남은 시간의 분포를 나와 비교한다.
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame, RULES_VERSION, ObstacleType, OBSTACLE_NAMES, Action } = require('../js/game.js');
const { replayRun } = require('../js/recorder.js');
const { makeModelAgent } = require('../js/ml/agents.js');
const { SoftmaxRegression } = require('../js/ml/softmax.js');
const { MLP } = require('../js/ml/mlp.js');
const { TRAINED_MODELS } = require('../js/ml/trained_models.js');
const EVAL = require('./eval_config.js');

const ROOT = path.join(__dirname, '..', '..');
const RESULTS_DIR = path.join(ROOT, 'results');
const DATA_DIR = path.join(ROOT, 'data');
const MODEL_CLASSES = { softmax: SoftmaxRegression, mlp: MLP };
const BIN = 0.025;

const runs = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'))
  .flatMap(f => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')).runs || [])
  .filter(r => r.rulesVersion === RULES_VERSION);

/** 실제로 효과가 있었던 누름만 센다 (땅에서 점프, 숙일 수 있을 때 숙이기) */
function recordPress(game, action, out) {
  const o = game.observe();
  if (!o.next) return;
  const tti = o.next.dx / o.speed;
  if (action === Action.JUMP && o.onGround && o.next.type !== ObstacleType.BAR) out.jump.push(tti);
  if (action === Action.DUCK && o.canDuck && o.next.type === ObstacleType.BAR) out.duck.push(tti);
}

function deathCause(game) {
  const c = game.config;
  const hit = game.obstacles.find(o => o.x < c.PLAYER_X + c.PLAYER_W && o.x + o.w > c.PLAYER_X);
  return hit ? hit.type : -1;
}

const players = {};
// 나: 기록 재생
players.me = { jump: [], duck: [], deaths: [0, 0, 0] };
for (const run of runs) {
  const g = replayRun(run, (game, action) => recordPress(game, action, players.me));
  const t = deathCause(g);
  if (t >= 0) players.me.deaths[t]++;
}
// AI: 테스트 맵에서 플레이
for (const [name, entry] of Object.entries(TRAINED_MODELS)) {
  const model = MODEL_CLASSES[entry.model.type].fromJSON(entry.model);
  const out = { jump: [], duck: [], deaths: [0, 0, 0] };
  for (const seed of EVAL.TEST_SEEDS) {
    const agent = makeModelAgent(model, entry.featureSet, entry.tau);
    const game = new RunnerGame(seed);
    while (!game.dead && game.time < EVAL.MAX_TIME) {
      const a = agent(game);
      recordPress(game, a, out);
      game.step(a);
    }
    if (game.dead) { const t = deathCause(game); if (t >= 0) out.deaths[t]++; }
  }
  players[name] = out;
}

const meanSd = xs => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return [m, Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length)];
};
const names = Object.keys(players);
const summary = ['player,jump_n,jump_tti_mean_s,jump_tti_sd_s,duck_n,duck_tti_mean_s,duck_tti_sd_s,jump_mean_diff_vs_me_s'];
const [meJump] = meanSd(players.me.jump);
for (const n of names) {
  const [jm, js] = meanSd(players[n].jump), [dm, ds] = meanSd(players[n].duck);
  summary.push(`${n},${players[n].jump.length},${jm.toFixed(4)},${js.toFixed(4)},${players[n].duck.length},${dm.toFixed(4)},${ds.toFixed(4)},${(jm - meJump).toFixed(4)}`);
  console.log(`${n.padEnd(15)} 점프 시점 ${jm.toFixed(3)}±${js.toFixed(3)}초 전 (${players[n].jump.length}회), 숙이기 ${dm.toFixed(3)}±${ds.toFixed(3)}초 전 (${players[n].duck.length}회)`);
}

// 히스토그램 (비율): 0 ~ 0.5초
const hist = ['kind,bin_start_s,' + names.join(',')];
for (const kind of ['jump', 'duck']) {
  for (let b = 0; b < 0.5 - 1e-9; b += BIN) {
    hist.push(`${kind},${b.toFixed(3)},` + names.map(n => {
      const xs = players[n][kind];
      return (xs.filter(t => t >= b && t < b + BIN).length / Math.max(1, xs.length)).toFixed(4);
    }).join(','));
  }
}

const deaths = ['player,' + OBSTACLE_NAMES.map(o => `${o}_ratio`).join(',') + ',deaths'];
for (const n of names) {
  const d = players[n].deaths, total = d.reduce((a, b) => a + b, 0);
  deaths.push(`${n},${d.map(x => (x / Math.max(1, total)).toFixed(3)).join(',')},${total}`);
  console.log(`${n.padEnd(15)} 죽은 원인 ` + OBSTACLE_NAMES.map((o, i) => `${o} ${(100 * d[i] / Math.max(1, total)).toFixed(0)}%`).join(', '));
}

fs.writeFileSync(path.join(RESULTS_DIR, 'press_timing.csv'), hist.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'press_timing_summary.csv'), summary.join('\n') + '\n');
fs.writeFileSync(path.join(RESULTS_DIR, 'death_causes.csv'), deaths.join('\n') + '\n');
