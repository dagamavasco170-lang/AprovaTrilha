import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Firebase configuration is injected by CI when GOOGLE_SERVICES_JSON_BASE64 is set.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

// Signing secrets may come from CI environment variables or the developer's
// untracked android/local.properties file. Environment variables take precedence.
val localSigningProperties =
    Properties().apply {
        val propertiesFile = rootProject.file("local.properties")
        if (propertiesFile.isFile) {
            propertiesFile.inputStream().use(::load)
        }
    }
val releaseStoreFilePath =
    System.getenv("ANDROID_RELEASE_KEYSTORE_FILE")?.takeIf { it.isNotBlank() }
        ?: localSigningProperties.getProperty("android.release.keystoreFile")?.takeIf { it.isNotBlank() }
val releaseStorePassword =
    System.getenv("ANDROID_RELEASE_STORE_PASSWORD")?.takeIf { it.isNotBlank() }
        ?: localSigningProperties.getProperty("android.release.storePassword")?.takeIf { it.isNotBlank() }
val releaseKeyAlias =
    System.getenv("ANDROID_RELEASE_KEY_ALIAS")?.takeIf { it.isNotBlank() }
        ?: localSigningProperties.getProperty("android.release.keyAlias")?.takeIf { it.isNotBlank() }
val releaseKeyPassword =
    System.getenv("ANDROID_RELEASE_KEY_PASSWORD")?.takeIf { it.isNotBlank() }
        ?: localSigningProperties.getProperty("android.release.keyPassword")?.takeIf { it.isNotBlank() }
val releaseSigningValues =
    listOf(
        releaseStoreFilePath,
        releaseStorePassword,
        releaseKeyAlias,
        releaseKeyPassword,
    )
val hasReleaseSigningConfiguration = releaseSigningValues.any { !it.isNullOrBlank() }
if (hasReleaseSigningConfiguration && releaseSigningValues.any { it.isNullOrBlank() }) {
    throw GradleException(
        "A assinatura Android está incompleta. Configure os quatro valores por ambiente ou local.properties.",
    )
}
val releaseStoreFile = releaseStoreFilePath?.let(rootProject::file)
if (hasReleaseSigningConfiguration && releaseStoreFile?.isFile != true) {
    throw GradleException("O arquivo da chave de assinatura Android não foi encontrado.")
}
val releaseSigningConfigured = hasReleaseSigningConfiguration

android {
    namespace = "br.com.editalradar.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "br.com.editalradar.app"
        minSdk = 24
        targetSdk = 36
        versionCode = 31
        versionName = "1.3.18"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (releaseSigningConfigured) {
            create("release") {
                storeFile = releaseStoreFile
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        getByName("release") {
            if (releaseSigningConfigured) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.activity.ktx)
    implementation(libs.androidx.fragment.ktx)
    implementation(libs.androidx.webkit)
    implementation(libs.coil.compose)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)

    testImplementation(libs.junit)
    testImplementation(libs.json)

    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.test.runner)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
