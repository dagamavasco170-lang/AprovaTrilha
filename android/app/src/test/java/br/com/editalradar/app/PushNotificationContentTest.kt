package br.com.editalradar.app

import org.junit.Assert.assertEquals
import org.junit.Test

class PushNotificationContentTest {
    @Test
    fun fallsBackToNotificationTitleWhenDataTitleIsBlank() {
        assertEquals(
            "Atualização oficial",
            resolvePushNotificationTitle(" ", "Atualização oficial"),
        )
    }

    @Test
    fun fallsBackToDefaultTitleWhenBothTitlesAreBlank() {
        assertEquals("Cerne Concursos", resolvePushNotificationTitle("", null))
    }

    @Test
    fun fallsBackToNotificationBodyWhenDataBodyIsBlank() {
        assertEquals(
            "Novo concurso disponível.",
            resolvePushNotificationBody("  ", "Novo concurso disponível."),
        )
    }

    @Test
    fun fallsBackToDefaultBodyWhenBothBodiesAreBlank() {
        assertEquals(
            "Há uma nova atualização no seu acompanhamento.",
            resolvePushNotificationBody("", null),
        )
    }

    @Test
    fun limitsNotificationContentToSupportedLengths() {
        assertEquals(90, resolvePushNotificationTitle("T".repeat(100), null).length)
        assertEquals(350, resolvePushNotificationBody("B".repeat(400), null).length)
    }
}
