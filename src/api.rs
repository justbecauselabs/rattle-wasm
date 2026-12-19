// Checked numeric entry points for our local WebAssembly demo. No imported JS pointers.
use crate::{
    accel::Index,
    dice::{shifted, THROWS},
    numbers::develop,
    optics::*,
    vector::{Vec3, ZERO},
    Tracer,
};
use std::cell::RefCell;
struct Job {
    faces: Vec<Option<crate::accel::Face>>,
    scene: Scene,
    tree: Option<Index>,
    accum: Vec<Vec3>,
    rgba: Vec<u8>,
}
thread_local! {static JOB:RefCell<Option<Job>>=const{RefCell::new(None)};}
fn col(x: u32) -> Color {
    Color {
        red: (x >> 16) as u8,
        green: (x >> 8) as u8,
        blue: x as u8,
    }
}
fn pt(x: i32, y: i32, z: i32) -> Point {
    Point {
        x: x as i16,
        y: y as i16,
        z: z as i16,
    }
}
fn edit(cb: impl FnOnce(&mut Job) -> u32) -> u32 {
    JOB.with_borrow_mut(|j| j.as_mut().map(cb).unwrap_or(0))
}
#[no_mangle]
pub extern "C" fn setup(w: u32, h: u32, mut seed: u32) -> u32 {
    if w == 0 || h == 0 || w > 1280 || h > 960 {
        return 0;
    }
    let mut noise = vec![[0; 16]; (w * h) as usize];
    for rolls in &mut noise {
        for x in rolls {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            *x = (seed >> 16) as u16;
        }
    }
    let z = pt(0, 0, 0);
    let scene = Scene {
        width: w as u16,
        height: h as u16,
        things: vec![],
        noise,
        sky: col(0),
        sun: Sun {
            center: z,
            radius: 0,
            color: col(0),
        },
        camera: Camera {
            eye: z,
            corner: z,
            right: z,
            down: z,
        },
    };
    let n = (w * h) as usize;
    JOB.set(Some(Job {
        faces: Vec::new(),
        scene,
        tree: None,
        accum: vec![ZERO; n],
        rgba: vec![0; n * 4],
    }));
    1
}
#[no_mangle]
pub extern "C" fn camera(
    x: i32,
    y: i32,
    z: i32,
    a: i32,
    b: i32,
    c: i32,
    d: i32,
    e: i32,
    f: i32,
    g: i32,
    h: i32,
    i: i32,
) -> u32 {
    if [x, y, z, a, b, c, d, e, f, g, h, i]
        .iter()
        .any(|n| i16::try_from(*n).is_err())
    {
        return 0;
    }
    edit(|j| {
        j.scene.camera = Camera {
            eye: pt(x, y, z),
            corner: pt(a, b, c),
            right: pt(d, e, f),
            down: pt(g, h, i),
        };
        1
    })
}
#[no_mangle]
pub extern "C" fn lights(x: i32, y: i32, z: i32, r: i32, sun: u32, sky: u32) -> u32 {
    if r < 0 || [x, y, z, r].iter().any(|n| i16::try_from(*n).is_err()) {
        return 0;
    }
    edit(|j| {
        j.scene.sun = Sun {
            center: pt(x, y, z),
            radius: r as i16,
            color: col(sun),
        };
        j.scene.sky = col(sky);
        1
    })
}
#[no_mangle]
pub extern "C" fn object(
    kind: u32,
    x: i32,
    y: i32,
    z: i32,
    a: i32,
    b: i32,
    c: i32,
    color: u32,
    gloss: u32,
    glow: u32,
) -> u32 {
    if [x, y, z, a, b, c]
        .iter()
        .any(|n| i16::try_from(*n).is_err())
        || kind > 1
        || gloss > 255
        || if kind == 0 {
            a <= 0
        } else {
            x >= a || y >= b || z >= c
        }
    {
        return 0;
    }
    edit(|j| {
        if j.scene.things.len() >= 16384 {
            return 0;
        }
        let shape = if kind == 0 {
            Shape::Ball {
                center: pt(x, y, z),
                radius: a as i16,
            }
        } else {
            Shape::Block {
                low: pt(x, y, z),
                high: pt(a, b, c),
            }
        };
        j.tree = None;
        j.scene.things.push(Thing {
            shape,
            color: col(color),
            gloss: gloss as u8,
            glow: col(glow),
        });
        1
    })
}
#[no_mangle]
pub extern "C" fn prepare(fast: u32) -> u32 {
    edit(|j| {
        j.tree = if fast != 0 || !j.faces.is_empty() {
            Some(Index::new(&j.scene, &j.faces, fast != 0))
        } else {
            None
        };
        j.accum.fill(ZERO);
        1
    })
}
fn store(buf: &mut [u8], at: usize, c: Color) {
    buf[at * 4..at * 4 + 4].copy_from_slice(&[c.red, c.green, c.blue, 255])
}
#[no_mangle]
pub extern "C" fn trace(start: u32, end: u32, first: u32, last: u32) -> u32 {
    edit(|j| {
        if first >= last || last > THROWS as u32 || start >= end || end as usize > j.accum.len() {
            return 0;
        }
        let (first, last) = (first as u16, last as u16);
        let tracer = Tracer {
            scene: &j.scene,
            index: j.tree.as_ref(),
        };
        let width = j.scene.width as u32;
        for at in start..end {
            let i = at as usize;
            let c = if first == 0 && last == THROWS {
                tracer.pixel(at)
            } else {
                let mut total = if first == 0 { ZERO } else { j.accum[i] };
                for throw in first..last {
                    total =
                        tracer.sample(at % width, at / width, &shifted(&j.scene.noise, at, throw))
                            + total
                }
                j.accum[i] = total;
                let mean = total / last as f64;
                Color {
                    red: develop(mean.x),
                    green: develop(mean.y),
                    blue: develop(mean.z),
                }
            };
            store(&mut j.rgba, i, c);
        }
        1
    })
}
#[no_mangle]
pub extern "C" fn reference() -> u32 {
    edit(|j| {
        if !j.faces.is_empty() {
            return 0;
        }
        for (i, c) in crate::render(&j.scene).into_iter().enumerate() {
            store(&mut j.rgba, i, c)
        }
        1
    })
}
#[no_mangle]
pub extern "C" fn pixels() -> u32 {
    edit(|j| j.rgba.as_ptr() as usize as u32)
}
#[no_mangle]
pub extern "C" fn face(
    ax: i32,
    ay: i32,
    az: i32,
    bx: i32,
    by: i32,
    bz: i32,
    cx: i32,
    cy: i32,
    cz: i32,
    nx: i32,
    ny: i32,
    nz: i32,
    mx: i32,
    my: i32,
    mz: i32,
    lx: i32,
    ly: i32,
    lz: i32,
    c: u32,
) -> u32 {
    use crate::{accel::Face, numbers::point};
    if [
        ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, mx, my, mz, lx, ly, lz,
    ]
    .iter()
    .any(|i| i16::try_from(*i).is_err())
    {
        return 0;
    }
    let p = point(pt(ax, ay, az));
    let u = point(pt(bx, by, bz)) - p;
    let v = point(pt(cx, cy, cz)) - p;
    let n = [
        point(pt(nx, ny, nz)),
        point(pt(mx, my, mz)),
        point(pt(lx, ly, lz)),
    ];
    if n.iter().any(|v| v.dot(*v) < 0.25) {
        return 0;
    }
    let low = pt(ax.min(bx).min(cx), ay.min(by).min(cy), az.min(bz).min(cz));
    let high = pt(ax.max(bx).max(cx), ay.max(by).max(cy), az.max(bz).max(cz));
    edit(|j| {
        if j.scene.things.len() >= 16384 {
            return 0;
        }
        j.tree = None;
        j.faces.resize(j.scene.things.len(), None);
        j.faces.push(Some(Face { p, u, v, n }));
        j.scene.things.push(Thing {
            shape: Shape::Block { low, high },
            color: col(c),
            gloss: 0,
            glow: col(0),
        });
        1
    })
}
