declare namespace behavior_preprocess {
  function toNchw(
    pixels: Uint8Array,
    width: number,
    height: number,
    left: number,
    top: number,
    right: number,
    bottom: number
  ): Float32Array | undefined;

  function toChw(pixels: Uint8Array, width: number, height: number): Float32Array | undefined;
}

export default behavior_preprocess;
