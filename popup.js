const KEYS = [
    "enabled", "reloadOnAd", "reloadOnWarning",
    "lastEvent", "lastDetectedAt",
    "refreshCount", "adRefreshes", "warningRefreshes"
];

const statusBox = document.getElementById("statusBox");
const details = document.getElementById("details");
const toggleIds = ["enabled", "reloadOnAd", "reloadOnWarning"];

function updateUI(data)
{
    for (const id of toggleIds)
        document.getElementById(id).checked = data[id] !== false;

    const refreshCount = data.refreshCount || 0;
    const adRefreshes = data.adRefreshes || 0;
    const warningRefreshes = data.warningRefreshes || 0;

    const off = data.enabled === false;
    statusBox.classList.toggle("off", off);

    if (off)
        statusBox.textContent = "Paused.";
    else if (!data.lastEvent)
        statusBox.textContent = "Protection active. No refreshes needed yet.";
    else if (data.lastEvent === "ad")
        statusBox.textContent = "An ad was detected and the page was refreshed.";
    else
        statusBox.textContent = "An adblock warning was detected and the page was refreshed.";

    details.textContent =
        `Total refreshes: ${refreshCount}\n` +
        `Ads: ${adRefreshes}   Warnings: ${warningRefreshes}\n` +
        `Last action: ${data.lastDetectedAt || "Never"}`;
    details.style.whiteSpace = "pre-line";
}

function refresh()
{
    chrome.storage.local.get(KEYS, updateUI);
}

for (const id of toggleIds)
{
    document.getElementById(id).addEventListener("change", (e) =>
    {
        chrome.storage.local.set({ [id]: e.target.checked });
    });
}

document.getElementById("resetBtn").addEventListener("click", () =>
{
    chrome.storage.local.set({
        lastEvent: null,
        lastDetectedAt: null,
        refreshCount: 0,
        adRefreshes: 0,
        warningRefreshes: 0
    });

    chrome.action.setBadgeText({ text: "" });
});

chrome.storage.onChanged.addListener(refresh);

refresh();
