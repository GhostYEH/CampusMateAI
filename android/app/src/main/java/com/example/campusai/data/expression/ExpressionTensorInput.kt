package com.example.campusai.data.expression

import com.example.campusai.BuildConfig
import com.example.campusai.data.behavior.BehaviorRustTensor
import java.nio.ByteBuffer

/** Fills the model's native-order NHWC buffer after Android has scaled the face bitmap. */
internal fun writeExpressionTensor(
    pixels: IntArray,
    output: ByteBuffer,
    config: ExpressionPreprocessing,
    useRust: Boolean = BuildConfig.BEHAVIOR_RUST_PREPROCESSING,
): Boolean {
    val grayscale = config.inputChannels == 1 || config.inputColorMode == "grayscale_replicated"
    output.clear()
    if (useRust && BehaviorRustTensor.tryWriteExpression(pixels, output, config.mean, config.std, grayscale)) {
        return true
    }

    for (pixel in pixels) {
        val red = (pixel ushr 16) and 0xFF
        val green = (pixel ushr 8) and 0xFF
        val blue = pixel and 0xFF
        val gray = (0.299 * red + 0.587 * green + 0.114 * blue).toInt()
        repeat(config.inputChannels) { channel ->
            val value = if (grayscale) gray else when (channel) {
                0 -> red
                1 -> green
                else -> blue
            }
            output.putFloat(ExpressionMath.normalizePixel(value, config.mean[channel], config.std[channel]))
        }
    }
    output.rewind()
    return false
}
