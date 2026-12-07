/**
 * agents.js — 게임을 직접 플레이하는 AI들 (모두 "상태 → 행동" 함수)
 *
 *   랜덤 AI   : 사람이 키를 누른 빈도와 같은 확률로 아무 때나 누른다 (기준선)
 *   모델 AI   : 학습한 모델(softmax / MLP)의 점프·숙이기 확률이 문턱값 τ를 넘으면 누른다
 *   고스트    : 저장된 내 기록을 그대로 재생한다 (같은 시드에서만)
 */

const AgentDeps = (typeof module !== 'undefined' && module.exports)
  ? { ...require('../game.js'), ...require('../rng.js'), ...require('./features.js') }
  : { Action, SeededRandom, extractFeatures, FEATURE_SETS };

/**
 * @param {number[]} actionProbs [가만히, 점프, 숙이기] 확률 (사람 기록의 프레임 비율)
 * @param {number} seed 랜덤 AI 자신의 난수 시드 (맵 시드와 별개)
 */
function makeRandomAgent(actionProbs, seed = 7) {
  const rng = new AgentDeps.SeededRandom(seed);
  return () => rng.discrete(actionProbs);   // 5강 cdf 샘플링
}

/**
 * 학습된 모델로 플레이하는 AI
 *
 * 모델은 매 프레임 [가만히, 점프, 숙이기] 확률 p를 낸다. 사람은 한 장애물당 한 번만 누르므로
 * 점프·숙이기 확률은 대부분의 프레임에서 작다(가장 큰 곳도 0.2~0.3). 그래서 "가장 큰 확률"을 고르면
 * 영원히 '가만히'만 고른다. 대신 점프·숙이기 확률이 문턱값 τ를 넘는 첫 프레임에 누른다.
 * 지금 할 수 없는 행동(공중에서 점프, 쿨다운 중 숙이기)의 확률은 0으로 친다.
 *
 * @param {object} model predictProba(x)를 가진 모델
 * @param {string} featureSet 'base' 또는 'timing'
 * @param {number} tau 문턱값 (검증용 맵에서 고른다)
 */
function makeModelAgent(model, featureSet = 'base', tau = 0.1) {
  const featurize = AgentDeps.FEATURE_SETS[featureSet];
  const agent = game => {
    const obs = game.observe();
    const p = model.predictProba(featurize(obs));
    const pJump = obs.onGround ? p[1] : 0;
    const pDuck = obs.canDuck ? p[2] : 0;
    agent.last = { pJump, pDuck };   // 화면에 "AI가 지금 얼마나 누르고 싶은지" 보여주기용
    if (Math.max(pJump, pDuck) < tau) return AgentDeps.Action.NONE;
    return pJump >= pDuck ? AgentDeps.Action.JUMP : AgentDeps.Action.DUCK;
  };
  agent.tau = tau;
  agent.last = { pJump: 0, pDuck: 0 };
  return agent;
}

/** 저장된 판의 입력을 그대로 재생 (그 판과 같은 시드의 게임에서만 의미가 있음) */
function makeGhostAgent(run) {
  let i = 0;
  return () => (i < run.actions.length ? run.actions.charCodeAt(i++) - 48 : AgentDeps.Action.NONE);
}

/**
 * agent로 한 판 플레이하고 생존 시간을 돌려준다.
 * @param {function} agent (game) => action
 * @param {number} seed 맵 시드
 * @param {number} maxTime 최대 시간 [s]
 */
function playOnce(RunnerGameClass, agent, seed, maxTime = 120, overrides = {}) {
  const game = new RunnerGameClass(seed, overrides);
  while (!game.dead && game.time < maxTime) game.step(agent(game));
  return game;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeRandomAgent, makeModelAgent, makeGhostAgent, playOnce };
}
