"""Regression tests: one small case per bug that has been fixed, run against the built app with a fake kv and a clock the
test can move. Every case gets its own browser context and its own data, so they run side by side.

    python source/test/regress.py                # build, then every case
    python source/test/regress.py --no-build     # test the existing source/dist
    python source/test/regress.py --no-build timer journal   # only cases whose name contains one of these

Nothing here reaches the real account: every request that leaves the page is answered by FakeKV or refused.
Cases live in regress_cases.py. Add one with @case and use only DOM selectors: minifying renames every app global.
"""
import asyncio, datetime, json, os, shutil, subprocess, sys, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import SRC, SESS, stage_site, serve
from fakekv import FakeKV

UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
CASES = []
def case(f): CASES.append(f); return f
def utc(s): return datetime.datetime.fromisoformat(s).replace(tzinfo=datetime.timezone.utc)
def ms(s): return int(utc(s).timestamp() * 1000)

class Fail(Exception): pass
def need(ok, why):
    if not ok: raise Fail(why)

class Device:
    """One phone: its own storage, optionally offline or slow, sharing a FakeKV with other devices."""
    def __init__(self, env, kv, at=None, page='index.html', size=(390, 844), ls=None, vault=None):
        self.env, self.kv, self.at, self.page, self.size = env, kv, at, page, size
        self.ls = ls or {}; self.vault = vault if vault is not None else {}
        self.offline = False; self.cut = False; self.delay = 0.0; self.errs = []; self.ctx = self.pg = self.ws = None
    async def open(self, hash='today', wait=True):
        if not self.ctx: await self._ctx()
        self.pg = await self.ctx.new_page()
        self.pg.on('pageerror', lambda e: self.errs.append('page error: ' + str(e)[:300]))
        self.pg.on('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
        await self.pg.goto(f'{self.env.base}/{self.page}#{hash}', wait_until='domcontentloaded')
        if wait: await self.ready()
        return self
    async def _ctx(self):
        self.ctx = await self.env.browser.new_context(viewport={'width': self.size[0], 'height': self.size[1]}, is_mobile=self.size[0] < 700, has_touch=self.size[0] < 700,
            user_agent=UA, timezone_id='Europe/London', locale='en-GB', service_workers='block')
        async def route(r):
            q = r.request; u = q.url
            if u.startswith(self.env.base): return await r.continue_()
            try:
                if self.offline: return await r.abort()
                if self.delay: await asyncio.sleep(self.delay)
                if self.offline: return await r.abort()
                if 'supabase.co' in u and '/rest/v1/kv' in u:
                    p = urllib.parse.unquote(u.split('path=eq.')[-1].split('&')[0]) if 'path=eq.' in u else ''
                    if self.kv.fail(q.method, p): return await r.fulfill(status=500, content_type='application/json', body='{"message":"no"}')
                    st, out = self.kv.handle(q.method, u, q.post_data, await q.all_headers())
                    return await r.fulfill(status=st, content_type='application/json', body=json.dumps(out))
                if 'supabase.co' in u and '/storage/v1/' in u: return await self._vault(r, q, u)
                if 'supabase.co' in u: return await r.fulfill(status=200, content_type='application/json', body='{}')
                if 'youtube.com/embed/' in u: return await r.fulfill(status=200, content_type='text/html', body='<!doctype html>')  # a blocked frame has no storage and would throw
                return await r.abort()
            except Exception as e:
                if 'closed' not in str(e).lower(): self.errs.append('route: ' + str(e)[:200])
        await self.ctx.route('**/*', route)
        await self.ctx.route_web_socket('**/realtime/**', self._socket)
        if self.at: await self.ctx.clock.install(time=utc(self.at))
        first = {'ds-auth': json.dumps(SESS), **{'ds3:' + k: json.dumps(v) for k, v in self.ls.items()}}
        await self.ctx.add_init_script("""(()=>{if(!localStorage.getItem('ds-test')){localStorage.setItem('ds-test','1');for(const [k,v] of Object.entries(%s))localStorage.setItem(k,v)}
          sessionStorage.setItem('ds-quickboot','1');
          /* no graphics card here: drawing the boot picture in software would take longer than everything these cases time (smoke.py draws it) */
          const gc=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return /webgl/.test(t)?null:gc.call(this,t,...a)};
          const d=new Date(Date.now()-5*36e5),p=n=>String(n).padStart(2,'0');localStorage.setItem('ds3:wotd',d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()));
          let hid=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>hid});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>hid?'hidden':'visible'});
          window.__vis=h=>{hid=h;document.dispatchEvent(new Event('visibilitychange'))}})()""" % json.dumps(first))
    async def _vault(self, r, q, u):
        path = urllib.parse.unquote(urllib.parse.urlparse(u).path)
        if '/object/vault/' in path and q.method in ('POST', 'PUT'):
            k = path.split('/object/vault/')[1]; body = q.post_data_buffer or b''; ct = (await q.all_headers()).get('content-type', '')
            if 'boundary=' in ct:  # a form: keep only the file part
                parts = [x for x in body.split(b'--' + ct.split('boundary=')[1].encode()) if b'\r\n\r\n' in x and b'name="cacheControl"' not in x]
                body = parts[-1].split(b'\r\n\r\n', 1)[1][:-2]
            self.vault[k] = body[:-1] if self.cut else body
            return await r.fulfill(status=200, content_type='application/json', body=json.dumps({'Key': 'vault/' + k, 'Id': 'x'}))
        if '/object/sign/vault' in path and q.method == 'POST':
            b = json.loads(q.post_data or '{}')
            if 'paths' in b: return await r.fulfill(status=200, content_type='application/json', body=json.dumps([{'path': p, 'signedURL': f'/object/signed/{p}?token=t' if p in self.vault else None, 'error': None if p in self.vault else 'missing'} for p in b['paths']]))
            k = path.split('/object/sign/vault/')[1]
            return await r.fulfill(status=200 if k in self.vault else 400, content_type='application/json', body=json.dumps({'signedURL': f'/object/signed/{k}?token=t'} if k in self.vault else {'message': 'missing'}))
        if q.method == 'GET' and ('/object/' in path):
            k = path.split('/object/')[1]
            for pre in ('signed/', 'authenticated/vault/', 'vault/'):
                if k.startswith(pre): k = k[len(pre):]
            return await r.fulfill(status=200 if k in self.vault else 404, content_type='image/jpeg', body=self.vault.get(k, b''))
        if q.method == 'DELETE':
            for k in json.loads(q.post_data or '{}').get('prefixes', []): self.vault.pop(k, None)
        return await r.fulfill(status=200, content_type='application/json', body='[]')
    def _socket(self, ws):
        """Just enough realtime for the app to see SUBSCRIBED; tests can drop the line with ws.close()."""
        self.ws = ws
        def msg(m):
            try: d = json.loads(m)
            except Exception: return
            arr = isinstance(d, list); jr, ref, topic, ev = d[:4] if arr else (d.get('join_ref'), d.get('ref'), d.get('topic'), d.get('event'))
            pay = d[4] if arr else d.get('payload', {})
            say = lambda e, p, rf=None: ws.send(json.dumps([jr, rf, topic, e, p] if arr else {'join_ref': jr, 'ref': rf, 'topic': topic, 'event': e, 'payload': p}))
            if ev == 'phx_join':
                ch = (pay.get('config') or {}).get('postgres_changes', [])
                say('phx_reply', {'status': 'ok', 'response': {'postgres_changes': [{**c, 'id': i + 1} for i, c in enumerate(ch)]}}, ref)
                say('system', {'status': 'ok', 'message': 'Subscribed to PostgreSQL', 'extension': 'postgres_changes', 'channel': topic})
            elif ev in ('heartbeat', 'phx_leave', 'access_token'): say('phx_reply', {'status': 'ok', 'response': {}}, ref)
        ws.on_message(msg)
    async def ready(self, ms_=20000):  # the boot screen is only removed once everything has loaded
        await self.pg.wait_for_function("!document.getElementById('bootfx')", timeout=ms_)
        await self.pg.wait_for_function("document.getElementById('syncTxt')&&/synced|offline|not saving|failed|live updates/.test(document.getElementById('syncTxt').textContent)&&document.querySelector('section.view.on')", timeout=ms_)
        await self.wait(400)
    async def wait(self, n): await asyncio.sleep(n / 1000)
    async def ev(self, js, arg=None): return await self.pg.evaluate(js, arg)
    async def go(self, h, n=900): await self.ev("h=>{location.hash='#'+h}", h); await self.wait(n)
    async def tap(self, sel): await self.pg.wait_for_selector(sel, state='attached', timeout=8000); await self.ev("s=>document.querySelector(s).click()", sel)
    async def type(self, sel, v):
        await self.pg.wait_for_selector(sel, state='attached', timeout=8000)
        await self.ev("([s,v])=>{const e=document.querySelector(s);e.focus();if(e.isContentEditable)e.innerHTML=v;else e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", [sel, v])
    async def text(self, sel): return await self.ev("s=>{const e=document.querySelector(s);return e?e.textContent.replace(/\\s+/g,' '):''}", sel)
    async def until(self, js, why, ms_=8000):
        try: await self.pg.wait_for_function(js, timeout=ms_)
        except Exception: raise Fail(why)
    async def saved(self, f, why, ms_=6000):
        end = time.monotonic() + ms_ / 1000
        while time.monotonic() < end:
            try:
                if f(): return
            except (KeyError, TypeError, IndexError, AttributeError): pass
            await asyncio.sleep(.05)
        raise Fail(why)
    async def hide(self): await self.ev('window.__vis(true)')
    async def show(self, n=1500): await self.ev('window.__vis(false)'); await self.wait(n)
    async def clock(self, at):
        """Jump to a new time, firing each due timer once, the way a phone wakes up."""
        left = max(0, ms(at) - await self.ev('Date.now()')); step = 20 * 864 * 10 ** 5  # over 24.8 days in one go overflows Playwright's 32-bit timer
        while left > step: await self.ctx.clock.fast_forward(step); left -= step
        await self.ctx.clock.fast_forward(left)
    async def shut(self): await self.pg.close(run_before_unload=False)
    async def shot(self, name):
        if os.environ.get('SHOT'): await self.pg.screenshot(path=os.path.join(os.environ['SHOT'], name + '.png'), full_page=True)

class Env:
    def __init__(self, browser, base): self.browser, self.base, self.devs = browser, base, []
    def dev(self, kv, *a, **k): d = Device(self, kv, *a, **k); self.devs.append(d); return d

def plan():
    """A small day plan: two blocks on weekdays, two on weekends, and the weekly targets."""
    W = [['Weekday'], [], [], ['08:00 – 12:00 · Morning'], ['08:15', 'Read', 'Habit'], ['08:30', 'Stretch', 'Habit'], ['12:00 – 23:00 · Evening'], ['18:00', 'Gym', 'Training'], ['21:00', 'Tidy', 'Habit'],
         ['DAILY TARGETS – review Sundays 19:00'], ['', 'Call home', 'Habit', None, None, None, '3x']]
    E = [['Weekend'], [], [], ['09:00 – 13:00 · Slow start'], ['09:15', 'Read', 'Habit'], ['13:00 – 23:00 · Free'], ['15:00', 'Long walk', 'Habit']]
    X = [['Expense']]*4 + [['FOOD', 'Budgeted:'], ['Shop', '', 'Monthly', '', '', '', 200, 200, 2400, 'Yes']]
    S = {'sheet/meta': {'at': '2026-01-01T00:00:00Z'}, 'today/mig-journal': {'at': 'x'}}
    for slug, rows in (('weekday', W), ('weekend', E), ('expenses', X), ('summary', [['Hours worked per month', 160], ['Take-home pay', 2000]]), ('stack', [['Stack']])): S['sheet/s-' + slug] = {'rows': rows}
    return S
def seed(**extra):
    S = plan(); S.update({k.replace('__', '/'): v for k, v in extra.items()}); return S


async def run(base, only):
    from playwright.async_api import async_playwright
    todo = [c for c in CASES if not only or any(o in c.__name__ for o in only)]
    bad = []; sem = asyncio.Semaphore(int(os.environ.get('JOBS', '4')))
    async with async_playwright() as p:
        try: b = await p.chromium.launch(args=['--no-sandbox'])
        except Exception: b = await p.chromium.launch(channel='chrome', args=['--no-sandbox'])
        async def one(c):
            async with sem:
                env = Env(b, base); t = time.monotonic(); why = ''
                try: await asyncio.wait_for(c(env), 60)
                except Fail as e: why = str(e)
                except Exception as e: why = type(e).__name__ + ': ' + str(e).split('\n')[0][:220]
                errs = [e for d in env.devs for e in d.errs]
                if errs: why = (why + ' / ' if why else '') + ' / '.join(errs[:3])
                for d in env.devs:
                    if d.ctx:
                        try: await d.ctx.close()
                        except Exception: pass
                print(f"  {'FAIL' if why else 'ok  '} {c.__name__:28} {time.monotonic() - t:4.1f}s  {why}", flush=True)
                if why: bad.append((c.__name__, why))
        await asyncio.gather(*[one(c) for c in todo]); await b.close()
    return len(todo), bad

def main():
    sys.modules['regress'] = sys.modules['__main__']  # the cases import their helpers from here
    import regress_cases  # noqa: F401
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--no-build' not in sys.argv:
        r = subprocess.run([sys.executable, 'build.py'], cwd=SRC, env=dict(os.environ, PYTHONUTF8='1'), capture_output=True, text=True)
        if r.returncode: print(r.stdout[-2000:], r.stderr[-2000:]); sys.exit('build failed')
    site = stage_site(); srv, base = serve(site)
    try: n, bad = asyncio.run(run(base, only))
    finally: srv.shutdown(); shutil.rmtree(site, ignore_errors=True)
    if bad: print(f'\nREGRESSION TESTS FAILED ({len(bad)} of {n})'); sys.exit(1)
    print(f'\nregression tests passed ({n})')

if __name__ == '__main__':
    main()
