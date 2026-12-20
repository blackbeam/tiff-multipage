'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const mp = require('..');

let directory;
let singlePage;
let twoPages;
let rgbImage;
let paletteImage;
let floatImage;
let corruptLaterDirectory;

function convert(args) {
  return execFileSync('magick', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function corruptNextDirectory(source, destination) {
  const data = Buffer.from(readFileSync(source));
  const littleEndian = data[0] === 0x49 && data[1] === 0x49;
  assert(littleEndian || (data[0] === 0x4d && data[1] === 0x4d));
  const read16 = (offset) => (littleEndian ? data.readUInt16LE(offset) : data.readUInt16BE(offset));
  const read32 = (offset) => (littleEndian ? data.readUInt32LE(offset) : data.readUInt32BE(offset));
  assert.equal(read16(2), 42, 'fixture must be a classic TIFF');

  const firstIfd = read32(4);
  const entryCount = read16(firstIfd);
  const nextIfdPosition = firstIfd + 2 + entryCount * 12;
  assert(read32(nextIfdPosition) > 0, 'fixture must contain a second directory');

  const invalidOffset = data.length + 4096;
  if (littleEndian) {
    data.writeUInt32LE(invalidOffset, nextIfdPosition);
  } else {
    data.writeUInt32BE(invalidOffset, nextIfdPosition);
  }
  writeFileSync(destination, data);
}

function tiffInfo(filename) {
  return execFileSync('tiffinfo', [filename], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function pageCount(filename) {
  const output = tiffInfo(filename);
  return (output.match(/TIFF Directory at offset/g) || []).length;
}

function pixel(filename, page, x, y) {
  return convert([
    `${filename}[${page}]`,
    '-format', `%[pixel:p{${x},${y}}]`,
    'info:'
  ]);
}

before(() => {
  directory = mkdtempSync(join(tmpdir(), 'tiff-multipage-'));
  singlePage = join(directory, 'single.tif');
  twoPages = join(directory, 'two-pages.tif');
  rgbImage = join(directory, 'rgb.tif');
  paletteImage = join(directory, 'palette.tif');
  floatImage = join(directory, 'float32.tif');
  corruptLaterDirectory = join(directory, 'corrupt-later-directory.tif');

  // Deliberately use tiny images so rows exercise uncompressed scanline copying.
  convert(['-size', '2x3', 'xc:white', '-fill', 'black', '-draw', 'point 1,2',
    '-type', 'truecolor', '-depth', '8', singlePage]);
  convert(['-size', '2x2', 'xc:red', '-depth', '8', join(directory, 'red.tif')]);
  convert(['-size', '2x2', 'xc:blue', '-depth', '8', join(directory, 'blue.tif')]);
  convert([join(directory, 'red.tif'), join(directory, 'blue.tif'), twoPages]);
  convert(['-size', '2x2', 'gradient:yellow-green', '-depth', '8', rgbImage]);
  convert(['-size', '4x4', 'gradient:red-blue', '-colors', '4', '-type', 'palette',
    paletteImage]);
  convert(['-size', '2x2', 'gradient:black-white', '-depth', '32',
    '-define', 'quantum:format=floating-point', floatImage]);
  corruptNextDirectory(twoPages, corruptLaterDirectory);
});

after(() => {
  rmSync(directory, { recursive: true, force: true });
});

test('JoinSync copies all input pages and their pixels', () => {
  const output = join(directory, 'sync.tif');
  assert.equal(mp.JoinSync(output, [singlePage, twoPages]), undefined);
  assert.equal(pageCount(output), 3);
  assert.equal(pixel(output, 0, 1, 2), 'srgb(0,0,0)');
  assert.equal(pixel(output, 1, 0, 0), 'srgb(255,0,0)');
  assert.equal(pixel(output, 2, 0, 0), 'srgb(0,0,255)');
});

test('JoinAsync joins files and returns the legacy callback values', async () => {
  const output = join(directory, 'async.tif');
  const values = await new Promise((resolve, reject) => {
    const result = mp.JoinAsync(output, [twoPages, rgbImage], (...args) => {
      try {
        assert.equal(args.length, 2);
        assert.equal(args[0], null);
        assert.equal(args[1], null);
        resolve(args);
      } catch (error) {
        reject(error);
      }
    });
    assert.equal(result, undefined);
  });

  assert.equal(values.length, 2);
  assert.equal(pageCount(output), 3);
  assert.equal(pixel(output, 0, 0, 0), 'srgb(255,0,0)');
  assert.equal(pixel(output, 1, 0, 0), 'srgb(0,0,255)');
});

test('JoinSync preserves palette color maps', () => {
  const output = join(directory, 'palette-output.tif');
  mp.JoinSync(output, [paletteImage]);

  assert.equal(pageCount(output), 1);
  assert.match(tiffInfo(output), /Photometric Interpretation: palette color/);
  assert.match(tiffInfo(output), /Color Map: \(present\)/);
  assert.equal(pixel(output, 0, 0, 0), pixel(paletteImage, 0, 0, 0));
  assert.equal(pixel(output, 0, 3, 3), pixel(paletteImage, 0, 3, 3));
});

test('JoinSync preserves floating-point sample formats', () => {
  const output = join(directory, 'float-output.tif');
  mp.JoinSync(output, [floatImage]);

  const info = tiffInfo(output);
  assert.match(info, /Bits\/Sample: 32/);
  assert.match(info, /Sample Format: IEEE floating point/);
  assert.equal(pixel(output, 0, 0, 0), pixel(floatImage, 0, 0, 0));
  assert.equal(pixel(output, 0, 1, 1), pixel(floatImage, 0, 1, 1));
});

test('JoinSync reports a damaged later directory', () => {
  assert.throws(
    () => mp.JoinSync(join(directory, 'damaged-output.tif'), [corruptLaterDirectory]),
    /Could not read TIFF directory/
  );
});

test('JoinSync reports a missing input file', () => {
  assert.throws(
    () => mp.JoinSync(join(directory, 'bad.tif'), [join(directory, 'missing.tif')]),
    /Could not open input file/
  );
});

test('JoinAsync reports a missing input file through its callback', async () => {
  const [error, value] = await new Promise((resolve) => {
    mp.JoinAsync(join(directory, 'bad-async.tif'), [join(directory, 'missing.tif')],
      (...args) => resolve(args));
  });
  assert(error instanceof Error);
  assert.match(error.message, /Could not open input file/);
  assert.equal(value, null);
});

test('both APIs validate arguments without queuing invalid work', async () => {
  assert.throws(() => mp.JoinSync(), /Expected arguments/);
  assert.throws(() => mp.JoinSync('', []), /No input files/);
  assert.throws(() => mp.JoinSync('', [1]), /Non string/);
  assert.throws(() => mp.JoinAsync('', [''], null), /Third argument is not a Function/);

  let called = false;
  assert.throws(() => mp.JoinAsync('', [''], () => { called = true; }, 'extra'),
    /Expected arguments/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(called, false);
});
