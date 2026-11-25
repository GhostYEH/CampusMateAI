package com.example.campusai.data.behavior

import android.graphics.Bitmap
import android.graphics.RectF
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.example.campusai.BuildConfig
import com.example.campusai.data.expression.ExpressionModelRunner
import com.example.campusai.data.expression.writeExpressionTensor
import java.nio.ByteBuffer
import java.nio.ByteOrder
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
    fun rustMatchesKotlinForAnEightFrameRawTensor() {
        assumeTrue(BuildConfig.BEHAVIOR_RUST_PREPROCESSING)
        val frameCount = BehaviorTsmContract.INPUT_FRAME_COUNT
        val expected = BehaviorTensorInput(PIXELS, frameCount, normalize = false, useRust = false)
        val actual = BehaviorTensorInput(PIXELS, frameCount, normalize = false)
        val random = Random(816)
        val pixels = IntArray(PIXELS * frameCount) { random.nextInt() }
        assertFalse(expected.write(pixels))
        assertTrue(actual.write(pixels))
        assertArrayEquals(
            IntArray(3 * pixels.size) { expected.floats.get(it).toRawBits() },
            IntArray(3 * pixels.size) { actual.floats.get(it).toRawBits() },
        )
        assertEquals(0, actual.floats.position())
    }

    @Test
    fun reportsEmulatorTensorTimingWithoutAPerformanceAssertion() {
        assumeTrue(BuildConfig.BEHAVIOR_RUST_PREPROCESSING)
        benchmarkTensor(frameCount = 1, normalize = true)
        benchmarkTensor(frameCount = BehaviorTsmContract.INPUT_FRAME_COUNT, normalize = false)
    }

    private fun benchmarkTensor(frameCount: Int, normalize: Boolean) {
        val kotlin = BehaviorTensorInput(PIXELS, frameCount, normalize, useRust = false)
        val rust = BehaviorTensorInput(PIXELS, frameCount, normalize)
        val random = Random(815)
        val samples = Array(4) { IntArray(PIXELS * frameCount) { random.nextInt() } }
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
            "${frameCount}x224x224 ARGB to CHW, median ns Kotlin=${kotlinTimes[30]} Rust=${rustTimes[30]}, " +
                "p95 ns Kotlin=${kotlinTimes[56]} Rust=${rustTimes[56]}",
        )
    }

    @Test
    fun runsTheBundledSingleFrameModels() {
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

    @Test
    fun runsTheBundledTemporalModelOnEightSyntheticFrames() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val engine = OnnxTsmBehaviorRecognitionEngine(context)
        val frames = List(BehaviorTsmContract.INPUT_FRAME_COUNT) { frame ->
            Bitmap.createBitmap(240, 280, Bitmap.Config.ARGB_8888).apply {
                eraseColor(0xff000000.toInt() or (frame * 25 shl 16) or (255 - frame))
            }
        }
        try {
            engine.initialize()
            assertTrue(engine.isAvailable)
            assertEquals("TSM_NEEDS_8_FRAMES", engine.analyzeTemporalWindow(frames.dropLast(1), 1).modelState)
            val prediction = engine.analyzeTemporalWindow(frames, 2)
            assertEquals(BehaviorTsmContract.MODEL_STATE, prediction.modelState)
            assertEquals(5, prediction.probabilities.size)
            assertTrue(prediction.probabilities.values.all { it.isFinite() })
        } finally {
            engine.close()
            frames.forEach(Bitmap::recycle)
        }
    }

    @Test
    fun runsBundledExpressionModelAndChecksItsTensorFormats() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val random = Random(817)
        val width = 96
        val pixels = IntArray(width * width) { random.nextInt() or 0xff000000.toInt() }
        val frame = Bitmap.createBitmap(pixels, width, width, Bitmap.Config.ARGB_8888)
        try {
            ExpressionModelRunner(context).use { runner ->
                runner.initialize()
                val config = runner.preprocessing
                for (format in listOf(
                    config,
                    config.copy(inputColorMode = "rgb"),
                    config.copy(
                        inputChannels = 1,
                        inputColorMode = "grayscale",
                        mean = doubleArrayOf(0.5),
                        std = doubleArrayOf(0.25),
                    ),
                )) {
                    val count = pixels.size * format.inputChannels
                    fun buffer() = ByteBuffer.allocateDirect(count * Float.SIZE_BYTES)
                        .order(ByteOrder.nativeOrder())
                    val expected = buffer()
                    val actual = buffer()
                    assertFalse(writeExpressionTensor(pixels, expected, format, useRust = false))
                    assertEquals(
                        BuildConfig.BEHAVIOR_RUST_PREPROCESSING,
                        writeExpressionTensor(pixels, actual, format),
                    )
                    assertEquals(0, actual.position())
                    assertArrayEquals(
                        IntArray(count) { expected.getInt(it * Float.SIZE_BYTES) },
                        IntArray(count) { actual.getInt(it * Float.SIZE_BYTES) },
                    )
                }
                val prediction = runner.runTimed(frame)
                assertEquals(7, prediction.probabilities.size)
                assertTrue(prediction.probabilities.values.all { it.isFinite() })
            }
        } finally {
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
