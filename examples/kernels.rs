// SPDX-License-Identifier: Apache-2.0
//! Compile twice with the same flags and buffer layout. Only the math changes.
use std::cell::RefCell;

#[cfg(not(handwritten))]
#[allow(dead_code)]
#[path = "../build/dice.rs"]
mod dice;
#[cfg(not(handwritten))]
#[allow(dead_code)]
#[path = "../build/numbers.rs"]
mod numbers;
#[cfg(not(handwritten))]
#[allow(dead_code)]
#[path = "../build/optics.rs"]
mod optics;
#[cfg(not(handwritten))]
#[allow(dead_code)]
#[path = "../build/vector.rs"]
mod vector;

#[cfg(not(handwritten))]
mod math {
    use super::{dice, numbers, vector::Vec3};

    pub fn unit([x, y, z]: [f64; 3]) -> [f64; 3] {
        let v = Vec3 { x, y, z }.unit();
        [v.x, v.y, v.z]
    }

    pub fn mirror([x, y, z, a, b, c]: [f64; 6]) -> [f64; 3] {
        let v = Vec3 { x, y, z }.mirrored(Vec3 { x: a, y: b, z: c });
        [v.x, v.y, v.z]
    }

    pub fn develop(light: f64) -> u8 {
        numbers::develop(light)
    }

    pub fn samples(throw: u16, shifts: &[u16; 16]) -> [u16; 16] {
        dice::shifted(std::slice::from_ref(shifts), 0, throw)
    }
}

#[cfg(handwritten)]
#[path = "rust.rs"]
mod math;

const MAX: usize = 16_384;

struct Data {
    input: [f64; MAX * 6],
    vectors: [f64; MAX * 3],
    rgb: [u8; MAX * 3],
    seeds: [u16; MAX * 17],
    draws: [u16; MAX * 16],
    patterns: [[u16; 16]; 289],
}

// Fixed buffers have stable byte offsets. No allocation or growth in a timed call.
thread_local! {
    static DATA: RefCell<Data> = const { RefCell::new(Data {
        input: [0.; MAX*6], vectors:[0.;MAX*3], rgb:[0;MAX*3],
        seeds:[0;MAX*17], draws:[0;MAX*16], patterns:[[0;16];289],
    }) };
}

#[no_mangle]
pub extern "C" fn input(sampling: bool) -> usize {
    DATA.with_borrow(|d| {
        if sampling {
            d.seeds.as_ptr() as usize
        } else {
            d.input.as_ptr() as usize
        }
    })
}

#[no_mangle]
pub extern "C" fn output(kind: u32) -> usize {
    DATA.with_borrow(|d| match kind {
        1 => d.rgb.as_ptr() as usize,
        2 => d.draws.as_ptr() as usize,
        _ => d.vectors.as_ptr() as usize,
    })
}

#[no_mangle]
pub extern "C" fn unit(n: usize) {
    assert!(n <= MAX);
    DATA.with_borrow_mut(|d| {
        for (p, q) in d.input[..n * 3]
            .chunks_exact(3)
            .zip(d.vectors.chunks_exact_mut(3))
        {
            q.copy_from_slice(&math::unit(p.try_into().unwrap()));
        }
    });
}

#[no_mangle]
pub extern "C" fn mirror(n: usize) {
    assert!(n <= MAX);
    DATA.with_borrow_mut(|d| {
        for (p, q) in d.input[..n * 6]
            .chunks_exact(6)
            .zip(d.vectors.chunks_exact_mut(3))
        {
            q.copy_from_slice(&math::mirror(p.try_into().unwrap()));
        }
    });
}

#[no_mangle]
pub extern "C" fn develop(n: usize) {
    assert!(n <= MAX);
    DATA.with_borrow_mut(|d| {
        for (&v, q) in d.input[..n * 3].iter().zip(&mut d.rgb) {
            *q = math::develop(v);
        }
    });
}

#[no_mangle]
pub extern "C" fn samples(n: usize) {
    assert!(n <= MAX);
    DATA.with_borrow_mut(|d| {
        for (p, q) in d.seeds[..n * 17]
            .chunks_exact(17)
            .zip(d.draws.chunks_exact_mut(16))
        {
            q.copy_from_slice(&math::samples(p[0], p[1..].try_into().unwrap()));
        }
    });
}

// One independent 289 × 16 table per module, filled once from its own samples().
#[no_mangle]
pub extern "C" fn table() -> usize {
    DATA.with_borrow(|d| d.patterns.as_ptr() as usize)
}

#[no_mangle]
pub extern "C" fn cached(n: usize) {
    assert!(n <= MAX);
    DATA.with_borrow_mut(|d| {
        for (p, q) in d.seeds[..n * 17]
            .chunks_exact(17)
            .zip(d.draws.chunks_exact_mut(16))
        {
            let pattern = &d.patterns[p[0] as usize];
            for i in 0..16 {
                q[i] = pattern[i].wrapping_add(p[i + 1]);
            }
        }
    });
}
