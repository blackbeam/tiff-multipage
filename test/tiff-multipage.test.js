'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const mp = require('..');

let directory;
let singlePage;
let twoPages;
let rgbImage;

function convert(args) {
  return execFileSync('magick', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function pageCount(filename) {
  const output = execFileSync('tiffinfo', [filename], { encoding: 'utf8' });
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

  // Deliberately use tiny images so rows exercise uncompressed scanline copying.
  convert(['-size', '2x3', 'xc:white', '-fill', 'black', '-draw', 'point 1,2',
    '-type', 'truecolor', '-depth', '8', singlePage]);
  convert(['-size', '2x2', 'xc:red', '-depth', '8', join(directory, 'red.tif')]);
  convert(['-size', '2x2', 'xc:blue', '-depth', '8', join(directory, 'blue.tif')]);
  convert([join(directory, 'red.tif'), join(directory, 'blue.tif'), twoPages]);
  convert(['-size', '2x2', 'gradient:yellow-green', '-depth', '8', rgbImage]);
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
