package br.com.editalradar.app.study

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import br.com.editalradar.app.SafeLogger
import br.com.editalradar.app.YouTubeEmbedNavigationPolicy

private const val PLAYER_LOG_TAG = "EditalRadarYouTube"
private const val EXTRA_VIDEO_ID = "br.com.editalradar.app.study.EXTRA_VIDEO_ID"
private const val EXTRA_VIDEO_TITLE = "br.com.editalradar.app.study.EXTRA_VIDEO_TITLE"
private const val EXTRA_VIDEO_SUBJECT = "br.com.editalradar.app.study.EXTRA_VIDEO_SUBJECT"
private const val EXTRA_VIDEO_TOPIC = "br.com.editalradar.app.study.EXTRA_VIDEO_TOPIC"
private const val EXTRA_VIDEO_CHANNEL = "br.com.editalradar.app.study.EXTRA_VIDEO_CHANNEL"
private const val PLAYER_TIMEOUT_MESSAGE =
    "O player demorou mais que o esperado para carregar. Verifique sua conexão e tente novamente."

/**
 * Hosts the YouTube WebView directly in the native Activity view hierarchy.
 *
 * Compose remains responsible for the lesson catalog; this Activity owns the
 * WebView, its renderer, fullscreen surface and lifecycle independently.
 */
class NativeYouTubePlayerActivity : ComponentActivity() {
    companion object {
        fun createIntent(
            context: Context,
            videoId: String,
            title: String,
            subject: String,
            topic: String,
            channel: String,
        ): Intent =
            Intent(context, NativeYouTubePlayerActivity::class.java).apply {
                putExtra(EXTRA_VIDEO_ID, videoId)
                putExtra(EXTRA_VIDEO_TITLE, title)
                putExtra(EXTRA_VIDEO_SUBJECT, subject)
                putExtra(EXTRA_VIDEO_TOPIC, topic)
                putExtra(EXTRA_VIDEO_CHANNEL, channel)
            }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private lateinit var videoContainer: FrameLayout
    private lateinit var statusView: TextView
    private lateinit var retryButton: Button
    private var playerWebView: WebView? = null
    private var fullscreenController: YouTubeFullscreenController? = null
    private var isFullscreen = false
    private var loadStartedAt = 0L
    private var loadMonitor: Runnable? = null
    private var videoId = ""
    private var videoTitle = ""
    private var videoSubtitle = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        videoId = intent.getStringExtra(EXTRA_VIDEO_ID).orEmpty()
        videoTitle = intent.getStringExtra(EXTRA_VIDEO_TITLE).orEmpty()
        videoSubtitle =
            listOf(
                intent.getStringExtra(EXTRA_VIDEO_SUBJECT),
                intent.getStringExtra(EXTRA_VIDEO_TOPIC),
                intent.getStringExtra(EXTRA_VIDEO_CHANNEL),
            ).filterNotNull()
                .filter(String::isNotBlank)
                .joinToString(" • ")
        if (youtubeEmbedUrl(videoId) == null) {
            SafeLogger.w(PLAYER_LOG_TAG, "Rejected invalid YouTube video identifier")
            finish()
            return
        }

        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        setContentView(createContentView())
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    handleBackNavigation()
                }
            },
        )
        createPlayer(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        playerWebView?.onResume()
        playerWebView?.resumeTimers()
    }

    override fun onPause() {
        playerWebView?.onPause()
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        playerWebView?.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        fullscreenController?.dispose()
        fullscreenController = null
        isFullscreen = false
        releasePlayer()
        super.onDestroy()
    }

    private fun handleBackNavigation() {
        if (isFullscreen) {
            fullscreenController?.hide()
            isFullscreen = false
            fullscreenController = null
        } else {
            finish()
        }
    }

    private fun createContentView(): View {
        val root =
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setBackgroundColor(Color.BLACK)
            }
        val header =
            LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(12), dp(8), dp(16), dp(8))
            }
        val backButton =
            object : TextView(this) {
                override fun getAccessibilityClassName(): CharSequence = Button::class.java.name
            }.apply {
                text = "‹"
                textSize = 34f
                gravity = Gravity.CENTER
                contentDescription = "Voltar"
                setTextColor(Color.WHITE)
                isFocusable = true
                isFocusableInTouchMode = true
                isClickable = true
                minimumWidth = dp(48)
                minimumHeight = dp(48)
                setOnClickListener { handleBackNavigation() }
            }
        header.addView(backButton, LinearLayout.LayoutParams(dp(48), dp(48)))
        val titleColumn =
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(8), 0, 0, 0)
            }
        val title =
            TextView(this).apply {
                text = videoTitle.ifBlank { "Videoaula" }
                textSize = 18f
                maxLines = 2
                setTextColor(Color.WHITE)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    isAccessibilityHeading = true
                }
            }
        titleColumn.addView(title)
        val subtitle =
            TextView(this).apply {
                text = videoSubtitle
                textSize = 12f
                maxLines = 2
                setTextColor(Color.LTGRAY)
            }
        titleColumn.addView(subtitle)
        header.addView(
            titleColumn,
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        root.addView(
            header,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            ),
        )

        statusView =
            TextView(this).apply {
                text = "Carregando videoaula..."
                textSize = 14f
                gravity = Gravity.CENTER
                setTextColor(Color.WHITE)
                setPadding(dp(16), dp(8), dp(16), dp(8))
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
                accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            }
        root.addView(
            statusView,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            ),
        )

        retryButton =
            Button(this).apply {
                text = "Tentar novamente"
                contentDescription = "Tentar novamente"
                isAllCaps = false
                visibility = View.GONE
                isFocusable = true
                isFocusableInTouchMode = true
                isClickable = true
                minimumWidth = dp(48)
                minimumHeight = dp(48)
                setOnClickListener { createPlayer() }
            }
        root.addView(
            retryButton,
            LinearLayout
                .LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ).apply {
                    setMargins(dp(16), dp(4), dp(16), dp(8))
                },
        )

        videoContainer =
            FrameLayout(this).apply {
                setBackgroundColor(Color.BLACK)
            }
        val videoHeight = (resources.displayMetrics.widthPixels * 9f / 16f).toInt()
        root.addView(
            videoContainer,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                videoHeight,
            ),
        )
        return root
    }

    private fun createPlayer(savedState: Bundle? = null) {
        releasePlayer()
        statusView.text = "Carregando videoaula..."
        statusView.visibility = View.VISIBLE
        retryButton.visibility = View.GONE

        val webView = WebView(this)
        playerWebView = webView
        configureYouTubeWebViewSettings(webView)
        webView.setBackgroundColor(Color.BLACK)
        webView.webViewClient =
            object : WebViewClient() {
                override fun onPageFinished(
                    view: WebView,
                    url: String,
                ) {
                    super.onPageFinished(view, url)
                    SafeLogger.i(PLAYER_LOG_TAG, "YouTube embed page finished: video=$videoId")
                    view.evaluateJavascript(
                        "(function(){var t=(document.body&&document.body.innerText||'').toLowerCase();" +
                            "return t.includes('sign in to confirm')&&t.includes('not a bot');})()",
                    ) { result ->
                        if (playerWebView !== view) return@evaluateJavascript
                        if (isYouTubeBotVerificationRequired(result)) {
                            showError(
                                "O YouTube solicitou uma verificação de segurança. " +
                                    "Tente novamente mais tarde.",
                            )
                        } else {
                            markPlayerDocumentLoaded()
                        }
                    }
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest,
                ): Boolean =
                    YouTubeEmbedNavigationPolicy.shouldOverrideUrlLoading(
                        isForMainFrame = request.isForMainFrame,
                        rawUrl = request.url.toString(),
                    )

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError,
                ) {
                    super.onReceivedError(view, request, error)
                    if (request.isForMainFrame && playerWebView === view) {
                        SafeLogger.w(
                            PLAYER_LOG_TAG,
                            "YouTube main-frame load failed: code=${error.errorCode}",
                        )
                        handleMainFrameLoadFailure(view, request.isForMainFrame)
                    }
                }

                override fun onReceivedHttpError(
                    view: WebView,
                    request: WebResourceRequest,
                    errorResponse: WebResourceResponse,
                ) {
                    super.onReceivedHttpError(view, request, errorResponse)
                    handlePlayerHttpFailure(
                        view = view,
                        isMainFrame = request.isForMainFrame,
                        host = request.url.host.orEmpty(),
                        statusCode = errorResponse.statusCode,
                    )
                }

                @Suppress("UNUSED_PARAMETER")
                override fun onRenderProcessGone(
                    view: WebView,
                    detail: RenderProcessGoneDetail,
                ): Boolean {
                    handleRendererGone(view)
                    return true
                }
            }
        webView.webChromeClient =
            object : WebChromeClient() {
                override fun onShowCustomView(
                    view: View,
                    callback: CustomViewCallback,
                ) {
                    val controller = YouTubeFullscreenController(this@NativeYouTubePlayerActivity)
                    if (controller.show(view, callback)) {
                        fullscreenController = controller
                        isFullscreen = true
                        SafeLogger.i(PLAYER_LOG_TAG, "YouTube entered native fullscreen")
                    }
                }

                override fun onHideCustomView() {
                    fullscreenController?.hide()
                    fullscreenController = null
                    isFullscreen = false
                    SafeLogger.i(PLAYER_LOG_TAG, "YouTube exited native fullscreen")
                }

                override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                    SafeLogger.w(
                        PLAYER_LOG_TAG,
                        "YouTube console message: level=${consoleMessage.messageLevel()} line=${consoleMessage.lineNumber()}",
                    )
                    return true
                }
            }

        videoContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        val restored = savedState?.let { webView.restoreState(it) != null } ?: false
        loadStartedAt = SystemClock.elapsedRealtime()
        startLoadMonitor()
        if (!restored) {
            val embedUrl = youtubeEmbedUrl(videoId)
            if (embedUrl == null) {
                showError("O identificador desta videoaula é inválido.")
                return
            }
            webView.loadUrl(embedUrl, youtubeEmbedHeaders())
        }
    }

    internal fun handleMainFrameLoadFailure(
        view: WebView,
        isMainFrame: Boolean,
    ) {
        if (!isMainFrame || playerWebView !== view) return

        showError(
            "Não foi possível carregar o player. Verifique sua conexão e tente novamente.",
        )
    }

    internal fun handlePlayerHttpFailure(
        view: WebView,
        isMainFrame: Boolean,
        host: String,
        statusCode: Int,
    ) {
        val normalizedHost = host.lowercase()
        val isPlayerHost =
            normalizedHost == "youtube.com" ||
                normalizedHost.endsWith(".youtube.com") ||
                normalizedHost == "youtube-nocookie.com" ||
                normalizedHost.endsWith(".youtube-nocookie.com") ||
                normalizedHost == "googlevideo.com" ||
                normalizedHost.endsWith(".googlevideo.com")
        if ((!isMainFrame && !isPlayerHost) || playerWebView !== view) return

        SafeLogger.w(
            PLAYER_LOG_TAG,
            "YouTube resource HTTP failure: host=$normalizedHost status=$statusCode",
        )
        showError("O YouTube não conseguiu carregar esta videoaula.")
    }

    internal fun handlePlayerLoadTimeout(view: WebView) {
        if (playerWebView !== view) return

        view.stopLoading()
        showError(PLAYER_TIMEOUT_MESSAGE)
    }

    internal fun handleRendererGone(view: WebView) {
        if (playerWebView !== view) return

        SafeLogger.e(PLAYER_LOG_TAG, "YouTube WebView renderer process terminated")
        mainHandler.removeCallbacksAndMessages(null)
        fullscreenController?.dispose()
        fullscreenController = null
        isFullscreen = false
        videoContainer.removeView(view)
        playerWebView = null
        view.webChromeClient = null
        view.destroy()
        showError(
            "O player foi interrompido pelo Android. Tente reiniciar a videoaula.",
        )
    }

    private fun startLoadMonitor() {
        loadMonitor?.let(mainHandler::removeCallbacks)
        val monitor =
            object : Runnable {
                override fun run() {
                    val activeWebView = playerWebView ?: return
                    if (
                        hasYouTubePlayerLoadTimedOut(
                            loadStartedAt,
                            SystemClock.elapsedRealtime(),
                        )
                    ) {
                        handlePlayerLoadTimeout(activeWebView)
                        return
                    }
                    mainHandler.postDelayed(this, 750L)
                }
            }
        loadMonitor = monitor
        mainHandler.postDelayed(monitor, 750L)
    }

    private fun markPlayerDocumentLoaded() {
        loadMonitor?.let(mainHandler::removeCallbacks)
        loadMonitor = null
        statusView.visibility = View.GONE
        retryButton.visibility = View.GONE
    }

    private fun showError(message: String) {
        loadMonitor?.let(mainHandler::removeCallbacks)
        statusView.text = message
        statusView.visibility = View.VISIBLE
        retryButton.visibility = View.VISIBLE
    }

    private fun releasePlayer() {
        loadMonitor?.let(mainHandler::removeCallbacks)
        loadMonitor = null
        val activeWebView = playerWebView ?: return
        playerWebView = null
        (activeWebView.parent as? ViewGroup)?.removeView(activeWebView)
        activeWebView.stopLoading()
        activeWebView.webChromeClient = null
        activeWebView.destroy()
    }

    private fun dp(value: Int): Int =
        TypedValue
            .applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value.toFloat(),
                resources.displayMetrics,
            ).toInt()
}
