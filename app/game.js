"use strict";

/* Turkey Run — The Great Escape
 * A tiny, deterministic canvas runner. Everything in the scene is drawn here.
 */

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d", { alpha: false });
const hud = document.getElementById("hud");
const scoreEl = document.getElementById("score-val");
const cornEl = document.getElementById("corn-val");
const bestEl = document.getElementById("best-val");
const heartEls = Array.from(document.querySelectorAll(".heart"));
const titleScreen = document.getElementById("title-screen");
const pauseScreen = document.getElementById("pause-screen");
const overScreen = document.getElementById("over-screen");
const finalScoreEl = document.getElementById("final-score");
const finalCornEl = document.getElementById("final-corn");
const finalBestEl = document.getElementById("final-best");
const newBestEl = document.getElementById("new-best");
const muteBtn = document.getElementById("mute-btn");
const pauseBtn = document.getElementById("pause-btn");
const playBtn = document.getElementById("play-btn");
const resumeBtn = document.getElementById("resume-btn");
const restartBtn = document.getElementById("restart-btn-1");
const againBtn = document.getElementById("again-btn");

const W = 960;
const H = 540;
const GROUND_Y = 430;
const GRAVITY = 1850;
const JUMP_VY = -690;
const DOUBLE_VY = -570;
const COYOTE_TIME = 0.08;
const BUFFER_TIME = 0.10;
const PLAYER_X = 170;
const RUNNER_H = 118;
const MASTER_VOLUME = .2;

let dpr = 1;
let state = "title";
let lastTime = 0;
let worldTime = 0;
let attractDistance = 0;
let distance = 0;
let corn = 0;
let best = Number.parseInt(safeStorageGet("turkey-run-best", "0"), 10) || 0;
let speed = 5.2 * 60;
let spawnDistance = 0;
let spawnGap = 300;
let hearts = 3;
let shield = 0;
let invincible = 0;
let gameOverTimer = 0;
let overDelay = 0;
let shake = 0;
let newBest = false;
let runSeed = 0;
let rng = mulberry32(1);
let fxRng = mulberry32(2);
let audioStarted = false;
let muted = safeStorageGet("turkey-run-muted", "0") === "1";
let audioCtx = null;
let masterGain = null;
let titleJinglePlayed = false;
let domCache = { score: -1, corn: -1, best: -1, hearts: -1 };
let touchSide = null;
let runDustTimer = 0;
let leafSpawnTimer = 0;
let nextRampCallout = 250;
let rampCalloutTimer = 0;
let rampCalloutDistance = 0;

const keys = { jump: false, duck: false };
const pressed = { jump: false, duck: false };
let jumpBuffer = 0;
let coyote = 0;
let jumps = 0;

const player = {
  x: PLAYER_X, y: GROUND_Y - RUNNER_H, vy: 0,
  w: 100, h: RUNNER_H, onGround: true, ducking: false,
  bob: 0, tilt: 0, wing: 0, glide: false, squash: 0,
};

const obstacles = [];
const pickups = [];
const particles = [];
const leaves = [];
const clouds = [
  { x: 130, y: 112, s: 1.0, v: 7, kind: 0 }, { x: 560, y: 78, s: .72, v: 11, kind: 0 },
  { x: 860, y: 150, s: .85, v: 5, kind: 1 }, { x: 350, y: 180, s: .52, v: 14, kind: 1 },
];

function mulberry32(seed) {
  return function next() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function rand(a = 0, b = 1) { return a + (b - a) * rng(); }
function fxRand(a = 0, b = 1) { return a + (b - a) * fxRng(); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function safeStorageGet(key, fallback) {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch (_) {
    return fallback;
  }
}
function safeStorageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch (_) {
    // The game still works when storage is disabled or full.
  }
}
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

// ---------------------------------------------------------------------------
// Audio — WebAudio synth only
// ---------------------------------------------------------------------------
function ensureAudio() {
  if (audioStarted) {
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return;
  }
  audioStarted = true;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = muted ? 0 : MASTER_VOLUME;
    masterGain.connect(audioCtx.destination);
  } catch (_) { audioCtx = null; }
}
function tone(freq, duration, type = "sine", volume = .12, slide = 0) {
  if (!audioCtx || muted) return;
  const now = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, now);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + duration);
  g.gain.setValueAtTime(0.001, now);
  g.gain.exponentialRampToValueAtTime(volume, now + .012);
  g.gain.exponentialRampToValueAtTime(.001, now + duration);
  o.connect(g); g.connect(masterGain); o.start(now); o.stop(now + duration + .02);
}
function soundJump(doubleJump = false) { ensureAudio(); tone(doubleJump ? 720 : 440, .12, "triangle", .17, doubleJump ? 260 : 140); }
function soundCorn(golden = false) { ensureAudio(); tone(golden ? 980 : 760, .16, "sine", .14, 130); }
function soundHit() { ensureAudio(); tone(125, .22, "sawtooth", .18, -70); }
function soundOver() { ensureAudio(); tone(420, .22, "triangle", .15, -180); setTimeout(() => tone(220, .32, "triangle", .13, -100), 120); }
function playTitleJingle() {
  if (titleJinglePlayed) return;
  titleJinglePlayed = true; ensureAudio();
  [392, 494, 587, 784].forEach((f, i) => setTimeout(() => tone(f, .13, "sine", .12), i * 110));
}
function toggleMute() {
  muted = !muted; safeStorageSet("turkey-run-muted", muted ? "1" : "0");
  if (masterGain) masterGain.gain.value = muted ? 0 : MASTER_VOLUME;
  muteBtn.textContent = muted ? "Sound: off" : "Sound: on";
  muteBtn.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
}
muteBtn.textContent = muted ? "Sound: off" : "Sound: on";

// ---------------------------------------------------------------------------
// Small drawing primitives
// ---------------------------------------------------------------------------
function rr(x, y, w, h, r, fill, stroke, line = 1) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = line; ctx.strokeStyle = stroke; ctx.stroke(); }
}
function ellipse(x, y, rx, ry, fill, stroke, line = 1) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = line; ctx.strokeStyle = stroke; ctx.stroke(); }
}
function line(x1, y1, x2, y2, stroke, width = 1) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke();
}
function polygon(points, fill, stroke, width = 1) {
  ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------
function burst(x, y, kind, count, color) {
  for (let i = 0; i < count; i++) {
    if (particles.length >= 170) particles.shift();
    const angle = fxRand(-Math.PI, Math.PI);
    const power = fxRand(35, 150);
    particles.push({ x, y, vx: Math.cos(angle) * power, vy: Math.sin(angle) * power - 30,
      life: fxRand(.35, .8), max: .8, size: fxRand(2, 6), kind, color: color || "#f7d49a", rot: fxRand(0, 6), spin: fxRand(-5, 5) });
  }
}
function dust(x, y, count = 4) {
  for (let i = 0; i < count; i++) {
    if (particles.length >= 170) particles.shift();
    particles.push({ x: x + fxRand(-12, 12), y: y + fxRand(-3, 3), vx: fxRand(-35, 10), vy: fxRand(-30, -8), life: fxRand(.25, .55), max: .55, size: fxRand(4, 9), kind: "dust", color: "#e8c28d", rot: 0, spin: 0 });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.kind === "dust" ? 30 : 280) * dt; p.rot += p.spin * dt;
  }
}
function drawParticles() {
  particles.forEach(p => {
    const a = clamp(p.life / p.max, 0, 1); ctx.save(); ctx.globalAlpha = a;
    if (p.kind === "spark") { ctx.translate(p.x, p.y); ctx.rotate(p.rot); line(-p.size, 0, p.size, 0, p.color, 1.5); line(0, -p.size, 0, p.size, p.color, 1.5); }
    else if (p.kind === "feather") { ctx.translate(p.x, p.y); ctx.rotate(p.rot); ellipse(0, 0, p.size * .45, p.size, p.color); line(0, -p.size, 0, p.size, "#fff1cf", .7); }
    else ellipse(p.x, p.y, p.size, p.size * .55, p.color);
    ctx.restore();
  });
}

function updateLeaves(dt) {
  leafSpawnTimer += dt;
  while (leafSpawnTimer >= .4) {
    leafSpawnTimer -= .4;
    if (leaves.length < 24) {
      leaves.push({
        x: fxRand(0, W), y: -12, baseX: 0, speed: fxRand(24, 54),
        sway: fxRand(12, 34), phase: fxRand(0, Math.PI * 2), frequency: fxRand(1.1, 2.3),
        rot: fxRand(-Math.PI, Math.PI), spin: fxRand(-1.8, 1.8), size: fxRand(4, 7),
        color: fxRand() < .5 ? "#c56b36" : "#d99a42", t: 0,
      });
      leaves[leaves.length - 1].baseX = leaves[leaves.length - 1].x;
    }
  }
  for (let i = leaves.length - 1; i >= 0; i--) {
    const leaf = leaves[i];
    leaf.t += dt;
    leaf.y += leaf.speed * dt;
    leaf.x = leaf.baseX + Math.sin(leaf.t * leaf.frequency + leaf.phase) * leaf.sway;
    leaf.rot += leaf.spin * dt;
    if (leaf.y > H + 16) leaves.splice(i, 1);
  }
}
function drawLeaves() {
  leaves.forEach(leaf => {
    ctx.save();
    ctx.translate(leaf.x, leaf.y);
    ctx.rotate(leaf.rot);
    ellipse(0, 0, leaf.size, leaf.size * .55, leaf.color);
    line(-leaf.size * .65, 0, leaf.size * .65, 0, "#f2c276aa", .8);
    ctx.restore();
  });
}
function drawRampCallout() {
  if (rampCalloutTimer <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(rampCalloutTimer / 1.2, 0, 1);
  rr(W / 2 - 112, 22, 224, 42, 21, "#ffe5b8", "#b96940", 2);
  ctx.fillStyle = "#603a34";
  ctx.font = "bold 18px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${rampCalloutDistance} m — faster!`, W / 2, 43);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Background and world art
// ---------------------------------------------------------------------------
function drawBackground(scroll) {
  drawSky();
  drawSun();
  drawCloudLayer(scroll * .22, 0, "#ffe0c044");
  drawCloudLayer(scroll * .08, 1, "#4c365c55");
  drawFarHills(scroll * .11);
  drawFarm(-((scroll * .22) % 1200) - 120);
  drawFence(scroll * .85);
  drawGround(scroll);
}

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#3c2755");
  sky.addColorStop(.22, "#77456a");
  sky.addColorStop(.47, "#b95c62");
  sky.addColorStop(.72, "#ef9966");
  sky.addColorStop(1, "#f7bf79");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // A faint haze keeps the upper sky rich without hiding the silhouetted hills.
  const haze = ctx.createLinearGradient(0, 190, 0, 390);
  haze.addColorStop(0, "#f4a47400");
  haze.addColorStop(.55, "#ffc27b22");
  haze.addColorStop(1, "#ffd18b00");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 180, W, 220);
}

function drawSun() {
  const glow = ctx.createRadialGradient(690, 255, 4, 690, 255, 145);
  glow.addColorStop(0, "#fff2b8bb");
  glow.addColorStop(.42, "#ffd48244");
  glow.addColorStop(1, "#ffd48200");
  ctx.fillStyle = glow;
  ctx.fillRect(535, 100, 310, 310);

  ellipse(690, 255, 44, 44, "#ffd98b");
  ellipse(690, 255, 37, 37, "#ffe7a1");

  // Low, narrow bands make the sun feel warm and atmospheric.
  ctx.save();
  ctx.beginPath();
  ctx.arc(690, 255, 43, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 5; i++) {
    const y = 260 + i * 8;
    rr(644, y, 92, 3, 1, "#e8a66a55");
  }
  ctx.restore();
}

function drawFarHills(scroll) {
  const drift = ((scroll % 1200) + 1200) % 1200;
  for (let repeat = -1; repeat < 2; repeat++) {
    const x = repeat * 1200 - drift;
    polygon([
      [x - 40, 355], [x + 90, 282], [x + 210, 344], [x + 335, 260],
      [x + 485, 345], [x + 620, 275], [x + 760, 338], [x + 940, 250],
      [x + 1200, 344], [x + 1200, 430], [x - 40, 430],
    ], "#68435a");
  }

  const nearDrift = ((scroll * 1.55) % 1200 + 1200) % 1200;
  for (let repeat = -1; repeat < 2; repeat++) {
    const x = repeat * 1200 - nearDrift;
    polygon([
      [x - 40, 390], [x + 120, 318], [x + 250, 372], [x + 410, 300],
      [x + 560, 375], [x + 720, 304], [x + 920, 365], [x + 1200, 334],
      [x + 1200, 430], [x - 40, 430],
    ], "#49344b");
  }

  // A few farm-tree silhouettes add depth along the horizon.
  const treeDrift = (scroll * .15) % 1100;
  drawTreeSilhouette(wrapX(115 - treeDrift, 1100), 374, .7);
  drawTreeSilhouette(wrapX(420 - treeDrift, 1100), 366, .52);
  drawTreeSilhouette(wrapX(875 - treeDrift, 1100), 370, .65);
}

function wrapX(x, width) {
  return ((x % width) + width) % width;
}

function drawTreeSilhouette(x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  line(0, -6, 0, 34, "#443044", 7);
  ellipse(-12, -16, 20, 23, "#493346");
  ellipse(10, -26, 22, 27, "#54384d");
  ellipse(25, -10, 18, 20, "#493346");
  ctx.restore();
}

function drawGround(scroll) {
  const ground = ctx.createLinearGradient(0, GROUND_Y, 0, H);
  ground.addColorStop(0, "#855735");
  ground.addColorStop(.32, "#68452f");
  ground.addColorStop(1, "#3a281f");
  ctx.fillStyle = ground;
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

  // The sunlit lip separates the track from the distant fields.
  const lip = ctx.createLinearGradient(0, GROUND_Y - 3, 0, GROUND_Y + 9);
  lip.addColorStop(0, "#9c7448");
  lip.addColorStop(1, "#63452f00");
  ctx.fillStyle = lip;
  ctx.fillRect(0, GROUND_Y - 3, W, 12);

  drawGroundStones(scroll);
  drawGrassTufts(scroll);
  drawMotionStreaks(scroll);
}

function drawGroundStones(scroll) {
  for (let i = 0; i < 28; i++) {
    const x = ((i * 93 - scroll * 1.2) % 1000 + 1000) % 1000;
    const y = GROUND_Y + 28 + (i % 3) * 19;
    const width = 4 + (i % 3) * 2;
    ellipse(x, y, width, 2 + (i % 2), i % 2 ? "#b1784b99" : "#36282199");
    if (i % 4 === 0) {
      line(x - 7, y + 7, x - 2, y + 7, "#c38b5a66", 1);
    }
  }
}

function drawGrassTufts(scroll) {
  for (let i = 0; i < 32; i++) {
    const x = ((i * 57 - scroll * 1.5) % 1000 + 1000) % 1000;
    const sway = Math.sin(worldTime * 2 + i) * 2;
    const y = GROUND_Y + 7;
    line(x, y, x - 3 + sway, y - 9, "#5c8a4a", 2);
    line(x, y, x + 3 + sway, y - 10, "#6f9a52", 2);
    if (i % 3 === 0) {
      line(x - 1, y, x - 7 + sway, y - 5, "#769757", 1.5);
    }
  }
}

function drawMotionStreaks(scroll) {
  for (let i = 0; i < 12; i++) {
    const travel = scroll * (1.7 + i % 3 * .13);
    const x = ((i * 117 - travel) % 1100 + 1100) % 1100 - 70;
    const y = GROUND_Y + 14 + (i * 17) % 88;
    const length = 7 + i % 5 * 4;
    line(x, y, x + length, y, "#e5ae7655", 1);
  }
}
function drawCloudLayer(scroll, layer, color) {
  clouds.forEach(c => {
    if (c.kind !== layer) return;
    const x = ((c.x - scroll) % 1100 + 1100) % 1100 - 70;
    drawCloud(x, c.y, c.s, color, layer === 0);
  });
}

function drawCloud(x, y, scale, color, softLit) {
  ctx.save();
  ctx.globalAlpha = softLit ? .9 : .75;
  ellipse(x, y, 55 * scale, 19 * scale, color);
  ellipse(x - 30 * scale, y + 4 * scale, 30 * scale, 15 * scale, color);
  ellipse(x + 30 * scale, y + 5 * scale, 36 * scale, 16 * scale, color);
  ellipse(x - 8 * scale, y - 8 * scale, 27 * scale, 20 * scale, color);
  if (softLit) {
    line(x - 26 * scale, y - 9 * scale, x + 16 * scale, y - 13 * scale, "#fff0d044", 2 * scale);
  }
  ctx.restore();
}
function drawFarm(offset) {
  const x = offset + 650;
  const farmhouseY = 354;
  const barnY = 365;
  ctx.save();
  ctx.globalAlpha = .86;

  drawFarmhouse(x, farmhouseY);
  drawBarn(x + 118, barnY);
  drawSilo(x + 220, 347);
  drawWindmill(x + 154, 342);
  drawFarmHedge(x - 18, 403);

  ctx.restore();
}

function drawFarmhouse(x, y) {
  polygon([
    [x, y], [x + 90, y], [x + 90, y + 51], [x, y + 51],
  ], "#463142");
  polygon([
    [x - 10, y + 1], [x + 45, y - 35], [x + 101, y + 1],
  ], "#3e2b3b");

  // Gable inset and chimney.
  polygon([
    [x + 20, y - 1], [x + 45, y - 20], [x + 70, y - 1],
  ], "#654151");
  rr(x + 69, y - 29, 9, 22, 1, "#4b3444");
  line(x + 72, y - 29, x + 79, y - 29, "#b57170", 2);

  // Warm windows and a centered door catch the low sun.
  for (let i = 0; i < 3; i++) {
    const wx = x + 11 + i * 25;
    rr(wx, y + 13, 15, 19, 2, "#df9760", "#49313c", 1.5);
    line(wx + 7.5, y + 14, wx + 7.5, y + 31, "#754454", 1);
    line(wx + 1, y + 22, wx + 14, y + 22, "#754454", 1);
  }
  rr(x + 37, y + 31, 17, 20, 2, "#392934", "#67414a", 1);
  ellipse(x + 50, y + 41, 1.5, 1.5, "#e6a55b");
  line(x - 8, y + 2, x + 99, y + 2, "#b77a6b", 2);
}

function drawBarn(x, y) {
  polygon([
    [x, y], [x + 72, y], [x + 72, y + 40], [x, y + 40],
  ], "#5a2f32");
  polygon([
    [x - 10, y], [x + 36, y - 29], [x + 82, y],
  ], "#4a2630");
  polygon([
    [x + 24, y + 40], [x + 24, y + 13], [x + 36, y + 4],
    [x + 48, y + 13], [x + 48, y + 40],
  ], "#342632");
  line(x + 24, y + 15, x + 36, y + 24, "#87504b", 2);
  line(x + 48, y + 15, x + 36, y + 24, "#87504b", 2);
  line(x + 4, y + 8, x + 4, y + 38, "#88504a", 2);
  line(x + 68, y + 8, x + 68, y + 38, "#88504a", 2);
  rr(x + 57, y - 25, 9, 24, 1, "#3b2937");
  line(x - 6, y + 2, x + 78, y + 2, "#a56557", 2);
}

function drawSilo(x, y) {
  rr(x, y + 9, 30, 50, 5, "#554052");
  ellipse(x + 15, y + 9, 15, 8, "#715060");
  polygon([
    [x - 2, y + 10], [x + 15, y - 7], [x + 32, y + 10],
  ], "#744a56");
  line(x + 8, y + 17, x + 8, y + 54, "#936371", 1.5);
  line(x + 22, y + 17, x + 22, y + 54, "#3b2d41", 1.5);
}

function drawWindmill(x, y) {
  line(x, y, x, y + 66, "#2d2330", 5);
  line(x - 4, y + 8, x - 17, y + 66, "#6c4c51", 2);
  line(x + 4, y + 8, x + 17, y + 66, "#6c4c51", 2);

  const angle = worldTime * .6;
  for (let blade = 0; blade < 4; blade++) {
    const a = angle + blade * Math.PI / 2;
    const tipX = x + Math.cos(a) * 30;
    const tipY = y + Math.sin(a) * 30;
    const wingX = x + Math.cos(a + .14) * 24;
    const wingY = y + Math.sin(a + .14) * 24;
    line(x, y, tipX, tipY, "#e1a56d", 3);
    line(wingX, wingY, tipX + Math.cos(a + Math.PI / 2) * 5, tipY + Math.sin(a + Math.PI / 2) * 5, "#e1a56d", 2);
  }
  ellipse(x, y, 5, 5, "#f1c17c", "#463144", 1);
}

function drawFarmHedge(x, y) {
  ellipse(x + 22, y, 20, 12, "#3b483e");
  ellipse(x + 47, y - 4, 24, 15, "#455541");
  ellipse(x + 75, y, 22, 12, "#354637");
  ellipse(x + 106, y - 2, 21, 13, "#40513e");
}
function drawFence(scroll) {
  const offset = ((-scroll * .7) % 150 + 150) % 150;
  for (let x = offset - 80; x < W + 100; x += 150) {
    line(x, GROUND_Y - 34, x, GROUND_Y + 3, "#65432e", 5);
  }
  for (let x = offset - 80; x < W + 100; x += 150) {
    // Dark strands with a narrow glint read as farmhouse wire fence.
    line(x + 1, GROUND_Y - 24, x + 150, GROUND_Y - 24, "#4c3b3b", 1.4);
    line(x + 1, GROUND_Y - 9, x + 150, GROUND_Y - 9, "#55403a", 1.4);
    line(x + 1, GROUND_Y - 23, x + 150, GROUND_Y - 23, "#b5895d66", .7);
  }
}

// ---------------------------------------------------------------------------
// Turkey drawing
// ---------------------------------------------------------------------------
function drawTurkey(x, baseY, airborne, ducking, alpha = 1) {
  const bob = player.bob + (airborne ? 0 : Math.sin(worldTime * 11) * 2);
  const y = baseY + bob;
  const wingFlap = player.glide ? Math.sin(worldTime * 21) * .62 :
    airborne ? Math.sin(worldTime * 9) * .14 : Math.sin(worldTime * 13) * .08;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(player.tilt);
  ctx.scale(ducking ? 1.12 : 1, ducking ? .72 : 1);

  if (!airborne) {
    ellipse(-5, 10, ducking ? 55 : 54, 9, "#2d201e55");
  }

  drawTailFan();
  drawTurkeyBody();
  drawTurkeyNeck();
  drawTurkeyWing(wingFlap, airborne);
  drawTurkeyHead();
  drawTurkeyLegs(airborne, ducking);

  ctx.restore();
}

function drawTailFan() {
  const feathers = [
    { angle: 2.08, length: 52, color: "#9f402e", eye: "#efc36d" },
    { angle: 2.42, length: 60, color: "#c66b32", eye: "#f3cf77" },
    { angle: 2.75, length: 65, color: "#d58b35", eye: "#ffe08a" },
    { angle: 3.08, length: 64, color: "#8e3c2c", eye: "#f2c66d" },
    { angle: 3.42, length: 60, color: "#b9572e", eye: "#f4cf73" },
    { angle: 3.76, length: 52, color: "#93402b", eye: "#eebd62" },
  ];
  feathers.forEach((feather, index) => {
    drawTailFeather(feather, index);
  });
}

function drawTailFeather(feather, index) {
  const rootX = -34 + Math.abs(index - 2.5) * 3;
  const rootY = -19 + (index - 2.5) * 2;
  const tipX = rootX + Math.cos(feather.angle) * feather.length;
  const tipY = rootY + Math.sin(feather.angle) * feather.length;
  const sideX = Math.cos(feather.angle + Math.PI / 2) * 12;
  const sideY = Math.sin(feather.angle + Math.PI / 2) * 12;

  ctx.beginPath();
  ctx.moveTo(rootX, rootY);
  ctx.quadraticCurveTo(rootX - 16, rootY - 23, tipX, tipY);
  ctx.quadraticCurveTo(rootX + 11, rootY + 18, rootX, rootY);
  ctx.closePath();
  ctx.fillStyle = feather.color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#632e2a";
  ctx.stroke();

  line(rootX, rootY, tipX + sideX * .12, tipY + sideY * .12, "#f0bb6e88", 1.2);
  const eyeX = lerp(rootX, tipX, .48);
  const eyeY = lerp(rootY, tipY, .48);
  ellipse(eyeX, eyeY, 7, 9, feather.eye);
  ellipse(eyeX, eyeY, 3, 5, "#433047");
  ellipse(eyeX - 1, eyeY - 2, 1, 1.5, "#fff0c9");
}

function drawTurkeyBody() {
  const bodyGrad = ctx.createLinearGradient(-40, -55, 36, 35);
  bodyGrad.addColorStop(0, "#bd6d35");
  bodyGrad.addColorStop(.52, "#a44f30");
  bodyGrad.addColorStop(1, "#6c3229");
  ellipse(-3, -7, 47, 44, bodyGrad, "#542b27", 2);

  // A soft patch of chest feathers gives the body a rounded warm highlight.
  ctx.beginPath();
  ctx.moveTo(-14, -39);
  ctx.quadraticCurveTo(15, -50, 38, -19);
  ctx.quadraticCurveTo(30, 7, 5, 27);
  ctx.quadraticCurveTo(-15, 12, -14, -39);
  ctx.fillStyle = "#d88a43";
  ctx.fill();

  ellipse(-5, -1, 26, 27, "#c9793b44");
  for (let i = 0; i < 4; i++) {
    const rowY = -23 + i * 12;
    line(-24, rowY, -10, rowY + 4, "#e6a05466", 1.4);
  }
  ellipse(-31, -20, 6, 4, "#edb15a88");
}

function drawTurkeyNeck() {
  ctx.beginPath();
  ctx.moveTo(-27, -38);
  ctx.quadraticCurveTo(-18, -61, -1, -68);
  ctx.quadraticCurveTo(15, -74, 27, -55);
  ctx.lineTo(34, -30);
  ctx.quadraticCurveTo(19, -23, 12, -18);
  ctx.quadraticCurveTo(0, -36, -27, -38);
  ctx.closePath();
  const neck = ctx.createLinearGradient(-5, -74, 31, -28);
  neck.addColorStop(0, "#e6a34c");
  neck.addColorStop(.58, "#d3833e");
  neck.addColorStop(1, "#9d4d31");
  ctx.fillStyle = neck;
  ctx.fill();
  ctx.strokeStyle = "#63312a";
  ctx.lineWidth = 2;
  ctx.stroke();
  line(16, -58, 28, -42, "#f2bd66", 2);
}

function drawTurkeyWing(flap, airborne) {
  ctx.save();
  ctx.translate(17, -8);
  ctx.rotate(flap * (airborne ? 1 : .5));
  ellipse(0, 5, 27, 16, "#8e402d", "#582b29", 2);

  for (let feather = 0; feather < 4; feather++) {
    const offset = feather * 8 - 11;
    line(offset - 8, 0 + feather * 2, offset + 8, 8 + feather * 2, "#d2783c", 2.3);
  }
  line(-17, 2, 18, 9, "#e49a4b", 2);
  ctx.restore();
}

function drawTurkeyHead() {
  ellipse(25, -56, 23, 24, "#dd984b", "#63312a", 2);
  ellipse(35, -61, 5.3, 5.3, "#2b1d28");
  ellipse(36, -62, 1.8, 1.8, "#fff4d2");
  line(29, -72, 40, -70, "#71382d", 2.1);
  line(27, -68, 35, -70, "#71382d", 1.2);

  polygon([[43, -53], [65, -47], [43, -42]], "#f3c067", "#63312a", 2);
  line(45, -48, 60, -47, "#ffe198", 1);

  // The red snood swings just below the beak when the turkey runs.
  ctx.beginPath();
  ctx.moveTo(39, -52);
  ctx.bezierCurveTo(48, -49, 46, -37, 39, -32);
  ctx.bezierCurveTo(32, -35, 34, -45, 39, -52);
  ctx.fillStyle = "#bd3d36";
  ctx.fill();
  ellipse(34, -41, 5, 9, "#d54d3e");
  ellipse(37, -36, 3, 5, "#e25e45");
}

function drawTurkeyLegs(airborne, ducking) {
  if (airborne) {
    line(-13, 23, -22, 31, "#dc9b49", 4);
    line(-22, 31, -16, 34, "#dc9b49", 2.5);
    line(7, 25, 18, 32, "#dc9b49", 4);
    line(18, 32, 24, 30, "#dc9b49", 2.5);
    return;
  }

  const legY = ducking ? 20 : 34;
  const stride = ducking ? Math.sin(worldTime * 18) * 3 : Math.sin(worldTime * 16) * 9;
  line(-13, legY, -13 + stride, 49, "#dc9b49", 4);
  line(10, legY, 10 - stride, 49, "#dc9b49", 4);
  line(-20 + stride, 49, -7 + stride, 49, "#dc9b49", 3);
  line(3 - stride, 49, 17 - stride, 49, "#dc9b49", 3);
  line(-15 + stride, 45, -12 + stride, 49, "#f2c16b", 1);
  line(8 - stride, 45, 11 - stride, 49, "#f2c16b", 1);
}

// ---------------------------------------------------------------------------
// Entities and fair spawning
// ---------------------------------------------------------------------------
function resetRun() {
  const jumpOnStart = pressed.jump;
  distance = 0; corn = 0; hearts = 3; shield = 0; invincible = 0; gameOverTimer = 0; overDelay = 0; shake = 0; newBest = false;
  speed = 5.2 * 60;
  spawnDistance = 210;
  spawnGap = 300;
  runSeed = (Math.random() * 0xffffffff) >>> 0;
  rng = mulberry32(runSeed);
  fxRng = mulberry32(runSeed ^ 0x9e3779b9);
  obstacles.length = 0; pickups.length = 0; particles.length = 0;
  leaves.length = 0;
  leafSpawnTimer = 0;
  nextRampCallout = 250;
  rampCalloutTimer = 0;
  rampCalloutDistance = 0;
  player.y = GROUND_Y - RUNNER_H;
  player.vy = 0;
  player.onGround = true;
  player.ducking = false;
  player.glide = false;
  player.wing = 0;
  player.squash = 0;
  jumps = 0;
  coyote = 0;
  jumpBuffer = 0;
  runDustTimer = 0;
  keys.jump = jumpOnStart;
  keys.duck = false;
  pressed.jump = jumpOnStart;
  pressed.duck = false;
  syncHud(true); playTitleJingle();
}
function startGame() {
  if (state === "playing") return;
  ensureAudio();
  resetRun();
  state = "playing";
  titleScreen.hidden = true;
  pauseScreen.hidden = true;
  overScreen.hidden = true;
  hud.hidden = false;
}
function pauseGame() {
  if (state !== "playing") return;
  state = "paused";
  keys.jump = false;
  keys.duck = false;
  pressed.jump = false;
  pressed.duck = false;
  jumpBuffer = 0;
  pauseScreen.hidden = false;
}
function resumeGame() { if (state !== "paused") return; state = "playing"; pauseScreen.hidden = true; lastTime = performance.now(); ensureAudio(); }
function chooseObstacle() {
  const choices = ["fence", "hay", "farmer", "mud", "sign", "cornstalk"];
  return choices[Math.floor(rand(0, choices.length))];
}
function spawnObstacle(type, x = W + 100) {
  const common = { x, passed: false, hit: false, shadow: 0 };
  if (type === "fence") obstacles.push({ ...common, type, w: 86, h: 74, y: GROUND_Y - 73 });
  if (type === "hay") obstacles.push({ ...common, type, w: 72, h: 66, y: GROUND_Y - 64, rot: 0 });
  if (type === "farmer") obstacles.push({ ...common, type, w: 68, h: 142, y: GROUND_Y - 141 });
  if (type === "mud") obstacles.push({ ...common, type, w: 135, h: 14, y: GROUND_Y - 3 });
  if (type === "sign") obstacles.push({ ...common, type, w: 126, h: 102, y: GROUND_Y - 102 });
  if (type === "cornstalk") obstacles.push({ ...common, type, w: 68, h: 102, y: GROUND_Y - 101 });
}
function spawnPickup(type, x, y) { pickups.push({ type, x, y, baseY: y, t: rand(0, 6), w: type === "pie" ? 32 : 24, h: type === "pie" ? 24 : 34, got: false }); }
function spawnPattern() {
  const x = W + 90; const type = chooseObstacle(); spawnObstacle(type, x);
  const jumpType = ["fence", "hay", "mud", "cornstalk"].includes(type);
  if (rng() < .64) {
    const arcY = jumpType ? GROUND_Y - rand(120, 175) : GROUND_Y - rand(72, 110);
    spawnPickup(rng() < .13 ? "gold" : "corn", x + rand(12, 80), arcY);
  }
  if (rng() < .18) spawnPickup("pie", x + 250, GROUND_Y - rand(90, 150));
  spawnGap = clamp(rand(320, 440) - speed * .18, 250, 440);
}
function updateSpawns(dt) {
  spawnDistance -= speed * dt;
  if (spawnDistance <= 0) { spawnPattern(); spawnDistance = spawnGap; }
}
function moveEntities(dt) {
  const dx = speed * dt;
  obstacles.forEach(o => { o.x -= dx; if (o.type === "hay") o.rot += dt * 2.8; });
  pickups.forEach(p => { p.x -= dx; p.t += dt * 4; p.y = p.baseY + Math.sin(p.t) * 7; });
  while (obstacles.length && obstacles[0].x < -180) obstacles.shift();
  while (pickups.length && pickups[0].x < -80) pickups.shift();
}
function boxForPlayer() {
  return {
    x: PLAYER_X - 34,
    y: player.ducking ? GROUND_Y - 54 : player.y + 14,
    w: 68,
    h: player.ducking ? 49 : 99,
  };
}
function boxForObstacle(o) {
  if (o.type === "mud") {
    return { x: o.x - o.w / 2 + 12, y: GROUND_Y - 15, w: o.w - 24, h: 18 };
  }
  if (o.type === "sign") {
    // The board hangs above the road; ducking leaves a clear path underneath.
    return { x: o.x - 55, y: o.y + 7, w: 110, h: 35 };
  }
  if (o.type === "farmer") {
    // The net and hat read as height; the moving body gives a late jump window.
    return { x: o.x - 24, y: GROUND_Y - 112, w: 48, h: 106 };
  }
  return { x: o.x - o.w / 2 + 9, y: o.y + 8, w: o.w - 18, h: o.h - 10 };
}
function intersects(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function collectPickup(p) {
  p.got = true;
  if (p.type === "pie") {
    shield = 1;
    burst(p.x, p.y, "spark", 10, "#fff3a6");
  } else {
    const golden = p.type === "gold";
    corn += golden ? 5 : 1;
    burst(p.x, p.y, "spark", golden ? 10 : 6, golden ? "#fff3a6" : "#ffe4a6");
    soundCorn(golden);
  }
}
function handleCollisions() {
  const pb = boxForPlayer();
  pickups.forEach(p => { if (!p.got && intersects(pb, { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h })) collectPickup(p); });
  if (invincible > 0) return;
  for (const o of obstacles) {
    if (!o.hit && intersects(pb, boxForObstacle(o))) { o.hit = true; takeHit(); break; }
  }
}
function takeHit() {
  if (shield) { shield = 0; invincible = .65; burst(PLAYER_X, player.y + 25, "feather", 7, "#f4d08e"); soundHit(); shake = 5; return; }
  hearts--; invincible = 1.2; shake = 8; burst(PLAYER_X, player.y + 20, "feather", 15, "#f1d3a0"); soundHit();
  if (hearts <= 0) {
    state = "over";
    gameOverTimer = .6;
    overDelay = .7;
    soundOver();
  }
}

// ---------------------------------------------------------------------------
// Physics and input actions
// ---------------------------------------------------------------------------
function requestJump() { jumpBuffer = BUFFER_TIME; }
function doJump() {
  if (player.onGround || coyote > 0) { player.vy = JUMP_VY; player.onGround = false; coyote = 0; jumps = 1; soundJump(); burst(PLAYER_X - 20, player.y + 49, "dust", 4, "#e6bd83"); return true; }
  if (jumps < 2) { player.vy = DOUBLE_VY; jumps = 2; soundJump(true); player.wing = 1; burst(PLAYER_X - 4, player.y + 12, "feather", 7, "#fff0c6"); return true; }
  return false;
}
function updatePlayer(dt) {
  if (pressed.jump) requestJump();
  pressed.jump = false;
  pressed.duck = false;

  if (jumpBuffer > 0) {
    jumpBuffer -= dt;
    if (doJump()) jumpBuffer = 0;
  }

  // Ducking changes the collision posture, never the ground anchor.
  player.ducking = keys.duck && player.onGround;
  const wasAir = !player.onGround;
  if (!player.onGround) {
    player.glide = keys.jump && player.vy > 40 && jumps > 0;
    const gravityScale = player.glide ? .34 : 1;
    player.vy += GRAVITY * dt * gravityScale;

    if (player.glide) {
      player.vy = Math.min(player.vy, 115);
      player.wing = Math.sin(worldTime * 20) * .5 + .5;
      if (fxRand() < .35) {
        burst(PLAYER_X - 28, player.y + 24, "feather", 1, "#ffe8bd");
      }
    }
  } else {
    player.glide = false;
    player.vy = 0;
    coyote = COYOTE_TIME;
  }

  if (keys.duck && !player.onGround) {
    player.vy += 470 * dt;
  }

  player.y += player.vy * dt;
  const floor = GROUND_Y - RUNNER_H;
  if (player.y >= floor) {
    if (wasAir) {
      player.squash = .18;
      burst(PLAYER_X - 12, GROUND_Y - 4, "dust", 5);
    }
    player.y = floor;
    player.vy = 0;
    player.onGround = true;
    jumps = 0;
  } else {
    if (player.onGround) coyote = COYOTE_TIME;
    player.onGround = false;
    coyote = Math.max(0, coyote - dt);
  }

  player.squash = Math.max(0, player.squash - dt);
  player.bob = player.squash > 0 ? Math.sin(player.squash * 25) * 2 : 0;
  player.tilt = clamp(player.vy / 2400, -.18, .22);

  if (player.onGround && state === "playing") {
    runDustTimer -= dt;
    if (runDustTimer <= 0) {
      if (player.ducking) {
        dust(PLAYER_X - 36, GROUND_Y - 3, 3);
        runDustTimer = .11;
      } else {
        dust(PLAYER_X - 20, GROUND_Y - 3, 2);
        runDustTimer = .22;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Obstacle and pickup art
// ---------------------------------------------------------------------------
function drawShadow(x, y, width, alpha = .27) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ellipse(x, y, width, 8, "#2a1c1b");
  ctx.restore();
}

function drawObstacle(obstacle) {
  const x = obstacle.x;
  const y = obstacle.y;
  drawShadow(x, GROUND_Y + 2, obstacle.w * .5);

  switch (obstacle.type) {
    case "fence":
      drawWoodFence(x, y);
      break;
    case "hay":
      drawHayBale(x, y, obstacle.rot);
      break;
    case "farmer":
      drawFarmer(x, y);
      break;
    case "mud":
      drawMudPit(x, y, obstacle.w);
      break;
    case "sign":
      drawHangingSign(x, y);
      break;
    case "cornstalk":
      drawCornStalks(x, y);
      break;
  }
}

function drawWoodFence(x, y) {
  // Two sturdy rails sit between hand-hewn posts.
  rr(x - 43, y + 14, 86, 12, 3, "#8f5530", "#4d3027", 2);
  rr(x - 43, y + 45, 86, 11, 3, "#7c472c", "#4d3027", 2);
  rr(x - 35, y, 13, 73, 4, "#a86736", "#4d3027", 2);
  rr(x + 22, y, 13, 73, 4, "#a86736", "#4d3027", 2);

  line(x - 32, y + 4, x - 23, y + 4, "#d08b4f", 1.5);
  line(x + 25, y + 4, x + 34, y + 4, "#d08b4f", 1.5);
  line(x - 36, y + 27, x + 42, y + 27, "#bd7743", 1.2);
  line(x - 39, y + 51, x + 39, y + 51, "#b56d3d", 1.2);

  ellipse(x - 28, y + 19, 1.5, 1.5, "#4a2e28");
  ellipse(x + 28, y + 50, 1.5, 1.5, "#4a2e28");
  line(x - 41, y + 12, x - 37, y + 8, "#e2ad68", 1.2);
  line(x + 31, y + 12, x + 35, y + 8, "#e2ad68", 1.2);
}

function drawHayBale(x, y, rotation) {
  ctx.save();
  ctx.translate(x, y + 32);
  ctx.rotate(rotation);
  ellipse(0, 0, 36, 31, "#dca64e", "#87542d", 3);
  ellipse(-2, -1, 30, 25, "#e6b858");

  for (let stripe = -25; stripe < 26; stripe += 9) {
    line(stripe, -25, stripe + 3, 25, "#f2c76b99", 2);
  }
  for (let ring = 0; ring < 3; ring++) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 10 + ring * 7, 8 + ring * 6, 0, -.8, 1.2);
    ctx.strokeStyle = ring % 2 ? "#aa7139" : "#f3cb6e";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  line(-24, 10, 23, -11, "#f7d27a66", 1);
  ctx.restore();
}

function drawFarmer(x, y) {
  // Boots and trousers give the figure a clear silhouette against the field.
  line(x - 13, y + 109, x - 20, y + 141, "#3c2b31", 6);
  line(x + 12, y + 109, x + 20, y + 141, "#3c2b31", 6);
  line(x - 25, y + 141, x - 14, y + 141, "#2c262c", 5);
  line(x + 15, y + 141, x + 26, y + 141, "#2c262c", 5);

  rr(x - 22, y + 44, 44, 66, 12, "#50705c", "#2e2930", 2);
  rr(x - 17, y + 49, 34, 10, 3, "#73906b");
  line(x - 19, y + 68, x + 19, y + 68, "#344a44", 2);
  rr(x - 7, y + 78, 14, 24, 3, "#405a50");
  ellipse(x, y + 39, 22, 24, "#bd7747", "#38252b", 2);
  ellipse(x - 7, y + 37, 2, 2, "#32242b");
  ellipse(x + 7, y + 37, 2, 2, "#32242b");
  line(x - 5, y + 48, x + 5, y + 48, "#713e35", 1.5);

  // Straw hat brim and crown catch a little orange light.
  rr(x - 28, y + 15, 56, 11, 5, "#3e2932");
  rr(x - 17, y + 8, 34, 12, 5, "#6d3c32");
  line(x - 15, y + 12, x + 14, y + 12, "#d29a55", 2);

  // A long-handled net rises above the farmer's shoulder.
  line(x + 17, y + 61, x + 48, y + 4, "#d8c29b", 4);
  ellipse(x + 48, y + 4, 12, 18, "#d8c29b66", "#a57b5a", 2);
  line(x + 40, y - 6, x + 55, y + 14, "#e8d5b4", 1);
  line(x + 56, y - 5, x + 41, y + 13, "#e8d5b4", 1);
  line(x - 19, y + 58, x - 34, y + 81, "#bd7747", 5);
  ellipse(x - 35, y + 83, 5, 4, "#bd7747");
}

function drawMudPit(x, y, width) {
  ellipse(x, y + 3, width / 2, 12, "#2d2426", "#1e1b20", 2);
  ellipse(x, y, width / 2 - 7, 7, "#493334");
  ellipse(x - 30, y, 8, 3, "#80604e");
  ellipse(x + 25, y - 3, 9, 3, "#745849");
  ellipse(x + 44, y + 2, 3, 1.5, "#b08459");
  ellipse(x - 55, y + 4, 4, 2, "#8d684e");
  line(x - 18, y + 1, x - 8, y - 1, "#aa815e", 1);
  line(x + 11, y + 4, x + 20, y + 2, "#aa815e", 1);
}

function drawHangingSign(x, y) {
  line(x - 43, y + 22, x - 43, GROUND_Y, "#5b3b2c", 7);
  line(x + 43, y + 22, x + 43, GROUND_Y, "#5b3b2c", 7);
  line(x - 47, y + 13, x + 47, y + 13, "#8a5a39", 3);
  line(x - 55, y + 40, x + 55, y + 40, "#6d452e", 2);
  rr(x - 63, y, 126, 40, 4, "#e2b56b", "#59372b", 2);
  line(x - 57, y + 5, x + 57, y + 5, "#f0cf8d", 1.5);
  line(x - 57, y + 35, x + 57, y + 35, "#b17b46", 1);

  ctx.save();
  ctx.fillStyle = "#5b302b";
  ctx.font = "bold 11px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FRESH TURKEYS →", x, y + 21);
  ctx.restore();
}

function drawCornStalks(x, y) {
  for (let stalk = -2; stalk <= 2; stalk++) {
    const xx = x + stalk * 13;
    const sway = Math.sin(worldTime * 2 + stalk * .8) * 3;
    const tipY = y + 17 + Math.abs(stalk) * 3;
    line(xx, GROUND_Y, xx + sway, tipY, "#4d7a42", 5);
    line(xx + sway, tipY + 12, xx + sway, GROUND_Y - 9, "#709047", 1.5);
    ellipse(xx + 2 + sway, y + 48, 12, 5, "#7c9c47");
    ellipse(xx - 1 + sway, y + 67, 12, 5, "#7c9c47");
    ellipse(xx + 1 + sway, y + 21, 9, 4, "#e6bf56");
    ellipse(xx + 1 + sway, y + 29, 8, 4, "#edce69");
    line(xx + sway, y + 49, xx - 9 + sway, y + 42, "#90ad56", 1.5);
    line(xx + sway, y + 67, xx + 10 + sway, y + 60, "#90ad56", 1.5);
  }
}

function drawPickup(pickup) {
  if (pickup.got) return;
  const x = pickup.x;
  const y = pickup.y;
  drawShadow(x, GROUND_Y + 2, 14, .18);
  ctx.save();
  ctx.translate(x, y);

  if (pickup.type === "corn" || pickup.type === "gold") {
    drawCornPickup(pickup);
  } else {
    drawPiePickup();
  }
  ctx.restore();
}

function drawCornPickup(pickup) {
  const golden = pickup.type === "gold";
  const pulse = .9 + Math.sin(pickup.t * 1.7) * .1;
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, golden ? 31 : 24);
  glow.addColorStop(0, golden ? "#fff6ad88" : "#ffe08a55");
  glow.addColorStop(1, golden ? "#fff3a600" : "#ffe08a00");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 32 * pulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(-.55 + Math.sin(pickup.t) * .08);
  rr(-6, -17, 12, 34, 6, golden ? "#ffe274" : "#eab33c", "#8f582c", 1.5);
  for (let kernel = -10; kernel <= 10; kernel += 7) {
    ellipse(-3, kernel, 3, 3, golden ? "#fff3a0" : "#fff0a1");
    ellipse(3, kernel + 2, 2.5, 2.5, golden ? "#f5c94c" : "#d88d2f");
  }
  line(5, -14, 15, -22, "#70934e", 3);
  line(7, -12, 18, -13, "#8ba958", 2);
  ctx.restore();

  // Painted glints stay still relative to the pickup and do not create particles.
  const glintX = Math.cos(pickup.t * 1.2) * 18;
  const glintY = Math.sin(pickup.t * 1.5) * 15;
  line(glintX - 3, glintY, glintX + 3, glintY, golden ? "#fff7c8" : "#fff0c8", 1.5);
  line(glintX, glintY - 3, glintX, glintY + 3, golden ? "#fff7c8" : "#fff0c8", 1.5);
}

function drawPiePickup() {
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 27);
  glow.addColorStop(0, "#fff2ae66");
  glow.addColorStop(1, "#fff2ae00");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 27, 0, Math.PI * 2);
  ctx.fill();

  polygon([[-18, 12], [17, 12], [10, -14], [-9, -19]], "#d9874e", "#703a2c", 2);
  polygon([[-14, 8], [14, 8], [8, -10], [-7, -14]], "#f0c276");
  line(-12, -6, 10, 3, "#fff0c4", 2.5);
  line(-8, -1, 12, 8, "#fff0c4", 2.5);
  ellipse(-2, -1, 4, 3, "#9d4e32");
  ellipse(7, -4, 3, 2, "#a35332");
  line(-16, 12, 16, 12, "#62372b", 2);
}

// ---------------------------------------------------------------------------
// HUD, overlays, and run bookkeeping
// ---------------------------------------------------------------------------
function syncHud(force = false) {
  const d = Math.floor(distance); const b = Math.max(best, d);
  if (force || domCache.score !== d) { scoreEl.textContent = `${d} m`; domCache.score = d; }
  if (force || domCache.corn !== corn) { cornEl.textContent = String(corn); domCache.corn = corn; }
  if (force || domCache.best !== b) { bestEl.textContent = `${b} m`; domCache.best = b; }
  if (force || domCache.hearts !== hearts) { heartEls.forEach((el, i) => { el.style.opacity = i < hearts ? "1" : ".24"; }); domCache.hearts = hearts; }
}
function drawShieldBadge() { if (!shield) return; ctx.save(); ctx.translate(PLAYER_X + 51, player.y + 9); ctx.fillStyle = "#75a7c7"; ctx.strokeStyle = "#fff0b0"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(12, -7); ctx.lineTo(10, 7); ctx.quadraticCurveTo(0, 17, -10, 7); ctx.lineTo(-12, -7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#fff5c7"; ctx.font = "bold 11px system-ui"; ctx.textAlign = "center"; ctx.fillText("★", 0, 4); ctx.restore(); }
function finishRun() {
  const score = Math.floor(distance);
  newBest = score > best;
  if (newBest) {
    best = score;
    safeStorageSet("turkey-run-best", String(best));
  }

  finalScoreEl.textContent = `${score} m`;
  finalCornEl.textContent = String(corn);
  finalBestEl.textContent = `${best} m`;
  newBestEl.hidden = !newBest;
  hud.hidden = true;
  overScreen.hidden = false;
  syncHud(true);
}

// ---------------------------------------------------------------------------
// Rendering and loop
// ---------------------------------------------------------------------------
function render() {
  ctx.save();
  if (shake > 0) {
    ctx.translate(fxRand(-shake, shake), fxRand(-shake, shake));
  }
  const scroll = state === "title" ? attractDistance : distance * 60;
  drawBackground(scroll);
  drawLeaves();
  obstacles.forEach(drawObstacle);
  pickups.forEach(drawPickup);
  drawParticles();
  const blink = invincible > 0 && Math.floor(invincible * 14) % 2 === 0;
  const turkeyBaseY = player.ducking
    ? GROUND_Y - 43
    : player.y + 66;
  drawTurkey(
    PLAYER_X,
    turkeyBaseY,
    !player.onGround,
    player.ducking,
    blink ? .38 : 1,
  );
  drawShieldBadge();
  ctx.restore();
  if (state === "playing") drawRampCallout();
}
function update(dt) {
  if (state === "paused") return;
  worldTime += dt;

  if (state === "title") {
    attractDistance += dt * 55;
    player.bob = Math.sin(worldTime * 7) * 2;
    return;
  }

  if (state === "over") {
    updateParticles(dt);
    gameOverTimer -= dt;
    overDelay = Math.max(0, overDelay - dt);
    shake = Math.max(0, shake - dt * 18);
    if (gameOverTimer <= 0 && overScreen.hidden) {
      finishRun();
    }
    return;
  }

  // The initial rate is 5.2 meters per second and gains 2.5% each 100m.
  const speedLevel = Math.floor(distance / 100);
  const rampEase = Math.min(1, distance / 300 * .5 + .5);
  speed = Math.min(720, 5.2 * 60 * Math.pow(1.025, speedLevel * rampEase));
  distance += (speed / 60) * dt;

  rampCalloutTimer = Math.max(0, rampCalloutTimer - dt);
  while (distance >= nextRampCallout) {
    rampCalloutDistance = nextRampCallout;
    rampCalloutTimer = 1.2;
    nextRampCallout += 250;
  }

  updatePlayer(dt);
  moveEntities(dt);
  updateSpawns(dt);
  handleCollisions();
  updateParticles(dt);
  updateLeaves(dt);
  invincible = Math.max(0, invincible - dt);
  shake = Math.max(0, shake - dt * 18);
  syncHud();
}
function frame(t) {
  const elapsed = lastTime === 0 ? 16 : t - lastTime;
  const dt = Math.min(.033, Math.max(0, elapsed / 1000));
  lastTime = t;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------------------
// Input and control wiring
// ---------------------------------------------------------------------------
function keyDown(e) {
  const code = e.code;
  const gameKey = [
    "Space",
    "ArrowUp",
    "KeyW",
    "ArrowDown",
    "KeyS",
    "KeyP",
    "Escape",
    "KeyM",
    "Enter",
  ].includes(code);
  if (gameKey) e.preventDefault();
  if (e.repeat) return;
  ensureAudio();

  if (code === "Space" || code === "ArrowUp" || code === "KeyW") {
    if (!keys.jump) pressed.jump = true;
    keys.jump = true;
    if (state === "title") startGame();
    else if (state === "over" && overDelay <= 0) startGame();
  }

  if (code === "ArrowDown" || code === "KeyS") {
    keys.duck = true;
    pressed.duck = true;
  }

  if (code === "KeyP" || code === "Escape") {
    if (state === "playing") pauseGame();
    else if (state === "paused") resumeGame();
  }

  if (code === "KeyM") toggleMute();

  if (code === "Enter") {
    if (state === "title") startGame();
    else if (state === "over" && overDelay <= 0) startGame();
    else if (state === "paused") resumeGame();
  }
}
function keyUp(e) {
  if (["Space", "ArrowUp", "KeyW"].includes(e.code)) keys.jump = false;
  if (["ArrowDown", "KeyS"].includes(e.code)) keys.duck = false;
}
window.addEventListener("keydown", keyDown, { passive: false });
window.addEventListener("keyup", keyUp);

function pressTouch(e) {
  e.preventDefault();
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const x = e.touches[0].clientX - rect.left;
  touchSide = x > rect.width * .4 ? "jump" : "duck";
  if (state === "title") startGame();

  if (touchSide === "jump") {
    keys.jump = true;
    pressed.jump = true;
  } else {
    keys.duck = true;
  }
}

function releaseTouch(e) {
  e.preventDefault();
  if (touchSide === "jump") keys.jump = false;
  else keys.duck = false;
  touchSide = null;
}

function pressPointer(e) {
  if (e.pointerType !== "mouse" || e.button !== 0) return;
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;

  if (state === "title") startGame();
  if (x > rect.width * .4) {
    pressed.jump = true;
    keys.jump = true;
  } else {
    keys.duck = true;
  }
}

function releasePointer(e) {
  if (e.pointerType && e.pointerType !== "mouse") return;
  keys.jump = false;
  keys.duck = false;
}

canvas.addEventListener("touchstart", pressTouch, { passive: false });
canvas.addEventListener("touchend", releaseTouch, { passive: false });
canvas.addEventListener("touchcancel", releaseTouch, { passive: false });
canvas.addEventListener("pointerdown", pressPointer);
window.addEventListener("pointerup", releasePointer);
window.addEventListener("pointercancel", releasePointer);

playBtn.addEventListener("click", startGame);
resumeBtn.addEventListener("click", resumeGame);
restartBtn.addEventListener("click", startGame);
againBtn.addEventListener("click", () => {
  if (overDelay <= 0) startGame();
});
pauseBtn.addEventListener("click", pauseGame);
muteBtn.addEventListener("click", () => {
  ensureAudio();
  toggleMute();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "playing") pauseGame();
});

// The attract scene is alive before the first gesture; no DOM state is needed.
syncHud(true);

