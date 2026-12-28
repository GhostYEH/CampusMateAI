package com.example.campusai.ui.screens.tasks

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import com.example.campusai.ui.components.GlassTextButton as TextButton
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.campusai.data.model.Task
import com.example.campusai.data.remote.ChaoxingAssignmentContentDto
import com.example.campusai.data.repository.AppRepository
import com.example.campusai.ui.theme.Muted

/**
 * 作业详情里的复习入口。只消费服务端快照，不在客户端抓学习通，
 * 也不在本地推断“全部正确”；部分批改会被明确标注。
 */
@Composable
fun ChaoxingAssignmentReviewSection(task: Task, repository: AppRepository) {
    if (task.source != "chaoxing") return
    var content by remember(task.id) { mutableStateOf<ChaoxingAssignmentContentDto?>(null) }
    var loading by remember(task.id) { mutableStateOf(true) }
    var error by remember(task.id) { mutableStateOf<String?>(null) }
    var showWrongList by remember(task.id) { mutableStateOf(false) }

    suspend fun loadContent() {
        loading = true
        repository.chaoxingAssignmentContent(task.id)
            .onSuccess { content = it; error = null }
            .onFailure { error = it.message ?: "作业题目读取失败" }
        loading = false
    }

    LaunchedEffect(task.id, task.due, task.done) { loadContent() }

    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Divider(color = JournalBlue.copy(alpha = .45f))
        Spacer(Modifier.height(12.dp))
        Text("作业复习", color = JournalNight, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(4.dp))
        Text(
            "核对已同步的题干和选项，展开错题查看批改结果。",
            color = Muted,
            fontSize = 12.sp,
            lineHeight = 18.sp,
        )
        Spacer(Modifier.height(8.dp))
        when {
            loading -> Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.width(16.dp).height(16.dp), color = JournalBlue, strokeWidth = 2.dp)
                Spacer(Modifier.width(8.dp))
                Text("正在读取作业题目…", color = Muted, fontSize = 12.sp)
            }
            content == null -> Text(
                error ?: "暂时无法读取作业题目，请返回课程同步后重试。",
                color = Color(0xFF974D42),
                fontSize = 12.sp,
            )
            content?.available != true -> Text(
                "还没有题目快照。请先到课程页同步学习通作业，再回来复习。",
                color = Muted,
                fontSize = 12.sp,
            )
            else -> {
                val snapshot = content!!
                Text("已同步 ${snapshot.questions.size} 道题。", color = Muted, fontSize = 12.sp)
                if (snapshot.resultsComplete) {
                    Text(
                        if (snapshot.wrongCount > 0)
                            "已批改：错题 ${snapshot.wrongCount} 道。"
                        else "已批改：本次作业全部正确，没有需要单独整理的错题。",
                        color = Muted,
                        fontSize = 12.sp,
                    )
                } else if (snapshot.resultsAvailable) {
                    Text(
                        if (snapshot.wrongCount > 0)
                            "已取得部分批改结果：已批改 ${snapshot.gradedCount}/${snapshot.questions.size} 道，发现错题 ${snapshot.wrongCount} 道；其余题目尚未批改。"
                        else "已取得部分批改结果：已批改 ${snapshot.gradedCount}/${snapshot.questions.size} 道，暂未发现错题；其余题目尚未批改。",
                        color = Muted,
                        fontSize = 12.sp,
                    )
                } else {
                    Text(
                        "尚未取得逐题批改结果，可以先按全部题目复习。",
                        color = Muted,
                        fontSize = 12.sp,
                    )
                }
                val wrongQuestions = snapshot.questions.filter { it.isCorrect == false }
                if (wrongQuestions.isNotEmpty()) {
                    TextButton(
                        onClick = { showWrongList = !showWrongList },
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
                    ) {
                        Text(
                            if (showWrongList) "收起错题清单" else "查看错题清单（${wrongQuestions.size}）",
                            color = JournalBlue,
                            fontSize = 12.sp,
                        )
                    }
                    if (showWrongList) {
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .background(Color.White.copy(alpha = .55f), RoundedCornerShape(9.dp))
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            wrongQuestions.forEach { question ->
                                Text(
                                    "第 ${question.number} 题 · ${question.stem}",
                                    color = JournalNight,
                                    fontSize = 12.sp,
                                    lineHeight = 18.sp,
                                )
                            }
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                if (!snapshot.current) {
                    Text("题目快照与当前提交状态不一致，建议先同步作业。", color = JournalClay, fontSize = 12.sp)
                }
                var expanded by remember(task.id) { mutableStateOf(false) }
                TextButton(onClick = { expanded = !expanded }) {
                    Text(if (expanded) "收起全部题目" else "查看全部题目")
                }
                if (expanded) snapshot.questions.forEach { question ->
                    Text("第 ${question.number} 题 · ${question.stem}", color = JournalNight)
                    question.options.forEach { option ->
                        Text(option, color = Muted, fontSize = 13.sp)
                    }
                    Spacer(Modifier.height(8.dp))
                }
            }
        }

        error?.takeIf { content != null }?.let {
            Spacer(Modifier.height(4.dp))
            Text(it, color = Color(0xFF974D42), fontSize = 12.sp)
        }
        Spacer(Modifier.height(12.dp))
    }
}
