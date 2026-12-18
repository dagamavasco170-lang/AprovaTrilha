package br.com.editalradar.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SafeLoggerTest {
    @Test
    fun redactsBearerTokensAndJwtValues() {
        val message =
            "Authorization: Bearer abc.def.ghi " +
                "session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturevalue"

        val sanitized = SafeLogger.sanitize(message)

        assertFalse(sanitized.contains("abc.def.ghi"))
        assertFalse(sanitized.contains("eyJhbGciOiJIUzI1NiJ9"))
        assertTrue(sanitized.contains("Bearer [REDACTED]"))
        assertTrue(sanitized.contains("[REDACTED_JWT]"))
    }

    @Test
    fun redactsSensitiveAssignmentsWithoutChangingTheirKeys() {
        val sanitized =
            SafeLogger.sanitize(
                "access_token=access-secret refresh-token:refresh-secret " +
                    "fcm_token=fcm-secret password=hunter2",
            )

        assertTrue(sanitized.contains("access_token=[REDACTED]"))
        assertTrue(sanitized.contains("refresh-token=[REDACTED]"))
        assertTrue(sanitized.contains("fcm_token=[REDACTED]"))
        assertTrue(sanitized.contains("password=[REDACTED]"))
        assertFalse(sanitized.contains("access-secret"))
        assertFalse(sanitized.contains("refresh-secret"))
        assertFalse(sanitized.contains("fcm-secret"))
        assertFalse(sanitized.contains("hunter2"))
    }

    @Test
    fun redactsEmailsAndSensitiveQueryParameters() {
        val sanitized =
            SafeLogger.sanitize(
                "User person@example.com returned /callback?code=oauth-secret&state=state-secret",
            )

        assertTrue(sanitized.contains("[REDACTED_EMAIL]"))
        assertTrue(sanitized.contains("?code=[REDACTED]"))
        assertTrue(sanitized.contains("&state=[REDACTED]"))
        assertFalse(sanitized.contains("person@example.com"))
        assertFalse(sanitized.contains("oauth-secret"))
        assertFalse(sanitized.contains("state-secret"))
    }

    @Test
    fun preservesOrdinaryMessagesAndCapsTheirLength() {
        assertEquals("WebView loaded successfully", SafeLogger.sanitize("WebView loaded successfully"))
        assertEquals(500, SafeLogger.sanitize("x".repeat(600)).length)
    }
}
