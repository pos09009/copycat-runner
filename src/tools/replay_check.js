/**
 * replay_check.js — 저장한 플레이 기록이 똑같이 재생되는지 검증 (재현성)
 *
 * 실행: node src/tools/replay_check.js [기록 JSON 경로 ...]   (생략하면 data/ 안의 모든 .json)
 *
 * 게임에서 내보낸 기록을 시드와 입력만으로 처음부터 다시 진행해서
 * 죽은 시각(생존 시간)과 프레임 수가 저장된 값과 정확히 같은지 확인한다.
 * 모두 같으면 "기록 = 판 전체"라는 뜻이라, 이 기록으로 학습 데이터·고스트를 만들 수 있다.
 */
const fs = require('fs');
const path = require('path');
const { RULES_VERSION } = require('../js/game.js');
const { replayRun } = require('../js/recorder.js');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const files = process.argv.length > 2
  ? process.argv.slice(2)
  : fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json')).map(f => path.join(DATA_DIR, f));

let total = 0, matched = 0, skipped = 0;
for (const file of files) {
  const { runs = [] } = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const run of runs) {
    if (run.rulesVersion !== RULES_VERSION) { skipped++; continue; }
    total++;
    const game = replayRun(run);
    const ok = game.dead && game.frame === run.frames && Math.abs(game.time - run.survival) < 1e-3;
    if (ok) matched++;
    else console.log(`  불일치: ${path.basename(file)} seed ${run.seed} 저장 ${run.survival}s/${run.frames}f, 재생 ${game.time.toFixed(4)}s/${game.frame}f (죽음 ${game.dead})`);
  }
}
console.log(`재생 결과 일치: ${matched}/${total}판` + (skipped ? ` (다른 규칙 버전 ${skipped}판 제외)` : ''));
process.exitCode = matched === total ? 0 : 1;
