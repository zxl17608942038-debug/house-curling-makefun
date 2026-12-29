// Pure stone physics for House Curling: friction, curl and elastic
// stone-on-stone collisions. No DOM, no canvas -- this module is
// importable in Node so the maths can be unit-tested headlessly.

export const SHEET = {
  left: 390,
  right: 890,
  top: 36,
  bottom: 764,
  centerX: 640,
  houseX: 640,
  houseY: 192,
  houseR: 148,
  hogY: 384,
  backY: 52,
  hackY: 692,
};

export const STONE_R = 22;
export const FRICTION = 185; // px/s^2 of deceleration on unswept ice
export const SWEPT_FRICTION = 118; // sweeping polishes the ice ahead
export const CURL_ACCEL = 34; // px/s^2 of sideways bend from rotation
export const SWEPT_CURL = 15; // sweeping also holds the stone straighter
export const RESTITUTION = 0.92; // granite is lively, but not perfectly so
export const STOP_SPEED = 4; // below this a stone is at rest

let nextId = 1;

export function createStone(team, x, y) {
  return {
    id: nextId++,
    team, // 'red' | 'yellow'
    x,
    y,
    vx: 0,
    vy: 0,
    curl: 0, // -1 bends left, +1 bends right, 0 no rotation left
    thrown: false, // the stone currently being delivered
    touched: false, // has made contact with another stone
    out: false, // removed from play
    spin: 0, // visual handle rotation, radians
  };
}

export function speedOf(stone) {
  return Math.hypot(stone.vx, stone.vy);
}

export function isMoving(stone) {
  return !stone.out && speedOf(stone) > STOP_SPEED;
}

export function anyMoving(stones) {
  return stones.some(isMoving);
}

// Advance every stone by dt seconds. `sweeping` is true while the
// player brushes in front of the delivered stone. Returns a list of
// collision events {a, b, impact} for sound and scoring hooks.
export function stepStones(stones, dt, sweeping) {
  const events = [];
  for (const stone of stones) {
    if (stone.out) continue;
    const speed = speedOf(stone);
    if (speed <= STOP_SPEED) {
      stone.vx = 0;
      stone.vy = 0;
      continue;
    }
    const swept = sweeping && stone.thrown;
    // Curl bends the delivered stone sideways, across its direction
    // of travel; it fades as the stone slows and stops bending.
    if (stone.thrown && stone.curl !== 0) {
      const bend = (swept ? SWEPT_CURL : CURL_ACCEL) * stone.curl;
      const px = -stone.vy / speed;
      const py = stone.vx / speed;
      stone.vx += px * bend * dt;
      stone.vy += py * bend * dt;
      stone.spin += stone.curl * dt * 0.9;
    }
    // Friction opposes motion and never reverses it.
    const friction = swept ? SWEPT_FRICTION : FRICTION;
    const newSpeed = Math.max(0, speed - friction * dt);
    const scale = speed === 0 ? 0 : newSpeed / speed;
    stone.vx *= scale;
    stone.vy *= scale;
    stone.x += stone.vx * dt;
    stone.y += stone.vy * dt;
  }
  // Pairwise elastic collisions between equal-mass stones: swap the
  // velocity components along the line of centres, scaled by the
  // restitution, and separate any overlap so stones never stick.
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i];
      const b = stones[j];
      if (a.out || b.out) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = STONE_R * 2;
      if (dist === 0 || dist >= minDist) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = (minDist - dist) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      const relNormal = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (relNormal < 0) {
        const impulse = (-(1 + RESTITUTION) * relNormal) / 2;
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
        b.vx += impulse * nx;
        b.vy += impulse * ny;
        a.touched = true;
        b.touched = true;
        // Contact kills the delivered stone's rotation.
        if (a.thrown) a.curl = 0;
        if (b.thrown) b.curl = 0;
        events.push({ a, b, impact: -relNormal });
      }
    }
  }
  return events;
}

// A stone is out of play when it leaves the sheet sideways, crosses
// the back line, or (delivered and untouched) fails to cross the far
// hog line. Returns true when the stone was just removed.
export function applyBoundaries(stone) {
  if (stone.out) return false;
  const leftOut = stone.x < SHEET.left - STONE_R * 0.4;
  const rightOut = stone.x > SHEET.right + STONE_R * 0.4;
  const backOut = stone.y < SHEET.backY - STONE_R * 0.4;
  const hogOut =
    stone.thrown &&
    !stone.touched &&
    !isMoving(stone) &&
    stone.y > SHEET.hogY;
  if (leftOut || rightOut || backOut || hogOut) {
    stone.out = true;
    stone.vx = 0;
    stone.vy = 0;
    return true;
  }
  return false;
}

// Predict the delivered stone's resting spot for the aim guide by
// simulating friction and curl with no other stones in the way.
export function predictPath(x, y, vx, vy, curl, steps = 90) {
  const ghost = createStone('red', x, y);
  ghost.vx = vx;
  ghost.vy = vy;
  ghost.curl = curl;
  ghost.thrown = true;
  const points = [];
  const dt = 1 / 30;
  for (let i = 0; i < steps && isMoving(ghost); i++) {
    stepStones([ghost], dt, false);
    if (i % 3 === 0) points.push({ x: ghost.x, y: ghost.y });
  }
  points.push({ x: ghost.x, y: ghost.y });
  return points;
}
