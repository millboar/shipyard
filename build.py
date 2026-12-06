import pathlib, re
src = pathlib.Path(__file__).parent / 'src'; out = pathlib.Path(__file__).parent; out.mkdir(exist_ok=True)
html = (src/'index.html').read_text()
js = lambda n: re.sub(r"\nif \(typeof module !== 'undefined'\)[^\n]*", '', (src/n).read_text())
ssd = (src/'ssd.js').read_text()
ssd_css = re.search(r"const CSS = `(.*?)`;", ssd, re.S).group(1)
for k, v in [('/*APP_CSS*/', (src/'app.css').read_text()), ('/*SSD_CSS*/', ssd_css), ('/*ENGINE*/', js('engine.js')), ('/*SAMPLES*/', js('samples.js')), ('/*SSD*/', ssd), ('/*APP*/', (src/'app.js').read_text().replace('/*CLOUD*/', (src/'cloud.js').read_text()))]:
    html = html.replace(k, v)
(out/'index.html').write_text(html)
print('built', len(html)//1024, 'KB')
