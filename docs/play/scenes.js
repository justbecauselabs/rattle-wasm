// The artwork is drawn in a 960 × 800 coordinate system on every device.
const TAU = 2 * Math.PI;
const { cos, sin, sqrt, exp, min, max, abs } = Math;
const clamp = (x, a, b) => max(a, min(b, x));
function buffer(w = 960, h = 800) {
  const surface = document.createElement('canvas');
  surface.width = w;
  surface.height = h;
  return surface.getContext('2d');
}
function stops(g, colors) {
  for (const [t, col] of colors) g.addColorStop(t, col);
  return g;
}
function gradient(c, x, y, X, Y, colors) {
  return stops(c.createLinearGradient(x, y, X, Y), colors);
}
function glow(c, x, y, r, col) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col);
  g.addColorStop(1, col.slice(0, 7) + '00');
  return g;
}
function oval(c, x, y, rx, ry, color) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = color;
  c.fill();
}
function line(c, x, y, r, a, b, w, col) {
  c.beginPath();
  c.arc(x, y, r, a, b);
  c.strokeStyle = col;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.stroke();
}
function randoms(engine, n) {
  const job = engine.batch('cached', n);
  for (let i = 0; i < n; i++) {
    job.input[i * 17] = i % 289;
    for (let k = 1; k <= 16; k++)
      job.input[i * 17 + k] =
        (Math.imul(i + 241, 21317 + k * 462) +
          Math.imul(i * i + 611, k * 31 + 1)) &
        65535;
  }
  const samples = job.run().slice();
  return (i, k) => samples[i * 16 + k] / 65536;
}
function backdrop(c, shade) {
  const sky = ['#3d315b', '#235781', '#613953'][shade];
  c.fillStyle = gradient(c, 0, 0, 0, 800, [
    [0, '#081120'],
    [0.69, sky],
    [1, '#060c18'],
  ]);
  c.fillRect(0, 0, 960, 800);
  const random = (i) => abs(sin(i * 3636.873) * 973.45) % 1;
  for (let i = 0; i < 155; i++) {
    const x = random(i) * 960,
      y = random(i + 67) * 570;
    oval(c, x, y, 0.6 + random(i + 1), 0.6 + random(i + 1), '#d4ebff70');
  }
  c.fillStyle = glow(
    c,
    500,
    400,
    490,
    ['#a274d870', '#7ed6ff65', '#febb8265'][shade],
  );
  c.fillRect(0, 0, 960, 800);
  oval(
    c,
    480,
    700,
    435,
    69,
    gradient(c, 0, 647, 0, 765, [
      [0, '#071122aa'],
      [1, '#06122500'],
    ]),
  );
}
function dome(c) {
  c.beginPath();
  c.arc(480, 348, 309, 0, TAU);
  c.clip();
}
function globeBase(c) {
  const metal = gradient(c, 268, 0, 692, 0, [
    [0, '#4b281d'],
    [0.08, '#9d582b'],
    [0.16, '#f8dc9a'],
    [0.24, '#b9814d'],
    [0.45, '#784330'],
    [0.68, '#3c211f'],
    [0.92, '#c08647'],
    [1, '#563228'],
  ]);
  const enamel = gradient(c, 273, 0, 687, 0, [
    [0, '#112031'],
    [0.18, '#476784'],
    [0.35, '#1a334c'],
    [0.7, '#091323'],
    [0.9, '#244155'],
    [1, '#10202e'],
  ]);
  for (const [y, r, h, color] of [
    [682, 222, 23, metal],
    [674, 218, 21, enamel],
    [639, 200, 42, enamel],
    [617, 205, 20, metal],
    [604, 205, 20, enamel],
  ]) {
    c.fillStyle = color;
    c.fillRect(480 - r, y - h * 0.72, r * 2, h * 0.78);
    oval(c, 480, y, r, 30, color);
  }
  oval(c, 480, 596, 205, 31, metal);
  oval(c, 480, 592, 201, 30, '#142335');
  c.fillStyle = '#ffd797';
  c.font = '600 14px Menlo,monospace';
  c.textAlign = 'center';
  c.fillText('✦   A L P I N E    L I G H T   ✦', 480, 659);
}
export function snowScene(engine) {
  const rnd = randoms(engine, 3600),
    particles = [];
  function seed(i) {
    const angle = rnd(i, 0) * TAU,
      r = 298 * sqrt(rnd(i, 1)),
      z = rnd(i, 2);
    return {
      x: r * cos(angle),
      y: r * sin(angle),
      vx: 0,
      vy: 0,
      s: 0.6 + z * z * 2.55,
      z,
      phase: rnd(i, 3) * TAU,
    };
  }
  for (let i = 0; i < 3600; i++) particles.push(seed(i));
  const base = buffer(),
    glass = buffer();
  glass.save();
  dome(glass);
  const edge = stops(glass.createRadialGradient(480, 348, 150, 480, 348, 309), [
    [0, '#d8edff00'],
    [0.65, '#9ddcff08'],
    [0.91, '#84c9ff35'],
    [0.954, '#a9e1ff50'],
    [0.99, '#24476c96'],
    [1, '#ccf3ff'],
  ]);
  glass.fillStyle = edge;
  glass.fillRect(0, 0, 960, 800);
  line(glass, 480, 348, 295, 3.33, 4.86, 4, '#e9fbffb8');
  line(glass, 480, 348, 289, 3.68, 4.14, 18, '#ffffff48');
  line(glass, 480, 348, 286, 5.22, 5.79, 7, '#ffffff35');
  line(glass, 480, 348, 300, 0.05, 0.81, 3, '#caf6ff94');
  glass.translate(301, 153);
  glass.rotate(-0.64);
  oval(glass, 0, 0, 59, 15, '#ffffff40');
  oval(glass, 32, -1, 16, 6, '#fffcf5a0');
  glass.restore();
  let time = 0,
    power = 0;
  function paint(frame, clock) {
    backdrop(base, clock);
    globeBase(base);
    base.save();
    dome(base);
    const tint = ['#151d43', '#5281bd', '#332250'][clock];
    base.fillStyle = tint;
    base.fillRect(150, 30, 660, 640);
    if (frame) {
      const f = buffer(frame.width, frame.height);
      f.putImageData(
        new ImageData(frame.data, frame.width, frame.height),
        0,
        0,
      );
      // The sky at the edge of the traced image extends to the glass rim.
      base.drawImage(f.canvas, 0, 0, 1, 1, 160, 32, 640, 634);
      base.drawImage(f.canvas, -145, 12, 1410, 881);
      const sky = gradient(base, 0, 32, 0, 289, [
        [0, tint],
        [1, tint + '00'],
      ]);
      base.fillStyle = sky;
      base.fillRect(150, 32, 660, 270);
      for (let i = 0; i < 115; i++) {
        const x = 175 + 610 * rnd(i, 5),
          y = 50 + 145 * rnd(i, 6);
        oval(base, x, y, 1, 1, '#fffce8a0');
      }
    }
    const ice = gradient(base, 0, 511, 0, 653, [
      [0, '#fafbff'],
      [0.16, '#bcd6fa'],
      [1, '#3b5a92'],
    ]);
    base.beginPath();
    base.moveTo(140, 485);
    base.quadraticCurveTo(360, 588, 495, 546);
    base.quadraticCurveTo(620, 521, 807, 504);
    base.lineTo(810, 680);
    base.lineTo(150, 680);
    base.fillStyle = ice;
    base.fill();
    base.restore();
  }
  paint(null, 0);
  function burst(n) {
    power = 1;
    for (let i = 0; i < n; i++) {
      const p = particles[i];
      p.vx = (rnd(i, 8) - 0.5) * 880;
      p.vy = -90 - rnd(i, 9) * 600;
    }
  }
  function drag(x, y, dx, dy) {
    for (const p of particles) {
      const a = p.x + 480 - x,
        b = p.y + 348 - y,
        q = exp(-(a * a + b * b) / 17500);
      p.vx += q * (dx * 6 - b * 0.7);
      p.vy += q * (dy * 6 + a * 0.7 - 20);
    }
  }
  function draw(c, dt, n) {
    time += dt;
    power *= exp(-dt * 6);
    c.save();
    c.drawImage(base.canvas, 0, 0);
    dome(c);
    c.fillStyle = '#fff';
    for (let i = 0; i < n; i++) {
      const p = particles[i];
      p.vx += (12 * sin(time * 1.6 + p.phase) + 4 - p.vx) * dt * 1.9;
      p.vy += (15 + 30 * p.z - p.vy) * dt * 1.4;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const d = Math.hypot(p.x, p.y);
      if (d > 301) {
        const nx = p.x / d,
          ny = p.y / d,
          dot = p.vx * nx + p.vy * ny;
        if (p.y > 50 && p.vy > 0 && power < 0.1) {
          p.y = -abs(p.y);
          p.x *= 0.985;
          p.vy = 18 + 32 * p.z;
        } else {
          p.x = nx * 300;
          p.y = ny * 300;
          p.vx -= dot * nx * 1.66;
          p.vy -= dot * ny * 1.66;
        }
      }
      c.globalAlpha = 0.36 + p.z * 0.63;
      const x = p.x + 480,
        y = p.y + 348;
      c.beginPath();
      c.arc(x, y, p.s, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
    c.restore();
    c.drawImage(glass.canvas, 0, 0);
    c.save();
    c.beginPath();
    c.moveTo(279, 591);
    c.ellipse(480, 591, 201, 29, 0, Math.PI, 0, true);
    c.lineTo(730, 710);
    c.lineTo(225, 710);
    c.closePath();
    c.clip();
    globeBase(c);
    c.restore();
  }
  return { paint, burst, draw, drag };
}

// Ray trace a reusable environment reflection for a unit sphere. Shading a
// sprite once per finish lets the animation spend its time on ball contacts.
function finishes(engine) {
  const size = 224,
    rows = 56,
    n = rows * size;
  const images = Array.from({ length: 4 }, () => buffer(size, size));
  const pixels = images.map((c) => c.createImageData(size, size));
  const normal = engine.batch('unit', n),
    mirror = engine.batch('mirror', n),
    film = engine.batch('develop', n);
  const colors = [
    [1, 0.32, 0.1],
    [0.13, 0.58, 1],
    [0.9, 0.1, 0.51],
    [0.16, 1, 0.6],
  ];
  for (let first = 0; first < size; first += rows) {
    const mask = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (((i % size) + 0.5) * 2) / size - 1,
        y = 1 - ((first + Math.floor(i / size) + 0.5) * 2) / size;
      const z = sqrt(max(0, 1 - x * x - y * y));
      mask[i] = z;
      normal.input[i * 3] = x;
      normal.input[i * 3 + 1] = y;
      normal.input[i * 3 + 2] = z || 1;
    }
    const norm = normal.run().slice();
    for (let i = 0; i < n; i++) {
      const j = i * 6;
      mirror.input[j] = mirror.input[j + 1] = 0;
      mirror.input[j + 2] = -1;
      mirror.input[j + 3] = norm[i * 3];
      mirror.input[j + 4] = norm[i * 3 + 1];
      mirror.input[j + 5] = norm[i * 3 + 2];
    }
    const rays = mirror.run().slice();
    for (let k = 0; k < 4; k++) {
      const rgb = colors[k];
      for (let i = 0; i < n; i++) {
        const j = i * 3,
          x = rays[j],
          y = rays[j + 1],
          z = rays[j + 2];
        const key = max(0, -0.55 * x + 0.72 * y + 0.422 * z);
        const top = 0.88 * max(0, y + 0.12) ** 4,
          strip =
            exp(-550 * (x - 0.68 - 0.1 * y) ** 2) *
            max(0, 1 - abs(y - 0.13) * 1.56);
        const rim = (1 - mask[i]) ** 3,
          light = 0.55 * strip + 5 * key ** 72 + 0.21 * rim;
        const body =
          0.009 +
          0.12 * max(0, -y) ** 2 +
          0.105 * max(0, 0.2 + y) +
          0.16 * rim +
          0.038 * max(0, z);
        const band = y < -0.18 ? 0.035 * (0.5 + 0.5 * cos(17 * y + 5 * x)) : 0;
        film.input[j] = light + 0.14 * top + rgb[0] * (body + band);
        film.input[j + 1] = light + 0.23 * top + rgb[1] * (body + band);
        film.input[j + 2] =
          light + 0.58 * top + rgb[2] * (body + band) + 0.015 * max(0, -y);
      }
      const out = film.run(),
        dst = pixels[k].data;
      for (let i = 0; i < n; i++) {
        const j = 4 * (first * size + i);
        dst[j] = out[3 * i];
        dst[j + 1] = out[3 * i + 1];
        dst[j + 2] = out[3 * i + 2];
        dst[j + 3] = min(255, mask[i] * 2500);
      }
    }
  }
  images.forEach((c, i) => c.putImageData(pixels[i], 0, 0));
  return images.map((c) => c.canvas);
}
export function marbleScene(engine) {
  const sprites = finishes(engine),
    rnd = randoms(engine, 64);
  const base = buffer();
  base.fillStyle = gradient(base, 0, 0, 960, 800, [
    [0, '#143c5c'],
    [0.54, '#10112c'],
    [1, '#401b40'],
  ]);
  base.fillRect(0, 0, 960, 800);
  base.fillStyle = glow(base, 860, 115, 515, '#b17fff69');
  base.fillRect(0, 0, 960, 800);
  for (let i = 0; i < 16; i++)
    line(base, 440, 354, 56 + i * 58, 0, TAU, 1.4, '#82b4ed1e');
  for (let y = 40; y < 800; y += 40)
    for (let x = 40; x < 960; x += 40) oval(base, x, y, 1.4, 1.4, '#a7c8ee44');
  const balls = [];
  for (let i = 0; i < 18; i++) {
    const r = [
      85, 58, 92, 47, 69, 54, 73, 50, 49, 62, 34, 43, 45, 42, 35, 35, 34, 30,
    ][i];
    const a = i * 2.4,
      d = 48 + Math.sqrt(i) * 86;
    balls.push({
      x: 480 + cos(a) * d,
      y: 376 + sin(a) * d * 0.8,
      r,
      vx: 90 * (rnd(i, 2) - 0.5),
      vy: 110 * (rnd(i, 3) - 0.5),
      t: i % 4,
    });
  }
  let held = null,
    time = 0;
  const contacts = engine.batch('mirror', 18);
  function burst(n) {
    held = null;
    for (let i = 0; i < n; i++) {
      const b = balls[i],
        a = i * 2.4 + time;
      b.vx = cos(a) * 540;
      b.vy = sin(a) * 520 - 275;
    }
  }
  function down(x, y, n) {
    let best = Infinity;
    for (const b of balls.slice(0, n)) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < best) {
        held = b;
        best = d;
      }
    }
    if (held) {
      held.x = clamp(x, held.r, 960 - held.r);
      held.y = clamp(y, held.r, 800 - held.r);
      held.vx = held.vy = 0;
    }
  }
  function drag(x, y, dx, dy) {
    if (!held) return;
    held.x = clamp(x, held.r, 960 - held.r);
    held.y = clamp(y, held.r, 800 - held.r);
    held.vx = clamp(dx * 40, -1600, 1600);
    held.vy = clamp(dy * 40, -1600, 1600);
  }
  function draw(c, dt, n, gravity) {
    c.drawImage(base.canvas, 0, 0);
    time += dt;
    const a = balls.slice(0, n);
    const steps = dt > 0 ? 3 : 0;
    for (let step = 0; step < steps; step++) {
      const t = dt / steps;
      for (let i = 0; i < n; i++) {
        const b = a[i];
        if (b === held) continue;
        b.vx += t * (gravity ? 0 : 48 * sin(i + time * 0.9));
        b.vy += t * (gravity ? 850 : 54 * cos(time + i));
        b.x += t * b.vx;
        b.y += t * b.vy;
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < i; j++) {
          const b = a[i],
            q = a[j],
            dx = b.x - q.x,
            dy = b.y - q.y,
            len = Math.hypot(dx, dy) || 0.001;
          const overlap = b.r + q.r - len;
          if (overlap <= 0) continue;
          const x = dx / len,
            y = dy / len,
            ratio =
              b === held
                ? 0
                : q === held
                  ? 1
                  : q.r ** 2 / (b.r ** 2 + q.r ** 2);
          const v = min(0, (b.vx - q.vx) * x + (b.vy - q.vy) * y) * 1.91;
          b.x += x * ratio * overlap;
          b.y += y * ratio * overlap;
          q.x -= x * (1 - ratio) * overlap;
          q.y -= y * (1 - ratio) * overlap;
          b.vx -= x * v * ratio;
          b.vy -= y * v * ratio;
          q.vx += x * v * (1 - ratio);
          q.vy += y * v * (1 - ratio);
        }
      // One batch reflects every wall impact. Misses use the Z axis.
      for (let i = 0; i < n; i++) {
        const b = a[i],
          j = i * 6,
          A = contacts.input;
        const hitX =
          b !== held &&
          ((b.x < b.r && b.vx < 0) || (b.x > 960 - b.r && b.vx > 0));
        const hitY =
          b !== held &&
          ((b.y < b.r && b.vy < 0) || (b.y > 800 - b.r && b.vy > 0));
        b.x = clamp(b.x, b.r, 960 - b.r);
        b.y = clamp(b.y, b.r, 800 - b.r);
        A[j] = b.vx;
        A[j + 1] = b.vy;
        A[j + 2] = 0;
        A[j + 3] = +hitX;
        A[j + 4] = +(!hitX && hitY);
        A[j + 5] = +(!hitX && !hitY);
      }
      const reflected = contacts.run();
      for (let i = 0; i < n; i++) {
        const b = a[i];
        if (b === held) continue;
        b.vx = clamp(reflected[3 * i], -1700, 1700) * 0.9998;
        b.vy = clamp(reflected[3 * i + 1], -1700, 1700);
        if (gravity && b.y >= 800 - b.r) b.vy *= 0.82;
      }
    }
    for (const b of a)
      oval(
        c,
        b.x + 7,
        b.y + 15,
        b.r * 1.4,
        b.r * 1.4,
        glow(c, b.x + 7, b.y + 15, b.r * 1.4, '#020711e8'),
      );
    for (const b of a)
      c.drawImage(sprites[b.t], b.x - b.r, b.y - b.r, 2 * b.r, 2 * b.r);
  }
  return {
    burst,
    draw,
    drag,
    down,
    up() {
      held = null;
    },
  };
}
