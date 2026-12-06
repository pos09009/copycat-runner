/**
 * expert_player.js — 규칙 기반 "모범 플레이어" (난이도 검증·분포 검증 스크립트에서 공용)
 */
const { SeededRandom } = require('../js/rng.js');
const { Action, ObstacleType } = require('../js/game.js');

// 모범 플레이어는 "성공하는 타이밍 구간"의 가운데에서 누른다 (단일 장애물 실험으로 구한 구간)
//   선인장: 닿기 0.10~0.34초 전 → 0.20초 전 점프 / 넓은 선인장: 0.10~0.20초 전 → 0.15초 전
//   천장 기둥: 닿기 0.02~0.20초 전 → 기둥이 다 지나가는 시점이 숙이기 끝나기 0.08초 전이 되도록
const JUMP_LEAD_S = { [ObstacleType.CACTUS]: 0.20, [ObstacleType.WIDE]: 0.15 };
const DUCK_MARGIN_S = 0.08;

/**
 * 모범 플레이어 생성기
 * @param {number} delay     반응 지연 [s]
 * @param {number} sigma     타이밍 오차 표준편차 [s]
 * @param {number} noiseSeed 타이밍 오차 난수 시드
 */
function makePlayer(delay, sigma, noiseSeed) {
  const noise = new SeededRandom(noiseSeed);
  const offsets = new WeakMap();   // 장애물마다 오차 한 번만 뽑기
  return game => {
    const c = game.config;
    const o = game.observe();
    const n = game.obstacles
      .filter(x => x.x + x.w > c.PLAYER_X)
      .sort((a, b) => a.x - b.x)[0];
    if (!n) return Action.NONE;
    const v = o.speed;
    const appearedFor = (c.WORLD_WIDTH - n.x) / v;
    if (appearedFor < delay) return Action.NONE;
    if (!offsets.has(n)) offsets.set(n, sigma > 0 ? noise.gaussian(0, sigma) : 0);
    // 오차 e초만큼 일찍(+) 또는 늦게(-) 누른다 = 장애물이 e·v 만큼 가깝다고 착각
    const dx = n.x - (c.PLAYER_X + c.PLAYER_W) - offsets.get(n) * v;
    if (n.type === ObstacleType.BAR) {
      const passTime = (dx + c.PLAYER_W + n.w) / v;
      return (o.canDuck && passTime <= c.DUCK_DURATION - DUCK_MARGIN_S) ? Action.DUCK : Action.NONE;
    }
    return (o.onGround && dx > 0 && dx < v * JUMP_LEAD_S[n.type]) ? Action.JUMP : Action.NONE;
  };
}

module.exports = { makePlayer };
