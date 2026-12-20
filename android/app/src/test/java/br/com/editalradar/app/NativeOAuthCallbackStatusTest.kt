package br.com.editalradar.app

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeOAuthCallbackStatusTest {
    @Test
    fun callbackAcknowledgementDoesNotClaimAuthenticationSucceeded() {
        assertEquals(
            "Retorno do Google recebido. Aguardando confirmação da sessão...",
            GOOGLE_CALLBACK_PENDING_STATUS_MESSAGE,
        )
    }
}
