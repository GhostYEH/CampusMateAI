//! Batch orthographic projection for the classroom Canvas renderer.

pub fn project_vertices(
    vertices: &mut [[f64; 3]],
    [right, up, direction]: [[f64; 3]; 3],
    [center_x, center_y, scale]: [f64; 3],
) {
    fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
        a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    }

    for point in vertices {
        *point = [
            center_x + dot(*point, right) * scale,
            center_y - dot(*point, up) * scale,
            dot(*point, direction),
        ];
    }
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::project_vertices;
    use std::cell::RefCell;

    // A spatial scene allows 16 objects. A sphere has 11 rings of 16 vertices.
    const CAPACITY: usize = 16 * 11 * 16;
    thread_local! {
        static VERTICES: RefCell<[[f64; 3]; CAPACITY]> = const { RefCell::new([[0.0; 3]; CAPACITY]) };
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn vertex_buffer() -> *mut [f64; 3] {
        VERTICES.with_borrow_mut(|vertices| vertices.as_mut_ptr())
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn project_batch(
        count: usize,
        rx: f64,
        ry: f64,
        rz: f64,
        ux: f64,
        uy: f64,
        uz: f64,
        dx: f64,
        dy: f64,
        dz: f64,
        cx: f64,
        cy: f64,
        scale: f64,
    ) -> bool {
        if count > CAPACITY {
            return false;
        }
        VERTICES.with_borrow_mut(|vertices| {
            project_vertices(
                &mut vertices[..count],
                [[rx, ry, rz], [ux, uy, uz], [dx, dy, dz]],
                [cx, cy, scale],
            );
        });
        true
    }
}

#[cfg(test)]
mod tests {
    use super::project_vertices;

    #[test]
    fn projects_screen_coordinates_and_depth_in_place() {
        let mut vertices = [[1.0, 2.0, 3.0], [-2.0, 5.0, 0.0]];
        project_vertices(
            &mut vertices,
            [[0.0, 0.0, -1.0], [0.0, 1.0, 0.0], [1.0, 0.0, 0.0]],
            [10.0, 20.0, 2.0],
        );
        assert_eq!(vertices, [[4.0, 16.0, 1.0], [10.0, 10.0, -2.0]]);
    }
}
