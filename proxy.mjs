/**
 * DigiFlix — digiflix.co.in front door   (file: proxy.mjs)   v3
 *
 * Serves the operator's OWN copy of the old site on his own domain:
 *   digiflix.co.in  ->  digiflix-selfhost.ytdarbazkhan.workers.dev
 *
 * The address bar keeps showing digiflix.co.in. The page, the listings, the
 * users and every future code change now come from the operator's own Worker
 * and his own database — nothing is read from the old tab.bot site any more.
 * The look and every business rule stay byte-identical because it is the same
 * v16.49 site code.
 *
 * v3 change from v2: only the upstream. v2 pointed at https://digiflix.sites.tab.bot
 * (the old host). v3 points at the operator's own copy. Host rewriting for both
 * hosts is kept, so tab.bot URLs, if any survive in a cached page, still map
 * back onto digiflix.co.in.
 *
 * Sign-in: every request is forwarded with x-forwarded-host: digiflix.co.in, so
 * the site builds its Google links, callbacks and share URLs on digiflix.co.in.
 * The OAuth callback https://digiflix.co.in/api/auth/google/callback is the one
 * already registered in Google Cloud.
 *
 * ROLLBACK (one line): set ORIGIN back to "https://digiflix.sites.tab.bot" and commit.
 * Nothing is deleted; every file stays in the repo.
 *
 * Health / diagnosis:  https://digiflix.co.in/__proxy
 */

const ORIGIN = "https://digiflix-selfhost.ytdarbazkhan.workers.dev";
const UPSTREAM_HOST = "digiflix-selfhost.ytdarbazkhan.workers.dev";
const PUBLIC_HOST = "digiflix.co.in";
const LEGACY_HOST = "digiflix.sites.tab.bot";

const REWRITABLE =
  /^(?:text\/|application\/(?:javascript|json|xml|manifest\+json|xhtml\+xml)|image\/svg\+xml)/i;

function rewriteText(s) {
  return s.split(UPSTREAM_HOST).join(PUBLIC_HOST).split(LEGACY_HOST).join(PUBLIC_HOST);
}

function outboundHeaders(request) {
  const h = new Headers(request.headers);
  h.delete("host");
  h.set("accept-encoding", "identity");

  // The site derives its public origin from this header (digiflix.co.in only),
  // which is what makes the Google callback and every absolute link correct.
  h.set("x-forwarded-host", PUBLIC_HOST);
  h.set("x-forwarded-proto", "https");

  // The upstream answers on its own workers.dev origin, so its own same-origin
  // checks must see that origin in Origin / Referer.
  const origin = h.get("origin");
  if (origin) h.set("origin", ORIGIN);
  const referer = h.get("referer");
  if (referer) h.set("referer", referer.split(PUBLIC_HOST).join(UPSTREAM_HOST));

  return h;
}

function inboundHeaders(res) {
  const h = new Headers(res.headers);

  const loc = h.get("location");
  if (loc) h.set("location", rewriteText(loc));

  const jar =
    typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  if (jar.length) {
    h.delete("set-cookie");
    for (const c of jar) {
      h.append(
        "set-cookie",
        c.replace(/;\s*Domain=[^;]+/gi, "").replace(/;\s*SameSite=None/gi, "; SameSite=Lax")
      );
    }
  }

  h.delete("content-security-policy");
  h.delete("content-security-policy-report-only");
  h.delete("content-length");
  h.delete("content-encoding");
  h.delete("transfer-encoding");
  return h;
}

async function callUpstream(request, target, body) {
  return await fetch(target, {
    method: request.method,
    headers: outboundHeaders(request),
    body,
    redirect: "manual",
  });
}

async function proxyStatus() {
  let line = "";
  try {
    const r = await fetch(ORIGIN + "/api/auth/google/start", {
      headers: {
        "x-forwarded-host": PUBLIC_HOST,
        "x-forwarded-proto": "https",
        "accept-encoding": "identity",
      },
      redirect: "manual",
    });
    const loc = r.headers.get("location") || "";
    const where = loc.includes(PUBLIC_HOST)
      ? PUBLIC_HOST + "  (good)"
      : loc.includes(UPSTREAM_HOST)
      ? UPSTREAM_HOST + "  (own copy, not public host)"
      : "no sign-in redirect";
    line = "\nauth-start: " + r.status + ", signs back to " + where;
  } catch (e) {
    line = "\nauth-start check failed: " + (e && e.message ? e.message : "unknown");
  }
  return new Response(
    "DigiFlix is serving the operator's own copy: " + ORIGIN + "  [v3]" + line + "\n",
    { headers: { "content-type": "text/plain; charset=utf-8" } }
  );
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/__proxy") return await proxyStatus();

    const target = ORIGIN + url.pathname + url.search;

    let body;
    if (request.method !== "GET" && request.method !== "HEAD") {
      body = await request.arrayBuffer();
    }

    let upstream = null;
    try {
      upstream = await callUpstream(request, target, body);
    } catch (e) {
      return new Response(
        "DigiFlix: the site could not be reached just now. Please try again in a moment.\n",
        { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } }
      );
    }

    const ct = upstream.headers.get("content-type") || "";
    const headers = inboundHeaders(upstream);

    if (request.method === "HEAD" || upstream.status === 204 || upstream.status === 304) {
      return new Response(null, { status: upstream.status, headers });
    }

    if (REWRITABLE.test(ct)) {
      const text = rewriteText(await upstream.text());
      return new Response(text, { status: upstream.status, headers });
    }

    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
