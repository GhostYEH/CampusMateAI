package com.example.campusai.data.remote

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 课程上下文传递的合约测试：
 * - ChatRequest 的 course_id 必须以 "course_id" 序列化，且 null 时不写到线上。
 */
class CourseChatContextContractTest {
    private val moshi = Moshi.Builder().addLast(KotlinJsonAdapterFactory()).build()

    @Test
    fun `courseId serializes as course_id`() {
        val request = ChatRequest(message = "请讲解链表", course_id = "course-42")
        val json = moshi.adapter(ChatRequest::class.java).toJson(request)
        assertTrue("course_id 必须按后端字段名序列化: $json", json.contains("\"course_id\":\"course-42\""))
    }

    @Test
    fun `null courseId is omitted from wire payload`() {
        val request = ChatRequest(message = "普通问题")
        val json = moshi.adapter(ChatRequest::class.java).toJson(request)
        assertFalse("null course_id 不应写入线上 payload: $json", json.contains("course_id"))
    }

    @Test
    fun `streamChat style request carries course_id`() {
        // 与 AppRepository.streamChat 构建的请求保持一致，验证 courseId 会沿用到线上字段。
        val asSent = ChatRequest(
            message = "问课程",
            session_id = "android-test",
            stream = true,
            course_id = "course-13",
        )
        val json = moshi.adapter(ChatRequest::class.java).toJson(asSent)
        assertTrue(json.contains("\"course_id\":\"course-13\""))
        assertTrue(json.contains("\"stream\":true"))
    }
}
