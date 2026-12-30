'use strict';

// Shared, deterministic camera obstruction math. Kept independent of scene setup
// so the exact production collision logic can be regression-tested in Node.
function correctCameraPosition({
  raycaster, occluders, origin, cameraPosition, direction,
  near = 0.04, endMargin = 0.22, obstructionMargin = 0.28, minDistance = 0.16
}) {
  direction.copy(cameraPosition).sub(origin);
  const length = direction.length();
  if (length < 0.1) return false;

  direction.normalize();
  raycaster.set(origin, direction);
  raycaster.near = near;
  raycaster.far = Math.max(near, length - endMargin);
  const hit = raycaster.intersectObjects(occluders, false)[0];
  if (!hit) return false;

  // Correct the already-smoothed camera, not only its requested destination.
  cameraPosition.copy(origin).addScaledVector(
    direction, Math.max(minDistance, hit.distance - obstructionMargin)
  );
  return true;
}

function limitCameraDistance({
  raycaster, occluders, origin, direction, desired, rayScale = 1,
  isBlocked, sampleStart = 0.24, sampleStep = 0.08, obstructionMargin = 0.32
}) {
  if (!(desired > 0) || !(rayScale > 0)) return 0;
  raycaster.set(origin, direction);
  raycaster.near = 0.04;
  raycaster.far = desired * rayScale;
  const hit = raycaster.intersectObjects(occluders, false)[0];
  const rayLimit = hit
    ? Math.max(0, Math.min(desired, (hit.distance - obstructionMargin) / rayScale))
    : desired;

  let safe = 0;
  for (let distance = sampleStart; distance <= rayLimit + 0.001; distance += sampleStep) {
    if (isBlocked(distance)) break;
    safe = distance;
  }
  // Never jump through an obstruction. The caller switches to its avatar-hidden
  // near-first-person fallback when this minimum clearance is all that remains.
  return Math.min(desired, safe || Math.min(sampleStart, desired));
}

module.exports = { correctCameraPosition, limitCameraDistance };
