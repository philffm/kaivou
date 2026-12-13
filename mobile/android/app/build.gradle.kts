plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "eu.byphil.aishcompanion"
    compileSdk = 35

    defaultConfig {
        applicationId = "eu.byphil.kaivou"
        minSdk = 26
        targetSdk = 35
        // The release workflow passes the extension's version (-PversionName=2.2.19 -PversionCode=20219). Without them (F-Droid
        // builds a tag as it is) the same two numbers are read from current_version.json.
        val repoVersion = Regex("\"version\"\\s*:\\s*\"([0-9.]+)\"")
            .find(rootProject.projectDir.resolve("../../current_version.json").readText())!!.groupValues[1]
        versionCode = (project.findProperty("versionCode") as String?)?.toInt()
            ?: repoVersion.split(".").let { (a, b, c) -> a.toInt() * 10000 + b.toInt() * 100 + c.toInt() }
        versionName = (project.findProperty("versionName") as String?) ?: repoVersion
    }
    // "full" is the app as released on GitHub. "fdroid" holds free software only: the QR code is read with ZXing instead of
    // Google's scanner, and there is no on-device model (its runtime comes as ready-made binaries). Their code: src/full, src/fdroid.
    flavorDimensions += "store"
    productFlavors {
        create("full") { dimension = "store"; isDefault = true }
        create("fdroid") { dimension = "store" }
    }
    // no dependency list encrypted for Google in the APK
    dependenciesInfo { includeInApk = false; includeInBundle = false }
    // Release signing only when the workflow provides a keystore; local and CI builds without one stay debug-signed.
    val keystorePath = System.getenv("ANDROID_KEYSTORE_FILE")
    signingConfigs {
        if (keystorePath != null) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            if (keystorePath != null) signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false   // no shrinking until a release build has been tried on a device
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }
    // The starter feeds live in the repo (shared/suggested-feeds.json); the app ships a copy and refreshes it from GitHub.
    sourceSets.getByName("main").assets.srcDir(rootProject.projectDir.resolve("../../shared"))
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true }
}

kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.09.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.window:window:1.4.0")   // where a foldable's hinge is, and whether it is half open (book and tabletop postures)
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.core:core:1.15.0")   // FileProvider: hands a recommendation's file to the app it is shared with
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")   // library sync: WebDAV needs PROPFIND and MKCOL, which HttpURLConnection refuses
    "fullImplementation"("com.google.android.gms:play-services-code-scanner:16.1.0")
    "fullImplementation"("com.google.ai.edge.litertlm:litertlm-android:0.18.0")
    "fdroidImplementation"("com.journeyapps:zxing-android-embedded:4.3.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
}

// Books are read in the extension's own reading view: the Kaivou build of the extension is made (plugin/scripts/build.js, needs node)
// and what the view loads is copied into the app's assets, under reader/. The page that opens it is src/main/assets/bookpage.
val repo = rootProject.projectDir.resolve("../..")
val readerAssets = layout.buildDirectory.dir("reader-assets")
val buildExtension = tasks.register<Exec>("buildExtensionForReader") {
    workingDir = repo
    commandLine("node", "plugin/scripts/build.js", "ios", "--kaivo")   // the store build (no prices or checkout), which the iPhone app carries too
}
val bundleReader = tasks.register<Sync>("bundleReader") {
    dependsOn(buildExtension)
    from(repo.resolve("plugin/dev/kaivo-extension-ios")) { include("modules/**", "content/**", "_locales/**", "fonts/**", "styles.css") }
    into(readerAssets.map { it.dir("reader") })
    // assets whose folder begins with "_" are left out of an APK: the translations travel as locales/
    eachFile { if (path.startsWith("_locales/")) path = path.removePrefix("_") }
    includeEmptyDirs = false
}
android.sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.get().asFile.resolve("reader-assets"))
tasks.named("preBuild") { dependsOn(bundleReader) }
