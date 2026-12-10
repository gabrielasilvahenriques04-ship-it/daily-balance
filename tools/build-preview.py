"""Gera uma pré-visualização num só ficheiro (CSS e JS embutidos),
usada para publicar o protótipo como página de teste."""
import re, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text(encoding='utf-8')
fonts = re.search(r'<!--FONTS-->(.*?)<!--/FONTS-->', html, re.S).group(1)
body = re.search(r'<!--BODY-->(.*?)<!--/BODY-->', html, re.S).group(1)
css = ''.join((root / f).read_text(encoding='utf-8') + '\n' for f in ['css/styles.css', 'css/perola.css'])
js = ''.join((root / 'js' / f).read_text(encoding='utf-8') + '\n'
             for f in re.findall(r'<script src="js/([\w-]+\.js)"', html))
out = f'''<title>Daily Balance</title>
<meta name="claude:viewport-fit-sides" content="cover">
{fonts}
<style>
{css}
</style>
{body}
<script>
{js}
</script>
'''
dest = pathlib.Path(sys.argv[1])
dest.write_text(out, encoding='utf-8')
print('escrito', dest)
