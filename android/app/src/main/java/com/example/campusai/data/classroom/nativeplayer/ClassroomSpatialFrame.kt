package com.example.campusai.data.classroom.nativeplayer

import com.example.campusai.BuildConfig
import com.example.campusai.data.behavior.BehaviorRustTensor
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

/** Prepares one native Canvas draw list. Topology and buffers are reused for the lifetime of the scene. */
internal class ClassroomSpatialFrame(
    private val experiment: ClassroomSpatialExperiment,
    private val useRust: Boolean = BuildConfig.BEHAVIOR_RUST_PREPROCESSING,
) {
    data class Face(val owner: SpatialObject, val indices: IntArray) {
        val cull = !owner.material.wireframe && owner.material.opacity == 1f && owner.shape != SpatialShape.PLANE
    }

    private val faces: List<Face>
    private val vertices: FloatArray
    private val result: FloatArray
    private val coordinatesEnd: Int
    private var native: NativeBuffers?
    private val bounds = ClassroomSpatialGeometry.bounds(experiment)
    var selectedPoint: SpatialVector? = null
        private set

    init {
        var vertexCount = 0
        val topology = ArrayList<Face>()
        fun add(obj: SpatialObject) {
            val mesh = ClassroomSpatialGeometry.meshes.getValue(obj.shape)
            for (face in mesh.faces) {
                topology.add(Face(obj, IntArray(4) { vertexCount + face[it] }))
            }
            vertexCount += mesh.vertices.size
            obj.children.forEach(::add)
        }
        experiment.objects.forEach(::add)
        faces = topology
        coordinatesEnd = 1 + 2 * vertexCount
        vertices = FloatArray(3 * vertexCount)
        result = FloatArray(coordinatesEnd + 2 * faces.size)
        native = if (useRust) NativeBuffers(vertices.size, result.size, faces) else null
    }

    val visibleCount: Int get() = result[0].toInt()
    fun x(index: Int): Float = result[1 + 2 * index]
    fun y(index: Int): Float = result[2 + 2 * index]
    fun face(index: Int): Face = faces[result[coordinatesEnd + 2 * index].toInt()]
    fun lighting(index: Int): Float = result[coordinatesEnd + 2 * index + 1]

    fun update(view: SpatialRotation, elapsed: Float, centerX: Float, centerY: Float, scale: Float, selected: String?): Boolean {
        var next = 0
        val (origin, radius) = bounds
        val worldScale = 1f / radius
        selectedPoint = null
        fun collect(obj: SpatialObject, parent: (SpatialVector) -> SpatialVector) {
            val pose = ClassroomSpatialGeometry.worldTransform(obj, elapsed)
            fun world(point: SpatialVector) = parent(pose(point))
            for (point in ClassroomSpatialGeometry.meshes.getValue(obj.shape).vertices) {
                val vertex = view.apply((world(point) - origin) * worldScale)
                vertices[next++] = vertex.x
                vertices[next++] = vertex.y
                vertices[next++] = vertex.z
            }
            if (obj.id == selected) selectedPoint = view.apply((world(SpatialVector.Zero) - origin) * worldScale)
            obj.children.forEach { collect(it, ::world) }
        }
        experiment.objects.forEach { collect(it) { point -> point } }
        if (native?.project(vertices, result, centerX, centerY, scale) == true) return true
        native = null
        projectKotlin(centerX, centerY, scale)
        return false
    }

    private fun projectKotlin(centerX: Float, centerY: Float, scale: Float) {
        fun vertex(index: Int): SpatialVector {
            val base = index * 3
            return SpatialVector(vertices[base], vertices[base + 1], vertices[base + 2])
        }
        for (index in 0 until vertices.size / 3) {
            val (x, y, z) = vertex(index)
            val perspective = 3.6f / (3.6f - z)
            result[1 + 2 * index] = centerX + x * scale * perspective
            result[2 + 2 * index] = centerY + (-y * scale * perspective)
        }
        val light = SpatialVector(-.32f, .56f, .76f)
        val ordered = ArrayList<VisibleFace>()
        for ((index, face) in faces.withIndex()) {
            val a = vertex(face.indices[0])
            val b = vertex(face.indices[1])
            val c = vertex(face.indices[2])
            val d = vertex(face.indices[3])
            var normal = (b - a).cross(c - a)
            var length = normal.length()
            if (length < 1e-7f) {
                normal = (c - a).cross(d - a)
                length = normal.length()
            }
            if (length < 1e-7f || (normal.z < 0f && face.cull)) continue
            val lighting = .47f + .53f * abs(normal.dot(light) / length).coerceAtMost(1f)
            val depth = (0.0 + a.z + b.z + c.z + d.z).toFloat() / 4f
            ordered.add(VisibleFace(index, depth, lighting))
        }
        ordered.sortBy { it.depth }
        result[0] = ordered.size.toFloat()
        for ((index, face) in ordered.withIndex()) {
            result[coordinatesEnd + 2 * index] = face.index.toFloat()
            result[coordinatesEnd + 2 * index + 1] = face.lighting
        }
    }

    private data class VisibleFace(val index: Int, val depth: Float, val lighting: Float)

    private class NativeBuffers(vertexWords: Int, resultWords: Int, faces: List<Face>) {
        private val vertices = buffer(vertexWords)
        private val output = buffer(resultWords)
        private val topology = buffer(5 * faces.size).apply {
            val words = asIntBuffer()
            for (face in faces) {
                words.put(face.indices)
                words.put(if (face.cull) 1 else 0)
            }
        }
        private val vertexFloats = vertices.asFloatBuffer()
        private val outputFloats = output.asFloatBuffer()

        fun project(input: FloatArray, result: FloatArray, centerX: Float, centerY: Float, scale: Float): Boolean {
            vertexFloats.position(0)
            vertexFloats.put(input)
            if (!BehaviorRustTensor.tryProjectSpatialFaces(vertices, topology, output, centerX, centerY, scale)) return false
            outputFloats.position(0)
            outputFloats.get(result)
            return true
        }

        private fun buffer(words: Int): ByteBuffer = ByteBuffer.allocateDirect(words * 4).order(ByteOrder.nativeOrder())
    }
}
