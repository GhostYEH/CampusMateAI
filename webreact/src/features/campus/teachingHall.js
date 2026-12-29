// Hand the decoded texture source to the classroom before its first paint.
// A second CSS request can leave a blank frame even with a warm HTTP cache.
let image;

export function teachingHallImage() {
  if (!image || (image.complete && !image.naturalWidth)) {
    image = new Image();
    image.alt = "";
    image.src = "/assets/campus/teaching-hall.webp";
  }
  return image;
}
