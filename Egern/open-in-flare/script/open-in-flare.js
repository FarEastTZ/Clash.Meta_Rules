const X_URL = /^(https:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com(?::443)?)(\/[^?#]*)(?:\?([^#]*))?$/i;
const POST_PATH = /^\/(?:(\w{1,15})\/status|i\/web\/status)\/(\d{1,20})(?:\/(photo|video)\/([1-9]\d{0,2}))?\/?$/i;
const PROFILE_PATH = /^\/(\w{1,15})\/?$/;
const RESERVED_PATHS = new Set([
  "about", "accessibility", "account", "ads", "api", "bookmarks", "business", "communities",
  "compose", "connect", "download", "explore", "hashtag", "help", "home", "i", "intent",
  "jobs", "legal", "lists", "login", "logout", "messages", "notifications", "oauth", "oauth2",
  "onboarding", "premium", "privacy", "search", "settings", "share", "signup", "tos", "widgets",
]);
const TRACKING_PARAMETER = /^(?:s|t|ref_src|ref_url|twclid|utm_\w+)$/i;
const WEB_PARAMETER = "__egern_flare_web";
const WEB_BYPASS = `${WEB_PARAMETER}=1`;
const WEB_BYPASS_KEY = "webBypass";
const WEB_BYPASS_MS = 20_000;
const PREVIEW_AGENT = /applebot|linkpresentation|facebookexternalhit|facebot|twitterbot|slackbot|discordbot|telegrambot|linkedinbot|skypeuripreview|googlebot|bingbot|crawler|spider|^whatsapp\//i;

function isBrowserNavigation({ method, headers }) {
  if (method !== "GET") return false;

  const userAgent = headers.get("user-agent") || "";
  const purpose = ["sec-purpose", "purpose", "x-purpose"].map((name) => headers.get(name)).join(" ");
  if (PREVIEW_AGENT.test(userAgent) || /prefetch|preload|prerender|preview/i.test(purpose)) return false;

  const destination = headers.get("sec-fetch-dest");
  const mode = headers.get("sec-fetch-mode");
  if ((destination && destination !== "document") || (mode && mode !== "navigate")) return false;
  if (destination === "document" || mode === "navigate") return true;

  // 一些 iOS 内嵌浏览器不发送 Fetch Metadata，用浏览器 UA 和 HTML Accept 作为后备判断。
  return /AppleWebKit|Gecko\/|Trident\//i.test(userAgent) &&
    /\b(?:text\/html|application\/xhtml\+xml)\b/i.test(headers.get("accept") || "");
}

function matchTarget(path, openProfiles) {
  const post = POST_PATH.exec(path);
  if (post) {
    const [, handle, id, mediaType, index] = post;
    // Flare 用帖子 ID 定位内容，缺少作者的链接可用 _ 占位。
    const author = !handle || handle.toLowerCase() === "i" ? "_" : handle;
    const photo = mediaType?.toLowerCase() === "photo" ? `/photo/${index}` : "";
    return { path: `/${author}/status/${id}${photo}`, key: `post:${id}` };
  }

  const profile = openProfiles && PROFILE_PATH.exec(path);
  if (!profile) return;
  const handle = profile[1];
  const name = handle.toLowerCase();
  if (RESERVED_PATHS.has(name)) return;
  return { path: `/${handle}`, key: `profile:${name}` };
}

function parameterName(part) {
  const name = part.split("=", 1)[0];
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function urlWithQuery(url, parts) {
  return parts.length ? `${url}?${parts.join("&")}` : url;
}

function allowWebsite(storage, key, explicit) {
  const now = Date.now();
  const saved = storage.getJSON(WEB_BYPASS_KEY) || {};
  if (!explicit) return saved[key] > now;

  // 短时间放行同一内容，覆盖 X 切换域名或补全作者时发出的后续跳转。
  const active = Object.entries(saved).filter(([other, expires]) => other !== key && expires > now);
  const next = Object.fromEntries(active.slice(-31));
  next[key] = now + WEB_BYPASS_MS;
  storage.setJSON(WEB_BYPASS_KEY, next);
  return true;
}

function escapeHtml(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

function landingPage(cleanUrl, flareUrl, webUrl, autoOpen) {
  return `<!doctype html>
<html lang="zh-Hans">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>在 Flare 中打开</title>
  <style>
    :root { color-scheme: light dark; font: 100% -apple-system, system-ui, sans-serif; }
    body { margin: 0; padding: 12vh 1.25rem 2rem; background: Canvas; color: CanvasText; }
    main { max-width: 26rem; margin: auto; }
    h1 { margin: 0 0 1.25rem; font-size: 1.65rem; }
    a, button { display: block; box-sizing: border-box; width: 100%; padding: .8rem 1rem;
      margin: .65rem 0; font: inherit; border: 1px solid GrayText; border-radius: .75rem;
      background: Canvas; color: CanvasText; text-decoration: none; text-align: center; }
    button[hidden] { display: none; }
    #flare { background: #2357c6; color: white; border-color: transparent; font-weight: 650; }
    label { display: block; margin-top: 1.25rem; }
    input { box-sizing: border-box; width: 100%; margin-top: .4rem; padding: .65rem; font: inherit; }
    p { min-height: 1.4em; }
  </style>
</head>
<body>
  <main>
    <h1>X 链接</h1>
    <a id="flare" href="${escapeHtml(flareUrl)}">在 Flare 中打开</a>
    <a href="${escapeHtml(webUrl)}">继续访问 X 网页</a>
    <label for="link">干净链接</label>
    <input id="link" type="url" readonly value="${escapeHtml(cleanUrl)}">
    <button id="copy" type="button" hidden>复制干净链接</button>
    <p id="status" role="status"></p>
  </main>
  <script>
    const link = document.getElementById("link");
    const copy = document.getElementById("copy");
    const copyStatus = document.getElementById("status");
    copy.hidden = false;
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(link.value);
        copyStatus.textContent = "已复制";
      } catch {
        link.focus();
        link.select();
        link.setSelectionRange(0, link.value.length);
        try {
          if (document.execCommand("copy")) {
            copyStatus.textContent = "已复制";
            return;
          }
        } catch {}
        copyStatus.textContent = "长按链接即可复制";
      }
    });
    ${autoOpen ? 'try { window.location.assign(document.getElementById("flare").href); } catch {}' : ""}
  </script>
</body>
</html>`;
}

export default async function (ctx) {
  const request = ctx.request;
  const url = X_URL.exec(request.url);
  if (!url) return;

  const [, origin, path, query] = url;
  const openProfiles = (ctx.env?.OPEN_PROFILES ?? "true") === "true";
  const target = matchTarget(path, openProfiles);
  if (!target) return;

  const params = query ? query.split("&") : [];
  const explicitBypass = params.includes(WEB_BYPASS);
  const browserNavigation = isBrowserNavigation(request);
  if (!explicitBypass && !browserNavigation) return;

  const webParams = params.filter((part) => parameterName(part) !== WEB_PARAMETER);
  const browserUrl = `${origin}${path}`;
  if (explicitBypass) {
    if (browserNavigation) allowWebsite(ctx.storage, target.key, true);
    return { url: urlWithQuery(browserUrl, webParams) };
  }
  if (allowWebsite(ctx.storage, target.key, false)) return;

  const cleanParams = webParams.filter((part) => !TRACKING_PARAMETER.test(parameterName(part)));
  const cleanUrl = urlWithQuery(`https://x.com${target.path}`, cleanParams);
  const flareUrl = `flare://open?url=${encodeURIComponent(cleanUrl)}`;
  const mode = ctx.env?.OPEN_MODE || "auto";

  if (mode === "redirect") {
    return ctx.respond({ status: 302, headers: { "Cache-Control": "no-store", Location: flareUrl } });
  }

  const webUrl = urlWithQuery(browserUrl, [...webParams, WEB_BYPASS]);
  return ctx.respond({
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
    body: landingPage(cleanUrl, flareUrl, webUrl, mode === "auto"),
  });
}
