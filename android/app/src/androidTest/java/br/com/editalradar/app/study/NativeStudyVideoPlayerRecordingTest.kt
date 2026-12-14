package br.com.editalradar.app.study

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
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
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
    fun capturesSelectedVideoLessonPlayerForDiagnostics() {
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
        composeRule.onNodeWithText("Assistir no aplicativo").performClick()

        var playerActivity: NativeYouTubePlayerActivity? = null
        composeRule.waitUntil(30_000) {
            playerActivity = findResumedPlayerActivity()
            playerActivity != null
        }
        val activePlayerActivity =
            playerActivity ?: error("A Activity nativa do player não foi iniciada.")

        // Capture the attached WebView from the dedicated native Activity.
        val webViewResult = arrayOfNulls<WebView>(1)
        val webViewDiagnostics = arrayOf("")
        composeRule.waitUntil(30_000) {
            val discoveryCompleted = CountDownLatch(1)
            activePlayerActivity.runOnUiThread {
                val webViews = mutableListOf<WebView>()
                collectWebViews(activePlayerActivity.window.decorView, webViews)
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
        Log.i(
            "EditalRadarYouTube",
            "WEBVIEW_DIAGNOSTIC=count=${webViewDiagnostics[0].split(", ").count { it.isNotBlank() }}; " +
                "urls=${webViewDiagnostics[0]}",
        )

        // Keep the captured reference even if the UI detaches it after a player error.
        Thread.sleep(70_000)
        val result = arrayOf<String?>(null)
        val completed = CountDownLatch(1)
        activePlayerActivity.runOnUiThread {
            webView!!.evaluateJavascript(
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
                    if (!video.paused && video.currentTime > 0 && video.readyState >= 2) {
                        return 'PLAYING';
                    }
                    if (video.currentTime > 0) return 'VIDEO_BUFFERED_OR_PAUSED';
                    return 'THUMBNAIL_OR_PAUSED';
                })();
                """.trimIndent(),
            ) {
                result[0] = it
                completed.countDown()
            }
        }
        assertTrue(
            "Timed out while inspecting YouTube player DOM",
            completed.await(15, TimeUnit.SECONDS),
        )
        Log.i("EditalRadarYouTube", "PLAYBACK_DIAGNOSTIC=${result[0]}")
    }

    private fun findResumedPlayerActivity(): NativeYouTubePlayerActivity? {
        val activeActivity = arrayOfNulls<NativeYouTubePlayerActivity>(1)
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            activeActivity[0] =
                ActivityLifecycleMonitorRegistry
                    .getInstance()
                    .getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<NativeYouTubePlayerActivity>()
                    .firstOrNull()
        }
        return activeActivity[0]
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
