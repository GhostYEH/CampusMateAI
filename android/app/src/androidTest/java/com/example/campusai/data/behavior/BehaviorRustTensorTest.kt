package com.example.campusai.data.behavior

import android.graphics.Bitmap
import android.graphics.RectF
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.example.campusai.BuildConfig
import kotlin.random.Random
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class BehaviorRustTensorTest {
    @Test
    fun kotlinPathWritesNormalizedRgbPlanes() {
        val input = BehaviorTensorInput(2, useRust = false)
        assertFalse(input.write(intArrayOf(0x000000, 0xffffff)))
        assertArrayEquals(
            floatArrayOf(
                -0.485f / 0.229f, (1f - 0.485f) / 0.229f,
                -0.456f / 0.224f, (1f - 0.456f) / 0.224f,
                -0.406f / 0.225f, (1f - 0.406f) / 0.225f,
            ),
            FloatArray(6) { input.floats.get(it) },
            0f,
        )
        assertEquals(0, input.floats.position())
    }

    @Test
    fun rustMatchesKotlinBitForBitOnRepeatedFrameWrites() {
        assumeTrue("Build with -PbehaviorRust=true and the emulator ABI", BuildConfig.BEHAVIOR_RUST_PREPROCESSING)
        val expected = BehaviorTensorInput(PIXELS, useRust = false)
        val actual = BehaviorTensorInput(PIXELS)
        val random = Random(814)
        val colorRamp = IntArray(PIXELS) { index ->
            val red = index and 255
            val green = (index * 17) and 255
            val blue = (255 - index) and 255
            (red shl 16) or (green shl 8) or blue
        }
        for (pixels in listOf(colorRamp, IntArray(PIXELS) { random.nextInt() })) {
            assertFalse(expected.write(pixels))
            assertTrue("Expected the Rust JNI library on this ABI", actual.write(pixels))
            assertArrayEquals(
                IntArray(3 * PIXELS) { expected.floats.get(it).toRawBits() },
                IntArray(3 * PIXELS) { actual.floats.get(it).toRawBits() },
            )
            assertEquals(0, actual.floats.position())
        }
    }

    @Test
    fun reportsEmulatorTensorTimingWithoutAPerformanceAssertion() {
        assumeTrue(BuildConfig.BEHAVIOR_RUST_PREPROCESSING)
        val kotlin = BehaviorTensorInput(PIXELS, useRust = false)
        val rust = BehaviorTensorInput(PIXELS)
        val random = Random(815)
        val samples = Array(4) { IntArray(PIXELS) { random.nextInt() } }
        repeat(40) { index ->
            kotlin.write(samples[index % samples.size])
            assertTrue(rust.write(samples[index % samples.size]))
        }

        val kotlinTimes = LongArray(60)
        val rustTimes = LongArray(60)
        repeat(kotlinTimes.size) { index ->
            val pixels = samples[index % samples.size]
            kotlinTimes[index] = timeWrite(kotlin, pixels, expectRust = false)
            rustTimes[index] = timeWrite(rust, pixels, expectRust = true)
        }
        kotlinTimes.sort()
        rustTimes.sort()
        Log.i(
            "BehaviorRustBenchmark",
            "224x224 ARGB to CHW, median ns Kotlin=${kotlinTimes[30]} Rust=${rustTimes[30]}, " +
                "p95 ns Kotlin=${kotlinTimes[56]} Rust=${rustTimes[56]}",
        )
    }

    @Test
    fun optInBuildRunsTheBundledSingleFrameModels() {
        assumeTrue(BuildConfig.BEHAVIOR_RUST_PREPROCESSING)
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val engine = OnnxBehaviorRecognitionEngine(context)
        val width = 320
        val height = 240
        val colors = IntArray(width * height) { index ->
            0xff000000.toInt() or ((index and 255) shl 16) or (((index / width) and 255) shl 8)
        }
        val frame = Bitmap.createBitmap(colors, width, height, Bitmap.Config.ARGB_8888)
        try {
            engine.initialize()
            assertTrue(engine.isAvailable)
            val frames = listOf(frame)
            val fullFrame = engine.analyzeTemporalWindow(frames, 1)
            val roi = engine.analyzeTemporalWindow(frames, 2, RectF(40f, 30f, 280f, 210f))
            assertEquals("READY_VISIBLE_STUDY_V32", fullFrame.modelState)
            assertEquals(BehaviorV34Contract.MODEL_STATE, roi.modelState)
            for (prediction in listOf(fullFrame, roi)) {
                assertTrue(prediction.probabilities.isNotEmpty())
                assertTrue(prediction.probabilities.values.all { it.isFinite() })
            }
        } finally {
            engine.close()
            frame.recycle()
        }
    }

    private fun timeWrite(input: BehaviorTensorInput, pixels: IntArray, expectRust: Boolean): Long {
        val start = System.nanoTime()
        val usedRust = input.write(pixels)
        val elapsed = System.nanoTime() - start
        assertEquals(expectRust, usedRust)
        return elapsed
    }

    private companion object {
        const val PIXELS = 224 * 224
    }
}
