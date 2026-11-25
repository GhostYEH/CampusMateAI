//! Host-side oracle for cross-language parity tests.
//!
//! Usage:
//!   behavior-oracle nchw <rgba.raw> <width> <height> <left> <top> <right> <bottom> <out.f32>
//!   behavior-oracle chw  <rgba.raw> <width> <height> <out.f32>

use std::env;
use std::fs;
use std::process::ExitCode;
use std::time::Instant;

use behavior_preprocess::{Box, FRAME_SIZE};

fn bench(args: &[String]) -> ExitCode {
    let width: usize = args[2].parse().expect("width");
    let height: usize = args[3].parse().expect("height");
    let iterations: usize = args[4].parse().expect("iterations");
    let mut pixels = vec![0_u8; width * height * 4];
    for y in 0..height {
        for x in 0..width {
            let offset = (y * width + x) * 4;
            pixels[offset] = (x % 256) as u8;
            pixels[offset + 1] = (y % 256) as u8;
            pixels[offset + 2] = ((x + y) % 256) as u8;
            pixels[offset + 3] = 255;
        }
    }
    let roi = Box {
        left: 1.5,
        top: 2.25,
        right: width as f64 - 1.5,
        bottom: height as f64 - 1.25,
    };
    let started = Instant::now();
    for _ in 0..iterations {
        assert!(behavior_preprocess::to_nchw(&pixels, width, height, roi).is_some());
    }
    let nchw_ms = started.elapsed().as_secs_f64() * 1000.0 / iterations as f64;
    let started = Instant::now();
    for _ in 0..iterations {
        assert_eq!(
            behavior_preprocess::to_chw(&pixels, width, height).map(|values| values.len()),
            Some(FRAME_SIZE)
        );
    }
    let chw_ms = started.elapsed().as_secs_f64() * 1000.0 / iterations as f64;
    println!("behavior {width}x{height}: nchw={nchw_ms:.3} ms chw={chw_ms:.3} ms");
    ExitCode::SUCCESS
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();
    if args.len() >= 2 && args[1] == "bench" {
        return bench(&args);
    }
    if args.len() < 2 {
        eprintln!("usage: behavior-oracle nchw|chw ...");
        return ExitCode::FAILURE;
    }
    let result = if args[1] == "nchw" {
        let width: usize = args[3].parse().expect("width");
        let height: usize = args[4].parse().expect("height");
        let pixels = fs::read(&args[2]).expect("raw rgba");
        let roi = Box {
            left: args[5].parse().expect("left"),
            top: args[6].parse().expect("top"),
            right: args[7].parse().expect("right"),
            bottom: args[8].parse().expect("bottom"),
        };
        behavior_preprocess::to_nchw(&pixels, width, height, roi).map(|values| (values, &args[9]))
    } else if args[1] == "chw" {
        let width: usize = args[3].parse().expect("width");
        let height: usize = args[4].parse().expect("height");
        let pixels = fs::read(&args[2]).expect("raw rgba");
        behavior_preprocess::to_chw(&pixels, width, height).map(|values| (values, &args[5]))
    } else {
        eprintln!("unknown mode: {}", args[1]);
        return ExitCode::FAILURE;
    };
    let Some((values, output)) = result else {
        eprintln!("invalid frame or box");
        return ExitCode::FAILURE;
    };
    assert_eq!(values.len(), FRAME_SIZE);
    let mut bytes = Vec::with_capacity(values.len() * 4);
    for value in values {
        bytes.extend_from_slice(&value.to_ne_bytes());
    }
    fs::write(output, bytes).expect("write tensor");
    ExitCode::SUCCESS
}
