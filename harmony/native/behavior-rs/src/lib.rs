//! Pure Rust core for the HarmonyOS behavior image preprocessors.
//!
//! The ArkTS implementation is kept as the fallback. This crate exposes a small
//! C ABI so a N-API shim can call it without copying per pixel: one call covers
//! the whole RGBA frame and writes the complete Float32 tensor.

use std::ffi::c_char;
use std::ptr;
use std::slice;

pub const SIZE: usize = 224;
pub const PLANE: usize = SIZE * SIZE;
pub const FRAME_SIZE: usize = 3 * PLANE;

const MEAN: [f64; 3] = [0.485, 0.456, 0.406];
const STD: [f64; 3] = [0.229, 0.224, 0.225];

#[derive(Clone, Copy, Debug)]
pub struct Box {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}

fn expanded_box(input: Box, width: usize, height: usize) -> Option<Box> {
    let raw_width = input.right - input.left;
    let raw_height = input.bottom - input.top;
    if raw_width < 2.0 || raw_height < 2.0 {
        return None;
    }
    let extra_x = raw_width * 0.10;
    let extra_y = raw_height * 0.10;
    let expanded = Box {
        left: (input.left - extra_x).max(0.0),
        top: (input.top - extra_y).max(0.0),
        right: (input.right + extra_x).min(width as f64),
        bottom: (input.bottom + extra_y).min(height as f64),
    };
    if expanded.right - expanded.left >= 2.0 && expanded.bottom - expanded.top >= 2.0 {
        Some(expanded)
    } else {
        None
    }
}

fn validate(pixels: &[u8], width: usize, height: usize) -> bool {
    width > 0 && height > 0 && pixels.len() >= width.saturating_mul(height).saturating_mul(4)
}

/// Bilinear RGBA crop into a normalized NCHW tensor for the V3.4 model.
pub fn to_nchw(pixels: &[u8], width: usize, height: usize, person_box: Box) -> Option<Vec<f32>> {
    if !validate(pixels, width, height) {
        return None;
    }
    let roi = expanded_box(person_box, width, height)?;
    let roi_width = roi.right - roi.left;
    let roi_height = roi.bottom - roi.top;
    let mut output = vec![0.0_f32; FRAME_SIZE];
    for y in 0..SIZE {
        let source_y = (roi.top + (y as f64 + 0.5) * roi_height / SIZE as f64 - 0.5)
            .clamp(0.0, height as f64 - 1.0);
        let y0 = source_y.floor() as usize;
        let y1 = (y0 + 1).min(height - 1);
        let y_weight = source_y - y0 as f64;
        for x in 0..SIZE {
            let source_x = (roi.left + (x as f64 + 0.5) * roi_width / SIZE as f64 - 0.5)
                .clamp(0.0, width as f64 - 1.0);
            let x0 = source_x.floor() as usize;
            let x1 = (x0 + 1).min(width - 1);
            let x_weight = source_x - x0 as f64;
            let top_left = (y0 * width + x0) * 4;
            let top_right = (y0 * width + x1) * 4;
            let bottom_left = (y1 * width + x0) * 4;
            let bottom_right = (y1 * width + x1) * 4;
            let target = y * SIZE + x;
            for channel in 0..3 {
                let top = pixels[top_left + channel] as f64 * (1.0 - x_weight)
                    + pixels[top_right + channel] as f64 * x_weight;
                let bottom = pixels[bottom_left + channel] as f64 * (1.0 - x_weight)
                    + pixels[bottom_right + channel] as f64 * x_weight;
                let pixel = top * (1.0 - y_weight) + bottom * y_weight;
                output[channel * PLANE + target] =
                    ((pixel / 255.0 - MEAN[channel]) / STD[channel]) as f32;
            }
        }
    }
    Some(output)
}

/// Bilinear full-frame resize into an unnormalized CHW tensor for TSM.
pub fn to_chw(pixels: &[u8], width: usize, height: usize) -> Option<Vec<f32>> {
    if !validate(pixels, width, height) {
        return None;
    }
    let mut output = vec![0.0_f32; FRAME_SIZE];
    for y in 0..SIZE {
        let source_y =
            ((y as f64 + 0.5) * height as f64 / SIZE as f64 - 0.5).clamp(0.0, height as f64 - 1.0);
        let y0 = source_y.floor() as usize;
        let y1 = (y0 + 1).min(height - 1);
        let y_weight = source_y - y0 as f64;
        for x in 0..SIZE {
            let source_x = ((x as f64 + 0.5) * width as f64 / SIZE as f64 - 0.5)
                .clamp(0.0, width as f64 - 1.0);
            let x0 = source_x.floor() as usize;
            let x1 = (x0 + 1).min(width - 1);
            let x_weight = source_x - x0 as f64;
            let top_left = (y0 * width + x0) * 4;
            let top_right = (y0 * width + x1) * 4;
            let bottom_left = (y1 * width + x0) * 4;
            let bottom_right = (y1 * width + x1) * 4;
            let target = y * SIZE + x;
            for channel in 0..3 {
                let top = pixels[top_left + channel] as f64 * (1.0 - x_weight)
                    + pixels[top_right + channel] as f64 * x_weight;
                let bottom = pixels[bottom_left + channel] as f64 * (1.0 - x_weight)
                    + pixels[bottom_right + channel] as f64 * x_weight;
                output[channel * PLANE + target] =
                    (top * (1.0 - y_weight) + bottom * y_weight) as f32;
            }
        }
    }
    Some(output)
}

unsafe fn write_output(values: Option<Vec<f32>>, output: *mut f32) -> i32 {
    let Some(values) = values else {
        return 0;
    };
    if output.is_null() {
        return 0;
    }
    ptr::copy_nonoverlapping(values.as_ptr(), output, values.len());
    1
}

/// C ABI used by the Harmony N-API shim. Returns 1 on success, 0 on invalid input.
///
/// # Safety
/// `pixels` must point to `pixel_len` readable bytes and `output` must point to
/// `FRAME_SIZE` writable `f32` values.
#[no_mangle]
pub unsafe extern "C" fn behavior_to_nchw(
    pixels: *const u8,
    pixel_len: usize,
    width: i32,
    height: i32,
    left: f64,
    top: f64,
    right: f64,
    bottom: f64,
    output: *mut f32,
) -> i32 {
    if pixels.is_null() || width <= 0 || height <= 0 {
        return 0;
    }
    let data = unsafe { slice::from_raw_parts(pixels, pixel_len) };
    unsafe {
        write_output(
            to_nchw(
                data,
                width as usize,
                height as usize,
                Box {
                    left,
                    top,
                    right,
                    bottom,
                },
            ),
            output,
        )
    }
}

/// # Safety
/// `pixels` must point to `pixel_len` readable bytes and `output` must point to
/// `FRAME_SIZE` writable `f32` values.
#[no_mangle]
pub unsafe extern "C" fn behavior_to_chw(
    pixels: *const u8,
    pixel_len: usize,
    width: i32,
    height: i32,
    output: *mut f32,
) -> i32 {
    if pixels.is_null() || width <= 0 || height <= 0 {
        return 0;
    }
    let data = unsafe { slice::from_raw_parts(pixels, pixel_len) };
    unsafe { write_output(to_chw(data, width as usize, height as usize), output) }
}

/// Marker used by the build script/README to keep the ABI library name explicit.
#[no_mangle]
pub extern "C" fn behavior_preprocess_version() -> *const c_char {
    c"campusmate-behavior-preprocess/1".as_ptr()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn solid(width: usize, height: usize, rgba: [u8; 4]) -> Vec<u8> {
        rgba.iter()
            .copied()
            .cycle()
            .take(width * height * 4)
            .collect()
    }

    #[test]
    fn solid_red_matches_the_imagenet_normalization() {
        let pixels = solid(32, 24, [255, 0, 0, 255]);
        let output = to_nchw(
            &pixels,
            32,
            24,
            Box {
                left: 4.0,
                top: 4.0,
                right: 28.0,
                bottom: 20.0,
            },
        )
        .expect("valid frame");
        let red = ((1.0 - MEAN[0]) / STD[0]) as f32;
        let green = ((0.0 - MEAN[1]) / STD[1]) as f32;
        let blue = ((0.0 - MEAN[2]) / STD[2]) as f32;
        assert!(output[..PLANE]
            .iter()
            .all(|value| (*value - red).abs() < 1e-6));
        assert!(output[PLANE..2 * PLANE]
            .iter()
            .all(|value| (*value - green).abs() < 1e-6));
        assert!(output[2 * PLANE..]
            .iter()
            .all(|value| (*value - blue).abs() < 1e-6));
    }

    #[test]
    fn full_frame_solid_white_is_unnormalized_255() {
        let pixels = solid(10, 7, [255, 255, 255, 255]);
        let output = to_chw(&pixels, 10, 7).expect("valid frame");
        assert!(output.iter().all(|value| (*value - 255.0).abs() < 1e-6));
    }

    #[test]
    fn invalid_frames_and_boxes_return_none() {
        assert!(to_chw(&[], 0, 0).is_none());
        assert!(to_chw(&[0; 8], 2, 0).is_none());
        let pixels = solid(4, 4, [0, 0, 0, 255]);
        assert!(to_nchw(
            &pixels,
            4,
            4,
            Box {
                left: 1.0,
                top: 1.0,
                right: 2.0,
                bottom: 3.0,
            }
        )
        .is_none());
        assert!(to_nchw(
            &pixels[..30],
            4,
            4,
            Box {
                left: 0.0,
                top: 0.0,
                right: 3.0,
                bottom: 3.0,
            }
        )
        .is_none());
    }

    #[test]
    fn c_abi_writes_the_whole_tensor() {
        let pixels = solid(8, 8, [10, 20, 30, 255]);
        let mut output = vec![-1.0_f32; FRAME_SIZE];
        assert_eq!(
            unsafe { behavior_to_chw(pixels.as_ptr(), pixels.len(), 8, 8, output.as_mut_ptr()) },
            1
        );
        assert!(output.iter().all(|value| *value >= 0.0 && *value <= 255.0));
        assert_eq!(
            unsafe {
                behavior_to_nchw(
                    pixels.as_ptr(),
                    pixels.len(),
                    8,
                    8,
                    1.0,
                    1.0,
                    7.0,
                    7.0,
                    output.as_mut_ptr(),
                )
            },
            1
        );
    }
}
