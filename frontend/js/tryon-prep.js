/* Prepares a product picture once, before it is worn.
   - Product cut-outs keep a light halo from the white photo background; on a camera
     picture that halo is the first thing that looks fake. The edge pixels get the
     colour of the piece itself, and the edge is pulled in by about a pixel.
   - Glasses: only the front of the frame is kept (the arms would point sideways),
     and the lenses become slightly see-through.
   - Necklace: the ends of the chain fade out, as if they went behind the neck.
   - Leftover bits of white background are removed.
   - Gaps between a sleeve and the body are filled (shown only where the person is). */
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
      // "Leftover" = much lighter than the piece (white background, bits of skin),
      // touching the outside of the cut-out. Each joined patch is checked on its own:
      // small patches are leftovers and go; a big one is an inner shirt and stays.
      const level = Math.max(110, Math.min(185, median + 75));
      const light = i => {
        const r = p[i * 4], g = p[i * 4 + 1], b = p[i * 4 + 2];
        const high = Math.max(r, g, b);
        return high > level && (high - Math.min(r, g, b) < 35 || 0.299 * r + 0.587 * g + 0.114 * b > median + 75);
      };
      const outside = (x, y) => x < 0 || y < 0 || x >= w || y >= h || alpha[y * w + x] < 30;
      const seen = new Uint8Array(n);
      const queue = new Int32Array(n);
      const limit = 0.015 * opaque * 3;
      for (let start = 0; start < n; start++) {
        const sx = start % w, sy = (start - sx) / w;
        if (seen[start] || alpha[start] < 30 || !light(start)) continue;
        if (!(outside(sx - 1, sy) || outside(sx + 1, sy) || outside(sx, sy - 1) || outside(sx, sy + 1))) continue;
        let head = 0, tail = 0;
        seen[start] = 1;
        queue[tail++] = start;
        while (head < tail) {
          const i = queue[head++];
          const x = i % w, y = (i - x) / w;
          for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const j = ny * w + nx;
            if (!seen[j] && alpha[j] >= 30 && light(j)) { seen[j] = 1; queue[tail++] = j; }
          }
        }
        if (tail < limit) for (let k = 0; k < tail; k++) alpha[queue[k]] = 0;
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

  // Gaps between a sleeve and the body (where the model held an arm away from the body)
  // are filled with the colour of the piece around them. The filled part is returned
  // as a separate mask, so it is only shown where the person is: it closes the gap when
  // the arm hangs down, and disappears when the arm is held away.
  function fillGaps(picture, points) {
    const w = picture.width, h = picture.height, n = w * h;
    // The middle of the chest stays open (V-necks, open collars): only gaps at the
    // sides and below the hips are filled.
    let open = () => false;
    if (points && points['11'] && points['12']) {
      const cx = (points['11'][0] + points['12'][0]) / 2;
      const half = Math.abs(points['11'][0] - points['12'][0]) * 0.3;
      const hips = points['23'] && points['24'] ? (points['23'][1] + points['24'][1]) / 2 : h;
      open = (x, y) => Math.abs(x - cx) < half && y < hips;
    }
    const pen = picture.getContext('2d', { willReadFrequently: true });
    const pixels = pen.getImageData(0, 0, w, h);
    const p = pixels.data;

    // 1. Shape of the piece at a quarter of the size, with an empty margin all round
    //    (so the edge of the picture is not taken for a gap).
    const s = 4, R = 14, pad = R + 2;
    const W = Math.ceil(w / s) + pad * 2, H = Math.ceil(h / s) + pad * 2;
    const small = new Uint8Array(W * H);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (p[(y * w + x) * 4 + 3] > 128) small[((y / s) | 0) * W + ((x / s) | 0) + pad * W + pad] = 255;
      }
    }
    // 2. Close narrow gaps (grow the shape, then shrink it back).
    const grow = (src, r) => shrink(src.map(v => 255 - v), W, H, r).map(v => 255 - v);
    const closed = shrink(grow(small, R), W, H, R);
    // 3. Fill holes that are closed all around (like a hand on the hip).
    const outside = new Uint8Array(W * H);
    const queue = new Int32Array(W * H);
    let head = 0, tail = 0;
    const visit = (x, y) => {
      const i = y * W + x;
      if (!closed[i] && !outside[i]) { outside[i] = 1; queue[tail++] = i; }
    };
    for (let x = 0; x < W; x++) { visit(x, 0); visit(x, H - 1); }
    for (let y = 0; y < H; y++) { visit(0, y); visit(W - 1, y); }
    while (head < tail) {
      const i = queue[head++];
      const x = i % W, y = (i - x) / W;
      if (x > 0) visit(x - 1, y);
      if (x < W - 1) visit(x + 1, y);
      if (y > 0) visit(x, y - 1);
      if (y < H - 1) visit(x, y + 1);
    }
    // The filled shape, pulled in by one small pixel so no thin ring is left round the piece.
    const shape = shrink(outside.map(v => (v ? 0 : 255)), W, H, 1);

    // 4. The gap mask at full size (smooth edges), only where the piece was empty.
    const gap = new Float32Array(n);
    let any = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const fx = Math.min(W - 1.001, Math.max(0, x / s - 0.5 + pad)), fy = Math.min(H - 1.001, Math.max(0, y / s - 0.5 + pad));
        const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
        const at = (xx, yy) => shape[yy * W + xx] / 255;
        const v = (at(x0, y0) * (1 - ax) + at(x0 + 1, y0) * ax) * (1 - ay) + (at(x0, y0 + 1) * (1 - ax) + at(x0 + 1, y0 + 1) * ax) * ay;
        const a = p[(y * w + x) * 4 + 3] / 255;
        const g = open(x, y) ? 0 : Math.max(0, v - a);
        if (g > 0.02) { gap[y * w + x] = g; any = true; }
      }
    }
    if (!any) return null;

    // 5. Colours for the gap: "pull-push" fill from the pixels of the piece around it.
    const levels = [];
    let lw = w, lh = h;
    let colour = new Float32Array(n * 3), weight = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = p[i * 4 + 3] > 200 ? 1 : 0;
      weight[i] = a;
      colour[i * 3] = p[i * 4] * a; colour[i * 3 + 1] = p[i * 4 + 1] * a; colour[i * 3 + 2] = p[i * 4 + 2] * a;
    }
    levels.push({ colour, weight, w: lw, h: lh });
    while (lw > 1 || lh > 1) {
      const nw = Math.ceil(lw / 2), nh = Math.ceil(lh / 2);
      const c = new Float32Array(nw * nh * 3), wt = new Float32Array(nw * nh);
      const prev = levels[levels.length - 1];
      for (let y = 0; y < lh; y++) {
        for (let x = 0; x < lw; x++) {
          const i = y * lw + x, j = (y >> 1) * nw + (x >> 1);
          wt[j] += prev.weight[i];
          c[j * 3] += prev.colour[i * 3]; c[j * 3 + 1] += prev.colour[i * 3 + 1]; c[j * 3 + 2] += prev.colour[i * 3 + 2];
        }
      }
      for (let j = 0; j < nw * nh; j++) {
        if (wt[j] > 1) { c[j * 3] /= wt[j]; c[j * 3 + 1] /= wt[j]; c[j * 3 + 2] /= wt[j]; wt[j] = 1; }
      }
      levels.push({ colour: c, weight: wt, w: nw, h: nh });
      lw = nw; lh = nh;
    }
    for (let l = levels.length - 2; l >= 0; l--) {
      const fine = levels[l], coarse = levels[l + 1];
      for (let y = 0; y < fine.h; y++) {
        for (let x = 0; x < fine.w; x++) {
          const i = y * fine.w + x;
          const missing = 1 - fine.weight[i];
          if (missing <= 0) continue;
          const j = (y >> 1) * coarse.w + (x >> 1);
          fine.colour[i * 3] += coarse.colour[j * 3] * missing;
          fine.colour[i * 3 + 1] += coarse.colour[j * 3 + 1] * missing;
          fine.colour[i * 3 + 2] += coarse.colour[j * 3 + 2] * missing;
          fine.weight[i] = 1;
        }
      }
    }

    // 6. Paint the gaps into the picture and build the mask picture.
    const mask = document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    const maskPen = mask.getContext('2d');
    const maskPixels = maskPen.createImageData(w, h);
    const m = maskPixels.data;
    const filled = levels[0].colour;
    for (let i = 0; i < n; i++) {
      const g = gap[i];
      if (!g) continue;
      const a = p[i * 4 + 3] / 255;
      const total = a + g;
      p[i * 4] = (p[i * 4] * a + filled[i * 3] * g) / total;
      p[i * 4 + 1] = (p[i * 4 + 1] * a + filled[i * 3 + 1] * g) / total;
      p[i * 4 + 2] = (p[i * 4 + 2] * a + filled[i * 3 + 2] * g) / total;
      p[i * 4 + 3] = Math.round(Math.min(1, total) * 255);
      m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = 255;
      m[i * 4 + 3] = Math.round(g / total * 255);
    }
    pen.putImageData(pixels, 0, 0);
    maskPen.putImageData(maskPixels, 0, 0);
    return mask;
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

  return { clean, fillGaps, mirror, centreOf };
})();
