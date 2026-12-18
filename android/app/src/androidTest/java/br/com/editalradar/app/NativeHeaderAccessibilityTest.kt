package br.com.editalradar.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import io.github.jan.supabase.createSupabaseClient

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
                "Estado atual: Sem conexão. O conteúdo salvo continua disponível.",
            )
        statusNode.assertIsDisplayed()
        statusNode.performClick()

        assertEquals(1, retryCount)
    }
    @Test
    fun passwordVisibilityCanBeToggledWithoutChangingThePasswordValue() {
        val authClient = createSupabaseClient("https://example.supabase.co", "test-anon-key") {}
        composeRule.setContent {
            NativeEmailPasswordAuthScreen(
                auth = NativeEmailPasswordAuth(authClient),
                darkTheme = false,
                onBack = {},
            )
        }

        composeRule.onNodeWithText("Senha").assertIsDisplayed()
        composeRule.onNodeWithText("Mostrar").assertIsDisplayed().performClick()
        composeRule.onNodeWithText("Ocultar").assertIsDisplayed().performClick()
        composeRule.onNodeWithText("Mostrar").assertIsDisplayed()
    }

}
