/**
 * Google AdSense, only in menus and on result screens, never while climbing.
 *
 * Nothing loads until the site is configured at build time:
 *   VITE_ADSENSE_CLIENT=ca-pub-XXXXXXXXXXXXXXXX
 *   VITE_ADSENSE_SLOT_MENU=1234567890      (ad unit id for the menu)
 *   VITE_ADSENSE_SLOT_RESULTS=1234567890   (ad unit id for the result screens)
 * Add ?ads=preview to the URL to see where the ads will go.
 */

const env = import.meta.env as Record<string, string | undefined>;
const client = env.VITE_ADSENSE_CLIENT ?? '';
const slots: Record<string, string> = {
  menu: env.VITE_ADSENSE_SLOT_MENU ?? '',
  results: env.VITE_ADSENSE_SLOT_RESULTS ?? '',
};
const preview = new URLSearchParams(location.search).get('ads') === 'preview';
let scriptLoaded = false;
const filled = new WeakSet<Element>();

function loadScript(): void {
  if (scriptLoaded || !client) return;
  scriptLoaded = true;
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  s.crossOrigin = 'anonymous';
  document.head.append(s);
}

/** Fill every visible ad slot inside `root`. Call when a menu or result screen opens. */
export function showAds(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('.ad-slot')) {
    const slot = slots[el.dataset.slot ?? ''] ?? '';
    if (preview && !client) {
      el.hidden = false;
      el.classList.add('preview');
      el.textContent = 'Ad space';
      continue;
    }
    if (!client || !slot) {
      el.hidden = true;
      continue;
    }
    el.hidden = false;
    if (filled.has(el)) continue;
    filled.add(el);
    loadScript();
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.dataset.adClient = client;
    ins.dataset.adSlot = slot;
    ins.dataset.adFormat = 'auto';
    ins.dataset.fullWidthResponsive = 'true';
    el.replaceChildren(ins);
    const w = window as unknown as { adsbygoogle?: unknown[] };
    (w.adsbygoogle = w.adsbygoogle ?? []).push({});
  }
}
