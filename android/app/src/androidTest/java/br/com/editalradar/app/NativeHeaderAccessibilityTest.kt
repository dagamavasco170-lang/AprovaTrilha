package br.com.editalradar.app

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class NativeHeaderAccessibilityTest {
    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun connectionStatusAnnouncesCurrentMessageAndRemainsRetryable() {
        val state =
            NativeHeaderState().apply {
                statusText = "Sem conexão. O conteúdo salvo continua disponível."
            }
        var retryCount = 0

        composeRule.setContent {
            EditalRadarNativeHeader(
                state = state,
                onRetry = { retryCount += 1 },
                onUpdate = {},
            )
        }

        val statusNode =
            composeRule.onNodeWithContentDescription(
                "Estado atual: Sem conexão. O conteúdo salvo continua disponível. " +
                    "Toque para tentar novamente.",
            )
        statusNode.assertIsDisplayed()
        statusNode.assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
        statusNode.performClick()

        assertEquals(1, retryCount)
    }
}
