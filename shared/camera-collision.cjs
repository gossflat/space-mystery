'use strict';

// Shared, deterministic camera obstruction math. Kept independent of scene setup
// so the exact production collision logic can be regression-tested in Node.
function correctCameraPosition({
  raycaster, occluders, origin, cameraPosition, direction,
  near = 0.04, endMargin = 0.22, obstructionMargin = 0.28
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
    direction, Math.max(0, hit.distance - obstructionMargin)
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
  const firstSample = Math.min(sampleStart, desired);
  for (let distance = firstSample; distance <= rayLimit + 0.001; distance += sampleStep) {
    if (isBlocked(distance)) break;
    safe = distance;
  }
  // Zero clearance is a deliberate near-first-person fallback. Never force a
  // minimum offset that could place the camera on the far side of a nearby prop.
  return Math.min(desired, safe);
}

module.exports = { correctCameraPosition, limitCameraDistance };
