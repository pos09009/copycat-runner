/**
 * game.js — 러너 게임 시뮬레이션 (화면 그리기와 분리된 순수 로직)
 *
 * 핵심 설계: "결정적(deterministic) 시뮬레이션"
 *   - 고정 시간 간격 DT로만 진행하고, 난수는 SeededRandom만 사용한다.
 *   - 그래서 (시드, 매 프레임 행동 목록)이 같으면 결과가 100% 똑같다.
 *   - 덕분에 사람·랜덤 AI·로지스틱 AI·MLP AI를 "같은 맵"에서 공정하게 비교할 수 있고,
 *     화면 없이(Node.js) 수백 판을 빠르게 돌리는 몬테카를로 평가도 가능하다.
 *
 * 좌표계: x는 오른쪽(+), y는 "땅에서부터의 높이"(위쪽 +). 그리기는 main.js가 담당.
 */

const SeededRandomRef =
  (typeof module !== 'undefined' && module.exports) ? require('./rng.js').SeededRandom : SeededRandom;

/** 행동(AI 출력 클래스와 동일): 0=가만히, 1=점프, 2=숙이기 */
const Action = Object.freeze({ NONE: 0, JUMP: 1, DUCK: 2 });
const ACTION_NAMES = ['none', 'jump', 'duck'];

/** 장애물 종류. pdf 순서와 같아야 한다. */
const ObstacleType = Object.freeze({ CACTUS: 0, WIDE: 1, BAR: 2 });
const OBSTACLE_NAMES = ['cactus', 'wide', 'bar'];

/**
 * 게임 규칙 버전. 규칙(CONFIG)을 바꾸면 올린다.
 * 저장된 플레이 기록은 같은 버전에서만 똑같이 재생되므로, 학습 데이터에 함께 기록한다.
 */
const RULES_VERSION = 4;

/** 게임 상수 (매직넘버를 한곳에 모음) */
const CONFIG = Object.freeze({
  DT: 1 / 60,               // 시뮬레이션 1스텝 = 1/60초
  WORLD_WIDTH: 800,         // 장애물이 나타나는 오른쪽 끝 x [px]
  SPEED: 360,               // 시작 속도 [px/s]
  SPEED_ACCEL: 1.5,         // 아주 천천히 빨라짐 [px/s²] → 60초에 450px/s
  MAX_SPEED: 450,           // 속도는 낮게 묶어 둔다: 장애물이 화면에 1.6초 이상 보여서
                            // 반응 속도보다 "점프·숙이기 조합을 정확히 넣는 컨트롤"이 중요해짐
  GRAVITY: 2400,            // 중력 가속도 [px/s²]
  JUMP_VELOCITY: 750,       // 점프 초속도 [px/s] → 체공 약 0.63초, 최고 높이 약 117px
  FAST_FALL_GRAVITY: 5400,  // 공중에서 숙이면 빨리 떨어짐
  PLAYER_X: 80,
  PLAYER_W: 40,
  PLAYER_STAND_H: 50,
  PLAYER_DUCK_H: 26,
  DUCK_DURATION: 0.45,      // ↓ 한 번 누르면 이 시간만 숙이고 자동으로 일어남 [s]
  DUCK_COOLDOWN: 0.25,      // 일어난 뒤 다시 숙일 수 있을 때까지 [s] → 계속 숙이기(무적) 방지

  // ── 5강: 장애물 생성 확률 모델 ──
  // 간격 = 최소간격(앞·뒤 종류 조합별) + Exp(α(t)),  α(t) = min(α_max, α0 + k·t)  (시간에 따라 빈도가 커지는 포아송 과정)
  SPAWN_RATE: 0.6,          // α0: 시작 빈도 [회/s] → 평균 간격 최소간격 + 1.67초
  SPAWN_RATE_GROWTH: 0.3,   // k: 1초마다 α가 늘어나는 양 [회/s²] (플레이 테스트 후 0.06→0.3으로 5배)
  MAX_SPAWN_RATE: 10.0,     // α_max: 약 31초에 도달 → 평균 간격 최소간격 + 0.1초
  // 최소 간격 [s]: "앞 장애물 → 다음 장애물" 조합마다 다르게 둔다 (행: 앞, 열: 다음, 순서 C·W·B).
  // 값은 tools/pair_feasibility.js로 구했다: 가장 큰 크기의 두 장애물을 그 간격으로 놓았을 때
  // 성공하는 (첫 입력, 둘째 입력) 타이밍 조합이 충분히 많아지는(최대의 약 1/3) 간격.
  // 예) 기둥 → 기둥은 숙이기 0.45초 + 쿨다운 0.25초 때문에 0.65초가 필요하고,
  //     선인장 → 기둥은 점프 중 ↓(빠른 착지)로 이어 붙일 수 있어 0.35초면 된다.
  PAIR_MIN_GAP: [
    [0.50, 0.50, 0.35],     // 선인장 → (선인장, 넓은 선인장, 기둥)
    [0.60, 0.60, 0.35],     // 넓은 선인장 → ...
    [0.35, 0.35, 0.65],     // 기둥 → ...
  ],
  TYPE_PDF: [0.5, 0.3, 0.2],// 선인장 : 넓은 선인장 : 천장 기둥 (cdf 샘플링)

  // 가우시안 크기 흔들림 [평균, 표준편차, 최소, 최대] (px)
  CACTUS_W: [24, 3, 16, 32],
  CACTUS_H: [42, 6, 30, 56],
  WIDE_W: [62, 8, 45, 80],
  WIDE_H: [36, 5, 26, 48],
  // 천장 기둥: 위에서 내려온 기둥. 아래 끝이 32px라서 서 있으면(50) 부딪히고 숙이면(26) 통과.
  // 위 끝이 점프 최고점(약 117px)보다 높아서 점프로는 절대 넘을 수 없다 → 반드시 숙이기.
  BAR_W: [40, 6, 28, 56],
  BAR_BOTTOM: 32,
  BAR_TOP: 200,

  MAX_TIME: 120,            // 자동 평가 시 한 판 최대 시간 [s]
});

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

class RunnerGame {
  /**
   * @param {number} seed  맵을 결정하는 시드
   * @param {object} overrides  CONFIG 일부를 바꿀 때 (예: { SPAWN_RATE: 1.5 })
   */
  constructor(seed = 1, overrides = {}) {
    this.config = Object.assign({}, CONFIG, overrides);
    this.rng = new SeededRandomRef(seed);
    this.seedValue = seed;
    this.reset();
  }

  reset(seed = this.seedValue) {
    this.seedValue = seed;
    this.rng.seed(seed);
    this.time = 0;            // 경과 시간 [s] = 생존 점수
    this.speed = this.config.SPEED;
    this.frame = 0;
    this.dead = false;
    this.obstacles = [];
    this.spawnLog = [];       // 분포 검증용: {time, gap, type}
    this.player = { y: 0, vy: 0, ducking: false, duckTimer: 0, duckCooldown: 0 };
    this.nextSpawnTime = 0.5; // 시작 직후 잠깐 여유
    this.nextType = this.rng.discrete(this.config.TYPE_PDF);  // 다음에 나올 장애물 종류 (미리 뽑음)
  }

  /** 현재 플레이어 높이 (숙이면 낮아짐) */
  playerHeight() {
    return this.player.ducking ? this.config.PLAYER_DUCK_H : this.config.PLAYER_STAND_H;
  }

  onGround() {
    return this.player.y <= 0;
  }

  /** 현재 시각의 장애물 빈도 α(t) = min(α_max, α0 + k·t) */
  spawnRateAt(t) {
    const c = this.config;
    return Math.min(c.MAX_SPAWN_RATE, c.SPAWN_RATE + c.SPAWN_RATE_GROWTH * t);
  }

  /** 앞 장애물 종류 → 다음 장애물 종류 조합의 최소 간격 [s] */
  minGap(prevType, nextType) {
    return this.config.PAIR_MIN_GAP[prevType][nextType];
  }

  /** 다음 장애물까지의 시간 간격: 최소간격(조합별) + Exp(α(t))  (지수분포 = 도착 간격) */
  sampleGap(minGap) {
    return minGap + this.rng.exponential(this.spawnRateAt(this.time));
  }

  /**
   * 장애물 하나를 만든다. 종류는 미리 cdf 샘플링해 둔 nextType, 크기는 가우시안.
   * 다음 종류도 여기서 미리 뽑아야 두 종류 조합에 맞는 최소 간격을 정할 수 있다.
   */
  spawnObstacle() {
    const c = this.config;
    const type = this.nextType;
    this.nextType = this.rng.discrete(c.TYPE_PDF);
    const g = ([mean, std, lo, hi]) => clamp(this.rng.gaussian(mean, std), lo, hi);
    let w, h, bottom = 0;
    if (type === ObstacleType.CACTUS) {
      w = g(c.CACTUS_W); h = g(c.CACTUS_H);
    } else if (type === ObstacleType.WIDE) {
      w = g(c.WIDE_W); h = g(c.WIDE_H);
    } else {
      w = g(c.BAR_W); bottom = c.BAR_BOTTOM; h = c.BAR_TOP - c.BAR_BOTTOM;
    }
    this.obstacles.push({ type, x: c.WORLD_WIDTH, w, h, bottom });
    return type;
  }

  /**
   * 시뮬레이션을 DT만큼 진행한다.
   * @param {number} action Action.NONE / JUMP / DUCK
   * @returns {boolean} 이번 스텝에서 죽었는지
   */
  step(action) {
    if (this.dead) return true;
    this.stepPlayer(action);
    this.stepWorld();
    // 5) 충돌 판정 (축 정렬 사각형 겹침)
    if (this.collides()) this.dead = true;
    return this.dead;
  }

  /** 1)~2) 플레이어 조작과 물리. 장애물(월드)과는 독립이라 탐색기(planner.js)에서도 따로 쓴다. */
  stepPlayer(action) {
    const c = this.config;
    const p = this.player;
    const dt = c.DT;

    // 1) 플레이어 조작
    //    JUMP: 땅에 있을 때만. 숙이던 중이면 숙이기를 끝내고 점프.
    //    DUCK: "누른 순간" 한 번 → DUCK_DURATION 동안만 숙이고 자동으로 일어남.
    //          일어난 뒤 DUCK_COOLDOWN 동안은 다시 숙일 수 없음 (계속 숙여서 피하기 방지).
    if (p.duckCooldown > 0) p.duckCooldown = Math.max(0, p.duckCooldown - dt);
    if (action === Action.JUMP && this.onGround()) {
      p.vy = c.JUMP_VELOCITY;
      if (p.ducking) this.endDuck();
    } else if (action === Action.DUCK && !p.ducking && p.duckCooldown === 0) {
      p.ducking = true;
      p.duckTimer = c.DUCK_DURATION;
    }
    if (p.ducking) {
      p.duckTimer -= dt;
      if (p.duckTimer <= 0) this.endDuck();
    }

    // 2) 물리: 중력 → 속도 → 위치 (오일러 적분)
    const g = (p.ducking && !this.onGround()) ? c.FAST_FALL_GRAVITY : c.GRAVITY;
    p.vy -= g * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) { p.y = 0; p.vy = 0; }
  }

  /** 3)~4) 장애물 이동과 생성. 플레이어 행동과 무관하게 시드만으로 정해진다. */
  stepWorld() {
    const c = this.config;
    const dt = c.DT;

    // 3) 장애물 이동 및 화면 밖으로 나간 것 제거
    this.speed = Math.min(c.MAX_SPEED, c.SPEED + c.SPEED_ACCEL * this.time);
    for (const o of this.obstacles) o.x -= this.speed * dt;
    this.obstacles = this.obstacles.filter(o => o.x + o.w > 0);

    // 4) 새 장애물 생성 (확률 모델)
    this.time += dt;
    this.frame += 1;
    if (this.time >= this.nextSpawnTime) {
      const type = this.spawnObstacle();
      const minGap = this.minGap(type, this.nextType);
      const gap = this.sampleGap(minGap);
      this.spawnLog.push({ time: this.time, gap, minGap, type, rate: this.spawnRateAt(this.time) });
      this.nextSpawnTime = this.time + gap;
    }
  }

  endDuck() {
    this.player.ducking = false;
    this.player.duckTimer = 0;
    this.player.duckCooldown = this.config.DUCK_COOLDOWN;
  }

  /** 지금 ↓를 누르면 숙일 수 있는지 */
  canDuck() {
    return !this.player.ducking && this.player.duckCooldown === 0;
  }

  collides() {
    const c = this.config;
    const px0 = c.PLAYER_X, px1 = c.PLAYER_X + c.PLAYER_W;
    const py0 = this.player.y, py1 = this.player.y + this.playerHeight();
    return this.obstacles.some(o =>
      px0 < o.x + o.w && px1 > o.x && py0 < o.bottom + o.h && py1 > o.bottom);
  }

  /**
   * AI 입력으로 쓸 관측값. 플레이어보다 앞에 있는 가장 가까운 장애물 2개 정보.
   * (특징 정규화는 ML 모듈에서 한다)
   */
  observe() {
    const c = this.config;
    const ahead = this.obstacles
      .filter(o => o.x + o.w > c.PLAYER_X)
      .sort((a, b) => a.x - b.x);
    const describe = o => o ? {
      dx: o.x - (c.PLAYER_X + c.PLAYER_W),  // 장애물 앞면까지 거리 [px]
      type: o.type, w: o.w, h: o.h, bottom: o.bottom,
    } : null;
    return {
      playerY: this.player.y,
      playerVy: this.player.vy,
      onGround: this.onGround(),
      ducking: this.player.ducking,
      duckTimer: this.player.duckTimer,
      canDuck: this.canDuck(),
      speed: this.speed,
      spawnRate: this.spawnRateAt(this.time),
      next: describe(ahead[0]),
      next2: describe(ahead[1]),
    };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { RunnerGame, Action, ACTION_NAMES, ObstacleType, OBSTACLE_NAMES, CONFIG, RULES_VERSION };
}
