import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { MODELS } from "../src/features/campus/gardenModels.js";
import { gzipSync } from "node:zlib";

// Leave public GLBs available to older clients and tools. A hashed, opaque
// binary has the same semantics on static hosts with or without HTTP gzip.
export function campusModels() {
  const directory = new URL("../public/assets/campus/", import.meta.url);
  const assets = [];
  const read = file => readFileSync(new URL(file, directory));
  const pack = (name, raw) => {
    const source = gzipSync(raw, { level: 7 });
    if (source.length >= raw.length) return;
    const hash = createHash("sha256").update(source).digest("hex").slice(0, 12);
    const fileName = `assets/campus/${name}.${hash}.bin`;
    assets.push({ type: "asset", fileName, source });
    return "/" + fileName;
  };
  return {
    name: "campus-models",
    apply: "build",
    config() {
      const urls = {};
      for (const name of MODELS) urls[name] = pack(name, read(name + ".glb"));

      // Keep the authored MOC3 and PNG intact. All gestures share one small
      // transfer, including the original timing, tangents and loop settings.
      const { FileReferences: refs } = JSON.parse(read("heyu/Heyu.model3.json"));
      const clips = Object.fromEntries(Object.entries(refs.Motions).map(([name, [clip]]) =>
        [name, JSON.parse(read("heyu/" + clip.File))]));
      const guide = {
        moc: pack("heyu/Heyu", read("heyu/" + refs.Moc)),
        motions: pack("heyu/motions", Buffer.from(JSON.stringify(clips))),
        atlas: refs.Textures[0],
      };
      return { define: {
        "import.meta.campusModels": JSON.stringify(urls),
        "import.meta.campusGuide": JSON.stringify(guide),
      } };
    },
    buildStart() {
      for (const asset of assets) this.emitFile(asset);
    },
  };
}
