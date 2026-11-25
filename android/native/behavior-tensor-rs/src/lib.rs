use jni::JNIEnv;
use jni::objects::{JByteBuffer, JIntArray, JObject};
use jni::sys::{JNI_FALSE, JNI_TRUE, jboolean};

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

fn write_tensor(pixels: &[i32], output: &mut [f32]) {
    let (red, rest) = output.split_at_mut(pixels.len());
    let (green, blue) = rest.split_at_mut(pixels.len());
    for (i, pixel) in pixels.iter().enumerate() {
        red[i] = RED[((pixel >> 16) & 255) as usize];
        green[i] = GREEN[((pixel >> 8) & 255) as usize];
        blue[i] = BLUE[(pixel & 255) as usize];
    }
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_example_campusai_data_behavior_BehaviorRustTensor_writeArgbToChw(
    env: JNIEnv<'_>,
    _receiver: JObject<'_>,
    pixels: JIntArray<'_>,
    output: JByteBuffer<'_>,
) -> jboolean {
    let Ok(pixel_count) = env.get_array_length(&pixels) else {
        return JNI_FALSE;
    };
    let pixel_count = pixel_count as usize;
    let Some(float_count) = pixel_count.checked_mul(3) else {
        return JNI_FALSE;
    };
    let Some(required_bytes) = float_count.checked_mul(size_of::<f32>()) else {
        return JNI_FALSE;
    };
    let (Ok(address), Ok(capacity)) = (
        env.get_direct_buffer_address(&output),
        env.get_direct_buffer_capacity(&output),
    ) else {
        return JNI_FALSE;
    };
    if capacity != required_bytes || !address.cast::<f32>().is_aligned() {
        return JNI_FALSE;
    }

    let mut input = vec![0; pixel_count];
    if env.get_int_array_region(&pixels, 0, &mut input).is_err() {
        return JNI_FALSE;
    }
    // SAFETY: the direct ByteBuffer is owned by BehaviorTensorInput, which calls us
    // synchronously with exclusive write access. Its capacity and alignment were checked above.
    let tensor = unsafe { std::slice::from_raw_parts_mut(address.cast::<f32>(), float_count) };
    write_tensor(&input, tensor);
    JNI_TRUE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_rgb_planes_in_order_and_ignores_alpha() {
        let mut output = [0.0; 6];
        write_tensor(&[0x0012_3456, 0xff12_3456_u32 as i32], &mut output);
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
}
