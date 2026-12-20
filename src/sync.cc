// Copyright (c) 2015 Anatoly Ikorsky

#include <napi.h>
#include <string>
#include <vector>
#include "sync.h"
#include "tiff_multipage.h"

Napi::Value JoinSync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() != 2) {
        Napi::Error::New(env,
            "Expected arguments: (\"output/file/name\", [\"file\", \"names\"])")
            .ThrowAsJavaScriptException();
        return env.Undefined();
    }
    if (!info[0].IsString()) {
        Napi::TypeError::New(env, "First argument is not String")
            .ThrowAsJavaScriptException();
        return env.Undefined();
    }
    if (!info[1].IsArray()) {
        Napi::TypeError::New(env, "Second argument is not Array")
            .ThrowAsJavaScriptException();
        return env.Undefined();
    }

    std::string output = info[0].As<Napi::String>().Utf8Value();
    Napi::Array filenames = info[1].As<Napi::Array>();
    if (filenames.Length() == 0) {
        Napi::Error::New(env, "No input files").ThrowAsJavaScriptException();
        return env.Undefined();
    }

    std::vector<std::string> input;
    input.reserve(filenames.Length());
    for (uint32_t i = 0; i < filenames.Length(); ++i) {
        Napi::Value name = filenames[i];
        if (!name.IsString()) {
            Napi::TypeError::New(env, "Non string found in input file names array")
                .ThrowAsJavaScriptException();
            return env.Undefined();
        }
        input.push_back(name.As<Napi::String>().Utf8Value());
    }

    const std::string result = JoinTiff(output, input);
    if (!result.empty()) {
        Napi::Error::New(env, result).ThrowAsJavaScriptException();
    }
    return env.Undefined();
}
