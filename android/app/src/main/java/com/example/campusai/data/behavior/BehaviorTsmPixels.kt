package com.example.campusai.data.behavior

import android.graphics.Bitmap
import java.util.IdentityHashMap

/** Keeps scaled pixels only for frames in the latest TSM window. */
internal class BehaviorTsmPixels(private val width: Int, private val height: Int) {
    private data class Entry(val generation: Int, val pixels: IntArray)

    private val cache = IdentityHashMap<Bitmap, Entry>()
    private val spare = ArrayDeque<IntArray>()

    fun prepare(frames: List<Bitmap>): Array<IntArray> {
        val retained = cache.entries.iterator()
        while (retained.hasNext()) {
            val entry = retained.next()
            if (frames.none { it === entry.key }) {
                spare.addLast(entry.value.pixels)
                retained.remove()
            }
        }
        return Array(frames.size) { index ->
            val bitmap = frames[index]
            check(!bitmap.isRecycled)
            val generation = bitmap.generationId
            val entry = cache[bitmap]
            if (entry?.generation == generation) {
                entry.pixels
            } else {
                // Remove the old entry before filling its array so a failed conversion cannot leave stale pixels cached.
                cache.remove(bitmap)
                val pixels = entry?.pixels ?: spare.removeLastOrNull() ?: IntArray(width * height)
                val scaled = Bitmap.createScaledBitmap(bitmap, width, height, true)
                try {
                    scaled.getPixels(pixels, 0, width, 0, 0, width, height)
                } finally {
                    if (scaled !== bitmap) scaled.recycle()
                }
                cache[bitmap] = Entry(generation, pixels)
                pixels
            }
        }
    }

    fun clear() {
        cache.clear()
        spare.clear()
    }
}
