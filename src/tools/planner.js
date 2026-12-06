/**
 * planner.js — "이 맵은 완벽하게 플레이하면 끝까지 갈 수 있나?"를 전수 탐색으로 확인
 *
 * 장애물(월드)은 플레이어 행동과 무관하게 시드로만 정해지므로, 월드는 한 번만 진행하고
 * 매 프레임 가능한 플레이어 상태(높이·속도·숙이기 타이머·쿨다운)를 전부 들고 간다 (너비 우선 탐색).
 * 매 프레임 각 상태에서 행동 3가지(가만히·점프·숙이기)를 모두 시도하고, 부딪힌 상태는 버리고,
 * 같은 상태는 하나로 합친다. 살아 있는 상태가 하나라도 남으면 그때까지는 피할 방법이 있다는 뜻이다.
 */
const { RunnerGame, Action } = require('../js/game.js');

const ACTIONS = [Action.NONE, Action.JUMP, Action.DUCK];

/** 상태를 합칠 때 쓰는 키 (부동소수 오차를 없애려고 반올림) */
function stateKey(p) {
  return `${p.y.toFixed(3)}|${p.vy.toFixed(3)}|${p.ducking ? 1 : 0}|${p.duckTimer.toFixed(4)}|${p.duckCooldown.toFixed(4)}`;
}

/**
 * @param {number} seed
 * @param {number} maxTime 탐색할 최대 시간 [s]
 * @param {object} overrides CONFIG 덮어쓰기
 * @returns {{time:number, cleared:boolean, maxStates:number}} 완벽한 플레이로 버틸 수 있는 최대 시간
 */
function bestSurvival(seed, maxTime, overrides = {}) {
  const world = new RunnerGame(seed, overrides);
  let states = [Object.assign({}, world.player)];
  let maxStates = 1;
  while (world.time < maxTime) {
    const next = new Map();
    for (const s of states) {
      for (const a of ACTIONS) {
        world.player = Object.assign({}, s);
        world.stepPlayer(a);
        const key = stateKey(world.player);
        if (!next.has(key)) next.set(key, world.player);
      }
    }
    world.stepWorld();
    states = [];
    for (const p of next.values()) {
      world.player = p;
      if (!world.collides()) states.push(p);
    }
    maxStates = Math.max(maxStates, states.length);
    if (states.length === 0) return { time: world.time, cleared: false, maxStates };
  }
  return { time: world.time, cleared: true, maxStates };
}

module.exports = { bestSurvival };

if (require.main === module) {
  const seeds = Number(process.argv[2]) || 20;
  const t0 = Date.now();
  let cleared = 0;
  for (let s = 1; s <= seeds; s++) {
    const r = bestSurvival(s, 120);
    if (r.cleared) cleared++;
    else console.log(`  seed ${s}: ${r.time.toFixed(2)}초에서 피할 방법 없음`);
  }
  console.log(`완벽한 플레이로 끝까지 갈 수 있는 맵: ${cleared}/${seeds} (${((Date.now() - t0) / 1000).toFixed(1)}초 소요)`);
}
