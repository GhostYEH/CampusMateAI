package com.example.campusai.ui.screens.courses

import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.campusai.BuildConfig
import com.example.campusai.data.classroom.ClassroomProgressReducer
import com.example.campusai.data.classroom.nativeplayer.NativeClassroomRef
import com.example.campusai.data.classroom.nativeplayer.NativeClassroomSource
import com.example.campusai.data.remote.ClassroomUrlPolicy
import com.example.campusai.data.remote.InteractiveClassroomSessionDto
import com.example.campusai.data.remote.InteractiveClassroomStatusDto
import com.example.campusai.data.repository.AppRepository
import com.example.campusai.data.repository.ClassroomHistoryEntry
import com.example.campusai.ui.screens.courses.nativeplayer.NativeClassroomPlayer
import kotlinx.coroutines.delay
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

private data class RecentClassroom(
    val entry: ClassroomHistoryEntry,
    val lastEnteredAt: String?,
    val totalSeconds: Long,
)

private fun RecentClassroom.nativeRef(safeUrl: String?): NativeClassroomRef? =
    entry.classroom.sessionId?.takeIf(String::isNotBlank)?.let { sessionId ->
        nativeClassroomRef(sessionId, entry.courseName, safeUrl, entry.courseId)
    }

private fun nativeClassroomRef(sessionId: String, title: String, safeUrl: String?, courseId: String? = null) =
    NativeClassroomRef(
        courseId = courseId.orEmpty(),
        workspaceId = "",
        stageId = sessionId,
        title = title,
        webFallbackUrl = safeUrl,
        sessionId = sessionId,
        source = if (courseId == null) NativeClassroomSource.SELF_CLASSIC else NativeClassroomSource.COURSE_CLASSIC,
    )

@Composable
fun ClassroomHubScreen(repository: AppRepository, onBack: () -> Unit,
    onOpenCourses: () -> Unit, onOpenHistory: () -> Unit) {
    var topic by rememberSaveable { mutableStateOf("") }
    var teachingStyle by rememberSaveable { mutableStateOf("循序讲解") }
    var selectedMaterialId by rememberSaveable { mutableStateOf<String?>(null) }
    var selectedMaterialName by rememberSaveable { mutableStateOf<String?>(null) }
    var uploading by remember { mutableStateOf(false) }
    var sessionId by rememberSaveable { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<InteractiveClassroomStatusDto?>(null) }
    var statusLoading by remember { mutableStateOf(true) }
    var statusError by remember { mutableStateOf<String?>(null) }
    var statusRefresh by remember { mutableIntStateOf(0) }
    var history by remember { mutableStateOf<List<RecentClassroom>>(emptyList()) }
    var historyLoading by remember { mutableStateOf(true) }
    var historyRefresh by remember { mutableIntStateOf(0) }
    var progress by remember { mutableStateOf<InteractiveClassroomSessionDto?>(null) }
    var progressError by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var submitting by remember { mutableStateOf(false) }
    var viewerUrl by remember { mutableStateOf<String?>(null) }
    var nativeRef by rememberSaveable { mutableStateOf<NativeClassroomRef?>(null) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val pickMaterial = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            uploading = true; error = null
            try {
                val (filename, bytes) = withContext(Dispatchers.IO) {
                    val resolver = context.contentResolver
                    val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                        ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "学习资料.txt"
                    val data = resolver.openInputStream(uri)?.use { input ->
                        val output = ByteArrayOutputStream()
                        val chunk = ByteArray(8192)
                        while (true) {
                            val read = input.read(chunk)
                            if (read < 0) break
                            output.write(chunk, 0, read)
                            if (output.size() > 2 * 1024 * 1024) throw IllegalArgumentException("单份资料不能超过 2 MB")
                        }
                        output.toByteArray()
                    } ?: throw IllegalArgumentException("无法读取所选文件")
                    name to data
                }
                repository.uploadSelfClassroomMaterial(filename, bytes)
                    .onSuccess { material ->
                        if (material.extractionStatus == "extracted" && material.textChars > 0) {
                            selectedMaterialId = material.id
                            selectedMaterialName = material.filename
                        } else error = "资料已上传，但正文尚未提取，暂不能用于课堂。"
                    }.onFailure { error = it.message ?: "上传失败" }
            } catch (failure: Exception) { error = failure.message ?: "无法读取文件" }
            uploading = false
        }
    }
    val online by repository.backendOnline.collectAsStateWithLifecycle()

    LaunchedEffect(online, historyRefresh, statusRefresh) {
        historyLoading = true
        statusLoading = true
        repository.selfClassroomStatusResult()
            .onSuccess { status = it; statusError = null }
            .onFailure { status = null; statusError = it.message ?: "课堂状态读取失败，请重试" }
        statusLoading = false
        repository.refreshCourses()
        val entryTimes = repository.classroomEntryTimes()
        val visits = repository.classroomStudyVisits().groupBy { it.classroomFingerprint }
        history = repository.allClassroomHistory().map { entry ->
            val fingerprint = entry.classroom.url?.let(repository::classroomVisitFingerprint)
            RecentClassroom(entry, fingerprint?.let(entryTimes::get),
                fingerprint?.let { visits[it].orEmpty().sumOf { visit -> visit.activeSeconds } } ?: 0L)
        }.sortedByDescending { it.lastEnteredAt ?: it.entry.classroom.createdAt.orEmpty() }
        historyLoading = false
    }
    LaunchedEffect(sessionId) {
        val id = sessionId ?: return@LaunchedEffect
        repeat(180) {
            delay(5000)
            repository.selfClassroomJob(id)
                .onSuccess { job ->
                    progress = job
                    progressError = null
                    if (job.terminal) {
                        historyRefresh++
                        sessionId = null
                        return@LaunchedEffect
                    }
                }
                .onFailure { progressError = "课堂进度暂未同步，正在重新连接。" }
        }
        progressError = "生成时间较长，可稍后回到教室查看历史课堂。"
    }
    fun trusted(url: String?): String? =
        if (status?.browserEmbedAvailable != true) null
        else ClassroomUrlPolicy.sanitize(
            url, listOf(status?.embedOrigin), allowEmulatorDebug = BuildConfig.DEBUG)
    fun startClassroom() {
        if (topic.isBlank() && selectedMaterialId == null) {
            error = "请输入学习主题，或先上传一份资料"
            return
        }
        submitting = true
        error = null
        progressError = null
        scope.launch {
            val objective = topic.trim().ifBlank { "围绕上传资料讲解重点并带我练习" }
            val learningObjective = if (teachingStyle == "循序讲解") objective
                else "请以${teachingStyle}的方式授课。学习主题：$objective"
            repository.generateSelfClassroom(learningObjective, listOfNotNull(selectedMaterialId))
                .onSuccess { response ->
                    progress = response.session
                    sessionId = response.session.sessionId
                }
                .onFailure { error = it.message ?: "课堂生成失败" }
            submitting = false
        }
    }

    val resumable = history.firstOrNull { recent ->
        recent.entry.classroom.sessionId?.isNotBlank() == true || trusted(recent.entry.classroom.url) != null
    }
    fun openRecent(recent: RecentClassroom, safeUrl: String?) {
        val ref = recent.nativeRef(safeUrl)
        if (ref != null) nativeRef = ref else viewerUrl = safeUrl
    }
    val canGenerate = !statusLoading && !submitting && !uploading && status?.enabled == true

    Box(Modifier.fillMaxSize()) {
        ClassroomStageBackdrop(Modifier.matchParentSize())
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)) {
                Row(Modifier.fillMaxWidth().padding(top = 16.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    CampusSceneBackButton(onBack = onBack, label = "返回校园")
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text("互动课堂", color = ClassroomChalk, fontSize = 23.sp, fontWeight = FontWeight.Bold)
                        Text("选好主题，走进你的课堂", color = ClassroomChalk.copy(alpha = .8f), fontSize = 12.sp)
                    }
                }
                if (resumable != null) {
                    Spacer(Modifier.height(20.dp))
                    val shape = ClassroomActionShape
                    Column(
                        Modifier.fillMaxWidth().background(Color(0xF2172E38), shape)
                            .border(1.dp, ClassroomChalk.copy(alpha = .25f), shape).padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text("最近学习", color = ClassroomChalk.copy(alpha = .8f), fontSize = 12.sp)
                        Text(resumable.entry.courseName, color = ClassroomChalk, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                        val time = resumable.lastEnteredAt ?: resumable.entry.classroom.createdAt
                        time?.takeIf(String::isNotBlank)?.let {
                            val label = if (resumable.lastEnteredAt != null) "上次进入" else "创建于"
                            Text("$label ${it.replace('T', ' ').take(16)}", color = ClassroomChalk.copy(alpha = .8f), fontSize = 12.sp)
                        }
                        CampusScenePrimaryButton(
                            onClick = { openRecent(resumable, trusted(resumable.entry.classroom.url)) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("继续上课", fontWeight = FontWeight.Bold)
                        }
                    }
                }
                Spacer(Modifier.height(24.dp))
                LessonBlackboard(
                    topic = topic,
                    onTopicChange = { topic = it },
                    teachingStyle = teachingStyle,
                    onTeachingStyleChange = { teachingStyle = it },
                    materialName = selectedMaterialName,
                    uploading = uploading,
                    onPickMaterial = {
                        pickMaterial.launch(arrayOf("application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain", "text/markdown"))
                    },
                    onRemoveMaterial = { selectedMaterialId = null; selectedMaterialName = null },
                )
                if (statusLoading || statusError != null || status?.enabled != true) {
                    Text(when {
                        statusLoading -> "正在检查课堂服务…"
                        statusError != null -> statusError!!
                        else -> status?.reason ?: "互动课堂服务暂不可用"
                    },
                        color = Color(0xFFFFBBA1), fontSize = 12.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 12.dp))
                    if (!statusLoading) {
                        Text("重试 →", color = ClassroomAmber, fontSize = 12.sp,
                            modifier = Modifier.clickable {
                                scope.launch {
                                    if (!online) repository.refreshBackendStatus()
                                    statusRefresh++
                                }
                            }.padding(horizontal = 8.dp, vertical = 4.dp))
                    }
                } else if (status?.browserEmbedAvailable != true) {
                    Text("网页兼容课堂不可用；生成后仍可进入原生课堂。", color = Color(0xFFFFBBA1), fontSize = 12.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 12.dp))
                }
                progress?.let { job ->
                    Text(when {
                        !job.terminal -> "${ClassroomProgressReducer.stepLabel(job.step)} · ${job.progress.coerceIn(0, 100)}%"
                        job.status.equals("succeeded", ignoreCase = true) -> "课堂已经准备好"
                        else -> job.message ?: job.status
                    },
                        color = ClassroomChalk, fontSize = 13.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 12.dp))
                    val sessionId = job.sessionId
                    val safe = trusted(job.url)
                    if (!sessionId.isNullOrBlank() && job.status.equals("succeeded", ignoreCase = true)) {
                        CampusScenePrimaryButton(
                            onClick = { nativeRef = nativeClassroomRef(sessionId, "自主选题课堂", safe) },
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text("进入原生课堂", fontWeight = FontWeight.Bold) }
                    }
                    if (safe != null) {
                        Text("网页兼容  →", color = ClassroomAmber,
                            modifier = Modifier.clickable { viewerUrl = safe }.padding(horizontal = 8.dp, vertical = 8.dp))
                    }
                }
                (error ?: progressError)?.let { Text(it, color = Color(0xFFFFBBA1), fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp)) }
                if (resumable != null && sessionId == null) {
                    CampusScenePrimaryButton(
                        onClick = { startClassroom() },
                        modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                        enabled = canGenerate,
                    ) {
                        Text(if (submitting) "正在准备…" else "生成我的课堂", fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.height(24.dp))
                Row(Modifier.fillMaxWidth().clip(ClassroomActionShape)
                    .background(Color(0xC82C4055)).clickable(onClick = onOpenCourses)
                    .padding(horizontal = 16.dp, vertical = 17.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("用课程资料上课", color = ClassroomChalk, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                        Text("从课程中选择或上传资料，再建立课堂", color = Color(0xFFB9C7D0), fontSize = 11.sp)
                    }
                    Text("→", color = ClassroomAmber, fontSize = 23.sp)
                }
                Spacer(Modifier.height(29.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically) {
                    Text("最近学习", color = ClassroomChalk, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("查看学习足迹  →", color = ClassroomAmber, fontSize = 12.sp,
                        modifier = Modifier.clickable(onClick = onOpenHistory).padding(6.dp))
                }
                if (historyLoading || history.isEmpty()) {
                    Text(if (historyLoading) "正在加载最近学习…" else "还没有课堂记录，从上面的主题开始一节课吧。",
                        color = Color(0xFFB9C7D0), fontSize = 13.sp,
                        modifier = Modifier.fillMaxWidth().padding(vertical = 18.dp))
                } else {
                    history.take(4).forEach { recent ->
                        val safe = trusted(recent.entry.classroom.url)
                        val ref = recent.nativeRef(safe)
                        Column(Modifier.fillMaxWidth().clickable(enabled = ref != null || safe != null) {
                            openRecent(recent, safe)
                        }
                            .padding(vertical = 12.dp)) {
                            Text("${recent.entry.courseName} · ${if (ref != null || safe != null) "继续上课  →" else "暂不可打开"}",
                                color = ClassroomChalk, fontWeight = FontWeight.Bold)
                            Text("${if (recent.lastEnteredAt != null) "上次进入" else "创建于"} ${(recent.lastEnteredAt ?: recent.entry.classroom.createdAt).orEmpty().replace('T', ' ').take(16)}" +
                                if (recent.totalSeconds > 0) " · 已学 ${formatClassroomStudyDuration(recent.totalSeconds)}" else "",
                                color = Color(0xFFB9C7D0), fontSize = 12.sp)
                            if (ref != null && safe != null) {
                                Text("网页兼容  →", color = ClassroomAmber, fontSize = 12.sp,
                                    modifier = Modifier.clickable { viewerUrl = safe }.padding(vertical = 6.dp))
                            }
                        }
                        Spacer(Modifier.fillMaxWidth().height(1.dp).background(Color(0x335B7C8C)))
                    }
                }
                Spacer(Modifier.height(30.dp))
            }
            if (resumable == null && sessionId == null) ClassroomStartDock(
                enabled = canGenerate,
                submitting = submitting,
                onStart = { startClassroom() },
            )
        }
    }
    nativeRef?.let { ref ->
        Dialog(
            onDismissRequest = { nativeRef = null },
            properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
        ) {
            NativeClassroomPlayer(
                ref = ref,
                repository = repository,
                onClose = { nativeRef = null; historyRefresh++ },
                onOpenFallback = {
                    ref.webFallbackUrl?.let { viewerUrl = it }
                    nativeRef = null
                },
            )
        }
    }
    viewerUrl?.let { ClassroomViewer(it, listOf(status?.embedOrigin), { viewerUrl = null; historyRefresh++ }, repository) }
}
