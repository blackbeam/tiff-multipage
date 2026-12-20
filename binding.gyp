{
  "targets": [
    {
      "target_name": "tiff-multipage",
      "sources": [
        "src/module.cc",
        "src/sync.cc",
        "src/async.cc",
        "src/tiff_multipage.cc"
      ],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include\")",
        "."
      ],
      "dependencies": [
        "<!(node -p \"require('node-addon-api').gyp\")"
      ],
      "cflags!": ["-fno-exceptions"],
      "cflags_cc!": ["-fno-exceptions"],
      "cflags_cc": ["-std=c++17", "-fexceptions"],
      "defines": ["NAPI_CPP_EXCEPTIONS"],
      "xcode_settings": {
        "CLANG_CXX_LANGUAGE_STANDARD": "c++17",
        "GCC_ENABLE_CPP_EXCEPTIONS": "YES"
      },
      "msvs_settings": {
        "VCCLCompilerTool": {
          "AdditionalOptions": ["/std:c++17"],
          "ExceptionHandling": 1
        }
      },
      "conditions": [
        ["OS=='win'", {
          "libraries": ["libtiff.lib"]
        }],
        ["OS!='win'", {
          "libraries": ["<!@(pkg-config --libs libtiff-4)"],
          "include_dirs": ["<!@(pkg-config --cflags-only-I libtiff-4 | sed s/-I//g)"]
        }]
      ]
    }
  ]
}
