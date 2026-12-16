package br.com.editalradar.app

import android.content.Context
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.createSupabaseClient
import io.ktor.client.engine.okhttp.OkHttp
import java.net.URI

/**
 * Creates one process-wide native Supabase client when public configuration
 * is present. Auth owns only the encrypted native session; the legacy WebView
 * authentication flow remains unchanged until its replacement is validated.
 */
internal object NativeSupabaseClientProvider {
    @Volatile
    private var cachedClient: SupabaseClient? = null

    fun createOrNull(context: Context): SupabaseClient? {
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

        cachedClient?.let { return it }
        return synchronized(this) {
            cachedClient ?: runCatching {
                createSupabaseClient(url, anonKey) {
                    httpEngine = OkHttp.create()
                    install(Auth) {
                        sessionManager =
                            NativeSupabaseSessionManager(
                                NativeSessionStorage(context.applicationContext),
                            )
                        alwaysAutoRefresh = true
                        autoLoadFromStorage = true
                        autoSaveToStorage = true
                        enableLifecycleCallbacks = true
                    }
                }
            }.getOrNull()?.also { cachedClient = it }
        }
    }
}
