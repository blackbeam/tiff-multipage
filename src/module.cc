// Copyright (c) 2015 Anatoly Ikorsky

#include <napi.h>
#include "async.h"
#include "sync.h"

Napi::Object InitAll(Napi::Env env, Napi::Object exports) {
    exports.Set("JoinAsync", Napi::Function::New(env, JoinAsync));
    exports.Set("JoinSync", Napi::Function::New(env, JoinSync));
    return exports;
}

NODE_API_MODULE(tiff_multipage, InitAll)
