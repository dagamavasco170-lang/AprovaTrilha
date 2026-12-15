package br.com.editalradar.app

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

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
        val session = """{"access_token":"sensitive-access-token","refresh_token":"sensitive-refresh-token"}"""

        storage.save(session)

        val persisted = context.getSharedPreferences("native_auth_session", Context.MODE_PRIVATE)
            .getString("encrypted_session", null)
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
    fun clearRemovesPersistedSessionAndKey() {
        storage.save("session-to-clear")

        storage.clear()

        assertNull(storage.load())
        assertNull(
            context.getSharedPreferences("native_auth_session", Context.MODE_PRIVATE)
                .getString("encrypted_session", null),
        )
    }

    @Test
    fun corruptedCiphertextFailsClosedAndAllowsFreshSession() {
        context.getSharedPreferences("native_auth_session", Context.MODE_PRIVATE)
            .edit()
            .putString("encrypted_session", "not-valid-base64-session")
            .commit()

        assertNull(storage.load())

        storage.save("fresh-session")
        assertEquals("fresh-session", storage.load())
    }
}
