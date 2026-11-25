package com.example.campusai.data.behavior

import android.util.Log
import androidx.annotation.Keep
import com.example.campusai.BuildConfig
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Owns the reusable ONNX input and its native-order byte buffer. Access is serialized by the engine. */
internal class BehaviorTensorInput(
    private val pixelCount: Int,
    private val useRust: Boolean = BuildConfig.BEHAVIOR_RUST_PREPROCESSING,
) {
    private val bytes = ByteBuffer.allocateDirect(3 * pixelCount * Float.SIZE_BYTES)
        .order(ByteOrder.nativeOrder())
    val floats = bytes.asFloatBuffer()

    /** Returns true when the Rust path filled the tensor. */
    fun write(pixels: IntArray): Boolean {
        require(pixels.size == pixelCount)
        if (useRust && BehaviorRustTensor.tryWrite(pixels, bytes)) return true

        for (index in pixels.indices) {
            val pixel = pixels[index]
            val red = ((pixel ushr 16) and 0xFF) / 255.0f
            val green = ((pixel ushr 8) and 0xFF) / 255.0f
            val blue = (pixel and 0xFF) / 255.0f
            floats.put(index, (red - 0.485f) / 0.229f)
            floats.put(pixelCount + index, (green - 0.456f) / 0.224f)
            floats.put(2 * pixelCount + index, (blue - 0.406f) / 0.225f)
        }
        return false
    }
}

@Keep
internal object BehaviorRustTensor {
    private const val TAG = "BehaviorRustTensor"
    @Volatile private var loaded = try {
        System.loadLibrary("behavior_tensor")
        true
    } catch (error: UnsatisfiedLinkError) {
        Log.w(TAG, "Using Kotlin tensor preprocessing", error)
        false
    }

    fun tryWrite(pixels: IntArray, output: ByteBuffer): Boolean {
        if (!loaded) return false
        return try {
            writeArgbToChw(pixels, output)
        } catch (error: UnsatisfiedLinkError) {
            loaded = false
            Log.w(TAG, "Using Kotlin tensor preprocessing", error)
            false
        }
    }

    private external fun writeArgbToChw(pixels: IntArray, output: ByteBuffer): Boolean
}
