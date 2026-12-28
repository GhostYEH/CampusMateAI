package com.example.campusai.ui.screens.counselor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.example.campusai.data.remote.agent.CounselorFinalMetaDto
import com.example.campusai.data.model.ExpressionResult
import com.example.campusai.data.repository.AppRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

fun interface CpmChatStreamer {
    suspend fun stream(question: String, expression: ExpressionResult?, courseId: String?, onChunk: (String) -> Unit)
}

fun interface CpmChatMetadataStreamer {
    suspend fun stream(
        question: String,
        expression: ExpressionResult?,
        courseId: String?,
        onChunk: (String) -> Unit,
        onMeta: (CounselorFinalMetaDto) -> Unit,
    )
}

class CounselorViewModel(
    private val streamer: CpmChatStreamer,
    private val clock: () -> Long = System::currentTimeMillis,
    initialCourse: CpmCourseContext? = null,
    private val metadataStreamer: CpmChatMetadataStreamer? = null,
) : ViewModel() {
    private val _uiState = MutableStateFlow(
        if (initialCourse != null) CpmCounselorUiState().copy(courseContext = initialCourse)
        else CpmCounselorUiState(),
    )
    val uiState: StateFlow<CpmCounselorUiState> = _uiState.asStateFlow()
    private var expression: ExpressionResult? = null
    fun updateInput(value: String) = _uiState.update { it.copy(input = value) }

    fun appendSpeechInput(text: String) {
        val recognized = text.trim()
        if (recognized.isEmpty()) return
        _uiState.update { state ->
            state.copy(input = state.input + (if (state.input.isBlank()) "" else "\n") + recognized)
        }
    }

    fun updateExpression(value: ExpressionResult?) {
        expression = value
    }

    /**
     * 新建普通会话：清空课程上下文，避免上一个课程的旧 courseId 泄漏到
     * 来源中不含课程的新会话。
     */
    fun startPlainSession() {
        if (_uiState.value.courseContext != null || _uiState.value.chatActive) {
            _uiState.value = CpmCounselorUiState()
        }
    }

    fun send(prompt: String = _uiState.value.input) {
        val question = prompt.trim()
        if (question.isEmpty() || _uiState.value.sending) return
        val submitted = CpmCounselorStateReducer.submit(_uiState.value, question, clock())
        val assistantId = submitted.messages.last().id
        val sentCourseId = submitted.courseContext?.courseId
        _uiState.value = submitted
        viewModelScope.launch {
            try {
                var received = false
                val onChunk: (String) -> Unit = { chunk ->
                    if (chunk.isNotEmpty()) {
                        received = true
                        _uiState.update { CpmCounselorStateReducer.appendChunk(it, assistantId, chunk) }
                    }
                }
                if (metadataStreamer != null) {
                    metadataStreamer.stream(question, expression, sentCourseId, onChunk) { meta ->
                        _uiState.update { it.copy(suggestedActions = meta.suggestedActions) }
                    }
                } else {
                    streamer.stream(question, expression, sentCourseId, onChunk)
                }
                if (!received) throw IllegalStateException("empty AI stream")
                _uiState.update { CpmCounselorStateReducer.complete(it, assistantId) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                _uiState.update {
                    CpmCounselorStateReducer.fail(
                        it,
                        assistantId,
                        error.message ?: "AI 服务暂时不可用",
                    )
                }
            }
        }
    }

    fun retryLast() {
        val prompt = _uiState.value.messages.lastOrNull { it.role == "user" }?.content.orEmpty()
        send(prompt)
    }

    fun shuffleRecommendations() = _uiState.update { state ->
        state.copy(recommendationOffset = (state.recommendationOffset + 4).mod(CpmPromptCatalog.all.size))
    }

    fun sendPlaybackCommand(command: DigitalHumanCommand) = _uiState.update { state ->
        state.copy(playbackCommand = command, playbackCommandId = state.playbackCommandId + 1)
    }
}

class CounselorViewModelFactory(
    private val repository: AppRepository,
    private val initialCourse: CpmCourseContext? = null,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = CounselorViewModel(
        streamer = CpmChatStreamer { question, expression, courseId, onChunk ->
            repository.streamChat(
                message = question,
                expression = expression,
                courseId = courseId,
                onChunk = { chunk -> onChunk(chunk) },
            )
        },
        metadataStreamer = CpmChatMetadataStreamer { question, expression, courseId, onChunk, onMeta ->
            repository.streamChat(
                message = question,
                expression = expression,
                courseId = courseId,
                onChunk = { chunk -> onChunk(chunk) },
                onMeta = { meta -> onMeta(meta) },
            )
        },
        initialCourse = initialCourse,
    ) as T
}
