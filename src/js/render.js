/**
 * render.js — 게임 한 판을 캔버스의 지정한 영역(box)에 그린다
 *
 * 직접 플레이 화면(큰 화면 1개)과 AI 대결 화면(작은 화면 여러 개)이 같은 함수를 쓴다.
 * box = { x, y, w, h, scale }: 캔버스 위 영역과 확대 비율. 땅은 영역 아래쪽에 그린다.
 */

// 색은 CSS 변수에서 읽어 다크 모드와 맞춘다
const themeColor = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function drawRunner(ctx, game, box, playerColor) {
  const s = box.scale;
  const groundY = box.y + box.h - box.groundOffset * s;

  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();

  ctx.fillStyle = themeColor('--canvas-bg');
  ctx.fillRect(box.x, box.y, box.w, box.h);

  ctx.strokeStyle = themeColor('--ground');
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(box.x, groundY);
  ctx.lineTo(box.x + box.w, groundY);
  ctx.stroke();

  for (const o of game.obstacles) {
    ctx.fillStyle = o.type === ObstacleType.BAR ? themeColor('--bar') : themeColor('--cactus');
    ctx.fillRect(box.x + o.x * s, groundY - (o.bottom + o.h) * s, o.w * s, o.h * s);
  }

  const h = game.playerHeight();
  ctx.fillStyle = playerColor;
  ctx.fillRect(box.x + CONFIG.PLAYER_X * s, groundY - (game.player.y + h) * s, CONFIG.PLAYER_W * s, h * s);
  ctx.restore();
}
