"""Smoke test: build the app, open it in a headless phone-sized browser against fake data,
visit every tab and sub-tab, and fail on any JS error, blank page or sideways overflow.

    python source/test/smoke.py            # build first, then test
    python source/test/smoke.py --no-build # test the existing source/dist

Supabase is mocked with an in-memory kv, so nothing touches the real account.
Needs Playwright once:  pip install playwright  (uses your installed Chrome; otherwise also run: python -m playwright install chromium)
"""
import asyncio, datetime, functools, http.server, json, os, shutil, socket, subprocess, sys, tempfile, threading, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.dirname(HERE)
ROOT = os.path.dirname(SRC)
UID = 'ea7f3c24-4af3-4b0c-a96b-10ea7c85bd40'
# a fake, already-expired-in-2100 session: the app only reads the user id from it
SESS = {'access_token': 'x.eyJzdWIiOiJlYTdmM2MyNC00YWYzLTRiMGMtYTk2Yi0xMGVhN2M4NWJkNDAiLCJleHAiOjQxMDI0NDQ4MDB9.x',
        'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 4102444800, 'refresh_token': 'r',
        'user': {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'test@example.com'}}
# sub-routes on top of every tab in the bottom bar
SUBS = ['journal/mood', 'journal/notes', 'journal/tasks', 'stack/protocols', 'stack/meds',
        'week/month', 'goals/review']
KV = {}
BODY = ['gym', 'food', 'sleep', 'alter', 'media']  # the Body app's tabs (16_router.js BODYV)

def seed():
    """Generic fake data so the new sections have something to render."""
    dk = (datetime.datetime.now() - datetime.timedelta(hours=5)).date()
    d = lambda n: (dk - datetime.timedelta(days=n)).isoformat()
    S = {f'mood/d-{d(i)}': {'in': [{'at': d(i) + 'T13:05:00Z', 'm': 2 + i % 3, 'e': 3, 'tags': []}]} for i in range(1, 15)}
    S['goals/list'] = {'goals': [
        {'id': 'g1', 'name': 'Test lift', 'area': 'Strength', 'src': 'man', 'unit': 'kg', 'start': 100, 'target': 140,
         'from': d(60), 'status': 'active', 'log': []},
        {'id': 'g2', 'name': 'Test milestones', 'area': 'Career', 'src': 'ms', 'ms': [{'t': 'a', 'done': True}, {'t': 'b'}],
         'from': d(30), 'status': 'active'}]}
    S['sys/lex'] = {'dpw': 2163559427}  # hash of the word the rule tidy looks for ('sample')
    S['today/dopa'] = {'title': 'Rules', 'rules': [{'id': 'r0', 't': 'No sample', 'hab': True}, {'id': 'r1', 't': 'Keep me', 'hab': True}]}
    S['career/apps'] = {'apps': [{'id': 'a1', 'co': 'Example Ltd', 'status': 'applied', 'applied': d(12)},
                                 {'id': 'a2', 'co': 'Sample Co', 'status': 'interview', 'applied': d(0), 'next': {'t': 'Prep', 'due': d(0)}}]}
    S['people/list'] = {'people': [{'id': 'p1', 'name': 'Person A', 'call': 7}, {'id': 'p2', 'name': 'Person B', 'visit': 14}]}
    S['people/log'] = {'log': [{'pid': 'p2', 'kind': 'visit', 'at': d(3) + 'T12:00:00Z', 'day': d(3)}]}
    # for the core-flow checks
    S['habits/list'] = {'list': [{'id': 'h1', 'n': 'Test habit', 'ic': '*', 'col': '#05d9e8', 'type': 'daily', 'q': 1, 'created': d(30)},
                                {'id': 'dp-r0', 'n': 'No sample', 'ic': '*', 'col': '#ff2a6d', 'type': 'daily', 'q': 1, 'created': d(30)}]}
    S['alter/list'] = {'egos': [{'id': 'e1', 'name': 'Test ego', 'tag': 'a test line', 'theme': 'athlete'}]}
    S['food/profile'] = {'sex': 'm', 'age': 30, 'hcm': 180, 'kg': 80, 'act': 1.4, 'rate': -0.5}
    S['gym/active'] = {'id': 'smoke-1', 'name': 'Test', 'startedAt': dk.isoformat() + 'T10:00:00Z', 'note': '',
                       'ex': [{'id': 'bench press', 'n': 'Bench Press', 'rest': 0, 'note': '', 'sets': [{'t': 'n', 'kg': '', 'r': '', 'done': False}]}]}
    return S

def kv_route(url, method, body):
    qs = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
    if method == 'GET':
        v = qs.get('path', [''])[0]
        if v.startswith('eq.'):
            return [{'data': KV[v[3:]]}] if v[3:] in KV else []
        if v.startswith('like.'):
            pre = v[5:].replace('\\_', '_').replace('\\%', '%').rstrip('%*')
            return [{'path': k, 'data': KV[k], 'updated_at': '2026-01-01T00:00:00Z'} for k in sorted(KV) if k.startswith(pre)]
        return []
    if method in ('POST', 'PATCH'):
        try:
            rows = json.loads(body or 'null'); rows = rows if isinstance(rows, list) else [rows]
            for r in rows:
                if r and 'path' in r: KV[r['path']] = r.get('data')
        except Exception: pass
    if method == 'DELETE':
        v = qs.get('path', [''])[0]
        if v.startswith('eq.'): KV.pop(v[3:], None)
    return []

def stage_site():
    """The live site is the repo root (data files, config.js) with the fresh build on top."""
    site = tempfile.mkdtemp(prefix='ds-smoke-')
    for f in os.listdir(ROOT):
        p = os.path.join(ROOT, f)
        if f in ('source', '.git', '.claude') or f.startswith('.'): continue
        (shutil.copytree if os.path.isdir(p) else shutil.copy)(p, os.path.join(site, f))
    shutil.copytree(os.path.join(SRC, 'dist'), site, dirs_exist_ok=True)
    return site

def serve(site):
    s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    h = functools.partial(Quiet, directory=site)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{port}'

async def run(base):
    from playwright.async_api import async_playwright
    KV.clear(); KV.update(seed())
    fails = []
    async with async_playwright() as p:
        try: b = await p.chromium.launch(args=['--no-sandbox'])
        except Exception: b = await p.chromium.launch(channel='chrome', args=['--no-sandbox'])  # use installed Chrome if Playwright's own isn't downloaded
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
            user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
        async def route(r):
            u = r.request.url
            if u.startswith(base): return await r.continue_()
            if 'supabase.co' in u and '/rest/v1/' in u:
                return await r.fulfill(status=200, content_type='application/json', body=json.dumps(kv_route(u, r.request.method, r.request.post_data)))
            if 'supabase.co' in u: return await r.fulfill(status=200, content_type='application/json', body='{}')
            return await r.abort()  # nothing else leaves the machine
        await ctx.route('**/*', route)
        await ctx.add_init_script(f"localStorage.setItem('ds-auth',{json.dumps(json.dumps(SESS))});")
        await ctx.add_init_script("(()=>{const d=new Date(Date.now()-5*3600e3),p=n=>String(n).padStart(2,'0');localStorage.setItem('ds3:wotd',d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()))})()")  # word-of-the-day already seen
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('page error: ' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console: ' + m.text[:300]) if m.type == 'error' and not any(
            s in m.text for s in ('WebSocket', 'Failed to load resource', 'net::')) else None)
        await pg.goto(base + '/index.html', wait_until='domcontentloaded'); await pg.wait_for_timeout(7000)
        if errs: fails.append(('boot', ' / '.join(errs))); errs.clear()
        tabs = await pg.eval_on_selector_all('#bnav button[data-v]', 'e=>e.map(x=>x.dataset.v)')
        if not tabs: fails.append(('boot', 'no tabs in the bottom bar: the app did not start'))
        if set(tabs) & set(BODY): fails.append(('tabs', 'main app shows Body tabs: ' + ', '.join(set(tabs) & set(BODY))))
        for v in tabs + SUBS:
            await pg.evaluate(f"location.hash='#{v}'"); await pg.wait_for_timeout(1300)
            info = await pg.evaluate("""(()=>{const s=[...document.querySelectorAll('section[id^=v-]')].find(x=>getComputedStyle(x).display!=='none');
              return {id:s?s.id:'', text:s?s.innerText.trim().length:0, over:document.documentElement.scrollWidth>innerWidth+1}})()""")
            bad = []
            if errs: bad.append(' / '.join(errs)); errs.clear()
            if not info['id']: bad.append('no section shown')
            elif info['text'] < 20: bad.append('page is blank')
            if info['over']: bad.append('wider than the screen (sideways scroll)')
            print(f"  {'FAIL' if bad else 'ok  '} {v:18} {'; '.join(bad)}")
            if bad: fails.append((v, '; '.join(bad)))
        # core flows: each one must write its document, the same way a tap on the phone would
        dk = (datetime.datetime.now() - datetime.timedelta(hours=5)).date().isoformat()
        async def flow(name, steps, check):
            try:
                await steps()
                await pg.wait_for_timeout(1500)
                ok = check()
            except Exception as e:
                ok = False; errs.append(str(e)[:200])
            bad = [] if ok else ['did not save']
            if errs: bad.append(' / '.join(errs)); errs.clear()
            print(f"  {'FAIL' if bad else 'ok  '} flow: {name:12} {'; '.join(bad)}")
            if bad: fails.append(('flow ' + name, '; '.join(bad)))
        async def tidy():
            await pg.evaluate("location.hash='#today'"); await pg.wait_for_timeout(1000)
        await flow('rule tidy', tidy, lambda: [r['id'] for r in KV['today/dopa']['rules']] == ['r1'] and not any(h['id'] == 'dp-r0' and not h.get('arch') for h in KV['habits/list']['list'])
                   and any(h['id'] == 'dp-r1' for h in KV['habits/list']['list']) and any(h['id'] == 'h1' for h in KV['habits/list']['list']))
        async def tick_habit():
            await pg.evaluate("location.hash='#streaks'"); await pg.wait_for_timeout(1500); await pg.click('.hk-chk')
        await flow('habit', tick_habit, lambda: bool(((KV.get('habits/log') or {}).get('d') or {}).get(dk, {}).get('h1')))
        async def journal():
            await pg.evaluate("location.hash='#journal'"); await pg.wait_for_timeout(1500)
            await pg.evaluate("document.querySelector('#jTabs [data-jt=journal]').click()"); await pg.wait_for_timeout(800)
            await pg.fill('#jText', 'smoke test entry')
        await flow('journal', journal, lambda: 'smoke test' in str((KV.get('journal/e-' + dk) or {}).get('text', '')))
        async def mood():
            await pg.evaluate("location.hash='#journal'"); await pg.wait_for_timeout(600)
            await pg.evaluate("(()=>{const r=document.querySelector('#jMoodR');r.value='6.5';r.dispatchEvent(new Event('change',{bubbles:true}))})()")
        await flow('mood', mood, lambda: (KV.get('journal/e-' + dk) or {}).get('mood') == 6.5)
        async def food():
            await pg.evaluate("location.hash='#food'"); await pg.wait_for_timeout(2500)
            await pg.evaluate("(()=>{const b=document.querySelector('#foodSeg [data-fv=log]');b&&b.click()})()"); await pg.wait_for_timeout(800)
            await pg.click('[data-fadd]'); await pg.wait_for_timeout(800); await pg.click('#fQuick'); await pg.wait_for_timeout(500)
            await pg.fill('#qaK', '450'); await pg.click('#qaOk')
        await flow('food', food, lambda: any(e.get('qk') == 450 for m in ((KV.get('food/d-' + dk) or {}).get('m') or {}).values() for e in m))
        async def gym_set():
            await pg.evaluate("location.hash='#gym'"); await pg.wait_for_timeout(2500)
            await pg.fill('input[data-f=kg][data-at="0:0"]', '60'); await pg.fill('input[data-f=r][data-at="0:0"]', '8')
            await pg.click('[data-done="0:0"]')
        await flow('gym set', gym_set, lambda: ((KV.get('gym/active') or {}).get('ex') or [{}])[0].get('sets', [{}])[0].get('done') is True)
        async def month_goal():
            await pg.evaluate("location.hash='#week/month'"); await pg.wait_for_timeout(3000)
            # the first week of a month opens on last month's review; this flow is about the current one
            await pg.evaluate("(()=>{const b=document.querySelector('#wkMonth [data-rm=\"1\"]:not([disabled])');b&&b.click()})()"); await pg.wait_for_timeout(600)
            await pg.fill('#wkMonth [data-mgf] input', 'smoke goal'); await pg.press('#wkMonth [data-mgf] input', 'Enter')
            await pg.fill('#rQ1', 'smoke answer'); await pg.fill('#weekChange [data-mgf] input', 'smoke this month'); await pg.click('#weekChange [data-mgf] button')
            await pg.click('#weekChange [data-mgt]')
        mk = dk[:7]; pk = (datetime.date.fromisoformat(mk + '-01') - datetime.timedelta(days=1)).isoformat()[:7]
        await flow('month goals', month_goal, lambda: 'smoke goal' in str((KV.get('review/m-' + mk) or {}).get('mg')) and (KV.get('review/m-' + mk) or {}).get('q1') == 'smoke answer'
                   and ((KV.get('review/m-' + pk) or {}).get('mg') or [{}])[0].get('done') is True)
        if os.environ.get('SHOT'): await pg.screenshot(path=os.environ['SHOT'], full_page=True)
        async def focus_task():
            await pg.evaluate("location.hash='#tools'"); await pg.wait_for_timeout(1500)
            await pg.evaluate("(()=>{const b=document.querySelector('#toolSeg [data-t=focus]');b&&b.click()})()"); await pg.wait_for_timeout(800)
            await pg.fill('#fzCin', 'smoke task'); await pg.press('#fzCin', 'Enter')
        await flow('focus task', focus_task, lambda: any(x.get('t') == 'smoke task' for x in (KV.get('tools/focus') or {}).get('cl', [])))
        # the second home-screen app: same bundle, its own tab set, manifest and icon
        await pg.goto(base + '/body.html', wait_until='domcontentloaded'); await pg.wait_for_timeout(6000)
        if errs: fails.append(('body boot', ' / '.join(errs))); errs.clear()
        btabs = await pg.eval_on_selector_all('#bnav button[data-v]', 'e=>e.map(x=>x.dataset.v)')
        meta = await pg.evaluate("({m:document.querySelector('link[rel=manifest]').getAttribute('href'),h:location.hash,on:(document.querySelector('section.view.on')||{}).id})")
        bad = []
        if sorted(btabs) != sorted(BODY): bad.append('tabs are ' + ', '.join(btabs))
        if meta['m'] != 'body.webmanifest': bad.append('manifest is ' + str(meta['m']))
        if meta['on'] != 'v-gym': bad.append('opened on ' + str(meta['on']))
        print(f"  {'FAIL' if bad else 'ok  '} body app          {'; '.join(bad)}")
        if bad: fails.append(('body app', '; '.join(bad)))
        for v in btabs + ['today']:  # today: a link out of the tab set still opens
            await pg.evaluate(f"location.hash='#{v}'"); await pg.wait_for_timeout(1300)
            info = await pg.evaluate("({on:(document.querySelector('section.view.on')||{}).id,url:location.pathname,over:document.documentElement.scrollWidth>innerWidth+1})")
            bad = []
            if errs: bad.append(' / '.join(errs)); errs.clear()
            if info['on'] != 'v-' + v: bad.append('shows ' + str(info['on']))
            if not info['url'].endswith('/body.html'): bad.append('left body.html for ' + info['url'])
            if info['over']: bad.append('wider than the screen (sideways scroll)')
            print(f"  {'FAIL' if bad else 'ok  '} body {v:13} {'; '.join(bad)}")
            if bad: fails.append(('body ' + v, '; '.join(bad)))
        async def playlist():
            await pg.evaluate("location.hash='#alter'"); await pg.wait_for_timeout(1500)
            await pg.click('.ax-row[data-i="0"]'); await pg.wait_for_timeout(1500)
            if os.environ.get('SHOT'): await pg.screenshot(path=os.environ['SHOT'] + '.unset.png')
            await pg.click('#aeMus'); await pg.fill('#aeP', 'https://example.com/?list=PLbad'); await pg.click('#aeOk')
            if await pg.input_value('#aeP'): raise Exception('accepted a link that is not a playlist')
            await pg.fill('#aeP', 'https://music.youtube.com/playlist?list=PLsmoke_1-x&si=abc')
            if os.environ.get('SHOT'): await pg.wait_for_timeout(600); await pg.screenshot(path=os.environ['SHOT'] + '.edit.png')
            await pg.click('#aeOk'); await pg.wait_for_timeout(800)
            if os.environ.get('SHOT'): await pg.screenshot(path=os.environ['SHOT'] + '.set.png')
            h = await pg.get_attribute('#aeMus', 'href')
            if h != 'https://music.youtube.com/playlist?list=PLsmoke_1-x': raise Exception('playlist button opens ' + str(h))
        await flow('playlist', playlist, lambda: ((KV.get('alter/list') or {}).get('egos') or [{}])[0].get('mus') == 'PLsmoke_1-x')
        await b.close()
    return fails

def main():
    if '--no-build' not in sys.argv:
        env = dict(os.environ, PYTHONUTF8='1')
        r = subprocess.run([sys.executable, 'build.py'], cwd=SRC, env=env, capture_output=True, text=True)
        if r.returncode: print(r.stdout[-2000:], r.stderr[-2000:]); sys.exit('build failed')
        print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else 'built')
    site = stage_site(); srv, base = serve(site)
    try: fails = asyncio.run(run(base))
    finally: srv.shutdown(); shutil.rmtree(site, ignore_errors=True)
    if fails:
        print(f'\nSMOKE TEST FAILED ({len(fails)}):'); [print(f'  {v}: {m}') for v, m in fails]; sys.exit(1)
    print('\nsmoke test passed')

if __name__ == '__main__':
    main()
