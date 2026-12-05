# Keep metadata used by Kotlin/Java annotations and generic signatures.
# kotlinx.serialization uses compiler-generated serializers referenced by typed APIs;
# keep only generated $$serializer descriptors and companion serializer accessors.
-keepattributes RuntimeVisibleAnnotations,AnnotationDefault,*Annotation*,Signature,InnerClasses,EnclosingMethod

-keepclassmembers class com.example.engine.** {
    *** Companion;
}

-keep,includedescriptorclasses class com.example.engine.**$$serializer {
    *;
}

-dontnote kotlinx.serialization.**

