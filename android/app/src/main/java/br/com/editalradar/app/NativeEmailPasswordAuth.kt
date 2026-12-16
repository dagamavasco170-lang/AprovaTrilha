package br.com.editalradar.app

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import java.util.regex.Pattern

/**
 * Native email/password entry point. Auth-kt persists successful sessions through
 * NativeSupabaseSessionManager; the legacy WebView authentication remains untouched.
 */
internal class NativeEmailPasswordAuth(
    private val client: SupabaseClient,
) {
    suspend fun signIn(
        email: String,
        password: String,
    ) {
        val credentials = validateEmailPassword(email, password)
        client.auth.signInWith(Email) {
            this.email = credentials.email
            this.password = credentials.password
        }
    }

    /**
     * Supabase may require email confirmation before the new account receives a session.
     * The caller must not assume sign-up always authenticates the user immediately.
     */
    suspend fun signUp(
        email: String,
        password: String,
    ) {
        val credentials = validateEmailPassword(email, password)
        client.auth.signUpWith(Email) {
            this.email = credentials.email
            this.password = credentials.password
        }
    }

    /** Auth-kt invokes the configured SessionManager to remove the encrypted session. */
    suspend fun signOut() {
        client.auth.signOut()
    }
}

private val emailPattern = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

internal data class NativeEmailPasswordCredentials(
    val email: String,
    val password: String,
)

internal fun validateEmailPassword(
    email: String,
    password: String,
): NativeEmailPasswordCredentials {
    val normalizedEmail = email.trim()
    require(emailPattern.matcher(normalizedEmail).matches()) {
        "Informe um endereço de e-mail válido."
    }
    require(password.isNotBlank()) {
        "Informe a senha."
    }
    return NativeEmailPasswordCredentials(normalizedEmail, password)
}
