#include <jni.h>
#include <android/log.h>
#include <algorithm>
#include <atomic>
#include <mutex>
#include <string>
#include <vector>
#include "llama.h"

#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "MungilLLM", __VA_ARGS__)

namespace {
std::mutex g_mutex;
llama_model * g_model = nullptr;
int32_t g_context_limit = 1024;
int32_t g_threads = 2;
bool g_backend_ready = false;
std::atomic<bool> g_cancel_requested{false};

void release_model() {
    if (g_model) {
        llama_model_free(g_model);
        g_model = nullptr;
    }
}

std::string from_jstring(JNIEnv * env, jstring value) {
    if (!value) return {};
    const char * chars = env->GetStringUTFChars(value, nullptr);
    if (!chars) return {};
    std::string result(chars);
    env->ReleaseStringUTFChars(value, chars);
    return result;
}
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_example_engine_NativeLlamaBridge_nativeLoad(
    JNIEnv * env, jobject, jstring model_path, jint context_tokens, jint threads) {
    std::lock_guard<std::mutex> lock(g_mutex);
    const std::string path = from_jstring(env, model_path);
    if (path.empty() || context_tokens < 256 || context_tokens > 4096 || threads < 1 || threads > 4) {
        return JNI_FALSE;
    }
    g_cancel_requested.store(false);
    release_model();
    if (!g_backend_ready) {
        llama_backend_init();
        g_backend_ready = true;
    }
    llama_model_params params = llama_model_default_params();
    params.n_gpu_layers = 0;
    g_model = llama_model_load_from_file(path.c_str(), params);
    if (!g_model) {
        LOGE("Failed to load GGUF model: %s", path.c_str());
        return JNI_FALSE;
    }
    g_context_limit = context_tokens;
    g_threads = threads;
    return JNI_TRUE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_example_engine_NativeLlamaBridge_nativeGenerate(
    JNIEnv * env, jobject, jstring prompt_value, jint max_tokens) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (!g_model || !prompt_value || max_tokens < 1 || max_tokens > 512) return nullptr;
    const std::string prompt = from_jstring(env, prompt_value);
    if (prompt.empty() || prompt.size() > 8192) return nullptr;

    const llama_vocab * vocab = llama_model_get_vocab(g_model);
    const int32_t needed = -llama_tokenize(vocab, prompt.c_str(), (int32_t) prompt.size(), nullptr, 0, true, true);
    if (needed <= 0 || needed > g_context_limit - max_tokens) return nullptr;
    std::vector<llama_token> tokens((size_t) needed);
    if (llama_tokenize(vocab, prompt.c_str(), (int32_t) prompt.size(), tokens.data(), (int32_t) tokens.size(), true, true) < 0) {
        return nullptr;
    }

    llama_context_params cp = llama_context_default_params();
    cp.n_ctx = (uint32_t) g_context_limit;
    cp.n_batch = (uint32_t) std::min(g_context_limit, std::max(64, needed));
    cp.n_threads = g_threads;
    cp.n_threads_batch = g_threads;
    cp.no_perf = true;
    llama_context * ctx = llama_init_from_model(g_model, cp);
    if (!ctx) return nullptr;

    llama_sampler_chain_params sp = llama_sampler_chain_default_params();
    llama_sampler * sampler = llama_sampler_chain_init(sp);
    if (!sampler) {
        llama_free(ctx);
        return nullptr;
    }
    llama_sampler_chain_add(sampler, llama_sampler_init_greedy());

    llama_batch_ext * batch = llama_batch_ext_init(ctx);
    if (!batch) {
        llama_sampler_free(sampler);
        llama_free(ctx);
        return nullptr;
    }

    llama_batch_ext_clear(batch);
    for (int32_t i = 0; i < needed; ++i) {
        const int32_t index = llama_batch_ext_add_token(batch, 0, tokens[(size_t)i]);
        const llama_pos position = i;
        if (index < 0 || !llama_batch_ext_set_pos(batch, index, &position)) {
            llama_batch_ext_free(batch);
            llama_sampler_free(sampler);
            llama_free(ctx);
            return nullptr;
        }
    }
    if (!llama_batch_ext_set_output_logits(batch, needed - 1, true)) {
        llama_batch_ext_free(batch);
        llama_sampler_free(sampler);
        llama_free(ctx);
        return nullptr;
    }

    std::string output;
    bool ok = llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, batch) == 0;
    int32_t position = needed;
    for (int32_t step = 0; ok && step < max_tokens && position < g_context_limit; ++step) {
        if (g_cancel_requested.load()) break;
        const llama_token token = llama_sampler_sample(sampler, ctx, -1);
        if (llama_vocab_is_eog(vocab, token)) break;

        char piece[512];
        int32_t count = llama_token_to_piece(vocab, token, piece, (int32_t)sizeof(piece), 0, true);
        if (count < 0) {
            std::vector<char> larger((size_t)(-count) + 1);
            count = llama_token_to_piece(vocab, token, larger.data(), (int32_t)larger.size(), 0, true);
            if (count > 0) output.append(larger.data(), (size_t)count);
        } else if (count > 0) {
            output.append(piece, (size_t)count);
        }
        if (output.size() > 16384) break;

        llama_batch_ext_clear(batch);
        const int32_t index = llama_batch_ext_add_token(batch, 0, token);
        const llama_pos next_position = position;
        if (index < 0 || !llama_batch_ext_set_pos(batch, index, &next_position) ||
            !llama_batch_ext_set_output_logits(batch, index, true)) {
            ok = false;
            break;
        }
        ok = llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, batch) == 0;
        ++position;
    }

    const bool cancelled = g_cancel_requested.load();
    llama_batch_ext_free(batch);
    llama_sampler_free(sampler);
    llama_free(ctx);
    if (!ok || cancelled || output.empty()) return nullptr;
    return env->NewStringUTF(output.c_str());
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_engine_NativeLlamaBridge_nativeUnload(JNIEnv *, jobject) {
    std::lock_guard<std::mutex> lock(g_mutex);
    release_model();
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_engine_NativeLlamaBridge_nativeCancel(JNIEnv *, jobject) {
    g_cancel_requested.store(true);
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_engine_NativeLlamaBridge_nativeResetCancel(JNIEnv *, jobject) {
    g_cancel_requested.store(false);
}
