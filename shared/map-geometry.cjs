'use strict';

const MAP = require('./map-data.json');
const RECTS = [...MAP.rooms, ...MAP.halls].map(r => ({
  x0: r.x - r.w / 2, x1: r.x + r.w / 2,
  y0: r.z - r.d / 2, y1: r.z + r.d / 2
}));

function isWalkablePoint(x, y) {
  return RECTS.some(r =>
    x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 &&
    y >= r.y0 - 1e-6 && y <= r.y1 + 1e-6
  );
}

function isWalkablePath(from, to, spacing = 0.12) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(distance / spacing));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!isWalkablePoint(from.x + (to.x - from.x) * t,
      from.y + (to.y - from.y) * t)) return false;
  }
  return true;
}

function findGridPath(from, to, grid = 0.5) {
  const key = (gridX, gridY) => Math.round(gridX) + ',' + Math.round(gridY);
  const point = (x, y) => ({ x: x * grid, y: y * grid });
  const start = point(Math.round(from.x / grid), Math.round(from.y / grid));
  const goal = point(Math.round(to.x / grid), Math.round(to.y / grid));
  if (!isWalkablePoint(start.x, start.y) || !isWalkablePoint(goal.x, goal.y)) return null;
  const startKey = key(start.x / grid, start.y / grid);
  const goalKey = key(goal.x / grid, goal.y / grid);
  const queue = [start];
  const previous = new Map([[startKey, null]]);
  const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const currentKey = key(current.x / grid, current.y / grid);
    if (currentKey === goalKey) break;
    for (const [dx, dy] of dirs) {
      const nx = current.x + dx * grid, ny = current.y + dy * grid;
      const nextKey = key(nx / grid, ny / grid);
      if (previous.has(nextKey) || !isWalkablePath(current, { x: nx, y: ny }, 0.1)) continue;
      previous.set(nextKey, currentKey);
      queue.push({ x: nx, y: ny });
    }
  }
  if (!previous.has(goalKey)) return null;
  const path = [];
  let cursor = goalKey;
  while (cursor !== null) {
    const [gx, gy] = cursor.split(',').map(Number);
    path.push(point(gx, gy));
    cursor = previous.get(cursor);
  }
  path.reverse();
  if (Math.hypot(to.x - goal.x, to.y - goal.y) > 0.001) {
    if (!isWalkablePath(goal, to, 0.1)) return null;
    path.push({ x: to.x, y: to.y });
  }
  return path;
}

module.exports = { isWalkablePoint, isWalkablePath, findGridPath };
