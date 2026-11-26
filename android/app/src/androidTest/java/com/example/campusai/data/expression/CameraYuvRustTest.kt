package com.example.campusai.data.expression

import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.campusai.BuildConfig
import com.example.campusai.data.behavior.BehaviorRustTensor
import java.nio.ByteBuffer
import kotlin.random.Random
import kotlin.system.measureNanoTime
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CameraYuvRustTest {
    @Test
    fun directPlanesMatchKotlinAcrossStridesOffsetsAndOddDimensions() {
        assumeTrue(BuildConfig.BEHAVIOR_RUST_PREPROCESSING)
        val frames = listOf(
            frame(1, 1, interleaved = false),
            frame(65, 49, interleaved = false),
            frame(65, 49, interleaved = true),
            frame(640, 480, interleaved = true),
        )
        for (frame in frames) {
            val planes = listOf(frame.y.bytes, frame.u.bytes, frame.v.bytes)
            val ranges = planes.map { it.position() to it.limit() }
            val expected = IntArray(frame.width * frame.height)
            val actual = IntArray(expected.size)
            frame.convert(expected, useRust = false)
            assertTrue("Expected the Rust JNI path", frame.convertNative(actual))
            assertArrayEquals(expected, actual)
            actual.fill(0)
            frame.convert(actual, useRust = true)
            assertArrayEquals(expected, actual)
            assertEquals(ranges, planes.map { it.position() to it.limit() })
        }
    }

    @Test
    fun rejectsTruncatedDirectPlaneAndFallsBackForHeapPlanes() {
        val direct = frame(7, 5, interleaved = true)
        val expected = IntArray(direct.width * direct.height)
        direct.convert(expected, useRust = false)
        val heapY = ByteBuffer.allocate(direct.y.bytes.capacity()).apply {
            put(direct.y.bytes.duplicate().apply { clear() })
            limit(direct.y.bytes.limit())
            position(direct.y.bytes.position())
        }
        val heap = direct.copy(y = direct.y.copy(bytes = heapY))
        val actual = IntArray(expected.size)
        assertFalse(heap.convertNative(actual))
        heap.convert(actual, useRust = true)
        assertArrayEquals(expected, actual)

        if (BuildConfig.BEHAVIOR_RUST_PREPROCESSING) {
            val trimmedV = direct.v.bytes.duplicate().apply { limit(position() + 1) }
            val trimmed = direct.copy(v = direct.v.copy(bytes = trimmedV))
            actual.fill(42)
            assertFalse(trimmed.convertNative(actual))
            assertArrayEquals(IntArray(expected.size) { 42 }, actual)
        }
    }

    @Test
    fun reportsFrameConversionLatencyIncludingTheJniBoundary() {
        assumeTrue(BuildConfig.BEHAVIOR_RUST_PREPROCESSING)
        val frame = frame(640, 480, interleaved = true)
        val kotlin = IntArray(frame.width * frame.height)
        val rust = IntArray(kotlin.size)
        assertTrue(frame.convertNative(rust))
        repeat(48) {
            frame.convert(kotlin, useRust = false)
            frame.convert(rust, useRust = true)
        }
        val kotlinTimes = LongArray(60)
        val rustTimes = LongArray(60)
        repeat(kotlinTimes.size) { index ->
            if (index % 2 == 0) {
                kotlinTimes[index] = measureNanoTime { frame.convert(kotlin, useRust = false) }
                rustTimes[index] = measureNanoTime { frame.convert(rust, useRust = true) }
            } else {
                rustTimes[index] = measureNanoTime { frame.convert(rust, useRust = true) }
                kotlinTimes[index] = measureNanoTime { frame.convert(kotlin, useRust = false) }
            }
        }
        assertArrayEquals(kotlin, rust)
        kotlinTimes.sort()
        rustTimes.sort()
        Log.i(
            "CameraYuvBenchmark",
            "640x480 YUV to ARGB, median ns Kotlin=${kotlinTimes[30]} Rust=${rustTimes[30]}, " +
                "p95 ns Kotlin=${kotlinTimes[56]} Rust=${rustTimes[56]}",
        )
    }

    private data class Plane(val bytes: ByteBuffer, val row: Int, val pixel: Int)

    private data class Frame(val width: Int, val height: Int, val y: Plane, val u: Plane, val v: Plane) {
        fun convert(output: IntArray, useRust: Boolean) = ImageProxyBitmapConverter.yuv420ToArgb(
            width, height, y.bytes, y.row, y.pixel, u.bytes, u.row, u.pixel,
            v.bytes, v.row, v.pixel, output, useRust,
        )

        fun convertNative(output: IntArray): Boolean = BehaviorRustTensor.tryConvertYuv420(
            width, height, y.bytes, y.row, y.pixel, u.bytes, u.row, u.pixel,
            v.bytes, v.row, v.pixel, output,
        )
    }

    private fun frame(width: Int, height: Int, interleaved: Boolean): Frame {
        val rng = Random(12 + width)
        fun buffer(size: Int, offset: Int): ByteBuffer = ByteBuffer.allocateDirect(size + offset + 3).apply {
            put(rng.nextBytes(capacity()))
            limit(offset + size)
            position(offset)
        }

        val yPixel = if (interleaved) 1 else 2
        val yRow = width * yPixel + 9
        val y = Plane(buffer(yRow * height, 3), yRow, yPixel)
        val chromaWidth = (width + 1) / 2
        val chromaHeight = (height + 1) / 2
        val u: Plane
        val v: Plane
        if (interleaved) {
            val row = chromaWidth * 2 + 11
            val shared = buffer(row * chromaHeight, 7)
            u = Plane(shared.duplicate().apply { position(8) }, row, 2)
            v = Plane(shared, row, 2)
        } else {
            u = Plane(buffer((chromaWidth + 4) * chromaHeight, 2), chromaWidth + 4, 1)
            v = Plane(buffer((chromaWidth + 6) * chromaHeight, 5), chromaWidth + 6, 1)
        }
        return Frame(width, height, y, u, v)
    }
}
