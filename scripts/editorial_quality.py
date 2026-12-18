"""Deterministic editorial screening, not a claim-level fact check."""
import re
from urllib.parse import urlsplit

CATEGORIES = {
    "Internet Culture", "Celebrity & Entertainment", "Technology",
    "Fashion & Beauty", "Food & Drink", "Lifestyle", "Money & Business",
    "Sports", "Arts & Creativity", "Society",
}
SOCIAL_HOSTS = {"tiktok.com", "instagram.com", "facebook.com", "x.com", "twitter.com",
                "youtube.com", "youtu.be", "reddit.com", "threads.net", "pinterest.com",
                "snapchat.com", "bsky.app"}
CHECKS = re.compile(r"(?im)^\s*(?:#{1,6}\s*)?\*{0,2}Editorial checks\*{0,2}\s*:?\s*")

def word_count(body):
    body = re.sub(r"\]\(https?://[^)]+\)", "]", body)
    body = re.sub(r"https?://\S+", "", body)
    return len(re.findall(r"\b[^\W_]+(?:[’'-][^\W_]+)*\b", body, re.UNICODE))

def independent_candidate(url):
    try:
        parsed = urlsplit(url)
        host = parsed.hostname or ""
    except (ValueError, TypeError):
        return False
    return (parsed.scheme == "https" and bool(host) and not parsed.username
            and not parsed.password and not re.search(r"/search/?$", parsed.path) and not any(host == h or host.endswith("." + h) for h in SOCIAL_HOSTS))

def validate_draft(body, citations):
    """Return headline, excerpt and actionable problems; accepted drafts still need review."""
    problems = []
    header = re.match(r"\A\s*HEADLINE:[ \t]*(\S[^\n]*)\n\s*EXCERPT:[ \t]*(\S[^\n]*)\n", body, re.I)
    if not header:
        return "", "", ["missing headline or excerpt in required order"]
    headline, excerpt = (value.strip() for value in header.groups())
    if len(headline) > 200 or len(excerpt) > 400:
        problems.append("headline or excerpt exceeds storage limits")
    notes = CHECKS.search(body, header.end())
    if not notes:
        problems.append("missing private Editorial checks")
    article_end = notes.start() if notes else len(body)
    article = body[header.end():article_end]
    count = word_count(article)
    if count < 350:
        problems.append(f"public body has {count} words (target minimum 350; shorter briefs require separate review)")
    if notes:
        categories = re.findall(r"(?im)^\s*Recommended category:\s*([^\n]+)", body[notes.end():])
        if len(categories) != 1 or categories[0].strip() not in CATEGORIES:
            problems.append("missing or invalid recommended category")
    if not any(independent_candidate(c.get("url", "")) and
               isinstance(c.get("start_index"), int) and header.end() <= c["start_index"] < article_end
               for c in citations):
        problems.append("no non-social web citation annotated in public body")
    return headline, excerpt, problems
