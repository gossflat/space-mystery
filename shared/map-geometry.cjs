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

function roomHasHallDoor(room, side) {
  if (!room.doors.includes(side)) return false;
  const doorHalf = 1.35;
  if (side === 'N' || side === 'S') {
    const edgeY = room.z + (side === 'N' ? -room.d / 2 : room.d / 2);
    return MAP.halls.some(h => {
      const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2;
      const y0 = h.z - h.d / 2, y1 = h.z + h.d / 2;
      return room.x > x0 - doorHalf && room.x < x1 + doorHalf &&
        edgeY > y0 - 1.1 && edgeY < y1 + 1.1;
    });
  }
  const edgeX = room.x + (side === 'W' ? -room.w / 2 : room.w / 2);
  return MAP.halls.some(h => {
    const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2;
    const y0 = h.z - h.d / 2, y1 = h.z + h.d / 2;
    return room.z > y0 - doorHalf && room.z < y1 + doorHalf &&
      edgeX > x0 - 1.1 && edgeX < x1 + 1.1;
  });
}

function roomTransitionAllowed(a, b, room) {
  const x0 = room.x - room.w / 2, x1 = room.x + room.w / 2;
  const y0 = room.z - room.d / 2, y1 = room.z + room.d / 2;
  const inside = p => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  const aInside = inside(a), bInside = inside(b);
  if (aInside === bInside) return true;

  const outside = aInside ? b : a;
  const dx = b.x - a.x, dy = b.y - a.y;
  const candidates = [];
  if (outside.x < x0 && dx !== 0) {
    const t = (x0 - a.x) / dx, crossY = a.y + dy * t;
    if (t >= 0 && t <= 1 && crossY >= y0 && crossY <= y1) candidates.push(['W', crossY, room.z]);
  }
  if (outside.x > x1 && dx !== 0) {
    const t = (x1 - a.x) / dx, crossY = a.y + dy * t;
    if (t >= 0 && t <= 1 && crossY >= y0 && crossY <= y1) candidates.push(['E', crossY, room.z]);
  }
  if (outside.y < y0 && dy !== 0) {
    const t = (y0 - a.y) / dy, crossX = a.x + dx * t;
    if (t >= 0 && t <= 1 && crossX >= x0 && crossX <= x1) candidates.push(['N', crossX, room.x]);
  }
  if (outside.y > y1 && dy !== 0) {
    const t = (y1 - a.y) / dy, crossX = a.x + dx * t;
    if (t >= 0 && t <= 1 && crossX >= x0 && crossX <= x1) candidates.push(['S', crossX, room.x]);
  }
  return candidates.length === 1 &&
    roomHasHallDoor(room, candidates[0][0]) &&
    Math.abs(candidates[0][1] - candidates[0][2]) <= 0.58;
}

function isWalkablePath(from, to, spacing = 0.12) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(distance / spacing));
  let previous = from;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const current = {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t
    };
    if (!isWalkablePoint(current.x, current.y)) return false;
    for (const room of MAP.rooms) {
      if (!roomTransitionAllowed(previous, current, room)) return false;
    }
    previous = current;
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
  if (Math.hypot(from.x - start.x, from.y - start.y) > 0.001) {
    if (!isWalkablePath(from, start, 0.1)) return null;
    path.unshift({ x: from.x, y: from.y });
  }
  if (Math.hypot(to.x - goal.x, to.y - goal.y) > 0.001) {
    if (!isWalkablePath(goal, to, 0.1)) return null;
    path.push({ x: to.x, y: to.y });
  }
  return path;
}

module.exports = { isWalkablePoint, isWalkablePath, findGridPath };
