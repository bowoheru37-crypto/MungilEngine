# Keep metadata used by Kotlin/Java annotations and generic signatures.
# kotlinx.serialization uses compiler-generated serializers referenced by typed APIs;
# avoid a package-wide keep rule so R8 can shrink and optimize unused engine code.
-keepattributes *Annotation*,Signature
