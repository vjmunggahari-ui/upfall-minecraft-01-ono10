// UPFALL world: voxel store, terrain generation, chunk mesher, voxel raycast.
'use strict';

// Block ids
const BLOCK = { AIR: 0, DUSKGRASS: 1, COPPERDIRT: 2, SLATE: 3, AMBER: 4, TEALWATER: 5, DOWNWOOD: 6, DOWNLEAF: 7, SKYSTONE: 8, BEACONSTONE: 9, SHROOM: 10 };
const BLOCK_DEFS = {
  1: { name: 'Duskgrass', color: [62, 92, 75], solid: true },
  2: { name: 'Copperdirt', color: [166, 106, 63], solid: true },
  3: { name: 'Slate', color: [74, 68, 88], solid: true },
  4: { name: 'Ambercrystal', color: [255, 179, 71], solid: true, bright: true },
  5: { name: 'Tealwater', color: [46, 196, 182], solid: false, water: true },
  6: { name: 'Downwood', color: [107, 74, 47], solid: true },
  7: { name: 'Downleaf', color: [47, 107, 79], solid: true },
  8: { name: 'Skystone', color: [90, 84, 112], solid: true },
  9: { name: 'Beaconstone', color: [201, 162, 39], solid: true, bright: true },
  10: { name: 'Shroom', color: [122, 224, 195], solid: true, bright: true },
};
const STILL_LINE_Y = 48;
const WORLD_W = 96, WORLD_H = 96, WORLD_D = 96;
const ISLAND_MIN = 24, ISLAND_MAX = 72; // island x,z in [24,72)
const ISLAND_BOTTOM = 56; // underside face y of the island

function idx(x, y, z) { return (y * WORLD_D + z) * WORLD_W + x; }

function createWorld(seed) {
  const data = new Uint8Array(WORLD_W * WORLD_H * WORLD_D);
  const rand = mulberry32(seed);
  const n = makeNoise2D(seed);
  const heights = new Int16Array(WORLD_W * WORLD_D);
  const get = (x, y, z) => {
    if (x < 0 || x >= WORLD_W || y < 0 || y >= WORLD_H || z < 0 || z >= WORLD_D) return BLOCK.AIR;
    return data[idx(x, y, z)];
  };
  const set = (x, y, z, v) => {
    if (x < 0 || x >= WORLD_W || y < 0 || y >= WORLD_H || z < 0 || z >= WORLD_D) return;
    data[idx(x, y, z)] = v;
  };
  const isSolid = (x, y, z) => {
    const b = get(x, y, z);
    return b !== BLOCK.AIR && !(BLOCK_DEFS[b] && BLOCK_DEFS[b].water);
  };

  // ---- ground-world heightmap ----
  for (let x = 0; x < WORLD_W; x++) {
    for (let z = 0; z < WORLD_D; z++) {
      let h = 16 + Math.round(n.fbm(x * 0.045, z * 0.045, 3) * 3 + n.fbm(x * 0.013 + 40, z * 0.013 + 40, 2) * 2);
      // lake bowl near (70,70)
      const dl = Math.hypot(x - 70, z - 70);
      if (dl < 11) h -= Math.round((1 - dl / 11) * 5);
      h = clamp(h, 11, 22);
      heights[z * WORLD_W + x] = h;
      for (let y = 0; y <= h; y++) {
        let b = BLOCK.SLATE;
        if (y === h) b = BLOCK.DUSKGRASS;
        else if (y >= h - 3) b = BLOCK.COPPERDIRT;
        set(x, y, z, b);
      }
      if (dl < 11 && h < 12) { for (let y = h + 1; y <= 12; y++) set(x, y, z, BLOCK.TEALWATER); }
    }
  }
  // ---- amber clusters + glow-shrooms on the surface ----
  for (let i = 0; i < 46; i++) {
    const x = 3 + Math.floor(rand() * 90), z = 3 + Math.floor(rand() * 90);
    const h = heights[z * WORLD_W + x];
    if (get(x, h, z) === BLOCK.DUSKGRASS) set(x, h, z, BLOCK.AMBER);
    if (rand() < 0.5 && get(x, h - 1, z) === BLOCK.COPPERDIRT) set(x, h - 1, z, BLOCK.AMBER);
  }
  for (let i = 0; i < 70; i++) {
    const x = 2 + Math.floor(rand() * 92), z = 2 + Math.floor(rand() * 92);
    const h = heights[z * WORLD_W + x];
    if (get(x, h, z) === BLOCK.DUSKGRASS && get(x, h + 1, z) === BLOCK.AIR) set(x, h + 1, z, BLOCK.SHROOM);
  }

  // ---- mine shaft at (20,20): 3x3 shaft down to a chamber, spiral slate steps ----
  const SX = 20, SZ = 20;
  const surfaceH = heights[SZ * WORLD_W + SX];
  for (let y = 4; y <= surfaceH; y++)
    for (let dx = 0; dx < 3; dx++) for (let dz = 0; dz < 3; dz++) set(SX + dx, y, SZ + dz, BLOCK.AIR);
  // spiral steps: one step block per level, rotating corners
  const stepPos = [[0, 0], [2, 0], [2, 2], [0, 2]];
  for (let y = 4; y <= surfaceH; y++) {
    const s = stepPos[(y - 4) % 4];
    set(SX + s[0], y, SZ + s[1], BLOCK.SLATE);
  }
  // bottom chamber 7x5x7 hollow, amber veins, shard 1 floats at its heart
  for (let x = SX - 2; x <= SX + 4; x++) for (let z = SZ - 2; z <= SZ + 4; z++) for (let y = 3; y <= 5; y++) {
    if (x === SX - 2 || x === SX + 4 || z === SZ - 2 || z === SZ + 4 || y === 3) {
      if (rand() < 0.25) set(x, y, z, BLOCK.AMBER); else if (get(x, y, z) === BLOCK.AIR) set(x, y, z, BLOCK.SLATE);
    } else set(x, y, z, BLOCK.AIR);
  }
  const shard1 = { x: SX + 1.5, y: 4.6, z: SZ + 1.5 };

  // ---- starter stair-tower ruin near spawn (48,30): helps the player reach the Still Line ----
  let ty = heights[30 * WORLD_W + 48];
  for (let s = 0; s < 14; s++) { set(46, ty + 1 + s, 30 + Math.floor(s / 2), BLOCK.SLATE); }
  // (a broken stair the player finishes by placing blocks)

  // ---- the Undertop: sky-island hanging above, underside at y=56 ----
  for (let x = ISLAND_MIN; x < ISLAND_MAX; x++) {
    for (let z = ISLAND_MIN; z < ISLAND_MAX; z++) {
      const dx = (x - 47.5) / 24, dz = (z - 47.5) / 24;
      const r = Math.hypot(dx, dz);
      if (r > 1) continue;
      const top = 63 - Math.round(r * r * 4) + Math.round(n.fbm(x * 0.09, z * 0.09, 2) * 1.5);
      for (let y = ISLAND_BOTTOM; y <= top; y++) set(x, y, z, y === ISLAND_BOTTOM ? BLOCK.DUSKGRASS : BLOCK.SKYSTONE);
      // hanging drips below the underside
      if (n.fbm(x * 0.21 + 9, z * 0.21 + 9, 2) > 0.45) {
        const len = 1 + Math.floor(rand() * 2);
        for (let d = 1; d <= len; d++) set(x, ISLAND_BOTTOM - d, z, BLOCK.SKYSTONE);
      }
    }
  }
  // ---- Down-trees: trunks grow DOWN from the underside, leaves below ----
  function downTree(cx, cz, len, leafR) {
    for (let d = 1; d <= len; d++) set(cx, ISLAND_BOTTOM - d, cz, BLOCK.DOWNWOOD);
    const ly = ISLAND_BOTTOM - len;
    for (let dx = -leafR; dx <= leafR; dx++) for (let dz = -leafR; dz <= leafR; dz++) for (let dy = 0; dy <= 1; dy++) {
      if (Math.abs(dx) + Math.abs(dz) + dy > leafR + 1) continue;
      if (get(cx + dx, ly - dy, cz + dz) === BLOCK.AIR) set(cx + dx, ly - dy, cz + dz, BLOCK.DOWNLEAF);
    }
  }
  const treeSpots = [[32, 32], [32, 62], [62, 32], [62, 62], [38, 48], [58, 48], [48, 36], [48, 60]];
  for (const [tx, tz] of treeSpots) downTree(tx, tz, 4 + Math.floor(rand() * 3), 2);
  // great Down-Tree at the center: 2x2 trunk down to y=49, big leaf crown, hollow with shard 2
  for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++)
    for (let y = 49; y <= 55; y++) set(47 + dx, y, 47 + dz, BLOCK.DOWNWOOD);
  for (let dx = -4; dx <= 5; dx++) for (let dz = -4; dz <= 5; dz++) for (let dy = 0; dy <= 2; dy++) {
    if (Math.abs(dx - 0.5) + Math.abs(dz - 0.5) + dy * 1.5 > 5.5) continue;
    const x = 47 + dx, y = 48 - dy, z = 47 + dz;
    if (get(x, y, z) === BLOCK.AIR) set(x, y, z, BLOCK.DOWNLEAF);
  }
  // hollow inside the crown: carve 3x3x2 air at y=47..48, shard 2 floats there
  for (let dx = 0; dx < 3; dx++) for (let dz = 0; dz < 3; dz++) for (let y = 47; y <= 48; y++) set(46 + dx, y, 46 + dz, BLOCK.AIR);
  const shard2 = { x: 47.5, y: 47.6, z: 47.5 };
  // hanging ledge steps down the trunk (flipped-mode platforms)
  set(45, 53, 47, BLOCK.SKYSTONE); set(45, 53, 48, BLOCK.SKYSTONE);
  set(50, 51, 47, BLOCK.SKYSTONE); set(50, 51, 48, BLOCK.SKYSTONE);
  set(46, 49, 50, BLOCK.SKYSTONE); set(47, 49, 50, BLOCK.SKYSTONE);
  // Skyheart: amber core hanging beneath the peak, shard 3 in its heart
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy <= 1; dy++) {
    if (Math.abs(dx) + Math.abs(dz) + dy > 2) continue;
    set(47 + dx, 45 - dy, 47 + dz, BLOCK.AMBER);
  }
  set(47, 44, 47, BLOCK.AIR); set(48, 44, 47, BLOCK.AIR); set(47, 44, 48, BLOCK.AIR); set(48, 44, 48, BLOCK.AIR);
  set(47, 45, 47, BLOCK.AIR); set(48, 45, 47, BLOCK.AIR); set(47, 45, 48, BLOCK.AIR); set(48, 45, 48, BLOCK.AIR);
  const shard3 = { x: 47.5, y: 44.6, z: 47.5 };
  // ledge under the Skyheart so the player can stand beneath it (flipped)
  set(46, 43, 47, BLOCK.SKYSTONE); set(47, 43, 47, BLOCK.SKYSTONE); set(48, 43, 47, BLOCK.SKYSTONE);
  set(46, 43, 48, BLOCK.SKYSTONE); set(47, 43, 48, BLOCK.SKYSTONE); set(48, 43, 48, BLOCK.SKYSTONE);
  // up-waterfall sources: teal water blocks at the island rim (they read as rising falls with particles)
  for (const [wx, wz] of [[26, 40], [68, 54], [40, 68], [54, 26]]) set(wx, ISLAND_BOTTOM, wz, BLOCK.TEALWATER);

  // ---- Beacon at ground center (48,48): Beaconstone pillar + pad ----
  const bh = heights[48 * WORLD_W + 48];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) set(48 + dx, bh + 1, 48 + dz, BLOCK.BEACONSTONE);
  set(48, bh + 2, 48, BLOCK.BEACONSTONE);
  set(48, bh + 3, 48, BLOCK.AMBER);
  const beacon = { x: 48.5, y: bh + 4, z: 48.5, baseY: bh + 1 };

  return { data, get, set, isSolid, heights, seed, shard1, shard2, shard3, beacon,
    spawn: { x: 48.5, y: heights[30 * WORLD_W + 48] + 2.2, z: 30.5, yaw: Math.PI } };
}

// ---- chunk mesher: 16x16 columns, full height; face culling + per-face shade + noise ----
const CHUNK = 16;
const FACES = [
  { dir: [-1, 0, 0], shade: 0.8, corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]] },
  { dir: [1, 0, 0], shade: 0.8, corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]] },
  { dir: [0, -1, 0], shade: 0.55, corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]] },
  { dir: [0, 1, 0], shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]] },
  { dir: [0, 0, -1], shade: 0.7, corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, 0, 1], shade: 0.7, corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] },
];
function faceVisible(world, x, y, z, face, selfWater) {
  const nb = world.get(x + face.dir[0], y + face.dir[1], z + face.dir[2]);
  if (nb === BLOCK.AIR) return true;
  const nbDef = BLOCK_DEFS[nb];
  if (selfWater) return false; // water faces only against air
  if (nbDef && nbDef.water) return true; // solid against water: show the face
  return false;
}
function buildChunkGeometry(world, cx, cz) {
  const pos = [], nor = [], col = [], idxs = [];
  const wpos = [], wnor = [], wcol = [], widxs = [];
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  for (let x = x0; x < x0 + CHUNK; x++) for (let z = z0; z < z0 + CHUNK; z++) for (let y = 0; y < WORLD_H; y++) {
    const b = world.get(x, y, z);
    if (b === BLOCK.AIR) continue;
    const def = BLOCK_DEFS[b];
    if (!def) continue;
    const isWater = !!def.water;
    for (const f of FACES) {
      if (!faceVisible(world, x, y, z, f, isWater)) continue;
      const arr = isWater ? { p: wpos, n: wnor, c: wcol, i: widxs } : { p: pos, n: nor, c: col, i: idxs };
      const base = arr.p.length / 3;
      // per-face color noise from block coords + face dir
      const nz = 0.9 + 0.2 * Math.abs(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + f.dir[0] * 3 + f.dir[1] * 5 + f.dir[2] * 7));
      const bright = def.bright ? 1.25 : 1;
      for (const c of f.corners) {
        arr.p.push(x + c[0], y + c[1], z + c[2]);
        arr.n.push(f.dir[0], f.dir[1], f.dir[2]);
        // subtle edge bevel: the two lower corners of a face read a touch darker
        const bevel = (c[1] === 0 && (f.dir[1] === 0)) ? 0.88 : 1.0;
        arr.c.push(
          clamp(def.color[0] / 255 * f.shade * nz * bright * bevel, 0, 1),
          clamp(def.color[1] / 255 * f.shade * nz * bright * bevel, 0, 1),
          clamp(def.color[2] / 255 * f.shade * nz * bright * bevel, 0, 1));
      }
      arr.i.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  }
  function geom(p, n, c, i) {
    if (i.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(i);
    return g;
  }
  return { opaque: geom(pos, nor, col, idxs), water: geom(wpos, wnor, wcol, widxs), tris: idxs.length / 3 + widxs.length / 3 };
}

// ---- voxel raycast (Amanatides & Woo DDA), max distance 6 ----
function raycastVoxel(world, origin, dir, maxDist) {
  let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
  const stepX = dir.x > 0 ? 1 : -1, stepY = dir.y > 0 ? 1 : -1, stepZ = dir.z > 0 ? 1 : -1;
  const tDeltaX = dir.x !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = dir.y !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = dir.z !== 0 ? Math.abs(1 / dir.z) : Infinity;
  let tMaxX = dir.x !== 0 ? ((stepX > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX) : Infinity;
  let tMaxY = dir.y !== 0 ? ((stepY > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY) : Infinity;
  let tMaxZ = dir.z !== 0 ? ((stepZ > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ) : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;
  for (let i = 0; i < 128; i++) {
    if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0; }
    else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0; }
    else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ; }
    if (t > maxDist) return null;
    const b = world.get(x, y, z);
    if (b !== BLOCK.AIR && !(BLOCK_DEFS[b] && BLOCK_DEFS[b].water)) {
      return { x, y, z, nx, ny, nz, block: b, dist: t };
    }
  }
  return null;
}
