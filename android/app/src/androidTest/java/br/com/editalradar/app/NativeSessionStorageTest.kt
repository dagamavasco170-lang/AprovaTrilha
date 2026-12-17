package br.com.editalradar.app

import android.content.Context
import android.util.Base64
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jan.supabase.auth.user.UserSession
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.security.KeyStore

@RunWith(AndroidJUnit4::class)
class NativeSessionStorageTest {
    private val context
        get() = InstrumentationRegistry.getInstrumentation().targetContext
    private lateinit var storage: NativeSessionStorage

    @Before
    fun setUp() {
        storage = NativeSessionStorage(context)
        storage.clear()
    }

    @After
    fun tearDown() {
        storage.clear()
    }

    @Test
    fun savesOnlyCiphertextAndRestoresSession() {
        val session =
            """{"access_token":"sensitive-access-token","refresh_token":"sensitive-refresh-token"}"""

        storage.save(session)

        val persisted = sessionPreferences().getString(SESSION_KEY, null)
        assertEquals(session, storage.load())
        assertNotNull(persisted)
        val ciphertext = requireNotNull(persisted)
        assertFalse(ciphertext.contains("sensitive-access-token"))
        assertFalse(ciphertext.contains("sensitive-refresh-token"))
    }

    @Test
    fun overwritesPreviousSession() {
        storage.save("first-session")
        storage.save("second-session")

        assertEquals("second-session", storage.load())
    }

    @Test
    fun clearRemovesPersistedSessionAndKeystoreKey() {
        storage.save("session-to-clear")

        storage.clear()

        assertNull(storage.load())
        assertNull(sessionPreferences().getString(SESSION_KEY, null))
        assertFalse(sessionKeyStore().containsAlias(KEY_ALIAS))
    }

    @Test
    fun malformedCiphertextFailsClosedAndAllowsFreshSession() {
        sessionPreferences()
            .edit()
            .putString(SESSION_KEY, "not-valid-base64-session")
            .commit()

        assertNull(storage.load())
        assertNull(sessionPreferences().getString(SESSION_KEY, null))
        assertFalse(sessionKeyStore().containsAlias(KEY_ALIAS))

        storage.save("fresh-session")
        assertEquals("fresh-session", storage.load())
    }

    @Test
    fun tamperedAuthenticatedCiphertextFailsClosed() {
        storage.save("session-that-must-not-be-restored")
        val encoded = requireNotNull(sessionPreferences().getString(SESSION_KEY, null))
        val payload = Base64.decode(encoded, Base64.NO_WRAP)
        payload[payload.lastIndex] = (payload.last().toInt() xor 0x01).toByte()
        sessionPreferences()
            .edit()
            .putString(SESSION_KEY, Base64.encodeToString(payload, Base64.NO_WRAP))
            .commit()

        assertNull(storage.load())
        assertNull(sessionPreferences().getString(SESSION_KEY, null))
        assertFalse(sessionKeyStore().containsAlias(KEY_ALIAS))
    }

    @Test
    fun supabaseSessionManagerEncryptsRestoresAndDeletesSession() =
        runBlocking {
            val manager = NativeSupabaseSessionManager(storage)
            val session =
                UserSession(
                    accessToken = "native-access-token",
                    refreshToken = "native-refresh-token",
                    expiresIn = 3600L,
                    tokenType = "Bearer",
                )

            manager.saveSession(session)

            val persisted = requireNotNull(sessionPreferences().getString(SESSION_KEY, null))
            assertFalse(persisted.contains("native-access-token"))
            assertFalse(persisted.contains("native-refresh-token"))
            assertEquals(session, manager.loadSession())

            manager.deleteSession()

            assertNull(manager.loadSessionOrNull())
            assertNull(sessionPreferences().getString(SESSION_KEY, null))
            assertFalse(sessionKeyStore().containsAlias(KEY_ALIAS))
        }

    @Test
    fun supabaseSessionManagerDiscardsMalformedSerializedSession() =
        runBlocking {
            val manager = NativeSupabaseSessionManager(storage)
            storage.save("not-a-valid-session-json")

            assertNull(manager.loadSessionOrNull())

            assertNull(sessionPreferences().getString(SESSION_KEY, null))
            assertFalse(sessionKeyStore().containsAlias(KEY_ALIAS))
        }

    @Test
    fun supabaseSessionManagerRestoresSessionAfterStorageManagerRecreation() =
        runBlocking {
            val session =
                UserSession(
                    accessToken = "restored-access-token",
                    refreshToken = "restored-refresh-token",
                    expiresIn = 3600L,
                    tokenType = "Bearer",
                )
            NativeSupabaseSessionManager(storage).saveSession(session)

            val recreatedManager = NativeSupabaseSessionManager(NativeSessionStorage(context))

            assertEquals(session, recreatedManager.loadSession())
        }

    private fun sessionPreferences() = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)

    private fun sessionKeyStore() = KeyStore.getInstance(ANDROID_KEY_STORE).apply { load(null) }

    private companion object {
        const val ANDROID_KEY_STORE = "AndroidKeyStore"
        const val KEY_ALIAS = "editalradar.native.auth.session"
        const val PREFERENCES_NAME = "native_auth_session"
        const val SESSION_KEY = "encrypted_session"
    }
}
