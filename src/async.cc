// Copyright (c) 2015 Anatoly Ikorsky

#include <napi.h>
#include <string>
#include <utility>
#include <vector>
#include "async.h"
#include "tiff_multipage.h"

namespace {

Napi::Value ValidateArguments(const Napi::CallbackInfo& info,
                              std::string& output,
                              std::vector<std::string>& input) {
    Napi::Env env = info.Env();

    if (info.Length() != 3) {
        Napi::Error::New(env,
            "Expected arguments: (\"output/file/name\", [\"file\", \"names\"], callback)")
            .ThrowAsJavaScriptException();
        return env.Null();
    }
    if (!info[0].IsString()) {
        Napi::TypeError::New(env, "First argument is not a String")
            .ThrowAsJavaScriptException();
        return env.Null();
    }
    if (!info[1].IsArray()) {
        Napi::TypeError::New(env, "Second argument is not an Array")
            .ThrowAsJavaScriptException();
        return env.Null();
    }
    if (!info[2].IsFunction()) {
        Napi::TypeError::New(env, "Third argument is not a Function")
            .ThrowAsJavaScriptException();
        return env.Null();
    }

    output = info[0].As<Napi::String>().Utf8Value();
    Napi::Array filenames = info[1].As<Napi::Array>();
    if (filenames.Length() == 0) {
        Napi::Error::New(env, "No input files").ThrowAsJavaScriptException();
        return env.Null();
    }

    input.reserve(filenames.Length());
    for (uint32_t i = 0; i < filenames.Length(); ++i) {
        Napi::Value name = filenames[i];
        if (!name.IsString()) {
            Napi::TypeError::New(env, "Non string found in input file names array")
                .ThrowAsJavaScriptException();
            return env.Null();
        }
        input.push_back(name.As<Napi::String>().Utf8Value());
    }

    return env.Undefined();
}

class TiffMultipageWorker final : public Napi::AsyncWorker {
public:
    TiffMultipageWorker(Napi::Function callback,
                        std::string output,
                        std::vector<std::string> input)
        : Napi::AsyncWorker(callback),
          output_(std::move(output)),
          input_(std::move(input)) {}

protected:
    void Execute() override {
        result_ = JoinTiff(output_, input_);
        if (!result_.empty()) {
            SetError(result_);
        }
    }

    void OnOK() override {
        Callback().Call({Env().Null(), Env().Null()});
    }

    void OnError(const Napi::Error& error) override {
        Callback().Call({error.Value(), Env().Null()});
    }

private:
    std::string output_;
    std::vector<std::string> input_;
    std::string result_;
};

}  // namespace

Napi::Value JoinAsync(const Napi::CallbackInfo& info) {
    std::string output;
    std::vector<std::string> input;
    Napi::Value validated = ValidateArguments(info, output, input);
    if (!validated.IsUndefined()) {
        return validated;
    }

    auto* worker = new TiffMultipageWorker(
        info[2].As<Napi::Function>(), std::move(output), std::move(input));
    worker->Queue();
    return info.Env().Undefined();
}
