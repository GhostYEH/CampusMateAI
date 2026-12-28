package com.example.campusai.ui.screens.courses

import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class HewanClassroomUrlTest {
    @Test fun bothRoutesPreserveOpaqueIdsWithoutPassingCredentials() {
        val origin = "https://study.example.org:9443/"
        assertEquals(origin + "classroom", hewanClassroomUrl(origin, null, false))
        val id = "地理课/第 1 章?test=1#x%"
        val url = requireNotNull(hewanClassroomUrl(origin, id, false)).toHttpUrl()
        assertEquals(listOf("courses", id, "classroom"), url.pathSegments)
        assertNull(url.query)
        assertNull(url.fragment)
        assertEquals("", url.username)
        assertEquals("", url.password)
    }

    @Test fun rejectNonOriginsAndUnusableCourseIds() {
        for (origin in listOf("file:///x", "javascript:alert(1)", "https://user:pass@example.org",
            "https://study.example.org/path", "https://study.example.org?token=x", "https://study.example.org#x")
        ) assertNull(hewanClassroomUrl(origin, null, true))
        for (id in listOf("", ".", "..", "a\nb", "a\\b")) assertNull(hewanClassroomUrl("https://study.example.org", id, false))
    }

    @Test fun onlyLocalDebugAddressesMayUseHttp() {
        assertNull(hewanClassroomUrl("", null, false))
        assertNull(hewanClassroomUrl("http://study.example.org", null, false))
        assertNull(hewanClassroomUrl("http://study.example.org", null, true))
        assertNull(hewanClassroomUrl("http://127.0.0.1:5174", null, false))
        assertEquals("http://127.0.0.1:5174/classroom", hewanClassroomUrl("http://127.0.0.1:5174", null, true))
        assertEquals("http://10.0.2.2:5174/classroom", hewanClassroomUrl("", null, true))
    }
}
