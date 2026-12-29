// Both the walk and the offline artwork for direct links end here, just
// beyond the back edge of the arch. Depth is relative to the gate centre.
export const TEACHING_VIEW = { eye: 2.55, depth: .95, tilt: -.018, fov: 54 };

let arrivalFrame;

// Copy once, while the WebGL drawing buffer is still valid. The classroom
// can release the entire garden renderer before launching the world player.
export function rememberTeachingHall(source) {
  const frame = document.createElement("canvas");
  frame.width = source.width;
  frame.height = source.height;
  const context = frame.getContext("2d", { alpha: false });
  if (!context) return;
  context.drawImage(source, 0, 0);
  arrivalFrame = frame;
}

export function teachingHallImage() {
  if (arrivalFrame) {
    const frame = arrivalFrame;
    arrivalFrame = undefined;
    return frame;
  }
  const image = new Image();
  image.alt = "";
  image.src = "/assets/campus/teaching-hall.webp";
  return image;
}
