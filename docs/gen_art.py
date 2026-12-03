#!/usr/bin/env python3
"""Собирает src/ui/art.ts из иконок game-icons.net (CC BY 3.0).

Список «id фигуры → автор/иконка» — в docs/art-sources.txt. Чтобы заменить рисунок,
поменяйте строку (имена иконок — на https://game-icons.net) и запустите:
    python3 docs/gen_art.py
"""
import pathlib
import re
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
AUTHORS = {
    'lorc': 'Lorc', 'delapouite': 'Delapouite', 'caro-asercion': 'Caro Asercion',
    'skoll': 'Skoll', 'kier-heyl': 'Kier Heyl', 'sbed': 'Sbed', 'carl-olsen': 'Carl Olsen',
    'cathelineau': 'Cathelineau', 'faithtoken': 'Faithtoken', 'darkzaitzev': 'DarkZaitzev',
}
URL = 'https://raw.githubusercontent.com/game-icons/icons/master/{}.svg'

out = [
    '// Рисунки фигур: иконки game-icons.net, лицензия CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/).',
    '// Файл сгенерирован скриптом docs/gen_art.py — не правьте вручную.',
    '',
    'export interface Art {',
    '  /** SVG-путь в поле 512×512. */',
    '  d: string;',
    '  /** Автор иконки на game-icons.net. */',
    '  author: string;',
    '  /** Имя иконки на game-icons.net. */',
    '  source: string;',
    '}',
    '',
    'export const ART: Record<string, Art> = {',
]
for line in (ROOT / 'docs' / 'art-sources.txt').read_text().split('\n'):
    if not line.strip():
        continue
    piece_id, src = line.split()
    svg = urllib.request.urlopen(URL.format(src)).read().decode()
    paths = [d for d in re.findall(r'<path[^>]*\sd="([^"]+)"', svg) if d != 'M0 0h512v512H0z']
    if len(paths) != 1:
        raise SystemExit(f'{src}: ожидался один контур, найдено {len(paths)}')
    author = AUTHORS[src.split('/')[0]]
    out.append(f"  {piece_id}: {{ author: '{author}', source: '{src}', d: '{paths[0]}' }},")
out.append('};')
(ROOT / 'src' / 'ui' / 'art.ts').write_text('\n'.join(out) + '\n')
print('src/ui/art.ts обновлён')
