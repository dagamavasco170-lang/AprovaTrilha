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

                val handleBridgeMessage =
                    MainActivity::class.java.getDeclaredMethod(
                        "handleNativeBridgeMessage",
                        String::class.java,
                    )
                handleBridgeMessage.isAccessible = true
                handleBridgeMessage.invoke(
                    activity,
                    """{"action":"navigation_state","page":"concursos"}""",
                )

                assertEquals(NativeAppDestination.ACCOUNT.route, selectedRoute.value)
                assertEquals(View.VISIBLE, accountView.visibility)
            }
        }
    }
}
