#!/usr/bin/env python3
"""Weekly read for the ZIKR channel (@zikrmediaofficial).

Prints three lines that can be forwarded as they are, then a note and details.

Tier 1 needs nothing: subscribers, films and views from the channel's public
pages, plus the films published in the last 14 days. Tier 2 is average view
duration, percentage viewed and subscriber gains, which exist only in the
YouTube Analytics API and need a stored credential carrying
yt-analytics.readonly. Tier 2 reports NO DATA with the reason when it cannot
run; it never invents a zero.

A failed read prints NO DATA and exits 1, so a green run always means a
measurement happened.

Usage:
  python3 weekly_read.py              normal run, updates ledger.json
  python3 weekly_read.py --no-save    read only, leave the ledger alone
"""
import html
import json
import os
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

CHANNEL = "UCIq_kU6XE1WuEmQXKaGF6ow"
HANDLE = "@zikrmediaofficial"
HERE = os.path.dirname(os.path.abspath(__file__))
LEDGER = os.path.join(HERE, "ledger.json")
CAIRO = timezone(timedelta(hours=2))
UA = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
}
FAILS = []


def get(url, data=None, headers=None):
    hdrs = dict(UA)
    if data is not None:
        hdrs["Content-Type"] = "application/json"
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, headers=hdrs)
    return urllib.request.urlopen(req, timeout=40).read().decode("utf-8", "replace")


def walk(node, key, out):
    if isinstance(node, dict):
        if key in node:
            out.append(node[key])
        for v in node.values():
            walk(v, key, out)
    elif isinstance(node, list):
        for v in node:
            walk(v, key, out)


def parse_views(text):
    t = text.replace(",", "").strip()
    m = re.match(r"([\d.]+)\s*(thousand|million|billion|K|M|B)?", t)
    if not m:
        return None
    scale = {"thousand": 1e3, "million": 1e6, "billion": 1e9,
             "K": 1e3, "M": 1e6, "B": 1e9}.get(m.group(2) or "", 1)
    return int(round(float(m.group(1)) * scale))


def read_about():
    """subscribers, videos, lifetime views from the channel About page."""
    h = get("https://www.youtube.com/%s/about" % HANDLE)
    data = json.loads(re.search(r'var ytInitialData = (\{.*?\});</script>', h, re.S).group(1))
    flat = json.dumps(data, ensure_ascii=False)
    out = {}
    for field, key in (("subscribers", "subscriberCountText"),
                       ("videos", "videoCountText"),
                       ("views", "viewCountText")):
        m = re.search(r'"%s":\s*"([^"]+)"' % key, flat)
        out[field] = parse_views(m.group(1).split(" ")[0]) if m else None
    return out


def read_catalogue():
    """Every public short, newest first: id, title, views."""
    page = get("https://www.youtube.com/%s/shorts" % HANDLE)
    key = re.search(r'"INNERTUBE_API_KEY":"([\w-]+)"', page).group(1)
    ver = re.search(r'"INNERTUBE_CLIENT_VERSION":"([\d.]+)"', page).group(1)
    ctx = {"client": {"clientName": "WEB", "clientVersion": ver, "hl": "en", "gl": "US"}}
    data = json.loads(re.search(r'var ytInitialData = (\{.*?\});</script>', page, re.S).group(1))
    items, cont = [], []
    walk(data, "shortsLockupViewModel", items)
    walk(data, "continuationCommand", cont)
    token = cont[0]["token"] if cont else None
    rows = []
    while True:
        for lock in items:
            acc = re.sub(r"\s*- play Short$", "", lock.get("accessibilityText", "").strip())
            m = re.match(r"(.*?), (No views|[\d.,]+\s*(?:thousand|million|billion|K|M|B)? views?)$", acc)
            if not m:
                continue
            raw = m.group(2)
            count = 0 if raw == "No views" else parse_views(re.sub(r"\s*views?$", "", raw))
            rows.append({"id": lock.get("entityId", "").replace("shorts-shelf-item-", ""),
                         "title": m.group(1), "views": count})
        if not token:
            break
        body = json.dumps({"context": ctx, "continuation": token}).encode()
        resp = json.loads(get("https://www.youtube.com/youtubei/v1/browse?key=%s&prettyPrint=false" % key, body))
        items, cont = [], []
        walk(resp, "shortsLockupViewModel", items)
        walk(resp, "continuationCommand", cont)
        token = cont[0]["token"] if cont else None
        if not items:
            break
        time.sleep(0.4)
    return rows


def read_long_form():
    """Public videos on the Videos tab (long-form), newest first."""
    h = get("https://www.youtube.com/%s/videos" % HANDLE)
    data = json.loads(re.search(r'var ytInitialData = (\{.*?\});</script>', h, re.S).group(1))
    locks = []
    walk(data, "lockupViewModel", locks)
    out = []
    for it in locks:
        vid = it.get("contentId")
        if not vid:
            continue
        blob = json.dumps(it, ensure_ascii=False)
        m = re.search(r'"lockupMetadataViewModel".*?"title":\{"content":"([^"]*)"', blob)
        v = re.search(r'"content":"([\d,.]+[KMB]? views?)"', blob)
        out.append({"id": vid, "title": m.group(1) if m else "",
                    "views": parse_views(v.group(1).split(" ")[0]) if v else None})
    return out


def _parse_relative(text, now):
    m = re.match(r"(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago", text.strip())
    if not m:
        return None
    n, unit = int(m.group(1)), m.group(2)
    hours = {"second": 1 / 3600, "minute": 1 / 60, "hour": 1, "day": 24,
             "week": 168, "month": 730, "year": 8760}[unit] * n
    return now - timedelta(hours=hours)


def _parse_day(text):
    for fmt in ("%b %d, %Y", "%d %b %Y", "%b %d %Y"):
        try:
            return datetime.strptime(text.strip(), fmt).replace(
                tzinfo=timezone(timedelta(hours=-8))).astimezone(CAIRO)
        except ValueError:
            continue
    return None


def read_dates(ids):
    """Publish time per id from the watch page.

    YouTube serves a human date ("Dec 16, 2026") plus a relative one
    ("14 hours ago"). The relative one is used only for hours and days, where it
    is exact; anything coarser falls back to the day string, because "2 weeks
    ago" would otherwise land exactly on the 14-day boundary.
    """
    got = {}
    now = datetime.now(CAIRO)

    def one(vid):
        h = get("https://www.youtube.com/watch?v=%s" % vid)
        rel = re.search(r'"relativeDateText":\{"accessibility":\{"accessibilityData":\{"label":"([^"]+)"', h)
        day = re.search(r'"dateText":\{"simpleText":"([^"]+)"', h)
        when = None
        if rel and re.match(r"\d+\s+(second|minute|hour|day)s?\s+ago", rel.group(1).strip()):
            when = _parse_relative(rel.group(1), now)
        if when is None and day:
            when = _parse_day(day.group(1))
        return when

    for vid in ids:
        try:
            when = one(vid)
            got[vid] = when.isoformat() if when else None
            if got[vid] is None:
                FAILS.append("no date on %s" % vid)
        except Exception as exc:  # noqa: BLE001
            got[vid] = None
            FAILS.append("date %s: %s" % (vid, exc))
        time.sleep(0.25)
    for vid in [v for v, d in got.items() if d is None]:
        try:
            when = one(vid)
            if when is not None:
                got[vid] = when.isoformat()
                FAILS[:] = [f for f in FAILS if vid not in f]
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.6)
    return got


def read_analytics(days=14):
    """Tier 2: AVD, percentage viewed and subscriber gains, from YouTube Analytics.

    Returns (dict, None) or (None, reason). The credential is the one the app
    already stores in youtube_oauth_credentials; it must carry yt-analytics.readonly.
    """
    cid = os.environ.get("YOUTUBE_CLIENT_ID")
    csec = os.environ.get("YOUTUBE_CLIENT_SECRET")
    supa = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or os.environ.get("SUPABASE_SERVICE_KEY")
    if not (cid and csec and supa and key):
        return None, ("no credential in this runner: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET "
                      "and SUPABASE_SERVICE_ROLE_KEY are needed to read owner analytics")
    try:
        rows = json.loads(get(supa + "/rest/v1/youtube_oauth_credentials"
                                    "?select=refresh_token,granted_scopes,channel_id&provider=eq.youtube",
                              headers={"apikey": key, "Authorization": "Bearer " + key}))
    except Exception as exc:  # noqa: BLE001
        return None, "could not read the stored credential: %s" % exc
    if not rows:
        return None, "no YouTube credential is stored"
    cred = rows[0]
    if "https://www.googleapis.com/auth/yt-analytics.readonly" not in (cred.get("granted_scopes") or []):
        return None, ("the stored credential does not carry yt-analytics.readonly; "
                      "reconnect YouTube in Admin, Social")
    try:
        tok = json.loads(get("https://oauth2.googleapis.com/token",
                             data=urllib.parse.urlencode({
                                 "client_id": cid, "client_secret": csec,
                                 "refresh_token": cred["refresh_token"],
                                 "grant_type": "refresh_token"}).encode(),
                             headers={"Content-Type": "application/x-www-form-urlencoded"}))
        access = tok["access_token"]
    except Exception as exc:  # noqa: BLE001
        return None, "token exchange failed: %s" % exc
    end = datetime.now(CAIRO).date()
    start = end - timedelta(days=days)
    q = urllib.parse.urlencode({
        "ids": "channel==%s" % cred.get("channel_id", CHANNEL),
        "startDate": start.isoformat(), "endDate": end.isoformat(),
        "metrics": "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,"
                   "subscribersGained,subscribersLost",
    })
    try:
        rep = json.loads(get("https://youtubeanalytics.googleapis.com/v2/reports?" + q,
                             headers={"Authorization": "Bearer " + access}))
        row = (rep.get("rows") or [[None] * 6])[0]
        cols = [c["name"] for c in rep.get("columnHeaders", [])]
        r = dict(zip(cols, row))
        return {"days": days, "views": r.get("views"),
                "avd_seconds": r.get("averageViewDuration"),
                "avd_percent": r.get("averageViewPercentage"),
                "subs_gained": r.get("subscribersGained"),
                "subs_lost": r.get("subscribersLost")}, None
    except Exception as exc:  # noqa: BLE001
        return None, "analytics query failed: %s" % exc


def safe(fn, label):
    try:
        return fn()
    except Exception as exc:  # noqa: BLE001
        FAILS.append("%s: %s" % (label, exc))
        return None


def load_ledger():
    try:
        with open(LEDGER, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:  # noqa: BLE001
        return None


def fmt(n):
    return "NO DATA" if n is None else "{:,}".format(n)


def delta(now, before):
    if now is None or before is None:
        return ""
    d = now - before
    return " (+{:,})".format(d) if d >= 0 else " ({:,})".format(d)


def main():
    save = "--no-save" not in sys.argv
    now = datetime.now(CAIRO)
    prev = load_ledger()

    about = safe(read_about, "about page") or {}
    films = safe(read_catalogue, "shorts catalogue") or []
    longform = safe(read_long_form, "videos tab") or []

    if not films:
        print("ZIKR weekly read, %s" % now.strftime("%d %b %Y"))
        print("1. NO DATA: the channel's public pages did not load this week, so nothing below is a zero.")
        print("2. Check by hand: https://www.youtube.com/%s/shorts" % HANDLE)
        reason = "; ".join(FAILS[:3]) if FAILS else "no films returned"
        print("3. Reason: %s" % reason)
        summary_line = (
            "Weekly read failed: public shorts catalogue returned no films; "
            + reason
            + ". Check the channel's public Shorts page and the listed read errors, then rerun."
        )
        command_line = (summary_line.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A"))
        print("::error::" + command_line)
        summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary_path:
            safe_line = html.escape(summary_line).replace("\r", " ").replace("\n", " ")
            with open(summary_path, "a", encoding="utf-8") as fh:
                fh.write("\n### Weekly read failed\n\n- " + safe_line + "\n")
        return 1

    known = (prev or {}).get("films", {})
    need = []
    for f in films[:70]:
        entry = known.get(f["id"])
        if entry and entry.get("date"):
            f["date"] = entry["date"]
            continue
        need.append(f["id"])
    dates = read_dates(need)
    for f in films:
        if not f.get("date"):
            f["date"] = dates.get(f["id"])

    cutoff = now - timedelta(days=14)
    recent = [f for f in films if f["date"] and to_cairo(f["date"]) and to_cairo(f["date"]) >= cutoff]
    fallback = False
    if not recent:
        recent = films[:30]
        fallback = True

    views = [f["views"] for f in recent]
    med = statistics.median(views)
    mean = statistics.mean(views)
    best = max(recent, key=lambda f: f["views"])
    worst = min(recent, key=lambda f: f["views"])

    prev_about = (prev or {}).get("about", {})
    prev_films = (prev or {}).get("films", {})
    gained = None
    if prev_films:
        gained = sum(f["views"] - prev_films[f["id"]]["views"]
                     for f in films if f["id"] in prev_films
                     and prev_films[f["id"]].get("views") is not None)

    analytics, why = read_analytics()

    print("ZIKR weekly read, %s" % now.strftime("%d %b %Y"))
    print("1. Followers {}{} - films {}{} - lifetime views {}{}".format(
        fmt(about.get("subscribers")), delta(about.get("subscribers"), prev_about.get("subscribers")),
        fmt(about.get("videos")), delta(about.get("videos"), prev_about.get("videos")),
        fmt(about.get("views")), delta(about.get("views"), prev_about.get("views"))))
    print("2. Last 14 days: {} films, median {} views each (mean {:.0f}), best {} ({}), worst {} ({}). "
          "Catalogue: {} shorts + {} long-form.".format(
              len(recent), "{:,}".format(int(med)), mean, "{:,}".format(best["views"]),
              best["title"][:40], "{:,}".format(worst["views"]), worst["title"][:30],
              len(films), len(longform)))
    if analytics:
        print("3. Last 14 days from YouTube Analytics: {} views, average view duration {}s ({}% viewed), "
              "subscribers +{} / -{}.".format(
                  fmt(analytics.get("views")), analytics.get("avd_seconds"),
                  analytics.get("avd_percent"), fmt(analytics.get("subs_gained")),
                  fmt(analytics.get("subs_lost"))))
    else:
        print("3. Average view duration and percentage viewed: NO DATA - %s." % why)
    print("Note: films in the 14-day window are still accumulating, so a recent median is a floor, "
          "not a final figure. Quote it with that caveat.")
    if fallback:
        print("   WARNING: no publish dates could be read, so line 2 is the newest 30 films, not 14 days.")
    if gained is not None:
        print("   Views gained by the films that already existed at the last read: {:,}".format(gained))
    if not prev_films:
        print("   First read: no earlier week to compare, so the change columns are blank by design.")
    if FAILS:
        print("   Read problems ({}): {}".format(len(FAILS), "; ".join(FAILS[:3])))

    if save:
        with open(LEDGER, "w", encoding="utf-8") as fh:
            json.dump({"last_run": now.isoformat(), "about": about,
                       "films": {f["id"]: {"views": f["views"], "date": f["date"]} for f in films}},
                      fh, ensure_ascii=False)
    return 0


def to_cairo(iso):
    try:
        return datetime.fromisoformat(iso).astimezone(CAIRO)
    except Exception:  # noqa: BLE001
        return None


if __name__ == "__main__":
    sys.exit(main())
