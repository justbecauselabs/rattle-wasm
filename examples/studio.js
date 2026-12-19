// An orthographic chrome sphere in a procedural mountain panorama.
// Each record is a camera sample. The four kernels use ordinary JS-owned buffers.
'use strict';
function renderStudio(bench, modules, choices, n, light = 0) {
  const width = 640,
    height = 320,
    spp = 4;
  if ((width * height * spp) % n) throw RangeError('Incomplete image batch');
  const { sin, cos, exp, pow, max, min, abs, sqrt, atan2 } = Math;
  const sunX = light ? 0.49 : -0.58,
    sunY = light ? 0.16 : 0.24,
    sunZ = sqrt(1 - sunX * sunX - sunY * sunY);
  const bind = (kind) => bench.bind(modules, kind, n, choices[kind] || 'js');
  const sample = bind('cached'),
    unit = bind('unit'),
    mirror = bind('mirror'),
    develop = bind('develop');
  const seeds = new Uint16Array(n * 17),
    draws = new Uint16Array(n * 16);
  const normal = new Float64Array(n * 3),
    normalized = new Float64Array(n * 3);
  const rays = new Float64Array(n * 6),
    reflected = new Float64Array(n * 3);
  const sky = new Float64Array(n * 3),
    rgb = new Uint8Array(n * 3);
  const image = new Uint8ClampedArray(width * height * 4);
  const xy = new Float64Array(n * 2);
  for (let start = 0; start < width * height * spp; start += n) {
    for (let i = 0; i < n; i++) {
      const p = start + i,
        pixel = p >>> 2;
      seeds[i * 17] = (p % 4) * 71;
      seeds[i * 17 + 1] = Math.imul(pixel, 35617);
      seeds[i * 17 + 2] = Math.imul(pixel, 23173);
    }
    sample(seeds, draws);
    for (let i = 0; i < n; i++) {
      const pixel = (start + i) >>> 2;
      const x =
        ((pixel % width) + draws[i * 16] / 65536 - width * 0.5) / height;
      const y =
        (height * 0.48 - ((pixel / width) | 0) - draws[i * 16 + 1] / 65536) /
        height;
      xy[i * 2] = x;
      xy[i * 2 + 1] = y;
      const z = 0.131 - x * x - y * y;
      normal[i * 3] = x;
      normal[i * 3 + 1] = y;
      normal[i * 3 + 2] = z > 0 ? sqrt(z) : 1;
    }
    unit(normal, normalized);
    for (let i = 0; i < n; i++) {
      rays[i * 6 + 2] = -1;
      rays[i * 6 + 3] = normalized[i * 3];
      rays[i * 6 + 4] = normalized[i * 3 + 1];
      rays[i * 6 + 5] = normalized[i * 3 + 2];
    }
    mirror(rays, reflected);
    for (let i = 0; i < n; i++) {
      const j = i * 3,
        u = xy[i * 2],
        v = xy[i * 2 + 1],
        ball = normal[j + 2] < 1;
      const inv = 1 / sqrt(1 + u * u + v * v);
      const x = ball ? reflected[j] : u * inv,
        y = ball ? reflected[j + 1] : v * inv,
        z = ball ? reflected[j + 2] : inv;
      const a = atan2(x, z);
      const ridge =
        0.065 +
        0.065 * sin(7 * a) +
        0.045 * sin(17 * a) +
        0.02 * sin(37 * a) +
        0.012 * sin(61 * a) +
        0.004 * sin(143 * a);
      const front =
        -0.04 +
        0.06 * sin(5 * a + 1) +
        0.026 * sin(24 * a) +
        0.01 * sin(80 * a);
      const cloud = exp(-4 * max(y, 0)),
        d = max(0, x * sunX + y * sunY + z * sunZ);
      const glow = 0.4 * pow(d, 110) + 12 * pow(d, 2300);
      let r = 0.009 + 0.19 * cloud + glow,
        g = 0.023 + 0.052 * cloud + glow * 0.63,
        b = 0.056 + 0.008 * cloud + glow * 0.27;
      if (y < ridge) {
        const snow = y > ridge - 0.026 - 0.028 * abs(sin(11 * a + 19 * y));
        const lit = sin(19 * a + 14 * y) > 0.1;
        r = snow ? (lit ? 0.26 : 0.043) : 0.012;
        g = snow ? (lit ? 0.103 : 0.039) : 0.019;
        b = snow ? (lit ? 0.078 : 0.065) : 0.037;
      }
      if (y < front) {
        r = 0.003;
        g = 0.006;
        b = 0.012;
      }
      if (y < -0.093) {
        const strip =
          0.48 +
          0.3 * cos(380 * y + 5 * sin(35 * a)) +
          0.22 * sin(840 * y + 12 * sin(25 * a));
        const shine = exp(-10 * abs(x - sunX)) * strip;
        r = 0.009 + 0.22 * shine + 0.004 * strip;
        g = 0.019 + 0.085 * shine + 0.005 * strip;
        b = 0.038 + 0.027 * shine + 0.008 * strip;
      }
      const shade = ball
        ? 0.68 + 0.3 * pow(1 - normalized[j + 2], 3)
        : 1 - 0.83 * exp(-8 * u * u - 640 * (v + 0.377) ** 2);
      sky[j] = r * shade;
      sky[j + 1] = g * shade;
      sky[j + 2] = b * shade;
    }
    develop(sky, rgb);
    for (let i = 0; i < n; i += spp) {
      const o = start + i,
        j = i * 3;
      for (let k = 0; k < 3; k++)
        image[o + k] =
          (rgb[j + k] + rgb[j + k + 3] + rgb[j + k + 6] + rgb[j + k + 9]) / spp;
      image[o + 3] = 255;
    }
  }
  return image;
}
if (typeof module !== 'undefined') module.exports = renderStudio;
