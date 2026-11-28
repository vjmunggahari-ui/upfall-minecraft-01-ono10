// UPFALL game orchestration: renderer, sky, shards, Beacon, HUD, screens, shots, selftest.
'use strict';

const Game = {
  seed: 7, world: null, renderer: null, scene: null, camera: null,
  state: 'title', duskLeft: 300, duskTotal: 300,
  shardsGot: [false, false, false], mined: 0, placed: 0,
  hotbar: [BLOCK.DUSKGRASS, BLOCK.COPPERDIRT, BLOCK.SLATE, BLOCK.AMBER, BLOCK.DOWNWOOD, BLOCK.BEACONSTONE],
  selected: 0, chunkGroup: null, chunkMeshes: {}, totalTris: 0,
  shardMeshes: [], beaconBeam: null, beaconLight: null, lantern: null,
  stars: null, clouds: [], linePoints: null, fallPoints: [],
  clock: null, elapsed: 0, shotMode: null, selftestMode: false, beaconLit: false,
  titleAngle: 0,
};

const $ = (id) => document.getElementById(id);

function makeSkyDome() {
  const geo = new THREE.SphereGeometry(420, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, fog: false, depthWrite: false,
    uniforms: {},
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 top = vec3(0.106,0.078,0.251); vec3 mid = vec3(0.42,0.31,0.63); vec3 low = vec3(0.13,0.09,0.30); vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.6)) : mix(mid, low, pow(-h, 0.5)); gl_FragColor = vec4(c, 1.0); }',
  });
  return new THREE.Mesh(geo, mat);
}

Game.init = function (seed, opts) {
  opts = opts || {};
  this.seed = seed;
  this.shotMode = opts.shot || null;
  this.selftestMode = !!opts.selftest;
  const canvas = $('game');
  this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  this.renderer.setSize(window.innerWidth, window.innerHeight);
  this.renderer.outputEncoding = THREE.sRGBEncoding;
  this.scene = new THREE.Scene();
  this.scene.fog = new THREE.Fog(0x241a4d, 34, 175);
  this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 900);
  this.scene.add(this.camera);
  this.scene.add(new THREE.AmbientLight(0x8a7fd0, 0.6));
  const moonLight = new THREE.DirectionalLight(0xffc46b, 0.55);
  moonLight.position.set(60, 90, 260);
  this.scene.add(moonLight);
  this.lantern = new THREE.PointLight(0xffe9a8, 0.75, 15);
  this.camera.add(this.lantern);
  this.lantern.position.set(0, 0, 0);
  this.scene.add(makeSkyDome());
  this.buildMoon();
  this.buildClouds();
  this.buildStars();
  this.buildStillLine();
  this.buildWorld(seed);
  this.buildHotbar();
  this.wireInput();
  window.addEventListener('resize', () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  });
  this.clock = { last: performance.now() };
  if (this.shotMode) this.stageShot(this.shotMode);
  else if (this.selftestMode) { this.startPlaying(true); setTimeout(() => this.runSelftest(), 400); }
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - this.clock.last) / 1000);
    this.clock.last = now;
    this.elapsed += dt;
    this.tick(dt);
    this.renderer.render(this.scene, this.camera);
  };
  requestAnimationFrame(loop);
};

Game.buildMoon = function () {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(24, 40), new THREE.MeshBasicMaterial({ color: 0xffc46b, fog: false }));
  const glow = new THREE.Mesh(new THREE.CircleGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0xffb347, fog: false, transparent: true, opacity: 0.22 }));
  glow.position.z = -1;
  g.add(glow); g.add(disc);
  g.position.set(30, 72, 320);
  g.lookAt(48, 20, 48);
  this.scene.add(g);
};

Game.buildClouds = function () {
  const mat = new THREE.MeshLambertMaterial({ color: 0x6b4fa1, transparent: true, opacity: 0.5 });
  const rand = mulberry32(this.seed + 99);
  for (let i = 0; i < 18; i++) {
    const w = 14 + rand() * 22, d = 6 + rand() * 10;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), mat);
    m.position.set(-60 + rand() * 220, 68 + rand() * 22, -80 + rand() * 220);
    this.scene.add(m);
    this.clouds.push(m);
  }
};

Game.buildStars = function () {
  const rand = mulberry32(this.seed + 7);
  const n = 420, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const th = rand() * Math.PI * 2, ph = rand() * Math.PI * 0.42;
    const r = 390;
    pos[i * 3] = 48 + r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = 30 + r * Math.cos(ph);
    pos[i * 3 + 2] = 48 + r * Math.sin(ph) * Math.sin(th);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, transparent: true, opacity: 0.12, fog: false, sizeAttenuation: false }));
  this.scene.add(this.stars);
};

Game.buildStillLine = function () {
  const mk = (y, op) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(96, 96),
      new THREE.MeshBasicMaterial({ color: 0x7ae0c3, transparent: true, opacity: op, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(48, y, 48);
    this.scene.add(m);
    return m;
  };
  this.linePlane1 = mk(STILL_LINE_Y, 0.10);
  this.linePlane2 = mk(STILL_LINE_Y + 0.25, 0.06);
  // shimmer particles in the band
  const rand = mulberry32(this.seed + 31);
  const n = 260, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rand() * 96; pos[i * 3 + 1] = STILL_LINE_Y - 1 + rand() * 2; pos[i * 3 + 2] = rand() * 96;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  this.linePoints = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9ff5dd, size: 0.55, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  this.scene.add(this.linePoints);
  // up-waterfalls: particles rising from the island rim
  const sources = [[26, 40], [68, 54], [40, 68], [54, 26]];
  for (const [sx, sz] of sources) {
    const m = 34, p = new Float32Array(m * 3), vel = [];
    for (let i = 0; i < m; i++) {
      p[i * 3] = sx + (rand() - 0.5) * 1.6; p[i * 3 + 1] = 56 + rand() * 14; p[i * 3 + 2] = sz + (rand() - 0.5) * 1.6;
      vel.push(1.5 + rand() * 2.5);
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(gg, new THREE.PointsMaterial({ color: 0x2ec4b6, size: 1.4, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.scene.add(pts);
    this.fallPoints.push({ pts, vel, m });
  }
};

Game.buildWorld = function (seed) {
  this.world = createWorld(seed);
  // clear old chunk meshes
  if (this.chunkGroup) { this.scene.remove(this.chunkGroup); }
  this.chunkGroup = new THREE.Group();
  this.scene.add(this.chunkGroup);
  this.chunkMeshes = {};
  this.totalTris = 0;
  const opaqueMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const waterMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.62 });
  this.opaqueMat = opaqueMat; this.waterMat = waterMat;
  for (let cx = 0; cx < WORLD_W / CHUNK; cx++) for (let cz = 0; cz < WORLD_D / CHUNK; cz++) {
    this.rebuildChunk(cx, cz);
  }
  // shards
  for (const m of this.shardMeshes) this.scene.remove(m);
  this.shardMeshes = [];
  const shardDefs = [this.world.shard1, this.world.shard2, this.world.shard3];
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.55),
      new THREE.MeshBasicMaterial({ color: 0xffb347 }));
    mesh.position.set(shardDefs[i].x, shardDefs[i].y, shardDefs[i].z);
    this.scene.add(mesh);
    this.shardMeshes.push(mesh);
  }
  // beacon beam + light
  if (this.beaconBeam) this.scene.remove(this.beaconBeam);
  if (this.beaconLight) this.scene.remove(this.beaconLight);
  const b = this.world.beacon;
  this.beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 1.6, 70, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  this.beaconBeam.position.set(b.x, b.baseY + 35, b.z);
  this.scene.add(this.beaconBeam);
  this.beaconLight = new THREE.PointLight(0xffb347, 1.4, 46);
  this.beaconLight.position.set(b.x, b.y + 1, b.z);
  this.scene.add(this.beaconLight);
  this.beaconLit = false;
  playerReset(this.world);
  this.shardsGot = [false, false, false];
  this.mined = 0; this.placed = 0;
  this.duskLeft = this.duskTotal;
  this.updateShardsHud();
};

Game.rebuildChunk = function (cx, cz) {
  const key = cx + ',' + cz;
  const old = this.chunkMeshes[key];
  if (old) {
    for (const m of old) { this.chunkGroup.remove(m); if (m.geometry) m.geometry.dispose(); }
  }
  const built = buildChunkGeometry(this.world, cx, cz);
  const meshes = [];
  if (built.opaque) { const m = new THREE.Mesh(built.opaque, this.opaqueMat); this.chunkGroup.add(m); meshes.push(m); }
  if (built.water) { const m = new THREE.Mesh(built.water, this.waterMat); this.chunkGroup.add(m); meshes.push(m); }
  this.chunkMeshes[key] = meshes;
  this.totalTris = 0;
  for (const k in this.chunkMeshes) { /* recompute cheaply on demand instead */ }
};

Game.rebuildAround = function (x, z) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  this.rebuildChunk(cx, cz);
  if (x % CHUNK === 0 && cx > 0) this.rebuildChunk(cx - 1, cz);
  if (x % CHUNK === CHUNK - 1 && cx < WORLD_W / CHUNK - 1) this.rebuildChunk(cx + 1, cz);
  if (z % CHUNK === 0 && cz > 0) this.rebuildChunk(cx, cz - 1);
  if (z % CHUNK === CHUNK - 1 && cz < WORLD_D / CHUNK - 1) this.rebuildChunk(cx, cz + 1);
};

Game.buildHotbar = function () {
  const slots = $('slots');
  slots.innerHTML = '';
  this.hotbar.forEach((b, i) => {
    const d = document.createElement('div');
    d.className = 'slot' + (i === this.selected ? ' sel' : '');
    const c = BLOCK_DEFS[b].color;
    d.style.background = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
    d.title = BLOCK_DEFS[b].name;
    slots.appendChild(d);
  });
  $('blockname').textContent = BLOCK_DEFS[this.hotbar[this.selected]].name;
};

Game.selectSlot = function (i) {
  if (i < 0 || i >= this.hotbar.length) return;
  this.selected = i;
  this.buildHotbar();
};

Game.wireInput = function () {
  const canvas = $('game');
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault();
    PLAYER.keys[e.code] = true;
    if (e.code === 'Enter') {
      if (this.state === 'title') this.startPlaying(false);
      else if (this.state === 'paused') this.resume();
    }
    if (e.code === 'KeyR' && this.state !== 'title') this.reset(this.seed + 1);
    if (e.code === 'KeyM') { AudioSys.ensure(); AudioSys.setMuted(!AudioSys.muted); }
    if (e.code === 'KeyE' && this.state === 'playing') this.tryBeacon();
    if (e.code && e.code.indexOf('Digit') === 0) {
      const n = parseInt(e.code.slice(5), 10);
      if (n >= 1 && n <= 6) this.selectSlot(n - 1);
    }
  });
  window.addEventListener('keyup', (e) => { PLAYER.keys[e.code] = false; });
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && this.state === 'playing' && !this.shotMode && !this.selftestMode) {
      this.pause();
    }
  });
  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas && this.state === 'playing') {
      playerAddLook(e.movementX || 0, e.movementY || 0);
    }
  });
  canvas.addEventListener('click', () => {
    if (this.state === 'playing' && document.pointerLockElement !== canvas && !this.shotMode && !this.selftestMode) {
      AudioSys.ensure();
      canvas.requestPointerLock();
    }
  });
  canvas.addEventListener('mousedown', (e) => {
    if (this.state !== 'playing' || document.pointerLockElement !== canvas) return;
    if (e.button === 0) this.breakBlock();
    else if (e.button === 2) this.placeBlock();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
};

Game.startPlaying = function (silent) {
  $('title').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('end').classList.add('hidden');
  $('hud').classList.remove('hidden');
  this.state = 'playing';
  if (!silent && !this.shotMode && !this.selftestMode) {
    AudioSys.ensure();
    $('game').requestPointerLock();
  }
};

Game.pause = function () {
  if (this.state !== 'playing') return;
  this.state = 'paused';
  $('pause').classList.remove('hidden');
};
Game.resume = function () {
  if (this.state !== 'paused') return;
  $('pause').classList.add('hidden');
  this.state = 'playing';
  if (!this.shotMode && !this.selftestMode) $('game').requestPointerLock();
};

Game.reset = function (newSeed) {
  this.seed = newSeed;
  this.buildWorld(newSeed);
  $('end').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('hud').classList.remove('hidden');
  this.state = 'playing';
  this.updateHud();
};

Game.cameraForward = function () {
  const v = new THREE.Vector3();
  this.camera.getWorldDirection(v);
  return v;
};

Game.breakBlock = function () {
  const hit = raycastVoxel(this.world, playerEye(), this.cameraForward(), 6);
  if (!hit) return false;
  this.world.set(hit.x, hit.y, hit.z, BLOCK.AIR);
  this.rebuildAround(hit.x, hit.z);
  this.mined++;
  AudioSys.knock();
  this.updateHud();
  return true;
};

Game.placeBlock = function () {
  const hit = raycastVoxel(this.world, playerEye(), this.cameraForward(), 6);
  if (!hit) return false;
  const tx = hit.x + hit.nx, ty = hit.y + hit.ny, tz = hit.z + hit.nz;
  const cur = this.world.get(tx, ty, tz);
  if (cur !== BLOCK.AIR && !(BLOCK_DEFS[cur] && BLOCK_DEFS[cur].water)) return false;
  // do not place inside the player's own body
  const p = PLAYER.pos;
  if (tx + 1 > p.x - PLAYER.half && tx < p.x + PLAYER.half &&
      ty + 1 > p.y && ty < p.y + PLAYER.height &&
      tz + 1 > p.z - PLAYER.half && tz < p.z + PLAYER.half) return false;
  this.world.set(tx, ty, tz, this.hotbar[this.selected]);
  this.rebuildAround(tx, tz);
  this.placed++;
  AudioSys.thock();
  this.updateHud();
  return true;
};

Game.checkShardPickup = function () {
  const c = playerCenter();
  const defs = [this.world.shard1, this.world.shard2, this.world.shard3];
  for (let i = 0; i < 3; i++) {
    if (this.shardsGot[i]) continue;
    const dx = c.x - defs[i].x, dy = c.y - defs[i].y, dz = c.z - defs[i].z;
    if (dx * dx + dy * dy + dz * dz < 2.0 * 2.0) {
      this.shardsGot[i] = true;
      this.shardMeshes[i].visible = false;
      AudioSys.chime();
      this.updateShardsHud();
      this.updateHud();
    }
  }
};

Game.tryBeacon = function () {
  const c = playerCenter(), b = this.world.beacon;
  const d = Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z);
  if (d > 4.5) return false;
  const got = this.shardsGot.filter(Boolean).length;
  if (got < 3) { this.setHint('The Beacon needs 3 Sky Shards — you have ' + got + '.'); return false; }
  this.win();
  return true;
};

Game.win = function () {
  if (this.state !== 'playing') return;
  this.state = 'won';
  this.beaconLit = true;
  AudioSys.arpeggio();
  AudioSys.fanfare();
  if (document.pointerLockElement) document.exitPointerLock();
  const mm = Math.floor(this.duskLeft / 60), ss = Math.floor(this.duskLeft % 60);
  $('endtitle').textContent = 'THE BEACON BURNS AGAIN';
  $('endtext').textContent = 'Time left ' + mm + ':' + String(ss).padStart(2, '0') + '  ·  ' + this.mined + ' blocks mined  ·  all 3 Sky Shards home.';
  $('end').classList.remove('hidden');
};

Game.lose = function (reason) {
  if (this.state !== 'playing') return;
  this.state = 'lost';
  AudioSys.fallTone();
  AudioSys.drone();
  if (document.pointerLockElement) document.exitPointerLock();
  $('endtitle').textContent = reason === 'fell' ? 'YOU FELL' : 'THE LIGHT DIED';
  $('endtext').textContent = reason === 'fell'
    ? 'The void keeps what it catches. Press R to try again.'
    : 'Dusk ran out before the Beacon was lit. Press R to try again.';
  $('end').classList.remove('hidden');
};

Game.setHint = function (t) { $('hint').textContent = t; };

Game.updateShardsHud = function () {
  for (let i = 0; i < 3; i++) $('sh' + i).classList.toggle('got', this.shardsGot[i]);
  $('shardcount').textContent = this.shardsGot.filter(Boolean).length + '/3 shards';
};

Game.updateHud = function () {
  const mm = Math.floor(this.duskLeft / 60), ss = Math.floor(this.duskLeft % 60);
  $('dusktext').textContent = mm + ':' + String(ss).padStart(2, '0');
  $('duskfill').style.width = (this.duskLeft / this.duskTotal * 100) + '%';
  $('stats').textContent = 'mined ' + this.mined + ' · placed ' + this.placed;
  const c = playerCenter(), b = this.world.beacon;
  const db = Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z);
  const got = this.shardsGot.filter(Boolean).length;
  if (db < 6) this.setHint(got < 3 ? 'The Beacon needs 3 Sky Shards — you have ' + got + '.' : 'Press E to light the Beacon.');
  else if (!PLAYER.flipped && Math.abs(c.y - STILL_LINE_Y) < 5) this.setHint('Jump into the Still Line to flip — press F for a boost.');
  else if (PLAYER.flipped && got < 3) this.setHint('Upside down. The Down-Tree hollow and the Skyheart hide shards — mind the edges.');
  else if (!PLAYER.flipped) this.setHint('Mine copper and amber, then build a tower up to the shimmering Still Line.');
  else this.setHint('Walk off an edge to fall back up through the Still Line.');
};

Game.tick = function (dt) {
  // ambient motion always runs (clouds, shimmer, falls, shard pulse)
  for (const c of this.clouds) { c.position.x += dt * 0.7; if (c.position.x > 170) c.position.x = -80; }
  this.linePlane1.material.opacity = 0.08 + 0.04 * Math.sin(this.elapsed * 2.2);
  this.linePlane2.material.opacity = 0.05 + 0.03 * Math.sin(this.elapsed * 2.2 + 1.3);
  const lp = this.linePoints.geometry.attributes.position;
  for (let i = 0; i < lp.count; i++) { lp.array[i * 3] += Math.sin(this.elapsed + i) * 0.002; }
  lp.needsUpdate = true;
  for (const f of this.fallPoints) {
    const arr = f.pts.geometry.attributes.position.array;
    for (let i = 0; i < f.m; i++) {
      arr[i * 3 + 1] += f.vel[i] * dt;
      if (arr[i * 3 + 1] > 72) arr[i * 3 + 1] = 56;
    }
    f.pts.geometry.attributes.position.needsUpdate = true;
  }
  for (let i = 0; i < 3; i++) {
    const m = this.shardMeshes[i];
    if (!m.visible) continue;
    m.rotation.y += dt * 1.4;
    const s = 1 + 0.16 * Math.sin(this.elapsed * 3 + i * 2);
    m.scale.set(s, s, s);
  }
  if (this.beaconLit) {
    this.beaconBeam.material.opacity = Math.min(0.55, this.beaconBeam.material.opacity + dt * 0.4);
  }
  this.stars.material.opacity = 0.1 + 0.85 * (1 - this.duskLeft / this.duskTotal);

  if (this.state === 'title') {
    this.titleAngle += dt * 0.045;
    const r = 62;
    this.camera.position.set(48 + Math.cos(this.titleAngle) * r, 34 + Math.sin(this.titleAngle * 0.6) * 8, 48 + Math.sin(this.titleAngle) * r);
    this.camera.lookAt(48, 42, 48);
    this.camera.rotation.z = 0;
    return;
  }
  if (this.state === 'playing' && !this.shotMode) {
    playerUpdate(dt, this.world, {
      onFlip: (up) => { AudioSys.thoom(); },
      onVoid: () => this.lose('fell'),
    });
    this.duskLeft -= dt;
    if (this.duskLeft <= 0) { this.duskLeft = 0; this.lose('dusk'); }
    this.checkShardPickup();
    this.updateHud();
  }
  // camera follows the player in every non-title state
  const eye = playerEye();
  this.camera.position.copy(eye);
  this.camera.rotation.order = 'YXZ';
  this.camera.rotation.set(PLAYER.pitch, PLAYER.yaw, PLAYER.roll);
};

// ---- screenshot staging: ?shot=vista|flip|undertop|beacon&seed=N ----
Game.stageShot = function (shot) {
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  this.state = 'playing';
  const h = (x, z) => this.world.heights[z * WORLD_W + x];
  if (shot === 'vista') {
    PLAYER.pos.set(36.5, h(36, 10) + 2.0, 10.5);
    PLAYER.yaw = Math.PI + 0.28; PLAYER.pitch = 0.20; PLAYER.flipped = false; PLAYER.roll = 0;
    this.duskLeft = 260;
  } else if (shot === 'flip') {
    PLAYER.pos.set(48.5, 47.5, 10.5);
    PLAYER.yaw = Math.PI; PLAYER.pitch = 0.15; PLAYER.flipped = true; PLAYER.roll = 2.4;
    PLAYER.vel.set(0, 2, 0);
    this.duskLeft = 210;
  } else if (shot === 'undertop') {
    // a few placed blocks, as if the player has been building under the tree
    this.world.set(44, 55, 44, BLOCK.DUSKGRASS); this.world.set(45, 55, 44, BLOCK.DUSKGRASS);
    this.world.set(44, 55, 45, BLOCK.AMBER);
    this.rebuildAround(44, 44);
    PLAYER.pos.set(47.5, 54.2, 42.5);
    PLAYER.yaw = 2.94; PLAYER.pitch = -0.52; PLAYER.flipped = true; PLAYER.roll = Math.PI;
    this.shardsGot[1] = true; this.shardMeshes[1].visible = false;
    this.updateShardsHud();
    this.duskLeft = 150;
  } else if (shot === 'beacon') {
    this.beaconLit = true;
    this.beaconBeam.material.opacity = 0.55;
    this.shardsGot = [true, true, true];
    this.shardMeshes.forEach((m) => { m.visible = false; });
    this.updateShardsHud();
    PLAYER.pos.set(53.5, h(53, 53) + 2.0, 53.5);
    PLAYER.yaw = Math.PI / 4; PLAYER.pitch = 0.08; PLAYER.flipped = false; PLAYER.roll = 0;
    this.duskLeft = 95;
  }
  this.updateHud();
  // freeze the simulation: render the staged frame, then signal readiness
  const eye = playerEye();
  this.camera.position.copy(eye);
  this.camera.rotation.order = 'YXZ';
  this.camera.rotation.set(PLAYER.pitch, PLAYER.yaw, PLAYER.roll);
  setTimeout(() => { window.__shotReady = true; document.title = 'SHOT READY'; }, 900);
};

// ---- automated selftest: ?selftest=1 ----
Game.runSelftest = function () {
  const lines = [];
  const ok = (name, cond) => lines.push((cond ? 'PASS ' : 'FAIL ') + name);
  const div = $('selftest');
  div.classList.remove('hidden');
  try {
    ok('three loaded', typeof THREE !== 'undefined');
    ok('renderer context', !!this.renderer.getContext());
    let solid = 0, sky = 0;
    for (let i = 0; i < this.world.data.length; i++) {
      if (this.world.data[i] !== 0) solid++;
      if (this.world.data[i] === BLOCK.SKYSTONE) sky++;
    }
    ok('ground blocks > 50000 (got ' + solid + ')', solid > 50000);
    ok('island skystone > 3000 (got ' + sky + ')', sky > 3000);
    ok('shard1 in open chamber', this.world.get(21, 4, 21) === BLOCK.AIR && this.world.get(22, 4, 22) === BLOCK.AIR);
    ok('shard2 hollow open', this.world.get(47, 47, 47) === BLOCK.AIR);
    ok('shard3 pocket open', this.world.get(47, 44, 47) === BLOCK.AIR);
    // mine: aim down at the ground block under the player
    const h = this.world.heights[30 * WORLD_W + 48];
    PLAYER.pos.set(48.5, h + 2.2, 30.5); PLAYER.yaw = 0; PLAYER.pitch = -1.2; PLAYER.flipped = false;
    this.camera.position.copy(playerEye());
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(PLAYER.pitch, PLAYER.yaw, 0);
    const before = this.mined;
    const preHit = raycastVoxel(this.world, playerEye(), this.cameraForward(), 6);
    ok('mine raycast hits a block', !!preHit);
    const hitOk = this.breakBlock();
    ok('mine breaks a block (mined ' + before + '->' + this.mined + ')', hitOk && this.mined === before + 1);
    const broke = preHit ? this.world.get(preHit.x, preHit.y, preHit.z) : -1;
    ok('mined cell is now air', broke === BLOCK.AIR);
    if (preHit) { this.world.set(preHit.x, preHit.y, preHit.z, preHit.block); this.rebuildAround(preHit.x, preHit.z); }
    // place: put a block in the air cell just broken open above ground
    this.selectSlot(2);
    PLAYER.pos.set(48.5, h + 2.2, 32.5); PLAYER.yaw = Math.PI; PLAYER.pitch = -0.5;
    this.camera.position.copy(playerEye());
    this.camera.rotation.set(PLAYER.pitch, PLAYER.yaw, 0);
    const placedOk = this.placeBlock();
    ok('place sets a block', placedOk && this.placed === 1);
    // flip both ways
    PLAYER.pos.set(48.5, 46.0, 30.5); PLAYER.vel.set(0, 14, 0); PLAYER.flipped = false;
    let steps = 0;
    while (!PLAYER.flipped && steps++ < 240) playerUpdate(1 / 60, this.world, { onFlip: () => {}, onVoid: () => {} });
    ok('flip up through Still Line', PLAYER.flipped);
    PLAYER.vel.set(0, -14, 0);
    steps = 0;
    while (PLAYER.flipped && steps++ < 240) playerUpdate(1 / 60, this.world, { onFlip: () => {}, onVoid: () => {} });
    ok('flip back down through Still Line', !PLAYER.flipped);
    // shards: teleport the player center onto each shard
    const defs = [this.world.shard1, this.world.shard2, this.world.shard3];
    for (let i = 0; i < 3; i++) {
      PLAYER.pos.set(defs[i].x, defs[i].y - 0.9, defs[i].z);
      PLAYER.vel.set(0, 0, 0);
      this.checkShardPickup();
    }
    ok('all 3 shards collected', this.shardsGot.every(Boolean));
    // beacon win
    const b = this.world.beacon;
    PLAYER.pos.set(b.x, b.baseY + 1.5, b.z + 2.5);
    const won = this.tryBeacon();
    ok('beacon lights with 3 shards (state=' + this.state + ')', won && this.state === 'won');
    // void lose
    this.reset(this.seed + 5);
    PLAYER.pos.set(48.5, -20, 48.5);
    playerUpdate(1 / 60, this.world, { onFlip: () => {}, onVoid: () => this.lose('fell') });
    ok('void fall loses', this.state === 'lost');
    // dusk lose
    this.reset(this.seed + 6);
    this.duskLeft = 0.05;
    this.duskLeft -= 0.1;
    if (this.duskLeft <= 0) this.lose('dusk');
    ok('dusk timeout loses', this.state === 'lost');
    // restart restores play
    this.reset(this.seed + 7);
    ok('restart restores playing, 0 shards, 0 mined', this.state === 'playing' && !this.shardsGot.some(Boolean) && this.mined === 0);
  } catch (e) {
    lines.push('FAIL exception: ' + e.message);
  }
  const passed = lines.filter((l) => l.indexOf('PASS') === 0).length;
  const total = lines.length;
  const text = 'SELFTEST ' + passed + '/' + total + (passed === total ? ' ALL PASS' : ' FAILURES') + '\n' + lines.join('\n');
  div.textContent = text;
  document.title = 'SELFTEST ' + passed + '/' + total;
  window.__selftest = text;
};
