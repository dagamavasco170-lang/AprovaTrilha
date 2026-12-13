package br.com.editalradar.app

import android.content.Intent
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivityWebViewSecurityTest {
    @Test
    fun mainWebViewDisablesContentAccessAtConstruction() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val webViewField = MainActivity::class.java.getDeclaredField("webView")
                webViewField.isAccessible = true
                val webView = webViewField.get(activity) as WebView

                assertFalse(webView.settings.allowContentAccess)
            }
        }
    }

    @Test
    fun secureWebViewFactoryDisablesContentAndFileAccessBeforeUse() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val webView = SecureWebViewFactory.create(activity)
                try {
                    assertFalse(webView.settings.allowContentAccess)
                    assertFalse(webView.settings.allowFileAccess)
                    assertFalse(webView.settings.allowFileAccessFromFileURLs)
                    assertFalse(webView.settings.allowUniversalAccessFromFileURLs)
                } finally {
                    webView.destroy()
                }
            }
        }
    }

    @Test
    fun pushNotificationShowsWebViewWhenNativeScreenIsVisible() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val dashboardField = MainActivity::class.java.getDeclaredField("nativeDashboardComposeView")
                dashboardField.isAccessible = true
                val dashboard = dashboardField.get(activity) as android.view.View
                dashboard.visibility = android.view.View.VISIBLE

                val catalogField = MainActivity::class.java.getDeclaredField("nativeCatalogComposeView")
                catalogField.isAccessible = true
                val catalog = catalogField.get(activity) as android.view.View
                catalog.visibility = android.view.View.VISIBLE

                val webViewField = MainActivity::class.java.getDeclaredField("webView")
                webViewField.isAccessible = true
                val webView = webViewField.get(activity) as WebView
                webView.visibility = android.view.View.GONE

                InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(
                    activity,
                    Intent(activity, MainActivity::class.java).putExtra(
                        MainActivity.EXTRA_PUSH_URL,
                        "/editalradar/#concursos",
                    ),
                )

                assertEquals(android.view.View.GONE, dashboard.visibility)
                assertEquals(android.view.View.GONE, catalog.visibility)
                assertEquals(android.view.View.VISIBLE, webView.visibility)
            }
        }
    }
}
