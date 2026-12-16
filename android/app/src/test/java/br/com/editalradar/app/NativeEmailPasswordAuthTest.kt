package br.com.editalradar.app

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeEmailPasswordAuthTest {
    @Test
    fun trimsEmailWithoutChangingPassword() {
        val credentials = validateEmailPassword("  pessoa@example.com  ", " senha com espaços ")

        assertEquals("pessoa@example.com", credentials.email)
        assertEquals(" senha com espaços ", credentials.password)
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsMalformedEmail() {
        validateEmailPassword("email-invalido", "senha-segura")
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsBlankPassword() {
        validateEmailPassword("pessoa@example.com", "   ")
    }
}
