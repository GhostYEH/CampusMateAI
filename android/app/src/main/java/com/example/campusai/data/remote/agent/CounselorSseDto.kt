package com.example.campusai.data.remote.agent

import com.squareup.moshi.Json
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory

/**
 * Stable, credential-free metadata carried by the counselor `done` SSE event.
 * The answer itself is still rendered from streamed chunks; this DTO only keeps
 * the final conversation metadata and typed actions needed by the UI.
 */
data class CounselorFinalMetaDto(
    val answer: String = "",
    @Json(name = "conversation_id") val conversationId: String? = null,
    @Json(name = "suggested_actions") val suggestedActions: List<SuggestedActionDto> = emptyList(),
    val warnings: List<String> = emptyList(),
)

data class SuggestedActionDto(
    val id: String = "",
    val label: String = "",
    val type: String = "none",
    val payload: String? = null,
    val data: Map<String, Any?> = emptyMap(),
)

object CounselorSseParser {
    private val adapter = Moshi.Builder()
        .addLast(KotlinJsonAdapterFactory())
        .build()
        .adapter(CounselorFinalMetaDto::class.java)

    fun parseFinalMeta(json: String?): CounselorFinalMetaDto? =
        json?.takeIf { it.isNotBlank() }?.let { runCatching { adapter.fromJson(it) }.getOrNull() }
}
