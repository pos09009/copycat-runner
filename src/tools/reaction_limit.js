/**
 * reaction_limit.js — 난이도 설계 검증: "반응 시간이 t초인 완벽한 플레이어"는 몇 초 버티나?
 *
 * 실행: node src/tools/reaction_limit.js
 * 출력: results/reaction_limit.csv
 *
 * 규칙 기반 플레이어가 장애물이 화면에 나타난 뒤 delay초가 지나야 반응하도록 해서,
 *   - delay = 0 이면 모든 맵을 끝까지(120초) 버텨야 한다 → "피할 수 없는 맵"이 없다는 증거
 *   - delay = 0.25초(사람 평균 반응 속도) 이면 30~40초에서 죽어야 한다 → 설계 목표
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame, Action, ObstacleType, CONFIG } = require('../js/game.js');

const RESULTS_DIR = path.join(__dirname, '..', '..', 'results');
const SEEDS = 30;
const DELAYS = [0, 0.15, 0.2, 0.25, 0.3, 0.35];

/** 반응 지연이 있는 규칙 기반 플레이어 */
function makeDelayedPlayer(delay) {
  return game => {
    const o = game.observe();
    const n = o.next;
    if (!n) return Action.NONE;
    const appearedFor = (CONFIG.WORLD_WIDTH - (n.dx + CONFIG.PLAYER_X + CONFIG.PLAYER_W)) / o.speed;
    if (appearedFor < delay) return Action.NONE;            // 아직 인지하지 못함
    const lead = o.speed * 0.12;
    if (n.type === ObstacleType.BAR) return n.dx < lead + 20 ? Action.DUCK : Action.NONE;
    return (n.dx > 0 && n.dx < lead + 10) ? Action.JUMP : Action.NONE;
  };
}

const csv = ['reaction_delay_s,mean_survival_s,min_s,max_s'];
for (const d of DELAYS) {
  const times = [];
  for (let s = 1; s <= SEEDS; s++) {
    const game = new RunnerGame(s);
    const player = makeDelayedPlayer(d);
    while (!game.dead && game.time < CONFIG.MAX_TIME) game.step(player(game));
    times.push(game.time);
  }
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  csv.push(`${d},${mean.toFixed(2)},${Math.min(...times).toFixed(2)},${Math.max(...times).toFixed(2)}`);
  console.log(`반응 ${d.toFixed(2)}초 → 평균 ${mean.toFixed(1)}초 (최소 ${Math.min(...times).toFixed(1)}, 최대 ${Math.max(...times).toFixed(1)})`);
}
fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.writeFileSync(path.join(RESULTS_DIR, 'reaction_limit.csv'), csv.join('\n') + '\n');
