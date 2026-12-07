import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { books, band, coverCSV } from '../public/cover-study-data.js';

test('exhibition group counts and GPT export match the cited cover snapshots', async () => {
  assert.deepEqual(books.map(b => b.no), [1, 2, 5, 6, 7, 8, 9, 12]);
  assert.deepEqual(['至少一半','一成至不足一半','不足一成'].map(v => books.filter(b => band(b) === v).length), [2,2,4]);
  assert.equal(books.filter(b => b.direction === '竖排').length, 4);
  assert.deepEqual(books.filter(b => b.people === '行进队列').map(b => b.no), [1,2]);
  for (const book of books) {
    const bytes = Buffer.from(book.src.split(',')[1], 'base64');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), book.sha256);
    const { width, height } = await sharp(bytes).metadata();
    assert.equal(book.pixels, width * height);
    assert.ok(book.red >= 0 && book.red <= book.pixels);
  }
  const snapshot = await readFile(new URL('../examples/long-march-covers.csv', import.meta.url), 'utf8');
  assert.equal(snapshot.replaceAll('\r\n','\n'), coverCSV().replaceAll('\r\n','\n'));
});
