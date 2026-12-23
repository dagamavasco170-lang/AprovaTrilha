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
    fun replacesLegacyProductBrandInPushTitles() {
        assertEquals(
            "Teste de notificações do AprovaTrilha",
            resolvePushNotificationTitle("Teste de notificações do EditalRadar", null),
        )
    }

    @Test
    fun fallsBackToDefaultTitleWhenBothTitlesAreBlank() {
        assertEquals("AprovaTrilha", resolvePushNotificationTitle("", null))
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
