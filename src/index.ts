import { RequestConfigType } from "./types";

const HOME_URL = "https://www.instagram.com/";
const GRAPHQL_ENDPOINT = "https://www.instagram.com/graphql/query";

/** Instagram's public web app id. Stable across deploys, unlike session tokens. */
const APP_ID = "936619743392459";

/**
 * Persisted-query id for `xdt_api__v1__media__shortcode__web_info`.
 *
 * This is the query Instagram's own web client uses for logged-out post views,
 * so unlike `PolarisPostActionLoadPostQueryQuery` it is not gated behind a
 * session. Meta retires persisted queries periodically; when that happens the
 * API answers `Cannot execute a query which is soft-deleted` and this id needs
 * bumping. Override it without waiting for a release via the `IG_DOC_ID`
 * environment variable or the `docId` option.
 */
const DEFAULT_DOC_ID = "27128499623469141";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface ExtractOptions extends RequestConfigType {
  /** Override the persisted-query id. Defaults to `IG_DOC_ID` or a pinned known-good id. */
  docId?: string;
}

export interface InstagramMedia {
  type: 'video' | 'image';
  url: string;
  thumbnailUrl: string;
  dimensions: {
    width: number;
    height: number;
  };
  /** Not returned by the logged-out endpoint; present only when Instagram supplies it. */
  duration?: number;
  /** Not returned by the logged-out endpoint; present only when Instagram supplies it. */
  viewCount?: number;
  /** Not returned by the logged-out endpoint; present only when Instagram supplies it. */
  playCount?: number;
}

export interface InstagramPostData {
  description: string;
  url: string;
  author: {
    username: string;
    fullName: string;
    isVerified: boolean;
    profilePicUrl: string;
    /**
     * Only available to authenticated callers. Instagram's anonymous profile
     * endpoint now answers 401, so this is `undefined` for logged-out use.
     */
    followersCount?: number;
  };
  likeCount?: number;
  commentCount?: number;
  media: InstagramMedia[];
  musicInfo?: {
    artistName: string;
    songName: string;
    isOriginalAudio: boolean;
    audioId: string;
  };
}

export class InstagramExtractor {
  /**
   * Instagram rejects the GraphQL call without a CSRF token, but hands one to
   * anybody who asks for the home page. Fetching it per call is what keeps this
   * working: the token is session-scoped, so a hardcoded copy goes stale fast.
   */
  private static async fetchCsrfToken(config?: RequestConfigType): Promise<string> {
    const response = await fetch(HOME_URL, {
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.8" },
      ...config,
    });

    const headers = response.headers as Headers & { getSetCookie?: () => string[] };
    const cookies = typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : [response.headers.get("set-cookie")].filter((c): c is string => !!c);

    for (const cookie of cookies) {
      const match = /csrftoken=([^;]+)/.exec(cookie);
      if (match) return match[1];
    }

    throw new Error(
      "Instagram did not return a csrftoken cookie. The site may be blocking this " +
        "client, or you may be rate limited — try again shortly."
    );
  }

  private static postUrl(shortcode: string): string {
    return `https://www.instagram.com/p/${shortcode}/`;
  }

  /**
   * Issue the GraphQL query and return Instagram's raw, unmapped response.
   * Exposed so development tooling can capture fixtures without duplicating
   * the request a second time.
   */
  public static async fetchRawPost(shortcode: string, config?: ExtractOptions): Promise<any> {
    if (!shortcode || typeof shortcode !== "string") {
      throw new Error("A post shortcode is required, e.g. extractPost('DJ_1LHjIUKb')");
    }

    const { docId: docIdOption, ...requestConfig } = config ?? {};
    const docId = docIdOption ?? process.env.IG_DOC_ID ?? DEFAULT_DOC_ID;
    const csrfToken = await this.fetchCsrfToken(requestConfig);

    const body = new URLSearchParams({
      doc_id: docId,
      server_timestamps: "true",
      variables: JSON.stringify({
        shortcode,
        __relay_internal__pv__PolarisAIGMMediaWebLabelEnabledrelayprovider: false,
      }),
    });

    const response = await fetch(GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
        "Accept": "*/*",
        "Accept-Language": "en-US,en;q=0.8",
        "Content-Type": "application/x-www-form-urlencoded",
        "X-CSRFToken": csrfToken,
        "x-ig-app-id": APP_ID,
        "Cookie": `csrftoken=${csrfToken}`,
        "Referer": HOME_URL,
      },
      body: body.toString(),
      ...requestConfig,
    });

    if (response.status === 429) {
      throw new Error("Rate limited by Instagram (HTTP 429). Back off and retry later.");
    }

    if (!response.ok) {
      throw new Error(`Failed to fetch post data: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    const apiError: string | undefined = data?.errors?.[0]?.message ?? data?.message;
    if (apiError) {
      if (/soft-deleted/i.test(apiError)) {
        throw new Error(
          `Instagram retired the persisted query in use (doc_id ${docId}). ` +
            "Set IG_DOC_ID to a current one, or upgrade this package. " +
            "See the Maintenance section of the README for how to find it."
        );
      }
      if (/logged out/i.test(apiError)) {
        throw new Error(
          `The persisted query in use (doc_id ${docId}) requires a signed-in session. ` +
            "Use a doc_id captured from a logged-out browser session."
        );
      }
      throw new Error(`Instagram returned an error: ${apiError}`);
    }

    return data;
  }

  public static async extractPost(shortcode: string, config?: ExtractOptions): Promise<InstagramPostData> {
    return this.mapPost(shortcode, await this.fetchRawPost(shortcode, config));
  }

  /** Pick the highest-resolution entry from a v1 `candidates` / `video_versions` list. */
  private static best(versions: any[] | undefined): any | undefined {
    if (!versions?.length) return undefined;
    return versions.reduce((a, b) =>
      (b?.width ?? 0) * (b?.height ?? 0) > (a?.width ?? 0) * (a?.height ?? 0) ? b : a
    );
  }

  private static mapMedia(node: any): InstagramMedia {
    const isVideo = node?.media_type === 2;
    const image = this.best(node?.image_versions2?.candidates);
    const video = this.best(node?.video_versions);
    const thumbnailUrl = image?.url ?? "";

    return {
      type: isVideo ? 'video' : 'image',
      url: (isVideo ? video?.url : image?.url) ?? thumbnailUrl,
      thumbnailUrl,
      dimensions: {
        width: node?.original_width ?? image?.width ?? 0,
        height: node?.original_height ?? image?.height ?? 0,
      },
      ...(isVideo && {
        ...(node?.video_duration != null && { duration: node.video_duration }),
        ...(node?.view_count != null && { viewCount: node.view_count }),
        ...(node?.play_count != null && { playCount: node.play_count }),
      }),
    };
  }

  private static mapMusic(item: any): InstagramPostData["musicInfo"] {
    const clips = item?.clips_metadata;
    if (!clips) return undefined;

    const original = clips.original_sound_info;
    if (original) {
      return {
        artistName: original.ig_artist?.username ?? item?.user?.username ?? "",
        songName: original.original_audio_title ?? "Original audio",
        isOriginalAudio: true,
        audioId: String(original.audio_asset_id ?? ""),
      };
    }

    const asset = clips.music_info?.music_asset_info;
    if (asset) {
      return {
        artistName: asset.display_artist ?? "",
        songName: asset.title ?? "",
        isOriginalAudio: false,
        audioId: String(asset.audio_asset_id ?? ""),
      };
    }

    return undefined;
  }

  /**
   * Map a raw GraphQL response onto {@link InstagramPostData}. Pure — pass a
   * saved fixture to exercise the mapping without touching the network.
   */
  public static mapPost(shortcode: string, data: any): InstagramPostData {
    const item = data?.data?.xdt_api__v1__media__shortcode__web_info?.items?.[0];
    if (!item) {
      throw new Error(`Post not found: ${shortcode}`);
    }

    const user = item.user ?? {};
    const carousel: any[] = item.carousel_media ?? [];

    return {
      description: item.caption?.text ?? '',
      url: this.postUrl(shortcode),
      author: {
        username: user.username ?? '',
        fullName: user.full_name ?? '',
        isVerified: !!user.is_verified,
        profilePicUrl: user.profile_pic_url ?? '',
        ...(user.follower_count != null && { followersCount: user.follower_count }),
      },
      ...(item.like_count != null && { likeCount: item.like_count }),
      ...(item.comment_count != null && { commentCount: item.comment_count }),
      media: carousel.length
        ? carousel.map((node) => this.mapMedia(node))
        : [this.mapMedia(item)],
      ...(this.mapMusic(item) && { musicInfo: this.mapMusic(item) }),
    };
  }
}
