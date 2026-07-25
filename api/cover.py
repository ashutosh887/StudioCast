import html

MOODS: dict[str, tuple[str, str]] = {
    "tension": ("#1a1a2e", "#c1121f"),
    "warmth": ("#2b1a12", "#f4a259"),
    "action": ("#0d1b2a", "#e0aa3e"),
    "ambient": ("#12232e", "#5e8b7e"),
    "neutral": ("#18181b", "#a1a1aa"),
}

W, H = 1200, 630


def _wrap(text: str, per_line: int = 22, max_lines: int = 3) -> list[str]:
    words = text.split()
    lines: list[str] = []
    cur = ""
    for w in words:
        if len(cur) + len(w) + 1 > per_line and cur:
            lines.append(cur)
            cur = w
        else:
            cur = f"{cur} {w}".strip()
        if len(lines) == max_lines:
            break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    if len(lines) == max_lines and len(" ".join(lines)) < len(text):
        lines[-1] = lines[-1].rstrip(".,;:") + "…"
    return lines


def _clean(text: str) -> str:
    # drop C0 control chars (invalid in XML 1.0); html.escape handles the rest
    return "".join(c for c in text if ord(c) >= 0x20 or c in "\t\n\r")


def svg(title: str, mood: str) -> str:
    bg, accent = MOODS.get(mood, MOODS["neutral"])
    lines = _wrap(_clean(title).upper())
    tspans = "".join(
        f'<tspan x="80" dy="{0 if i == 0 else 88}">{html.escape(line)}</tspan>'
        for i, line in enumerate(lines)
    )
    title_y = 300 - (len(lines) - 1) * 44
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{bg}"/>
      <stop offset="1" stop-color="#000000"/>
    </linearGradient>
  </defs>
  <rect width="{W}" height="{H}" fill="url(#g)"/>
  <rect x="80" y="{title_y - 96}" width="64" height="6" fill="{accent}"/>
  <text x="80" y="{title_y}" font-family="Georgia, 'Times New Roman', serif" font-size="72" font-weight="700" fill="#f4f4f5" letter-spacing="-1">{tspans}</text>
  <text x="80" y="{H - 70}" font-family="system-ui, sans-serif" font-size="26" fill="{accent}" letter-spacing="4">STUDIOCAST</text>
  <text x="80" y="{H - 40}" font-family="system-ui, sans-serif" font-size="20" fill="#a1a1aa">Directed, performed, and quality-checked before you hear it.</text>
</svg>"""
