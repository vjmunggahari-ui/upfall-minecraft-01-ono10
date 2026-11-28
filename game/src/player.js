// UPFALL player: first-person controls, AABB voxel physics, gravity flip.
'use strict';

const PLAYER = {
  pos: null, vel: null, yaw: 0, pitch: 0, roll: 0,
  flipped: false, onSupport: false,
  half: 0.3, height: 1.8, eye: 1.62,
  walkSpeed: 5.5, sprintSpeed: 8.5, jumpSpeed: 8.5, gravity: 22,
  keys: {}, rollTarget: 0, flipCooldown: 0,
};

function playerReset(world) {
  PLAYER.pos = new THREE.Vector3(world.spawn.x, world.spawn.y, world.spawn.z);
  PLAYER.vel = new THREE.Vector3(0, 0, 0);
  PLAYER.yaw = world.spawn.yaw; PLAYER.pitch = 0; PLAYER.roll = 0; PLAYER.rollTarget = 0;
  PLAYER.flipped = false; PLAYER.onSupport = false; PLAYER.flipCooldown = 0;
}

function playerAddLook(dx, dy) {
  const s = 0.0022 * (PLAYER.flipped ? -1 : 1);
  PLAYER.yaw -= dx * s;
  PLAYER.pitch = clamp(PLAYER.pitch - dy * s, -1.55, 1.55);
}

function playerForward2D() {
  return { x: -Math.sin(PLAYER.yaw), z: -Math.cos(PLAYER.yaw) };
}
function playerRight2D() {
  return { x: Math.cos(PLAYER.yaw), z: -Math.sin(PLAYER.yaw) };
}

function playerOverlaps(world, px, py, pz) {
  const minX = Math.floor(px - PLAYER.half), maxX = Math.floor(px + PLAYER.half);
  const minY = Math.floor(py), maxY = Math.floor(py + PLAYER.height);
  const minZ = Math.floor(pz - PLAYER.half), maxZ = Math.floor(pz + PLAYER.half);
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (let z = minZ; z <= maxZ; z++) {
    if (world.isSolid(x, y, z)) return { x, y, z };
  }
  return null;
}

// Move along one axis and resolve against solid blocks. Returns true if blocked.
function playerMoveAxis(world, axis, d) {
  if (d === 0) return false;
  const p = PLAYER.pos;
  if (axis === 'x') p.x += d; else if (axis === 'y') p.y += d; else p.z += d;
  const hit = playerOverlaps(world, p.x, p.y, p.z);
  if (!hit) return false;
  if (axis === 'x') {
    p.x = d > 0 ? hit.x - PLAYER.half - 0.001 : hit.x + 1 + PLAYER.half + 0.001;
    PLAYER.vel.x = 0;
  } else if (axis === 'z') {
    p.z = d > 0 ? hit.z - PLAYER.half - 0.001 : hit.z + 1 + PLAYER.half + 0.001;
    PLAYER.vel.z = 0;
  } else {
    if (d > 0) { p.y = hit.y - PLAYER.height - 0.001; PLAYER.onSupport = PLAYER.flipped; }
    else { p.y = hit.y + 1 + 0.001; PLAYER.onSupport = !PLAYER.flipped; }
    PLAYER.vel.y = 0;
  }
  return true;
}

// Auto-step: when a horizontal move is blocked, try lifting the whole AABB by up to
// 1.01 blocks (world +y, which climbs a step in both gravity modes) and retry.
function playerTryStep(world, axis, d) {
  const p = PLAYER.pos;
  const saveY = p.y;
  p.y = saveY + 1.01;
  if (playerOverlaps(world, p.x, p.y, p.z)) { p.y = saveY; return false; }
  if (axis === 'x') p.x += d; else p.z += d;
  if (playerOverlaps(world, p.x, p.y, p.z)) { p.x = axis === 'x' ? p.x - d : p.x; p.z = axis === 'z' ? p.z - d : p.z; p.y = saveY; return false; }
  return true;
}

function playerUpdate(dt, world, hooks) {
  const k = PLAYER.keys;
  const f = playerForward2D(), r = playerRight2D();
  let wx = 0, wz = 0;
  if (k['KeyW']) { wx += f.x; wz += f.z; }
  if (k['KeyS']) { wx -= f.x; wz -= f.z; }
  if (k['KeyD']) { wx += r.x; wz += r.z; }
  if (k['KeyA']) { wx -= r.x; wz -= r.z; }
  const wl = Math.hypot(wx, wz);
  const speed = k['ShiftLeft'] || k['ShiftRight'] ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  if (wl > 0) {
    // smooth horizontal velocity toward the wish direction
    const tx = (wx / wl) * speed, tz = (wz / wl) * speed;
    PLAYER.vel.x += (tx - PLAYER.vel.x) * Math.min(1, dt * 14);
    PLAYER.vel.z += (tz - PLAYER.vel.z) * Math.min(1, dt * 14);
  } else {
    PLAYER.vel.x *= Math.max(0, 1 - dt * 12);
    PLAYER.vel.z *= Math.max(0, 1 - dt * 12);
  }
  const g = PLAYER.flipped ? PLAYER.gravity : -PLAYER.gravity;
  PLAYER.vel.y += g * dt;
  PLAYER.vel.y = clamp(PLAYER.vel.y, -28, 28);

  // jump: push off the supporting surface (against gravity)
  if (k['Space'] && PLAYER.onSupport) {
    PLAYER.vel.y = PLAYER.flipped ? -PLAYER.jumpSpeed : PLAYER.jumpSpeed;
    PLAYER.onSupport = false;
  }
  // F flip assist near the Still Line: a strong boost toward the line
  PLAYER.flipCooldown = Math.max(0, PLAYER.flipCooldown - dt);
  if (k['KeyF'] && PLAYER.flipCooldown <= 0) {
    const cy = PLAYER.pos.y + PLAYER.height / 2;
    if (Math.abs(cy - STILL_LINE_Y) < 9) {
      PLAYER.vel.y = PLAYER.flipped ? -14 : 14;
      PLAYER.flipCooldown = 0.8;
    }
  }

  const prevCenter = PLAYER.pos.y + PLAYER.height / 2;
  PLAYER.onSupport = false;
  playerMoveAxis(world, 'y', PLAYER.vel.y * dt);
  // horizontal moves with auto-step when supported
  const wasSupported = PLAYER.onSupport;
  let blockedX = playerMoveAxis(world, 'x', PLAYER.vel.x * dt);
  if (blockedX && wasSupported) { if (playerTryStep(world, 'x', PLAYER.vel.x * dt)) blockedX = false; }
  let blockedZ = playerMoveAxis(world, 'z', PLAYER.vel.z * dt);
  if (blockedZ && wasSupported) { if (playerTryStep(world, 'z', PLAYER.vel.z * dt)) blockedZ = false; }

  // camera roll eases toward its target
  PLAYER.rollTarget = PLAYER.flipped ? Math.PI : 0;
  PLAYER.roll += (PLAYER.rollTarget - PLAYER.roll) * Math.min(1, dt * 5);

  // crossing the Still Line flips gravity
  const center = PLAYER.pos.y + PLAYER.height / 2;
  if (!PLAYER.flipped && prevCenter < STILL_LINE_Y && center >= STILL_LINE_Y) {
    PLAYER.flipped = true;
    if (hooks && hooks.onFlip) hooks.onFlip(true);
  } else if (PLAYER.flipped && prevCenter > STILL_LINE_Y && center <= STILL_LINE_Y) {
    PLAYER.flipped = false;
    if (hooks && hooks.onFlip) hooks.onFlip(false);
  }

  // void
  if (PLAYER.pos.y < -12 || PLAYER.pos.y > 92) {
    if (hooks && hooks.onVoid) hooks.onVoid();
  }
}

function playerEye() {
  return new THREE.Vector3(PLAYER.pos.x, PLAYER.pos.y + PLAYER.eye, PLAYER.pos.z);
}
function playerCenter() {
  return new THREE.Vector3(PLAYER.pos.x, PLAYER.pos.y + PLAYER.height / 2, PLAYER.pos.z);
}
