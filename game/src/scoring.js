// Pure end-scoring rules for House Curling. No DOM: importable in
// Node for headless tests.
//
// A stone counts when any part of it touches the house. The team with
// the stone closest to the button scores one point for each of its
// stones that lies closer than the opponent's best stone. If neither
// team has a stone in the house the end is blank and nobody scores.

import { SHEET, STONE_R } from './physics.js';

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.houseX, stone.y - SHEET.houseY);
}

export function inHouse(stone) {
  return !stone.out && distanceToButton(stone) <= SHEET.houseR + STONE_R;
}

// Returns { team, points, counting } where team is 'red', 'yellow' or
// null for a blank end, and counting holds the scoring stones.
export function scoreEnd(stones) {
  const live = stones
    .filter(inHouse)
    .map((stone) => ({ stone, dist: distanceToButton(stone) }))
    .sort((a, b) => a.dist - b.dist);
  if (live.length === 0) {
    return { team: null, points: 0, counting: [] };
  }
  const team = live[0].stone.team;
  const opponentBest = live.find((entry) => entry.stone.team !== team);
  const limit = opponentBest ? opponentBest.dist : Infinity;
  const counting = live
    .filter((entry) => entry.stone.team === team && entry.dist < limit)
    .map((entry) => entry.stone);
  return { team, points: counting.length, counting };
}

// The hammer (last stone of the end) passes to the team that did not
// score; after a blank end the hammer stays where it was.
export function nextHammer(hammer, scoringTeam) {
  if (scoringTeam === null) return hammer;
  return scoringTeam === 'red' ? 'yellow' : 'red';
}

export function otherTeam(team) {
  return team === 'red' ? 'yellow' : 'red';
}
