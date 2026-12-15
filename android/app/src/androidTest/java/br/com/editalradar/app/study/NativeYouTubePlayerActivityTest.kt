package br.com.editalradar.app.study

import android.content.Intent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.Button
import android.widget.FrameLayout
import android.widget.TextView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNotSame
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
                val backButton =
                    findViewWithContentDescription(activity.window.decorView, "Voltar")
                        ?: error("O botão Voltar deve ter descrição acessível.")
                assertTrue("O botão Voltar deve receber foco de acessibilidade", backButton.isFocusable)
                assertTrue("O botão Voltar deve ser acionável", backButton.isClickable)
                val backNode = backButton.createAccessibilityNodeInfo()
                assertEquals("Voltar", backNode.contentDescription.toString())
                assertEquals(
                    "O controle Voltar deve ser anunciado semanticamente como botão",
                    Button::class.java.name,
                    backNode.className.toString(),
                )
                assertTrue("O botão Voltar deve aceitar foco de teclado", backButton.isFocusableInTouchMode)
                assertTrue(
                    "O botão Voltar deve ter alvo horizontal de pelo menos 48dp",
                    backButton.minimumWidth >= dp(context, 48),
                )
                assertTrue(
                    "O botão Voltar deve ter alvo vertical de pelo menos 48dp",
                    backButton.minimumHeight >= dp(context, 48),
                )

                val lessonTitle =
                    findTextView(activity.window.decorView, "Aula de teste")
                        ?: error("O título da videoaula deve estar disponível para acessibilidade.")
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                    assertTrue(
                        "O título da aula deve ser anunciado como cabeçalho para navegação por seções",
                        lessonTitle.createAccessibilityNodeInfo().isHeading,
                    )
                }

                val loadingStatus =
                    findTextView(activity.window.decorView, "Carregando videoaula...")
                        ?: error("O estado de carregamento deve estar disponível para acessibilidade.")
                assertEquals(
                    "As mudanças de estado devem ser anunciadas sem interromper a fala atual",
                    View.ACCESSIBILITY_LIVE_REGION_POLITE,
                    loadingStatus.accessibilityLiveRegion,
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

    @Test
    fun exposesRetryAsAccessibleControlAndAnnouncesRendererFailure() {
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
                val player =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView inicial não foi criada.")
                activity.handleRendererGone(player)

                val retryButton =
                    findRetryButton(activity.window.decorView)
                        ?: error("O botão de nova tentativa não foi exibido.")
                assertTrue("Tentar novamente deve receber foco", retryButton.isFocusable)
                assertTrue("Tentar novamente deve ser acionável", retryButton.isClickable)
                val retryNode = retryButton.createAccessibilityNodeInfo()
                assertEquals("Tentar novamente", retryNode.text.toString())
                assertEquals("Tentar novamente", retryNode.contentDescription.toString())
                assertTrue("Tentar novamente deve aceitar foco de teclado", retryButton.isFocusableInTouchMode)
                assertTrue(
                    "Tentar novamente deve ter alvo horizontal de pelo menos 48dp",
                    retryButton.minimumWidth >= dp(context, 48),
                )
                assertTrue(
                    "Tentar novamente deve ter alvo vertical de pelo menos 48dp",
                    retryButton.minimumHeight >= dp(context, 48),
                )

                val errorStatus =
                    findTextView(
                        activity.window.decorView,
                        "O player foi interrompido pelo Android. Tente reiniciar a videoaula.",
                    ) ?: error("A mensagem de erro deve estar disponível para acessibilidade.")
                assertEquals(
                    "A mensagem de erro deve ser anunciada pelo TalkBack",
                    View.ACCESSIBILITY_LIVE_REGION_POLITE,
                    errorStatus.accessibilityLiveRegion,
                )
                assertEquals(View.IMPORTANT_FOR_ACCESSIBILITY_YES, errorStatus.importantForAccessibility)
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun restoresWebViewNavigationStateAfterActivityRecreation() {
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
        var originalPlayer: WebView? = null
        var originalUrl: String? = null

        try {
            scenario.onActivity { activity ->
                val player =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView inicial não foi criada.")
                originalPlayer = player
                originalUrl = player.url
                assertNotNull("A WebView deve ter uma URL para salvar", originalUrl)
                assertTrue(
                    "A URL inicial deve ser o embed HTTPS oficial",
                    originalUrl?.startsWith("https://www.youtube.com/embed/") == true,
                )
            }

            scenario.recreate()

            scenario.onActivity { activity ->
                val restoredPlayer =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView não foi recriada com a Activity.")
                assertNotSame(
                    "A recriação da Activity deve criar uma nova instância de WebView",
                    originalPlayer,
                    restoredPlayer,
                )
                assertEquals(
                    "A navegação atual deve ser restaurada sem reiniciar em outro endereço",
                    originalUrl,
                    restoredPlayer.url,
                )
                assertTrue(
                    "A WebView restaurada deve continuar no host FrameLayout nativo",
                    restoredPlayer.parent is FrameLayout,
                )
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun rejectsInvalidVideoIntentsBeforeCreatingWebView() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val invalidIntents =
            listOf(
                Intent(context, NativeYouTubePlayerActivity::class.java),
                NativeYouTubePlayerActivity.createIntent(
                    context = context,
                    videoId = "",
                    title = "Aula",
                    subject = "Matéria",
                    topic = "Assunto",
                    channel = "Canal",
                ),
                NativeYouTubePlayerActivity.createIntent(
                    context = context,
                    videoId = "1234567890",
                    title = "Aula",
                    subject = "Matéria",
                    topic = "Assunto",
                    channel = "Canal",
                ),
                NativeYouTubePlayerActivity.createIntent(
                    context = context,
                    videoId = "123456789012",
                    title = "Aula",
                    subject = "Matéria",
                    topic = "Assunto",
                    channel = "Canal",
                ),
                NativeYouTubePlayerActivity.createIntent(
                    context = context,
                    videoId = "123456789!",
                    title = "Aula",
                    subject = "Matéria",
                    topic = "Assunto",
                    channel = "Canal",
                ),
            )

        invalidIntents.forEach { intent ->
            val monitor =
                instrumentation.addMonitor(
                    NativeYouTubePlayerActivity::class.java.name,
                    null,
                    false,
                )
            try {
                context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                val activity =
                    instrumentation.waitForMonitorWithTimeout(monitor, 5_000)
                        as? NativeYouTubePlayerActivity
                        ?: error("A Activity do player não foi iniciada para validar o Intent.")
                instrumentation.waitForIdleSync()

                assertTrue(
                    "A Activity deve encerrar imediatamente para um identificador inválido",
                    activity.isFinishing,
                )
                assertTrue(
                    "A WebView não pode ser criada quando o identificador é inválido",
                    findWebView(activity.window.decorView) == null,
                )
            } finally {
                instrumentation.removeMonitor(monitor)
            }
        }
    }

    @Test
    fun exitsFullscreenBeforeFinishingWhenHeaderBackButtonIsPressed() {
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
                val player =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView do player não foi criada.")
                val fullscreenView = FrameLayout(activity)
                var fullscreenCallbackInvoked = false
                val callback =
                    object : WebChromeClient.CustomViewCallback {
                        override fun onCustomViewHidden() {
                            fullscreenCallbackInvoked = true
                        }
                    }

                player.webChromeClient?.onShowCustomView(fullscreenView, callback)
                assertTrue(
                    "A superfície fullscreen deve ser anexada à janela",
                    fullscreenView.parent === activity.window.decorView,
                )

                val backButton =
                    findViewWithContentDescription(activity.window.decorView, "Voltar")
                        ?: error("O botão Voltar do cabeçalho não foi encontrado.")
                backButton.performClick()

                assertFalse(
                    "O primeiro toque deve sair do fullscreen sem fechar a Activity",
                    activity.isFinishing,
                )
                assertTrue(
                    "A superfície fullscreen deve ser removida",
                    fullscreenView.parent == null,
                )
                assertTrue(
                    "O callback do YouTube deve ser notificado ao sair do fullscreen",
                    fullscreenCallbackInvoked,
                )

                backButton.performClick()
                assertTrue(
                    "O segundo toque deve fechar a Activity após sair do fullscreen",
                    activity.isFinishing,
                )
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun exitsFullscreenAndReturnsToInlinePlayerWhenYouTubeHidesCustomView() {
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
                val player =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView do player não foi criada.")
                val inlineContainer = player.parent
                val fullscreenView = FrameLayout(activity)
                var fullscreenCallbackInvoked = false
                val callback =
                    object : WebChromeClient.CustomViewCallback {
                        override fun onCustomViewHidden() {
                            fullscreenCallbackInvoked = true
                        }
                    }
                val chromeClient =
                    player.webChromeClient
                        ?: error("O WebChromeClient do player não foi configurado.")

                chromeClient.onShowCustomView(fullscreenView, callback)

                assertTrue(
                    "A superfície de vídeo deve entrar na janela em fullscreen",
                    fullscreenView.parent === activity.window.decorView,
                )
                assertTrue(
                    "O player WebView deve permanecer montado no container inline durante fullscreen",
                    player.parent === inlineContainer,
                )

                chromeClient.onHideCustomView()

                assertTrue(
                    "A superfície fullscreen deve ser removida ao retornar ao inline",
                    fullscreenView.parent == null,
                )
                assertTrue(
                    "A mesma WebView deve permanecer no container inline original",
                    player.parent === inlineContainer,
                )
                assertTrue(
                    "A WebView inline deve continuar acessível na hierarquia da Activity",
                    findWebView(activity.window.decorView) === player,
                )
                assertTrue(
                    "O YouTube deve receber a confirmação de saída do fullscreen",
                    fullscreenCallbackInvoked,
                )
                assertFalse(
                    "Sair do fullscreen não deve fechar a Activity",
                    activity.isFinishing,
                )
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun recreatesWebViewAfterRendererGoneHandlerIsInvokedAndRetryIsPressed() {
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
                val failedPlayer =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView inicial não foi criada.")

                // Exercise the recovery handler directly; this does not crash Chromium's renderer.
                activity.handleRendererGone(failedPlayer)

                assertTrue(
                    "A WebView encerrada deve ser removida do host",
                    failedPlayer.parent == null,
                )
                val retryButton =
                    findRetryButton(activity.window.decorView)
                        ?: error("O botão de nova tentativa não foi exibido.")
                assertTrue(retryButton.visibility == View.VISIBLE)

                retryButton.performClick()

                val recoveredPlayer =
                    findWebView(activity.window.decorView)
                        ?: error("A nova WebView não foi criada após a tentativa.")
                assertNotSame(
                    "A recuperação deve criar uma instância nova da WebView",
                    failedPlayer,
                    recoveredPlayer,
                )
                assertTrue(
                    "A nova WebView deve voltar ao host nativo",
                    recoveredPlayer.parent is FrameLayout,
                )
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun showsNetworkErrorAndAllowsRetryWithANewWebView() {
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
                val failedPlayer =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView inicial não foi criada.")
                activity.handleMainFrameLoadFailure(failedPlayer, isMainFrame = true)

                val errorStatus =
                    findTextView(
                        activity.window.decorView,
                        "Não foi possível carregar o player. Verifique sua conexão e tente novamente.",
                    )
                assertNotNull("A falha de rede deve apresentar uma mensagem", errorStatus)
                assertEquals(View.VISIBLE, findRetryButton(activity.window.decorView)?.visibility)

                findRetryButton(activity.window.decorView)?.performClick()
                val retriedPlayer =
                    findWebView(activity.window.decorView)
                        ?: error("A nova WebView não foi criada após a falha de rede.")
                assertNotSame("Retry deve criar uma WebView nova", failedPlayer, retriedPlayer)
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun showsHttpErrorOnlyForTheMainFrameOrYouTubeResources() {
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
                val player =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView inicial não foi criada.")
                listOf(
                    "fonts.googleapis.com",
                    "evil-youtube.com",
                    "youtube.com.evil.example",
                    "evil-youtube-nocookie.com",
                    "evil-googlevideo.com",
                ).forEach { untrustedHost ->
                    activity.handlePlayerHttpFailure(
                        view = player,
                        isMainFrame = false,
                        host = untrustedHost,
                        statusCode = 503,
                    )
                    assertEquals(
                        "Host não oficial não deve ser classificado como recurso do YouTube: $untrustedHost",
                        View.GONE,
                        findRetryButton(activity.window.decorView)?.visibility,
                    )
                }

                activity.handlePlayerHttpFailure(
                    view = player,
                    isMainFrame = false,
                    host = "r1.googlevideo.com",
                    statusCode = 503,
                )
                assertEquals(
                    "Subdomínio oficial do Google Video deve ser reconhecido",
                    View.VISIBLE,
                    findRetryButton(activity.window.decorView)?.visibility,
                )
                findRetryButton(activity.window.decorView)?.visibility = View.GONE

                activity.handlePlayerHttpFailure(
                    view = player,
                    isMainFrame = false,
                    host = "www.youtube.com",
                    statusCode = 503,
                )
                assertEquals(
                    "Falha HTTP do YouTube deve oferecer retry",
                    View.VISIBLE,
                    findRetryButton(activity.window.decorView)?.visibility,
                )
                assertNotNull(
                    findTextView(
                        activity.window.decorView,
                        "O YouTube não conseguiu carregar esta videoaula.",
                    ),
                )
            }
        } finally {
            scenario.close()
        }
    }

    @Test
    fun showsTimeoutMessageAndStopsTheStalledWebView() {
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
                val stalledPlayer =
                    findWebView(activity.window.decorView)
                        ?: error("A WebView inicial não foi criada.")
                activity.handlePlayerLoadTimeout(stalledPlayer)

                assertNotNull(
                    findTextView(
                        activity.window.decorView,
                        "O player demorou mais que o esperado para carregar. Verifique sua conexão e tente novamente.",
                    ),
                )
                assertEquals(
                    "Timeout deve disponibilizar uma nova tentativa",
                    View.VISIBLE,
                    findRetryButton(activity.window.decorView)?.visibility,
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

    private fun findTextView(
        view: View,
        text: String,
    ): TextView? {
        if (view is TextView && view.text.toString() == text) return view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                findTextView(view.getChildAt(index), text)?.let { return it }
            }
        }
        return null
    }

    private fun dp(
        context: android.content.Context,
        value: Int,
    ): Int = (value * context.resources.displayMetrics.density).toInt()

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
