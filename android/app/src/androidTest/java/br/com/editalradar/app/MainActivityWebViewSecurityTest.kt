package br.com.editalradar.app

import android.content.Intent
import android.net.Uri
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivityWebViewSecurityTest {
    @Test
    fun nativeOAuthCallbackValidatorRejectsUntrustedAndMalformedIntents() {
        val valid =
            Intent(
                Intent.ACTION_VIEW,
                Uri.parse("editalradar://native-auth-callback?code=oauth-code&state=oauth-state"),
            )
        assertEquals(true, NativeSupabaseClientProvider.isNativeOAuthCallback(valid))

        val invalidUris =
            listOf(
                "https://example.com/native-auth-callback",
                "editalradar://auth-callback?code=legacy-code",
                "editalradar://native-auth-callback@evil.example",
                "editalradar://native-auth-callback/extra",
                "editalradar://native-auth-callback:443",
            )
        invalidUris.forEach { value ->
            assertFalse(
                "Unexpectedly accepted callback URI: $value",
                NativeSupabaseClientProvider.isNativeOAuthCallback(
                    Intent(Intent.ACTION_VIEW, Uri.parse(value)),
                ),
            )
        }
    }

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
    fun oauthCallbackWebViewNavigationRejectsExternalDestination() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val webViewField = MainActivity::class.java.getDeclaredField("webView")
                webViewField.isAccessible = true
                val webView = webViewField.get(activity) as WebView
                val initialUrl = webView.url
                val loadTrustedInternalPage =
                    MainActivity::class.java.getDeclaredMethod(
                        "loadTrustedInternalPage",
                        Uri::class.java,
                    )
                loadTrustedInternalPage.isAccessible = true

                val accepted =
                    loadTrustedInternalPage.invoke(
                        activity,
                        Uri.parse("https://attacker.example/editalradar/"),
                    ) as Boolean

                assertFalse(accepted)
                assertEquals(initialUrl, webView.url)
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
                val dashboardField =
                    MainActivity::class.java.getDeclaredField("nativeDashboardComposeView")
                dashboardField.isAccessible = true
                val dashboard = dashboardField.get(activity) as android.view.View
                dashboard.visibility = android.view.View.VISIBLE

                val catalogField =
                    MainActivity::class.java.getDeclaredField("nativeCatalogComposeView")
                catalogField.isAccessible = true
                val catalog = catalogField.get(activity) as android.view.View
                catalog.visibility = android.view.View.VISIBLE

                val webViewField = MainActivity::class.java.getDeclaredField("webView")
                webViewField.isAccessible = true
                val webView = webViewField.get(activity) as WebView
                webView.visibility = android.view.View.GONE

                val openPushDestination =
                    MainActivity::class.java.getDeclaredMethod(
                        "openPushDestination",
                        String::class.java,
                    )
                openPushDestination.isAccessible = true
                openPushDestination.invoke(activity, "/editalradar/#concursos")

                assertEquals(android.view.View.GONE, dashboard.visibility)
                assertEquals(android.view.View.GONE, catalog.visibility)
                assertEquals(android.view.View.VISIBLE, webView.visibility)
            }
        }
    }
}
