const DEFAULTS = {
    enabled: true,
    reloadOnAd: true,
    reloadOnWarning: true,
    lastEvent: null,
    lastDetectedAt: null,
    refreshCount: 0,
    adRefreshes: 0,
    warningRefreshes: 0
};

function setBadge(text)
{
    chrome.action.setBadgeText({ text });
    chrome.action.setBadgeBackgroundColor({ color: "#c0392b" });
}

chrome.runtime.onInstalled.addListener(async (details) =>
{
    // Only seed defaults on first install so updates don't wipe your stats/settings
    if (details.reason === "install")
        await chrome.storage.local.set(DEFAULTS);

    setBadge("");
});

async function recordEvent(type)
{
    const s = await chrome.storage.local.get(DEFAULTS);

    const refreshCount = (s.refreshCount || 0) + 1;

    await chrome.storage.local.set({
        lastEvent: type,
        lastDetectedAt: new Date().toLocaleString(),
        refreshCount,
        adRefreshes: (s.adRefreshes || 0) + (type === "ad" ? 1 : 0),
        warningRefreshes: (s.warningRefreshes || 0) + (type === "adblock" ? 1 : 0)
    });

    setBadge(refreshCount > 99 ? "99+" : String(refreshCount));
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) =>
{
    if (msg?.type !== "EVENT_DETECTED")
        return;

    recordEvent(msg.event).then(
        () => sendResponse({ ok: true }),
        () => sendResponse({ ok: false })
    );

    return true; // keep the channel open for the async response
});
