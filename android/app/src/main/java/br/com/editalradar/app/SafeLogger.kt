package br.com.editalradar.app

import android.util.Log

/**
 * Centralized Android logging for messages that may contain user-controlled data.
 * Release builds never emit throwable messages or stack traces.
 */
internal object SafeLogger {
    private val sensitiveAssignment =
        Regex(
            "(?i)(access[_-]?token|refresh[_-]?token|id[_-]?token|authorization|api[_-]?key|fcm[_-]?token|password|passwd|secret|code|state)\\s*[:=]\\s*([^\\s,;&]+)",
        )
    private val bearerToken = Regex("(?i)\\bBearer\\s+[A-Za-z0-9._~+/-]+=*")
    private val jwt = Regex("\\beyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\b")
    private val email = Regex("(?i)\\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}\\b")
    private val sensitiveQuery =
        Regex(
            "(?i)([?&](?:access_token|refresh_token|id_token|token|code|state|api_key|key|password)=)[^&#\\s]+",
        )

    fun i(
        tag: String,
        message: String,
    ) {
        Log.i(tag.take(23), sanitize(message))
    }

    fun w(
        tag: String,
        message: String,
        throwable: Throwable? = null,
    ) {
        val safeMessage = sanitize(message)
        if (BuildConfig.DEBUG && throwable != null) {
            Log.w(tag.take(23), safeMessage, throwable)
        } else {
            Log.w(tag.take(23), safeMessage)
        }
    }

    fun e(
        tag: String,
        message: String,
        throwable: Throwable? = null,
    ) {
        val safeMessage = sanitize(message)
        if (BuildConfig.DEBUG && throwable != null) {
            Log.e(tag.take(23), safeMessage, throwable)
        } else {
            Log.e(tag.take(23), safeMessage)
        }
    }

    internal fun sanitize(message: String): String =
        message
            .replace(bearerToken, "Bearer [REDACTED]")
            .replace(jwt, "[REDACTED_JWT]")
            .replace(email, "[REDACTED_EMAIL]")
            .replace(sensitiveAssignment) { match ->
                "${match.groupValues[1]}=[REDACTED]"
            }.replace(sensitiveQuery) { match ->
                "${match.groupValues[1]}[REDACTED]"
            }.take(500)
}
