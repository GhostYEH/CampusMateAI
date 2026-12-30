// Older browsers and static hosts that don't serve the packed file can
// still use the original assets. Decompression also checks gzip integrity.
export async function unpackAsset(url) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error("Campus asset unavailable");
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}
