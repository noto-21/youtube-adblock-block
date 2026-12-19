(() =>
{
    "use strict";

    if (window.__ytAdblockBlockLoaded)
        return;

    window.__ytAdblockBlockLoaded = true;

    // ---- Tunables -------------------------------------------------------
    const POLL_MS           = 400;     // how often we check the page
    const AD_STABLE_MS      = 700;     // ad must be visible this long before we act
    const WARNING_STABLE_MS = 300;     // same for the adblock warning
    const COOLDOWN_MS       = 5000;    // minimum gap between reloads
    const MAX_RELOADS       = 3;       // loop guard: max reloads...
    const RELOAD_WINDOW_MS  = 120000;  // ...within this window (per tab)

    const GUARD_KEY  = "ytabb_reloads";
    const RESUME_KEY = "ytabb_resume";

    const WARNING_RE =
        /ad\s*blockers?\s+(violate|are not allowed)|allow\s+youtube\s+ads|video player will be blocked/i;

    // ---- State ----------------------------------------------------------
    let settings = { enabled: true, reloadOnAd: true, reloadOnWarning: true };
    let adSince = 0;
    let warningSince = 0;
    let reloading = false;

    function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

    // ---- Settings -------------------------------------------------------
    function applySettings(data)
    {
        settings.enabled         = data.enabled !== false;
        settings.reloadOnAd      = data.reloadOnAd !== false;
        settings.reloadOnWarning = data.reloadOnWarning !== false;
    }

    try
    {
        chrome.storage.local.get(["enabled", "reloadOnAd", "reloadOnWarning"], applySettings);

        chrome.storage.onChanged.addListener(() =>
        {
            chrome.storage.local.get(["enabled", "reloadOnAd", "reloadOnWarning"], applySettings);
        });
    }
    catch { /* extension context gone; nothing to do */ }

    // ---- DOM helpers ----------------------------------------------------
    function isVisible(el)
    {
        return !!el && (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0);
    }

    function getPlayer() { return document.querySelector("#movie_player, .html5-video-player"); }

    function isWatchPage() { return location.pathname === "/watch"; }

    function getVideoId() { return new URL(location.href).searchParams.get("v"); }

    function isAdShowing()
    {
        const player = getPlayer();

        if (!player)
            return false;

        // Most reliable signal: YouTube flags the player itself while an ad plays
        if (player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting"))
            return true;

        // Fallback: visible ad-only UI inside the player
        const adUi = player.querySelectorAll(
            ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, " +
            ".ytp-ad-preview-container, .ytp-ad-player-overlay-layout"
        );

        return Array.from(adUi).some(isVisible);
    }

    function hasAdblockWarning()
    {
        const candidates = document.querySelectorAll(
            "ytd-enforcement-message-view-model, tp-yt-paper-dialog, #error-screen"
        );

        for (const el of candidates)
        {
            if (!isVisible(el))
                continue;

            // This element only exists for the enforcement popup
            if (el.tagName === "YTD-ENFORCEMENT-MESSAGE-VIEW-MODEL")
                return true;

            // Normalise curly apostrophes so wording changes don't break matching
            const text = (el.textContent || "").replace(/[\u2018\u2019]/g, "'");

            if (WARNING_RE.test(text))
                return true;
        }

        return false;
    }

    // ---- Resume position ------------------------------------------------
    // While real content (not an ad) is playing, remember where we are,
    // so a refresh can drop the viewer back at the same spot.
    function saveResumePoint()
    {
        const video = document.querySelector("video");
        const id = getVideoId();

        if (!video || !id || video.readyState < 2 || video.ended)
            return;

        if (video.currentTime < 5)
            return;

        try
        {
            sessionStorage.setItem(RESUME_KEY, JSON.stringify({ v: id, t: Math.floor(video.currentTime) }));
        }
        catch { }
    }

    function reloadPage()
    {
        try
        {
            const id = getVideoId();
            const saved = JSON.parse(sessionStorage.getItem(RESUME_KEY) || "null");

            if (id && saved && saved.v === id && saved.t > 5)
            {
                const url = new URL(location.href);
                url.searchParams.set("t", saved.t + "s");
                location.replace(url.href);
                return;
            }
        }
        catch { }

        location.reload();
    }

    // ---- Loop guard -----------------------------------------------------
    function reloadAllowed()
    {
        const now = Date.now();
        let list = [];

        try { list = JSON.parse(sessionStorage.getItem(GUARD_KEY) || "[]"); } catch { }

        list = list.filter(t => now - t < RELOAD_WINDOW_MS);

        if (list.length && now - list[list.length - 1] < COOLDOWN_MS)
            return false;

        if (list.length >= MAX_RELOADS)
            return false;

        list.push(now);

        try { sessionStorage.setItem(GUARD_KEY, JSON.stringify(list)); } catch { }

        return true;
    }

    // ---- Action ---------------------------------------------------------
    async function triggerReload(type)
    {
        if (reloading || !reloadAllowed())
            return;

        reloading = true;

        // Ask the service worker to record stats; don't wait forever
        try
        {
            await Promise.race([
                chrome.runtime.sendMessage({ type: "EVENT_DETECTED", event: type }),
                sleep(1000)
            ]);
        }
        catch { }

        await sleep(150);
        reloadPage();
    }

    // ---- Main loop ------------------------------------------------------
    function tick()
    {
        if (!settings.enabled || reloading)
            return;

        const now = Date.now();

        const warning = settings.reloadOnWarning && hasAdblockWarning();
        const ad = settings.reloadOnAd && isWatchPage() && isAdShowing();

        if (warning)
        {
            warningSince = warningSince || now;

            if (now - warningSince >= WARNING_STABLE_MS)
                triggerReload("adblock");

            return;
        }

        warningSince = 0;

        if (ad)
        {
            adSince = adSince || now;

            if (now - adSince >= AD_STABLE_MS)
                triggerReload("ad");

            return;
        }

        adSince = 0;

        if (isWatchPage())
            saveResumePoint();
    }

    // YouTube is a single-page app: reset timers when navigating between videos
    document.addEventListener("yt-navigate-start", () =>
    {
        adSince = 0;
        warningSince = 0;
    });

    setInterval(tick, POLL_MS);
})();
