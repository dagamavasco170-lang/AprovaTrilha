package br.com.editalradar.app

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertExists
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasRole
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNode
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class NativeHeaderAccessibilityTest {
    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun connectionStatusAnnouncesCurrentMessageAndRemainsRetryable() {
        val statusText = "Sem conexão. O conteúdo salvo continua disponível."
        val contentDescription =
            "Estado atual: $statusText Toque para tentar novamente."
        val state =
            NativeHeaderState().apply {
                this.statusText = statusText
            }
        var retryCount = 0

        composeRule.setContent {
            EditalRadarNativeHeader(
                state = state,
                onRetry = { retryCount += 1 },
                onUpdate = {},
            )
        }

        composeRule.onNodeWithText(statusText, useUnmergedTree = true).assertIsDisplayed()

        val statusNode =
            composeRule.onNode(
                hasContentDescription(contentDescription) and
                    hasClickAction() and
                    hasRole(Role.Button),
                useUnmergedTree = true,
            )
        statusNode.assertExists()
        statusNode.performClick()

        assertEquals(1, retryCount)
    }
}
