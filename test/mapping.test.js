const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { InstagramExtractor } = require('../dist/index.js');

const FIXTURES = path.join(__dirname, '..', 'fixtures');

/**
 * Expectations captured from real responses. These exist to catch the failure
 * mode that actually bites: Instagram changing the response shape underneath a
 * mapping that still typechecks fine.
 */
const EXPECTED = {
  DJ_1LHjIUKb: { media: ['video'], music: { isOriginalAudio: true } },
  DKEcNBuJIdN: { media: ['image'], music: null },
  DKHRsO_tx_o: { media: ['video', 'video', 'video', 'image'], music: null },
};

for (const [shortcode, expected] of Object.entries(EXPECTED)) {
  test(`maps ${shortcode}`, () => {
    const raw = JSON.parse(fs.readFileSync(path.join(FIXTURES, `${shortcode}.json`), 'utf8'));
    const post = InstagramExtractor.mapPost(shortcode, raw);

    assert.equal(post.url, `https://www.instagram.com/p/${shortcode}/`);
    assert.ok(post.description.length > 0, 'description should not be empty');
    assert.ok(post.author.username.length > 0, 'author username should not be empty');
    assert.ok(post.author.profilePicUrl.startsWith('https://'), 'profile pic should be a URL');

    assert.deepEqual(post.media.map((m) => m.type), expected.media);

    for (const [i, m] of post.media.entries()) {
      assert.ok(m.url.startsWith('https://'), `media[${i}].url should be a URL`);
      assert.ok(m.thumbnailUrl.startsWith('https://'), `media[${i}].thumbnailUrl should be a URL`);
      assert.ok(m.dimensions.width > 0 && m.dimensions.height > 0, `media[${i}] needs real dimensions`);
    }

    if (expected.music) {
      assert.equal(post.musicInfo.isOriginalAudio, expected.music.isOriginalAudio);
      assert.ok(post.musicInfo.audioId.length > 0, 'audioId should be populated');
    } else {
      assert.equal(post.musicInfo, undefined);
    }
  });
}

test('rejects a response with no post', () => {
  assert.throws(() => InstagramExtractor.mapPost('XXXX', { data: {} }), /Post not found/);
});

test('rejects an empty shortcode', async () => {
  await assert.rejects(() => InstagramExtractor.extractPost(''), /shortcode is required/);
});
