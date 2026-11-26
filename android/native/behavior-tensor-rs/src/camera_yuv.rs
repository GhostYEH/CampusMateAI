use jni::JNIEnv;
use jni::objects::{JByteBuffer, JIntArray, JObject, ReleaseMode};
use jni::sys::{JNI_FALSE, JNI_TRUE, jboolean};

type PlaneInput<'a> = (&'a [u8], usize, usize);

struct Plane<'a> {
    bytes: &'a [u8],
    row_stride: usize,
    pixel_stride: usize,
    row_width: usize,
}

impl<'a> Plane<'a> {
    fn new(
        (bytes, row_stride, pixel_stride): PlaneInput<'a>,
        width: usize,
        height: usize,
    ) -> Option<Self> {
        if row_stride == 0 || pixel_stride == 0 {
            return None;
        }
        let row_width = width
            .checked_sub(1)?
            .checked_mul(pixel_stride)?
            .checked_add(1)?;
        let end = height
            .checked_sub(1)?
            .checked_mul(row_stride)?
            .checked_add(row_width)?;
        (end <= bytes.len()).then_some(Self {
            bytes,
            row_stride,
            pixel_stride,
            row_width,
        })
    }

    fn row(&self, index: usize) -> impl Iterator<Item = u8> + '_ {
        let start = index * self.row_stride;
        self.bytes[start..start + self.row_width]
            .iter()
            .copied()
            .step_by(self.pixel_stride)
    }
}

pub(crate) struct Yuv420Frame<'a> {
    width: usize,
    pixel_count: usize,
    y: Plane<'a>,
    u: Plane<'a>,
    v: Plane<'a>,
}

impl<'a> Yuv420Frame<'a> {
    pub(crate) fn new(width: usize, height: usize, [y, u, v]: [PlaneInput<'a>; 3]) -> Option<Self> {
        let chroma_width = width.div_ceil(2);
        let chroma_height = height.div_ceil(2);
        Some(Self {
            width,
            pixel_count: width.checked_mul(height)?,
            y: Plane::new(y, width, height)?,
            u: Plane::new(u, chroma_width, chroma_height)?,
            v: Plane::new(v, chroma_width, chroma_height)?,
        })
    }

    pub(crate) fn write(&self, output: &mut [i32]) -> bool {
        if output.len() != self.pixel_count {
            return false;
        }
        for (index, row) in output.chunks_exact_mut(self.width).enumerate() {
            let mut luma = self.y.row(index);
            let chroma = self.u.row(index / 2).zip(self.v.row(index / 2));
            for (pair, (u, v)) in row.chunks_mut(2).zip(chroma) {
                let d = i32::from(u) - 128;
                let e = i32::from(v) - 128;
                let red_offset = 409 * e + 128;
                let green_offset = -100 * d - 208 * e + 128;
                let blue_offset = 516 * d + 128;
                for (pixel, y) in pair.iter_mut().zip(luma.by_ref()) {
                    let c = 298 * (i32::from(y) - 16).max(0);
                    let red = ((c + red_offset) >> 8).clamp(0, 255);
                    let green = ((c + green_offset) >> 8).clamp(0, 255);
                    let blue = ((c + blue_offset) >> 8).clamp(0, 255);
                    *pixel = 0xff00_0000_u32 as i32 | (red << 16) | (green << 8) | blue;
                }
            }
        }
        true
    }
}

fn direct_plane<'a>(
    env: &JNIEnv<'_>,
    buffer: &'a JByteBuffer<'_>,
    row: i32,
    pixel: i32,
) -> Option<PlaneInput<'a>> {
    let row = usize::try_from(row).ok()?;
    let pixel = usize::try_from(pixel).ok()?;
    let address = env.get_direct_buffer_address(buffer).ok()?;
    let len = env.get_direct_buffer_capacity(buffer).ok()?;
    if len > isize::MAX as usize {
        return None;
    }
    // SAFETY: Kotlin passes slices of the live ImageProxy planes. It owns the frame
    // until the synchronous call returns. The planes may overlap and are read only.
    let bytes = unsafe { std::slice::from_raw_parts(address, len) };
    Some((bytes, row, pixel))
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_example_campusai_data_behavior_BehaviorRustTensor_writeYuv420ToArgb(
    mut env: JNIEnv<'_>,
    _receiver: JObject<'_>,
    width: i32,
    height: i32,
    y: JByteBuffer<'_>,
    y_row: i32,
    y_pixel: i32,
    u: JByteBuffer<'_>,
    u_row: i32,
    u_pixel: i32,
    v: JByteBuffer<'_>,
    v_row: i32,
    v_pixel: i32,
    output: JIntArray<'_>,
) -> jboolean {
    let (Ok(width), Ok(height), Some(y), Some(u), Some(v)) = (
        usize::try_from(width),
        usize::try_from(height),
        direct_plane(&env, &y, y_row, y_pixel),
        direct_plane(&env, &u, u_row, u_pixel),
        direct_plane(&env, &v, v_row, v_pixel),
    ) else {
        return JNI_FALSE;
    };
    let Some(frame) = Yuv420Frame::new(width, height, [y, u, v]) else {
        return JNI_FALSE;
    };
    // SAFETY: the Kotlin analyzer owns the thread-local output array exclusively
    // for this call. The guard releases it and copies the pixels back if necessary.
    let Ok(mut pixels) = (unsafe { env.get_array_elements(&output, ReleaseMode::CopyBack) }) else {
        return JNI_FALSE;
    };
    if frame.write(&mut pixels) {
        JNI_TRUE
    } else {
        JNI_FALSE
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_an_odd_row_with_padded_planes() {
        let frame = Yuv420Frame::new(
            3,
            1,
            [
                (&[16, 0, 235, 0, 128], 6, 2),
                (&[128, 0, 255], 4, 2),
                (&[128, 0, 0], 4, 2),
            ],
        )
        .unwrap();
        let mut out = [0; 3];
        assert!(frame.write(&mut out));
        assert_eq!(
            out.map(|pixel| pixel as u32),
            [0xff00_0000, 0xffff_ffff, 0xff00_b9ff]
        );
    }

    #[test]
    fn rejects_missing_samples_and_leaves_wrong_sized_output_untouched() {
        let c = (&[128u8][..], 1, 1);
        assert!(Yuv420Frame::new(2, 2, [c, c, c]).is_none());
        let frame = Yuv420Frame::new(1, 1, [c, c, c]).unwrap();
        let mut out = [42; 2];
        assert!(!frame.write(&mut out));
        assert_eq!(out, [42; 2]);
    }
}
