/* Prepares a product picture once, before it is worn.
   - Product cut-outs keep a light halo from the white photo background; on a camera
     picture that halo is the first thing that looks fake. The edge pixels get the
     colour of the piece itself, and the edge is pulled in by about a pixel.
   - Glasses: only the front of the frame is kept (the arms would point sideways),
     and the lenses become slightly see-through.
   - Necklace: the ends of the chain fade out, as if they went behind the neck.
   - Leftover bits of white background are removed. */
const Prep = (() => {
  // Smallest value around each pixel (r pixels each way): shrinks a shape.
  function shrink(src, w, h, r) {
    const tmp = new Uint8Array(w * h);
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let m = 255;
        for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) m = Math.min(m, src[y * w + k]);
        tmp[y * w + x] = m;
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let m = 255;
        for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) m = Math.min(m, tmp[k * w + x]);
        out[y * w + x] = m;
      }
    }
    return out;
  }

  // Sum of the values in a square around each pixel (r pixels each way).
  function boxSum(src, w, h, r) {
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let s = 0;
      for (let k = 0; k <= Math.min(r, w - 1); k++) s += src[row + k];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = s;
        if (x + r + 1 < w) s += src[row + x + r + 1];
        if (x - r >= 0) s -= src[row + x - r];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = 0; k <= Math.min(r, h - 1); k++) s += tmp[k * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = s;
        if (y + r + 1 < h) s += tmp[(y + r + 1) * w + x];
        if (y - r >= 0) s -= tmp[(y - r) * w + x];
      }
    }
    return out;
  }

  // Distance from (x, y) to the border of a polygon, negative outside.
  function insideBy(x, y, polygon) {
    let inside = false;
    let distance = Infinity;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [ax, ay] = polygon[j];
      const [bx, by] = polygon[i];
      if ((by > y) !== (ay > y) && x < (ax - bx) * (y - by) / (ay - by) + bx) inside = !inside;
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      distance = Math.min(distance, Math.hypot(x - ax - dx * t, y - ay - dy * t));
    }
    return inside ? distance : -distance;
  }

  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  function clean(img, item = {}) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.drawImage(img, 0, 0);
    let pixels;
    try {
      pixels = pen.getImageData(0, 0, w, h);
    } catch (error) {
      return canvas;
    }
    const p = pixels.data;
    const n = w * h;
    const alpha = new Uint8Array(n);
    for (let i = 0; i < n; i++) alpha[i] = p[i * 4 + 3];

    // Keep only one part of the picture (the front of glasses, the body of a bag).
    if (item.keep) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (alpha[i]) alpha[i] = Math.round(alpha[i] * smooth(-1, 1, insideBy(x + 0.5, y + 0.5, item.keep)));
        }
      }
    }

    // Leftover white background around a darker piece: white pixels that are
    // joined to the outside of the cut-out are removed (white buttons inside stay).
    const histogram = new Uint32Array(256);
    let opaque = 0;
    for (let i = 0; i < n; i += 3) {
      if (alpha[i] < 200) continue;
      histogram[Math.round(0.299 * p[i * 4] + 0.587 * p[i * 4 + 1] + 0.114 * p[i * 4 + 2])]++;
      opaque++;
    }
    let median = 0;
    for (let seen = 0; median < 255 && seen + histogram[median] < opaque / 2; median++) seen += histogram[median];
    if (median < 150) {
      const white = i => {
        const high = Math.max(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]);
        return high > 185 && high - Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]) < 35;
      };
      const outside = (x, y) => x < 0 || y < 0 || x >= w || y >= h || alpha[y * w + x] < 30;
      const removed = new Uint8Array(n);
      const queue = new Int32Array(n);
      let head = 0, tail = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (alpha[i] >= 30 && white(i) && (outside(x - 1, y) || outside(x + 1, y) || outside(x, y - 1) || outside(x, y + 1))) {
            removed[i] = 1;
            queue[tail++] = i;
          }
        }
      }
      while (head < tail) {
        const i = queue[head++];
        const x = i % w, y = (i - x) / w;
        [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(([nx, ny]) => {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
          const j = ny * w + nx;
          if (!removed[j] && alpha[j] >= 30 && white(j)) {
            removed[j] = 1;
            queue[tail++] = j;
          }
        });
      }
      // A big white part is an inner shirt that belongs to the look: only thin
      // leftovers (under 4% of the piece) are removed.
      if (tail < 0.04 * opaque * 3) {
        for (let i = 0; i < n; i++) if (removed[i]) alpha[i] = 0;
      }
    }

    // 1. The inside of the piece: pixels at least 2 pixels away from any edge.
    const solid = new Uint8Array(n);
    for (let i = 0; i < n; i++) solid[i] = alpha[i] >= 230 ? 255 : 0;
    const inner = shrink(solid, w, h, 2);

    // 2. Edge pixels take the average colour of the inside pixels around them.
    const count = new Float32Array(n);
    const red = new Float32Array(n);
    const green = new Float32Array(n);
    const blue = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (!inner[i]) continue;
      count[i] = 1;
      red[i] = p[i * 4];
      green[i] = p[i * 4 + 1];
      blue[i] = p[i * 4 + 2];
    }
    const near = boxSum(count, w, h, 4);
    const r4 = boxSum(red, w, h, 4);
    const g4 = boxSum(green, w, h, 4);
    const b4 = boxSum(blue, w, h, 4);
    for (let i = 0; i < n; i++) {
      if (!alpha[i] || inner[i] || near[i] < 0.5) continue;
      p[i * 4] = r4[i] / near[i];
      p[i * 4 + 1] = g4[i] / near[i];
      p[i * 4 + 2] = b4[i] / near[i];
    }

    // 3. Pull the edge in by about a pixel and soften it (thin chains keep theirs).
    if (!item.thin) {
      const pulled = boxSum(shrink(alpha, w, h, 1), w, h, 1);
      for (let i = 0; i < n; i++) alpha[i] = Math.min(alpha[i], Math.round(pulled[i] / 9));
    }

    // 4. Sunglass lenses: let a little of the eyes show through.
    if (item.lens && item.keep) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const r = p[i * 4], g = p[i * 4 + 1], b = p[i * 4 + 2];
          const light = 0.299 * r + 0.587 * g + 0.114 * b;
          const grey = Math.max(r, g, b) - Math.min(r, g, b) < 40;
          if (alpha[i] && grey && light > 48 && insideBy(x, y, item.keep) > item.lens.margin) {
            alpha[i] = Math.round(alpha[i] * item.lens.alpha);
          }
        }
      }
    }

    // 5. Necklace: the two ends of the chain fade out (they go behind the neck).
    if (item.ends) {
      const reach = Math.hypot(w, h) * 0.07;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (!alpha[i]) continue;
          const d = Math.min(...item.ends.map(([ex, ey]) => Math.hypot(x - ex, y - ey)));
          alpha[i] = Math.round(alpha[i] * smooth(0, reach, d));
        }
      }
    }

    for (let i = 0; i < n; i++) p[i * 4 + 3] = alpha[i];
    pen.putImageData(pixels, 0, 0);
    return canvas;
  }

  // A left-right flipped copy (the earring for the other ear).
  function mirror(picture) {
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    const pen = canvas.getContext('2d');
    pen.translate(picture.width, 0);
    pen.scale(-1, 1);
    pen.drawImage(picture, 0, 0);
    return canvas;
  }

  // Centre of mass of the visible part of a picture (where a hanging piece pulls down).
  function centreOf(picture) {
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    pen.canvas.width = picture.width;
    pen.canvas.height = picture.height;
    pen.drawImage(picture, 0, 0);
    const data = pen.getImageData(0, 0, picture.width, picture.height).data;
    let total = 0, cx = 0, cy = 0;
    for (let y = 0; y < picture.height; y += 2) {
      for (let x = 0; x < picture.width; x += 2) {
        const a = data[(y * picture.width + x) * 4 + 3];
        total += a; cx += a * x; cy += a * y;
      }
    }
    return total ? [cx / total, cy / total] : [picture.width / 2, picture.height / 2];
  }

  return { clean, mirror, centreOf };
})();
