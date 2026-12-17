import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The server the app shows: production, unless a build for a PC on the Wi-Fi asks for another one.
val production = "https://chess.thesweetspotgame.cloud"
val serverUrl = providers.gradleProperty("serverUrl").getOrElse(production)
// Such a build is another app, « Hortus essai » (app.hortuschess.essai): it installs beside the real one, talks
// plain HTTP to the PC, and neither updates itself nor gets notifications.
val trial = serverUrl != production

// The notifications (Push.kt) need the Firebase project's app/google-services.json, kept out of the
// repository (docs/android.md). Without it the app builds all the same, and simply gets no notification.
if (file("google-services.json").exists() && !trial) {
    apply(plugin = "com.google.gms.google-services")
}
// Where the latest build is published (a GitHub release): the app updates itself from there (Updater.kt).
val releasesUrl = providers.gradleProperty("releasesUrl")
    .getOrElse("https://github.com/LeoHugues/hortus-chess/releases/latest/download")

// Every build is newer than the previous one: the number of commits, so that an update installs over the app.
val commitCount = runCatching {
    providers.exec { commandLine("git", "rev-list", "--count", "HEAD") }.standardOutput.asText.get().trim().toInt()
}.getOrDefault(1)
val appVersionCode = providers.gradleProperty("versionCode").map { it.toInt() }.getOrElse(commitCount)

// The key the app is signed with: always the same one, or Android refuses to update it in place.
// Kept out of the repository (see docs/android.md); without it, the PC's debug key.
val keystore = providers.environmentVariable("HORTUS_KEYSTORE").orNull?.let { file(it) }

android {
    namespace = "app.hortuschess"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.hortuschess"
        minSdk = 28 // Hotwire Native's minimum
        targetSdk = 36
        versionCode = appVersionCode
        versionName = "1.0.$appVersionCode"
        buildConfigField("String", "SERVER_URL", "\"$serverUrl\"")
        buildConfigField("String", "RELEASES_URL", if (trial) "\"\"" else "\"$releasesUrl\"")
        if (trial) applicationIdSuffix = ".essai"
        manifestPlaceholders["appLabel"] = if (trial) "Hortus essai" else "@string/app_name"
        manifestPlaceholders["cleartext"] = trial.toString()
    }

    signingConfigs {
        if (keystore != null && keystore.exists()) {
            create("hortus") {
                storeFile = keystore
                storePassword = providers.environmentVariable("HORTUS_KEYSTORE_PASSWORD").get()
                keyAlias = providers.environmentVariable("HORTUS_KEY_ALIAS").getOrElse("hortus-chess")
                keyPassword = providers.environmentVariable("HORTUS_KEY_PASSWORD")
                    .orElse(providers.environmentVariable("HORTUS_KEYSTORE_PASSWORD")).get()
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("hortus") ?: signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("dev.hotwire:core:1.4.1")
    implementation("dev.hotwire:navigation-fragments:1.4.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    // The shared account's sign-in in the phone's browser, which can use passkeys (SignIn.kt).
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("com.google.android.material:material:1.12.0")
    // The notifications (« À toi de jouer »), pushed by the server through Firebase Cloud Messaging (Push.kt).
    implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
    implementation("com.google.firebase:firebase-messaging")
}
