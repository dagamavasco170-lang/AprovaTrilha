package br.com.editalradar.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import io.github.jan.supabase.auth.SessionManager
import io.github.jan.supabase.auth.exception.NoSessionFoundException
import io.github.jan.supabase.auth.user.UserSession
import kotlinx.serialization.SerializationException
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.BadPaddingException
import javax.crypto.Cipher
import javax.crypto.IllegalBlockSizeException
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Encrypted persistence primitive for the future native Supabase Auth session.
 *
 * Only ciphertext is written to private preferences. The AES key is generated
 * and retained by Android Keystore and is never exported from the device.
 * This class deliberately does not own or serialize Supabase session objects.
 */
internal class NativeSessionStorage(
    context: Context,
) {
    private val preferences =
        context.applicationContext.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)

    @Synchronized
    fun save(serializedSession: String) {
        require(serializedSession.isNotBlank()) { "A sessão não pode estar vazia." }

        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val encrypted = cipher.doFinal(serializedSession.toByteArray(StandardCharsets.UTF_8))
        val payload =
            ByteBuffer
                .allocate(cipher.iv.size + encrypted.size)
                .put(cipher.iv)
                .put(encrypted)
                .array()
        val encoded = Base64.encodeToString(payload, Base64.NO_WRAP)

        check(
            preferences
                .edit()
                .putString(SESSION_KEY, encoded)
                .commit(),
        ) {
            "Não foi possível persistir a sessão criptografada."
        }
    }

    @Synchronized
    fun load(): String? {
        val encoded = preferences.getString(SESSION_KEY, null) ?: return null
        val payload =
            try {
                Base64.decode(encoded, Base64.NO_WRAP)
            } catch (error: IllegalArgumentException) {
                discardInvalidSession()
                return null
            }

        if (payload.size <= GCM_IV_LENGTH_BYTES) {
            discardInvalidSession()
            return null
        }

        val buffer = ByteBuffer.wrap(payload)
        val iv = ByteArray(GCM_IV_LENGTH_BYTES)
        buffer.get(iv)
        val encrypted = ByteArray(buffer.remaining())
        buffer.get(encrypted)

        // Keystore access and cipher initialization failures are operational errors,
        // not evidence that the persisted session is corrupt.
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(
            Cipher.DECRYPT_MODE,
            getOrCreateKey(),
            GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv),
        )
        val decrypted =
            try {
                cipher.doFinal(encrypted)
            } catch (error: BadPaddingException) {
                discardInvalidSession()
                return null
            } catch (error: IllegalBlockSizeException) {
                discardInvalidSession()
                return null
            }

        val session = String(decrypted, StandardCharsets.UTF_8)
        if (session.isBlank()) {
            discardInvalidSession()
            return null
        }
        return session
    }

    @Synchronized
    fun clear() {
        check(
            preferences
                .edit()
                .remove(SESSION_KEY)
                .commit(),
        ) {
            "Não foi possível remover a sessão persistida."
        }
        deleteKey()
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEY_STORE).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEY_STORE)
        generator.init(
            KeyGenParameterSpec
                .Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .setKeySize(KEY_SIZE_BITS)
                .build(),
        )
        return generator.generateKey()
    }

    private fun discardInvalidSession() {
        check(
            preferences
                .edit()
                .remove(SESSION_KEY)
                .commit(),
        ) {
            "Não foi possível descartar a sessão inválida."
        }
        deleteKey()
    }

    private fun deleteKey() {
        val keyStore = KeyStore.getInstance(ANDROID_KEY_STORE).apply { load(null) }
        if (keyStore.containsAlias(KEY_ALIAS)) {
            keyStore.deleteEntry(KEY_ALIAS)
        }
    }

    private companion object {
        const val ANDROID_KEY_STORE = "AndroidKeyStore"
        const val KEY_ALIAS = "editalradar.native.auth.session"
        const val PREFERENCES_NAME = "native_auth_session"
        const val SESSION_KEY = "encrypted_session"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val KEY_SIZE_BITS = 256
        const val GCM_IV_LENGTH_BYTES = 12
        const val GCM_TAG_LENGTH_BITS = 128
    }
}

/** Bridges Supabase Auth session lifecycle to the encrypted Android Keystore storage. */
internal class NativeSupabaseSessionManager(
    private val storage: NativeSessionStorage,
) : SessionManager {
    private val json = Json { encodeDefaults = true }

    override suspend fun saveSession(session: UserSession) {
        storage.save(json.encodeToString(session))
    }

    override suspend fun loadSession(): UserSession =
        loadSessionOrNull() ?: throw NoSessionFoundException()

    // Do not inherit the SDK default that swallows every exception: Keystore
    // failures must remain distinguishable from an absent/corrupt session.
    override suspend fun loadSessionOrNull(): UserSession? {
        val serialized = storage.load() ?: return null
        return try {
            json.decodeFromString<UserSession>(serialized)
        } catch (error: SerializationException) {
            storage.clear()
            null
        }
    }

    override suspend fun deleteSession() {
        storage.clear()
    }
}
