package br.com.editalradar.app

import android.view.View
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class PushDestinationNavigationTest {
    @Test
    fun openingPushDestinationHidesAccountComposeScreen() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val accountField =
                    MainActivity::class.java.getDeclaredField("nativeAccountComposeView").apply {
                        isAccessible = true
                    }
                val webViewField =
                    MainActivity::class.java.getDeclaredField("webView").apply {
                        isAccessible = true
                    }
                val accountView = accountField.get(activity) as View
                val webView = webViewField.get(activity) as WebView
                accountView.visibility = View.VISIBLE

                MainActivity::class.java
                    .getDeclaredMethod(
                        "openPushDestination",
                        String::class.java,
                    ).apply {
                        isAccessible = true
                        invoke(activity, "/concursos")
                    }

                assertEquals(View.GONE, accountView.visibility)
                assertEquals(View.VISIBLE, webView.visibility)
            }
        }
    }
}
