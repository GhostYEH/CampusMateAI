package com.example.campusai.data.behavior

import android.util.Log
import androidx.annotation.Keep
import com.example.campusai.BuildConfig
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Owns the reusable ONNX input and its native-order byte buffer. Access is serialized by the engine. */
internal class BehaviorTensorInput(
    private val pixelCount: Int,
    private val frameCount: Int = 1,
    private val normalize: Boolean = true,
    private val useRust: Boolean = BuildConfig.BEHAVIOR_RUST_PREPROCESSING,
) {
    private val batchPixelCount = pixelCount * frameCount
    private val bytes = ByteBuffer.allocateDirect(3 * batchPixelCount * Float.SIZE_BYTES)
        .order(ByteOrder.nativeOrder())
    val floats = bytes.asFloatBuffer()

    /** Returns true when the Rust path filled the tensor. */
    fun write(pixels: IntArray): Boolean {
        require(pixels.size == batchPixelCount)
        if (useRust && BehaviorRustTensor.tryWrite(pixels, bytes, frameCount, normalize)) return true

        for (frame in 0 until frameCount) writeFrame(pixels, frame * pixelCount, frame)
        return false
    }

    /** Packs cached frame rows in playback order, including repeated frames. */
    fun writeRawFrames(frames: Array<IntArray>): Boolean {
        require(!normalize && frames.size == frameCount && frames.all { it.size == pixelCount })
        if (useRust && BehaviorRustTensor.tryWriteRawFrames(frames, bytes)) return true
        for (frame in frames.indices) writeFrame(frames[frame], 0, frame)
        return false
    }

    private fun writeFrame(pixels: IntArray, inputOffset: Int, frame: Int) {
        val outputOffset = 3 * frame * pixelCount
        for (index in 0 until pixelCount) {
            val pixel = pixels[inputOffset + index]
            val red = (pixel ushr 16) and 0xFF
            val green = (pixel ushr 8) and 0xFF
            val blue = pixel and 0xFF
            floats.put(outputOffset + index, if (normalize) (red / 255.0f - 0.485f) / 0.229f else red.toFloat())
            floats.put(outputOffset + pixelCount + index, if (normalize) (green / 255.0f - 0.456f) / 0.224f else green.toFloat())
            floats.put(outputOffset + 2 * pixelCount + index, if (normalize) (blue / 255.0f - 0.406f) / 0.225f else blue.toFloat())
        }
    }
}

@Keep
internal object BehaviorRustTensor {
    private const val TAG = "BehaviorRustTensor"
    @Volatile private var loaded = try {
        System.loadLibrary("behavior_tensor")
        true
    } catch (error: UnsatisfiedLinkError) {
        Log.w(TAG, "Using Kotlin image preprocessing", error)
        false
    }

    fun tryWrite(pixels: IntArray, output: ByteBuffer, frameCount: Int, normalize: Boolean): Boolean {
        return withNative { writeArgbFramesToChw(pixels, output, frameCount, normalize) }
    }

    fun tryWriteRawFrames(frames: Array<IntArray>, output: ByteBuffer): Boolean =
        withNative { writeArgbFrameArraysToChw(frames, output) }

    fun tryProjectSpatialFaces(
        vertices: ByteBuffer, faces: ByteBuffer, output: ByteBuffer,
        centerX: Float, centerY: Float, scale: Float,
    ): Boolean = withNative { projectSpatialFaces(vertices, faces, output, centerX, centerY, scale) }

    fun tryWriteExpression(
        pixels: IntArray,
        output: ByteBuffer,
        mean: DoubleArray,
        std: DoubleArray,
        grayscale: Boolean,
    ): Boolean = withNative { writeArgbToNhwc(pixels, output, mean, std, grayscale) }

    fun tryConvertYuv420(
        width: Int,
        height: Int,
        y: ByteBuffer,
        yRowStride: Int,
        yPixelStride: Int,
        u: ByteBuffer,
        uRowStride: Int,
        uPixelStride: Int,
        v: ByteBuffer,
        vRowStride: Int,
        vPixelStride: Int,
        output: IntArray,
    ): Boolean {
        if (!y.isDirect || !u.isDirect || !v.isDirect) return false
        // Each slice exposes exactly the readable range at the current camera plane position.
        return withNative {
            writeYuv420ToArgb(
                width, height, y.slice(), yRowStride, yPixelStride,
                u.slice(), uRowStride, uPixelStride, v.slice(), vRowStride, vPixelStride, output,
            )
        }
    }

    private inline fun withNative(write: () -> Boolean): Boolean {
        if (!loaded) return false
        return try {
            write()
        } catch (error: UnsatisfiedLinkError) {
            loaded = false
            Log.w(TAG, "Using Kotlin image preprocessing", error)
            false
        }
    }

    private external fun writeArgbFramesToChw(
        pixels: IntArray,
        output: ByteBuffer,
        frameCount: Int,
        normalize: Boolean,
    ): Boolean

    private external fun writeArgbFrameArraysToChw(frames: Array<IntArray>, output: ByteBuffer): Boolean

    private external fun projectSpatialFaces(
        vertices: ByteBuffer, faces: ByteBuffer, output: ByteBuffer,
        centerX: Float, centerY: Float, scale: Float,
    ): Boolean

    private external fun writeArgbToNhwc(
        pixels: IntArray,
        output: ByteBuffer,
        mean: DoubleArray,
        std: DoubleArray,
        grayscale: Boolean,
    ): Boolean

    private external fun writeYuv420ToArgb(
        width: Int,
        height: Int,
        y: ByteBuffer,
        yRowStride: Int,
        yPixelStride: Int,
        u: ByteBuffer,
        uRowStride: Int,
        uPixelStride: Int,
        v: ByteBuffer,
        vRowStride: Int,
        vPixelStride: Int,
        output: IntArray,
    ): Boolean
}
