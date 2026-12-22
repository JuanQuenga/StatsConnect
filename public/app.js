// Small conveniences only. Every page works without this file.
document.documentElement.classList.add("js");

const RECENTS = "statsconnect:recents";
function readRecents() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENTS) ?? "[]");
    return Array.isArray(list) ? list.filter((r) => r && r.tag && r.name && /^(brawl-stars|clash-royale)$/.test(r.game)) : [];
  } catch {
    return [];
  }
}
function writeRecents(list) {
  try {
    localStorage.setItem(RECENTS, JSON.stringify(list));
  } catch {}
}

const current = document.querySelector("[data-recent]");
if (current) {
  const entry = JSON.parse(current.dataset.recent);
  writeRecents([entry, ...readRecents().filter((r) => r.tag !== entry.tag || r.game !== entry.game)].slice(0, 8));
}

const recents = document.querySelector("[data-recents]");
if (recents) {
  const list = readRecents();
  for (const { game, tag, name } of list) {
    const link = document.createElement("a");
    link.href = game === "brawl-stars" ? `/brawl-stars/players?tag=${encodeURIComponent(tag)}` : `/clash-royale/players/${encodeURIComponent(tag)}`;
    const icon = document.createElement("img");
    icon.src = `/icons/${game}.png`;
    icon.alt = "";
    icon.width = icon.height = 20;
    link.append(icon, name);
    const item = document.createElement("li");
    item.append(link);
    recents.querySelector("ul").append(item);
  }
  recents.hidden = !list.length;
  recents.querySelector("button").addEventListener("click", () => {
    writeRecents([]);
    recents.hidden = true;
  });
}

const filter = document.querySelector(".filter");
if (filter) {
  filter.hidden = false;
  filter.querySelector("input").addEventListener("input", (event) => {
    const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const row of document.querySelectorAll("[data-filterable] [data-name]")) {
      row.hidden = !words.every((word) => row.dataset.name.includes(word));
    }
  });
}

document.addEventListener("click", async (event) => {
  const more = event.target.closest("[data-more]");
  if (more) {
    more.previousElementSibling.classList.add("open");
    more.remove();
    return;
  }
  const copy = event.target.closest("[data-copy]");
  if (!copy) return;
  try {
    await navigator.clipboard.writeText(copy.dataset.copy);
    copy.textContent = "Copied";
    setTimeout(() => (copy.textContent = copy.dataset.copy), 1200);
  } catch {}
});

// Artwork for brand-new content can be missing on the image hosts. Cards fall back to their base art.
for (const image of document.images) {
  const recover = () => {
    const { fallback } = image.dataset;
    delete image.dataset.fallback;
    if (fallback) image.src = fallback;
    else image.classList.add("broken");
  };
  image.addEventListener("error", recover);
  if (image.complete && !image.naturalWidth) recover();
}
