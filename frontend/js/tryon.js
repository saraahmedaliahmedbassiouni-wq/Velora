/* VÉLORA virtual try-on.
   1. MediaPipe Pose finds 33 points on the body, and where the person is, in every frame.
   2. The points are smoothed (One Euro filter) so the clothes do not shake.
   3. Each product picture has matching points; tryon-warp.js bends it onto the body
      and blends it into the picture (light, colour, grain, hands and face in front).
   4. Accessories are placed from the face and hands: glasses on the eyes,
      earrings on the ear lobes, a necklace around the neck, a bag in the hand.
   Everything runs in the browser: the camera picture never leaves the device. */

const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');
const statusText = document.getElementById('status');
const $ = id => document.getElementById(id);
const video = document.createElement('video');
video.playsInline = true;
video.muted = true;

const TABS = [['top', 'Tops'], ['bottom', 'Bottoms'], ['full', 'Dresses'], ['outer', 'Jackets'], ['glasses', 'Glasses'], ['earrings', 'Earrings'], ['necklace', 'Necklaces'], ['bag', 'Bags']];
const ORDER = ['bottom', 'top', 'full', 'outer', 'necklace', 'earrings', 'glasses', 'bag'];
const GARMENTS = ['bottom', 'top', 'full', 'outer'];
const PARTNER = { 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15, 23: 24, 24: 23, 25: 26, 26: 25, 27: 28, 28: 27 };
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [15, 17], [15, 19], [17, 19], [15, 21], [16, 18], [16, 20], [18, 20], [16, 22], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10]];

const worn = {};
let products = [];
let tab = 'top';
let group = 'all';                 // show pieces for everyone, women or men
let source = null;        // the camera video, or the photo
let live = false;         // true while the camera is open
let points = null;        // body points on the canvas: { x, y, v }, v = how sure the model is
let mask = null;          // where the person is (from MediaPipe)
let lastSeen = 0;
let lastFrame = 0;
let frameCount = 0;
let fps = 0;
let busy = false;
let background = 'camera';
let split = 0.5;
let shotPending = false;

/* ---------- Small geometry helpers ---------- */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const plus = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const times = (a, k) => ({ x: a.x * k, y: a.y * k });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const unit = a => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };
const down = u => ({ x: -u.y, y: u.x });          // turns a left-to-right direction into "down"
const pair = (a, b) => [points[a], points[b]].sort((p, q) => p.x - q.x);
const slider = id => Number($(id).value);
const money = value => '$' + (Math.round(value * 100) / 100).toFixed(2).replace(/\.00$/, '');

// How much a body point can be trusted: 0 (not seen) to 1 (clearly seen, inside the picture).
const weight = id => {
  const p = points && points[id];
  if (!p) return 0;
  return smoothstep(0.45, 0.75, p.v) * (1 - smoothstep(canvas.height * 0.98, canvas.height * 1.08, p.y));
};

// Rotation + scale that best moves the points "from" onto "to" (least squares).
function fitSimilarity(from, to) {
  let fx = 0, fy = 0, tx = 0, ty = 0;
  from.forEach((p, i) => { fx += p.x; fy += p.y; tx += to[i].x; ty += to[i].y; });
  fx /= from.length; fy /= from.length; tx /= from.length; ty /= from.length;
  let a = 0, b = 0, norm = 0;
  from.forEach((p, i) => {
    const px = p.x - fx, py = p.y - fy, qx = to[i].x - tx, qy = to[i].y - ty;
    a += px * qx + py * qy;
    b += px * qy - py * qx;
    norm += px * px + py * py;
  });
  a /= norm || 1;
  b /= norm || 1;
  return ([x, y]) => ({ x: tx + a * (x - fx) - b * (y - fy), y: ty + b * (x - fx) + a * (y - fy) });
}

/* ---------- Body tracking ---------- */
// One Euro filter: smooths a value a lot while it stays still, and little when it
// moves fast, so the clothes neither shake nor lag behind.
class OneEuro {
  constructor(minCutoff = 1.2, beta = 8, dCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.value = null;
    this.speed = 0;
    this.time = 0;
  }
  filter(value, time) {
    if (this.value === null) {
      this.value = value;
      this.time = time;
      return value;
    }
    const dt = Math.max(0.001, time - this.time);
    this.time = time;
    const alpha = cutoff => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.speed += alpha(this.dCutoff) * ((value - this.value) / dt - this.speed);
    this.value += alpha(this.minCutoff + this.beta * Math.abs(this.speed)) * (value - this.value);
    return this.value;
  }
}
let filters = [];

const pose = new Pose({ locateFile: file => 'vendor/pose/' + file });
pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, enableSegmentation: true, smoothSegmentation: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
pose.onResults(results => {
  const now = performance.now();
  $('loading').hidden = true;
  if (live) {
    source = results.image;
    if (lastFrame) fps += (1000 / Math.max(1, now - lastFrame) - fps) * 0.1;
  }
  lastFrame = now;
  frameCount++;
  mask = results.segmentationMask || null;
  const found = results.poseLandmarks;
  if (found) {
    lastSeen = now;
    points = found.map((p, i) => {
      if (!live) return { x: p.x * canvas.width, y: p.y * canvas.height, v: p.visibility };
      const f = filters[i] || (filters[i] = { x: new OneEuro(), y: new OneEuro(), v: p.visibility });
      f.v += (p.visibility - f.v) * 0.4;
      return { x: f.x.filter(1 - p.x, now / 1000) * canvas.width, y: f.y.filter(p.y, now / 1000) * canvas.height, v: f.v };
    });
  } else if (!live || now - lastSeen > 450) {
    // Keep the last points for a moment, so one missed frame does not make everything blink.
    points = null;
    filters = [];
  }
  draw();
});

/* ---------- The scene: light, colour and skin tone ---------- */
const probe = document.createElement('canvas');
const probePen = probe.getContext('2d', { willReadFrequently: true });
const scene = { at: 0, exposure: 0.9, tint: [1, 1, 1], slope: 0, skin: [0.55, 0.43, 0.6] };

// Face directions and size: u goes from one eye to the other, v goes down the face.
function face() {
  if (!points) return null;
  const sure = Math.min(...[0, 2, 5, 9, 10].map(i => points[i].v));
  if (sure < 0.35) return null;
  const [e1, e2] = pair(2, 5);
  const eyes = mid(e1, e2);
  const mouth = mid(points[9], points[10]);
  const u = unit(minus(e2, e1));
  const v = down(u);
  const eyeMouth = Math.max(1, dot(minus(mouth, eyes), v));
  const ipd = Math.max(gap(e1, e2), eyeMouth / 1.1);             // eye distance when facing the camera
  const yaw = clamp(dot(minus(points[0], eyes), u) / (0.55 * ipd), -0.85, 0.85);  // head turned (sine)
  return { eyes, mouth, u, v, ipd, yaw, eyeMouth, weight: smoothstep(0.35, 0.7, sure) };
}

function analyse(now) {
  scene.at = now;
  const blend = live ? 0.3 : 1;
  const W = 96;
  const H = Math.max(1, Math.round(W * canvas.height / canvas.width));
  probe.width = W;
  probe.height = H;
  probePen.drawImage(source, 0, 0, W, H);
  const all = probePen.getImageData(0, 0, W, H).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < all.length; i += 4) { r += all[i]; g += all[i + 1]; b += all[i + 2]; }
  const n = all.length / 4;
  r /= n; g /= n; b /= n;
  const grey = (r + g + b) / 3 || 1;
  const exposure = clamp((0.299 * r + 0.587 * g + 0.114 * b) / 140, 0.7, 1);
  const tint = [r, g, b].map(c => clamp(1 + (c / grey - 1) * 0.3, 0.9, 1.1));
  scene.exposure += (exposure - scene.exposure) * blend;
  scene.tint = scene.tint.map((t, i) => t + (tint[i] - t) * blend);

  // The face is the light meter: compare the two cheeks, and read the skin colour.
  const f = face();
  if (!f || f.weight < 0.5) {
    scene.slope *= 1 - blend;
    return;
  }
  const S = 48;
  const box = { x: f.eyes.x - f.ipd * 1.1, y: f.eyes.y - f.ipd * 0.6, w: f.ipd * 2.2 };
  const k = S / box.w;
  probe.width = S;
  probe.height = S;
  if (live) probePen.setTransform(-k, 0, 0, k, (canvas.width - box.x) * k, -box.y * k);
  else probePen.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
  probePen.drawImage(source, 0, 0, canvas.width, canvas.height);
  probePen.setTransform(1, 0, 0, 1, 0, 0);
  const img = probePen.getImageData(0, 0, S, S).data;
  const cheek = side => {
    const at = plus(f.eyes, plus(times(f.u, side * 0.45 * f.ipd), times(f.v, 0.5 * f.eyeMouth)));
    const cx = (at.x - box.x) * k, cy = (at.y - box.y) * k, rad = Math.max(1.5, 0.16 * f.ipd * k);
    let light = 0, all = 0, cb = 0, cr = 0, skinCount = 0;
    for (let y = Math.floor(cy - rad); y <= cy + rad; y++) {
      for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
        if (x < 0 || y < 0 || x >= S || y >= S || Math.hypot(x - cx, y - cy) > rad) continue;
        const i = (y * S + x) * 4;
        const R = img[i] / 255, G = img[i + 1] / 255, B = img[i + 2] / 255;
        const Y = 0.299 * R + 0.587 * G + 0.114 * B;
        const Cb = (B - Y) * 0.564 + 0.5, Cr = (R - Y) * 0.713 + 0.5;
        light += Y; all++;
        if (Cr > 0.52 && Cr < 0.72 && Cb > 0.33 && Cb < 0.52 && Y > 0.08) { cb += Cb; cr += Cr; skinCount++; }
      }
    }
    return { light: all ? light / all : 0, cb, cr, skinCount };
  };
  const left = cheek(-1);
  const right = cheek(1);
  const slope = clamp((left.light - right.light) / (left.light + right.light + 0.01) * 1.3, -0.2, 0.2) * (1 - Math.abs(f.yaw));
  scene.slope += (slope - scene.slope) * blend;
  const count = left.skinCount + right.skinCount;
  if (count >= 4) {
    const skin = [(left.light + right.light) / 2, (left.cb + right.cb) / count, (left.cr + right.cr) / count];
    scene.skin = scene.skin.map((s, i) => s + (skin[i] - s) * blend);
  }
}

// How the piece is blended into the picture.
function look(kind, shapes = []) {
  const garment = kind === 'garment';
  return {
    tint: scene.tint.map(t => t * scene.exposure),
    slope: [scene.slope, garment ? 0.07 : 0.03],
    rim: garment ? 0.16 : 0.05,
    grain: live ? 0.03 : 0.014,
    soften: live ? 0.6 : 0.3,
    seed: live ? frameCount % 61 : 0,
    shapes,
    feather: Math.max(1.5, shoulderWidth() * 0.012),
    skin: scene.skin
  };
}

const shoulderWidth = () => (points ? gap(points[11], points[12]) : canvas.width * 0.25);

/* ---------- Hands, arms and face that must stay in front ---------- */
function frontShapes(item) {
  const shapes = [];
  const sw = shoulderWidth();
  const upper = item.slot !== 'bottom';
  const covers = id => item.covers && item.covers[item.flip ? PARTNER[id] : id];
  [[11, 13, 15, 17, 19], [12, 14, 16, 18, 20]].forEach(([shoulder, elbow, wrist, pinky, index]) => {
    if (weight(wrist) < 0.25) return;
    const knuckles = mid(points[pinky], points[index]);
    const hand = minus(knuckles, points[wrist]);
    const length = Math.hypot(hand.x, hand.y);
    shapes.push({ a: points[wrist], b: plus(points[wrist], times(hand, 1.7)), r: Math.max(length * 0.6, sw * 0.06) });
    if (weight(elbow) < 0.25) return;
    if (!upper || !covers(wrist)) shapes.push({ a: points[elbow], b: points[wrist], r: sw * 0.085 });
    if (upper && !covers(elbow)) shapes.push({ a: lerp(points[shoulder], points[elbow], 0.45), b: points[elbow], r: sw * 0.1 });
  });
  const f = face();
  if (upper && f && f.weight > 0.3) {
    const chin = plus(f.mouth, times(minus(f.mouth, f.eyes), 0.7));
    shapes.push({ a: f.eyes, b: chin, r: f.ipd * 0.6 });
  }
  return shapes;
}

/* ---------- Clothes: where the picture's points go ---------- */
function garmentPoints(item) {
  const src = item.points;
  const upper = item.slot !== 'bottom';
  const [left, right] = upper ? ['11', '12'] : ['23', '24'];

  // Which way round the picture goes. It only changes when the body is clearly
  // facing one way, so it does not flip back and forth when side-on.
  const across = points[left].x - points[right].x;
  const reach = Math.max(gap(points[11], points[12]), gap(mid(points[11], points[12]), mid(points[23], points[24])) * 0.5);
  if (item.flip === undefined || Math.abs(across) > reach * 0.3) {
    item.flip = (src[left][0] - src[right][0]) * across < 0;
  }
  const user = id => points[item.flip ? PARTNER[id] : id];
  const trust = id => weight(item.flip ? PARTNER[id] : id);
  const from = [];
  const to = [];
  const add = (p, q) => { from.push({ x: p[0], y: p[1] }); to.push({ x: q.x, y: q.y }); };
  const spread = (id, other, factor) => {
    const p = user(id), o = user(other), m = mid(p, o);
    return { x: m.x + (p.x - m.x) * factor, y: m.y + (p.y - m.y) * factor };
  };
  const scale = gap(user(left), user(right)) / Math.abs(src[left][0] - src[right][0]);

  if (upper) {
    // The picture's points were found by the same body model, so they go straight
    // onto the person's points; a coat is a little bigger, as it is worn over clothes.
    const roomy = item.slot === 'outer' ? 1.05 : 1;
    add(src['11'], spread('11', '12', roomy));
    add(src['12'], spread('12', '11', roomy));
    if (src['23'] && src['24']) {
      // Hips: blend between where they are seen and where they should be,
      // instead of jumping from one to the other.
      const length = (src['23'][1] + src['24'][1] - src['11'][1] - src['12'][1]) / 2 * scale;
      const seen = Math.min(trust('23'), trust('24'));
      ['23', '24'].forEach(id => {
        const shoulder = id === '23' ? '11' : '12';
        const guess = { x: user(shoulder).x + (mid(user('11'), user('12')).x - user(shoulder).x) * 0.25, y: user(shoulder).y + length };
        add(src[id], seen > 0 ? lerp(guess, spread(id, PARTNER[id], roomy), seen) : guess);
      });
    }

    // Where a point would go if it only followed the torso (used while an arm is not seen).
    const rest = fitSimilarity(from, to);
    [['11', '13', '15'], ['12', '14', '16']].forEach(([s, e, h]) => {
      if (!src[e]) return;
      const seenElbow = trust(e);
      const upperArm = [(src[s][0] + src[e][0]) / 2, (src[s][1] + src[e][1]) / 2];
      add(upperArm, lerp(rest(upperArm), mid(spread(s, PARTNER[s], roomy), user(e)), seenElbow));
      if (item.covers[e]) add(src[e], lerp(rest(src[e]), user(e), seenElbow));
      if (!src[h] || !item.covers[h]) return;
      const seenWrist = Math.min(seenElbow, trust(h));
      const forearm = [(src[e][0] + src[h][0]) / 2, (src[e][1] + src[h][1]) / 2];
      add(forearm, lerp(rest(forearm), mid(user(e), user(h)), seenWrist));
      add(src[h], lerp(rest(src[h]), user(h), seenWrist));
    });

    // Sleeves: keep their own width even when the arm is bent towards the camera,
    // and widen them when the person's arm (or own sleeve) is wider, so it does not show.
    const body = mid(mid(user('11'), user('12')), mid(user('23'), user('24')));
    const sw = gap(user('11'), user('12'));
    const outwards = (from, to) => {
      const n = down(unit(minus(to, from)));
      return dot(n, minus(mid(from, to), body)) < 0 ? times(n, -1) : n;
    };
    const jointStart = id => (id === '11' || id === '12' ? spread(id, PARTNER[id], roomy) : user(id));
    item.half = item.half || {};
    (item.edges || []).forEach(edge => {
      let centre, out;
      if (edge.corner) {
        // The outer corner of a bent elbow.
        centre = user(edge.b);
        out = unit(plus(outwards(jointStart(edge.a), centre), outwards(centre, user(edge.c))));
      } else {
        const from = jointStart(edge.a), to = user(edge.b);
        centre = lerp(from, to, edge.t);
        out = outwards(from, to);
      }
      const own = edge.half * scale;
      const measured = reachOfPerson(centre, out, sw * 0.2);
      const want = measured !== null && measured > sw * 0.04 ? Math.max(own, measured * 1.06 + sw * 0.015) : own;
      const key = edge.key;
      item.half[key] = item.half[key] === undefined || !live ? want : item.half[key] + (want - item.half[key]) * 0.4;
      const seen = Math.min(trust(edge.a), trust(edge.b), edge.c ? trust(edge.c) : 1);
      add(edge.at, lerp(rest(edge.at), plus(centre, times(out, item.half[key])), seen));
    });

    if (item.image.endsWith('product-26.png')) {
      ['25', '26', '27', '28'].forEach(id => { if (src[id]) add(src[id], lerp(rest(src[id]), user(id), trust(id))); });
    }
  } else {
    const lift = gap(user('23'), user('24')) * 0.3;
    ['23', '24'].forEach(id => {
      const p = spread(id, PARTNER[id], 2);
      add(src[id], { x: p.x, y: p.y - lift });
    });
    const waist = mid(user('23'), user('24'));
    const hipY = (src['23'][1] + src['24'][1]) / 2;
    const hipX = (src['23'][0] + src['24'][0]) / 2;
    const top = waist.y - lift;
    const guess = id => ({ x: waist.x + (src[id][0] - hipX) * scale * 2, y: top + (src[id][1] - hipY) * scale * 2 });
    const target = {};
    ['25', '26', '27', '28'].forEach(id => {
      if (!src[id]) return;
      const g = guess(id);
      target[id] = item.long ? lerp(g, user(id), trust(id)) : g;
      add(src[id], target[id]);
    });
    // Long trousers: points down the middle of each leg, so legs photographed
    // mid-step are straightened along the person's legs.
    if (item.long) {
      const at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      [['25', '27', 0.25], ['26', '28', 0.75]].forEach(([knee, ankle, t]) => {
        if (!target[knee] || !target[ankle]) return;
        const hipSrc = at(src['23'], src['24'], t);
        const hipTo = lerp(to[0], to[1], t);
        add(at(hipSrc, src[knee], 0.5), mid(hipTo, target[knee]));
        add(at(src[knee], src[ankle], 0.5), mid(target[knee], target[ankle]));
      });
    }
  }

  // The fit sliders.
  const size = slider('size') / 100;
  const shift = slider('shift');
  const centre = mid(to[0], to[1]);
  const width = slider('width') / 100;
  const length = slider('length') / 100;
  return { from, to: to.map(p => ({ x: centre.x + (p.x - centre.x) * size * width, y: centre.y + (p.y - centre.y) * size * length + shift })) };
}

/* ---------- Accessories ---------- */
// Moves a whole picture by turning it around one of its points (pin) and placing that point at "at".
function rigid(picture, pin, at, angle, scale) {
  const cos = Math.cos(angle) * scale, sin = Math.sin(angle) * scale;
  const corners = [[0, 0], [picture.width, 0], [picture.width, picture.height], [0, picture.height]];
  return {
    from: corners.map(([x, y]) => ({ x, y })),
    to: corners.map(([x, y]) => ({ x: at.x + cos * (x - pin[0]) - sin * (y - pin[1]), y: at.y + sin * (x - pin[0]) + cos * (y - pin[1]) }))
  };
}

// The size and up/down sliders also move accessories a little.
function nudge(placed, centre) {
  const size = slider('size') / 100;
  const shift = slider('shift') * 0.5;
  return { from: placed.from, to: placed.to.map(p => ({ x: centre.x + (p.x - centre.x) * size, y: centre.y + (p.y - centre.y) * size + shift })) };
}

// A hanging piece (earring, bag) swings like a pendulum when the point it hangs from
// speeds up or slows down. Small movements are ignored, so tracking noise does not shake it.
function swing(state, at, length, metres, now) {
  if (!live || !length) return 0;
  const t = now / 1000;
  if (!state.time || t - state.time > 0.25) {
    Object.assign(state, { time: t, at, speed: { x: 0, y: 0 }, push: { x: 0, y: 0 }, angle: 0, turn: 0 });
    return 0;
  }
  const dt = Math.max(0.001, t - state.time);
  state.time = t;
  const speed = times(minus(at, state.at), 1 / dt);
  const push = times(minus(speed, state.speed), 1 / dt);
  state.at = at;
  state.speed = lerp(state.speed, speed, 0.35);
  state.push = lerp(state.push, push, 0.15);
  const ignore = 0.25 + 0.015 / length;                   // m/s², more for short (light) pieces
  const felt = v => clamp(Math.sign(v) * Math.max(0, Math.abs(v / metres) - ignore), -20, 20);
  const ax = felt(state.push.x);
  const ay = felt(state.push.y);
  const natural = Math.sqrt(9.81 / length);
  const steps = Math.ceil(dt / 0.004);
  for (let i = 0; i < steps; i++) {
    const h = dt / steps;
    const pull = -((9.81 - ay) * Math.sin(state.angle) + ax * Math.cos(state.angle)) / length - state.turn * natural * 0.6;
    state.turn += pull * h;
    state.angle = clamp(state.angle + state.turn * h, -0.6, 0.6);
  }
  return state.angle;
}

const pixelsPerMetre = () => {
  const f = face();
  return f ? f.ipd / 0.063 : shoulderWidth() / 0.37;
};

function glassesPoints(item) {
  const f = face();
  const frame = item.frame;
  const width = frame.width * f.ipd;
  const height = width * frame.aspect;
  const c = Math.sqrt(1 - f.yaw * f.yaw);
  // The frame sits in front of the eyes, so it moves a little further when the head turns.
  const centre = plus(f.eyes, plus(times(f.u, 0.24 * f.ipd * f.yaw), times(f.v, (0.5 - frame.eyeLine) * height)));
  const half = width / 2 * c;
  const near = height * (1 + 0.12 * f.yaw);   // the side nearer to the camera looks taller
  const far = height * (1 - 0.12 * f.yaw);
  const corner = (side, h, up) => plus(centre, plus(times(f.u, side * half), times(f.v, up * h / 2)));
  const front = nudge({
    from: item.front.map(([x, y]) => ({ x, y })),
    to: [corner(-1, near, -1), corner(1, far, -1), corner(1, far, 1), corner(-1, near, 1)]
  }, centre);

  // When the head turns, the arm on the side nearer to the camera shows, going back to the ear.
  const pieces = [];
  const showArm = smoothstep(0.2, 0.45, Math.abs(f.yaw));
  if (showArm > 0.02 && item.armPicture) {
    const side = f.yaw > 0 ? -1 : 1;                        // the nearer side of the face
    const ear = points[side * dot(minus(points[2], points[5]), f.u) > 0 ? 7 : 8];
    const h = side < 0 ? near : far;
    const hingeTop = corner(side, h, -1);
    const hingeBottom = plus(hingeTop, times(f.v, h * 0.32));
    // The arm rests on top of the ear, which is a little behind and above the ear point.
    const tip = plus(ear, plus(times(f.u, side * Math.abs(f.yaw) * 0.35 * f.ipd), times(f.v, -0.22 * f.ipd)));
    const thick = times(f.v, h * 0.26);
    const [a, b, c, d] = item.arm;                          // hinge top, hinge bottom, tip top, tip bottom
    const flip = side < 0;
    const picture = flip ? item.armMirrored : item.armPicture;
    const X = x => (flip ? picture.width - x : x);
    pieces.push({
      picture,
      alpha: showArm,
      placed: nudge({
        from: [a, b, c, d].map(([x, y]) => ({ x: X(x), y })),
        to: [hingeTop, hingeBottom, tip, plus(tip, thick)]
      }, centre)
    });
  }
  pieces.push({ picture: item.tex, alpha: 1, placed: front });
  return pieces;
}

function earringPlacements(item, now) {
  const f = face();
  const list = [];
  [[7, 2, 5], [8, 5, 2]].forEach(([id, eye, otherEye]) => {
    const ear = points[id];
    // Which side of the face this ear is on comes from its eye: when the head is
    // side-on, both ears can be on the same side of the eyes on the screen.
    const side = Math.sign(dot(minus(points[eye], points[otherEye]), f.u)) || 1;
    // An ear turned away from the camera is behind the head.
    const shown = smoothstep(0.35, 0.7, ear.v) * (1 - smoothstep(0.25, 0.5, side * f.yaw));
    if (shown < 0.05) return;
    // The lobe is below the ear point and to the outside of it (measured on photos of
    // people wearing earrings), and further back when the head turns.
    const lobe = plus(ear, plus(times(f.v, 0.42 * f.ipd), times(f.u, (side * 0.2 - f.yaw * 0.25) * f.ipd)));
    const picture = side < 0 ? item.mirrored : item.tex;
    const hook = side < 0 ? [picture.width - item.hook[0], item.hook[1]] : item.hook;
    const centre = side < 0 ? [picture.width - item.centre[0], item.centre[1]] : item.centre;
    const hang = Math.atan2(centre[0] - hook[0], centre[1] - hook[1]);   // turn so the weight is under the hook
    const state = item.swings[id] || (item.swings[id] = {});
    const angle = hang - swing(state, lobe, item.swing, pixelsPerMetre(), now);
    const scale = item.height * f.ipd / picture.height;
    list.push({ picture, placed: nudge(rigid(picture, hook, lobe, angle, scale), lobe), alpha: shown });
  });
  return list;
}

function necklacePoints(item) {
  const [l, r] = pair(11, 12);
  const sw = gap(l, r);
  const u = unit(minus(r, l));
  const v = down(u);
  const shoulders = mid(l, r);
  const f = face();
  const mouth = f ? f.mouth : minus(shoulders, times(v, sw * 0.5));
  const base = lerp(shoulders, mouth, 0.27);                     // base of the neck
  base.x += (mouth.x - base.x) * 0.6;                            // the neck is under the head
  const ends = [minus(base, times(u, sw * 0.16)), plus(base, times(u, sw * 0.16))];
  const pendant = plus(base, times(unit(lerp(v, { x: 0, y: 1 }, 0.6)), sw * item.drop));  // gravity pulls it down
  const [a, b] = item.ends;
  const p = item.pendant;
  const half = (q, s) => [(q[0] + s[0]) / 2, (q[1] + s[1]) / 2];
  return nudge({
    from: [a, b, p, half(a, p), half(b, p)].map(([x, y]) => ({ x, y })),
    to: [ends[0], ends[1], pendant, plus(mid(ends[0], pendant), times(u, -sw * 0.035)), plus(mid(ends[1], pendant), times(u, sw * 0.035))]
  }, base);
}

// A steady size for the body: shoulder width, or from the face when the body is side-on.
function bodyScale() {
  const f = face();
  return Math.max(shoulderWidth(), f ? f.ipd * 5.3 : 0);
}

function bagPlacement(item, now) {
  const scale = item.size * bodyScale() / item.tex.width;
  if (item.carry === 'shoulder') {
    // On the shoulder: the strap rests on the shoulder and the bag hangs against
    // the outside of the arm, leaning out a little.
    const [l, r] = pair(11, 12);
    if (item.side === undefined) item.side = weight(points[11] === l ? 11 : 12) >= 0.3 ? -1 : 1;
    const shoulder = item.side < 0 ? l : r;
    const sw = gap(l, r);
    const out = unit(minus(shoulder, mid(l, r)));              // from the neck to this shoulder
    const top = plus(shoulder, plus(times(out, 0.06 * sw), times(down(out), -item.side * 0.05 * sw)));
    // The picture's bag body lies to the right of its strap: flip it on the left shoulder.
    const picture = item.side < 0 ? item.mirrored : item.tex;
    const flip = x => (item.side < 0 ? picture.width - x : x);
    const grip = [flip(item.grip[0]), item.grip[1]];
    const centre = [flip(item.centre[0]), item.centre[1]];
    const hang = Math.atan2(centre[0] - grip[0], centre[1] - grip[1]);
    const lean = item.side * 0.12;
    const angle = hang - lean - 0.4 * swing(item.swings.shoulder || (item.swings.shoulder = {}), top, item.swing, pixelsPerMetre(), now);
    return { picture, placed: nudge(rigid(picture, grip, top, angle, scale), top), shapes: [] };
  }

  // In the hand: the hand that is seen best (lower hand first), and keep it there.
  const hands = [15, 16].filter(id => weight(id) > 0.3);
  if (!hands.length) return null;
  if (!hands.includes(item.hand)) item.hand = hands.sort((a, b) => points[b].y - points[a].y)[0];
  const wrist = points[item.hand];
  const elbow = points[item.hand - 2];
  const knuckles = mid(points[item.hand + 2], points[item.hand + 4]);
  const grip = lerp(wrist, knuckles, 0.8);
  let angle;
  if (item.hang) {
    const hang = Math.atan2(item.centre[0] - item.grip[0], item.centre[1] - item.grip[1]);
    angle = hang - swing(item.swings.hand || (item.swings.hand = {}), grip, item.swing, pixelsPerMetre(), now);
  } else {
    angle = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x) - Math.PI / 2;   // held firmly: turns with the hand
  }
  const length = gap(wrist, knuckles);
  const hand = { a: wrist, b: plus(wrist, times(minus(knuckles, wrist), 1.7)), r: Math.max(length * 0.6, shoulderWidth() * 0.06) };
  return { picture: item.tex, placed: nudge(rigid(item.tex, item.grip, grip, angle, scale), grip), shapes: [hand] };
}

// How much of a placed picture is inside the canvas (0 to 1).
function insideShare(placed) {
  const xs = placed.to.map(p => p.x), ys = placed.to.map(p => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const area = Math.max(1, (x1 - x0) * (y1 - y0));
  return Math.max(0, Math.min(x1, canvas.width) - Math.max(x0, 0)) * Math.max(0, Math.min(y1, canvas.height) - Math.max(y0, 0)) / area;
}

/* ---------- Which pieces can be shown ---------- */
function needs(item) {
  if (GARMENTS.includes(item.slot)) return item.slot === 'bottom' ? [23, 24] : [11, 12];
  if (item.slot === 'glasses') return [0, 2, 5, 9, 10];
  if (item.slot === 'earrings') return [0, 2, 5, 9, 10];
  if (item.slot === 'necklace') return [11, 12];
  return [11, 12];
}

function score(item) {
  if (!points) return 0;
  let s = Math.min(...needs(item).map(i => points[i].y < canvas.height * 1.02 ? points[i].v : 0));
  if (item.slot === 'earrings') s = Math.min(s, Math.max(points[7].v, points[8].v));
  if (item.slot === 'bag' && item.carry !== 'shoulder') s = Math.min(s, Math.max(points[15].v, points[16].v));
  return s;
}

/* ---------- Drawing ---------- */
// The person mask from MediaPipe has blocky edges: shrinking it and stretching it
// back gives a soft, natural edge (used for the backgrounds and for hands in front).
const soft = document.createElement('canvas');
const softPen = soft.getContext('2d');
let personMask = null;
function softMask() {
  if (!mask) return null;
  const w = Math.max(16, Math.round(canvas.width / 3));
  const h = Math.max(16, Math.round(canvas.height / 3));
  if (soft.width !== w || soft.height !== h) { soft.width = w; soft.height = h; }
  softPen.imageSmoothingQuality = 'high';
  softPen.globalCompositeOperation = 'copy';
  softPen.drawImage(mask, 0, 0, w, h);
  // Firm up the edge: unsure pixels become more clearly person or background.
  softPen.globalCompositeOperation = 'destination-in';
  softPen.drawImage(soft, 0, 0);
  softPen.globalCompositeOperation = 'source-over';
  softPen.drawImage(soft, 0, 0);
  return soft;
}

// A small readable copy of the person mask, to measure how wide the arms are.
const maskProbe = document.createElement('canvas');
const maskProbePen = maskProbe.getContext('2d', { willReadFrequently: true });
let maskPixels = null;
function readMask() {
  maskPixels = null;
  if (!mask) return;
  const w = 160;
  const h = Math.max(1, Math.round(w * canvas.height / canvas.width));
  if (maskProbe.width !== w || maskProbe.height !== h) { maskProbe.width = w; maskProbe.height = h; }
  maskProbePen.clearRect(0, 0, w, h);
  maskProbePen.drawImage(mask, 0, 0, w, h);
  maskPixels = maskProbePen.getImageData(0, 0, w, h).data;
}

// Is this point of the canvas on the person? (0 to 255)
function personAt(x, y) {
  const w = maskProbe.width, h = maskProbe.height;
  const px = Math.floor((live ? canvas.width - x : x) * w / canvas.width);
  const py = Math.floor(y * h / canvas.height);
  if (px < 0 || py < 0 || px >= w || py >= h) return 0;
  return maskPixels[(py * w + px) * 4 + 3];
}

// How far the person goes from a point in one direction (for example from the middle
// of an arm to its outer edge), or null when it cannot be measured.
function reachOfPerson(from, direction, limit) {
  if (!maskPixels) return null;
  const step = canvas.width / maskProbe.width / 2;
  for (let t = 0; t <= limit; t += step) {
    if (personAt(from.x + direction.x * t, from.y + direction.y * t) < 128) return t;
  }
  return null;
}

const cut = document.createElement('canvas');
const cutPen = cut.getContext('2d');
const tiny = document.createElement('canvas');
const tinyPen = tiny.getContext('2d');

function drawBackground(mode) {
  const w = canvas.width, h = canvas.height;
  ctx.save();
  if (mode === 'camera' || !personMask) {
    if (live) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(source, 0, 0, w, h);
    ctx.restore();
    return;
  }
  // The person, cut out with the mask.
  if (cut.width !== w || cut.height !== h) { cut.width = w; cut.height = h; }
  cutPen.globalCompositeOperation = 'copy';
  cutPen.imageSmoothingQuality = 'high';
  cutPen.drawImage(personMask, 0, 0, w, h);
  cutPen.globalCompositeOperation = 'source-in';
  cutPen.drawImage(source, 0, 0, w, h);
  cutPen.globalCompositeOperation = 'source-over';

  if (mode === 'studio') {
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.38, h * 0.05, w * 0.5, h * 0.45, Math.max(w, h) * 0.75);
    glow.addColorStop(0, '#ece7e0');
    glow.addColorStop(0.6, '#d3ccc3');
    glow.addColorStop(1, '#a89f95');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  } else {
    // Blur: shrink the picture a lot, then stretch it back.
    tiny.width = Math.max(8, Math.round(w / 24));
    tiny.height = Math.max(8, Math.round(h / 24));
    tinyPen.drawImage(source, 0, 0, tiny.width, tiny.height);
    if (live) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tiny, 0, 0, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (live) { ctx.translate(w, 0); ctx.scale(-1, 1); }
  if (mode === 'studio') {
    ctx.shadowColor = 'rgba(40, 30, 20, 0.28)';
    ctx.shadowBlur = w / 40;
    ctx.shadowOffsetX = (live ? -1 : 1) * w / 90;
    ctx.shadowOffsetY = w / 160;
  }
  ctx.drawImage(cut, 0, 0);
  ctx.restore();
}

function layerOnto(alpha, garment) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = garment ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.25)';
  ctx.shadowBlur = canvas.width / (garment ? 90 : 160);
  ctx.shadowOffsetY = canvas.width / (garment ? 300 : 450);
  ctx.drawImage(Renderer.canvas, 0, 0);
  ctx.restore();
}

// Without WebGL: place the picture with one rotation and scale (no bending, no blending).
function drawPlain(picture, placed, alpha) {
  const map = fitSimilarity(placed.from, placed.to);
  const o = map([0, 0]), x = map([1, 0]), y = map([0, 1]);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.setTransform(x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y);
  ctx.drawImage(picture, 0, 0);
  ctx.restore();
}

function update(item, now, dt) {
  const s = score(item);
  item.on = item.on ? s > 0.35 : s > 0.6;
  if (!live) item.on = s > 0.5;
  const target = item.on ? 1 : 0;
  item.alpha = live ? item.alpha + (target - item.alpha) * Math.min(1, dt * 9) : target;
  if (!item.on) return;
  if (GARMENTS.includes(item.slot)) {
    item.placed = garmentPoints(item);
    item.shapes = frontShapes(item);
  } else if (item.slot === 'glasses') {
    item.pieces = glassesPoints(item);
  } else if (item.slot === 'earrings') {
    item.pieces = earringPlacements(item, now);
  } else if (item.slot === 'necklace') {
    item.placed = necklacePoints(item);
  } else {
    const bag = bagPlacement(item, now);
    if (bag) {
      item.pieces = [{ picture: bag.picture, placed: bag.placed, alpha: 1 }];
      item.shapes = bag.shapes;
      item.hint = insideShare(bag.placed) < 0.35;
    } else item.on = false;
  }
}

let lastDraw = 0;
function draw() {
  if (!source) return;
  const now = performance.now();
  const dt = lastDraw ? Math.min(0.2, (now - lastDraw) / 1000) : 0;
  lastDraw = now;
  const clean = shotPending;
  const comparing = $('compare').checked && !clean;
  const w = canvas.width, h = canvas.height;
  personMask = softMask();

  drawBackground(comparing ? 'camera' : background);
  ctx.save();
  if (comparing) {
    ctx.beginPath();
    ctx.rect(split * w, 0, w - split * w, h);
    ctx.clip();
    if (background !== 'camera') drawBackground(background);
  }

  const items = ORDER.map(slot => worn[slot]).filter(Boolean);
  if (points) {
    if (!live || now - scene.at > 200) analyse(now);
    if (items.some(item => item.edges && item.edges.length)) readMask();
    if (Renderer) {
      Renderer.frame(live ? video : source, live);
      Renderer.person(personMask);
    }
    items.forEach(item => update(item, now, dt));
    items.filter(item => item.alpha > 0.01 && (item.placed || item.pieces)).forEach(item => {
      const garment = GARMENTS.includes(item.slot);
      if (!Renderer) {
        if (item.pieces) item.pieces.forEach(piece => drawPlain(piece.picture, piece.placed, item.alpha * piece.alpha));
        else drawPlain(item.tex, item.placed, item.alpha);
        return;
      }
      Renderer.begin(w, h);
      if (item.pieces) {
        item.pieces.forEach(piece => Renderer.draw(piece.picture, piece.placed.from, piece.placed.to, { ...look('accessory', item.shapes || []), opacity: piece.alpha }));
        layerOnto(item.alpha, false);
        return;
      }
      Renderer.draw(item.tex, item.placed.from, item.placed.to, { ...look(garment ? 'garment' : 'accessory', item.shapes || []), gaps: item.gaps });
      layerOnto(item.alpha, garment);
    });
  }
  ctx.restore();

  if (!clean) {
    if (comparing) drawCompare();
    if ($('tracking').checked && points) drawTracking();
  }
  if (shotPending) {
    shotPending = false;
    savePicture();
  }

  if (!points) {
    if (live && !clean) drawGuide();
    statusText.textContent = 'No person found. Step back so your head and shoulders are in the picture.';
    return;
  }
  // Too close: the shoulders are at the edge of the picture.
  if (live && !clean && (points[11].x < w * 0.03 || points[12].x > w * 0.97 || points[12].x < w * 0.03 || points[11].x > w * 0.97 || points[0].y < h * 0.04)) {
    drawGuide();
    statusText.textContent = 'Step back a little, so your shoulders fit inside the outline.';
    return;
  }
  const hidden = items.filter(item => !item.on);
  const low = items.find(item => item.on && item.hint);
  statusText.textContent = hidden.length
    ? 'Move so the camera can see: ' + hidden.map(item => item.name).join(', ')
    : low ? 'Raise your hand a little to see the ' + low.name + '.'
      : items.length ? 'Looking good.' : 'Pick a piece from the list.';
}

// An outline of where to stand, shown until the person is in the picture.
function drawGuide() {
  const w = canvas.width, h = canvas.height;
  const s = Math.min(w, h);
  const cx = w / 2;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = Math.max(2, s / 260);
  ctx.setLineDash([s / 45, s / 70]);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = s / 120;
  const head = { x: cx, y: h * 0.28, r: s * 0.11 };
  ctx.beginPath();
  ctx.ellipse(head.x, head.y, head.r * 0.82, head.r, 0, 0, Math.PI * 2);
  ctx.stroke();
  const neck = head.y + head.r * 1.05;
  const shoulder = s * 0.36;
  ctx.beginPath();
  ctx.moveTo(cx - head.r * 0.45, neck);
  ctx.quadraticCurveTo(cx - head.r * 0.5, neck + s * 0.06, cx - shoulder * 0.55, neck + s * 0.08);
  ctx.quadraticCurveTo(cx - shoulder, neck + s * 0.1, cx - shoulder * 1.02, h * 0.98);
  ctx.moveTo(cx + head.r * 0.45, neck);
  ctx.quadraticCurveTo(cx + head.r * 0.5, neck + s * 0.06, cx + shoulder * 0.55, neck + s * 0.08);
  ctx.quadraticCurveTo(cx + shoulder, neck + s * 0.1, cx + shoulder * 1.02, h * 0.98);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#fff';
  ctx.font = `${Math.round(s / 26)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('Stand inside the outline', cx, h * 0.08);
  ctx.restore();
}

function drawCompare() {
  const x = split * canvas.width;
  const s = Math.max(1, canvas.width / 900);
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.fillRect(x - s, 0, 2 * s, canvas.height);
  ctx.beginPath();
  ctx.arc(x, canvas.height / 2, 18 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6b2a2f';
  ctx.font = `${13 * s}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('◀ ▶', x, canvas.height / 2);
  ctx.font = `${14 * s}px Georgia, serif`;
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 6 * s;
  ctx.textAlign = 'left';
  ctx.fillText('BEFORE', 16 * s, 24 * s);
  ctx.textAlign = 'right';
  ctx.fillText('AFTER', canvas.width - 16 * s, 24 * s);
  ctx.restore();
}

function drawTracking() {
  const s = Math.max(1, canvas.width / 900);
  ctx.save();
  ctx.lineWidth = 2.5 * s;
  ctx.strokeStyle = 'rgba(201, 162, 126, 0.95)';
  ctx.fillStyle = '#fff';
  BONES.forEach(([a, b]) => {
    if (points[a].v < 0.5 || points[b].v < 0.5) return;
    ctx.beginPath();
    ctx.moveTo(points[a].x, points[a].y);
    ctx.lineTo(points[b].x, points[b].y);
    ctx.stroke();
  });
  points.forEach(p => {
    if (p.v < 0.5) return;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.5 * s, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.font = `${14 * s}px Georgia, serif`;
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 6 * s;
  ctx.fillText(live ? `33 body points · ${Math.round(fps)} fps` : '33 body points', 16 * s, canvas.height - 18 * s);
  ctx.restore();
}

/* ---------- Camera, photo and buttons ---------- */
async function loop() {
  if (!live) return;
  if (video.readyState >= 2 && !busy) {
    busy = true;
    try {
      await pose.send({ image: video });
    } catch (error) {
      console.error(error);
      statusText.textContent = 'Body tracking stopped. Close the camera and open it again.';
    }
    busy = false;
  }
  requestAnimationFrame(loop);
}

function fit(width, height) {
  canvas.width = width;
  canvas.height = height;
}

function reset() {
  points = null;
  mask = null;
  filters = [];
  lastFrame = 0;
  Object.values(worn).forEach(item => {
    Object.assign(item, { alpha: 0, on: false, swings: {}, flip: undefined, side: undefined, hand: undefined, half: {} });
  });
}

function stopCamera() {
  live = false;
  if (video.srcObject) video.srcObject.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  $('start').textContent = 'Open camera';
}

$('start').addEventListener('click', async () => {
  if (live) return stopCamera();
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    await video.play();
  } catch (error) {
    statusText.textContent = 'Could not open the camera. Allow camera access and close other apps that use it.';
    return;
  }
  fit(video.videoWidth, video.videoHeight);
  source = video;
  reset();
  live = true;
  $('start').textContent = 'Close camera';
  statusText.textContent = 'Starting the body tracking...';
  loop();
});

$('photo').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  stopCamera();
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
  } catch (error) {
    statusText.textContent = 'This file could not be opened as a picture.';
    return;
  }
  // Very large photos are made smaller (faster, and the same quality on screen).
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const photo = document.createElement('canvas');
  photo.width = Math.round(img.width * k);
  photo.height = Math.round(img.height * k);
  photo.getContext('2d').drawImage(img, 0, 0, photo.width, photo.height);
  URL.revokeObjectURL(img.src);
  fit(photo.width, photo.height);
  source = photo;
  reset();
  statusText.textContent = 'Finding the body in your photo...';
  await pose.reset();
  await pose.send({ image: photo });
  event.target.value = '';
});

// The saved picture gets a VÉLORA band at the bottom with the pieces worn.
function brandedPicture() {
  const pieces = ORDER.map(slot => worn[slot]).filter(Boolean);
  const w = canvas.width;
  const band = Math.round(Math.max(70, w * 0.11));
  const out = document.createElement('canvas');
  out.width = w;
  out.height = canvas.height + band;
  const pen = out.getContext('2d');
  pen.drawImage(canvas, 0, 0);
  pen.fillStyle = '#1d1f24';
  pen.fillRect(0, canvas.height, w, band);
  pen.fillStyle = '#c9a27e';
  pen.fillRect(0, canvas.height, w, Math.max(2, band * 0.03));
  const pad = band * 0.3;
  pen.fillStyle = '#f1ebe6';
  pen.textBaseline = 'middle';
  pen.font = `${Math.round(band * 0.36)}px 'Cormorant Garamond', Georgia, serif`;
  pen.fillText('V É L O R A', pad, canvas.height + band * 0.42);
  pen.font = `${Math.round(band * 0.16)}px Georgia, serif`;
  pen.fillStyle = '#b9b3ad';
  pen.fillText('Virtual try-on · ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), pad, canvas.height + band * 0.76);
  if (pieces.length) {
    pen.textAlign = 'right';
    pen.fillStyle = '#f1ebe6';
    pen.font = `${Math.round(band * 0.17)}px Georgia, serif`;
    const lines = pieces.slice(0, 3).map(item => `${item.name} · ${money(item.price)}`);
    if (pieces.length > 3) lines[2] = `+ ${pieces.length - 2} more pieces`;
    lines.forEach((line, i) => pen.fillText(line, w - pad, canvas.height + band * (0.5 + (i - (lines.length - 1) / 2) * 0.26)));
  }
  return out;
}

function savePicture() {
  const link = document.createElement('a');
  link.download = 'velora-try-on.png';
  link.href = brandedPicture().toDataURL('image/png');
  link.click();
  const flash = $('flash');
  flash.classList.remove('on');
  void flash.offsetWidth;
  flash.classList.add('on');
}

function takePicture() {
  if (!source) return;
  shotPending = true;
  if (!live) draw();
}

$('shot').addEventListener('click', takePicture);

$('timer').addEventListener('click', () => {
  const count = $('countdown');
  if (!source || !count.hidden) return;
  let left = 3;
  count.textContent = left;
  count.hidden = false;
  const tick = setInterval(() => {
    left--;
    if (left > 0) {
      count.textContent = left;
      return;
    }
    clearInterval(tick);
    count.hidden = true;
    takePicture();
  }, 1000);
});

$('clear').addEventListener('click', () => {
  Object.keys(worn).forEach(slot => delete worn[slot]);
  render();
});

document.querySelectorAll('#background button').forEach(button => {
  button.addEventListener('click', () => {
    background = button.dataset.bg;
    document.querySelectorAll('#background button').forEach(b => b.classList.toggle('active', b === button));
    if (!live) draw();
  });
});

['compare', 'tracking'].forEach(id => $(id).addEventListener('change', () => { if (!live) draw(); }));

// Drag the before/after line.
let dragging = false;
const moveSplit = event => {
  const box = canvas.getBoundingClientRect();
  split = clamp((event.clientX - box.left) / box.width, 0.02, 0.98);
  if (!live) draw();
};
canvas.addEventListener('pointerdown', event => {
  if (!$('compare').checked) return;
  dragging = true;
  canvas.setPointerCapture(event.pointerId);
  moveSplit(event);
});
canvas.addEventListener('pointermove', event => { if (dragging) moveSplit(event); });
canvas.addEventListener('pointerup', () => { dragging = false; });

const SLIDERS = { size: 100, shift: 0, width: 100, length: 100 };
Object.keys(SLIDERS).forEach(id => {
  const input = $(id);
  try { input.value = localStorage.getItem('tryon-' + id) || input.value; } catch (error) {}
  input.addEventListener('input', () => {
    try { localStorage.setItem('tryon-' + id, input.value); } catch (error) {}
    if (!live) draw();
  });
});
$('resetFit').addEventListener('click', () => {
  Object.entries(SLIDERS).forEach(([id, value]) => {
    $(id).value = value;
    try { localStorage.removeItem('tryon-' + id); } catch (error) {}
  });
  if (!live) draw();
});

/* ---------- Products ---------- */
const loadImage = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

async function wear(product) {
  if (worn[product.slot] && worn[product.slot].image === product.image) {
    delete worn[product.slot];
    render();
    return;
  }
  let img;
  try {
    img = await loadImage(product.file);
  } catch (error) {
    statusText.textContent = 'Could not load this piece.';
    return;
  }
  const item = { ...product, img, alpha: 0, on: false, swings: {} };
  item.tex = Prep.clean(img, product);
  if (product.points) {
    item.covers = covered(item);
    item.collar = collarOf(item);
    item.edges = sleeveEdges(item);
    // Only long sleeves leave a gap to close; bare arms must stay visible.
    if (item.covers['13'] && item.covers['14']) item.gaps = Prep.fillGaps(item.tex, product.points);
  }
  if (product.slot === 'earrings' || product.carry === 'shoulder') item.mirrored = Prep.mirror(item.tex);
  if (product.slot === 'earrings' || product.slot === 'bag') item.centre = Prep.centreOf(item.tex);
  if (product.armFile) {
    try {
      item.armPicture = Prep.clean(await loadImage(product.armFile), {});
      item.armMirrored = Prep.mirror(item.armPicture);
    } catch (error) {
      item.armPicture = null;
    }
  }
  worn[product.slot] = item;
  if (product.slot === 'full') { delete worn.top; delete worn.bottom; }
  if (product.slot === 'top' || product.slot === 'bottom') delete worn.full;
  render();
}

// Which body points the piece covers (for example, long sleeves cover the wrists).
function covered(item) {
  const probe = document.createElement('canvas');
  probe.width = item.tex.width;
  probe.height = item.tex.height;
  const pen = probe.getContext('2d', { willReadFrequently: true });
  pen.drawImage(item.tex, 0, 0);
  const radius = Math.round(item.tex.width * 0.04);
  return Object.fromEntries(Object.entries(item.points).map(([id, [x, y]]) => {
    const data = pen.getImageData(x - radius, y - radius, radius * 2, radius * 2).data;
    return [id, data.some((value, i) => i % 4 === 3 && value > 100)];
  }));
}

// Points on the outer edge of each sleeve in the picture: from the middle line of the
// arm, walk outwards (away from the body) until the picture ends.
function sleeveEdges(item) {
  const src = item.points;
  if (item.slot === 'bottom' || !src['11'] || !src['12'] || !src['23'] || !src['24']) return [];
  const w = item.tex.width, h = item.tex.height;
  const data = item.tex.getContext('2d').getImageData(0, 0, w, h).data;
  const alphaAt = (x, y) => {
    const xi = Math.round(x), yi = Math.round(y);
    return xi < 0 || yi < 0 || xi >= w || yi >= h ? 0 : data[(yi * w + xi) * 4 + 3];
  };
  const body = ['11', '12', '23', '24'].reduce((c, id) => [c[0] + src[id][0] / 4, c[1] + src[id][1] / 4], [0, 0]);
  const outwards = (a, b) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return n[0] * (m[0] - body[0]) + n[1] * (m[1] - body[1]) < 0 ? [-n[0], -n[1]] : n;
  };
  const edges = [];
  const walk = (m, n, limit, info) => {
    let t = 0;
    while (t < limit && alphaAt(m[0] + n[0] * t, m[1] + n[1] * t) > 80) t++;
    if (t >= 3 && t < limit) edges.push({ ...info, at: [m[0] + n[0] * t, m[1] + n[1] * t], half: t });
  };
  [['11', '13', '15'], ['12', '14', '16']].forEach(([s, e, h]) => {
    [[s, e], [e, h]].forEach(([a, b]) => {
      if (!src[a] || !src[b] || !item.covers[b]) return;
      const length = Math.hypot(src[b][0] - src[a][0], src[b][1] - src[a][1]);
      const n = outwards(src[a], src[b]);
      [0.35, 0.65].forEach(t => {
        const m = [src[a][0] + (src[b][0] - src[a][0]) * t, src[a][1] + (src[b][1] - src[a][1]) * t];
        walk(m, n, length * 0.6, { a, b, t, key: `${a}-${b}-${t}` });
      });
    });
    if (src[e] && src[h] && item.covers[e] && item.covers[h]) {
      const n1 = outwards(src[s], src[e]), n2 = outwards(src[e], src[h]);
      const length = Math.hypot(n1[0] + n2[0], n1[1] + n2[1]) || 1;
      const reach = Math.hypot(src[e][0] - src[s][0], src[e][1] - src[s][1]) * 0.6;
      walk(src[e], [(n1[0] + n2[0]) / length, (n1[1] + n2[1]) / length], reach, { a: s, b: e, c: h, corner: true, key: `${e}-corner` });
    }
  });
  return edges;
}

// The two top points of the collar, so it can sit around the neck.
function collarOf(item) {
  const src = item.points;
  if (item.slot === 'bottom' || !src['11'] || !src['12']) return null;
  const probe = document.createElement('canvas');
  probe.width = item.tex.width;
  probe.height = item.tex.height;
  const pen = probe.getContext('2d', { willReadFrequently: true });
  pen.drawImage(item.tex, 0, 0);
  const width = src['11'][0] - src['12'][0];
  const centre = (src['11'][0] + src['12'][0]) / 2;
  const line = (src['11'][1] + src['12'][1]) / 2;
  const peaks = [1, -1].map(side => {
    const x = Math.round(centre + side * width * 0.17);
    const column = pen.getImageData(x, 0, 1, probe.height).data;
    let y = 0;
    while (y < probe.height && column[y * 4 + 3] < 120) y++;
    return [x, y];
  });
  return peaks.every(([, y]) => y < line - Math.abs(width) * 0.08) ? peaks : null;
}

// The cart is the same one the shop uses (saved in the browser).
const readCart = () => {
  try { return JSON.parse(localStorage.getItem('veloraCart') || '[]'); } catch (error) { return []; }
};
function showCartCount() {
  const total = readCart().reduce((n, x) => n + (Number(x.quantity) || 0), 0);
  document.querySelectorAll('[data-cart-count]').forEach(el => { el.textContent = total; });
}
function addToBag(pieces) {
  const cart = readCart();
  pieces.forEach(({ item, size }) => {
    const existing = cart.find(x => x.productId === item.sku && x.size === size);
    if (existing) existing.quantity++;
    else cart.push({ productId: item.sku, name: item.name, price: item.price, size, colour: item.colour, quantity: 1 });
  });
  try { localStorage.setItem('veloraCart', JSON.stringify(cart)); } catch (error) {}
  showCartCount();
}

function render() {
  $('tabs').replaceChildren(...TABS.map(([slot, label]) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.slot = slot;
    button.className = slot === tab ? 'active' : '';
    button.addEventListener('click', () => { tab = slot; render(); });
    return button;
  }));
  const shown = products.filter(p => p.slot === tab && (group === 'all' || p.group === group || !/(Men|Women)/.test(p.group)));
  $('list').replaceChildren(...shown.map(product => {
    const button = document.createElement('button');
    button.className = worn[tab] && worn[tab].image === product.image ? 'item on' : 'item';
    const img = document.createElement('img');
    img.src = product.image;
    img.alt = product.name;
    const name = document.createElement('div');
    name.textContent = product.name;
    const price = document.createElement('span');
    price.className = 'price';
    price.textContent = money(product.price);
    name.append(price);
    button.append(img, name);
    button.addEventListener('click', () => wear(product));
    return button;
  }));

  // Your look: each piece with its price and size, and one button to buy the look.
  const wearing = ORDER.map(slot => worn[slot]).filter(Boolean);
  $('wearing').replaceChildren(...wearing.map(item => {
    const row = document.createElement('div');
    row.className = 'worn';
    const img = document.createElement('img');
    img.src = item.image;
    img.alt = '';
    const info = document.createElement('div');
    const link = document.createElement('a');
    link.href = 'product.html?id=' + encodeURIComponent(item._id);
    link.textContent = item.name;
    const price = document.createElement('span');
    price.className = 'price';
    price.textContent = money(item.price);
    info.append(link, price);
    const size = document.createElement('select');
    size.setAttribute('aria-label', 'Size for ' + item.name);
    size.append(new Option('Size', ''), ...(item.sizes || []).filter(x => x !== '—').map(x => new Option(x, x)));
    size.value = item.chosenSize || '';
    size.addEventListener('change', () => { item.chosenSize = size.value; $('bagNote').textContent = ''; });
    const remove = document.createElement('button');
    remove.className = 'remove';
    remove.textContent = '×';
    remove.title = 'Take off';
    remove.addEventListener('click', () => { delete worn[item.slot]; render(); });
    row.append(img, info, size, remove);
    return row;
  }));
  $('lookTotal').textContent = money(wearing.reduce((sum, item) => sum + Number(item.price || 0), 0));
  $('look').hidden = !wearing.length;
  if (!live) draw();
}

$('addLook').addEventListener('click', () => {
  const wearing = ORDER.map(slot => worn[slot]).filter(Boolean);
  const missing = wearing.filter(item => (item.sizes || []).length && !item.chosenSize);
  if (missing.length) {
    $('bagNote').textContent = 'Choose a size for: ' + missing.map(item => item.name).join(', ');
    return;
  }
  const out = wearing.filter(item => Number(item.stock) <= 0);
  if (out.length) {
    $('bagNote').textContent = 'Currently unavailable: ' + out.map(item => item.name).join(', ');
    return;
  }
  addToBag(wearing.map(item => ({ item, size: item.chosenSize || 'One size' })));
  $('bagNote').textContent = wearing.length === 1 ? 'Added to your bag.' : `The look (${wearing.length} pieces) was added to your bag.`;
});

document.querySelectorAll('#group button').forEach(button => {
  button.addEventListener('click', () => {
    group = button.dataset.group;
    document.querySelectorAll('#group button').forEach(b => b.classList.toggle('active', b === button));
    render();
  });
});

async function load() {
  try {
    const [response, items] = await Promise.all([fetch('/api/products'), fetch('tryon/items.json').then(r => r.json())]);
    const result = await response.json();
    products = result.data
      .map(product => ({ ...product, ...items[product.image.split('/').pop()] }))
      .filter(product => product.slot);
    render();
  } catch (error) {
    statusText.textContent = 'Could not load the products. Make sure the server is running.';
  }
}

statusText.textContent = 'Loading the body tracking model...';
Promise.resolve(pose.initialize && pose.initialize())
  .then(() => {
    $('loading').hidden = true;
    if (!source) statusText.textContent = 'Open the camera or use a photo, then pick a piece. Your picture stays on your device.';
  })
  .catch(() => {
    $('loading').querySelector('p').textContent = 'The body tracking could not load. Refresh the page to try again.';
    statusText.textContent = 'The body tracking model could not load. Refresh the page to try again.';
  });
showCartCount();
load();
