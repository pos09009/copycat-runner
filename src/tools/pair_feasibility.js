/**
 * pair_feasibility.js — 장애물 두 개 조합별로 "간격이 얼마나 되어야 피할 수 있나" 측정
 *
 * 실행: node src/tools/pair_feasibility.js
 * 출력: results/pair_feasibility.csv
 *
 * 가장 큰 크기의 장애물 두 개를 시간 간격 gap으로 놓고(속도 450px/s 고정),
 * 첫 장애물 입력 시점(닿기 l1초 전)과 둘째 장애물 입력 시점(닿기 l2초 전)을 0.01초 단위로 전부 시도해
 * 살아남는 (l1, l2) 조합 수를 센다. 이 수가 클수록 타이밍 여유가 많다(사람이 성공하기 쉽다).
 * game.js의 PAIR_MIN_GAP은 이 수가 최대의 약 1/3 이상이 되는 간격으로 정했다.
 * (간격이 아주 짧으면 점프 한 번에 둘 다 넘을 수 있어 0이 아닌 값이 나오지만, 그 뒤 "죽음 구간"이 있다.)
 */
const fs = require('fs');
const path = require('path');
const { RunnerGame, Action, OBSTACLE_NAMES } = require('../js/game.js');

const RESULTS_DIR = path.join(__dirname, '..', '..', 'results');
const SPEED = 450;
const SHAPES = [                       // 각 종류의 가장 큰 크기 (game.js CONFIG의 최대값)
  { w: 32, h: 56, bottom: 0 },         // 선인장
  { w: 80, h: 48, bottom: 0 },         // 넓은 선인장
  { w: 56, h: 168, bottom: 32 },       // 천장 기둥
];
const actionFor = type => (type === 2 ? Action.DUCK : Action.JUMP);

function survives(a, b, gap, lead1, lead2) {
  const g = new RunnerGame(1, { SPEED, SPEED_ACCEL: 0, MAX_SPEED: SPEED });
  g.nextSpawnTime = Infinity;          // 자동 생성 끄기
  const contactX = g.config.PLAYER_X + g.config.PLAYER_W;
  const o1 = { type: a, x: 400, ...SHAPES[a] };
  const o2 = { type: b, x: 400 + gap * SPEED, ...SHAPES[b] };
  g.obstacles.push(o1, o2);
  let pressed1 = false, pressed2 = false;
  while (!g.dead && g.obstacles.length && g.time < 4) {
    let action = Action.NONE;
    if (!pressed1 && (o1.x - contactX) / SPEED <= lead1) { pressed1 = true; action = actionFor(a); }
    else if (pressed1 && !pressed2 && (o2.x - contactX) / SPEED <= lead2) { pressed2 = true; action = actionFor(b); }
    g.step(action);
  }
  return !g.dead;
}

function successCount(a, b, gap) {
  let n = 0;
  for (let l1 = 0; l1 <= 0.6; l1 += 0.01)
    for (let l2 = -0.05; l2 <= 0.6; l2 += 0.01)
      if (survives(a, b, gap, l1, l2)) n++;
  return n;
}

const pairs = [];
for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) pairs.push([a, b]);
const header = ['gap_s', ...pairs.map(([a, b]) => `${OBSTACLE_NAMES[a]}_to_${OBSTACLE_NAMES[b]}`)];
const csv = [header.join(',')];
console.log(header.join('\t'));
for (let gap = 0.1; gap <= 0.801; gap += 0.05) {
  const row = [gap.toFixed(2), ...pairs.map(([a, b]) => successCount(a, b, gap))];
  csv.push(row.join(','));
  console.log(row.join('\t'));
}
fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.writeFileSync(path.join(RESULTS_DIR, 'pair_feasibility.csv'), csv.join('\n') + '\n');
