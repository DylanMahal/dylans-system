import os,glob,json,time,sys,shutil
V=str(int(time.time()))
src='src';dist='dist'
os.makedirs(dist,exist_ok=True)
css=open(f'{src}/style.css').read()+'\n'+open(f'{src}/style2.css').read()
open(f'{dist}/app.css','w').write(css)
parts=sorted(p for p in glob.glob(f'{src}/*.js') if not p.endswith('sw.js'))
js='(function(){\n"use strict";\n'+'\n'.join(open(p).read() for p in parts)+'\n})();\n'
open(f'{dist}/app.js','w').write(js)
body=open(f'{src}/body.html').read()
body=body.replace('<body class="fx">','<body class="fx">\n'+open(f'{src}/bootfx.html').read(),1)
html=(open(f'{src}/head.html').read()+body+open(f'{src}/tail.html').read()).replace('__V__',V)
open(f'{dist}/index.html','w').write(html)
# second home-screen app: the same page and bundle, a different tab set (read from data-app), name and icon.
# It sits beside index.html so every relative URL, the service worker and the cache stay shared.
_sub=[('<html lang="en-GB">','<html lang="en-GB" data-app="body">'),('<title>Dylan\'s System</title>','<title>Body</title>'),
 ('content="System">','content="Body">'),('href="manifest.webmanifest"','href="body.webmanifest"'),
 ('href="icons/apple-touch-icon.png?v=2"','href="icons/body-180.png?v=1"'),('href="app.css?v=','href="app2.css?v='),
 ('<meta name="theme-color" content="#050505">','<meta name="theme-color" content="#000000">'),
 ('family=JetBrains+Mono:wght@300;400;500;700;800&family=Silkscreen&family=Space+Grotesk:wght@500;700&display=swap','family=Archivo:wdth,wght@62..100,400..900&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;700&display=swap'),('href="icons/favicon-32.png?v=2"','href="icons/body-32.png?v=1"')]
bhtml=html
for a,b in _sub:
    assert bhtml.count(a)==1,'body.html: expected one '+a  # fail the build rather than ship a half-renamed page
    bhtml=bhtml.replace(a,b)
open(f'{dist}/body.html','w').write(bhtml)
os.makedirs(f'{dist}/icons',exist_ok=True)
for f in os.listdir('icons'):shutil.copy(os.path.join('icons',f),os.path.join(dist,'icons',f))
cfg=json.load(open('config.json')) if os.path.exists('config.json') else {"supabaseUrl":"","supabaseKey":""}
open(f'{dist}/config.js','w').write('window.APP_CONFIG='+json.dumps(cfg)+';\n')
man={"name":"Dylan's System","short_name":"System","description":"Daily plan, gym, journal and money.","start_url":"./#today","scope":"./","display":"standalone","display_override":["fullscreen","standalone"],"orientation":"any","background_color":"#050505","theme_color":"#050505",
 "icons":[{"src":"icons/icon-192.png?v=2","sizes":"192x192","type":"image/png"},{"src":"icons/icon-512.png?v=2","sizes":"512x512","type":"image/png"},{"src":"icons/maskable-512.png?v=2","sizes":"512x512","type":"image/png","purpose":"maskable"}],
 "shortcuts":[{"name":"Today","url":"./#today"},{"name":"Journal","url":"./#journal"},{"name":"Tools","url":"./#tools"}]}
open(f'{dist}/manifest.webmanifest','w').write(json.dumps(man,indent=1))
bman={"id":"./body.html","name":"Body","short_name":"Body","description":"Training, food and rest.","start_url":"./body.html#gym","scope":"./","display":"standalone","display_override":["fullscreen","standalone"],"orientation":"any","background_color":"#000000","theme_color":"#000000",
 "icons":[{"src":"icons/body-192.png?v=1","sizes":"192x192","type":"image/png"},{"src":"icons/body-512.png?v=1","sizes":"512x512","type":"image/png"},{"src":"icons/body-maskable-512.png?v=1","sizes":"512x512","type":"image/png","purpose":"maskable"}],
 "shortcuts":[{"name":"Start workout","url":"./body.html#gym"},{"name":"Food","url":"./body.html#food"},{"name":"Sleep","url":"./body.html#sleep"}]}
open(f'{dist}/body.webmanifest','w').write(json.dumps(bman,indent=1))
sw=open(f'{src}/sw.js').read().replace('__V__',V)
open(f'{dist}/sw.js','w').write(sw)
import subprocess,re
# the second app's stylesheet: the shared CSS with the retro accents turned into per-section variables
# (set in style3.css), then style3.css itself on top. style3 is appended after purgecss, so none of it is stripped.
def theme2(c):
    for a,b in ((r'rgba\(\s*255\s*,\s*42\s*,\s*109\s*,','rgba(var(--accr),'),(r'#ff2a6d(?![0-9a-f])','rgb(var(--accr))'),
                (r'rgba\(\s*5\s*,\s*217\s*,\s*232\s*,','rgba(var(--acc2r),'),(r'#05d9e8(?![0-9a-f])','rgb(var(--acc2r))')):
        c=re.sub(a,b,c,flags=re.I)
    return c+chr(10)+open(f'{src}/style3.css',encoding='utf-8').read()
TD=os.environ.get('DS_TOOLS','/tmp/tools');T=TD+'/node_modules/.bin/'
X='.cmd' if os.name=='nt' else ''  # npm's Windows shims are .cmd files
# the code checker, on the joined-up code while its names are still readable: a name that doesn't exist stops the build here
if os.path.exists(TD+'/node_modules/eslint/bin/eslint.js'):
    _l=subprocess.run(['node',TD+'/node_modules/eslint/bin/eslint.js','-c','eslint.config.mjs','--no-ignore',f'{dist}/app.js',f'{dist}/sw.js'],env={**os.environ,'DS_TOOLS_DIR':TD},capture_output=True,text=True)
    if _l.returncode:
        _js=open(f'{dist}/app.js').read().split('\n')
        print(_l.stdout+_l.stderr);[print(m.group(1)+': '+_js[int(m.group(1))-1][:120]) for m in re.finditer(r'^ +(\d+):',_l.stdout,re.M) if int(m.group(1))<=len(_js)]
        sys.exit('CODE CHECK FAILED: nothing built')
else: print('code check skipped: install eslint and globals in',TD)
if os.path.exists(T+'esbuild'+X) and '--dev' not in sys.argv:
    # strip unused CSS (classes built at runtime are safelisted), then minify both bundles
    # on Windows skip the .cmd shim: cmd.exe would read the | and ^ in the pattern as shell syntax
    PC=['node',T+'../purgecss/bin/purgecss.js'] if os.name=='nt' else [T+'purgecss']
    subprocess.run(PC+['--css',f'{dist}/app.css','--content',f'{dist}/index.html',f'{dist}/app.js','--output',f'{dist}/app.css',
      '--config','purgecss.config.cjs'],check=True)  # safelist lives in the config: the CLI can't take regexes
    open(f'{dist}/app2.css','w',encoding='utf-8').write(theme2(open(f'{dist}/app.css',encoding='utf-8').read()))
    # the main app's own design layer goes on after the second app took its copy, so it never reaches body.html
    open(f'{dist}/app.css','a',encoding='utf-8').write(chr(10)+open(f'{src}/style4.css',encoding='utf-8').read())
    for f in ['app.js','app.css','app2.css']:
        subprocess.run([T+'esbuild'+X,f'{dist}/{f}','--minify','--allow-overwrite','--log-level=warning','--outfile='+f'{dist}/{f}']+(['--target=es2020'] if f.endswith('js') else []),check=True)
else:
    open(f'{dist}/app2.css','w',encoding='utf-8').write(theme2(css))
    open(f'{dist}/app.css','a',encoding='utf-8').write(chr(10)+open(f'{src}/style4.css',encoding='utf-8').read())
print('built',V,os.path.getsize(f'{dist}/app.js'),'js',os.path.getsize(f'{dist}/app.css'),'css')
import shutil,os
for f in os.listdir('static'):shutil.copy(os.path.join('static',f),os.path.join(dist,f))
os.makedirs(os.path.join(dist,'vendor'),exist_ok=True)
_z=os.path.join(os.path.dirname(os.path.abspath(__file__)),'vendor_keep','zxing.min.js')
shutil.copy(_z,os.path.join(dist,'vendor','zxing.min.js')) if os.path.exists(_z) else None
# home-screen widgets (Scriptable): the code the loader fetches, and the loader itself
_app='https://dylanmahal.github.io/dylans-system/'
for _src,_out in (('widget/system-widget.js','widget.js'),('widget/loader.js','widget-loader.js')):
    _w=open(_src).read().replace('__URL__',cfg.get('supabaseUrl','')).replace('__KEY__',cfg.get('supabaseKey','')).replace('__APP__',_app)
    open(os.path.join(dist,_out),'w').write(_w)
