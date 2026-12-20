# tiff-multipage

A Node.js addon that merges TIFF files (including every directory/page of each input) into one multipage TIFF.

## Requirements

- Node.js 18 or newer.
- libtiff 4 and its development headers.
- A C++17 compiler and Python, required by `node-gyp`.
- On Unix-like systems, `pkg-config` must be able to locate `libtiff-4`.

On macOS with Homebrew:

```bash
brew install libtiff pkg-config
```

On Debian/Ubuntu:

```bash
sudo apt-get install libtiff-dev pkg-config
```

## Installation

```bash
npm install tiff-multipage
```

The native addon is built during installation. It uses ABI-stable Node-API through `node-addon-api`, so the same build works with supported Node.js runtimes providing the same Node-API version.

## Usage

```javascript
const mp = require('tiff-multipage');

const outputPath = './output/OUT.TIFF';
const inputPaths = [
  './input/INPUT1.TIFF',
  './input/INPUT2.TIFF',
  './input/INPUT3.TIFF'
];

// Asynchronous, error-first callback API.
mp.JoinAsync(outputPath, inputPaths, (err) => {
  if (err) {
    console.error(err);
  }
});

// Synchronous API.
try {
  mp.JoinSync(outputPath, inputPaths);
} catch (err) {
  console.error(err);
}
```

Both functions return `undefined`. Every directory in every input file is copied as a separate output page. The output uses LZW compression. Errors are reported through the callback or thrown by `JoinSync`.

## Development

```bash
npm install
npm test
npm audit
```
