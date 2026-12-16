const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');
const statusText = document.getElementById('status');
const video = document.createElement('video');
video.playsInline = true;
video.muted = true;

const TABS = [['top', 'Tops'], ['bottom', 'Bottoms'], ['full', 'Dresses'], ['outer', 'Jackets'], ['glasses', 'Glasses'], ['earrings', 'Earrings'], ['necklace', 'Necklaces'], ['bag', 'Bags']];
const ORDER = ['bottom', 'top', 'full', 'outer', 'necklace', 'earrings', 'glasses', 'bag'];
const worn = {};
let products = [];
let tab = 'top';
let source = null;
let points = null;
let live = false;

const pose = new Pose({ locateFile: file => 'vendor/pose/' + file });
pose.setOptions({ modelComplexity: 1, smoothLandmarks: true });
pose.onResults(results => {
  if (live) source = results.image;
  const found = results.poseLandmarks;
  if (!found) {
    points = null;
  } else {
    points = found.map((p, i) => {
      const next = { x: (live ? 1 - p.x : p.x) * canvas.width, y: p.y * canvas.height, v: p.visibility };
      const old = live && points && points[i];
      if (!old) return next;
      const k = Math.min(1, Math.max(0.2, Math.hypot(next.x - old.x, next.y - old.y) / (canvas.width * 0.025)));
      return { x: old.x + (next.x - old.x) * k, y: old.y + (next.y - old.y) * k, v: old.v * 0.5 + next.v * 0.5 };
    });
  }
  draw();
});

const seen = (...ids) => ids.every(i => points[i] && points[i].v > 0.5 && points[i].y < canvas.height * 1.02);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pair = (a, b) => [points[a], points[b]].sort((p, q) => p.x - q.x);
const tilt = ([a, b]) => Math.atan2(b.y - a.y, b.x - a.x);

function place(img, anchor, at, angle, scaleX, scaleY) {
  const size = document.getElementById('size').value / 100;
  const shift = Number(document.getElementById('shift').value);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = canvas.width / 80;
  ctx.shadowOffsetY = canvas.width / 250;
  ctx.translate(at.x, at.y + shift);
  ctx.rotate(angle);
  ctx.scale(scaleX * size, scaleY * size);
  ctx.drawImage(img, -anchor.x, -anchor.y);
  ctx.restore();
}

const PARTNER = { 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15, 23: 24, 24: 23, 25: 26, 26: 25, 27: 28, 28: 27 };
let light = 1;
let lightAt = 0;

function targets(item) {
  const src = item.points;
  const upper = item.slot !== 'bottom';
  const [left, right] = upper ? ['11', '12'] : ['23', '24'];
  const flip = (src[left][0] - src[right][0]) * (points[left].x - points[right].x) < 0;
  const user = id => points[flip ? PARTNER[id] : id];
  const usable = id => { const p = user(id); return p.v > 0.6 && p.y < canvas.height * 1.05; };
  const from = [];
  const to = [];
  const add = (p, q) => { from.push({ x: p[0], y: p[1] }); to.push({ x: q.x, y: q.y }); };
  const spread = (id, other, factor) => {
    const p = user(id), o = user(other), m = mid(p, o);
    return { x: m.x + (p.x - m.x) * factor, y: m.y + (p.y - m.y) * factor };
  };
  const scale = gap(user(left), user(right)) / Math.abs(src[left][0] - src[right][0]);

  const lower = p => ({ x: p.x, y: p.y + gap(user('11'), user('12')) * -0.015 });
  if (upper) {
    add(src['11'], lower(spread('11', '12', item.slot === 'outer' ? 1.22 : 1.15)));
    add(src['12'], lower(spread('12', '11', item.slot === 'outer' ? 1.22 : 1.15)));
    if (src['23'] && src['24']) {
      const length = (src['23'][1] + src['24'][1] - src['11'][1] - src['12'][1]) / 2 * scale;
      ['23', '24'].forEach(id => {
        const shoulder = id === '23' ? '11' : '12';
        const hip = usable('23') && usable('24')
          ? spread(id, PARTNER[id], item.slot === 'top' ? 1.18 : 1.34)
          : { x: user(shoulder).x + (mid(user('11'), user('12')).x - user(shoulder).x) * 0.25, y: user(shoulder).y + length };
        add(src[id], hip);
      });
    }
    [['11', '13', '15'], ['12', '14', '16']].forEach(arm => {
      for (let i = 1; i < 3; i++) {
        const start = arm[i - 1], end = arm[i];
        if (!src[end] || !usable(end)) break;
        const halfway = [(src[start][0] + src[end][0]) / 2, (src[start][1] + src[end][1]) / 2];
        const inner = i === 1 ? spread(start, PARTNER[start], 1.1) : user(start);
        if (item.covers[end] || i === 1) add(halfway, mid(inner, user(end)));
        if (item.covers[end]) add(src[end], user(end));
      }
    });
    if (item.collar && points[9].v > 0.5 && points[10].v > 0.5) {
      const mouth = mid(points[9], points[10]);
      const base = mid(user('11'), user('12'));
      const width = gap(user('11'), user('12'));
      const side = Math.sign(user('11').x - user('12').x);
      const neckY = mouth.y + (base.y - mouth.y) * 0.38;
      item.collar.forEach(([x, y], i) => add([x, y], { x: mouth.x * 0.3 + base.x * 0.7 + (i ? -side : side) * width * 0.17, y: neckY }));
    }
    if (item.image.endsWith('product-26.png')) ['25', '26', '27', '28'].forEach(id => { if (src[id] && usable(id)) add(src[id], user(id)); });
  } else {
    const lift = gap(user('23'), user('24')) * 0.3;
    ['23', '24'].forEach(id => {
      const p = spread(id, PARTNER[id], 2);
      add(src[id], { x: p.x, y: p.y - lift });
    });
    const waist = mid(user('23'), user('24'));
    ['25', '26', '27', '28'].forEach(id => {
      if (!src[id]) return;
      if (item.long && usable(id)) {
        add(src[id], user(id));
        return;
      }
      const hipY = (src['23'][1] + src['24'][1]) / 2;
      const hipX = (src['23'][0] + src['24'][0]) / 2;
      add(src[id], { x: waist.x + (src[id][0] - hipX) * scale * 2, y: waist.y - lift + (src[id][1] - hipY) * scale * 2 });
    });
  }

  const size = document.getElementById('size').value / 100;
  const shift = Number(document.getElementById('shift').value);
  const centre = mid(to[0], to[1]);
  const width = document.getElementById('width').value / 100;
  const length = document.getElementById('length').value / 100;
  return [from, to.map(p => ({ x: centre.x + (p.x - centre.x) * size * width, y: centre.y + (p.y - centre.y) * size * length + shift }))];
}

function sampleLight() {
  if (Date.now() - lightAt < 1000) return;
  lightAt = Date.now();
  const probe = document.createElement('canvas');
  probe.width = probe.height = 16;
  const pen = probe.getContext('2d', { willReadFrequently: true });
  pen.drawImage(source, 0, 0, 16, 16);
  const data = pen.getImageData(0, 0, 16, 16).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.3 * data[i] + 0.6 * data[i + 1] + 0.1 * data[i + 2];
  light = Math.min(1.08, Math.max(0.72, sum / 256 / 150));
}

function drawGarment(item) {
  const [from, to] = targets(item);
  sampleLight();
  const layer = Warp(item.img, from, to, canvas.width, canvas.height);
  ctx.save();
  ctx.filter = `brightness(${light})`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
  ctx.shadowBlur = canvas.width / 90;
  ctx.shadowOffsetY = canvas.width / 300;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

function covered(item) {
  const probe = document.createElement('canvas');
  probe.width = item.img.width;
  probe.height = item.img.height;
  const pen = probe.getContext('2d', { willReadFrequently: true });
  pen.drawImage(item.img, 0, 0);
  const radius = Math.round(item.img.width * 0.04);
  return Object.fromEntries(Object.entries(item.points).map(([id, [x, y]]) => {
    const data = pen.getImageData(x - radius, y - radius, radius * 2, radius * 2).data;
    return [id, data.some((value, i) => i % 4 === 3 && value > 100)];
  }));
}

function collarOf(item) {
  const src = item.points;
  if (item.slot === 'bottom' || !src['11'] || !src['12']) return null;
  const probe = document.createElement('canvas');
  probe.width = item.img.width;
  probe.height = item.img.height;
  const pen = probe.getContext('2d', { willReadFrequently: true });
  pen.drawImage(item.img, 0, 0);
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

function drawItem(item) {
  const { img, slot } = item;
  if (slot === 'top' || slot === 'full' || slot === 'outer') {
    if (!seen(11, 12)) return false;
    drawGarment(item);
  } else if (slot === 'bottom') {
    if (!seen(23, 24)) return false;
    drawGarment(item);
  } else if (slot === 'glasses') {
    if (!seen(2, 5)) return false;
    const eyes = pair(2, 5);
    const scale = gap(...eyes) * 2.3 / (img.width * 0.72);
    place(img, { x: img.width * 0.36, y: img.height * 0.55 }, mid(...eyes), tilt(eyes) - 0.16, scale, scale);
  } else if (slot === 'earrings') {
    if (!seen(7, 8, 2, 5)) return false;
    const unit = gap(points[2], points[5]);
    const scale = unit * 0.45 / img.height;
    pair(7, 8).forEach(ear => place(img, { x: img.width / 2, y: 0 }, { x: ear.x, y: ear.y + unit * 0.25 }, 0, scale, scale));
  } else if (slot === 'necklace') {
    if (!seen(11, 12)) return false;
    const shoulders = pair(11, 12);
    const at = mid(...shoulders);
    at.y -= gap(...shoulders) * 0.22;
    const scale = gap(...shoulders) * 0.4 / img.width;
    place(img, { x: img.width / 2, y: 0 }, at, tilt(shoulders), scale, scale);
  } else {
    const wrist = [15, 16].find(i => seen(i));
    if (wrist === undefined || !seen(11, 12)) return false;
    const width = gap(points[11], points[12]);
    const scale = width * 0.85 / img.width;
    place(img, { x: img.width / 2, y: img.height * 0.1 }, points[wrist], 0, scale, scale);
  }
  return true;
}

function draw() {
  if (!source) return;
  ctx.save();
  if (live) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  const items = ORDER.map(slot => worn[slot]).filter(Boolean);
  if (!points) {
    statusText.textContent = 'No person detected. Step back so your head and shoulders are visible.';
    return;
  }
  const hidden = items.filter(item => !drawItem(item));
  statusText.textContent = hidden.length
    ? 'Move back to show: ' + hidden.map(item => item.name).join(', ')
    : items.length ? 'Looking good.' : 'Pick an item from the list.';
}

async function loop() {
  if (!live) return;
  if (video.readyState >= 2) await pose.send({ image: video });
  requestAnimationFrame(loop);
}

function fit(width, height) {
  canvas.width = width;
  canvas.height = height;
}

function stopCamera() {
  live = false;
  if (video.srcObject) video.srcObject.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  document.getElementById('start').textContent = 'Open camera';
}

document.getElementById('start').addEventListener('click', async () => {
  if (live) return stopCamera();
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    await video.play();
  } catch (error) {
    statusText.textContent = 'Could not open the camera. Allow camera access and close other apps that use it.';
    return;
  }
  fit(video.videoWidth, video.videoHeight);
  source = video;
  points = null;
  live = true;
  document.getElementById('start').textContent = 'Close camera';
  statusText.textContent = 'Loading...';
  loop();
});

document.getElementById('photo').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  stopCamera();
  const img = new Image();
  img.src = URL.createObjectURL(file);
  await img.decode();
  fit(img.width, img.height);
  source = img;
  points = null;
  await pose.reset();
  await pose.send({ image: img });
  event.target.value = '';
});

document.getElementById('shot').addEventListener('click', () => {
  if (!source) return;
  const link = document.createElement('a');
  link.download = 'velora-try-on.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
});

document.getElementById('clear').addEventListener('click', () => {
  Object.keys(worn).forEach(slot => delete worn[slot]);
  render();
});

['size', 'shift', 'width', 'length'].forEach(id => {
  const slider = document.getElementById(id);
  try { slider.value = localStorage.getItem('tryon-' + id) || slider.value; } catch (error) {}
  slider.addEventListener('input', () => {
    try { localStorage.setItem('tryon-' + id, slider.value); } catch (error) {}
    if (!live) draw();
  });
});

async function wear(product) {
  if (worn[product.slot] && worn[product.slot].image === product.image) {
    delete worn[product.slot];
  } else {
    const img = new Image();
    img.src = product.file;
    await img.decode();
    worn[product.slot] = { ...product, img };
    if (product.points) {
      worn[product.slot].covers = covered(worn[product.slot]);
      worn[product.slot].collar = collarOf(worn[product.slot]);
    }
    if (product.slot === 'full') { delete worn.top; delete worn.bottom; }
    if (product.slot === 'top' || product.slot === 'bottom') delete worn.full;
  }
  render();
}

function render() {
  const tabs = document.getElementById('tabs');
  tabs.replaceChildren(...TABS.map(([slot, label]) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.slot = slot;
    button.className = slot === tab ? 'active' : '';
    button.addEventListener('click', () => { tab = slot; render(); });
    return button;
  }));
  document.getElementById('list').replaceChildren(...products.filter(p => p.slot === tab).map(product => {
    const button = document.createElement('button');
    button.className = worn[tab] && worn[tab].image === product.image ? 'item on' : 'item';
    const img = document.createElement('img');
    img.src = product.image;
    img.alt = product.name;
    const name = document.createElement('div');
    name.textContent = product.name;
    button.append(img, name);
    button.addEventListener('click', () => wear(product));
    return button;
  }));
  if (!live) draw();
}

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

load();
