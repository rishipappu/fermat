/* Draws 3D models on the graphics card. scene.js works out the shapes and hands them over once, so turning a model
   only sends the new angle. It answers null where there is no graphics card, and scene.js then draws by itself. */
const Painter = (() => {
  /* the same view as project() in scene.js: turned, tilted, and a little smaller the further away it is */
  const VIEW = `
    uniform vec4 turn;   /* cos yaw, sin yaw, cos pitch, sin pitch */
    uniform vec3 place;  /* the middle of the picture, and its scale, in pixels */
    uniform vec2 size;
    vec3 seen(vec3 p) {
      float a = p.x * turn.x - p.y * turn.y, b = p.x * turn.y + p.y * turn.x, d = b * turn.z - p.z * turn.w, k = 6.0 / (6.0 + d);
      return vec3(place.x + a * place.z * k, place.y - (p.z * turn.z + b * turn.w) * place.z * k, d);
    }
    vec4 clip(vec2 at, float d, float nearer) {
      float w = 6.0 + d, z = max(w - nearer, 2.1);
      return vec4(vec2(at.x / size.x * 2.0 - 1.0, 1.0 - at.y / size.y * 2.0) * w, (12.0 * z - 40.0) / 8.0 / z * w, w);
    }`;
  const FACE = [
    `#version 300 es
    in vec3 at; in vec4 color; in vec2 cell;
    flat out vec4 paint; out vec2 where;
    ${VIEW}
    void main() { vec3 s = seen(at); gl_Position = clip(s.xy, s.z, 0.0); paint = color; where = cell; }`,
    /* cell runs from 0 to 1 across a square of the surface, so the lines of the mesh are where it is close to either */
    `#version 300 es
    precision highp float;
    flat in vec4 paint; in vec2 where; uniform float dense; out vec4 color;
    void main() {
      vec2 step = max(fwidth(where), 1e-6), edge = min(where, 1.0 - where) / step;
      float line = where.x < -0.5 ? 0.0 : clamp(0.35 * dense + 0.5 - min(edge.x, edge.y), 0.0, 1.0) * (1.0 - smoothstep(0.3, 0.8, max(step.x, step.y)));
      color = vec4(mix(paint.rgb, vec3(1.0), 0.28 * line) * paint.a, paint.a);
    }`,
  ];
  /* lines, arrows and points keep their thickness on the screen, whatever the zoom */
  const MARK = [
    `#version 300 es
    in vec3 from; in vec3 to; in vec4 color; in vec4 part; /* along, across, thickness, size of the head or point */
    in float kind; /* 0 line, 1 head of an arrow, 2 point */
    flat out vec4 paint; flat out float round; out vec2 off;
    ${VIEW}
    void main() {
      vec3 a = seen(from), b = seen(to);
      vec2 way = b.xy - a.xy;
      float len = length(way), head = min(part.w, len * 0.6);
      vec2 u = len > 0.001 ? way / len : vec2(1.0, 0.0), n = vec2(-u.y, u.x), at;
      off = vec2(0.0); round = 0.0;
      if (kind > 1.5) { off = part.xy * (part.w + 1.5); round = part.w; at = a.xy + off; }
      else if (kind > 0.5) at = b.xy - (part.x < 0.5 ? vec2(0.0) : u * cos(0.42) * head + n * part.y * sin(0.42) * head);
      else at = mix(a.xy, b.xy - u * head * 0.7, part.x) + n * part.y * part.z;
      gl_Position = clip(at, kind > 1.5 ? a.z : mix(a.z, b.z, part.x), 0.03);
      paint = color;
    }`,
    `#version 300 es
    precision highp float;
    flat in vec4 paint; flat in float round; in vec2 off; uniform vec3 paper; out vec4 color;
    void main() {
      float far = length(off), soft = max(fwidth(far), 0.001), cover = 1.0;
      vec3 c = paint.rgb;
      if (round > 0.0) {
        cover = clamp((round + 0.75 - far) / soft + 0.5, 0.0, 1.0);
        if (cover <= 0.0) discard;
        c = mix(c, paper, clamp((far - round + 0.75) / soft + 0.5, 0.0, 1.0));
      }
      color = vec4(c * paint.a * cover, paint.a * cover);
    }`,
  ];

  class Card {
    constructor(gl) {
      this.gl = gl;
      this.canvas = gl.canvas;
      this.made = new WeakMap();
      this.face = this.program(FACE);
      this.mark = this.program(MARK);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthFunc(gl.LEQUAL);
    }
    program([vertex, fragment]) {
      const { gl } = this,
        p = gl.createProgram();
      for (const [kind, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ]) {
        const s = gl.createShader(kind);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)) + '');
      const uniform = Object.fromEntries(
        Array.from({ length: gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) }, (_, i) => gl.getActiveUniform(p, i).name).map((n) => [
          n,
          gl.getUniformLocation(p, n),
        ]),
      );
      return { p, uniform };
    }
    /* layout: [name, how many numbers, whether they are colors] */
    vertices({ p }, floats, layout) {
      const { gl } = this,
        vao = gl.createVertexArray(),
        buffer = gl.createBuffer(),
        width = layout.reduce((s, [, n]) => s + n, 0) * 4;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(floats), gl.STATIC_DRAW);
      let at = 0;
      for (const [name, n] of layout) {
        const where = gl.getAttribLocation(p, name);
        gl.enableVertexAttribArray(where);
        gl.vertexAttribPointer(where, n, gl.FLOAT, false, width, at);
        at += n * 4;
      }
      return { vao, buffer };
    }

    /* sends the shapes of a model to the card */
    make(geo) {
      const { gl } = this,
        faces = [],
        solid = [],
        clear = [],
        marks = [];
      let n = 0;
      for (const f of geo.faces) {
        f.ids.forEach((id, i) => {
          const cell = f.cells?.[i] || [-1, -1];
          faces.push(geo.at[id * 3], geo.at[id * 3 + 1], geo.at[id * 3 + 2], ...f.rgb.map((c) => c / 255), f.alpha, ...cell);
        });
        const list = [];
        for (let i = 2; i < f.ids.length; i++) list.push(n, n + i - 1, n + i);
        n += f.ids.length;
        f.alpha < 1 ? clear.push([f, list]) : solid.push(...list);
      }
      const point = (id) => [geo.at[id * 3], geo.at[id * 3 + 1], geo.at[id * 3 + 2]];
      const add = (a, b, rgb, alpha, kind, parts, thick, head) => {
        for (const [along, across] of parts) marks.push(...a, ...b, ...rgb.map((c) => c / 255), alpha, along, across, thick, head, kind);
      };
      const BAR = [
          [0, -1],
          [1, -1],
          [1, 1],
          [0, -1],
          [1, 1],
          [0, 1],
        ],
        TIP = [
          [0, 0],
          [1, 1],
          [1, -1],
        ],
        SQUARE = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, -1],
          [1, 1],
          [-1, 1],
        ];
      for (const m of geo.marks) {
        const a = point(m.a),
          b = m.b === undefined ? a : point(m.b);
        if (m.kind === 'line') add(a, b, m.rgb, 1, 0, BAR, m.wide / 2, 0);
        if (m.kind === 'dot') add(a, a, m.rgb, 1, 2, SQUARE, 0, m.wide);
        if (m.kind === 'arrow') (add(a, b, m.rgb, m.alpha, 0, BAR, m.wide / 2, m.head), add(a, b, m.rgb, m.alpha, 1, TIP, 0, m.head));
        /* from a point down to the floor */
        if (m.kind === 'drop')
          for (let i = 0; i < 26; i++) add(V3.mix(a, b, i / 26), V3.mix(a, b, (i + 0.45) / 26), m.rgb, 1, 0, BAR, 0.5, 0);
      }
      const F = this.vertices(this.face, faces, [
        ['at', 3],
        ['color', 4],
        ['cell', 2],
      ]);
      F.index = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, F.index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(solid), clear.length ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      const M = this.vertices(this.mark, marks, [
        ['from', 3],
        ['to', 3],
        ['color', 4],
        ['part', 4],
        ['kind', 1],
      ]);
      gl.bindVertexArray(null);
      return { F, M, solid, clear, marks: marks.length / 15 };
    }
    drop(geo) {
      const { gl } = this,
        m = this.made.get(geo);
      if (!m) return;
      for (const v of [m.F, m.M]) (gl.deleteVertexArray(v.vao), gl.deleteBuffer(v.buffer));
      gl.deleteBuffer(m.F.index);
      this.made.delete(geo);
    }

    /* the picture for one angle, on a clear background. depth: how far away each face is, for see-through ones */
    draw(geo, view, { w, h, dense, paper, depth }) {
      const { gl, canvas } = this,
        W = Math.round(w * dense),
        H = Math.round(h * dense);
      if (canvas.width !== W || canvas.height !== H) ((canvas.width = W), (canvas.height = H));
      let m = this.made.get(geo);
      if (!m) this.made.set(geo, (m = this.make(geo)));
      gl.viewport(0, 0, W, H);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      const use = ({ p, uniform: u }) => {
        gl.useProgram(p);
        gl.uniform4f(u.turn, view.cy, view.sy, view.cp, view.sp);
        gl.uniform3f(u.place, view.x, view.y, view.S);
        gl.uniform2f(u.size, w, h);
        if (u.dense) gl.uniform1f(u.dense, dense);
        if (u.paper) gl.uniform3f(u.paper, ...paper.map((c) => c / 255));
      };
      use(this.face);
      gl.bindVertexArray(m.F.vao);
      if (m.clear.length) {
        /* the furthest first, so the ones in front show what is behind them */
        const order = m.clear.map(([f, list]) => [depth(f), list]).sort((a, b) => b[0] - a[0]);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.solid.concat(...order.map((o) => o[1]))), gl.DYNAMIC_DRAW);
      }
      if (m.solid.length) gl.drawElements(gl.TRIANGLES, m.solid.length, gl.UNSIGNED_INT, 0);
      if (m.marks) {
        use(this.mark);
        gl.bindVertexArray(m.M.vao);
        gl.drawArrays(gl.TRIANGLES, 0, m.marks);
      }
      if (m.clear.length) {
        gl.depthMask(false);
        use(this.face);
        gl.bindVertexArray(m.F.vao);
        gl.drawElements(
          gl.TRIANGLES,
          m.clear.reduce((s, c) => s + c[1].length, 0),
          gl.UNSIGNED_INT,
          m.solid.length * 4,
        );
      }
      gl.bindVertexArray(null);
      return canvas;
    }
  }

  let card;
  return {
    /* one card draws every model on the page, one after the other */
    get() {
      if (card !== undefined) return card;
      if (!Gpu.on) return null;
      const canvas = document.createElement('canvas');
      canvas.addEventListener('webglcontextlost', () => (card = null));
      try {
        const gl = canvas.getContext('webgl2', { antialias: true, alpha: true });
        card = gl && new Card(gl);
      } catch (error) {
        console.warn(`3D models are drawn without the graphics card: ${error.message}`);
        card = null;
      }
      return card;
    },
  };
})();
