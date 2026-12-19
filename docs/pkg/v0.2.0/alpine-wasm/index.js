// SPDX-License-Identifier: Apache-2.0
export const wasmURL = new URL('./alpine-wasm.wasm', import.meta.url);
export const backend = 'alpine-wasm';
async function load(bytes) {
  if (!bytes) {
    if (
      wasmURL.protocol === 'file:' &&
      typeof process !== 'undefined' &&
      process.versions?.node
    ) {
      const fs = await import('node:fs/promises');
      bytes = await fs.readFile(wasmURL);
    } else {
      const response = await fetch(wasmURL);
      if (!response.ok)
        throw Error('Wasm download failed (' + response.status + ')');
      bytes = await response.arrayBuffer();
    }
  }
  return (await WebAssembly.instantiate(bytes)).instance.exports;
}

function alpineScene(exports, opt) {
  const n = 36,
    unit = 736,
    seed = 0x57a71;
  // The same height field drives triangles and stacked solids. No downloaded assets.
  const routeX = (z) => 2100 * Math.sin(z / 2900) + 1100;
  function altitude(x, z) {
    const u = x / 12880,
      v = z / 12880;
    const peak = (x, z, slope, h) =>
      h * Math.max(0, 1 - Math.hypot(u - x, (v - z) * 1.1) / slope);
    const rib =
      370 * Math.sin(9 * u + v) * Math.cos(6 * v - 3 * u) +
      163 * Math.cos(16 * u + 10 * v) +
      81 * Math.sin(39 * v + 15 * u);
    const pass = Math.min(1, Math.abs(x - routeX(z)) / 3300);
    return (
      -5260 -
      1580 * v +
      pass * (rib + 840 * u * u) +
      peak(-0.53, -0.28, 0.61, 7550) +
      peak(-0.22, -0.75, 0.53, 4700) +
      peak(0.44, -0.64, 0.46, 5370) +
      peak(0.8, -0.2, 0.4, 2750)
    );
  }
  const route = [-7600, -4880, -1930, 1160, 4370, 7700].map((z) => [
    routeX(z),
    z,
  ]);
  const {
    width,
    height,
    clock = 0,
    angle = 29,
    flags = true,
    mesh = false,
  } = opt;
  const w = exports;
  const rad = (angle * Math.PI) / 180;
  const v = (x, y, z) => [x, y, z],
    add = (u, v) => u.map((x, i) => x + v[i]),
    mul = (u, k) => u.map((x) => x * k);
  const pack = (p) =>
    p.map((i) => Math.max(-32767, Math.min(32767, Math.round(i))));
  const rgb = (r, g, b) => ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
  if (!w.setup(width, height, seed)) throw Error('Invalid image size');
  const pitch = 0.59,
    forward = v(
      -Math.sin(rad) * Math.cos(pitch),
      -Math.sin(pitch),
      -Math.cos(rad) * Math.cos(pitch),
    );
  const right = v(Math.cos(rad), 0, -Math.sin(rad)),
    down = v(
      Math.sin(rad) * Math.sin(pitch),
      -Math.cos(pitch),
      Math.cos(rad) * Math.sin(pitch),
    );
  const eye = add(mul(forward, -33300), [0, -8520, 0]),
    u = mul(right, 31800),
    d = mul(down, (31800 * height) / width);
  const corner = add(mul(forward, 16300), mul(add(u, d), -0.5));
  w.camera(...pack(eye), ...pack(corner), ...pack(u), ...pack(d));
  const lamps = [
    [-18400, 9100, 10300, 1000, 0x583622, 0x030714],
    [12700, 23200, 4300, 1220, 0x424a51, 0x07101a],
    [21200, 3200, -8200, 840, 0x43160d, 0x04061a],
  ];
  w.lights(...lamps[clock]);
  let count = 0;
  function obj(...args) {
    if (!w.object(...args))
      throw Error('Invalid surface ' + JSON.stringify(args));
    count++;
  }
  function block(x, y, z, dx, dy, dz, c, shine = 0, glow = 0) {
    obj(
      1,
      ...pack([x - dx / 2, y, z - dz / 2]),
      ...pack([x + dx / 2, y + dy, z + dz / 2]),
      c,
      shine,
      glow,
    );
  }
  function ball(x, y, z, r, c, shine = 0, glow = 0) {
    obj(0, ...pack([x, y, z]), Math.round(r), 0, 0, c, shine, glow);
  }
  const at = (i, j) => Math.round(altitude(coord(i), coord(j)));
  const coord = (k) => (k - (n - 1) / 2) * unit;
  // Every tile uses two triangles with shared vertex normals.
  function normal(x, y, z) {
    const k = 31500 / Math.hypot(x, y, z);
    return pack([x * k, y * k, z * k]);
  }
  function tri(a, b, c, na, nb, nc, col) {
    if (!w.face(...pack(a), ...pack(b), ...pack(c), ...na, ...nb, ...nc, col))
      throw Error('Invalid triangle');
    count++;
  }
  function vertex(i, j) {
    return [coord(i), at(i, j), coord(j)];
  }
  function slope(i, j) {
    const left = Math.max(0, i - 1),
      right = Math.min(n - 1, i + 1),
      up = Math.max(0, j - 1),
      down = Math.min(n - 1, j + 1);
    return normal(
      (at(left, j) - at(right, j)) / (right - left),
      unit,
      (at(i, up) - at(i, down)) / (down - up),
    );
  }
  function sheet(i, j, x, y, z) {
    const a = vertex(i, j),
      b = vertex(i + 1, j),
      c = vertex(i, j + 1),
      d = vertex(i + 1, j + 1);
    const aa = slope(i, j),
      bb = slope(i + 1, j),
      cc = slope(i, j + 1),
      dd = slope(i + 1, j + 1);
    const tint = (n1, n2, n3) => {
      const dot = (n1[1] + n2[1] + n3[1]) / 94500;
      return dot < 0.66 ? 0x29323e : dot < 0.76 ? 0x8c949e : 0xe7eef4;
    };
    tri(a, c, b, aa, cc, bb, tint(aa, cc, bb));
    tri(b, c, d, bb, cc, dd, tint(bb, cc, dd));
    function skirt(l, r, norm) {
      const u = [l[0], -8410, l[2]],
        v = [r[0], -8410, r[2]];
      tri(l, r, u, norm, norm, norm, 0x30465a);
      tri(r, u, v, norm, norm, norm, 0x30465a);
    }
    if (!i) skirt(a, c, normal(-1, 0, 0));
    if (i === n - 2) skirt(b, d, normal(1, 0, 0));
    if (!j) skirt(a, b, normal(0, 0, -1));
    if (j === n - 2) skirt(c, d, normal(0, 0, 1));
  }
  function ground(x, z) {
    const u = x / unit + (n - 1) / 2,
      v = z / unit + (n - 1) / 2,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    if (i < 0 || i + 1 >= n || j < 0 || j + 1 >= n) return 0;
    if (a + b <= 1)
      return at(i, j) * (1 - a - b) + at(i + 1, j) * a + at(i, j + 1) * b;
    return (
      at(i + 1, j + 1) * (a + b - 1) +
      at(i + 1, j) * (1 - b) +
      at(i, j + 1) * (1 - a)
    );
  }
  function pine(x, y, z, h) {
    block(x, y - 135, z, 54, h * 0.88, 54, 0x2c1c12);
    for (let k = 0; k < 4; k++) {
      const r = h * (0.29 - 0.046 * k),
        base = y + (0.13 + k * 0.192) * h,
        top = base + h * (0.49 - 0.041 * k);
      const tip = [x, top, z],
        nodes = 7;
      const ring = (j) => {
        const a = (2 * Math.PI * j) / nodes + k * 0.44;
        return [
          x + r * Math.cos(a),
          base + (j % 2) * 0.025 * h,
          z + r * Math.sin(a),
        ];
      };
      for (let j = 0; j < nodes; j++) {
        const a = ring(j),
          b = ring(j + 1),
          nx = (a[0] + b[0]) / 2 - x,
          nz = (a[2] + b[2]) / 2 - z;
        const no = normal(nx, (r * r) / (top - base), nz);
        tri(a, b, tip, no, no, no, 0x072021);
        const aa = add(mul(a, 0.81), mul(tip, 0.19)),
          bb = add(mul(b, 0.81), mul(tip, 0.19));
        aa[1] += h * 0.054;
        bb[1] += h * 0.054;
        tri(aa, bb, [x, top + h * 0.033, z], no, no, no, 0xb8d1dd);
      }
    }
  }

  const trees = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = coord(i),
        z = coord(j),
        y = at(i, j);

      const step = Math.max(
        0,
        ...[
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].map(([a, b]) =>
          i + a >= 0 && i + a < n && j + b >= 0 && j + b < n
            ? y - at(i + a, j + b)
            : 0,
        ),
      );
      const stone = step > 790,
        rough = step > 520;
      const shade = (i * 97 + j * 61 + i * j * 19) % 9;
      const rock = stone ? 0x28313e : rough ? 0x485567 : 0x7e98aa;
      const snow = stone
        ? 0x8795a2
        : rough
          ? 0xbcccdc
          : rgb(228 - shade, 238 - shade, 247 - shade);
      if (mesh) {
        if (i < n - 1 && j < n - 1) sheet(i, j, x, y, z);
      } else {
        block(x, -8400, z, unit, 8400 + y - 108, unit, rock);
        block(x, y - 108, z, unit, 108, unit, snow);
      }
      const f =
        Math.abs(Math.sin((i + 8) * 53.77 + (j + 15) * 48.36) * 43758.5453) % 1;
      if (
        !rough &&
        j > 10 &&
        Math.abs(x - routeX(z)) > 2300 &&
        f > 0.883 &&
        !(Math.abs(x + 1900) < 1650 && Math.abs(z - 4150) < 1600) &&
        i > 0 &&
        j < n - 1 &&
        i < n - 1
      )
        trees.push([x, y, z, f]);
    }
  for (const [x, y, z, t] of trees) {
    const h = 880 + Math.sin(t * 315) * 340;
    if (mesh) {
      pine(x, y, z, h * 1.27);
      continue;
    }
    block(x, y, z, 79, h * 0.76, 79, 0x482d17);
    for (let j = 0; j < 3; j++) {
      const span = Math.round(h * (0.55 - j * 0.131)),
        base = y + h * (0.22 + j * 0.221);
      block(x, base, z, span, h * 0.204, span, 0x0b2c30);
      block(x, base + h * 0.204, z, span + 16, h * 0.061, span + 16, 0xddebf3);
    }
  }
  // A warm timber hut is built entirely from the upstream solid primitives.
  const hutX = -1900,
    hutZ = 4150,
    floor = ground(hutX, hutZ);
  block(hutX, floor - 650, hutZ, 2140, 1720, 1580, 0x682c1b);
  for (const dx of [-640, 500]) {
    block(
      hutX + dx,
      floor + 345,
      hutZ + 798,
      410,
      410,
      30,
      0xc94713,
      0,
      0xb84605,
    );
  }
  for (const dz of [-400, 380])
    block(
      hutX + 1075,
      floor + 345,
      hutZ + dz,
      25,
      410,
      330,
      0xc94713,
      0,
      0xb84605,
    );
  block(hutX - 60, floor - 280, hutZ + 811, 323, 1020, 50, 0x291a15);
  block(hutX, floor + 1040, hutZ, 2540, 140, 2010, 0x371f1a);
  for (let layer = 0; layer < 9; layer++) {
    block(
      hutX,
      floor + 1180 + layer * 75,
      hutZ,
      2540,
      76,
      2010 - layer * 210,
      0xf7f9fc,
    );
  }
  block(hutX - 620, floor + 1300, hutZ, 220, 905, 220, 0x413633);
  block(hutX - 620, floor + 2204, hutZ, 280, 70, 280, 0xefeef4);
  if (flags) {
    for (const [x, z] of route) {
      const i = Math.round(x / unit + (n - 1) / 2),
        j = Math.round(z / unit + (n - 1) / 2);
      const y = mesh ? ground(x, z) : at(i, j);
      block(x, y - 25, z, 56, 1200, 56, 0x311f1c);
      block(x + 229, y + 805, z, 480, 310, 85, 0xf6210d, 0, 0x030000);
      ball(x, y + 1195, z, 68, 0xf87321);
    }
  }
  return { count, trees: trees.length, anchors: flags ? route.length : 0 };
}

export async function create(bytes) {
  const raw = await load(bytes);
  function render({
    width = 160,
    height = 100,
    angle = 29,
    clock = 1,
    mesh = true,
    flags = true,
    samples = 1,
  } = {}) {
    if (
      !Number.isInteger(width) ||
      width < 1 ||
      width > 1280 ||
      !Number.isInteger(height) ||
      height < 1 ||
      height > 960
    )
      throw RangeError('Image size outside 1–1280 by 1–960');
    if (!Number.isInteger(samples) || samples < 1 || samples > 289)
      throw RangeError('Expected 1–289 samples');
    if (!Number.isFinite(angle) || ![0, 1, 2].includes(clock))
      throw RangeError('Invalid camera or light');
    alpineScene(raw, { width, height, angle, clock, mesh, flags });
    if (!raw.prepare(1) || !raw.trace(0, width * height, 0, samples))
      throw Error('Render failed');
    return {
      width,
      height,
      data: new Uint8ClampedArray(
        raw.memory.buffer,
        raw.pixels(),
        width * height * 4,
      ).slice(),
    };
  }
  return { raw, render };
}
