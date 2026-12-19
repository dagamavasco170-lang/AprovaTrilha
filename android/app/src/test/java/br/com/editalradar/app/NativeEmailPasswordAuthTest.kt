package br.com.editalradar.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeEmailPasswordAuthTest {
    @Test
    fun submissionGateRejectsDuplicateOperationsUntilReleased() {
        val gate = NativeAuthSubmissionGate()

        assertTrue(gate.tryAcquire())
        assertFalse(gate.tryAcquire())

        gate.release()

        assertEquals(true, gate.tryAcquire())
    }

    @Test
    fun submissionGateCanBeReleasedAfterAnOperationFails() {
        val gate = NativeAuthSubmissionGate()

        assertEquals(true, gate.tryAcquire())
        try {
            throw IllegalStateException("simulated auth failure")
        } catch (_: IllegalStateException) {
            gate.release()
        }

        assertEquals(true, gate.tryAcquire())
    }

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
