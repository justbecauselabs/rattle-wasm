// New browser experiment. A scalar bounding-volume hierarchy, independent of the x86 backend.
use crate::{
    numbers::fixed,
    optics::{Scene, Shape, Thing},
    ray::{Hit, Ray},
    EPSILON,
};

#[derive(Clone, Copy)]
struct Bounds {
    lo: [f64; 3],
    hi: [f64; 3],
}
impl Bounds {
    fn of(t: &Thing) -> Self {
        let (mut lo, mut hi) = match t.shape {
            Shape::Ball {
                center: c,
                radius: r,
            } => {
                let o = [fixed(c.x), fixed(c.y), fixed(c.z)];
                (o.map(|x| x - fixed(r)), o.map(|x| x + fixed(r)))
            }
            Shape::Block { low: l, high: h } => (
                [fixed(l.x), fixed(l.y), fixed(l.z)],
                [fixed(h.x), fixed(h.y), fixed(h.z)],
            ),
        };
        for j in 0..3 {
            lo[j] -= 2.0 * EPSILON;
            hi[j] += 2.0 * EPSILON;
        }
        Self { lo, hi }
    }
    fn covers(&self, org: &[f64; 3], inv: &[f64; 3], last: f64) -> bool {
        let mut near = 0.0f64;
        let mut far = last.max(0.0);
        for j in 0..3 {
            if inv[j].is_infinite() {
                if org[j] < self.lo[j] || org[j] > self.hi[j] {
                    return false;
                }
                continue;
            }
            let a = (self.lo[j] - org[j]) * inv[j];
            let b = (self.hi[j] - org[j]) * inv[j];
            near = near.max(a.min(b));
            far = far.min(a.max(b));
        }
        near <= far
    }
}
struct Node {
    bounds: Bounds,
    skip: usize,
    start: usize,
    end: usize,
}
pub(crate) struct Index {
    nodes: Vec<Node>,
    ids: Vec<usize>,
    faces: Vec<Option<Face>>,
}
impl Index {
    pub(crate) fn new(scene: &Scene, faces: &[Option<Face>], fast: bool) -> Self {
        let bounds: Vec<_> = scene.things.iter().map(Bounds::of).collect();
        let mut tree = Self {
            faces: faces.to_vec(),
            nodes: Vec::new(),
            ids: (0..bounds.len()).collect(),
        };
        if !bounds.is_empty() {
            tree.build(&bounds, 0, bounds.len(), fast);
        }
        tree
    }
    fn build(&mut self, b: &[Bounds], i: usize, j: usize, fast: bool) {
        let mut bounds = b[self.ids[i]];
        for id in &self.ids[i + 1..j] {
            for k in 0..3 {
                bounds.lo[k] = bounds.lo[k].min(b[*id].lo[k]);
                bounds.hi[k] = bounds.hi[k].max(b[*id].hi[k]);
            }
        }
        let idx = self.nodes.len();
        self.nodes.push(Node {
            bounds,
            start: i,
            end: j,
            skip: 0,
        });
        if fast && j - i > 4 {
            let mut axis = 0;
            for k in 1..3 {
                if bounds.hi[k] - bounds.lo[k] > bounds.hi[axis] - bounds.lo[axis] {
                    axis = k;
                }
            }
            let mid = (i + j) / 2;
            let key = |id: usize| b[id].lo[axis] + b[id].hi[axis];
            self.ids[i..j]
                .select_nth_unstable_by(mid - i, |a, b| key(*a).total_cmp(&key(*b)).then(a.cmp(b)));
            self.nodes[idx].end = i;
            self.build(b, i, mid, true);
            self.build(b, mid, j, true);
        }
        self.nodes[idx].skip = self.nodes.len();
    }
    #[inline]
    pub(crate) fn first(&self, scene: &Scene, r: Ray) -> Option<(Thing, Hit)> {
        let org = [r.from.x, r.from.y, r.from.z];
        let inv = [1.0 / r.toward.x, 1.0 / r.toward.y, 1.0 / r.toward.z];
        let mut out = None;
        let mut best = f64::INFINITY;
        let mut best_id = usize::MAX;
        let mut i = 0;
        while i < self.nodes.len() {
            let n = &self.nodes[i];
            if !n.bounds.covers(&org, &inv, best) {
                i = n.skip;
                continue;
            }
            for &id in &self.ids[n.start..n.end] {
                let item = scene.things[id];
                if let Some(hit) = match self.faces.get(id) {
                    Some(Some(face)) => face.hit(r),
                    _ => r.hit(item.shape),
                } {
                    if hit.t < best || (hit.t == best && id < best_id) {
                        out = Some((item, hit));
                        best = hit.t;
                        best_id = id;
                    }
                }
            }
            i += 1;
        }
        out
    }
}

// Optional mesh extension. The original Rattle solids do not include triangle meshes.
use crate::vector::Vec3;
#[derive(Clone, Copy)]
pub(crate) struct Face {
    pub p: Vec3,
    pub u: Vec3,
    pub v: Vec3,
    pub n: [Vec3; 3],
}
fn cross(a: Vec3, b: Vec3) -> Vec3 {
    Vec3 {
        x: a.y * b.z - a.z * b.y,
        y: a.z * b.x - a.x * b.z,
        z: a.x * b.y - a.y * b.x,
    }
}
impl Face {
    #[inline]
    fn hit(&self, r: Ray) -> Option<Hit> {
        let h = cross(r.toward, self.v);
        let det = self.u.dot(h);
        if det.abs() < 1.0e-15 {
            return None;
        }
        let b = r.from - self.p;
        let inv = det.recip();
        let u = b.dot(h) * inv;
        if !(-1.0e-11..=1.00000000001).contains(&u) {
            return None;
        }
        let k = cross(b, self.u);
        let v = r.toward.dot(k) * inv;
        if v < -1.0e-11 || u + v > 1.00000000001 {
            return None;
        }
        let t = self.v.dot(k) * inv;
        if t < 1.0e-8 {
            return None;
        }
        let mut normal = (self.n[0] * (1.0 - u - v) + self.n[1] * u + self.n[2] * v).unit();
        if normal.dot(r.toward) > 0.0 {
            normal = normal * (-1.0)
        }
        let mut offset = cross(self.u, self.v).unit();
        if offset.dot(r.toward) > 0.0 {
            offset = offset * (-1.0)
        }
        Some(Hit {
            t,
            normal,
            point: r.from + r.toward * t + offset * 1.0e-7,
        })
    }
}
