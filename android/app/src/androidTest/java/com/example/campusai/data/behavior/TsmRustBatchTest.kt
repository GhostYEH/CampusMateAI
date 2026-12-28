package com.example.campusai.data.behavior

import android.graphics.Bitmap
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.campusai.BuildConfig
import kotlin.system.measureNanoTime
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class TsmRustBatchTest {
    @Test
    fun tsmReusesOverlapsAndProducesTheOriginalTensor() {
        val size = 8
        val bitmaps = List(9) { index -> Bitmap.createBitmap(13, 11, Bitmap.Config.ARGB_8888).apply {
            eraseColor(0xff000000.toInt() or (index * 20 shl 16) or (255 - index))
        } }
        try {
            val cache = BehaviorTsmPixels(size, size)
            val first = cache.prepare(bitmaps.take(8))
            val second = cache.prepare(bitmaps.drop(1))
            assertSame(first[1], second[0])
            assertSame(first[0], second[7]) // Evicted slot is reused for the new frame.
            val frame = bitmaps.last()
            frame.eraseColor(0xff008044.toInt())
            val repeatedWindow = List(8) { frame }
            val repeated = cache.prepare(repeatedWindow)
            assertTrue(repeated.all { it === repeated[0] })
            assertEquals(0xff008044.toInt(), repeated[0][0])

            val window = bitmaps.drop(1)
            val expected = BehaviorTensorInput(size * size, 8, normalize = false, useRust = false)
            val actual = BehaviorTensorInput(size * size, 8, normalize = false)
            expected.write(legacyPixels(window, size, IntArray(size * size * 8)))
            assertEquals(BuildConfig.BEHAVIOR_RUST_PREPROCESSING, actual.writeRawFrames(cache.prepare(window)))
            assertArrayEquals(FloatArray(expected.floats.capacity()) { expected.floats.get(it) },
                FloatArray(actual.floats.capacity()) { actual.floats.get(it) }, 0f)
            assertEquals(0, actual.floats.position())
            val retained = cache.prepare(window)[0]
            cache.clear()
            assertNotSame(retained, cache.prepare(window)[0])
        } finally {
            bitmaps.forEach(Bitmap::recycle)
        }
    }

    @Test
    fun measuresActualTsmJniPaths() {
        assumeTrue(BuildConfig.BEHAVIOR_RUST_PREPROCESSING)
        val size = 224
        val bitmaps = List(9) { index -> Bitmap.createBitmap(320, 240, Bitmap.Config.ARGB_8888).apply {
            eraseColor(0xff000000.toInt() or (index * 17 shl 16))
        } }
        try {
            val windows = listOf(bitmaps.take(8), bitmaps.drop(1))
            val contiguous = IntArray(size * size * 8)
            val previous = BehaviorTensorInput(size * size, 8, normalize = false)
            val current = BehaviorTensorInput(size * size, 8, normalize = false)
            val cache = BehaviorTsmPixels(size, size)
            assertTrue(current.writeRawFrames(cache.prepare(windows[0])))
            compare("TSM eight frames, seven overlap",
                { previous.write(legacyPixels(windows[it % 2], size, contiguous)) },
                { current.writeRawFrames(cache.prepare(windows[it % 2])) })
            assertArrayEquals(FloatArray(previous.floats.capacity()) { previous.floats.get(it) },
                FloatArray(current.floats.capacity()) { current.floats.get(it) }, 0f)
        } finally {
            bitmaps.forEach(Bitmap::recycle)
        }
    }

    private fun legacyPixels(window: List<Bitmap>, size: Int, output: IntArray): IntArray {
        window.forEachIndexed { index, bitmap ->
            val scaled = Bitmap.createScaledBitmap(bitmap, size, size, true)
            try { scaled.getPixels(output, index * size * size, size, 0, 0, size, size) }
            finally { if (scaled !== bitmap) scaled.recycle() }
        }
        return output
    }

    private fun compare(label: String, old: (Int) -> Unit, new: (Int) -> Unit) {
        repeat(40) { old(it); new(it) }
        val previous = LongArray(60)
        val current = LongArray(60)
        repeat(previous.size) { index ->
            if (index % 2 == 0) {
                previous[index] = measureNanoTime { old(index) }
                current[index] = measureNanoTime { new(index) }
            } else {
                current[index] = measureNanoTime { new(index) }
                previous[index] = measureNanoTime { old(index) }
            }
        }
        previous.sort()
        current.sort()
        Log.i("TsmRustBenchmark", "$label: median ns ${previous[30]} -> ${current[30]}, p95 ns ${previous[56]} -> ${current[56]}")
    }
}
