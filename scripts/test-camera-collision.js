'use strict';

const assert = require('node:assert/strict');
const THREE = require('three');
const { correctCameraPosition, limitCameraDistance } = require('../shared/camera-collision.cjs');

function makeBox(x, y, z, width, height, depth) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), new THREE.MeshBasicMaterial());
  mesh.position.set(x, y, z);
  mesh.updateMatrixWorld(true);
  return mesh;
}
function fixture(occluders) {
  return {
    raycaster: new THREE.Raycaster(),
    occluders,
    origin: new THREE.Vector3(0, 0.85, 0),
    direction: new THREE.Vector3(0, 0, 1)
  };
}

// A low table edge must stop both the requested camera and the smoothed camera.
{
  const f = fixture([makeBox(0, 0.85, 2.5, 3.2, 0.2, 0.4)]);
  const distance = limitCameraDistance({ ...f, desired: 5, isBlocked: () => false });
  assert.ok(distance < 2.4, 'low table geometry must limit the requested camera distance');

  const camera = new THREE.Vector3(0, 0.85, 5);
  assert.equal(correctCameraPosition({ ...f, cameraPosition: camera }), true,
    'the final smoothed camera must be corrected when it crosses a low table');
  assert.ok(camera.z < 2.4 && camera.z > 1.9,
    'the corrected camera must remain on the player side of the table');
}

// A wall must stop the camera before it can appear on the far side.
{
  const f = fixture([makeBox(0, 1.5, 3, 5, 3, 0.25)]);
  const distance = limitCameraDistance({ ...f, desired: 6, isBlocked: () => false });
  assert.ok(distance < 2.7, 'a wall must shorten the camera ray');
  const camera = new THREE.Vector3(0, 1.5, 6);
  assert.equal(correctCameraPosition({ ...f, origin: new THREE.Vector3(0, 1.5, 0), cameraPosition: camera }), true);
  assert.ok(camera.z < 2.8, 'the corrected camera must not cross the wall');
}

// Walkable-floor/collider checks remain part of the production camera limit.
{
  const f = fixture([]);
  const distance = limitCameraDistance({
    ...f, desired: 5,
    isBlocked: d => d >= 1.0
  });
  assert.ok(distance < 1.0 && distance >= 0.8,
    'camera distance must stop at the first blocked floor/collider sample');
}

// An obstruction closer than the normal shoulder offset must not force the camera through it.
{
  const f = fixture([makeBox(0, 0.85, 0.15, 2, 1, 0.2)]);
  const distance = limitCameraDistance({ ...f, desired: 5, isBlocked: () => false });
  assert.equal(distance, 0, 'nearby furniture must trigger a zero-offset first-person fallback');
  const camera = new THREE.Vector3(0, 0.85, 1);
  assert.equal(correctCameraPosition({ ...f, cameraPosition: camera }), true);
  assert.ok(camera.z <= 0.001,
    'the final camera must stay before an obstruction closer than its safety margin');
}

// An unobstructed view must preserve the requested distance and avoid needless correction.
{
  const f = fixture([]);
  assert.ok(Math.abs(limitCameraDistance({ ...f, desired: 5, isBlocked: () => false }) - 5) < 0.05,
    'an unobstructed view must preserve the requested distance within floating-point tolerance');
  const camera = new THREE.Vector3(0, 0.85, 5);
  assert.equal(correctCameraPosition({ ...f, cameraPosition: camera }), false);
  assert.equal(camera.z, 5);
}

console.log('PASS: camera collision regressions (low furniture, walls, floor bounds, clear view)');
