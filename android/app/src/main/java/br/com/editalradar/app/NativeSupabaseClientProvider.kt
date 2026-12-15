package br.com.editalradar.app

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.createSupabaseClient
import io.ktor.client.engine.okhttp.OkHttp
import java.net.URI

/**
 * Creates the native Supabase transport only when public client configuration
 * is present. Authentication and session ownership remain in the legacy WebView
 * until the dedicated native-auth migration step is implemented.
 */
internal object NativeSupabaseClientProvider {
    fun createOrNull(): SupabaseClient? {
        val url = BuildConfig.SUPABASE_URL.trim().trimEnd('/')
        val anonKey = BuildConfig.SUPABASE_ANON_KEY.trim()
        if (url.isEmpty() || anonKey.isEmpty()) return null

        val endpoint = runCatching { URI(url) }.getOrNull() ?: return null
        if (
            !endpoint.scheme.equals("https", ignoreCase = true) ||
            endpoint.host.isNullOrBlank() ||
            endpoint.userInfo != null ||
            endpoint.port !in setOf(-1, 443) ||
            endpoint.rawQuery != null ||
            endpoint.rawFragment != null
        ) {
            return null
        }

        return runCatching {
            createSupabaseClient(url, anonKey) {
                httpEngine = OkHttp.create()
            }
        }.getOrNull()
    }
}
