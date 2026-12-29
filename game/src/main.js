// House Curling -- an original top-down curling game.
// You throw the red stones, the computer throws yellow. Four ends,
// six stones per side per end, hammer to the team that did not score.
// Aim with the mouse, set curl with Q/E, hold and release SPACE (or
// the mouse button) for power, then sweep with S to carry the stone.

import {
  SHEET,
  STONE_R,
  FRICTION,
  createStone,
  stepStones,
  applyBoundaries,
  anyMoving,
  isMoving,
  speedOf,
  predictPath,
} from './physics.js';
import { scoreEnd, nextHammer, otherTeam, distanceToButton } from './scoring.js';
import { SoundKit } from './audio.js';

const W = 1280;
const H = 800;
const ENDS = 4;
const STONES_PER_END = 6;
const MIN_SPEED = 300;
const MAX_SPEED = 690;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundKit();

const TEAM = {
  red: { name: 'RED', main: '#d7263d', dark: '#8f1224', light: '#ff7a8a' },
  yellow: { name: 'YELLOW', main: '#f4b400', dark: '#9a6f00', light: '#ffd75e' },
};

const game = {
  screen: 'title', // title | play | endBanner | final
  phase: 'aim', // aim | charge | slide | aiWait
  end: 1,
  hammer: 'red',
  score: { red: 0, yellow: 0 },
  endScores: [],
  stones: [],
  thrown: { red: 0, yellow: 0 },
  turnTeam: 'yellow',
  aimAngle: 0,
  curlDir: 1,
  power: 0,
  powerDir: 1,
  sweeping: false,
  aiSweeps: false,
  aiTimer: 0,
  banner: null,
  countingIds: new Set(),
  message: '',
  trail: [],
  shot: null,
  time: 0,
};

const keys = new Set();
const mouse = { x: SHEET.centerX, y: 300, down: false, lastMoveAt: 0, speed: 0 };

// Seeded pebble speckle so the ice looks the same on every load.
const pebbles = [];
{
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 900; i++) {
    pebbles.push({
      x: SHEET.left + rand() * (SHEET.right - SHEET.left),
      y: SHEET.top + rand() * (SHEET.bottom - SHEET.top),
      r: 0.8 + rand() * 1.7,
      a: 0.05 + rand() * 0.13,
    });
  }
}

function resetMatch() {
  game.end = 1;
  game.hammer = 'yellow'; // you throw first; yellow holds the last stone
  game.score = { red: 0, yellow: 0 };
  game.endScores = [];
  startEnd();
}

function startEnd() {
  game.stones = [];
  game.thrown = { red: 0, yellow: 0 };
  game.countingIds = new Set();
  game.trail = [];
  game.turnTeam = otherTeam(game.hammer);
  game.screen = 'play';
  beginTurn();
}

function beginTurn() {
  game.power = 0;
  game.powerDir = 1;
  game.sweeping = false;
  game.aiSweeps = false;
  if (game.turnTeam === 'red') {
    game.phase = 'aim';
    game.message = 'Your stone: aim, then hold SPACE for power.';
  } else {
    game.phase = 'aiWait';
    game.aiTimer = 1.15;
    game.message = 'Yellow is lining up its shot...';
  }
}

function throwStone(team, angle, speed, curl) {
  const stone = createStone(team, SHEET.centerX, SHEET.hackY);
  stone.vx = Math.sin(angle) * speed;
  stone.vy = -Math.cos(angle) * speed;
  stone.curl = curl;
  stone.thrown = true;
  stone.spin = curl * 0.4;
  game.stones.push(stone);
  game.thrown[team]++;
  game.phase = 'slide';
  game.message =
    team === 'red'
      ? 'Sweep! Hold S or the mouse button to carry it further.'
      : 'Yellow stone away...';
  return stone;
}

function playerThrow() {
  const speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * game.power;
  throwStone('red', game.aimAngle, speed, game.curlDir);
}

// The computer draws to the button or takes out your best stone,
// with a human-sized aiming error either way.
function aiThrow() {
  const reds = game.stones
    .filter((s) => s.team === 'red' && !s.out)
    .sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const bestRed = reds[0];
  const yellows = game.stones.filter((s) => s.team === 'yellow' && !s.out);
  const yellowBest = yellows.length
    ? Math.min(...yellows.map(distanceToButton))
    : Infinity;
  let targetX = SHEET.houseX + (Math.random() * 70 - 35);
  let targetY = SHEET.houseY + (Math.random() * 60 - 20);
  let weight = 1.0;
  if (
    bestRed &&
    distanceToButton(bestRed) < SHEET.houseR &&
    distanceToButton(bestRed) < yellowBest &&
    Math.random() < 0.72
  ) {
    targetX = bestRed.x;
    targetY = bestRed.y;
    weight = 1.28; // takeout weight
  }
  const dx = targetX - SHEET.centerX;
  const dy = SHEET.hackY - targetY;
  const dist = Math.hypot(dx, dy);
  const angle = Math.atan2(dx, dy) + (Math.random() - 0.5) * 0.035;
  const speed =
    Math.sqrt(2 * FRICTION * dist) * weight * (0.96 + Math.random() * 0.08);
  const curl = targetX >= SHEET.centerX ? 1 : -1;
  game.aiSweeps = Math.random() < 0.6;
  throwStone('yellow', angle, Math.min(MAX_SPEED, speed), curl);
}

function finishSlide() {
  for (const stone of game.stones) {
    applyBoundaries(stone);
    stone.thrown = false;
    stone.curl = 0;
  }
  game.sweeping = false;
  sound.setHiss(0);
  const totalThrown = game.thrown.red + game.thrown.yellow;
  if (totalThrown >= STONES_PER_END * 2) {
    finishEnd();
    return;
  }
  game.turnTeam = otherTeam(game.turnTeam);
  beginTurn();
}

function finishEnd() {
  const result = scoreEnd(game.stones);
  game.countingIds = new Set(result.counting.map((s) => s.id));
  if (result.team) game.score[result.team] += result.points;
  game.endScores.push(result);
  const next = nextHammer(game.hammer, result.team);
  game.banner = {
    title: result.team
      ? `${TEAM[result.team].name} SCORES ${result.points}`
      : 'BLANK END',
    sub:
      game.end >= ENDS
        ? 'That was the last end.'
        : result.team
          ? `${TEAM[next].name} takes the hammer into end ${game.end + 1}.`
          : `${TEAM[game.hammer].name} keeps the hammer.`,
    timer: 4.2,
  };
  game.hammer = next;
  game.screen = 'endBanner';
  sound.chime(result.team === 'red');
}

function advanceAfterBanner() {
  if (game.end >= ENDS) {
    game.screen = 'final';
    game.message = '';
  } else {
    game.end++;
    startEnd();
  }
}

function update(dt) {
  game.time += dt;
  if (game.shot) return; // deterministic screenshot scenes stay frozen

  if (game.screen === 'endBanner') {
    game.banner.timer -= dt;
    if (game.banner.timer <= 0) advanceAfterBanner();
    return;
  }
  if (game.screen !== 'play') return;

  if (game.phase === 'aim' && game.turnTeam === 'red') {
    if (keys.has('arrowleft')) game.aimAngle -= dt * 0.35;
    if (keys.has('arrowright')) game.aimAngle += dt * 0.35;
    game.aimAngle = clamp(game.aimAngle, -0.36, 0.36);
  }
  if (game.phase === 'charge') {
    game.power += game.powerDir * dt * 0.85;
    if (game.power >= 1) {
      game.power = 1;
      game.powerDir = -1;
    }
    if (game.power <= 0) {
      game.power = 0;
      game.powerDir = 1;
    }
  }
  if (game.phase === 'aiWait') {
    game.aiTimer -= dt;
    if (game.aiTimer <= 0) aiThrow();
  }
  if (game.phase === 'slide') {
    const thrownStone = game.stones.find((s) => s.thrown);
    const rapidMouse = performance.now() - mouse.lastMoveAt < 90 && mouse.speed > 900;
    game.sweeping =
      !!thrownStone &&
      isMoving(thrownStone) &&
      ((thrownStone.team === 'red' &&
        (keys.has('s') || mouse.down || rapidMouse)) ||
        (thrownStone.team === 'yellow' &&
          game.aiSweeps &&
          thrownStone.y > SHEET.hogY));
    const subSteps = 3;
    for (let i = 0; i < subSteps; i++) {
      const events = stepStones(game.stones, dt / subSteps, game.sweeping);
      for (const event of events) sound.click(event.impact);
      for (const stone of game.stones) {
        if (!stone.thrown || !isMoving(stone)) applyBoundaries(stone);
      }
    }
    if (thrownStone && game.sweeping && isMoving(thrownStone)) {
      game.trail.push({
        x: thrownStone.x + (Math.random() - 0.5) * 34,
        y: thrownStone.y - STONE_R - 14,
        life: 0.55,
      });
    }
    const fastest = Math.max(0, ...game.stones.map(speedOf));
    sound.setHiss(fastest / 4200);
    if (!anyMoving(game.stones)) finishSlide();
  }
  for (const mark of game.trail) mark.life -= dt;
  game.trail = game.trail.filter((mark) => mark.life > 0);
}

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

// ---------- drawing ----------

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(8,30,60,0.35)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  roundRect(x, y, w, h, 18);
  ctx.fillStyle = 'rgba(13,38,66,0.92)';
  ctx.fill();
  ctx.restore();
  roundRect(x, y, w, h, 18);
  ctx.strokeStyle = 'rgba(160,210,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(str, x, y, size, color, align = 'left', weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawSheet() {
  // Surrounding hall floor and gutters.
  const floor = ctx.createLinearGradient(0, 0, 0, H);
  floor.addColorStop(0, '#173a5e');
  floor.addColorStop(1, '#0b223d');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, W, H);

  // Ice.
  const ice = ctx.createLinearGradient(SHEET.left, 0, SHEET.right, 0);
  ice.addColorStop(0, '#cfe8f7');
  ice.addColorStop(0.5, '#eef8ff');
  ice.addColorStop(1, '#c4e2f4');
  roundRect(SHEET.left - 14, SHEET.top - 14, SHEET.right - SHEET.left + 28, SHEET.bottom - SHEET.top + 28, 22);
  ctx.fillStyle = '#7fb2d9';
  ctx.fill();
  ctx.fillStyle = ice;
  ctx.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);
  for (const p of pebbles) {
    ctx.fillStyle = `rgba(90,150,200,${p.a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // House rings: blue, white, red, white button.
  const rings = [
    [SHEET.houseR, '#2b6cb0'],
    [SHEET.houseR * 0.68, '#f7fbff'],
    [SHEET.houseR * 0.38, '#d7263d'],
    [20, '#f7fbff'],
  ];
  for (const [r, color] of rings) {
    ctx.beginPath();
    ctx.arc(SHEET.houseX, SHEET.houseY, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(SHEET.houseX, SHEET.houseY, SHEET.houseR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(20,60,100,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Lines: centre, tee, hog lines, back line.
  ctx.strokeStyle = 'rgba(30,80,130,0.55)';
  ctx.lineWidth = 2;
  line(SHEET.centerX, SHEET.top, SHEET.centerX, SHEET.bottom);
  line(SHEET.left, SHEET.houseY, SHEET.right, SHEET.houseY);
  ctx.strokeStyle = '#d7263d';
  ctx.lineWidth = 5;
  line(SHEET.left, SHEET.hogY, SHEET.right, SHEET.hogY);
  line(SHEET.left, SHEET.bottom - 92, SHEET.right, SHEET.bottom - 92);
  ctx.strokeStyle = 'rgba(30,80,130,0.8)';
  ctx.lineWidth = 3;
  line(SHEET.left, SHEET.backY, SHEET.right, SHEET.backY);
  text('HOG LINE', SHEET.right - 8, SHEET.hogY - 14, 13, '#b01a30', 'right', 800);
  text('BACK LINE', SHEET.right - 8, SHEET.backY - 13, 13, '#27567f', 'right', 800);

  // The hack: two footholds at the delivery end.
  for (const offset of [-26, 26]) {
    roundRect(SHEET.centerX + offset - 13, SHEET.hackY + 16, 26, 12, 5);
    ctx.fillStyle = '#33566f';
    ctx.fill();
  }
  text('HACK', SHEET.centerX + 58, SHEET.hackY + 22, 13, '#27567f', 'left', 800);
}

function line(x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawStone(stone) {
  const team = TEAM[stone.team];
  ctx.save();
  ctx.translate(stone.x, stone.y);
  // Shadow.
  ctx.beginPath();
  ctx.ellipse(4, 6, STONE_R, STONE_R * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15,45,80,0.30)';
  ctx.fill();
  // Granite body.
  const body = ctx.createRadialGradient(-7, -8, 4, 0, 0, STONE_R);
  body.addColorStop(0, '#f2f5f7');
  body.addColorStop(0.65, '#b9c4cc');
  body.addColorStop(1, '#7e8b94');
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,75,0.65)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Running band.
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R - 4.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(70,90,105,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Handle: coloured grip on a stem, rotated by the stone's spin.
  ctx.rotate(stone.spin);
  ctx.beginPath();
  ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
  ctx.fillStyle = team.dark;
  ctx.fill();
  roundRect(-15, -5, 30, 10, 5);
  const grip = ctx.createLinearGradient(0, -5, 0, 5);
  grip.addColorStop(0, team.light);
  grip.addColorStop(0.5, team.main);
  grip.addColorStop(1, team.dark);
  ctx.fillStyle = grip;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  if (game.countingIds.has(stone.id)) {
    ctx.beginPath();
    ctx.arc(stone.x, stone.y, STONE_R + 7, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd75e';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawBroom(stone) {
  const sway = Math.sin(game.time * 26) * 16;
  const bx = stone.x + sway;
  const by = stone.y - STONE_R - 16;
  ctx.save();
  ctx.strokeStyle = '#8a5a2b';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  line(bx, by, bx + 34, by - 62);
  // Brush head with bristles.
  roundRect(bx - 24, by - 7, 48, 13, 6);
  ctx.fillStyle = '#e8b13c';
  ctx.fill();
  ctx.strokeStyle = '#b9821e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,110,30,0.8)';
  ctx.lineWidth = 1.6;
  for (let i = -20; i <= 20; i += 5) line(bx + i, by + 6, bx + i - 3, by + 14);
  ctx.restore();
}

function drawAimGuide() {
  if (game.screen !== 'play' || game.turnTeam !== 'red') return;
  if (game.phase !== 'aim' && game.phase !== 'charge') return;
  const speed =
    game.phase === 'charge'
      ? MIN_SPEED + (MAX_SPEED - MIN_SPEED) * game.power
      : 440;
  const points = predictPath(
    SHEET.centerX,
    SHEET.hackY,
    Math.sin(game.aimAngle) * speed,
    -Math.cos(game.aimAngle) * speed,
    game.curlDir,
  );
  ctx.save();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    ctx.beginPath();
    ctx.arc(p.x, p.y, i === points.length - 1 ? 7 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle =
      i === points.length - 1 ? 'rgba(215,38,61,0.9)' : 'rgba(20,80,140,0.55)';
    ctx.fill();
  }
  const end = points[points.length - 1];
  ctx.beginPath();
  ctx.arc(end.x, end.y, STONE_R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(215,38,61,0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.stroke();
  ctx.restore();
  // The stone about to be thrown, waiting at the hack.
  drawStone({
    team: 'red',
    x: SHEET.centerX,
    y: SHEET.hackY,
    spin: game.curlDir * 0.4,
    id: -1,
  });
}

function drawPips(team, x, y) {
  const remaining = STONES_PER_END - game.thrown[team];
  for (let i = 0; i < STONES_PER_END; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 30, y, 11, 0, Math.PI * 2);
    ctx.fillStyle = i < remaining ? TEAM[team].main : 'rgba(255,255,255,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawHud() {
  // Left scoreboard -- always visible.
  panel(24, 24, 330, 372);
  text('HOUSE CURLING', 189, 58, 27, '#ffffff', 'center', 900);
  text(`END ${Math.min(game.end, ENDS)} / ${ENDS}`, 189, 98, 21, '#9fd0ff', 'center', 800);
  const hammerTeam = TEAM[game.hammer];
  roundRect(74, 116, 230, 34, 17);
  ctx.fillStyle = hammerTeam.main;
  ctx.fill();
  text(`HAMMER: ${hammerTeam.name}`, 189, 134, 17, '#ffffff', 'center', 900);

  text('RED', 96, 186, 20, TEAM.red.light, 'center', 900);
  text('YELLOW', 282, 186, 20, TEAM.yellow.light, 'center', 900);
  text(String(game.score.red), 96, 232, 58, '#ffffff', 'center', 900);
  text('-', 189, 232, 40, '#9fd0ff', 'center', 900);
  text(String(game.score.yellow), 282, 232, 58, '#ffffff', 'center', 900);

  text('Stones left', 48, 282, 15, '#cfe6ff', 'left', 700);
  drawPips('red', 60, 312);
  drawPips('yellow', 60, 348);
  text('RED', 252, 312, 14, TEAM.red.light, 'left', 800);
  text('YEL', 252, 348, 14, TEAM.yellow.light, 'left', 800);

  // End-by-end strip.
  panel(24, 412, 330, 118);
  text('ENDS', 48, 438, 15, '#9fd0ff', 'left', 800);
  for (let i = 0; i < ENDS; i++) {
    const x = 128 + i * 60;
    const result = game.endScores[i];
    text(String(i + 1), x, 438, 15, '#cfe6ff', 'center', 800);
    text(
      result ? (result.team ? String(result.points) : '0') : '-',
      x,
      478,
      30,
      result && result.team ? TEAM[result.team].light : '#ffffff',
      'center',
      900,
    );
  }
  text(
    game.screen === 'final'
      ? 'Match complete'
      : game.turnTeam === 'red'
        ? 'Your turn'
        : 'Yellow to throw',
    189,
    512,
    16,
    '#ffffff',
    'center',
    700,
  );

  // Right panel: controls, curl and power.
  panel(926, 24, 330, 506);
  text('HOW TO PLAY', 1091, 58, 21, '#ffffff', 'center', 900);
  const help = [
    'Mouse / arrow keys: aim',
    'Q / E or A / D: curl left / right',
    'Hold SPACE or mouse: power',
    'Release: throw the stone',
    'Hold S / mouse while sliding:',
    '   sweep -- further and straighter',
    'M: mute    R: restart match',
  ];
  help.forEach((row, i) => text(row, 952, 94 + i * 27, 16.5, '#d9ecff', 'left', 600));

  text('CURL', 952, 306, 15, '#9fd0ff', 'left', 800);
  const curlLabel = game.curlDir < 0 ? '<  BENDS LEFT' : 'BENDS RIGHT  >';
  roundRect(952, 322, 278, 38, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  text(curlLabel, 1091, 342, 18, '#ffd75e', 'center', 900);

  text('POWER', 952, 390, 15, '#9fd0ff', 'left', 800);
  roundRect(952, 406, 278, 30, 9);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  const powerShown = game.phase === 'charge' || game.shot ? game.power : 0;
  if (powerShown > 0) {
    const grad = ctx.createLinearGradient(952, 0, 1230, 0);
    grad.addColorStop(0, '#37c978');
    grad.addColorStop(0.55, '#f4b400');
    grad.addColorStop(1, '#d7263d');
    roundRect(952, 406, 278 * powerShown, 30, 9);
    ctx.fillStyle = grad;
    ctx.fill();
  }
  // Draw-weight and takeout markers on the power bar.
  for (const [speed, label] of [
    [440, 'draw'],
    [600, 'takeout'],
  ]) {
    const x = 952 + (278 * (speed - MIN_SPEED)) / (MAX_SPEED - MIN_SPEED);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    line(x, 402, x, 440);
    text(label, x, 454, 13, '#cfe6ff', 'center', 700);
  }

  if (game.sweeping) {
    roundRect(952, 472, 278, 42, 12);
    ctx.fillStyle = '#d7263d';
    ctx.fill();
    text('SWEEP! SWEEP!', 1091, 494, 21, '#ffffff', 'center', 900);
  } else {
    text(sound.muted ? 'Sound: off (M)' : 'Sound: on (M)', 1091, 494, 15, '#9fd0ff', 'center', 700);
  }

  // Message bar along the bottom.
  if (game.message) {
    panel(330, 738, 620, 48);
    text(game.message, 640, 763, 18, '#ffffff', 'center', 700);
  }
}

function drawTitle() {
  panel(400, 210, 480, 380);
  text('HOUSE', 640, 282, 64, '#ffffff', 'center', 900);
  text('CURLING', 640, 348, 64, '#ffd75e', 'center', 900);
  text('Four ends. Six stones a side. Closest to the button scores.', 640, 404, 17, '#d9ecff', 'center', 600);
  text('You are RED. Yellow throws back -- and it can take you out.', 640, 432, 17, '#d9ecff', 'center', 600);
  roundRect(520, 472, 240, 58, 14);
  ctx.fillStyle = '#d7263d';
  ctx.fill();
  text('START MATCH', 640, 502, 22, '#ffffff', 'center', 900);
  text('or press ENTER', 640, 556, 15, '#9fd0ff', 'center', 600);
}

function drawBanner() {
  panel(415, 300, 450, 190);
  text(game.banner.title, 640, 362, 42, '#ffd75e', 'center', 900);
  text(game.banner.sub, 640, 412, 18, '#ffffff', 'center', 600);
  text('Gold rings mark the counting stones', 640, 448, 15, '#9fd0ff', 'center', 600);
}

function drawFinal() {
  panel(400, 205, 480, 400);
  const redWon = game.score.red > game.score.yellow;
  const tied = game.score.red === game.score.yellow;
  text('FINAL SCORE', 640, 262, 30, '#9fd0ff', 'center', 900);
  text(`${game.score.red} - ${game.score.yellow}`, 640, 336, 84, '#ffffff', 'center', 900);
  text(
    tied ? 'A DRAW ON THE ICE' : redWon ? 'RED WINS THE MATCH' : 'YELLOW WINS THE MATCH',
    640,
    412,
    28,
    tied ? '#ffffff' : redWon ? TEAM.red.light : TEAM.yellow.light,
    'center',
    900,
  );
  text(
    game.endScores
      .map((r, i) => `End ${i + 1}: ${r.team ? `${TEAM[r.team].name} ${r.points}` : 'blank'}`)
      .join('   '),
    640,
    456,
    15.5,
    '#d9ecff',
    'center',
    600,
  );
  roundRect(520, 492, 240, 58, 14);
  ctx.fillStyle = '#d7263d';
  ctx.fill();
  text('PLAY AGAIN (R)', 640, 522, 21, '#ffffff', 'center', 900);
}

function render() {
  drawSheet();
  // Brush trail marks under the stones.
  for (const mark of game.trail) {
    ctx.beginPath();
    ctx.ellipse(mark.x, mark.y, 17, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(70,160,225,${Math.max(0, mark.life) * 0.75})`;
    ctx.fill();
  }
  drawAimGuide();
  for (const stone of game.stones) {
    if (!stone.out) drawStone(stone);
  }
  const thrownStone = game.stones.find((s) => s.thrown && !s.out);
  if (thrownStone && game.sweeping) drawBroom(thrownStone);
  drawHud();
  if (game.screen === 'title') drawTitle();
  if (game.screen === 'endBanner' && game.banner) drawBanner();
  if (game.screen === 'final') drawFinal();
}

// ---------- deterministic screenshot scenes (?shot=...) ----------

function placeStone(team, x, y, spin = 0.3) {
  const stone = createStone(team, x, y);
  stone.spin = spin;
  game.stones.push(stone);
  return stone;
}

function setupShot(name) {
  game.shot = name;
  if (name === 'start') {
    game.screen = 'play';
    game.phase = 'charge';
    game.end = 1;
    game.hammer = 'yellow';
    game.turnTeam = 'red';
    game.thrown = { red: 0, yellow: 0 };
    game.aimAngle = -0.055;
    game.curlDir = 1;
    game.power = 0.36;
    game.message = 'Aim with the mouse -- hold SPACE, release to throw.';
  } else if (name === 'play') {
    game.screen = 'play';
    game.phase = 'slide';
    game.end = 2;
    game.hammer = 'yellow';
    game.score = { red: 2, yellow: 1 };
    game.endScores = [{ team: 'red', points: 2, counting: [] }];
    game.thrown = { red: 3, yellow: 3 };
    game.turnTeam = 'red';
    placeStone('yellow', 618, 168, 0.5);
    placeStone('red', 676, 214, -0.4);
    placeStone('yellow', 574, 238, 0.9);
    placeStone('red', 712, 150, 0.2);
    placeStone('yellow', 540, 330, -0.7);
    const sliding = placeStone('red', 606, 478, 0.8);
    sliding.thrown = true;
    sliding.vy = -260;
    game.sweeping = true;
    for (let i = 0; i < 16; i++) {
      game.trail.push({
        x: 606 + Math.sin(i * 1.7) * 20,
        y: 440 + i * 9,
        life: 0.55 - i * 0.025,
      });
    }
    game.power = 0.5;
    game.message = 'Sweep! Hold S or the mouse button to carry it further.';
  } else if (name === 'end') {
    game.screen = 'endBanner';
    game.end = 2;
    game.hammer = 'yellow';
    game.score = { red: 4, yellow: 1 };
    game.endScores = [
      { team: 'red', points: 2, counting: [] },
      { team: 'red', points: 2, counting: [] },
    ];
    game.thrown = { red: 6, yellow: 6 };
    const a = placeStone('red', 626, 180, 0.4);
    const b = placeStone('red', 668, 226, -0.5);
    placeStone('yellow', 566, 132, 0.8);
    placeStone('yellow', 716, 252, 0.1);
    placeStone('red', 520, 300, -0.9);
    game.countingIds = new Set([a.id, b.id]);
    game.banner = {
      title: 'RED SCORES 2',
      sub: 'YELLOW takes the hammer into end 3.',
      timer: 99,
    };
    game.message = '';
  } else if (name === 'final') {
    game.screen = 'final';
    game.end = 4;
    game.hammer = 'red';
    game.score = { red: 5, yellow: 3 };
    game.endScores = [
      { team: 'red', points: 2, counting: [] },
      { team: 'yellow', points: 1, counting: [] },
      { team: 'red', points: 3, counting: [] },
      { team: 'yellow', points: 2, counting: [] },
    ];
    game.thrown = { red: 6, yellow: 6 };
    placeStone('red', 632, 186, 0.4);
    placeStone('yellow', 682, 224, -0.6);
    placeStone('red', 576, 240, 0.9);
    game.message = '';
  }
}

// ---------- input ----------

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * W,
    y: ((event.clientY - rect.top) / rect.height) * H,
  };
}

function inRect(p, x, y, w, h) {
  return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
}

canvas.addEventListener('mousemove', (event) => {
  const p = canvasPoint(event);
  const now = performance.now();
  const dt = Math.max(1, now - mouse.lastMoveAt);
  mouse.speed = (Math.hypot(p.x - mouse.x, p.y - mouse.y) / dt) * 1000;
  mouse.x = p.x;
  mouse.y = p.y;
  mouse.lastMoveAt = now;
  if (game.screen === 'play' && game.phase === 'aim' && game.turnTeam === 'red') {
    game.aimAngle = clamp(
      Math.atan2(p.x - SHEET.centerX, SHEET.hackY - p.y),
      -0.36,
      0.36,
    );
  }
});

canvas.addEventListener('mousedown', (event) => {
  sound.unlock();
  const p = canvasPoint(event);
  mouse.down = true;
  if (game.screen === 'title' && inRect(p, 520, 472, 240, 58)) {
    resetMatch();
    return;
  }
  if (game.screen === 'final' && inRect(p, 520, 492, 240, 58)) {
    resetMatch();
    return;
  }
  if (game.screen === 'endBanner') {
    advanceAfterBanner();
    return;
  }
  if (game.screen === 'play' && game.phase === 'aim' && game.turnTeam === 'red') {
    game.phase = 'charge';
    game.power = 0;
    game.powerDir = 1;
  }
});

window.addEventListener('mouseup', () => {
  const wasDown = mouse.down;
  mouse.down = false;
  if (wasDown && game.screen === 'play' && game.phase === 'charge') {
    playerThrow();
  }
});

window.addEventListener('keydown', (event) => {
  sound.unlock();
  const key = event.key.toLowerCase();
  if ([' ', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
  if (event.repeat) return;
  keys.add(key);
  if (key === 'm') sound.toggleMute();
  if (key === 'r') resetMatch();
  if (key === 'q' || key === 'a') game.curlDir = -1;
  if (key === 'e' || key === 'd') game.curlDir = 1;
  if (key === 'enter' && game.screen === 'title') resetMatch();
  if (key === 'enter' && game.screen === 'endBanner') advanceAfterBanner();
  if (
    key === ' ' &&
    game.screen === 'play' &&
    game.phase === 'aim' &&
    game.turnTeam === 'red'
  ) {
    game.phase = 'charge';
    game.power = 0;
    game.powerDir = 1;
  }
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key);
  if (key === ' ' && game.screen === 'play' && game.phase === 'charge') {
    playerThrow();
  }
});

// Decorative stones behind the title screen.
placeStone('red', 618, 176, 0.5);
placeStone('yellow', 684, 226, -0.6);
placeStone('yellow', 566, 248, 0.9);
placeStone('red', 716, 140, 0.1);
game.message = '';

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) {
  game.stones = [];
  setupShot(shotParam);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
