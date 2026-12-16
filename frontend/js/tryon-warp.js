const Warp = (() => {
  const COLS = 24;
  const ROWS = 36;
  const layer = document.createElement('canvas');
  const gl = layer.getContext('webgl2', { premultipliedAlpha: true, antialias: true });
  if (!gl) return null;

  const program = gl.createProgram();
  [[gl.VERTEX_SHADER, 'attribute vec2 p; attribute vec2 t; uniform vec2 size; varying vec2 uv; void main() { uv = t; gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0); }'],
   [gl.FRAGMENT_SHADER, 'precision mediump float; uniform sampler2D image; varying vec2 uv; void main() { gl_FragColor = texture2D(image, uv); }']]
    .forEach(([type, code]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    });
  gl.linkProgram(program);
  gl.useProgram(program);

  const uv = [];
  for (let y = 0; y <= ROWS; y++) {
    for (let x = 0; x <= COLS; x++) uv.push(x / COLS, y / ROWS);
  }
  const triangles = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const a = y * (COLS + 1) + x;
      const b = a + COLS + 1;
      triangles.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const positions = gl.createBuffer();
  const coords = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, coords);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const textures = new Map();

  function texture(img) {
    if (!textures.has(img.src)) {
      const made = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      textures.set(img.src, made);
    }
    return textures.get(img.src);
  }

  function deform(x, y, from, to) {
    let total = 0, px = 0, py = 0, qx = 0, qy = 0;
    const weights = from.map((p, i) => {
      const w = 1 / (((p.x - x) ** 2 + (p.y - y) ** 2) ** 1.2 + 1e-6);
      total += w;
      px += w * p.x; py += w * p.y;
      qx += w * to[i].x; qy += w * to[i].y;
      return w;
    });
    px /= total; py /= total; qx /= total; qy /= total;
    let re = 0, im = 0, norm = 0;
    from.forEach((p, i) => {
      const ax = p.x - px, ay = p.y - py, bx = to[i].x - qx, by = to[i].y - qy;
      re += weights[i] * (bx * ax + by * ay);
      im += weights[i] * (by * ax - bx * ay);
      norm += weights[i] * (ax * ax + ay * ay);
    });
    re /= norm; im /= norm;
    return [qx + re * (x - px) - im * (y - py), qy + im * (x - px) + re * (y - py)];
  }

  return function render(img, from, to, width, height) {
    if (layer.width !== width || layer.height !== height) {
      layer.width = width;
      layer.height = height;
    }
    const mesh = [];
    for (let i = 0; i < uv.length; i += 2) mesh.push(...deform(uv[i] * img.width, uv[i + 1] * img.height, from, to));
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(gl.getUniformLocation(program, 'size'), width, height);
    [[positions, 'p', new Float32Array(mesh)], [coords, 't', null]].forEach(([buffer, name, data]) => {
      const at = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    });
    gl.bindTexture(gl.TEXTURE_2D, texture(img));
    gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
    return layer;
  };
})();
