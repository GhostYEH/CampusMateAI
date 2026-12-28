package com.example.campusai.ui.screens.courses

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.campusai.BuildConfig
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.net.URI

/** Only a configured Web origin and an optional encoded course ID cross the browser boundary. */
internal fun hewanClassroomUrl(origin: String, courseId: String?, debug: Boolean): String? {
    val site = origin.trim().ifEmpty { if (debug) "http://10.0.2.2:5174" else return null }
    val uri = runCatching { URI(site) }.getOrNull() ?: return null
    if (uri.host.isNullOrBlank() || uri.rawUserInfo != null ||
        uri.rawPath !in listOf("", "/") || uri.rawQuery != null || uri.rawFragment != null
    ) return null
    val base = site.toHttpUrlOrNull() ?: return null
    val localDebug = debug && base.host in setOf("127.0.0.1", "localhost", "::1", "10.0.2.2")
    if (!base.isHttps && !localDebug) return null
    val target = base.newBuilder()
    if (courseId != null) {
        if (courseId.isBlank() || courseId == "." || courseId == ".." ||
            '\\' in courseId || courseId.any(Char::isISOControl)
        ) return null
        target.addPathSegment("courses").addPathSegment(courseId)
    }
    return target.addPathSegment("classroom").build().toString()
}

@Composable
internal fun HewanClassroomScreen(courseId: String? = null, onBack: () -> Unit) {
    val context = LocalContext.current
    val destination = remember(courseId) {
        hewanClassroomUrl(BuildConfig.HEWAN_WEB_ORIGIN, courseId, BuildConfig.DEBUG)
    }
    var openFailed by remember(destination) { mutableStateOf(false) }
    Box(Modifier.fillMaxSize()) {
        CampusStageBackdrop(Modifier.matchParentSize())
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            CampusSceneBackButton(onBack, "返回")
            Column(
                Modifier.align(Alignment.CenterHorizontally).widthIn(max = 480.dp).fillMaxWidth()
                    .background(CampusNight.copy(alpha = .96f), RoundedCornerShape(20.dp)).padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Text("河湾学苑", color = CampusChalk, fontWeight = FontWeight.Bold, fontSize = 28.sp)
                Text("在物联网实验台探索课程，和同学一起观察、投票和讨论。",
                    color = CampusChalk, lineHeight = 24.sp)
                Text("将使用系统浏览器打开课堂。首次进入请在网页单独登录校园账号。",
                    color = CampusAmber, fontSize = 14.sp, lineHeight = 21.sp)
                if (destination == null) {
                    Text("课堂地址不可用，请检查 HEWAN_WEB_ORIGIN 配置或重新选择课程。", color = CampusChalk)
                } else {
                    Text(Uri.parse(destination).authority.orEmpty(), color = CampusChalk, fontSize = 13.sp)
                    CampusScenePrimaryButton(onClick = {
                        openFailed = false
                        try {
                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(destination)).apply {
                                addCategory(Intent.CATEGORY_BROWSABLE)
                            })
                        } catch (_: ActivityNotFoundException) {
                            openFailed = true
                        } catch (_: SecurityException) {
                            openFailed = true
                        }
                    }, modifier = Modifier.fillMaxWidth()) {
                        Text(if (courseId == null) "进入河湾学苑" else "进入本课程课堂")
                    }
                    if (openFailed) Text("无法打开浏览器，请检查浏览器设置后重试。", color = CampusChalk)
                }
            }
        }
    }
}
