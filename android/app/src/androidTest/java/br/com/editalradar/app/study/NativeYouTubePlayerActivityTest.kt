package br.com.editalradar.app.study

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeYouTubePlayerActivityTest {
    @Test
    fun hostsYouTubeWebViewDirectlyInNativeFrameLayoutAndSurvivesLifecycleTransitions() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val intent =
            NativeYouTubePlayerActivity.createIntent(
                context = context,
                videoId = "jotiPMGFOqo",
                title = "Aula de teste",
                subject = "Língua Portuguesa",
                topic = "Classes de palavras",
                channel = "Canal de concursos",
            )
        val scenario = ActivityScenario.launch<NativeYouTubePlayerActivity>(intent)

        try {
            scenario.onActivity { activity ->
                val player = findWebView(activity.window.decorView)
                assertNotNull("A Activity deve criar o player WebView", player)
                assertTrue(
                    "A WebView deve ser filha direta do host FrameLayout nativo",
                    player?.parent is FrameLayout,
                )
                assertFalse(player?.settings?.allowFileAccess ?: true)
                assertFalse(player?.settings?.allowContentAccess ?: true)
                assertTrue(
                    "O botão Voltar deve ter descrição acessível",
                    findViewWithContentDescription(activity.window.decorView, "Voltar") != null,
                )
            }

            scenario.moveToState(Lifecycle.State.STARTED)
            scenario.moveToState(Lifecycle.State.RESUMED)
            scenario.onActivity { activity ->
                assertNotNull(findWebView(activity.window.decorView))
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
