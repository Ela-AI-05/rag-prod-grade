PAGE_CATEGORIES: dict[str, list[str]] = {
    "acquire": [
        "cloud-slicer-live", "cloud-slicer-live-1", "on-prem-slicer",
        "smartplay-ingest", "smartplay-ingest-live", "smartplay-ingest-vod",
        "vod", "live", "add-vod-content", "encoding-profiles",
        "captions-and-subtitles", "subtitles", "audio-tracks",
        "slicer-configuration-settings", "liveslicerconf",
        "automate-via-slicebot", "udp-buffer-tuning", "scte-plugins",
    ],
    "manage": [
        "assets", "assets-2", "channels", "channels-1", "live-events",
        "events", "content-management", "clipping", "reprocessing",
        "mp4-export", "virtual-linear-playlists-and-smartstart",
        "electronic-program-guide-epg", "channel-preview", "asset-preview",
    ],
    "monetize": [
        "ads", "ads-1", "syndication", "syndication-2",
        "syndication-targets", "syndication-jobs", "syndication-notifications",
        "google-ad-manager", "freewheel", "universal-ad-configuration",
        "ad-debug", "client-side-beaconing-using-dynamic-manifest-markers",
    ],
    "deliver": [
        "media-player", "uplynk-player", "lvp-player",
        "playback-urls", "customize-playback-via-parameters",
        "multi-cdn-settings", "embed-media-player-tutorial",
        "sign-playback-url", "failover",
    ],
    "protect": [
        "drm", "content-protection", "geoblocking", "blackout",
        "conditional-and-reverse-blackout", "boundaries",
        "apple-fairplay-drm", "google-widevine-and-microsoft-playready-drm",
        "studio-digital-rights-management", "policy-configuration",
    ],
    "analyze": [
        "reports", "log-file-delivery", "ad-log-file-delivery",
        "health-monitoring", "health-notifications-via-amazon-sns",
        "live-viewers", "cmcd-statistics", "usage", "billing",
    ],
    "account": [
        "account-management", "support",
        "uplynk-tls-ca-root-trust-requirements",
    ],
    "reference": [],
    "changelog": [],
    "general": ["glossary"],
}

CATEGORY_DESCRIPTIONS: dict[str, str] = {
    "acquire": "Content ingestion, slicers (cloud slicer, on-prem slicer, live slicer), encoding, VOD upload, captions, encoding profiles, slicebot",
    "manage": "Asset management, channels, live events, clipping, reprocessing, playlists, EPG",
    "monetize": "Ads, ad insertion, syndication, FreeWheel, Google Ad Manager, ad configuration",
    "deliver": "Media player, playback URLs, CDN settings, player configuration",
    "protect": "DRM, content protection, geoblocking, blackout, FairPlay, Widevine, PlayReady",
    "analyze": "Reports, log delivery, health monitoring, live viewers, usage, billing",
    "account": "Account management, users, organizations, permissions",
    "reference": "API reference, REST API endpoints",
    "changelog": "Release notes, version history, bug fixes",
    "general": "Glossary, overview, getting started",
}
