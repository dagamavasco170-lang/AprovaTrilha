package br.com.editalradar.app.study

import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeYouTubePlayerStatusAccessibilityTest {
    @Test
    fun announcesPlayerLoadFailureThroughAccessiblePoliteLiveRegion() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val scenario =
            ActivityScenario.launch<NativeYouTubePlayerActivity>(
                NativeYouTubePlayerActivity.createIntent(
                    context = context,
                    videoId = "jotiPMGFOqo",
                    title = "Aula de teste",
                    subject = "Língua Portuguesa",
                    topic = "Classes de palavras",
                    channel = "Canal de concursos",
                ),
            )

        try {
            scenario.onActivity { activity ->
                val player =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView inicial não foi criada.")
                activity.handleMainFrameLoadFailure(player, isMainFrame = true)

                val status =
                    findStatusView(
                        activity.window.decorView,
                        "Não foi possível carregar o player. Verifique sua conexão e tente novamente.",
                    )

                assertNotNull("A mensagem de erro deve estar disponível para acessibilidade", status)
                assertEquals(
                    "A mensagem de estado deve ser exposta à árvore de acessibilidade",
                    View.IMPORTANT_FOR_ACCESSIBILITY_YES,
                    status?.importantForAccessibility,
                )
                assertEquals(
                    "A mensagem deve ser anunciada sem interromper a fala atual",
                    View.ACCESSIBILITY_LIVE_REGION_POLITE,
                    status?.accessibilityLiveRegion,
                )
                assertTrue("A mensagem de erro deve estar visível", status?.isShown == true)
            }
        } finally {
            scenario.close()
        }
    }

    private fun findWebView(view: View): android.webkit.WebView? {
        if (view is android.webkit.WebView) return view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                findWebView(view.getChildAt(index))?.let { return it }
            }
        }
        return null
    }

    private fun findStatusView(
        view: View,
        message: String,
    ): TextView? {
        if (view is TextView && view.text.toString() == message) return view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                findStatusView(view.getChildAt(index), message)?.let { return it }
            }
        }
        return null
    }
}
