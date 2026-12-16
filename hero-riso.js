/* ==========================================================================
   Hero Sculptural + Risograph 3D Centerpiece (Raw WebGL2, Zero Dependencies)
   - Multi-part procedural matte ceramic astrolabe assembly:
       0: Fluted Alabaster Ceramic Core & Meridian Dial Beads
       1: Tilted Forest Emerald Gimbal Ring & Axial Spindle
       2: Orthogonal Terracotta Open Caliper Arc & Orbiting Ceramic Orb
       3: Grounded Risograph Halftone Shadow Plane
   - Analytical rotated-screen halftone & ink-dither shadow shader
   - Desktop pointer parallax + 3D orbit drag; Mobile horizontal swipe only
     (never blocks vertical thumb scrolling)
   - Pauses automatically when off-screen, tab-hidden, or reduced-motion
   ========================================================================== */
(() => {
  'use strict';

  const stage = document.getElementById('hero-stage');
  const canvas = document.getElementById('hero-gl');
  if (!stage || !canvas) return;

  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });
  if (!gl) return; // Static vector engraving fallback remains visible

  const mqReduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mqCoarse = matchMedia('(pointer: coarse)');
  const btnShader = document.getElementById('btn-shader');
  const btnReset = document.getElementById('btn-reset');

  /* ---------- Minimal 4x4 Matrix & Vector Math ---------- */
  const mat4Identity = () => new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);

  const mat4Mul = (a, b) => {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  };

  const mat4Perspective = (fovRad, aspect, near, far) => {
    const f = 1 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  };

  const mat4RotX = (r) => {
    const c = Math.cos(r), s = Math.sin(r);
    return new Float32Array([
      1, 0, 0, 0,
      0, c, s, 0,
      0, -s, c, 0,
      0, 0, 0, 1,
    ]);
  };

  const mat4RotY = (r) => {
    const c = Math.cos(r), s = Math.sin(r);
    return new Float32Array([
      c, 0, -s, 0,
      0, 1, 0, 0,
      s, 0, c, 0,
      0, 0, 0, 1,
    ]);
  };

  const mat4RotZ = (r) => {
    const c = Math.cos(r), s = Math.sin(r);
    return new Float32Array([
      c, s, 0, 0,
      -s, c, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ]);
  };

  const mat4Translate = (x, y, z) => new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]);

  const xformPoint = (m, x, y, z) => [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];

  const xformNorm = (m, x, y, z) => {
    const nx = m[0] * x + m[4] * y + m[8] * z;
    const ny = m[1] * x + m[5] * y + m[9] * z;
    const nz = m[2] * x + m[6] * y + m[10] * z;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  };

  /* ---------- Procedural Smooth Ceramic Geometry Builder ---------- */
  // Vertex layout: pos(3), normal(3), matId(1), partId(1) => 8 floats per vertex
  // partId: 0 = core assembly, 1 = gimbal ring, 2 = caliper arc & orb, 3 = shadow plane
  const verts = [];
  const indices = [];

  function pushVert(px, py, pz, nx, ny, nz, matId, partId) {
    const idx = verts.length / 8;
    verts.push(px, py, pz, nx, ny, nz, matId, partId);
    return idx;
  }

  function addParametricSurface(uSteps, vSteps, evalFn, matId, partId, m, closedU, closedV) {
    const base = verts.length / 8;
    const eps = 0.0015;
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      for (let iv = 0; iv <= vSteps; iv++) {
        const v = iv / vSteps;
        const p = evalFn(u, v);
        const pu = evalFn(u + eps, v);
        const pv = evalFn(u, v + eps);
        const du = [pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]];
        const dv = [pv[0] - p[0], pv[1] - p[1], pv[2] - p[2]];
        // Cross product du x dv
        let nx = du[1] * dv[2] - du[2] * dv[1];
        let ny = du[2] * dv[0] - du[0] * dv[2];
        let nz = du[0] * dv[1] - du[1] * dv[0];
        const nl = Math.hypot(nx, ny, nz);
        if (nl < 1e-6) {
          // Polar fallback
          const pl = Math.hypot(p[0], p[1], p[2]) || 1;
          nx = p[0] / pl; ny = p[1] / pl; nz = p[2] / pl;
        } else {
          nx /= nl; ny /= nl; nz /= nl;
        }
        const wp = xformPoint(m, p[0], p[1], p[2]);
        const wn = xformNorm(m, nx, ny, nz);
        pushVert(wp[0], wp[1], wp[2], wn[0], wn[1], wn[2], matId, partId);
      }
    }
    const stride = vSteps + 1;
    for (let iu = 0; iu < uSteps; iu++) {
      for (let iv = 0; iv < vSteps; iv++) {
        const a = base + iu * stride + iv;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  function addSphere(radius, uSteps, vSteps, matId, partId, m) {
    addParametricSurface(uSteps, vSteps, (u, v) => {
      const theta = v * Math.PI;
      const phi = u * Math.PI * 2;
      const st = Math.sin(theta);
      return [
        radius * st * Math.cos(phi),
        radius * Math.cos(theta),
        radius * st * Math.sin(phi),
      ];
    }, matId, partId, m, true, false);
  }

  function addCylinder(radius, height, uSteps, matId, partId, m) {
    addParametricSurface(uSteps, 2, (u, v) => {
      const phi = u * Math.PI * 2;
      const y = (0.5 - v) * height;
      return [radius * Math.cos(phi), y, radius * Math.sin(phi)];
    }, matId, partId, m, true, false);
  }

  // 1. Fluted Alabaster Ceramic Core (carved sculptural monolith with equatorial channel)
  addParametricSurface(68, 48, (u, v) => {
    const theta = 0.002 + v * (Math.PI - 0.004);
    const phi = u * Math.PI * 2;
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    // 8 subtle sculptural ceramic flutes + crisp incised equatorial groove
    const flute = 0.042 * Math.cos(8 * phi) * Math.pow(st, 2.2);
    const groove = -0.048 * Math.exp(-Math.pow(ct / 0.085, 2));
    const polarPinch = 1.0 - 0.06 * Math.pow(Math.abs(ct), 3);
    const r = (0.59 + flute + groove) * polarPinch;
    return [r * st * Math.cos(phi), r * ct * 1.06, r * st * Math.sin(phi)];
  }, 0.0, 0.0, mat4Identity(), true, false);

  // Alabaster equatorial collar ring inset inside the carved groove
  addParametricSurface(56, 16, (u, v) => {
    const phi = u * Math.PI * 2;
    const psi = -v * Math.PI * 2;
    const R = 0.565, r = 0.032;
    const rr = R + r * Math.cos(psi);
    return [rr * Math.cos(phi), r * Math.sin(psi), rr * Math.sin(phi)];
  }, 2.0, 0.0, mat4Identity(), true, true);

  // 2. Deep Forest Emerald Architectural Gimbal Ring (flattened bevel profile + dial pips)
  const gimbalM = mat4Mul(mat4RotZ(0.46), mat4RotX(0.32));
  addParametricSurface(80, 24, (u, v) => {
    const phi = u * Math.PI * 2;
    const psi = -v * Math.PI * 2;
    // Superellipse cross-section for precision machined architectural band
    const cp = Math.cos(psi), sp = Math.sin(psi);
    const rx = Math.sign(cp) * Math.pow(Math.abs(cp), 0.72) * 0.072;
    const ry = Math.sign(sp) * Math.pow(Math.abs(sp), 0.72) * 0.118;
    const R = 1.15;
    const rr = R + rx;
    return [rr * Math.cos(phi), ry, rr * Math.sin(phi)];
  }, 1.0, 1.0, gimbalM, true, true);

  // 12 Alabaster Meridian Index Beads inlaid along the gimbal ring
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const beadR = i % 3 === 0 ? 0.036 : 0.022;
    const bm = mat4Mul(gimbalM, mat4Translate(Math.cos(a) * 1.22, 0, Math.sin(a) * 1.22));
    addSphere(beadR, 14, 10, i % 3 === 0 ? 2.0 : 0.0, 1.0, bm);
  }

  // Slender Precision Axial Spindle (Emerald) + Ceramic Finials (Alabaster & Terracotta)
  const spindleM = mat4RotZ(-0.18);
  addCylinder(0.021, 2.52, 16, 1.0, 0.0, spindleM);
  addSphere(0.068, 20, 14, 0.0, 0.0, mat4Mul(spindleM, mat4Translate(0, 1.28, 0)));
  addSphere(0.048, 18, 12, 2.0, 0.0, mat4Mul(spindleM, mat4Translate(0, -1.27, 0)));

  // 3. Terracotta Open Caliper Arc (245° sweep with hemispherical ceramic end-caps)
  const arcM = mat4Mul(mat4RotY(0.55), mat4RotX(-0.92));
  const arcStart = 0.42;
  const arcSpan = Math.PI * 1.38;
  const arcR = 0.89;
  const arcTube = 0.076;
  addParametricSurface(64, 22, (u, v) => {
    const phi = arcStart + u * arcSpan;
    const psi = -v * Math.PI * 2;
    const rr = arcR + arcTube * Math.cos(psi);
    return [rr * Math.cos(phi), arcTube * Math.sin(psi), rr * Math.sin(phi)];
  }, 2.0, 2.0, arcM, false, true);

  // Hemispherical ceramic caps closing both ends of the open terracotta arc
  for (const endPhi of [arcStart, arcStart + arcSpan]) {
    const capM = mat4Mul(arcM, mat4Translate(Math.cos(endPhi) * arcR, 0, Math.sin(endPhi) * arcR));
    addSphere(arcTube * 1.01, 18, 14, 2.0, 2.0, capM);
  }

  // Floating Terracotta Satellite Orb balanced in the caliper opening
  const orbPhi = arcStart + arcSpan + 0.62;
  const orbM = mat4Mul(arcM, mat4Translate(Math.cos(orbPhi) * arcR, 0.04, Math.sin(orbPhi) * arcR));
  addSphere(0.165, 28, 20, 2.0, 2.0, orbM);

  // 4. Grounded Cast-Shadow Plane (Halftone shadow dots cast onto archival paper)
  const shadowBase = verts.length / 8;
  const sY = -1.40;
  const sSize = 1.44;
  pushVert(-sSize, sY, -sSize, 0, 1, 0, 3.0, 3.0);
  pushVert( sSize, sY, -sSize, 0, 1, 0, 3.0, 3.0);
  pushVert( sSize, sY,  sSize, 0, 1, 0, 3.0, 3.0);
  pushVert(-sSize, sY,  sSize, 0, 1, 0, 3.0, 3.0);
  indices.push(shadowBase, shadowBase + 2, shadowBase + 1, shadowBase, shadowBase + 3, shadowBase + 2);

  /* ---------- Shaders: Sculptural Matte Ceramic + Risograph Halftone ---------- */
  const vsSource = `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNorm;
  layout(location = 2) in float aMat;
  layout(location = 3) in float aPart;

  uniform mat4 uProj;
  uniform mat4 uView;
  uniform mat4 uModel;
  uniform float uTime;

  out vec3 vWorldPos;
  out vec3 vNormal;
  out vec3 vLocalPos;
  out float vMat;

  mat3 rotY(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, 0.0, -s,  0.0, 1.0, 0.0,  s, 0.0, c);
  }
  mat3 rotZ(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, s, 0.0,  -s, c, 0.0,  0.0, 0.0, 1.0);
  }

  void main() {
    vec3 p = aPos;
    vec3 n = aNorm;

    // Subtle independent counter-precession on gimbal ring & terracotta caliper
    if (aPart > 0.5 && aPart < 1.5) {
      mat3 r = rotY(sin(uTime * 0.35) * 0.09);
      p = r * p;
      n = r * n;
    } else if (aPart > 1.5 && aPart < 2.5) {
      mat3 r = rotZ(sin(uTime * 0.42 + 1.1) * 0.075);
      p = r * p;
      n = r * n;
    }

    vec4 wp;
    if (aPart > 2.5) {
      // Shadow plane stays grounded horizontally beneath the sculpture
      wp = vec4(p, 1.0);
      vNormal = vec3(0.0, 1.0, 0.0);
    } else {
      float hover = sin(uTime * 0.9) * 0.032;
      wp = uModel * vec4(p, 1.0);
      wp.y += hover;
      vNormal = normalize(mat3(uModel) * n);
    }

    vWorldPos = wp.xyz;
    vLocalPos = aPos;
    vMat = aMat;
    gl_Position = uProj * uView * wp;
  }`;

  const fsSource = `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec3 vLocalPos;
  in float vMat;

  uniform vec3 uCamPos;
  uniform float uDpr;
  uniform float uRiso; // 1.0 = Risograph halftone hybrid, 0.0 = Pure matte ceramic
  uniform float uTime;

  out vec4 fragColor;

  // Lightweight analytical ceramic micro-grain
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  // Rotated screen-space risograph halftone dot field (anti-aliased)
  float halftone(vec2 fragCoord, float angle, float cellPx, float coverage) {
    float c = cos(angle), s = sin(angle);
    vec2 rot = mat2(c, -s, s, c) * fragCoord;
    vec2 cell = fract(rot / cellPx) - 0.5;
    float dist = length(cell);
    float radius = sqrt(clamp(coverage, 0.0, 1.0)) * 0.68;
    float aa = 0.85 / cellPx;
    return 1.0 - smoothstep(radius - aa, radius + aa, dist);
  }

  void main() {
    // Palette tokens matching CSS exactly
    const vec3 PAPER      = vec3(0.965, 0.949, 0.918); // #F6F2EA
    const vec3 ALABASTER  = vec3(0.988, 0.976, 0.949); // #FCF9F2
    const vec3 EMERALD    = vec3(0.078, 0.212, 0.169); // #14362B
    const vec3 EMERALD_DK = vec3(0.043, 0.125, 0.098); // #0B2019
    const vec3 TERRA      = vec3(0.784, 0.294, 0.192); // #C84B31
    const vec3 TERRA_LIT  = vec3(0.865, 0.376, 0.258);
    const vec3 TERRA_SHD  = vec3(0.555, 0.192, 0.125);

    // 3: Grounded cast shadow plane (pure halftone dots fading into paper)
    if (vMat > 2.5) {
      float breathe = 1.0 + sin(uTime * 0.9) * 0.035;
      vec2 xz = vLocalPos.xz * vec2(0.88, 1.08) * breathe;
      float r = length(xz);
      float mask = smoothstep(1.18, 0.08, r);
      if (mask < 0.01) discard;
      float pitch = 5.4 * uDpr;
      float dots = halftone(gl_FragCoord.xy, 0.48, pitch, mask * 0.56);
      float alpha = mix(mask * 0.13, dots * 0.22 * smoothstep(1.18, 0.25, r), uRiso);
      fragColor = vec4(EMERALD * alpha, alpha);
      return;
    }

    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    if (!gl_FrontFacing) N = -N;

    // Museum studio lighting (soft upper-left key + warm paper bounce + rim)
    vec3 Lkey  = normalize(vec3(-0.62, 0.78, 0.72));
    vec3 Lfill = normalize(vec3( 0.75, -0.28, 0.48));

    float ndlKey  = dot(N, Lkey);
    float ndlFill = max(dot(N, Lfill), 0.0);
    // Powdery matte ceramic wrap lighting
    float diffuse = clamp((ndlKey + 0.24) / 1.24, 0.0, 1.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.7);
    float contour = 1.0 - smoothstep(0.12, 0.27, max(dot(N, V), 0.0));

    // Tactile unglazed ceramic grain
    float grain = (hash31(floor(vLocalPos * 160.0)) - 0.5) * 0.028;

    // Two rotated risograph print screens (primary 28 deg, cross-shadow 73 deg)
    float cellPrimary = 4.6 * uDpr;
    float cellFine    = 3.4 * uDpr;
    float shadowAmt   = clamp(1.0 - diffuse * 1.18, 0.0, 1.0);
    float dotPrimary  = halftone(gl_FragCoord.xy, 0.488, cellPrimary, smoothstep(0.06, 0.92, shadowAmt) * 0.78);
    float dotCross    = halftone(gl_FragCoord.xy, 1.274, cellFine, smoothstep(0.52, 0.98, shadowAmt) * 0.55);
    float inkMask     = clamp(max(dotPrimary, dotCross * 0.85), 0.0, 1.0);

    vec3 color;

    if (vMat < 0.5) {
      // 0: Fluted Alabaster Ceramic — halftone shadows printed in forest emerald ink
      vec3 ceramic = mix(vec3(0.865, 0.835, 0.775), ALABASTER, smoothstep(0.08, 0.88, diffuse));
      ceramic += vec3(0.035, 0.025, 0.015) * ndlFill;
      ceramic += PAPER * fresnel * 0.25 + grain;

      vec3 risoShadow = mix(ceramic, EMERALD, inkMask * 0.84);
      // Crisp engraved ink contour on grazing silhouette edges
      risoShadow = mix(risoShadow, EMERALD, contour * 0.55);
      color = mix(ceramic, risoShadow, uRiso);

    } else if (vMat < 1.5) {
      // 1: Deep Forest Emerald Ceramic — warm cream paper stipple along lit rim
      vec3 ceramic = mix(EMERALD_DK, vec3(0.118, 0.302, 0.242), smoothstep(0.05, 0.92, diffuse));
      ceramic += vec3(0.06, 0.09, 0.07) * ndlFill;
      ceramic += PAPER * fresnel * 0.34 + grain * 0.7;

      // Subtle light-side stipple relief + crisp dark core engraving
      float litStipple = halftone(gl_FragCoord.xy, 0.488, cellFine, smoothstep(0.68, 1.0, diffuse) * 0.32);
      vec3 risoEmerald = mix(ceramic, PAPER * 0.86, litStipple * 0.26);
      risoEmerald = mix(risoEmerald, EMERALD_DK * 0.75, dotCross * 0.55);
      color = mix(ceramic, risoEmerald, uRiso);

    } else {
      // 2: Matte Terracotta Ceramic — 2-drum overprint of forest emerald ink in shadows
      vec3 ceramic = mix(TERRA_SHD, TERRA_LIT, smoothstep(0.06, 0.90, diffuse));
      ceramic += vec3(0.05, 0.02, 0.01) * ndlFill;
      ceramic += ALABASTER * fresnel * 0.24 + grain;

      vec3 overprint = mix(TERRA_SHD * 0.72, EMERALD_DK, 0.62);
      vec3 risoTerra = mix(ceramic, overprint, inkMask * 0.82);
      risoTerra = mix(risoTerra, EMERALD, contour * 0.48);
      color = mix(ceramic, risoTerra, uRiso);
    }

    fragColor = vec4(color, 1.0);
  }`;

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  const vs = compileShader(gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) return;

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

  const stride = 8 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 28);

  const uProj   = gl.getUniformLocation(prog, 'uProj');
  const uView   = gl.getUniformLocation(prog, 'uView');
  const uModel  = gl.getUniformLocation(prog, 'uModel');
  const uCamPos = gl.getUniformLocation(prog, 'uCamPos');
  const uDpr    = gl.getUniformLocation(prog, 'uDpr');
  const uRiso   = gl.getUniformLocation(prog, 'uRiso');
  const uTime   = gl.getUniformLocation(prog, 'uTime');

  /* ---------- Interactive State & Physics ---------- */
  const REST_X = 0.22;
  const REST_Y = -0.44;
  let rotX = REST_X;
  let rotY = REST_Y;
  let velX = 0;
  let velY = 0;
  let parX = 0;
  let parY = 0;
  let targetParX = 0;
  let targetParY = 0;
  let risoMode = 1.0;
  let risoVal = 1.0;
  let simTime = 0;

  let dpr = 1;
  let projMat = mat4Identity();
  const camZ = 4.95;
  const viewMat = mat4Translate(0, 0.14, -camZ);

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const cap = mqCoarse.matches ? 1.5 : 2.0;
    dpr = Math.min(window.devicePixelRatio || 1, cap);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    projMat = mat4Perspective(0.64, rect.width / rect.height, 0.1, 20.0);
  }

  function renderFrame() {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(prog);
    gl.bindVertexArray(vao);

    const modelMat = mat4Mul(
      mat4RotX(rotX + parY),
      mat4RotY(rotY + parX)
    );

    gl.uniformMatrix4fv(uProj, false, projMat);
    gl.uniformMatrix4fv(uView, false, viewMat);
    gl.uniformMatrix4fv(uModel, false, modelMat);
    gl.uniform3f(uCamPos, 0, -0.14, camZ);
    gl.uniform1f(uDpr, dpr);
    gl.uniform1f(uRiso, risoVal);
    gl.uniform1f(uTime, simTime);

    // Draw opaque ceramic meshes first, then grounded halftone shadow plane
    const shadowIndexCount = 6;
    const solidCount = indices.length - shadowIndexCount;
    gl.depthMask(true);
    gl.drawElements(gl.TRIANGLES, solidCount, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(false);
    gl.drawElements(gl.TRIANGLES, shadowIndexCount, gl.UNSIGNED_SHORT, solidCount * 2);
    gl.depthMask(true);
  }

  /* ---------- Pointer Drag (Desktop) & Horizontal Swipe (Mobile) ---------- */
  let pointerId = null;
  let gestureMode = 'none'; // 'pending' | 'drag' | 'scroll'
  let startX = 0, startY = 0, lastX = 0, lastY = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerId = e.pointerId;
    startX = lastX = e.clientX;
    startY = lastY = e.clientY;
    if (e.pointerType === 'touch') {
      // Wait for initial direction so vertical thumb scroll is never hijacked
      gestureMode = 'pending';
    } else {
      gestureMode = 'drag';
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('dragging');
      velX = velY = 0;
    }
    wake();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    const dxTotal = e.clientX - startX;
    const dyTotal = e.clientY - startY;

    if (gestureMode === 'pending') {
      if (Math.hypot(dxTotal, dyTotal) < 6) return;
      if (Math.abs(dxTotal) > Math.abs(dyTotal) * 1.15) {
        gestureMode = 'drag';
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      } else {
        gestureMode = 'scroll';
        pointerId = null;
        return;
      }
    }

    if (gestureMode !== 'drag') return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    const sens = e.pointerType === 'touch' ? 0.0105 : 0.0085;
    rotY += dx * sens;
    velY = dx * sens * 0.45;

    if (e.pointerType !== 'touch') {
      rotX = Math.max(-1.05, Math.min(1.05, rotX + dy * sens));
      velX = dy * sens * 0.35;
    }
    if (mqReduced.matches) renderFrame();
  });

  function endPointer(e) {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    gestureMode = 'none';
    canvas.classList.remove('dragging');
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  // Subtle desktop pointer parallax across the hero spread
  const heroSection = document.getElementById('intro');
  if (heroSection) {
    heroSection.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || mqReduced.matches) return;
      const r = heroSection.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      targetParX = nx * 0.14;
      targetParY = ny * 0.10;
    }, { passive: true });
    heroSection.addEventListener('pointerleave', () => {
      targetParX = 0;
      targetParY = 0;
    });
  }

  /* ---------- Plate Micro-Controls (Riso/Ceramic Toggle & Reset) ---------- */
  if (btnShader) {
    btnShader.addEventListener('click', () => {
      risoMode = risoMode > 0.5 ? 0.0 : 1.0;
      const isRiso = risoMode > 0.5;
      btnShader.setAttribute('aria-pressed', String(isRiso));
      btnShader.textContent = isRiso ? 'Riso Ink' : 'Ceramic';
      if (mqReduced.matches) {
        risoVal = risoMode;
        renderFrame();
      } else {
        wake();
      }
    });
  }

  if (btnReset) {
    btnReset.addEventListener('click', () => {
      velX = (REST_X - rotX) * 0.16;
      velY = (REST_Y - rotY) * 0.16;
      if (mqReduced.matches) {
        rotX = REST_X;
        rotY = REST_Y;
        renderFrame();
      } else {
        wake();
      }
    });
  }

  /* ---------- Lifecycle: Pause When Offscreen, Hidden, or Reduced Motion ---------- */
  let visible = true;
  let rafId = 0;
  let lastTs = 0;

  function tick(ts) {
    rafId = 0;
    if (!visible || document.hidden || mqReduced.matches) return;

    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    simTime += dt;

    const decay = Math.pow(0.92, dt * 60);
    if (gestureMode !== 'drag') {
      rotY += velY + dt * 0.19; // Calm gallery turntable drift
      rotX = Math.max(-1.05, Math.min(1.05, rotX + velX));
      velX *= decay;
      velY *= decay;
      // Gently return vertical pitch toward balanced exhibition angle
      rotX += (REST_X - rotX) * (1 - Math.pow(0.975, dt * 60));
    }

    const parEase = 1 - Math.pow(0.9, dt * 60);
    parX += (targetParX - parX) * parEase;
    parY += (targetParY - parY) * parEase;
    risoVal += (risoMode - risoVal) * (1 - Math.pow(0.84, dt * 60));

    renderFrame();
    rafId = requestAnimationFrame(tick);
  }

  function wake() {
    if (mqReduced.matches || !visible || document.hidden) return;
    if (!rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  const ro = new ResizeObserver(() => {
    resize();
    renderFrame();
  });
  ro.observe(stage);

  const io = new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? true;
    if (visible) {
      if (mqReduced.matches) renderFrame();
      else wake();
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }, { rootMargin: '80px 0px' });
  io.observe(stage);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && visible) wake();
  });

  mqReduced.addEventListener('change', () => {
    if (mqReduced.matches) {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      renderFrame();
    } else {
      wake();
    }
  });

  // Boot & fade in over the static vector fallback
  resize();
  renderFrame();
  stage.classList.add('gl-ready');
  if (!mqReduced.matches) wake();
})();
