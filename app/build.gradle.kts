plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.google.services)
}

val generateLlamaLicenseAsset by tasks.registering(Copy::class) {
    from(rootProject.file("licenses/llama.cpp-MIT.txt"))
    into(layout.buildDirectory.dir("generated/llama-license-assets/licenses"))
}

android {
    ndkVersion = "29.0.14206865"
    sourceSets {
        getByName("test").resources.srcDir("../portable-core/tests")
        getByName("test").resources.srcDir("../contracts/canonical/v1/fixtures")
        getByName("test").resources.srcDir("../contracts/canonical/v1.1/fixtures")
        getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/llama-license-assets").get().asFile)
    }

    namespace = "com.example"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.aistudio.mungilengine.kxqmzv"
        minSdk = 21
        targetSdk = 36
        versionCode = 1
        versionName = "7.1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
        externalNativeBuild {
            cmake {
                cppFlags += listOf("-std=c++17")
                arguments += listOf("-DANDROID_STL=c++_shared")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        // Let AGP create/use its standard local debug keystore. CI must not
        // depend on a developer-specific keystore committed to the repository.
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        localeFilters += listOf("en", "in", "id")
    }

    packaging {
        resources {
            excludes += listOf(
                "/META-INF/{AL2.0,LGPL2.1}",
                "META-INF/versions/**",
                "DebugProbesKt.bin"
            )
        }
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.31.6"
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

tasks.named("preBuild").configure {
    dependsOn(generateLlamaLicenseAsset)
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    // Activity Result APIs require Fragment 1.3.0+; this line supports API 14+.
    implementation(libs.androidx.fragment)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    implementation(libs.androidx.navigation.compose)

    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)

    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.ai)
    // App Check 19+ raises minSdk above API 21; keep the complete App Check
    // provider set on the last API-21-compatible line while other Firebase
    // products continue to follow the BoM.
    implementation(libs.firebase.appcheck.core)
    implementation(libs.firebase.appcheck.playintegrity)
    implementation(libs.firebase.appcheck.debug)

    testImplementation(libs.junit)
    testImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.core)
    debugImplementation(libs.androidx.compose.ui.tooling)
}
