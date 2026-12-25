package br.com.editalradar.app

import android.view.View
import androidx.compose.runtime.MutableState
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivityRouteRestorationTest {
    @Test
    fun recreatingActivityRestoresAccountAndIgnoresDelayedWebNavigation() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val routeField =
                    MainActivity::class.java.getDeclaredField("nativeSelectedRoute").apply {
                        isAccessible = true
                    }

                @Suppress("UNCHECKED_CAST")
                val selectedRoute = routeField.get(activity) as MutableState<String>
                selectedRoute.value = NativeAppDestination.ACCOUNT.route

                MainActivity::class.java.getDeclaredMethod("showNativeAccount").apply {
                    isAccessible = true
                    invoke(activity)
                }
            }

            scenario.recreate()

            scenario.onActivity { activity ->
                val routeField =
                    MainActivity::class.java.getDeclaredField("nativeSelectedRoute").apply {
                        isAccessible = true
                    }
                val accountField =
                    MainActivity::class.java.getDeclaredField("nativeAccountComposeView").apply {
                        isAccessible = true
                    }
                val selectedRoute = routeField.get(activity) as MutableState<*>
                val accountView = accountField.get(activity) as View

                assertEquals(NativeAppDestination.ACCOUNT.route, selectedRoute.value)
                assertEquals(View.VISIBLE, accountView.visibility)

                dispatchNavigationState(activity, "concursos")

                assertEquals(NativeAppDestination.ACCOUNT.route, selectedRoute.value)
                assertEquals(View.VISIBLE, accountView.visibility)
            }
        }
    }

    @Test
    fun unmappedWebNavigationDoesNotHideNativeCatalogOrChangeItsState() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val routeField =
                    MainActivity::class.java.getDeclaredField("nativeSelectedRoute").apply {
                        isAccessible = true
                    }
                val catalogField =
                    MainActivity::class.java.getDeclaredField("nativeCatalogComposeView").apply {
                        isAccessible = true
                    }
                val summaryField =
                    MainActivity::class.java.getDeclaredField("nativeDashboardSummary").apply {
                        isAccessible = true
                    }

                @Suppress("UNCHECKED_CAST")
                val selectedRoute = routeField.get(activity) as MutableState<String>
                val catalogView = catalogField.get(activity) as View
                val dashboardSummary = summaryField.get(activity) as MutableState<*>

                selectedRoute.value = NativeAppDestination.CONTESTS.route
                MainActivity::class.java.getDeclaredMethod("showNativeCatalog").apply {
                    isAccessible = true
                    invoke(activity)
                }

                assertEquals(View.VISIBLE, catalogView.visibility)
                val summaryBeforeNavigation = dashboardSummary.value

                listOf("avisos", "admin", "unknown", "").forEach { page ->
                    dispatchNavigationState(activity, page)

                    assertEquals(NativeAppDestination.CONTESTS.route, selectedRoute.value)
                    assertEquals(View.VISIBLE, catalogView.visibility)
                    assertEquals(summaryBeforeNavigation, dashboardSummary.value)
                }
            }
        }
    }

    @Test
    fun nativeStudyRoutesKeepAuthenticatedWebViewAttachedBehindCompose() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val webViewField =
                    MainActivity::class.java.getDeclaredField("webView").apply {
                        isAccessible = true
                    }
                val questionIdField =
                    MainActivity::class.java.getDeclaredField("nativeStudyQuestionId").apply {
                        isAccessible = true
                    }
                val videoVisibleField =
                    MainActivity::class.java.getDeclaredField("nativeStudyVideoLessonsVisible").apply {
                        isAccessible = true
                    }

                val webView = webViewField.get(activity) as View

                @Suppress("UNCHECKED_CAST")
                val questionId = questionIdField.get(activity) as MutableState<Long?>

                @Suppress("UNCHECKED_CAST")
                val videoVisible = videoVisibleField.get(activity) as MutableState<Boolean>

                questionId.value = 42L
                videoVisible.value = false
                assertEquals(View.VISIBLE, webView.visibility)
            }

            scenario.onActivity { activity ->
                val contentRoot =
                    MainActivity::class.java
                        .getDeclaredField("contentRoot")
                        .apply {
                            isAccessible = true
                        }.get(activity) as View
                assertEquals(true, contentRoot.isAttachedToWindow)
            }

            scenario.onActivity { activity ->
                @Suppress("UNCHECKED_CAST")
                val questionId =
                    MainActivity::class.java
                        .getDeclaredField("nativeStudyQuestionId")
                        .apply {
                            isAccessible = true
                        }.get(activity) as MutableState<Long?>

                @Suppress("UNCHECKED_CAST")
                val videoVisible =
                    MainActivity::class.java
                        .getDeclaredField("nativeStudyVideoLessonsVisible")
                        .apply {
                            isAccessible = true
                        }.get(activity) as MutableState<Boolean>

                questionId.value = null
                videoVisible.value = true
            }

            scenario.onActivity { activity ->
                val contentRoot =
                    MainActivity::class.java
                        .getDeclaredField("contentRoot")
                        .apply {
                            isAccessible = true
                        }.get(activity) as View
                val webView =
                    MainActivity::class.java
                        .getDeclaredField("webView")
                        .apply {
                            isAccessible = true
                        }.get(activity) as View
                assertEquals(true, contentRoot.isAttachedToWindow)
                assertEquals(View.VISIBLE, webView.visibility)
            }
        }
    }

    private fun dispatchNavigationState(
        activity: MainActivity,
        page: String,
    ) {
        val handleBridgeMessage =
            MainActivity::class.java.getDeclaredMethod(
                "handleNativeBridgeMessage",
                String::class.java,
            )
        handleBridgeMessage.isAccessible = true
        handleBridgeMessage.invoke(
            activity,
            """{"action":"navigation_state","page":"$page","dashboard":{"catalogCount":999}}""",
        )
    }
}
