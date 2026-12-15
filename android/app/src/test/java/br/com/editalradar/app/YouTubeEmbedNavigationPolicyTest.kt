package br.com.editalradar.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class YouTubeEmbedNavigationPolicyTest {
    @Test
    fun mainFrameAllowsOnlySecureOfficialEmbedEndpoint() {
        assertTrue(
            YouTubeEmbedNavigationPolicy.allowsFrameNavigation(
                "https://www.youtube.com/embed/jotiPMGFOqo",
            ),
        )
        assertTrue(
            YouTubeEmbedNavigationPolicy.allowsFrameNavigation(
                "https://www.youtube.com/embed/jotiPMGFOqo?enablejsapi=1",
            ),
        )
        assertTrue(
            YouTubeEmbedNavigationPolicy.allowsFrameNavigation(
                "https://www.youtube.com:443/embed/jotiPMGFOqo",
            ),
        )

        listOf(
            "http://www.youtube.com/embed/jotiPMGFOqo",
            "https://youtube.com/embed/jotiPMGFOqo",
            "https://m.youtube.com/embed/jotiPMGFOqo",
            "https://www.youtube.com/watch?v=jotiPMGFOqo",
            "https://www.youtube.com/embed/jotiPMGFOqo/extra",
            "https://www.youtube.com.evil.example/embed/jotiPMGFOqo",
            "https://www.youtube.com:444/embed/jotiPMGFOqo",
            "https://user@www.youtube.com/embed/jotiPMGFOqo",
            "javascript:alert(1)",
            "not a URL",
        ).forEach { url ->
            assertFalse("Main frame must reject $url", YouTubeEmbedNavigationPolicy.allowsFrameNavigation(url))
        }
    }

    @Test
    fun subframesAllowOnlyHttpsOnOfficialYouTubeAndGoogleDomains() {
        listOf(
            "https://youtube.com/player",
            "https://www.youtube.com/s/player",
            "https://youtube-nocookie.com/embed",
            "https://www.youtube-nocookie.com/embed",
            "https://r1.googlevideo.com/videoplayback",
            "https://i.ytimg.com/vi/jotiPMGFOqo/hqdefault.jpg",
            "https://www.google.com/recaptcha/api.js",
            "https://fonts.gstatic.com/s/roboto.woff2",
        ).forEach { url ->
            assertTrue(
                "Expected official subframe resource: $url",
                YouTubeEmbedNavigationPolicy.allowsSubframeNavigation(url),
            )
        }

        listOf(
            "http://www.youtube.com/player",
            "https://notyoutube.com/player",
            "https://youtube.com.evil.example/player",
            "https://evilgooglevideo.com/resource",
            "https://googlevideo.com.evil.example/resource",
            "https://www.google.com:444/recaptcha",
            "https://user@www.youtube.com/player",
            "file:///android_asset/player.html",
            "data:text/html,player",
            "not a URL",
        ).forEach { url ->
            assertFalse("Subframe must reject $url", YouTubeEmbedNavigationPolicy.allowsSubframeNavigation(url))
        }
    }

    @Test
    fun navigationOverrideBlocksUntrustedMainFrameAndAllowsOfficialEmbed() {
        assertFalse(
            YouTubeEmbedNavigationPolicy.shouldOverrideUrlLoading(
                isForMainFrame = true,
                rawUrl = "https://www.youtube.com/embed/jotiPMGFOqo",
            ),
        )
        assertTrue(
            YouTubeEmbedNavigationPolicy.shouldOverrideUrlLoading(
                isForMainFrame = true,
                rawUrl = "https://example.com/",
            ),
        )
    }

    @Test
    fun navigationOverrideAllowsRequiredSubframesAndBlocksUntrustedSubframes() {
        assertFalse(
            YouTubeEmbedNavigationPolicy.shouldOverrideUrlLoading(
                isForMainFrame = false,
                rawUrl = "https://r1.googlevideo.com/videoplayback",
            ),
        )
        assertTrue(
            YouTubeEmbedNavigationPolicy.shouldOverrideUrlLoading(
                isForMainFrame = false,
                rawUrl = "https://example.com/tracker",
            ),
        )
    }
}
