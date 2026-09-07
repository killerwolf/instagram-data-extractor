# Instagram Data Extractor

A TypeScript library for extracting post data from Instagram, including descriptions, author information, and media (images/videos).

Works without an account or an API key — it uses the same public endpoint Instagram's own web client uses for logged-out post views.

## Installation

```bash
npm install @h4md1/instagram-data-extractor
# or
yarn add @h4md1/instagram-data-extractor
```

Requires Node 18 or newer (it relies on the global `fetch`).

## Usage

```typescript
import { InstagramExtractor } from '@h4md1/instagram-data-extractor';

async function getPostData() {
  try {
    const postData = await InstagramExtractor.extractPost('DJ_1LHjIUKb');
    console.log('Post description:', postData.description);
    console.log('Author:', postData.author.username);

    // `media` is always an array — a single image or video gives you one entry,
    // a carousel gives you one per slide.
    for (const item of postData.media) {
      console.log(`${item.type}:`, item.url);
    }
  } catch (error) {
    console.error('Failed to extract post:', error);
  }
}
```

## API

### `InstagramExtractor.extractPost(shortcode, options?)`

Extracts data from an Instagram post.

- `shortcode` — the Instagram post shortcode, found in the post URL (`instagram.com/p/DJ_1LHjIUKb/` → `DJ_1LHjIUKb`)
- `options` — optional. Accepts any `RequestInit` field, plus `docId` (see [Maintenance](#maintenance))

Returns a `Promise<InstagramPostData>`:

| Field | Type | Notes |
| --- | --- | --- |
| `description` | `string` | The caption. Empty string when the post has none. |
| `url` | `string` | Canonical post URL. |
| `author.username` | `string` | |
| `author.fullName` | `string` | |
| `author.isVerified` | `boolean` | |
| `author.profilePicUrl` | `string` | |
| `author.followersCount` | `number \| undefined` | Authenticated callers only — see below. |
| `likeCount` | `number \| undefined` | Absent when the author hides like counts. |
| `commentCount` | `number \| undefined` | |
| `media` | `InstagramMedia[]` | One entry per image/video; one per slide for carousels. |
| `musicInfo` | `object \| undefined` | Present on reels with an audio track. |

Each `media` entry:

| Field | Type | Notes |
| --- | --- | --- |
| `type` | `'video' \| 'image'` | |
| `url` | `string` | Highest-resolution version available. |
| `thumbnailUrl` | `string` | Cover frame for videos. |
| `dimensions` | `{ width, height }` | |
| `duration`, `viewCount`, `playCount` | `number \| undefined` | Not served to logged-out clients. |

### `InstagramExtractor.mapPost(shortcode, raw)`

Maps a raw API response onto `InstagramPostData` without touching the network. Useful for testing against saved fixtures.

### What logged-out access can't reach

Instagram now gates some fields behind a session. `followersCount`, `duration`, `viewCount` and `playCount` are `undefined` for anonymous callers — the profile endpoint that used to supply follower counts answers `401` without a login. They are typed as optional rather than faked.

## Error Handling

The library throws on:
- Network errors during the request
- An invalid or missing shortcode
- A post that doesn't exist or isn't public
- Rate limiting (HTTP 429)
- A retired or session-gated persisted query — the message tells you which, and what to do

Wrap `extractPost` in a try/catch to handle these.

## Maintenance

Instagram addresses its GraphQL queries by a `doc_id`, and retires old ones periodically. When that happens every call fails at once with a message naming the stale id.

You don't need to wait for a release. Override it:

```sh
IG_DOC_ID=<current-id> npx @h4md1/instagram-data-extractor extract <shortcode>
```

To find the current id: open a post in a **logged-out** browser window, DevTools → Network, filter on `graphql`, click a post thumbnail to trigger the query, and read `doc_id` off the request payload. It must come from a logged-out session — ids captured while signed in are rejected with `Unauthorized logged out query`.

Run `npm test` to check the mapping against the saved fixtures offline, and `npm run capture <shortcode>` to refresh them.

## CLI Usage

You can extract Instagram post data directly from the command line:

### Using npx

```sh
npx @h4md1/instagram-data-extractor@latest extract <shortcode>
```

### Using node

```sh
node dist/cli.js extract <shortcode>
```

Replace `<shortcode>` with the Instagram post shortcode (e.g., `DJ_1LHjIUKb`). Pass `--doc-id <id>` to override the persisted query.

## License

MIT

## Credits

This package is heavily inspired by [riad-azz/instagram-video-downloader](https://github.com/riad-azz/instagram-video-downloader).

The logged-out query approach follows [instaloader](https://github.com/instaloader/instaloader), which tracks Instagram's endpoint changes closely.
