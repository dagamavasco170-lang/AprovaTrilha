package br.com.editalradar.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdateBrandingCompatibilityTest {
    @Test
    fun keepsThePreviouslyPublishedApkNameOnlyForTheLegacyStableVersion() {
        assertEquals(
            listOf(
                "AprovaTrilha-Android-v1.3.1801.apk",
                "EditalRadar-Android-v1.3.1801.apk",
            ),
            appUpdateApkAssetNames("1.3.1801"),
        )
        assertEquals(
            listOf("AprovaTrilha-Android-v1.3.1802.apk"),
            appUpdateApkAssetNames("1.3.1802"),
        )
    }

    @Test
    fun acceptsOnlyOfficialReleaseAssetUrlsFromCurrentOrLegacyRepositorySlug() {
        assertTrue(
            isSupportedAppUpdateAssetUrl(
                "https://github.com/dagamavasco170-lang/AprovaTrilha/releases/download/android-v1.3.1802/AprovaTrilha-Android-v1.3.1802.apk",
            ),
        )
        assertTrue(
            isSupportedAppUpdateAssetUrl(
                "https://github.com/dagamavasco170-lang/editalradar/releases/download/android-v1.3.1801/EditalRadar-Android-v1.3.1801.apk",
            ),
        )
        assertFalse(
            isSupportedAppUpdateAssetUrl(
                "https://github.com/example/AprovaTrilha/releases/download/android-v1.3.1802/app.apk",
            ),
        )
        assertFalse(
            isSupportedAppUpdateAssetUrl(
                "http://github.com/dagamavasco170-lang/AprovaTrilha/releases/download/android-v1.3.1802/app.apk",
            ),
        )
    }
}
