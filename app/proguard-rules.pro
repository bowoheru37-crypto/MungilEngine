# Keep metadata used by Kotlin/Java annotations and generic signatures.
# kotlinx.serialization uses compiler-generated serializers referenced by typed APIs;
# avoid a package-wide keep rule so R8 can shrink and optimize unused engine code.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Preserve API-level gated adapters annotated with @Keep (e.g. Api23/24/29 helpers).
-keep @androidx.annotation.Keep class * { *; }
-keepclassmembers class * {
    @androidx.annotation.Keep *;
}


# JNI symbol names are resolved by the pinned native llama.cpp bridge.
-keep class ai.mungil.engine.LlamaCppNative { *; }
