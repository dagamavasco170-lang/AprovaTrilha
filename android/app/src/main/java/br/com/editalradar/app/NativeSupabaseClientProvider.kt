package br.com.editalradar.app

import android.content.Context
import android.content.Intent
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.FlowType
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.handleDeeplinks
import io.github.jan.supabase.auth.providers.Google
import io.github.jan.supabase.auth.status.SessionStatus
import io.github.jan.supabase.createSupabaseClient
import io.ktor.client.engine.okhttp.OkHttp
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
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
            cachedClient ?: createSupabaseClient(url, anonKey) {
                httpEngine = OkHttp.create()
                install(Auth) {
                    host = "native-auth-callback"
                    scheme = "editalradar"
                    flowType = FlowType.PKCE
                    sessionManager =
                        NativeSupabaseSessionManager(
                            NativeSessionStorage(context.applicationContext),
                        )
                    alwaysAutoRefresh = true
                    autoLoadFromStorage = true
                    autoSaveToStorage = true
                    enableLifecycleCallbacks = true
                }
            }.also { cachedClient = it }
        }
    }

    fun sessionStatus(): Flow<SessionStatus?> = cachedClient?.auth?.sessionStatus ?: flowOf(null)

    suspend fun signInWithGoogle() {
        val client = cachedClient ?: error("Cliente Supabase nativo indisponível.")
        client.auth.signInWith(Google) {
            scopes.add("email")
        }
    }

    fun isNativeOAuthCallback(intent: Intent): Boolean {
        val uri = intent.data ?: return false
        return intent.action == Intent.ACTION_VIEW &&
            uri.scheme.equals("editalradar", ignoreCase = true) &&
            uri.host.equals("native-auth-callback", ignoreCase = true) &&
            uri.encodedUserInfo == null &&
            uri.port == -1 &&
            (uri.path.orEmpty().isEmpty() || uri.path == "/")
    }

    fun handleDeeplink(intent: Intent): Boolean {
        if (!isNativeOAuthCallback(intent)) return false
        val client = cachedClient ?: return false
        client.handleDeeplinks(intent)
        return true
    }
}
