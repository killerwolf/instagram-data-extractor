import { InstagramExtractor } from './index';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Development utility to capture Instagram API responses as fixture files
 * This is separate from the main extraction logic to avoid side effects in production
 */
export class FixtureCapture {
  private static ensureFixturesDir(): string {
    const fixturesDir = path.join(__dirname, '..', 'fixtures');
    if (!fs.existsSync(fixturesDir)) {
      fs.mkdirSync(fixturesDir, { recursive: true });
    }
    return fixturesDir;
  }

  /**
   * Extract post data and save raw API response as fixture file
   * @param shortcode Instagram post shortcode (e.g., "DKHRsO_tx_o")
   * @param saveFixture Whether to save the raw API response as a fixture file
   */
  public static async capturePost(shortcode: string, saveFixture: boolean = true) {
    console.log(`🔍 Extracting post: ${shortcode}`);

    try {
      // One request, then map locally — this used to re-issue the query with its
      // own copy of the request constants, which meant two places to fix
      // whenever Instagram rotated them.
      const rawData = await InstagramExtractor.fetchRawPost(shortcode);

      if (saveFixture) {
        const fixturesDir = this.ensureFixturesDir();
        const fixturePath = path.join(fixturesDir, `${shortcode}.json`);
        fs.writeFileSync(fixturePath, JSON.stringify(rawData, null, 2));
        console.log(`💾 Raw API response saved to: ${fixturePath}`);
      }

      const postData = InstagramExtractor.mapPost(shortcode, rawData);
      console.log(`✅ Post extracted successfully:`);
      console.log(`   - Author: @${postData.author.username}`);
      console.log(`   - Media items: ${postData.media.length}`);
      console.log(`   - Description length: ${postData.description.length} chars`);

      return postData;

    } catch (error) {
      console.error(`❌ Failed to extract post ${shortcode}:`, error);
      throw error;
    }
  }

  /**
   * Capture multiple posts at once
   */
  public static async captureMultiplePosts(shortcodes: string[], saveFixtures: boolean = true) {
    console.log(`📦 Capturing ${shortcodes.length} posts...`);

    const results = [];
    for (const shortcode of shortcodes) {
      try {
        const result = await this.capturePost(shortcode, saveFixtures);
        results.push({ shortcode, success: true, data: result });

        // Add small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (error) {
        results.push({ shortcode, success: false, error: error instanceof Error ? error.message : String(error) });
      }
    }

    console.log(`\n📊 Summary:`);
    console.log(`   - Successful: ${results.filter(r => r.success).length}`);
    console.log(`   - Failed: ${results.filter(r => !r.success).length}`);

    return results;
  }
}

// CLI usage when run directly
if (require.main === module) {
  const shortcode = process.argv[2];

  if (!shortcode) {
    console.log(`
🛠️  Instagram Fixture Capture Utility

Usage:
  npm run capture <shortcode>     # Capture single post

Example:
  npm run capture DKHRsO_tx_o

This will:
  1. Fetch the post data from Instagram
  2. Save raw API response to fixtures/
  3. Display extracted post information
    `);
    process.exit(1);
  }

  FixtureCapture.capturePost(shortcode)
    .then(() => {
      console.log('🎉 Done!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('💥 Error:', error.message);
      process.exit(1);
    });
}
