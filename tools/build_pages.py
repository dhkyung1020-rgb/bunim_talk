"""apps-script/의 화면 파일로 GitHub Pages용 index.html · admin.html · assets/를 만듭니다.
화면을 고친 뒤:  python3 tools/build_pages.py  →  git commit · push"""
import re, pathlib
R = pathlib.Path(__file__).resolve().parent.parent
gas = R / 'apps-script'
slide = (gas / 'Slide.html').read_text(encoding='utf-8')
css = re.search(r'<style>([\s\S]*?)</style>', slide).group(1)
js = re.search(r'<script>([\s\S]*?)</script>', slide).group(1)
(R / 'assets').mkdir(exist_ok=True)
(R / 'assets/slide.css').write_text(css.strip() + '\n', encoding='utf-8')
(R / 'assets/slide.js').write_text(js.strip() + '\n', encoding='utf-8')
head = ('<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        '<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;900&display=swap" rel="stylesheet">\n'
        '<link rel="stylesheet" href="assets/slide.css">\n'
        '<script src="assets/config.js"></script>\n<script src="assets/slide.js"></script>')
for src, dst, title in [('Index.html', 'index.html', '분임 토의 기록'), ('Admin.html', 'admin.html', '분임 토의 · 관리자')]:
    s = (gas / src).read_text(encoding='utf-8')
    s = s.replace('<base target="_top">\n', '').replace("<?!= include('Slide'); ?>", f'<title>{title}</title>\n{head}')
    assert '<?' not in s, src
    (R / dst).write_text(s, encoding='utf-8')
print('built index.html, admin.html, assets/')
