import pathlib, re, json
src = pathlib.Path(__file__).parent / 'src'; out = pathlib.Path(__file__).parent; out.mkdir(exist_ok=True)
html = (src/'index.html').read_text()
js = lambda n: re.sub(r"\nif \(typeof module !== 'undefined'\)[^\n]*", '', (src/n).read_text())
ssd = (src/'ssd.js').read_text()
root = pathlib.Path(__file__).parent
packs = [json.loads(f.read_text()) for f in sorted((root/'official').glob('*.json'))]
packs.sort(key=lambda p: (p.get('order', 999), p.get('name', '')))
official = 'const BFC_OFFICIAL = ' + json.dumps(packs, separators=(',', ':')).replace('</', '<\\/') + ';'
ssd_css = re.search(r"const CSS = `(.*?)`;", ssd, re.S).group(1)
sim = (root/'tools'/'sim'/'sim.js').read_text()
sim_js = "const BFCSIM = (() => { const require = () => BFC, process = { env: {} }, module = {};\n" + sim + "\nreturn module.exports; })();"
tokens = json.dumps(json.loads((root/'tokens'/'manifest.json').read_text()), separators=(',', ':'))
battle = (src/'battle.js').read_text().replace('/*TOKENS*/null', tokens)
for k, v in [('/*APP_CSS*/', (src/'app.css').read_text()), ('/*SSD_CSS*/', ssd_css), ('/*ENGINE*/', js('engine.js')), ('/*SAMPLES*/', official), ('/*SSD*/', ssd), ('/*SIM*/', sim_js), ('/*APP*/', (src/'app.js').read_text().replace('/*CLOUD*/', (src/'cloud.js').read_text() + '\n' + (src/'links.js').read_text()).replace('/*BATTLE*/', battle))]:
    html = html.replace(k, v)
(out/'index.html').write_text(html)
print('built', len(html)//1024, 'KB')
