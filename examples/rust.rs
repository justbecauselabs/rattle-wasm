// SPDX-License-Identifier: Apache-2.0
//! Handwritten scalar Rust baseline. Independent of the translated modules.
pub fn unit([x, y, z]: [f64; 3]) -> [f64; 3] {
    let length = (x * x + y * y + z * z).sqrt();
    [x / length, y / length, z / length]
}

pub fn mirror([x, y, z, a, b, c]: [f64; 6]) -> [f64; 3] {
    let scale = 2. * (x * a + y * b + z * c);
    [x - a * scale, y - b * scale, z - c * scale]
}

pub fn develop(v: f64) -> u8 {
    let compressed = v / (v + 0.03125);
    (compressed * 255. + 0.5) as u8
}

pub fn samples(throw: u16, shifts: &[u16; 16]) -> [u16; 16] {
    let row = throw as u32 / 17;
    let column = throw as u32 % 17;
    std::array::from_fn(|i| {
        let cell = (row * i as u32 + column) % 17;
        ((cell * 17 + row) * 227 + shifts[i] as u32) as u16
    })
}
