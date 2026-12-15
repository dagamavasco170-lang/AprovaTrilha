package br.com.editalradar.app.study

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.Button
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeYouTubePlayerAccessibilityActionTest {
    @Test
    fun backButtonExposesWorkingAccessibilityClickAction() {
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
                val backButton =
                    findViewWithContentDescription(activity.window.decorView, "Voltar")
                        ?: error("O botão Voltar não foi encontrado.")
                assertTrue(
                    "O botão Voltar deve aceitar a ação de clique de serviços de acessibilidade",
                    backButton.performAccessibilityAction(
                        android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK,
                        null,
                    ),
                )
                assertTrue("A ação acessível de Voltar deve fechar a Activity", activity.isFinishing)
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun retryButtonExposesWorkingAccessibilityClickAction() {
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
                val failedPlayer =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView inicial não foi criada.")
                activity.handleRendererGone(failedPlayer)

                val retryButton =
                    findRetryButton(activity.window.decorView)
                        ?: error("O botão Tentar novamente não foi encontrado.")
                assertTrue(
                    "Tentar novamente deve aceitar a ação de clique de serviços de acessibilidade",
                    retryButton.performAccessibilityAction(
                        android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK,
                        null,
                    ),
                )

                val recoveredPlayer =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView não foi recriada pela ação acessível.")
                assertNotSame(
                    "A ação acessível deve criar uma WebView nova",
                    failedPlayer,
                    recoveredPlayer,
                )
            }
        } finally {
            scenario.close()
        }
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                findWebView(view.getChildAt(index))?.let { return it }
            }
        }
        return null
    }

    private fun findRetryButton(view: View): Button? {
        if (view is Button && view.text == "Tentar novamente") return view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                findRetryButton(view.getChildAt(index))?.let { return it }
            }
        }
        return null
    }

    private fun findViewWithContentDescription(
        view: View,
        description: String,
    ): View? {
        if (view.contentDescription == description) return view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                findViewWithContentDescription(view.getChildAt(index), description)?.let { return it }
            }
        }
        return null
    }
}
