package br.com.editalradar.app.study

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import br.com.editalradar.app.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@RunWith(AndroidJUnit4::class)
class NativeStudyVideoPlayerRecordingTest {
    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun fullscreenEntryExitRestoresSystemUiAndRejectsDuplicateViews() {
        composeRule.activity.runOnUiThread {
            val activity = composeRule.activity
            val window = activity.window
            val decor = window.decorView as ViewGroup
            val originalVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            window.decorView.systemUiVisibility = originalVisibility
            val hadFullscreenFlag =
                (window.attributes.flags and WindowManager.LayoutParams.FLAG_FULLSCREEN) != 0
            val controller = YouTubeFullscreenController(activity)
            val hiddenCallbacks = AtomicInteger()
            val fullscreenView = FrameLayout(activity)
            val duplicateView = FrameLayout(activity)
            val callback =
                object : WebChromeClient.CustomViewCallback {
                    override fun onCustomViewHidden() {
                        hiddenCallbacks.incrementAndGet()
                    }
                }

            assertTrue(controller.show(fullscreenView, callback))
            assertEquals(decor, fullscreenView.parent)
            assertTrue(
                (window.attributes.flags and WindowManager.LayoutParams.FLAG_FULLSCREEN) != 0,
            )
            assertTrue(
                window.decorView.systemUiVisibility and View.SYSTEM_UI_FLAG_FULLSCREEN != 0,
            )

            assertFalse(controller.show(duplicateView, callback))
            assertEquals(1, hiddenCallbacks.get())
            assertEquals(null, duplicateView.parent)

            controller.hide()
            assertEquals(null, fullscreenView.parent)
            assertEquals(2, hiddenCallbacks.get())
            assertEquals(originalVisibility, window.decorView.systemUiVisibility)
            assertEquals(
                hadFullscreenFlag,
                window.attributes.flags and WindowManager.LayoutParams.FLAG_FULLSCREEN != 0,
            )
            controller.hide()
            assertEquals(2, hiddenCallbacks.get())
        }
    }

    @Test
    fun disposingActiveFullscreenViewRestoresWindowAndNotifiesOnce() {
        composeRule.activity.runOnUiThread {
            val activity = composeRule.activity
            val window = activity.window
            val originalVisibility = window.decorView.systemUiVisibility
            val hadFullscreenFlag =
                window.attributes.flags and WindowManager.LayoutParams.FLAG_FULLSCREEN != 0
            val controller = YouTubeFullscreenController(activity)
            val hiddenCallbacks = AtomicInteger()
            val fullscreenView = FrameLayout(activity)
            val callback =
                object : WebChromeClient.CustomViewCallback {
                    override fun onCustomViewHidden() {
                        hiddenCallbacks.incrementAndGet()
                    }
                }

            assertTrue(controller.show(fullscreenView, callback))
            assertNotNull(fullscreenView.parent)
            controller.dispose()

            assertEquals(null, fullscreenView.parent)
            assertEquals(1, hiddenCallbacks.get())
            assertEquals(originalVisibility, window.decorView.systemUiVisibility)
            assertEquals(
                hadFullscreenFlag,
                (window.attributes.flags and WindowManager.LayoutParams.FLAG_FULLSCREEN) != 0,
            )
            controller.dispose()
            assertEquals(1, hiddenCallbacks.get())
        }
    }

    @Test
    fun capturesSelectedVideoLessonAndComparesInlineRenderingLayers() {
        // Exercise the real Activity composition and navigation instead of
        // replacing the root with an isolated ComposeView.
        composeRule.waitUntil(30_000) {
            val readyField =
                MainActivity::class.java.getDeclaredField("webPageReady").apply {
                    isAccessible = true
                }
            readyField.getBoolean(composeRule.activity)
        }
        composeRule.activity.runOnUiThread {
            val showVideoLessons =
                MainActivity::class.java
                    .getDeclaredMethod("showNativeStudyVideoLessons", String::class.java)
                    .apply { isAccessible = true }
            showVideoLessons.invoke(composeRule.activity, "video-lessons-recording-test-user")
        }
        composeRule.waitForIdle()

        composeRule.waitUntil(30_000) {
            composeRule
                .onAllNodesWithText("Classes de palavras para concursos")
                .fetchSemanticsNodes()
                .isNotEmpty()
        }
        composeRule.onNodeWithText("Classes de palavras para concursos").performClick()
        composeRule.waitUntil(30_000) {
            composeRule
                .onAllNodesWithText("Marcar aula como concluída")
                .fetchSemanticsNodes()
                .isNotEmpty()
        }
        composeRule.onNodeWithText("Marcar aula como concluída").assertIsDisplayed()

        // Capture the attached WebView before a provider error can detach its AndroidView.
        val webViewResult = arrayOfNulls<WebView>(1)
        val webViewDiagnostics = arrayOf("")
        composeRule.waitUntil(30_000) {
            val discoveryCompleted = CountDownLatch(1)
            composeRule.activity.runOnUiThread {
                val webViews = mutableListOf<WebView>()
                collectWebViews(composeRule.activity.window.decorView, webViews)
                val youtubeWebView =
                    webViews.firstOrNull { candidate ->
                        val url = candidate.url.orEmpty()
                        url.contains("youtube.com", ignoreCase = true) ||
                            url.contains("youtube-nocookie.com", ignoreCase = true)
                    }
                webViewResult[0] = youtubeWebView ?: webViews.singleOrNull()
                webViewDiagnostics[0] =
                    webViews.joinToString(separator = ", ") { candidate ->
                        candidate.url?.substringBefore("?") ?: "<sem-url>"
                    }
                discoveryCompleted.countDown()
            }
            assertTrue(
                "Timed out while discovering the attached YouTube WebView",
                discoveryCompleted.await(5, TimeUnit.SECONDS),
            )
            webViewResult[0] != null
        }
        val webView = webViewResult[0]
        assertNotNull(
            "No unambiguous YouTube WebView was attached to the Activity. " +
                "WebViews found: ${webViewDiagnostics[0]}",
            webView,
        )
        val attachedWebView = requireNotNull(webView)
        Log.i(
            "EditalRadarYouTube",
            "WEBVIEW_DIAGNOSTIC=count=${webViewDiagnostics[0].split(", ").count { it.isNotBlank() }}; " +
                "urls=${webViewDiagnostics[0]}",
        )

        // Allow the embed to settle; report bot verification as an inconclusive result.
        Thread.sleep(70_000)
        val playbackState = inspectPlayerDom(attachedWebView)
        Log.i("EditalRadarYouTube", "PLAYBACK_DIAGNOSTIC=$playbackState")

        // A/B the current default layer against the historical forced hardware layer
        // on the same attached inline WebView, without changing the Compose hierarchy.
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        try {
            applyLayerType(attachedWebView, View.LAYER_TYPE_NONE)
            Thread.sleep(2_000)
            Log.i(
                "EditalRadarYouTube",
                "INLINE_PLAYBACK_METRICS mode=default-none ${inspectPlayerDom(attachedWebView)}",
            )
            captureRenderingSample(attachedWebView, instrumentation, "default-none")

            applyLayerType(attachedWebView, View.LAYER_TYPE_HARDWARE)
            Thread.sleep(3_000)
            Log.i(
                "EditalRadarYouTube",
                "INLINE_PLAYBACK_METRICS mode=forced-hardware ${inspectPlayerDom(attachedWebView)}",
            )
            captureRenderingSample(attachedWebView, instrumentation, "forced-hardware")

            applyLayerType(attachedWebView, View.LAYER_TYPE_NONE)
            Thread.sleep(3_000)
            Log.i(
                "EditalRadarYouTube",
                "INLINE_PLAYBACK_METRICS mode=restored-default-none ${inspectPlayerDom(attachedWebView)}",
            )
            captureRenderingSample(attachedWebView, instrumentation, "restored-default-none")
        } finally {
            applyLayerType(attachedWebView, View.LAYER_TYPE_NONE)
        }
    }

    private fun inspectPlayerDom(webView: WebView): String {
        val result = arrayOf("INSPECTION_TIMEOUT")
        val completed = CountDownLatch(1)
        composeRule.activity.runOnUiThread {
            webView.evaluateJavascript(
                """
                (function() {
                    var text = (document.body && document.body.innerText || '').toLowerCase();
                    if (text.includes('sign in to confirm') && text.includes('not a bot')) {
                        return 'BOT_VERIFICATION';
                    }
                    var player = document.querySelector('.html5-video-player');
                    var video = document.querySelector('video');
                    if (!player) return 'PLAYER_NOT_READY';
                    if (!video) return 'PLAYER_READY_NO_VIDEO';
                    var quality = video.getVideoPlaybackQuality
                        ? video.getVideoPlaybackQuality() : null;
                    return JSON.stringify({
                        state: !video.paused && video.currentTime > 0 && video.readyState >= 2
                            ? 'PLAYING' : 'NOT_PLAYING',
                        currentTime: video.currentTime,
                        readyState: video.readyState,
                        videoWidth: video.videoWidth,
                        videoHeight: video.videoHeight,
                        totalVideoFrames: quality ? quality.totalVideoFrames : null,
                        droppedVideoFrames: quality ? quality.droppedVideoFrames : null
                    });
                })();
                """.trimIndent(),
            ) {
                result[0] = it ?: "NULL_RESULT"
                completed.countDown()
            }
        }
        assertTrue(
            "Timed out while inspecting YouTube player DOM",
            completed.await(15, TimeUnit.SECONDS),
        )
        return result[0]
    }

    private fun applyLayerType(
        webView: WebView,
        layerType: Int,
    ) {
        val completed = CountDownLatch(1)
        composeRule.activity.runOnUiThread {
            webView.setLayerType(layerType, null)
            webView.invalidate()
            completed.countDown()
        }
        assertTrue(
            "Timed out while changing WebView layer type",
            completed.await(5, TimeUnit.SECONDS),
        )
    }

    private fun captureRenderingSample(
        webView: WebView,
        instrumentation: android.app.Instrumentation,
        mode: String,
    ) {
        val location = IntArray(2)
        val dimensions = IntArray(2)
        val layerType = IntArray(1)
        val hardwareAccelerated = BooleanArray(1)
        val layoutReady = CountDownLatch(1)
        composeRule.activity.runOnUiThread {
            webView.getLocationOnScreen(location)
            dimensions[0] = webView.width
            dimensions[1] = webView.height
            layerType[0] = webView.layerType
            hardwareAccelerated[0] = webView.isHardwareAccelerated
            layoutReady.countDown()
        }
        assertTrue(
            "Timed out while reading WebView geometry",
            layoutReady.await(5, TimeUnit.SECONDS),
        )

        val screenshot: Bitmap = instrumentation.uiAutomation.takeScreenshot()
        val left = (location[0] + dimensions[0] / 4).coerceIn(0, screenshot.width - 1)
        val top = (location[1] + dimensions[1] / 5).coerceIn(0, screenshot.height - 1)
        val right = (location[0] + dimensions[0] * 3 / 4).coerceIn(left + 1, screenshot.width)
        val bottom = (location[1] + dimensions[1] * 4 / 5).coerceIn(top + 1, screenshot.height)
        var sampledPixels = 0
        var nonBlackPixels = 0
        for (y in top until bottom step 8) {
            for (x in left until right step 8) {
                val pixel = screenshot.getPixel(x, y)
                sampledPixels++
                if (Color.red(pixel) + Color.green(pixel) + Color.blue(pixel) > 72) {
                    nonBlackPixels++
                }
            }
        }
        val ratio = if (sampledPixels == 0) 0.0 else nonBlackPixels.toDouble() / sampledPixels
        Log.i(
            "EditalRadarYouTube",
            "INLINE_RENDER_SAMPLE mode=$mode layerType=${layerType[0]} " +
                "hardwareAccelerated=${hardwareAccelerated[0]} " +
                "view=${dimensions[0]}x${dimensions[1]} sampled=$sampledPixels " +
                "nonBlack=$nonBlackPixels ratio=$ratio",
        )
        screenshot.recycle()
    }

    private fun collectWebViews(
        view: View,
        result: MutableList<WebView>,
    ) {
        if (view is WebView) result += view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                collectWebViews(view.getChildAt(index), result)
            }
        }
    }
}
