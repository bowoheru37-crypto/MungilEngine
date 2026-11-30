package com.example.engine

/**
 * JNI facade for the pinned llama.cpp v1.1.0 ARM64 build.
 * The GGUF is always loaded from app-private storage.
 */
class NativeLlamaBridge {
    companion object {
        init { System.loadLibrary("mungil_llm") }
    }

    external fun nativeLoad(modelPath: String, contextTokens: Int, threads: Int): Boolean
    external fun nativeGenerate(prompt: String, maxTokens: Int): String?
    external fun nativeUnload()
    external fun nativeCancel()
    external fun nativeResetCancel()
}
