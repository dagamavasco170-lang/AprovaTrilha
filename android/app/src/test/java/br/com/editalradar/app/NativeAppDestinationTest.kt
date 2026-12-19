package br.com.editalradar.app

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeAppDestinationTest {
    @Test
    fun mapsEveryPublicAppRouteToItsNativeNavigationDestination() {
        assertEquals(NativeAppDestination.HOME, NativeAppDestination.fromPage("inicio"))
        assertEquals(NativeAppDestination.CONTESTS, NativeAppDestination.fromPage("concursos"))
        assertEquals(NativeAppDestination.CONTESTS, NativeAppDestination.fromPage("detalhes"))
        assertEquals(NativeAppDestination.STUDY, NativeAppDestination.fromPage("estudos"))
        assertEquals(NativeAppDestination.FAVORITES, NativeAppDestination.fromPage("favoritos"))
        assertEquals(NativeAppDestination.COMPARE, NativeAppDestination.fromPage("comparar"))
        assertEquals(null, NativeAppDestination.fromPage("avisos"))
        assertEquals(null, NativeAppDestination.fromPage("admin"))
        assertEquals(null, NativeAppDestination.fromPage("unknown"))
    }

    @Test
    fun restoresKnownNativeRouteAndFallsBackForInvalidState() {
        assertEquals("conta", restoredNativeRoute("conta"))
        assertEquals("concursos", restoredNativeRoute("concursos"))
        assertEquals("inicio", restoredNativeRoute("admin"))
        assertEquals("inicio", restoredNativeRoute(null))
    }

    @Test
    fun knownWebPagesResolveToNativeNavigationRoutes() {
        assertEquals("inicio", nativeRouteAfterWebNavigation("inicio"))
        assertEquals("concursos", nativeRouteAfterWebNavigation("concursos"))
        assertEquals("favoritos", nativeRouteAfterWebNavigation("favoritos"))
        assertEquals("comparar", nativeRouteAfterWebNavigation("comparar"))
    }

    @Test
    fun unmappedWebPagesAreIgnoredWithoutProducingNavigationUpdates() {
        assertEquals(null, nativeRouteAfterWebNavigation("avisos"))
        assertEquals(null, nativeRouteAfterWebNavigation("admin"))
        assertEquals(null, nativeRouteAfterWebNavigation("unknown"))
        assertEquals(null, nativeRouteAfterWebNavigation(""))
    }

    @Test
    fun nativeNavigationRoutesAreUnique() {
        val routes = NativeAppDestination.entries.map { it.route }
        assertEquals(routes.size, routes.toSet().size)
    }
}
