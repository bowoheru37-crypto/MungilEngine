#include <jni.h>

#include "llama.h"

#include <algorithm>
#include <cmath>
#include <climits>
#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <stdexcept>
#include <utility>
#include <unordered_map>
#include <vector>

namespace {

constexpr size_t kMaxPathBytes = 4096;
constexpr size_t kMaxSystemBytes = 8192;
constexpr size_t kMaxPromptBytes = 32768;
constexpr size_t kMaxOutputBytes = 65536;

// Declared before Session because its destructor updates the resident-session guard.
std::atomic<int> g_active_sessions{0};

struct Session {
    std::mutex operation_mutex;
    std::atomic<bool> cancelled{false};
    std::atomic<bool> closing{false};
    llama_model * model = nullptr;
    llama_context * context = nullptr;
    llama_batch_ext * batch = nullptr;
    const llama_vocab * vocab = nullptr;
    std::string loaded_path;
    bool counted_as_active = false;

    ~Session() {
        if (batch != nullptr) llama_batch_ext_free(batch);
        if (context != nullptr) llama_free(context);
        if (model != nullptr) llama_model_free(model);
        if (counted_as_active) g_active_sessions.fetch_sub(1, std::memory_order_relaxed);
    }
};

std::mutex g_sessions_mutex;
std::unordered_map<jlong, std::shared_ptr<Session>> g_sessions;
std::atomic<jlong> g_next_session{1};
std::once_flag g_backend_init_once;

void throw_java(JNIEnv * env, const char * class_name, const char * message) {
    if (env->ExceptionCheck()) return;
    jclass type = env->FindClass(class_name);
    if (type != nullptr) env->ThrowNew(type, message);
}

std::shared_ptr<Session> find_session(jlong handle) {
    std::lock_guard<std::mutex> guard(g_sessions_mutex);
    const auto found = g_sessions.find(handle);
    return found == g_sessions.end() ? nullptr : found->second;
}

bool read_bytes(JNIEnv * env, jbyteArray value, size_t max_bytes, std::string & output) {
    if (value == nullptr) return false;
    const jsize length = env->GetArrayLength(value);
    if (length < 0 || static_cast<size_t>(length) > max_bytes) return false;
    std::vector<jbyte> bytes(static_cast<size_t>(length));
    if (length > 0) env->GetByteArrayRegion(value, 0, length, bytes.data());
    if (env->ExceptionCheck()) return false;
    if (bytes.empty()) {
        output.clear();
        return true;
    }
    output.assign(reinterpret_cast<const char *>(bytes.data()), bytes.size());
    return output.find('\0') == std::string::npos;
}

bool abort_requested(void * user_data) {
    const auto * session = static_cast<const Session *>(user_data);
    return session == nullptr || session->cancelled.load(std::memory_order_relaxed) ||
           session->closing.load(std::memory_order_relaxed);
}

bool model_load_progress(float, void * user_data) {
    return !abort_requested(user_data);
}

void add_sampler_or_throw(llama_sampler * chain, llama_sampler * sampler) {
    if (sampler == nullptr) throw std::runtime_error("Unable to allocate a local sampler stage.");
    llama_sampler_chain_add(chain, sampler);
}

std::string make_chat_prompt(const llama_model * model, const std::string & system,
                             const std::string & prompt) {
    const llama_chat_message messages[] = {
        {"system", system.c_str()},
        {"user", prompt.c_str()},
    };
    const char * chat_template = llama_model_chat_template(model, nullptr);
    if (chat_template == nullptr || chat_template[0] == '\0') {
        return "System: " + system + "\nUser: " + prompt + "\nAssistant:";
    }

    const size_t suggested = std::max<size_t>(512, (system.size() + prompt.size()) * 2 + 256);
    if (suggested > static_cast<size_t>(INT32_MAX)) {
        throw std::runtime_error("Formatted local prompt is too large.");
    }
    std::vector<char> buffer(suggested);
    int32_t written = llama_chat_apply_template(
        chat_template, messages, 2, true, buffer.data(), static_cast<int32_t>(buffer.size()));
    if (written < 0) throw std::runtime_error("Model chat template formatting failed.");
    if (static_cast<size_t>(written) >= buffer.size()) {
        buffer.resize(static_cast<size_t>(written) + 1);
        written = llama_chat_apply_template(
            chat_template, messages, 2, true, buffer.data(), static_cast<int32_t>(buffer.size()));
        if (written < 0 || static_cast<size_t>(written) >= buffer.size()) {
            throw std::runtime_error("Model chat template exceeded the bounded prompt buffer.");
        }
    }
    return std::string(buffer.data(), static_cast<size_t>(written));
}

void set_prompt_batch(Session & session, const std::vector<llama_token> & tokens) {
    llama_batch_ext_clear(session.batch);
    for (size_t i = 0; i < tokens.size(); ++i) {
        const int32_t index = llama_batch_ext_add_token(session.batch, 0, tokens[i]);
        if (index < 0) throw std::runtime_error("Unable to allocate local inference prompt batch.");
        const llama_pos position = static_cast<llama_pos>(i);
        if (!llama_batch_ext_set_pos(session.batch, index, &position) ||
            !llama_batch_ext_set_output_logits(session.batch, index, i + 1 == tokens.size())) {
            throw std::runtime_error("Unable to configure local inference prompt batch.");
        }
    }
}

jbyteArray make_byte_array(JNIEnv * env, const std::string & value) {
    if (value.size() > kMaxOutputBytes || value.size() > static_cast<size_t>(INT32_MAX)) {
        throw_java(env, "java/lang/IllegalStateException", "Local model output exceeded the byte limit.");
        return nullptr;
    }
    jbyteArray result = env->NewByteArray(static_cast<jsize>(value.size()));
    if (result == nullptr) return nullptr;
    if (!value.empty()) {
        env->SetByteArrayRegion(result, 0, static_cast<jsize>(value.size()),
                                reinterpret_cast<const jbyte *>(value.data()));
    }
    return result;
}

} // namespace

extern "C" JNIEXPORT jlong JNICALL
Java_ai_mungil_engine_LlamaCppNative_nativeCreate(JNIEnv * env, jobject) {
    try {
        std::call_once(g_backend_init_once, [] { llama_backend_init(); });
        const jlong handle = g_next_session.fetch_add(1, std::memory_order_relaxed);
        if (handle <= 0) {
            throw_java(env, "java/lang/IllegalStateException", "Native model handle space exhausted.");
            return 0;
        }
        std::lock_guard<std::mutex> guard(g_sessions_mutex);
        if (g_active_sessions.load(std::memory_order_relaxed) != 0) {
            throw_java(env, "java/lang/IllegalStateException", "Only one in-process model may be resident on this device.");
            return 0;
        }
        auto session = std::make_shared<Session>();
        session->counted_as_active = true;
        g_active_sessions.fetch_add(1, std::memory_order_relaxed);
        g_sessions.emplace(handle, std::move(session));
        return handle;
    } catch (const std::exception & error) {
        throw_java(env, "java/lang/IllegalStateException", error.what());
        return 0;
    }
}

extern "C" JNIEXPORT jboolean JNICALL
Java_ai_mungil_engine_LlamaCppNative_nativeLoad(JNIEnv * env, jobject, jlong handle,
                                                jbyteArray path_bytes, jint context_tokens,
                                                jint threads) {
    auto session = find_session(handle);
    if (!session) {
        throw_java(env, "java/lang/IllegalStateException", "Native model session is unavailable.");
        return JNI_FALSE;
    }

    std::string path;
    if (!read_bytes(env, path_bytes, kMaxPathBytes, path) || path.empty()) {
        throw_java(env, "java/lang/IllegalArgumentException", "Model path is invalid.");
        return JNI_FALSE;
    }
    if (context_tokens < 256 || context_tokens > 4096 || threads < 1 || threads > 4) {
        throw_java(env, "java/lang/IllegalArgumentException", "Local model context or thread budget is invalid.");
        return JNI_FALSE;
    }

    std::lock_guard<std::mutex> operation(session->operation_mutex);
    if (session->closing.load(std::memory_order_relaxed) ||
        session->cancelled.load(std::memory_order_relaxed)) return JNI_FALSE;
    if (session->model != nullptr) {
        if (session->loaded_path == path && session->context != nullptr &&
            session->batch != nullptr && session->vocab != nullptr) return JNI_TRUE;
        throw_java(env, "java/lang/IllegalStateException", "A model is already resident or the native session is only partially initialized.");
        return JNI_FALSE;
    }

    try {
        llama_model_params model_params = llama_model_default_params();
        model_params.n_gpu_layers = 0;
        model_params.load_mode = LLAMA_LOAD_MODE_MMAP;
        model_params.progress_callback = model_load_progress;
        model_params.progress_callback_user_data = session.get();
        session->model = llama_model_load_from_file(path.c_str(), model_params);
        if (session->model == nullptr) {
            if (abort_requested(session.get())) return JNI_FALSE;
            throw std::runtime_error("llama.cpp could not load the verified GGUF model.");
        }
        session->loaded_path = path;
        if (abort_requested(session.get())) return JNI_FALSE;

        llama_context_params context_params = llama_context_default_params();
        context_params.n_ctx = static_cast<uint32_t>(context_tokens);
        context_params.n_batch = static_cast<uint32_t>(context_tokens);
        context_params.n_ubatch = std::min<uint32_t>(static_cast<uint32_t>(context_tokens), 128U);
        context_params.n_seq_max = 1;
        context_params.n_threads = threads;
        context_params.n_threads_batch = threads;
        context_params.no_perf = true;
        context_params.abort_callback = abort_requested;
        context_params.abort_callback_data = session.get();

        session->context = llama_init_from_model(session->model, context_params);
        if (session->context == nullptr) {
            throw std::runtime_error("llama.cpp could not allocate a bounded inference context.");
        }
        session->batch = llama_batch_ext_init(session->context);
        if (session->batch == nullptr) {
            throw std::runtime_error("llama.cpp could not allocate the inference batch.");
        }
        session->vocab = llama_model_get_vocab(session->model);
        if (session->vocab == nullptr) {
            throw std::runtime_error("GGUF model has no usable vocabulary.");
        }
        return JNI_TRUE;
    } catch (const std::exception & error) {
        throw_java(env, "java/lang/IllegalStateException", error.what());
        return JNI_FALSE;
    }
}

extern "C" JNIEXPORT jbyteArray JNICALL
Java_ai_mungil_engine_LlamaCppNative_nativeGenerate(JNIEnv * env, jobject, jlong handle,
                                                    jbyteArray system_bytes, jbyteArray prompt_bytes,
                                                    jint max_output_tokens, jfloat temperature,
                                                    jint seed) {
    auto session = find_session(handle);
    if (!session) {
        throw_java(env, "java/lang/IllegalStateException", "Native model session is unavailable.");
        return nullptr;
    }

    std::string system;
    std::string prompt;
    if (!read_bytes(env, system_bytes, kMaxSystemBytes, system) ||
        !read_bytes(env, prompt_bytes, kMaxPromptBytes, prompt) ||
        system.empty() || prompt.empty()) {
        throw_java(env, "java/lang/IllegalArgumentException", "Local inference prompt is invalid or too large.");
        return nullptr;
    }
    if (max_output_tokens < 16 || max_output_tokens > 512 ||
        !std::isfinite(temperature) || temperature < 0.0F || temperature > 1.0F) {
        throw_java(env, "java/lang/IllegalArgumentException", "Local inference sampling budget is invalid.");
        return nullptr;
    }

    std::lock_guard<std::mutex> operation(session->operation_mutex);
    if (abort_requested(session.get())) return nullptr;
    if (session->model == nullptr || session->context == nullptr ||
        session->batch == nullptr || session->vocab == nullptr) {
        throw_java(env, "java/lang/IllegalStateException", "Load and verify a local GGUF model before inference.");
        return nullptr;
    }

    try {
        llama_memory_clear(llama_get_memory(session->context), true);
        const std::string formatted = make_chat_prompt(session->model, system, prompt);
        if (formatted.empty() || formatted.size() > kMaxPromptBytes) {
            throw std::runtime_error("Formatted local prompt exceeded the byte limit.");
        }

        const int32_t required_tokens = -llama_tokenize(
            session->vocab, formatted.c_str(), static_cast<int32_t>(formatted.size()),
            nullptr, 0, true, true);
        if (required_tokens <= 0) throw std::runtime_error("Local prompt tokenization failed.");
        const uint32_t context_limit = llama_n_ctx(session->context);
        if (static_cast<uint32_t>(required_tokens) + static_cast<uint32_t>(max_output_tokens) > context_limit) {
            throw std::runtime_error("Prompt and output exceed the selected model context budget.");
        }

        std::vector<llama_token> prompt_tokens(static_cast<size_t>(required_tokens));
        const int32_t tokenized = llama_tokenize(
            session->vocab, formatted.c_str(), static_cast<int32_t>(formatted.size()),
            prompt_tokens.data(), required_tokens, true, true);
        if (tokenized < 0 || tokenized != required_tokens) {
            throw std::runtime_error("Local prompt tokenization returned an inconsistent token count.");
        }

        set_prompt_batch(*session, prompt_tokens);
        if (llama_process(session->context, LLAMA_PROCESS_TYPE_DECODE, session->batch) != 0) {
            if (abort_requested(session.get())) return nullptr;
            throw std::runtime_error("llama.cpp failed to evaluate the local prompt.");
        }

        llama_sampler_chain_params sampler_params = llama_sampler_chain_default_params();
        sampler_params.no_perf = true;
        llama_sampler * sampler = llama_sampler_chain_init(sampler_params);
        if (sampler == nullptr) throw std::runtime_error("Unable to create the local sampler.");
        struct SamplerGuard {
            llama_sampler * value;
            ~SamplerGuard() { if (value != nullptr) llama_sampler_free(value); }
        } sampler_guard{sampler};

        if (temperature <= 0.001F) {
            add_sampler_or_throw(sampler, llama_sampler_init_greedy());
        } else {
            add_sampler_or_throw(sampler, llama_sampler_init_top_k(40));
            add_sampler_or_throw(sampler, llama_sampler_init_top_p(0.90F, 1));
            add_sampler_or_throw(sampler, llama_sampler_init_temp(temperature));
            add_sampler_or_throw(sampler, llama_sampler_init_dist(static_cast<uint32_t>(seed)));
        }

        std::string output;
        output.reserve(std::min<size_t>(static_cast<size_t>(max_output_tokens) * 24U, kMaxOutputBytes));
        for (int32_t index = 0; index < max_output_tokens; ++index) {
            if (abort_requested(session.get())) return nullptr;
            const llama_token next = llama_sampler_sample(sampler, session->context, -1);
            if (llama_vocab_is_eog(session->vocab, next)) break;

            char piece[8192];
            const int32_t piece_size = llama_token_to_piece(
                session->vocab, next, piece, static_cast<int32_t>(sizeof(piece)), 0, true);
            if (piece_size < 0) throw std::runtime_error("Local model token piece exceeded the decoder buffer.");
            output.append(piece, static_cast<size_t>(piece_size));
            if (output.size() > kMaxOutputBytes) {
                throw std::runtime_error("Local model output exceeded the byte limit.");
            }

            if (index + 1 < max_output_tokens) {
                llama_batch_ext_clear(session->batch);
                const int32_t batch_index = llama_batch_ext_add_token(session->batch, 0, next);
                if (batch_index < 0) throw std::runtime_error("Unable to allocate the decode batch.");
                const llama_pos position = static_cast<llama_pos>(prompt_tokens.size() + static_cast<size_t>(index));
                if (!llama_batch_ext_set_pos(session->batch, batch_index, &position) ||
                    !llama_batch_ext_set_output_logits(session->batch, batch_index, true)) {
                    throw std::runtime_error("Unable to configure the decode batch.");
                }
                if (llama_process(session->context, LLAMA_PROCESS_TYPE_DECODE, session->batch) != 0) {
                    if (abort_requested(session.get())) return nullptr;
                    throw std::runtime_error("llama.cpp failed during token decoding.");
                }
            }
        }
        if (abort_requested(session.get())) return nullptr;
        return make_byte_array(env, output);
    } catch (const std::exception & error) {
        if (abort_requested(session.get())) return nullptr;
        throw_java(env, "java/lang/IllegalStateException", error.what());
        return nullptr;
    }
}

extern "C" JNIEXPORT void JNICALL
Java_ai_mungil_engine_LlamaCppNative_nativeResetCancellation(JNIEnv *, jobject, jlong handle) {
    auto session = find_session(handle);
    if (!session) return;
    std::lock_guard<std::mutex> operation(session->operation_mutex);
    if (!session->closing.load(std::memory_order_relaxed)) {
        session->cancelled.store(false, std::memory_order_relaxed);
    }
}

extern "C" JNIEXPORT void JNICALL
Java_ai_mungil_engine_LlamaCppNative_nativeCancel(JNIEnv *, jobject, jlong handle) {
    auto session = find_session(handle);
    if (session) session->cancelled.store(true, std::memory_order_relaxed);
}

extern "C" JNIEXPORT void JNICALL
Java_ai_mungil_engine_LlamaCppNative_nativeClose(JNIEnv *, jobject, jlong handle) {
    std::shared_ptr<Session> session;
    {
        std::lock_guard<std::mutex> guard(g_sessions_mutex);
        const auto found = g_sessions.find(handle);
        if (found == g_sessions.end()) return;
        session = std::move(found->second);
        g_sessions.erase(found);
    }
    session->closing.store(true, std::memory_order_relaxed);
    session->cancelled.store(true, std::memory_order_relaxed);
    // Wait for an in-flight load/decode call to observe cancellation and leave
    // the operation lock before allowing the owning backend to finish unloading.
    std::lock_guard<std::mutex> operation(session->operation_mutex);
}

extern "C" JNIEXPORT jstring JNICALL
Java_ai_mungil_engine_LlamaCppNative_nativeVersion(JNIEnv * env, jobject) {
    return env->NewStringUTF(llama_version());
}
