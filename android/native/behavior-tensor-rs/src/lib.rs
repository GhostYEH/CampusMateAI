use jni::JNIEnv;
use jni::objects::{JByteBuffer, JDoubleArray, JIntArray, JObject, JObjectArray};
use jni::sys::{JNI_FALSE, JNI_TRUE, jboolean};

mod camera_yuv;
mod spatial;

const fn normalized_channel(mean: f32, std: f32) -> [f32; 256] {
    let mut channel = [0.0; 256];
    let mut i = 0;
    while i < channel.len() {
        channel[i] = (i as f32 / 255.0 - mean) / std;
        i += 1;
    }
    channel
}

const RED: [f32; 256] = normalized_channel(0.485, 0.229);
const GREEN: [f32; 256] = normalized_channel(0.456, 0.224);
const BLUE: [f32; 256] = normalized_channel(0.406, 0.225);

const fn raw_channel() -> [f32; 256] {
    let mut channel = [0.0; 256];
    let mut i = 0;
    while i < channel.len() {
        channel[i] = i as f32;
        i += 1;
    }
    channel
}

const RAW: [f32; 256] = raw_channel();

fn write_tensor(pixels: &[i32], output: &mut [f32], frame_size: usize, normalize: bool) {
    let [red_values, green_values, blue_values] = if normalize {
        [&RED, &GREEN, &BLUE]
    } else {
        [&RAW; 3]
    };
    for (pixels, frame) in pixels
        .chunks_exact(frame_size)
        .zip(output.chunks_exact_mut(3 * frame_size))
    {
        let (red, rest) = frame.split_at_mut(frame_size);
        let (green, blue) = rest.split_at_mut(frame_size);
        for (i, pixel) in pixels.iter().enumerate() {
            red[i] = red_values[((pixel >> 16) & 255) as usize];
            green[i] = green_values[((pixel >> 8) & 255) as usize];
            blue[i] = blue_values[(pixel & 255) as usize];
        }
    }
}

pub(crate) fn write_raw_frames(
    output: &mut [f32],
    frame_count: usize,
    mut read_frame: impl FnMut(usize, &mut [i32]) -> bool,
) -> bool {
    let Some(channels) = frame_count.checked_mul(3).filter(|&n| n > 0) else {
        return false;
    };
    if output.is_empty() || !output.len().is_multiple_of(channels) {
        return false;
    }
    let pixels = output.len() / channels;
    let mut scratch = vec![0; pixels];
    for (index, frame) in output.chunks_exact_mut(3 * pixels).enumerate() {
        if !read_frame(index, &mut scratch) {
            return false;
        }
        write_tensor(&scratch, frame, pixels, false);
    }
    true
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_example_campusai_data_behavior_BehaviorRustTensor_writeArgbFrameArraysToChw(
    mut env: JNIEnv<'_>,
    _receiver: JObject<'_>,
    frames: JObjectArray<'_>,
    output: JByteBuffer<'_>,
) -> jboolean {
    let (Ok(frame_count), Ok(address), Ok(capacity)) = (
        env.get_array_length(&frames),
        env.get_direct_buffer_address(&output),
        env.get_direct_buffer_capacity(&output),
    ) else {
        return JNI_FALSE;
    };
    if capacity > isize::MAX as usize
        || !capacity.is_multiple_of(size_of::<f32>())
        || !address.cast::<f32>().is_aligned()
    {
        return JNI_FALSE;
    }
    // SAFETY: the synchronized model engine exclusively owns this aligned direct buffer.
    let tensor = unsafe {
        std::slice::from_raw_parts_mut(address.cast::<f32>(), capacity / size_of::<f32>())
    };
    let result = write_raw_frames(tensor, frame_count as usize, |index, scratch| {
        let Ok(frame) = env.get_object_array_element(&frames, index as i32) else {
            return false;
        };
        let frame = JIntArray::from(frame);
        env.get_array_length(&frame)
            .is_ok_and(|n| n as usize == scratch.len())
            && env.get_int_array_region(&frame, 0, scratch).is_ok()
    });
    if result { JNI_TRUE } else { JNI_FALSE }
}

fn write_expression(
    pixels: &[i32],
    output: &mut [f32],
    mean: &[f64],
    std: &[f64],
    grayscale: bool,
) {
    let mut table = [[0.0; 256]; 3];
    for (channel, values) in table.iter_mut().take(mean.len()).enumerate() {
        for (value, normalized) in values.iter_mut().enumerate() {
            *normalized = (((value as f64 / 255.0) - mean[channel]) / std[channel]) as f32;
        }
    }
    for (&pixel, result) in pixels.iter().zip(output.chunks_exact_mut(mean.len())) {
        let rgb = [
            ((pixel >> 16) & 255) as usize,
            ((pixel >> 8) & 255) as usize,
            (pixel & 255) as usize,
        ];
        let values = if grayscale || mean.len() == 1 {
            let gray =
                (0.299 * rgb[0] as f64 + 0.587 * rgb[1] as f64 + 0.114 * rgb[2] as f64) as usize;
            [gray.min(255); 3]
        } else {
            rgb
        };
        for (channel, value) in result.iter_mut().enumerate() {
            *value = table[channel][values[channel]];
        }
    }
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_example_campusai_data_behavior_BehaviorRustTensor_writeArgbFramesToChw(
    env: JNIEnv<'_>,
    _receiver: JObject<'_>,
    pixels: JIntArray<'_>,
    output: JByteBuffer<'_>,
    frame_count: i32,
    normalize: jboolean,
) -> jboolean {
    let Ok(pixel_count) = env.get_array_length(&pixels) else {
        return JNI_FALSE;
    };
    let pixel_count = pixel_count as usize;
    if frame_count <= 0 || pixel_count == 0 || !pixel_count.is_multiple_of(frame_count as usize) {
        return JNI_FALSE;
    }
    let frame_size = pixel_count / frame_count as usize;
    with_pixel_tensor(&env, &pixels, &output, pixel_count, 3, |input, tensor| {
        write_tensor(input, tensor, frame_size, normalize == JNI_TRUE);
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_example_campusai_data_behavior_BehaviorRustTensor_writeArgbToNhwc(
    env: JNIEnv<'_>,
    _receiver: JObject<'_>,
    pixels: JIntArray<'_>,
    output: JByteBuffer<'_>,
    mean: JDoubleArray<'_>,
    std: JDoubleArray<'_>,
    grayscale: jboolean,
) -> jboolean {
    let (Ok(pixel_count), Ok(channels), Ok(std_count)) = (
        env.get_array_length(&pixels),
        env.get_array_length(&mean),
        env.get_array_length(&std),
    ) else {
        return JNI_FALSE;
    };
    if !matches!(channels, 1 | 3) || std_count != channels {
        return JNI_FALSE;
    }
    let channels = channels as usize;
    let mut means = [0.0; 3];
    let mut deviations = [0.0; 3];
    let means = &mut means[..channels];
    let deviations = &mut deviations[..channels];
    if env.get_double_array_region(&mean, 0, means).is_err()
        || env.get_double_array_region(&std, 0, deviations).is_err()
        || deviations
            .iter()
            .any(|value| value.is_nan() || *value <= 0.0)
    {
        return JNI_FALSE;
    }
    with_pixel_tensor(
        &env,
        &pixels,
        &output,
        pixel_count as usize,
        channels,
        |input, tensor| write_expression(input, tensor, means, deviations, grayscale == JNI_TRUE),
    )
}

fn with_pixel_tensor(
    env: &JNIEnv<'_>,
    pixels: &JIntArray<'_>,
    output: &JByteBuffer<'_>,
    pixel_count: usize,
    channels: usize,
    write: impl FnOnce(&[i32], &mut [f32]),
) -> jboolean {
    let Some(float_count) = pixel_count.checked_mul(channels) else {
        return JNI_FALSE;
    };
    let Some(required_bytes) = float_count.checked_mul(size_of::<f32>()) else {
        return JNI_FALSE;
    };
    let (Ok(address), Ok(capacity)) = (
        env.get_direct_buffer_address(output),
        env.get_direct_buffer_capacity(output),
    ) else {
        return JNI_FALSE;
    };
    if capacity != required_bytes
        || capacity > isize::MAX as usize
        || !address.cast::<f32>().is_aligned()
    {
        return JNI_FALSE;
    }

    let mut input = vec![0; pixel_count];
    if env.get_int_array_region(pixels, 0, &mut input).is_err() {
        return JNI_FALSE;
    }
    // SAFETY: the Kotlin model runners own the direct ByteBuffer and call synchronously
    // with exclusive write access. Its capacity and alignment were checked above.
    let tensor = unsafe { std::slice::from_raw_parts_mut(address.cast::<f32>(), float_count) };
    write(&input, tensor);
    JNI_TRUE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_rgb_planes_in_order_and_ignores_alpha() {
        let mut output = [0.0; 6];
        write_tensor(&[0x0012_3456, 0xff12_3456_u32 as i32], &mut output, 2, true);
        for (channel, (value, mean, std)) in [
            (0x12, 0.485, 0.229),
            (0x34, 0.456, 0.224),
            (0x56, 0.406, 0.225),
        ]
        .into_iter()
        .enumerate()
        {
            let expected = (value as f32 / 255.0 - mean) / std;
            assert_eq!(output[2 * channel..2 * channel + 2], [expected; 2]);
        }
    }

    #[test]
    fn packs_each_raw_tsm_frame_before_the_next() {
        let mut output = [0.0; 12];
        write_tensor(
            &[0x010203, 0x040506, 0x070809, 0x0a0b0c],
            &mut output,
            2,
            false,
        );
        assert_eq!(output, [1., 4., 2., 5., 3., 6., 7., 10., 8., 11., 9., 12.]);
    }
}
