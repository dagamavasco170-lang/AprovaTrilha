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

        // Let the embedded player settle before classifying its actual DOM state.
        Thread.sleep(70_000)
        val webViewResult = arrayOfNulls<WebView>(1)
        composeRule.activity.runOnUiThread {
            webViewResult[0] = findWebView(composeRule.activity.window.decorView)
        }
        val webView = webViewResult[0]
        assertNotNull("YouTube WebView was not attached to the Activity", webView)

        val result = arrayOf<String?>(null)
        val completed = CountDownLatch(1)
        composeRule.activity.runOnUiThread {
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

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view.takeIf { it.url?.contains("youtube.com/embed/") == true }
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                findWebView(view.getChildAt(index))?.let { return it }
            }
        }
        return null
    }
}
