from __future__ import annotations

import html
import re
import time
from dataclasses import dataclass
from typing import Iterable
from urllib.parse import parse_qs, quote_plus, unquote, urlparse

import httpx


_SEARCH_CACHE: dict[str, tuple[float, list[dict[str, str]]]] = {}
_CACHE_TTL_SECONDS = 600

_RECENT_KEYWORDS = (
    '最新', '今天', '今日', '现在', '目前', '近期', '最近', '今年', '实时', '新闻', '政策', '价格',
    '行情', '版本', '官网', '发布', '更新', '搜索', '联网', '查一下', '查下', '资料', '数据',
    'latest', 'today', 'current', 'news', 'price', 'release', 'version', 'search', 'web', 'online',
)


@dataclass(frozen=True)
class SearchResult:
    title: str
    url: str
    snippet: str

    def as_dict(self) -> dict[str, str]:
        return {'title': self.title, 'url': self.url, 'snippet': self.snippet}


def should_use_web_search(text: str) -> bool:
    normalized = (text or '').strip().lower()
    if not normalized:
        return False
    return any(keyword in normalized for keyword in _RECENT_KEYWORDS)


def build_search_query(user_message: str, *, max_length: int = 120) -> str:
    query = re.sub(r'\s+', ' ', (user_message or '').strip())
    # Remove common instruction words that make search results worse, but keep the user's topic intact.
    query = re.sub(r'(帮我|请|联网|搜索|查一下|查下|查找|用网络|资料|信息)', ' ', query)
    query = re.sub(r'\s+', ' ', query).strip()
    return query[:max_length] or (user_message or '').strip()[:max_length]


def _clean_duckduckgo_url(url: str) -> str:
    if url.startswith('//'):
        url = 'https:' + url
    parsed = urlparse(url)
    if parsed.netloc.endswith('duckduckgo.com') and parsed.path.startswith('/l/'):
        target = parse_qs(parsed.query).get('uddg', [''])[0]
        if target:
            return unquote(target)
    return url


def _strip_tags(value: str) -> str:
    value = re.sub(r'<[^>]+>', ' ', value)
    value = html.unescape(value)
    return re.sub(r'\s+', ' ', value).strip()


def _parse_duckduckgo_html(page: str, limit: int) -> list[SearchResult]:
    results: list[SearchResult] = []
    anchors = list(re.finditer(r'class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>', page, flags=re.S))
    for index, match in enumerate(anchors):
        url = _clean_duckduckgo_url(html.unescape(match.group(1)))
        title = _strip_tags(match.group(2))
        next_start = anchors[index + 1].start() if index + 1 < len(anchors) else min(len(page), match.end() + 2500)
        block = page[match.end():next_start]
        snippet_match = re.search(r'class="result__snippet"[^>]*>(.*?)</a>', block, flags=re.S)
        snippet = _strip_tags(snippet_match.group(1)) if snippet_match else ''
        if title and url:
            results.append(SearchResult(title=title, url=url, snippet=snippet))
        if len(results) >= limit:
            break
    return results


def web_search(query: str, *, limit: int = 5) -> list[dict[str, str]]:
    query = build_search_query(query)
    if not query:
        return []
    cache_key = f'{limit}:{query.lower()}'
    cached = _SEARCH_CACHE.get(cache_key)
    now = time.time()
    if cached and now - cached[0] < _CACHE_TTL_SECONDS:
        return cached[1]

    try:
        response = httpx.get(
            'https://html.duckduckgo.com/html/',
            params={'q': query},
            headers={'User-Agent': 'Mozilla/5.0'},
            follow_redirects=True,
            timeout=12,
        )
        response.raise_for_status()
        results = [item.as_dict() for item in _parse_duckduckgo_html(response.text, limit)]
    except Exception:
        results = []

    _SEARCH_CACHE[cache_key] = (now, results)
    return results


def format_search_context(results: Iterable[dict[str, str]], query: str) -> str:
    items = list(results)
    if not items:
        return ''
    lines = [
        '## 联网搜索参考资料',
        f'搜索关键词：{query}',
        '以下资料来自实时网页搜索。回答时优先结合这些资料；如果资料不足或互相矛盾，请明确说明不确定性。',
    ]
    for idx, item in enumerate(items, start=1):
        title = item.get('title', '').strip()
        url = item.get('url', '').strip()
        snippet = item.get('snippet', '').strip()
        lines.append(f'{idx}. {title}\n   来源：{url}\n   摘要：{snippet}')
    lines.append('回答末尾用“参考来源”列出用到的网址。')
    return '\n'.join(lines)


def enrich_with_web_search(system_instruction: str, user_message: str) -> str:
    if not should_use_web_search(user_message):
        return system_instruction
    query = build_search_query(user_message)
    results = web_search(query)
    context = format_search_context(results, query)
    if not context:
        return system_instruction + '\n\n## 联网搜索状态\n系统尝试进行了实时网页搜索，但暂时没有拿到可用结果。若问题依赖最新信息，请在回答中提示用户可能需要核对最新来源。'
    return system_instruction + '\n\n' + context
