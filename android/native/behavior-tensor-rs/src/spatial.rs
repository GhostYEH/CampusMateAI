use jni::JNIEnv;
use jni::objects::{JByteBuffer, JObject};
use jni::sys::{JNI_FALSE, JNI_TRUE, jboolean};

const FACE_WORDS: usize = 5;

fn difference(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn cross([x, y, z]: [f32; 3], [a, b, c]: [f32; 3]) -> [f32; 3] {
    [y * c - z * b, z * a - x * c, x * b - y * a]
}

fn dot([x, y, z]: [f32; 3], [a, b, c]: [f32; 3]) -> f32 {
    x * a + y * b + z * c
}

/// Input coordinates are in view space. Each quad carries four indices and an opaque backface-cull flag.
/// The output is visible count, screen coordinates in vertex order, then (quad index, lighting) in draw order.
pub(crate) fn project_faces(
    vertices: &[[f32; 3]],
    faces: &[[i32; FACE_WORDS]],
    [center_x, center_y, scale]: [f32; 3],
    output: &mut [f32],
) -> bool {
    if output.len() != 1 + 2 * (vertices.len() + faces.len()) {
        return false;
    }
    let (screen, visible) = output[1..].split_at_mut(vertices.len() * 2);
    for (&[x, y, z], point) in vertices.iter().zip(screen.as_chunks_mut::<2>().0) {
        let perspective = 3.6 / (3.6 - z);
        point[0] = center_x + x * scale * perspective;
        point[1] = center_y + (-y * scale * perspective);
    }
    let mut ordered = Vec::with_capacity(faces.len());
    for (index, &[a, b, c, d, cull]) in faces.iter().enumerate() {
        let (Some(&a), Some(&b), Some(&c), Some(&d)) = (
            vertices.get(a as usize),
            vertices.get(b as usize),
            vertices.get(c as usize),
            vertices.get(d as usize),
        ) else {
            return false;
        };
        let mut normal = cross(difference(b, a), difference(c, a));
        let mut length = dot(normal, normal).sqrt();
        if length < 1e-7 {
            normal = cross(difference(c, a), difference(d, a));
            length = dot(normal, normal).sqrt();
        }
        if length < 1e-7 || (normal[2] < 0.0 && cull != 0) {
            continue;
        }
        let lighting = 0.47 + 0.53 * (dot(normal, [-0.32, 0.56, 0.76]) / length).abs().min(1.0);
        let depth = (0.0 + f64::from(a[2]) + f64::from(b[2]) + f64::from(c[2]) + f64::from(d[2]))
            as f32
            / 4.0;
        ordered.push((index, depth, lighting));
    }
    // The source sort keeps insertion order for equal depths.
    ordered.sort_unstable_by(|a, b| a.1.total_cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
    for (&(index, _, lighting), pair) in ordered.iter().zip(visible.as_chunks_mut::<2>().0) {
        pair[0] = index as f32;
        pair[1] = lighting;
    }
    output[0] = ordered.len() as f32;
    true
}

fn direct_region<T>(env: &JNIEnv<'_>, buffer: &JByteBuffer<'_>) -> Option<(*mut T, usize)> {
    let length = env.get_direct_buffer_capacity(buffer).ok()?;
    let address = env.get_direct_buffer_address(buffer).ok()?.cast::<T>();
    if length > isize::MAX as usize
        || !length.is_multiple_of(size_of::<T>())
        || !address.is_aligned()
    {
        return None;
    }
    Some((address, length / size_of::<T>()))
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_example_campusai_data_behavior_BehaviorRustTensor_projectSpatialFaces(
    env: JNIEnv<'_>,
    _receiver: JObject<'_>,
    vertices: JByteBuffer<'_>,
    faces: JByteBuffer<'_>,
    output: JByteBuffer<'_>,
    center_x: f32,
    center_y: f32,
    scale: f32,
) -> jboolean {
    let (Some((vertices, nv)), Some((faces, nf)), Some((output, no))) = (
        direct_region::<[f32; 3]>(&env, &vertices),
        direct_region::<[i32; FACE_WORDS]>(&env, &faces),
        direct_region::<f32>(&env, &output),
    ) else {
        return JNI_FALSE;
    };
    // SAFETY: the classroom renderer owns three separately allocated direct buffers.
    // The immutable topology and view coordinates are stable during the synchronous call.
    let result = unsafe {
        project_faces(
            std::slice::from_raw_parts(vertices, nv),
            std::slice::from_raw_parts(faces, nf),
            [center_x, center_y, scale],
            std::slice::from_raw_parts_mut(output, no),
        )
    };
    if result { JNI_TRUE } else { JNI_FALSE }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn culls_opaque_backfaces_and_keeps_equal_depth_in_insertion_order() {
        let vertices = [[0., 0., 0.], [1., 0., 0.], [1., 1., 0.], [0., 1., 0.]];
        let faces = [[0, 1, 2, 3, 1], [3, 2, 1, 0, 1], [3, 2, 1, 0, 0]];
        let mut output = [0.; 15];
        assert!(project_faces(
            &vertices,
            &faces,
            [10., 20., 2.],
            &mut output
        ));
        assert_eq!(output[0], 2.);
        assert_eq!(&output[1..9], &[10., 20., 12., 20., 12., 18., 10., 18.]);
        assert_eq!((output[9], output[11]), (0., 2.));
    }
}
