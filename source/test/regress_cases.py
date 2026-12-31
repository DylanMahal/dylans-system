"""The cases for regress.py, in the order the bugs were fixed. Data is generic on purpose: this repo is public."""
import asyncio, json
from regress import case, need, seed, FakeKV, Fail, ms

DAY0 = '2026-11-18'                      # a Wednesday
def sess(n, day='2026-11-10'): return [{'d': day, 'at': f'{day}T{8 + i // 6:02d}:{i % 6}0:00.000Z', 'min': 25, 'task': '', 'tasks': []} for i in range(n)]

# ---------------------------------------------------------------- focus timer
async def _timer(env, delay):
    kv = FakeKV(seed(**{'tools/focus': {'sessions': sess(20), 'pomo': False, 'brk': 10, 'task': ''}, f'days/d-{DAY0}': {'ticks': {'wd|08:15|Read': 1}, 'water': 3, 'msg': {}, 'dw': 40}}))
    d = env.dev(kv, at=f'{DAY0}T14:00:00', ls={'timer': {'len': 25, 'end': ms(f'{DAY0}T13:50:00'), 'left': 1500, 'phase': 'focus'}}); d.delay = delay
    await d.open(); await d.wait(1500 + delay * 3000)
    f = kv.get('tools/focus'); day = kv.get(f'days/d-{DAY0}')
    need(len(f['sessions']) == 21, f"20 sessions became {len(f['sessions'])}")
    need(day['ticks'].get('wd|08:15|Read') and day.get('water') == 3, 'the day lost its ticks')
    need(day.get('dw') == 65, f"minutes counted wrong: {day.get('dw')} (wanted 65)")
@case
async def timer_ends_closed_fast(env): await _timer(env, .05)
@case
async def timer_ends_closed_slow(env): await _timer(env, .35)
@case
async def timer_ends_closed_slowest(env): await _timer(env, .8)
@case
async def timer_logs_to_its_own_day(env):
    """Finished last night with the app closed: the minutes belong to last night."""
    kv = FakeKV(seed(**{'tools/focus': {'sessions': sess(3), 'pomo': False, 'brk': 10}, f'days/d-{DAY0}': {'ticks': {'wd|21:00|Tidy': 1}, 'water': 1, 'msg': {}, 'dw': 10}}))
    d = await env.dev(kv, at='2026-11-19T09:00:00', ls={'timer': {'len': 25, 'end': ms(f'{DAY0}T22:00:00'), 'left': 1500, 'phase': 'focus'}}).open(); await d.wait(1500)
    f = kv.get('tools/focus')['sessions']; y = kv.get(f'days/d-{DAY0}')
    need(len(f) == 4 and f[0]['d'] == DAY0, f"logged to {f[0]['d']}, {len(f)} sessions")
    need(y['dw'] == 35 and y['ticks'].get('wd|21:00|Tidy'), f'last night is {y}')
    need(not (kv.get('days/d-2026-11-19') or {}).get('dw'), 'also counted today')

# ---------------------------------------------------------------- the day and the week turning over
@case
async def new_week_after_sleep(env):
    """Left open on Sunday 3 January, picked up on Monday: this is a new week in a new year."""
    old = {'rev': {'worked': 'old words', 'at': 'x'}, 'tc': {'wx:11': 2}}
    kv = FakeKV(seed(**{'weeks/w-2026-W53': old, 'days/d-2027-01-03': {'ticks': {'we|09:15|Read': 1}, 'water': 2, 'msg': {}, 'dw': 0}, 'food/profile': {'sex': 'm', 'age': 30, 'hcm': 180, 'kg': 80, 'act': 1.4, 'rate': 0}}))
    d = await env.dev(kv, at='2027-01-03T22:00:00').open('food'); await d.wait(600); await d.go('journal'); await d.go('week', 2500)
    before = json.dumps(kv.get('weeks/w-2026-W53').get('rev'))
    await d.hide(); await d.clock('2027-01-04T08:00:00'); await d.show(2500)
    need('2027-W01' in await d.text('#wkReview'), 'the review still shows last week')
    await d.type('#wkReview [data-wrf=worked]', 'new words')
    await d.saved(lambda: kv.get('weeks/w-2027-W01')['rev']['worked'] == 'new words', 'Monday\'s words did not land in 2027-W01')
    need(json.dumps(kv.get('weeks/w-2026-W53').get('rev')) == before and kv.get('weeks/w-2026-W53')['tc'] == {'wx:11': 2}, 'last week was changed')
    need(not kv.get('weeks/w-2027-W01').get('tc'), 'last week\'s counts were copied into the new week')
    await d.go('today', 1200); await d.tap('#v-today .it .box')
    await d.saved(lambda: kv.get('days/d-2027-01-04')['ticks'], 'the tick did not land on Monday')
    need(list(kv.get('days/d-2027-01-03')['ticks']) == ['we|09:15|Read'] and list(kv.get('days/d-2027-01-04')['ticks']) == ['wd|08:15|Read'], 'ticks mixed between the days')
    await d.go('journal', 1200); await d.type('#jText', 'monday entry')
    await d.saved(lambda: kv.get('journal/e-2027-01-04')['text'] == 'monday entry', 'journal still on Sunday')
    await d.go('food', 1200); await d.tap('[data-fadd]'); await d.wait(500); await d.tap('#fQuick'); await d.wait(300); await d.type('#qaK', '450'); await d.tap('#qaOk')
    await d.saved(lambda: kv.get('food/d-2027-01-04')['m'], 'food went on the wrong day')
    need(not kv.get('food/d-2027-01-03'), 'food was also put on Sunday')
@case
async def pending_words_stay_in_old_week(env):
    """Words typed a moment before 5am still belong to the week they were typed in."""
    kv = FakeKV(seed(**{'weeks/w-2026-W53': {'rev': {'worked': 'a', 'at': 'x'}}, 'journal/e-2027-01-03': {'date': '2027-01-03', 'text': 'sun', 'mood': None, 'tags': []}}))
    d = await env.dev(kv, at='2027-01-04T04:50:00').open('journal'); await d.go('week', 2500)
    await d.type('#wkReview [data-wrf=worked]', 'a and more'); await d.ev('document.activeElement.blur()'); await d.hide(); await d.clock('2027-01-04T08:00:00'); await d.show(2500)
    need(kv.get('weeks/w-2026-W53')['rev']['worked'] == 'a and more', 'the last words were lost')
    need('a and more' not in json.dumps(kv.get('weeks/w-2027-W01') or {}), 'last week\'s words were copied into the new week')
@case
async def new_day_without_a_plan(env):
    """The day has to turn over even when no plan is loaded."""
    kv = FakeKV({'days/d-2026-12-31': {'ticks': {}, 'water': 4, 'msg': {}, 'dw': 50}})
    d = await env.dev(kv, at='2026-12-31T23:00:00').open('tools'); need('50m today' in await d.text('#tcFocus'), 'seed: ' + await d.ev("document.getElementById('tcFocus').textContent+'|'+location.hash"))
    await d.hide(); await d.clock('2027-01-01T09:00:00'); await d.show(2500)
    need('0h 00m today' in await d.text('#tcFocus'), 'still showing yesterday: ' + await d.text('#tcFocus'))
    need('1 jan' in (await d.text('#toolsSub')).lower(), 'date is ' + await d.text('#toolsSub'))
@case
async def new_day_while_open(env):
    """The app is on screen as 5am passes."""
    kv = FakeKV(seed(**{'days/d-2027-01-03': {'ticks': {'we|09:15|Read': 1}, 'water': 0, 'msg': {}, 'dw': 0}}))
    d = await env.dev(kv, at='2027-01-04T04:58:00').open(); await d.clock('2027-01-04T05:00:30'); await d.wait(2500)
    need('Weekday' in await d.text('#dateline'), 'still on the weekend plan')
    need(not await d.ev("!!document.querySelector('#v-today .it[aria-checked=true]')"), 'yesterday\'s ticks are still showing')

# ---------------------------------------------------------------- the plan picked for today
@case
async def plan_choice_is_kept(env):
    kv = FakeKV(seed(**{'habits/list': {'list': [], 'open': ['habits']}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.tap('#pWe')
    await d.saved(lambda: kv.get(f'days/d-{DAY0}')['plan'] == 'weekend', 'the choice was not saved'); await d.shut()
    await d.open(); need(await d.ev("document.getElementById('pWe').getAttribute('aria-pressed')") == 'true', 'the plan went back to weekday')
    need('Long walk' in await d.ev("document.getElementById('blocks').textContent"), 'weekday items are listed')
    await d.go('streaks', 1500); due = await d.ev("[...document.querySelectorAll('#habBody .hk:not(.off)')].map(e=>e.dataset.h)")
    need('tl:long walk' in due and 'tl:stretch' not in due, f'streaks ignore the chosen plan: {due}')
    await d.go('today'); await d.tap('#pWd'); await d.saved(lambda: kv.get(f'days/d-{DAY0}')['plan'] == 'weekday', 'could not switch back')

# ---------------------------------------------------------------- monthly review
@case
async def month_review_in_january(env):
    kv = FakeKV(seed(**{'review/m-2026-12': {'q1': 'half written', 'q2': '', 'change': ''}, 'review/m-2026-11': {'q1': 'nov', 'done': True, 'change': 'earlier nights'}}))
    d = await env.dev(kv, at='2027-01-01T10:00:00').open('week'); await d.until("document.querySelector('#rQ1')", 'no review')
    need('December' in await d.text('#wkMonth'), 'on 1 January it does not open December')
    need(await d.ev("document.querySelector('#rQ1').value") == 'half written', 'December\'s words are not there')
    need('27 Dec' in await d.text('#wkMonth'), 'the review date is not December\'s: ' + (await d.text('#wkMonth'))[:60])
    await d.type('#rQ2', 'more words'); await d.tap('#wkMonth [data-rm="1"]'); await d.wait(700)
    need('January' in await d.text('#wkMonth') and await d.ev("document.querySelector('#rQ1').value") == '', 'next month did not open empty')
    await d.saved(lambda: kv.get('review/m-2026-12')['q2'] == 'more words', 'words typed just before switching were lost')
    need(not (kv.get('review/m-2027-01') or {}).get('q2'), 'words went into January')
    need(await d.ev("document.querySelector('#wkMonth [data-rm=\"1\"]').disabled"), 'can go past this month')
    await d.tap('#wkMonth [data-rm="-1"]'); await d.wait(500); await d.tap('#wkMonth [data-rm="-1"]'); await d.wait(700)
    need('November' in await d.text('#wkMonth') and await d.ev("document.querySelector('#rQ1').value") == 'nov', 'could not go back to November')
    await d.tap('#wkMonth [data-rm="1"]'); await d.wait(700); await d.tap('#rDone')
    await d.saved(lambda: kv.get('review/m-2026-12').get('done') is True, 'finishing did not save to December')
    need(not (kv.get('review/m-2027-01') or {}).get('done'), 'January was marked done')
@case
async def month_review_over_new_year(env):
    kv = FakeKV(seed(**{'review/m-2026-11': {'done': True}}))
    d = await env.dev(kv, at='2026-12-31T22:00:00').open('week'); await d.until("document.querySelector('#rQ1')", 'no review')
    need('December' in await d.text('#wkMonth'), 'not on December'); await d.type('#rQ1', 'year end words')
    await d.hide(); await d.clock('2027-01-01T09:00:00'); await d.show(2500)
    await d.saved(lambda: kv.get('review/m-2026-12')['q1'] == 'year end words', 'the words were lost')
    need('December' in await d.text('#wkMonth'), 'moved off December while it is half written')
    need('year end' not in json.dumps(kv.get('review/m-2027-01') or {}), 'December\'s words were put in January')
@case
async def month_review_mid_month(env):
    kv = FakeKV(seed()); d = await env.dev(kv, at='2027-01-12T10:00:00').open('week'); await d.until("document.querySelector('#rQ1')", 'no review')
    need('January' in await d.text('#wkMonth'), 'after the first week it should show this month')

# ---------------------------------------------------------------- notes
def note(i, t): return {'id': i, 'html': f'<h2>{t}</h2>', 'folder': 'notes', 'pin': False, 'created': '2026-11-01T10:00:00Z', 'upd': '2026-11-01T10:00:00Z'}
@case
async def note_switch_keeps_words(env):
    kv = FakeKV(seed(**{'notes/n-a': note('a', 'first'), 'notes/n-b': note('b', 'second')}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'notes'}).open('journal'); await d.tap('[data-n=a]'); await d.wait(200)
    await d.type('#nEd', '<h2>first</h2><div>last words</div>'); await d.tap('[data-n=b]')
    await d.saved(lambda: 'last words' in kv.get('notes/n-a')['html'], 'opening another note lost the last words', 2500)
    await d.wait(200); await d.type('#nEd', '<h2>second</h2><div>more</div>'); await d.tap('#nNew')
    await d.saved(lambda: 'more' in kv.get('notes/n-b')['html'], 'a new note lost the last words', 2500)
    need('last words' not in kv.get('notes/n-b')['html'], 'notes got mixed up')
@case
async def note_kept_when_app_goes_away(env):
    kv = FakeKV(seed(**{'notes/n-a': note('a', 'first')}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'notes'}).open('journal'); await d.tap('[data-n=a]'); await d.wait(200)
    await d.type('#nEd', '<h2>first</h2><div>gone?</div>'); await d.hide(); await d.wait(300); await d.shut(); d2 = await d.open('journal')
    await d2.saved(lambda: 'gone?' in kv.get('notes/n-a')['html'], 'the last words were lost when the app was swiped away')

# ---------------------------------------------------------------- journal
def entry(day, t): return {'date': day, 'text': t, 'mood': None, 'energy': None, 'tags': [], 'updatedAt': day + 'T20:00:00Z'}
@case
async def journal_delete_stays_deleted(env):
    kv = FakeKV(seed(**{'journal/e-2026-11-17': entry('2026-11-17', 'old text'), f'journal/e-{DAY0}': entry(DAY0, 'today text')}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'journal'}).open('journal'); await d.type('#jText', 'today text x')
    await d.tap('#jDel'); await d.tap('#jDel'); await d.wait(300); await d.tap('[data-jd="2026-11-17"]'); await d.wait(1500)
    need(kv.get(f'journal/e-{DAY0}') is None, 'the deleted entry came back')
    need(kv.get('journal/e-2026-11-17')['text'] == 'old text', 'another day was changed')
@case
async def journal_kept_when_app_goes_away(env):
    kv = FakeKV(seed()); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'journal'}).open('journal'); await d.type('#jText', 'typed then closed')
    await d.hide(); await d.shut(); await d.open('today')
    await d.saved(lambda: kv.get(f'journal/e-{DAY0}')['text'] == 'typed then closed', 'the last words were lost')
@case
async def journal_no_empty_entries(env):
    kv = FakeKV(seed()); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'journal'}).open('journal')
    await d.type('#jText', 'a'); await d.type('#jText', ''); await d.tap('#jPrev'); await d.wait(1500)
    need(kv.get(f'journal/e-{DAY0}') is None, 'an empty entry was saved')

# ---------------------------------------------------------------- item tracker, sleep, report wording
@case
async def tracker_has_no_calculator(env):
    it = {'id': 'x1', 'name': 'Item A', 'dose': 250, 'unit': 'mcg', 'route': 'oral', 'times': ['08:00'], 'active': True, 'color': '#05d9e8', 'rotate': False, 'sites': [],
          'sched': {'type': 'daily'}, 'inv': {'v': 5, 'w': 2, 's': 100, 'remainMg': 4, 'stock': 1}}
    lex = {'px': {'f': {'v': 'v', 'w': 'w', 's': 's', 'h': 'h'}, 'routes': ['oral']}}
    kv = FakeKV(seed(**{'tools/protocols': {'list': [it]}, 'tools/protolog': {'logs': []}, 'sys/lex': lex}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'sys/lex': lex, 'stackv': 'protocols'}).open('stack'); await d.wait(800)
    t = await d.ev("document.getElementById('t-protocols').textContent"); need('Item A' in t, 'seed not shown: ' + t[:80])
    need(not await d.ev("!!document.getElementById('prCalc')"), 'the calculator is still there'); need(' units' not in t, 'a units line is still shown')
    await d.ev("document.querySelector('#t-protocols [data-cid]').click()"); await d.wait(600)
    s = await d.ev("document.getElementById('sheetBody').textContent"); need(' units' not in s and 'mg/ml' not in s, 'the item sheet still shows an amount to draw')
    await d.shot('tracker')
@case
async def sleep_settings_open(env):
    kv = FakeKV(seed(**{'sleep/settings': {'miss': 'scan'}, 'sleep/w-2026-11-17': {'start': '2026-11-16T23:00:00Z', 'end': '2026-11-17T07:00:00Z', 'asleep': 450, 'deep': 60, 'rem': 90, 'core': 300, 'awake': 20, 'segs': []}}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', page='body.html').open('sleep'); await d.wait(800); await d.tap('#sleepSet'); await d.wait(500)
    need('Apple Watch sync' in await d.ev("document.getElementById('sleepBody').textContent"), 'settings did not open'); await d.shot('sleep')
    await d.ev("document.getElementById('slReg').click()"); await d.wait(400)
    await d.type('#srC', '12345'); await d.tap('#srOk'); await d.wait(900)
    need((kv.get('sleep/settings') or {}).get('code') == '12345', 'the barcode was not saved')
@case
async def report_says_ten(env):
    kv = FakeKV(seed(**{'meds/list': {'meds': [{'id': 'm1', 'name': 'Item B', 'unit': 'mg', 'dose': 10, 'kind': 'titrate', 'active': True, 'peak': 2}]}, 'meds/log-2026-11': {'doses': [{'med': 'm1', 'dose': 10, 'day': '2026-11-17', 'at': '2026-11-17T08:00:00Z'}], 'checks': [{'id': 'k1', 'med': 'm1', 'dose': 10, 'focus': 7, 'mood': 6, 's': 10, 'day': '2026-11-17', 'at': '2026-11-17T11:00:00Z'}]}}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'stackv': 'meds'}).open('stack'); await d.wait(900)
    if await d.ev("!!document.querySelector('[data-medv=report]')"): await d.tap('[data-medv=report]'); await d.wait(600)
    t = await d.ev("document.getElementById('stackPaneM').textContent"); need('1 (low) to 10 (high)' in t, 'wording: ' + t[-200:])

# ---------------------------------------------------------------- two devices, no signal, deletes
def task(i, **k): return {'id': i, 't': 'task ' + i, 'p': '', 'pr': 0, 'done': False, 'at': 1, **k}
def ids(kv): return sorted(t['id'] for t in kv.get('tasks/all')['list'])
def tasks(*a): return {'list': list(a), 'projects': []}
async def add_task(d, text): await d.ev("document.getElementById('tAdd').value=''"); await d.type('#tAdd', text); await d.pg.press('#tAdd', 'Enter')
def names(kv): return sorted(t['t'] for t in kv.get('tasks/all')['list'])
@case
async def two_devices_keep_both(env):
    """One adds while the other is asleep; the other then adds without ever hearing about it."""
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a'))})); A = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'tasks'}).open('journal')
    B = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'tasks'}).open('journal')
    await B.hide(); await add_task(A, 'from A'); await A.saved(lambda: 'from A' in names(kv), 'A did not save')
    await add_task(B, 'from B'); await B.saved(lambda: names(kv) == ['from A', 'from B', 'task a'], f'one device replaced the other: {names(kv)}')
    await B.until("document.body.textContent.includes('from A')", 'B never showed the other one')
@case
async def catches_up_after_sleep(env):
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a'))})); B = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'tasks'}).open('journal'); await B.wait(1500)
    await B.hide(); kv.put('tasks/all', tasks(task('a'), task('new')), f'{DAY0}T10:30:00+00:00'); await B.clock(f'{DAY0}T11:00:00'); await B.show(100)
    await B.until("document.getElementById('v-journal').textContent.includes('task new')", 'it did not catch up on waking')
@case
async def focus_kept_across_devices(env):
    """tools/focus had no live updates: a stale copy wiped the other device's sessions."""
    s = lambda n: {'d': '2026-11-17', 'at': f'2026-11-17T{n:02d}:00:00.000Z', 'min': 25, 'task': '', 'tasks': []}
    kv = FakeKV(seed(**{'tools/focus': {'sessions': [s(9)], 'pomo': False, 'brk': 10}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open('tools'); await d.wait(800)
    kv.put('tools/focus', {'sessions': [s(12), s(11), s(9)], 'pomo': False, 'brk': 10}, f'{DAY0}T10:00:01+00:00')
    await d.ev("(e=>{e.checked=true;e.onchange({target:e})})(document.getElementById('fPomo'))")
    await d.saved(lambda: kv.get('tools/focus')['pomo'] is True, 'the switch was not saved'); need(len(kv.get('tools/focus')['sessions']) == 3, 'sessions from the other device were lost')
@case
async def offline_edit_survives_reopen(env):
    """Edit with no signal, close, and meanwhile the other device edits too: both are there after reopening."""
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a'), task('b'))})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'tasks'}).open('journal')
    d.offline = True; await add_task(d, 'no signal'); await d.wait(900); await d.shut(); kv.put('tasks/all', tasks(task('b'), task('c')), f'{DAY0}T10:20:00+00:00')
    d.offline = False; await d.open('journal'); await d.saved(lambda: names(kv) == ['no signal', 'task b', 'task c'], f'after reopening: {names(kv)}')
    await d.until("document.getElementById('v-journal').textContent.includes('no signal')", 'the edit vanished from the screen')
@case
async def note_kept_when_closed_at_once(env):
    kv = FakeKV(seed(**{'notes/n-a': note('a', 'first')}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'notes'}).open('journal'); await d.tap('[data-n=a]'); await d.wait(200)
    d.offline = True; await d.type('#nEd', '<h2>first</h2><div>gone?</div>'); await d.hide(); await d.shut(); d.offline = False; await d.open('journal')
    await d.saved(lambda: 'gone?' in kv.get('notes/n-a')['html'], 'the last words were dropped on reopening')
@case
async def slow_answer_keeps_newer_edit(env):
    """An edit made while a fetch is on its way must not be replaced by what the fetch brings."""
    kv = FakeKV(seed(**{f'days/d-{DAY0}': {'ticks': {}, 'water': 0, 'msg': {}, 'dw': 10}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(800)
    d.offline = True; await d.tap('#pWe'); await d.wait(700); d.offline = False; d.delay = 0.6; await d.hide(); await d.clock(f'{DAY0}T10:05:00'); await d.show(2500)
    await d.saved(lambda: kv.get(f'days/d-{DAY0}').get('plan') == 'weekend', 'the edit made without signal was replaced'); need(kv.get(f'days/d-{DAY0}')['dw'] == 10, 'the rest of the day changed')
@case
async def deleted_stays_deleted(env):
    """Delete on one device, reopen the other, which still holds a copy."""
    kv = FakeKV(seed(**{'notes/n-a': note('a', 'first'), 'notes/n-b': note('b', 'second')})); o = dict(at=f'{DAY0}T10:00:00', ls={'jtab': 'notes'})
    B = await env.dev(kv, **o).open('journal'); await B.wait(1000); await B.shut()
    A = await env.dev(kv, **o).open('journal'); await A.tap('[data-n=a]'); await A.wait(200); await A.tap('#nDel'); await A.tap('#nDel'); await A.saved(lambda: kv.get('notes/n-a') is None, 'it was not deleted')
    await B.open('journal'); await B.wait(3000); need(kv.get('notes/n-a') is None, 'the other device put it back'); need(kv.get('notes/n-b'), 'the wrong one went')
    need(not await B.ev("!!document.querySelector('[data-n=a]')"), 'the other device still shows it')
@case
async def offline_delete_is_remembered(env):
    kv = FakeKV(seed(**{'notes/n-a': note('a', 'first'), 'notes/n-b': note('b', 'second')}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'notes'}).open('journal'); await d.tap('[data-n=a]'); await d.wait(200)
    d.offline = True; await d.tap('#nDel'); await d.tap('#nDel'); await d.wait(400); await d.shut(); need(kv.get('notes/n-a'), 'seed')
    d.offline = False; await d.open('journal'); await d.saved(lambda: kv.get('notes/n-a') is None, 'the delete was forgotten'); need(kv.get('notes/n-b'), 'the wrong one went')
@case
async def edit_after_delete_wins(env):
    kv = FakeKV(seed(**{'notes/n-a': note('a', 'first')}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'notes'}).open('journal'); await d.tap('[data-n=a]'); await d.wait(200)
    d.offline = True; await d.tap('#nDel'); await d.tap('#nDel'); await d.wait(300); await d.shut(); kv.put('notes/n-a', note('a', 'edited later'), f'{DAY0}T10:30:00+00:00')
    d.offline = False; await d.open('journal'); await d.wait(2500); need('edited later' in (kv.get('notes/n-a') or {}).get('html', ''), 'a newer edit was deleted')
    need('notes/n-a' not in (kv.get('sys/deleted') or {'m': {}})['m'], 'it is still on the deleted list')
@case
async def past_day_not_blanked(env):
    """A timer that ended yesterday adds to yesterday without touching its ticks, even if reading it fails."""
    kv = FakeKV(seed(**{'days/d-2026-11-17': {'ticks': {'x': 1}, 'water': 3, 'msg': {}, 'dw': 40}})); bad = {'n': 0}
    kv.fail = lambda m, p: m == 'GET' and 'days%2Fd-2026-11-17' in str(p) or m == 'GET' and 'days/d-2026-11-17' in str(p) and bad.update(n=bad['n'] + 1) is None and bad['n'] < 2
    await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'timer': {'len': 25, 'end': ms('2026-11-17T20:00:00'), 'left': 0, 'phase': 'focus'}}).open('tools')
    await env.devs[0].saved(lambda: kv.get('days/d-2026-11-17')['dw'] == 65, 'the minutes were not added'); need(kv.get('days/d-2026-11-17')['ticks'] == {'x': 1}, 'the day was blanked')
