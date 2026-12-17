/* VÉLORA try-on renderer.
   Bends a product picture onto the body with WebGL: the picture is cut into a mesh of
   small triangles and every corner of the mesh is moved with "moving least squares",
   so the picture's points (shoulders, hips, elbows...) land on the person's points.
   It then blends the picture into the camera picture:
   - the light level and colour of the room, and which side the light comes from,
   - a soft shade near the edges, so the piece looks round instead of flat,
   - a little grain and softness, so it looks filmed by the same camera,
   - hands, arms and the face stay in front of the clothes. */
const Renderer = (() => {
  const COLS = 24;
  const ROWS = 36;
  const MAX_SHAPES = 8;

  const vertexCode = `
    attribute vec2 p;
    attribute vec2 t;
    uniform vec2 size;
    varying vec2 uv;
    varying vec2 pos;
    void main() {
      uv = t;
      pos = p;
      gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
    }`;

  const fragmentCode = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D image;              // the product picture
    uniform sampler2D frame;              // the camera picture
    uniform sampler2D person;             // where the person is (from MediaPipe)
    uniform vec2 size;                    // canvas size in pixels
    uniform float mirror;                 // 1 when the camera is shown like a mirror
    uniform vec3 tint;                    // light level and colour of the room
    uniform vec2 slope;                   // light from the left/right, and from above
    uniform vec4 box;                     // where the piece is on the screen
    uniform float rim;                    // shade near the edges
    uniform float grain;                  // camera grain
    uniform float seed;
    uniform float soften;                 // camera softness
    uniform vec4 shapes[${MAX_SHAPES}];   // hands, arms, face: capsules from (x, y) to (z, w)
    uniform float radii[${MAX_SHAPES}];
    uniform int count;
    uniform float feather;
    uniform vec3 skin;                    // skin colour taken from the face (Y, Cb, Cr)
    uniform float opacity;
    uniform sampler2D gaps;               // filled gaps of the piece (see tryon-prep.js)
    uniform float useGaps;
    varying vec2 uv;
    varying vec2 pos;

    float capsule(vec2 p, vec2 a, vec2 b, float r) {
      vec2 pa = p - a;
      vec2 ba = b - a;
      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
      return length(pa - ba * h) - r;
    }

    void main() {
      vec4 colour = texture2D(image, uv, soften);
      if (colour.a < 0.004) discard;

      // Volume: a blurred copy of the shape tells how far a pixel is from the edge.
      float body = texture2D(image, uv, 4.5).a;
      float shade = mix(1.0 - rim, 1.0, smoothstep(0.3, 0.95, body));

      // Light from one side and from above.
      vec2 at = clamp((pos - box.xy) / max(box.zw - box.xy, vec2(1.0)), 0.0, 1.0);
      shade *= 1.0 + slope.x * (1.0 - 2.0 * at.x) - slope.y * at.y;
      vec3 rgb = colour.rgb * tint * shade;

      // Camera grain.
      float noise = fract(sin(dot(floor(pos) + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      rgb += noise * grain * colour.a;

      // Hands, arms and face in front: inside their shapes, skin-coloured
      // pixels of the camera picture stay visible.
      float front = 0.0;
      if (count > 0) {
        float d = 100000.0;
        for (int i = 0; i < ${MAX_SHAPES}; i++) {
          if (i >= count) break;
          d = min(d, capsule(pos, shapes[i].xy, shapes[i].zw, radii[i]));
        }
        float inside = 1.0 - smoothstep(-feather, feather, d);
        if (inside > 0.0) {
          vec2 f = vec2(mix(pos.x / size.x, 1.0 - pos.x / size.x, mirror), pos.y / size.y);
          vec3 c = texture2D(frame, f).rgb;
          float y = dot(c, vec3(0.299, 0.587, 0.114));
          vec2 cbcr = vec2((c.b - y) * 0.564 + 0.5, (c.r - y) * 0.713 + 0.5);
          float tone = 1.0 - smoothstep(0.035, 0.075, distance(cbcr, skin.yz));
          tone *= smoothstep(skin.x * 0.28, skin.x * 0.5, y);
          front = inside * tone * texture2D(person, f).a;
        }
      }

      // Filled gaps only show where the person is (not over the background).
      if (useGaps > 0.5) {
        vec2 g = vec2(mix(pos.x / size.x, 1.0 - pos.x / size.x, mirror), pos.y / size.y);
        float gap = texture2D(gaps, uv).a;
        front = max(front, gap * (1.0 - texture2D(person, g).a));
      }
      float alpha = colour.a * (1.0 - front);
      gl_FragColor = vec4(clamp(rgb, 0.0, colour.a) * (1.0 - front), alpha) * opacity;
    }`;

  try {
    const layer = document.createElement('canvas');
    const settings = { premultipliedAlpha: true, antialias: true };
    const gl = layer.getContext('webgl2', settings) || layer.getContext('webgl', settings);
    if (!gl) return null;
    const modern = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

    const compile = (type, code) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexCode));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentCode));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);

    const U = {};
    ['size', 'mirror', 'tint', 'slope', 'box', 'rim', 'grain', 'seed', 'soften', 'shapes', 'radii', 'count', 'feather', 'skin', 'opacity', 'image', 'frame', 'person', 'gaps', 'useGaps']
      .forEach(name => { U[name] = gl.getUniformLocation(program, name); });
    gl.uniform1i(U.image, 0);
    gl.uniform1i(U.frame, 1);
    gl.uniform1i(U.person, 2);
    gl.uniform1i(U.gaps, 3);

    // The mesh: (COLS + 1) x (ROWS + 1) corners over the picture, two triangles per cell.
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

    const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    const isPow2 = n => (n & (n - 1)) === 0;
    function makeTexture(unit, picture, smooth) {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      const mips = smooth && (modern || (isPow2(picture.width) && isPow2(picture.height)));
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (mips && anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return texture;
    }

    const white = new Uint8Array([255, 255, 255, 255]);
    const frameTexture = makeTexture(1, new ImageData(1, 1), false);
    const personTexture = makeTexture(2, new ImageData(new Uint8ClampedArray(white), 1, 1), false);
    const pictures = new WeakMap();
    let mirror = 0;

    // Moving least squares (similarity): where one point of the picture goes,
    // given where the matching points must go. Near points count more.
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
      if (norm < 1e-9) return [qx + x - px, qy + y - py];
      re /= norm; im /= norm;
      return [qx + re * (x - px) - im * (y - py), qy + im * (x - px) + re * (y - py)];
    }

    return {
      canvas: layer,

      // The camera picture of this moment (used for skin colours).
      frame(source, mirrored) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, frameTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        mirror = mirrored ? 1 : 0;
      },

      // Where the person is (or "everywhere" when there is no mask).
      person(mask) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, personTexture);
        if (mask) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, white);
      },

      // Starts a new transparent layer the size of the canvas.
      begin(width, height) {
        if (layer.width !== width || layer.height !== height) {
          layer.width = width;
          layer.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      },

      // Draws one picture, bent so that the points "from" land on "to".
      draw(picture, from, to, look = {}) {
        if (!pictures.has(picture)) pictures.set(picture, makeTexture(0, picture, true));
        const mesh = new Float32Array(uv.length);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < uv.length; i += 2) {
          const [x, y] = deform(uv[i] * picture.width, uv[i + 1] * picture.height, from, to);
          mesh[i] = x;
          mesh[i + 1] = y;
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }

        const shapes = (look.shapes || []).slice(0, MAX_SHAPES);
        const flat = new Float32Array(MAX_SHAPES * 4);
        const radii = new Float32Array(MAX_SHAPES);
        shapes.forEach((s, i) => {
          flat.set([s.a.x, s.a.y, s.b.x, s.b.y], i * 4);
          radii[i] = s.r;
        });
        const tint = look.tint || [1, 1, 1];
        const slope = look.slope || [0, 0];
        const skin = look.skin || [0.55, 0.43, 0.6];
        gl.uniform2f(U.size, layer.width, layer.height);
        gl.uniform1f(U.mirror, mirror);
        gl.uniform3f(U.tint, tint[0], tint[1], tint[2]);
        gl.uniform2f(U.slope, slope[0], slope[1]);
        gl.uniform4f(U.box, x0, y0, x1, y1);
        gl.uniform1f(U.rim, look.rim || 0);
        gl.uniform1f(U.grain, look.grain || 0);
        gl.uniform1f(U.seed, look.seed || 0);
        gl.uniform1f(U.soften, look.soften || 0);
        gl.uniform4fv(U.shapes, flat);
        gl.uniform1fv(U.radii, radii);
        gl.uniform1i(U.count, shapes.length);
        gl.uniform1f(U.feather, look.feather || 2);
        gl.uniform3f(U.skin, skin[0], skin[1], skin[2]);
        gl.uniform1f(U.opacity, look.opacity === undefined ? 1 : look.opacity);

        [[positions, 'p', mesh], [coords, 't', null]].forEach(([buffer, name, data]) => {
          const at = gl.getAttribLocation(program, name);
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(at);
          gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
        });
        gl.uniform1f(U.useGaps, look.gaps ? 1 : 0);
        if (look.gaps) {
          if (!pictures.has(look.gaps)) pictures.set(look.gaps, makeTexture(3, look.gaps, false));
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, pictures.get(look.gaps));
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, pictures.get(picture));
        gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
      }
    };
  } catch (error) {
    console.error('Try-on renderer could not start:', error);
    return null;
  }
})();
