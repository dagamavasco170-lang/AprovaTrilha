package br.com.editalradar.app

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeEmailPasswordAuthTest {
    @Test
    fun undispatchedAuthCoroutineStartsCleanupBeforeScopeCancellation() {
        var entered = false
        var cleanedUp = false
        val scope = CoroutineScope(Job())

        val job =
            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                entered = true
                try {
                    awaitCancellation()
                } finally {
                    cleanedUp = true
                }
            }

        assertTrue(entered)
        job.cancel()
        assertTrue(cleanedUp)
        scope.cancel()
    }

    @Test
    fun submissionGateRejectsDuplicateOperationsUntilReleased() {
        val gate = NativeAuthSubmissionGate()

        assertTrue(gate.tryAcquire())
        assertFalse(gate.tryAcquire())

        gate.release()

        assertTrue(gate.tryAcquire())
    }

    @Test
    fun submissionGateCanBeReleasedAfterAnOperationFails() {
        val gate = NativeAuthSubmissionGate()

        assertTrue(gate.tryAcquire())
        try {
            throw IllegalStateException("simulated auth failure")
        } catch (_: IllegalStateException) {
            // The production coroutine releases the gate from its finally block.
        } finally {
            gate.release()
        }

        assertTrue(gate.tryAcquire())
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
