/**
 * eval_config.js — 학습·평가에서 쓰는 맵 시드 구분 (공정한 비교를 위해 한곳에서 관리)
 *
 *   학습 데이터 : 내가 플레이한 맵 (data/*.json)
 *   검증 맵     : 문턱값 τ 고르기에만 사용   → 800001 ~ 800030
 *   테스트 맵   : 최종 성능 비교에만 사용     → 900001 ~ 900100  (학습·튜닝에 한 번도 안 쓴 맵)
 */
const range = (start, n) => Array.from({ length: n }, (_, i) => start + i);

module.exports = {
  VALIDATION_SEEDS: range(800001, 30),
  TEST_SEEDS: range(900001, 100),
  TAU_GRID: [0.02, 0.03, 0.05, 0.08, 0.1, 0.15, 0.2, 0.3],
  VALIDATION_RUN: i => i % 5 === 4,   // 기록 5판 중 1판은 프레임 단위 검증용 (학습에 안 씀)
  MAX_TIME: 120,
};
