package br.com.editalradar.app

import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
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
        assertFalse(
            NativeSupabaseClientProvider.isNativeOAuthCallback(
                Intent(Intent.ACTION_SEND, Uri.parse("editalradar://native-auth-callback?code=oauth-code")),
            ),
        )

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
    fun oauthCallbackWithUserInfoIsRejectedWithoutStartingWebViewNavigation() {
        val navigationStarted = java.util.concurrent.CountDownLatch(1)
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            lateinit var webView: WebView
            scenario.onActivity { activity ->
                val webViewField = MainActivity::class.java.getDeclaredField("webView")
                webViewField.isAccessible = true
                webView = webViewField.get(activity) as WebView
            }

            // Do not observe the Activity's initial app load as if it came from the
            // malicious callback. Wait until that navigation has fully settled first.
            var idleSamples = 0
            var lastStableUrl: String? = null
            val navigationDeadline = SystemClock.elapsedRealtime() + 30_000L
            while (idleSamples < 3 && SystemClock.elapsedRealtime() < navigationDeadline) {
                scenario.onActivity {
                    val currentUrl = webView.url
                    if (webView.progress == 100 && !currentUrl.isNullOrBlank()) {
                        if (currentUrl == lastStableUrl) {
                            idleSamples += 1
                        } else {
                            lastStableUrl = currentUrl
                            idleSamples = 1
                        }
                    } else {
                        lastStableUrl = null
                        idleSamples = 0
                    }
                }
                if (idleSamples < 3) {
                    SystemClock.sleep(100)
                }
            }
            assertTrue(
                "The initial WebView navigation must finish before observing the callback",
                idleSamples >= 3,
            )

            scenario.onActivity { activity ->
                val initialUrl = webView.url
                webView.webViewClient =
                    object : WebViewClient() {
                        override fun onPageStarted(
                            view: WebView?,
                            url: String?,
                            favicon: android.graphics.Bitmap?,
                        ) {
                            navigationStarted.countDown()
                        }
                    }

                val handleAuthIntent =
                    MainActivity::class.java.getDeclaredMethod(
                        "handleAuthIntent",
                        Intent::class.java,
                    )
                handleAuthIntent.isAccessible = true
                val accepted =
                    handleAuthIntent.invoke(
                        activity,
                        Intent(
                            Intent.ACTION_VIEW,
                            Uri.parse("editalradar://attacker@auth-callback?code=oauth-code"),
                        ),
                    ) as Boolean

                assertFalse(accepted)
                assertEquals(initialUrl, webView.url)
            }

            assertFalse(
                "An untrusted callback must not start WebView navigation",
                navigationStarted.await(1, java.util.concurrent.TimeUnit.SECONDS),
            )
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
                openPushDestination.invoke(activity, "/AprovaTrilha/#concursos")

                assertEquals(android.view.View.GONE, dashboard.visibility)
                assertEquals(android.view.View.GONE, catalog.visibility)
                assertEquals(android.view.View.VISIBLE, webView.visibility)
            }
        }
    }

    @Test
    fun pushDestinationResolverRejectsUntrustedUrlsAndPathTraversal() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val resolver =
                    MainActivity::class.java
                        .getDeclaredMethod(
                            "resolvePushUrl",
                            String::class.java,
                        ).apply { isAccessible = true }
                val homeUrl =
                    MainActivity::class.java
                        .getDeclaredMethod(
                            "appHomeUrl",
                        ).apply { isAccessible = true }
                        .invoke(activity) as String

                assertEquals("https://dagamavasco170-lang.github.io/AprovaTrilha/", homeUrl)

                val untrustedTargets =
                    listOf(
                        "https://example.com/AprovaTrilha/concursos",
                        "http://dagamavasco170-lang.github.io/AprovaTrilha/concursos",
                        "https://dagamavasco170-lang.github.io.evil.example/AprovaTrilha/concursos",
                        "https://user@dagamavasco170-lang.github.io/AprovaTrilha/concursos",
                        "https://dagamavasco170-lang.github.io:444/AprovaTrilha/concursos",
                        "//example.com/AprovaTrilha/concursos",
                        "javascript:alert(1)",
                        "/%2e%2e/private",
                        "/AprovaTrilha/%2e%2e/private",
                    )

                untrustedTargets.forEach { target ->
                    assertEquals(
                        "Untrusted push destination must fall back to the app home: $target",
                        homeUrl,
                        resolver.invoke(activity, target),
                    )
                }

                assertEquals(
                    homeUrl.trimEnd('/') + "/concursos",
                    resolver.invoke(activity, "/concursos"),
                )
                assertEquals(
                    "https://dagamavasco170-lang.github.io/AprovaTrilha/#concursos",
                    resolver.invoke(
                        activity,
                        "https://dagamavasco170-lang.github.io/AprovaTrilha/#concursos",
                    ),
                )
            }
        }
    }
}
