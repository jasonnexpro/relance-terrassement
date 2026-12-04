"""Assemble src/index.html + src/logic.js en un seul fichier index.html (celui publié par Netlify)."""
from pathlib import Path

here = Path(__file__).parent
page = (here / 'src' / 'index.html').read_text(encoding='utf-8')
logic = (here / 'src' / 'logic.js').read_text(encoding='utf-8')
tag = '<script src="logic.js"></script>'
assert page.count(tag) == 1, 'balise logic.js introuvable dans src/index.html'
(here / 'index.html').write_text(page.replace(tag, '<script>\n' + logic + '</script>'), encoding='utf-8', newline='\n')
print('index.html assemblé')
