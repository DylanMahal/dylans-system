"""The cases for regress.py, in the order the bugs were fixed. Data is generic on purpose: this repo is public."""
import asyncio, json
import datetime, re
def addd(k, n): return (datetime.date.fromisoformat(k) + datetime.timedelta(days=n)).isoformat()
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

# ---------------------------------------------------------------- tasks
O = {'at': f'{DAY0}T10:00:00', 'ls': {'jtab': 'tasks', 'tjira': {'v': 'list', 'p': 'all', 'f': ''}}}
async def tick(d, i, n=2):
    """The status button on the board: to do, in progress, done, and round again."""
    for _ in range(n): await d.ev(f"document.querySelector('#jPaneT [data-cyc=\"{i}\"]').click()"); await d.wait(700)
@case
async def typing_makes_no_projects(env):
    kv = FakeKV(seed(**{'tasks/all': {'list': [], 'projects': [{'id': 'home', 'n': 'home', 'col': '#fff'}]}})); d = await env.dev(kv, **O).open('journal')
    await d.pg.focus('#tAdd'); await d.pg.keyboard.type('walk #health tomorrow'); await d.wait(200); await d.pg.keyboard.press('Enter'); await add_task(d, 'mop #home')
    await d.saved(lambda: len(kv.get('tasks/all')['list']) == 2, 'not saved'); T = kv.get('tasks/all'); P = {p['n']: p['id'] for p in T['projects']}
    need(sorted(p['n'] for p in T['projects']) == ['health', 'home'], f"projects: {[p['n'] for p in T['projects']]}")
    need([t['proj'] for t in T['list']] == [P['health'], 'home'], 'the task is in the wrong project')
@case
async def repeats_keep_their_rule(env):
    """Ticked on Wednesday 18 November: every one of these is overdue."""
    L = [task('mon', d='2026-11-09', rep='every mon'), task('day', d='2026-11-10', rep='daily'), task('three', d='2026-11-13', rep='every 3 days'), task('wk', d='2026-11-03', rep='weekly'), task('yr', d='2026-11-01', rep='yearly')]
    kv = FakeKV(seed(**{'tasks/all': tasks(*L)})); d = await env.dev(kv, **O).open('journal'); await d.wait(600)
    for t in L: await tick(d, t['id'])
    by = lambda: {t['id']: t['d'] for t in kv.get('tasks/all')['list'] if not t.get('of')}
    want = {'mon': '2026-11-23', 'day': '2026-11-19', 'three': '2026-11-19', 'wk': '2026-11-24', 'yr': '2027-11-01'}; await d.saved(lambda: by() == want, f'next dates: {by()}')
@case
async def monthly_uses_the_last_day(env):
    kv = FakeKV(seed(**{'tasks/all': tasks(task('m', d='2026-12-31', rep='monthly'))})); d = await env.dev(kv, at='2027-01-31T10:00:00', ls=O['ls']).open('journal'); await d.wait(600)
    m = lambda: next(t for t in kv.get('tasks/all')['list'] if t['id'] == 'm'); await tick(d, 'm'); await d.saved(lambda: m()['d'] == '2027-02-28', f"went to {m()['d']}")
    await d.clock('2027-02-28T10:00:00'); await d.wait(1500); await tick(d, 'm'); await d.saved(lambda: m()['d'] == '2027-03-31', f"then to {m()['d']}")
@case
async def untick_puts_a_repeat_back(env):
    kv = FakeKV(seed(**{'tasks/all': tasks(task('w', d=DAY0, rep='weekly'))})); d = await env.dev(kv, **O).open('journal'); await d.wait(600); await tick(d, 'w')
    await d.saved(lambda: len(kv.get('tasks/all')['list']) == 2, 'no finished copy'); await tick(d, next(t['id'] for t in kv.get('tasks/all')['list'] if t['id'] != 'w'), 1)
    await d.saved(lambda: [(t['id'], t['d'], bool(t['done'])) for t in kv.get('tasks/all')['list']] == [('w', DAY0, False)], f"left with {kv.get('tasks/all')['list']}")
@case
async def today_ticks_off_what_is_in_progress(env):
    kv = FakeKV(seed(**{'tasks/all': tasks(task('o', d='2026-11-12', st='prog'), task('n', d=DAY0))})); d = await env.dev(kv, **O).open(); await d.wait(600)
    need(await d.ev("[...document.querySelectorAll('#todayTasks [data-tk]')].map(e=>e.dataset.tk).join()") == 'o', 'Today should list only what is in progress')
    await d.ev("document.querySelector('#todayTasks [data-ttc=o]').click()"); await d.saved(lambda: kv.get('tasks/all')['list'][0]['done'], 'not ticked')
@case
async def old_codes_and_dates_show_the_year(env):
    kv = FakeKV(seed(**{'tasks/all': tasks(task('o', d='2026-12-20', created='2026-01-05T10:00:00Z', code=201, cw='2026-W02'), task('n', d='2027-01-11', created='2027-01-05T10:00:00Z', code=101, cw='2027-W01'))}))
    d = await env.dev(kv, at='2027-01-06T10:00:00', ls=O['ls']).open('journal'); await d.wait(500); t = await d.ev("document.getElementById('jPaneT').textContent")
    need('0201 ’26' in t and '0101' in t and '0101 ’' not in t, 'codes: ' + t[-300:]); need('Dec 2026' in t, 'the date has no year: ' + t[-300:]); await d.shot('tasks-year')
@case
async def late_night_tasks_count_for_their_day(env):
    """Finished at 01:00 on Monday, which is still Sunday and last week."""
    kv = FakeKV(seed(**{'tasks/all': tasks(task('n', done='2026-11-16T01:00:00.000Z'), task('t', done='2026-11-17T10:00:00.000Z'))})); d = await env.dev(kv, **O).open('week')
    await d.until("/Tasks done/.test(document.getElementById('wkReview').textContent)", 'no review'); t = await d.ev("document.getElementById('wkReview').textContent"); need(re.search(r'Tasks done\D{0,40}1(?!\d)|(?<!\d)1\D{0,3}Tasks done', t), t[:600])

# ---------------------------------------------------------------- calendar and reminders
@case
async def event_past_midnight(env):
    kv = FakeKV(seed(**{'cal/week': {'ev': [], 'one': []}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'calView': '3'}).open('week'); await d.wait(600); await d.tap('[data-gc=new]')
    await d.ev("(()=>{ceT.value='Night shift';ceS.value='20:00';ceE.value='02:00';ceE.dispatchEvent(new Event('change',{bubbles:true}))})()")
    need(await d.ev("!document.getElementById('ceNx').classList.contains('gc-hide')"), 'nothing says it ends the next day'); await d.tap('#ceOk'); await d.wait(700)
    await d.saved(lambda: kv.get('cal/week')['one'][0][3:5] == ['20:00', '02:00'], f"saved as {kv.get('cal/week')['one']}")
    r = await d.ev("[...document.querySelectorAll('.gc-col')].map(c=>[...c.querySelectorAll('.gc-ev')].map(e=>[Math.round(parseFloat(e.style.top)/48),Math.round((parseFloat(e.style.height)+2)/48)]))")
    need(r[0] == [[20, 4]] and r[1] == [[0, 2]], f'drawn as {r}'); await d.shot('cal-night'); await d.ev("document.querySelectorAll('.gc-col')[1].querySelector('.gc-ev').click()"); await d.wait(400)
    need('8pm – 2am' in await d.ev("document.getElementById('sheetBody').textContent"), 'the morning part opens something else')
NOTIFY = {'on': True, 'k': {k: True for k in ('plan', 'dose', 'rest', 'focus', 'fast', 'bed', 'cal', 'peak', 'review', 'people')}}
@case
async def low_alert_queued_once(env):
    it = {'id': 'x1', 'name': 'Item A', 'dose': 1, 'unit': 'mg', 'times': ['08:00'], 'active': True, 'color': '#fff', 'sites': [], 'sched': {'type': 'daily'}, 'inv': {'v': 5, 'w': 2, 's': 100, 'remainMg': 2, 'stock': 0}}
    old = [{'id': f'o{i}', 'tag': f'low:{DAY0}:x1', 'at': f'{DAY0}T09:00:00.000Z', 'title': 'Running low'} for i in range(3)] + [{'id': 'r', 'tag': 'rest', 'at': f'{DAY0}T09:00:00.000Z', 'title': 'Rest'}]
    kv = FakeKV(seed(**{'tools/protocols': {'list': [it]}, 'tools/protolog': {'logs': []}, 'push/q': {'items': old}})); d = await env.dev(kv, at=f'{DAY0}T06:00:00', ls={'notify': NOTIFY}).open(); await d.wait(5500)
    tags = [i['tag'] for i in kv.get('push/q')['items']]; need(tags.count(f'low:{DAY0}:x1') == 1, f'{tags.count(f"low:{DAY0}:x1")} low alerts'); need('rest' in tags, 'the rest alert was dropped')
@case
async def reminder_choices_are_shared(env):
    kv = FakeKV(seed(**{'cal/week': {'ev': [], 'one': [['Thing', 'other', DAY0, '18:00', '19:00', '', 'e1']]}, 'push/prefs': {'k': {'cal': False}}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'notify': NOTIFY}).open(); await d.wait(5500)
    q = lambda: [i['tag'] for i in (kv.get('push/q') or {'items': []})['items'] if i['tag'].startswith('cal:')]; need(not q(), 'this device ignored the choice made on the other one')
    await d.ev("document.getElementById('notifyBtn').click()"); await d.wait(300); await d.ev("document.querySelector('[data-nk=cal]').click()"); await d.saved(lambda: kv.get('push/prefs')['k']['cal'] is True, 'the choice was not saved to the account'); await d.saved(q, 'not queued')

# ---------------------------------------------------------------- numbers
@case
async def streak_totals_and_units(env):
    days = {f'days/d-{addd(DAY0, -i)}': {'ticks': {}, 'names': ['Stretch'], 'done': 1, 'total': 2, 'plan': 'weekday'} for i in range(1, 11)}
    log = {addd(DAY0, -i): {'w1': 1} for w in range(1, 4) for i in (w * 7 - 2, w * 7 - 1)}
    kv = FakeKV(seed(**days, **{'habits/list': {'list': [{'id': 'w1', 'n': 'Weekly', 'type': 'week', 'per': 2, 'q': 1, 'created': '2026-09-01', 'col': '#fff'}], 'open': ['habits'], 'combo': [{'id': 'c1', 'n': 'Both', 'names': ['Stretch', 'Long walk'], 'once': True}]}, 'habits/log': {'d': log}}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00').open('streaks'); await d.wait(900)
    async def stats(i): await d.ev(f"document.querySelector('[data-h=\"{i}\"]').click()"); await d.wait(300); return await d.ev("[...document.querySelectorAll('.hstats>div')].map(e=>e.querySelector('b').textContent+' '+e.querySelector('span').textContent)")
    s = await stats('cb:c1'); need(s[3] == '10 total', f'combined habit: {s}'); s = await stats('w1'); need(s[1] == '3 best weeks' and s[0].endswith('current weeks'), f'weekly habit: {s}')
@case
async def one_gym_target(env):
    kv = FakeKV(seed(**{'habits/list': {'list': [], 'gymN': 5}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open('week')
    await d.until("[...document.querySelectorAll('#targets .tg2')].some(e=>/gym/.test(e.textContent)&&/\\/5/.test(e.textContent))", 'Plan does not use the saved target')
    await d.ev("document.querySelector('[data-tg=\"auto:gym\"]').click()"); await d.wait(200); await d.type('#ggN', '3'); await d.tap('#ggOk'); await d.saved(lambda: kv.get('habits/list')['gymN'] == 3, 'not saved')
@case
async def mood_counts_every_day(env):
    kv = FakeKV(seed(**{f'journal/e-{addd(DAY0, -i)}': {**entry(addd(DAY0, -i), 'x'), 'mood': 6.5, 'energy': 5} for i in range(20)})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'mood'}).open('journal/mood')
    await d.until("/Days with check-ins\\s*20 of 30/.test(document.getElementById('jPaneM').textContent)", 'days logged with the sliders are not counted')
@case
async def course_totals_apart(env):
    m = {'id': 'c', 'name': 'Item C', 'unit': 'mg', 'dose': 7, 'kind': 'course', 'active': True, 'course': {'start': '2026-11-09', 'mg': 7, 'kg': 100, 'target': 1}}
    kv = FakeKV(seed(**{'meds/list': {'meds': [m]}, 'meds/log-2026-11': {'doses': [{'med': 'c', 'dose': 7, 'day': f'2026-11-{9 + i:02d}', 'at': f'2026-11-{9 + i:02d}T08:00:00Z'} for i in range(3)], 'checks': []}}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'stackv': 'meds'}).open('stack'); await d.wait(900); t = await d.ev("document.getElementById('stackPaneM').textContent"); need('Logged so far 21 mg' in t and 'Planned by today 70 mg' in t, t[-400:]); await d.shot('course')
@case
async def weigh_in_is_checked(env):
    kv = FakeKV(seed(**{'body/wt': {'r': [{'t': '2026-11-10T08:00:00Z', 'kg': 80}]}, 'food/profile': {'sex': 'm', 'age': 30, 'hcm': 180, 'kg': 80, 'act': 1.4, 'rate': 0}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', page='body.html', ls={'foodv': 'progress'}).open('food'); await d.wait(1200)
    await d.type('#fWtIn', '800'); await d.ev("document.getElementById('fWt').requestSubmit()"); await d.wait(600); need('between 30 and 250' in await d.ev("document.body.textContent"), 'nothing says why'); need(len(kv.get('body/wt')['r']) == 1, 'it was saved'); await d.shot('weigh')
    await d.type('#fWtIn', '81,5'); await d.ev("document.getElementById('fWt').requestSubmit()"); await d.saved(lambda: kv.get('body/wt')['r'][-1]['kg'] == 81.5, 'a good weight was refused')
@case
async def widget_numbers_match(env):
    f = {'sex': 'm', 'age': 30, 'hcm': 180, 'kg': 80, 'act': 1.4, 'rate': 0, 'override': 2222, 'noEx': True}; kv = FakeKV(seed(**{'food/profile': f, f'mood/d-{DAY0}': {'in': [{'at': DAY0 + 'T08:00:00Z', 'm': 7, 'e': 6, 's': 10, 'es': 10}]}}))
    d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.saved(lambda: kv.get('widget/life').get('cal', {}).get('budget') == 2222, 'no budget sent', 14000)
    w = kv.get('widget/life'); need(w['cal']['noEx'] is True, 'exercise setting not sent'); need(w['mood']['s'] == 10 and w['mood']['last']['m'] == 7 and w['mood']['last']['e'] == 6 and w['mood']['days'][-1][1] == 7, f"mood: {w['mood']}")

# ---------------------------------------------------------------- photos, storage, signing out
JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z'
PIC = __import__('base64').b64decode(JPG.split(',')[1])
def gym_seed(): return seed(**{'gym/w-a1': {'id': 'a1', 'name': 'Push', 'date': '2026-11-10', 'startedAt': '2026-11-10T10:00:00Z', 'endedAt': '2026-11-10T11:00:00Z', 'ex': [], 'vol': 0, 'nsets': 0, 'prs': [], 'photos': 2},
    'gym/wp-a1': {'imgs': [JPG, JPG]}, 'gym/lib': {'custom': [{'id': 'c-x', 'n': 'Own machine', 'pm': ['chest'], 'sm': [], 'eq': 'machine', 'ty': 'wr'}]}, 'gym/xp-c-x': {'img': JPG}})
B = {'at': f'{DAY0}T10:00:00', 'page': 'body.html'}
@case
async def old_photos_are_copied(env):
    kv = FakeKV(gym_seed()); d = await env.dev(kv, **B).open('gym'); m = lambda: (kv.get('gym/photos') or {'m': {}})['m']
    await d.saved(lambda: set(m()) == {'wp-a1', 'xp-c-x'}, 'not copied', 12000); need([d.vault[p] for p in m()['wp-a1'] + m()['xp-c-x']] == [PIC] * 3, 'a copy is different')
    need(kv.get('gym/wp-a1') == {'imgs': [JPG, JPG]} and kv.get('gym/xp-c-x') == {'img': JPG}, 'the saved documents were touched')
    need(not await d.ev("Object.keys(localStorage).filter(k=>/gym\\/[wx]p-/.test(k)).length"), 'photos still fill this device'); await d.shut(); await d.open('gym')
    await d.until("[...document.querySelectorAll('img.wcimg')].some(i=>i.src.includes('/gym/wp-a1-'))", 'the file is not shown')
@case
async def a_bad_copy_is_not_used(env):
    kv = FakeKV(gym_seed()); d = env.dev(kv, **B); d.cut = True; await d.open('gym'); await d.wait(3000); need(not (kv.get('gym/photos') or {'m': {}})['m'], 'a damaged copy was accepted')
@case
async def new_photo_goes_to_the_vault(env):
    kv = FakeKV(gym_seed()); d = await env.dev(kv, **B).open('gym'); await d.saved(lambda: len(kv.get('gym/photos')['m']) == 2, 'old ones', 12000); d.offline = True
    await d.ev("[...document.querySelectorAll('#gymSeg [data-g]')].find(b=>/lib|exer/i.test(b.textContent)).click()"); await d.tap('#libNew'); await d.type('#cxN', 'My rack')
    await d.pg.set_input_files('#cxLib', {'name': 'a.jpg', 'mimeType': 'image/jpeg', 'buffer': base_png()}); await d.until("!!document.querySelector('.cxphoto img')", 'no preview'); await d.tap('#cxSave'); await d.wait(800)
    need(await d.ev("Object.keys(localStorage).filter(k=>k.startsWith('ds3:gymq:')).length") == 1, 'the photo is not kept while offline'); d.offline = False; await d.ev("dispatchEvent(new Event('online'))")
    await d.saved(lambda: len(kv.get('gym/photos')['m']) == 3, 'not sent', 12000); need(not [p for p in kv.rows if p.startswith('gym/xp-c-') and p != 'gym/xp-c-x'], 'it was saved as text too')
def base_png():
    import struct, zlib
    ch = lambda t, b: struct.pack('>I', len(b)) + t + b + struct.pack('>I', zlib.crc32(t + b)); return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', 2, 2, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(b'\0' + b'\xff\0\0' * 2 + b'\0' + b'\xff\0\0' * 2)) + ch(b'IEND', b'')
@case
async def says_when_storage_is_full(env):
    kv = FakeKV(gym_seed()); d = await env.dev(kv, **O).open('journal')
    await d.ev("(()=>{let s='x'.repeat(1<<20),i=0;while(s.length){try{localStorage.setItem('fill'+i++,s)}catch(e){s=s.slice(0,s.length>>1)}}})()"); await add_task(d, 'a long enough task name to need more room'); await d.until("!!document.getElementById('lsFull')", 'nothing is said')
    await d.saved(lambda: 'a long enough task name to need more room' in names(kv), 'the task did not reach the account'); await d.shot('full')
async def sign_out(d): await d.ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))"); await d.type('#palIn', 'sign out'); await d.wait(200); await d.ev("[...document.querySelectorAll('#palList li')].find(l=>/sign out/i.test(l.textContent)).click()")
@case
async def sign_out_sends_or_asks(env):
    kv = FakeKV(seed()); d = await env.dev(kv, **O).open('journal'); await d.ev("caches.open('ds-media').then(c=>c.put('/x',new Response('private')))"); d.offline = True; await add_task(d, 'unsent'); await sign_out(d)
    await d.until("/have not reached|has not reached/.test(document.getElementById('sheetBody').textContent)", 'it did not ask', 14000); await d.shot('signout'); await d.tap('#soNo'); need(await d.ev("!!localStorage.getItem('ds3:tasks/all')"), 'the edit was thrown away')
    d.offline = False; await d.wait(300); await sign_out(d); await d.saved(lambda: 'unsent' in names(kv), 'the edit was not sent', 14000); await d.wait(2500)
    need(await d.ev("caches.has('ds-media')") is False, 'private pictures are still in the cache')
@case
async def no_test_hooks(env):
    d = await env.dev(FakeKV(seed()), **O).open(); await d.ev("(()=>{dispatchEvent(new CustomEvent('sys-kv',{detail:'tasks/all'}));dispatchEvent(new CustomEvent('sys-dump'));dispatchEvent(new CustomEvent('sys-patch',{detail:'{\"p\":{}}'}))})()"); await d.wait(500)
    need(not await d.ev("['kv','dump','patched'].filter(k=>k in document.documentElement.dataset).length"), 'a page script can still read saved data')
@case
async def says_what_is_missing(env):
    kv = FakeKV(seed()); d = await env.dev(kv, **O).open('money'); await d.ev("document.getElementById('addBill').click()"); await d.wait(300); await d.ev("document.getElementById('mForm').requestSubmit()"); await d.wait(300)
    need(await d.ev("document.getElementById('modal').classList.contains('on')&&/Give it a name/.test(document.getElementById('mForm').textContent)"), 'an empty bill closed the form without a word'); await d.shot('noname')

# ---------------------------------------------------------------- restore, streaks page
@case
async def restore_only_what_is_ticked(env):
    kv = FakeKV(seed(**{'notes/list': {'v': 'now'}, 'mood/d-2026-11-01': {'in': [{'at': 'a', 'm': 3}]}, 'journal/e-2026-11-02': entry('2026-11-02', 'newer words')}))
    back = [('notes/list', {'v': 'then'}), ('mood/d-2026-11-01', {'in': [{'m': 3, 'at': 'a'}]}), ('journal/e-2026-11-01', entry('2026-11-01', 'lost page')), ('journal/e-2026-11-02', entry('2026-11-02', 'older words')), ('widget/life', {'x': 1})]
    f = lambda o: {'name': 'b.json', 'mimeType': 'application/json', 'buffer': json.dumps(o).encode()}
    d = await env.dev(kv, **O).open(); await d.wait(500); await d.ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))"); await d.type('#palIn', 'restore'); await d.wait(200); await d.ev("document.querySelector('#palList li').click()"); await d.wait(300)
    await d.pg.set_input_files('#rsF', f({'hello': 1})); await d.until("/not a backup file/.test(document.getElementById('sheetBody').textContent)", 'a wrong file is not refused')
    await d.pg.set_input_files('#rsF', f({'app': 'dylans-system', 'at': '2026-11-03T10:00:00Z', 'count': 5, 'rows': [{'path': p, 'data': v, 'updated_at': 'x'} for p, v in back]})); await d.until("!!document.getElementById('rsGo')", 'no comparison'); await d.shot('restore')
    t = await d.text('#sheetBody'); need('Put back 1 missing' in t and t.count('Replace 1 different') == 2 and '1 item is the same' in t and 'idget' not in t, t); before = json.dumps({k: v for k, v in kv.rows.items() if k.split('/')[0] in ('notes', 'mood', 'journal')})
    await d.tap('#rsGo'); await d.wait(300); need(before == json.dumps({k: v for k, v in kv.rows.items() if k.split('/')[0] in ('notes', 'mood', 'journal')}), 'something was written with nothing ticked')
    await d.ev("document.querySelector('[data-rs=\"journal|miss\"]').click()"); await d.tap('#rsGo'); await d.saved(lambda: kv.get('journal/e-2026-11-01')['text'] == 'lost page', 'not put back')
    need(kv.get('journal/e-2026-11-02')['text'] == 'newer words' and kv.get('notes/list') == {'v': 'now'}, 'something not ticked was replaced')
@case
async def replacing_asks_first(env):
    kv = FakeKV(seed(**{'journal/e-2026-11-02': entry('2026-11-02', 'newer words')})); d = await env.dev(kv, **O).open(); await d.wait(500); await d.ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))"); await d.type('#palIn', 'restore'); await d.wait(200); await d.ev("document.querySelector('#palList li').click()"); await d.wait(300)
    await d.pg.set_input_files('#rsF', {'name': 'b.json', 'mimeType': 'application/json', 'buffer': json.dumps({'app': 'dylans-system', 'at': '2026-11-03T10:00:00Z', 'rows': [{'path': 'journal/e-2026-11-02', 'data': entry('2026-11-02', 'older words')}]}).encode()})
    await d.tap('[data-rs="journal|diff"]'); await d.tap('#rsGo'); await d.wait(300); need(kv.get('journal/e-2026-11-02')['text'] == 'newer words', 'replaced without asking'); await d.tap('#rsGo'); await d.saved(lambda: kv.get('journal/e-2026-11-02')['text'] == 'older words', 'not replaced')
@case
async def streaks_redraws_one_habit(env):
    kv = FakeKV(seed(**{'habits/list': {'list': [{'id': i, 'n': i.upper(), 'type': 'daily', 'q': 1, 'created': '2026-10-01', 'col': '#fff'} for i in ('aa', 'bb')], 'open': ['habits']}, 'habits/log': {'d': {}}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open('streaks'); await d.wait(900)
    need(not await d.ev("document.querySelectorAll('.hk .hheat').length"), 'every habit draws its day grid'); await d.ev("document.querySelectorAll('#habBody [data-h]').forEach(e=>e.kept=1)"); n0 = await d.text('.hk-stats b'); await d.tap('[data-hc=aa]'); await d.wait(500)
    need(await d.ev("!!document.querySelector('[data-h=aa].ok')&&document.querySelector('[data-h=bb]').kept===1"), 'the whole page was drawn again'); need(n0.startswith('0') and (await d.text('.hk-stats b')).startswith('1'), 'the count at the top did not change')
    await d.ev("[...document.querySelectorAll('.hk-grp [data-hc]')][0].click()"); await d.wait(600); need((await d.text('.hk-stats b')).startswith('2') and (await d.text('.hk-grp em')).startswith('1/'), 'a habit from the plan: ' + await d.text('.hk-grp em')); await d.shot('streaks')
    await d.ev("document.querySelector('[data-h=aa]').click()"); await d.wait(300); need(await d.ev("document.querySelectorAll('#sheetBody .hheat').length") == 1, 'no day grid when opened')

# ---------------------------------------------------------------- found by the review
@case
async def food_keeps_the_other_device(env):
    k = f'food/d-{DAY0}'; day = lambda w: {'m': {'b': [], 'l': [], 'd': [], 's': []}, 'ex': [], 'w': w, 'note': ''}
    kv = FakeKV(seed(**{k: day(0), 'food/profile': {'sex': 'm', 'age': 30, 'hcm': 180, 'kg': 80, 'act': 1.4, 'rate': 0}})); d = await env.dev(kv, **B).open('food'); await d.wait(1200); kv.put(k, day(750), f'{DAY0}T10:00:30+00:00')
    await d.ev("[...document.querySelectorAll('#foodBody button')].find(b=>/exercise/i.test(b.textContent+b.id+JSON.stringify(b.dataset)+(b.getAttribute('aria-label')||''))).click()"); await d.type('#exN', 'walk'); await d.type('#exK', '100'); await d.tap('#exOk')
    await d.saved(lambda: len(kv.get(k)['ex']) == 1, 'not saved'); await d.wait(800); need(kv.get(k)['w'] == 750, f"water went back to {kv.get(k)['w']}")
@case
async def photo_stays_unless_removed(env):
    """The editor is opened before the photo's address has arrived, then saved with nothing changed."""
    s = gym_seed(); del s['gym/wp-a1'], s['gym/xp-c-x']; s['gym/photos'] = {'m': {'xp-c-x': ['u/gym/a.jpg']}}; kv = FakeKV(s); d = env.dev(kv, vault={'u/gym/a.jpg': PIC}, **B); real, gate = d._vault, asyncio.Event()
    async def slow(r, q, u):
        if '/object/sign/' in u: await gate.wait()
        return await real(r, q, u)
    d._vault = slow; await d.open('gym'); await d.wait(600); await d.ev("[...document.querySelectorAll('#gymSeg [data-g]')].find(b=>/lib|exer/i.test(b.textContent)).click()"); await d.wait(400)
    await d.ev("(()=>{const e=[...document.querySelectorAll('[data-cx],[data-edit],[data-ex],[data-lx-ex],button,[role=button],li,div')].filter(e=>e.children.length<8&&/Own machine/.test(e.textContent)).pop();(e.closest('button,[data-ex],[data-id]')||e).click()})()")
    await d.wait(500)
    if not await d.ev("!!document.getElementById('cxSave')"): await d.tap('#exEdit'); await d.wait(400)
    gate.set(); await d.wait(1200); await d.tap('#cxSave'); await d.wait(1200); need(kv.get('gym/photos')['m'] == {'xp-c-x': ['u/gym/a.jpg']} and 'u/gym/a.jpg' in d.vault, 'the photo was deleted')
@case
async def rows_with_the_same_date_stay_apart(env):
    """Only the date is shared: different groups, or two breaks on one day."""
    old = {'d': '2026-11-01', 'g': 'body', 'v': {'waist': 80}}; kv = FakeKV(seed(**{'body/meas': {'list': [], 'r': [old]}, 'tools/focus': {'sessions': [], 'brks': [{'d': '2026-11-01', 'min': 4}]}}))
    out = {'t': ms(f'{DAY0}T09:00:00'), 'v': '2026-01-01T00:00:00+00:00'}; b = {p: kv.get(p) for p in ('body/meas', 'tools/focus')}; mine = {'body/meas': {'list': [], 'r': [old, {'d': DAY0, 'g': 'body', 'v': {'waist': 81}}]}, 'tools/focus': {'sessions': [], 'brks': [{'d': DAY0, 'min': 5}] + b['tools/focus']['brks']}}
    kv.put('body/meas', {'list': [], 'r': [old, {'d': DAY0, 'g': 'looks', 'v': {'neck': 38}}]}, f'{DAY0}T09:30:00+00:00'); kv.put('tools/focus', {'sessions': [], 'brks': [{'d': DAY0, 'min': 9}] + b['tools/focus']['brks']}, f'{DAY0}T09:30:00+00:00')
    d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={k: v for p in b for k, v in ((p, mine[p]), ('outbox:' + p, out), ('base:' + p, b[p]))}).open()
    await d.saved(lambda: sorted(r['g'] for r in kv.get('body/meas')['r']) == ['body', 'body', 'looks'], f"groups mixed: {kv.get('body/meas')['r']}"); await d.saved(lambda: sorted(x['min'] for x in kv.get('tools/focus')['brks']) == [4, 5, 9], f"breaks: {kv.get('tools/focus')['brks']}")
@case
async def untick_keeps_later_subtasks(env):
    a, b = task('w', d='2026-11-25', rep='weekly', sub=[{'t': 'one', 'x': False}, {'t': 'added later', 'x': False}]), task('c', d=DAY0, of='w', nx='2026-11-25', done=f'{DAY0}T09:00:00.000Z', st='done', sub=[{'t': 'one', 'x': True}])
    kv = FakeKV(seed(**{'tasks/all': tasks(a, b)})); d = await env.dev(kv, **O).open('journal'); await d.wait(600); await tick(d, 'c', 1); await d.saved(lambda: len(kv.get('tasks/all')['list']) == 1, 'the copy stayed')
    need(kv.get('tasks/all')['list'][0]['sub'] == [{'t': 'one', 'x': True}, {'t': 'added later', 'x': False}], f"subtasks: {kv.get('tasks/all')['list'][0]['sub']}")
@case
async def a_slow_clock_is_not_ignored(env):
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a'))})); d = await env.dev(kv, **O).open('journal'); await add_task(d, 'mine'); await d.saved(lambda: 'mine' in names(kv), 'not saved'); await d.wait(500); T = kv.get('tasks/all'); T = {**T, 'list': T['list'] + [task('b')]}
    kv.put('tasks/all', T, f'{DAY0}T09:58:00+00:00'); await d.hide(); await d.wait(300); await d.clock(f'{DAY0}T10:05:00'); await d.show(); await d.until("/task b/.test(document.getElementById('jPaneT').textContent)", 'its edit never shows')
@case
async def full_device_never_sends_an_old_copy(env):
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a'))})); d = await env.dev(kv, **O).open('journal'); await d.ev("(()=>{let s='x'.repeat(1<<20),i=0;while(s.length){try{localStorage.setItem('fill'+i++,s)}catch(e){s=s.slice(0,s.length>>1)}}})()")
    d.offline = True; await add_task(d, 'y' * 400); await d.wait(900); await d.shut(); kv.put('tasks/all', tasks(task('a'), task('other')), f'{DAY0}T10:01:00+00:00'); d.offline = False; await d.open('journal'); await d.wait(2500); need('task other' in names(kv), f'the other device lost its work: {[n[:20] for n in names(kv)]}')
@case
async def reminders_reach_past_two_days(env):
    kv = FakeKV(seed(**{'cal/week': {'ev': [], 'one': [['Later', 'other', '2026-11-21', '18:00', '19:00', '', 'e1']]}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'notify': NOTIFY}).open(); await d.saved(lambda: any(i['tag'] == 'cal:2026-11-21:e1' for i in kv.get('push/q')['items']), 'not queued', 9000)

# ---------------------------------------------------------------- tab bars and TV episodes
async def _bars(env, page):
    d = await env.dev(FakeKV(seed()), page=page).open('gym'); await d.wait(600)
    for h in ('gym', 'food', 'sleep', 'media'):
        await d.go(h)
        bad = await d.ev("[...document.querySelectorAll('.seg')].filter(e=>e.offsetWidth&&(e.scrollHeight>e.clientHeight||!/hidden|visible/.test(getComputedStyle(e).overflowY))).map(e=>e.id||e.className)")
        need(not bad, f'{h}: tab bar can be dragged up and down: {bad}')
@case
async def tab_bars_only_slide_sideways(env): await _bars(env, 'body.html')
@case
async def tab_bars_only_slide_sideways_main(env): await _bars(env, 'index.html')
@case
async def tv_episodes_tick_rate_and_date(env):
    """Two episodes ticked and one rated: no start date or diary entry to type, and the show isn't marked completed."""
    show = {'key': 's1', 'src': 'manual', 'id': 's1', 'title': 'Test Show', 'img': '', 'kind': 'series', 'st': 'plan', 'prog': 0, 'rating': None, 'log': [], 'tags': [], 'genres': [], 'sEps': {'1': 3}, 'upd': 'x'}
    kv = FakeKV(seed(**{'media/movies': {'items': {'s1': show}, 'lists': [], 's10': 1}})); it = lambda: kv.get('media/movies')['items']['s1']
    d = await env.dev(kv, at=f'{DAY0}T14:00:00', ls={'mediak': 'movies'}, page='body.html').open('media'); await d.tap('[data-mk=movies]'); await d.wait(300)
    await d.tap('[data-mkey=s1]'); await d.wait(300); await d.tap('[data-ept="1x1"]'); await d.tap('[data-ept="1x2"]')
    await d.ev("(()=>{const s=document.querySelector('.tv-ed .me-slider');s.value=8.5;for(const t of ['input','change'])s.dispatchEvent(new Event(t,{bubbles:true}))})()")
    await d.saved(lambda: it()['eps']['1x2']['r'] == 8.5 and it()['eps']['1x1']['d'] == DAY0, 'episodes were not saved')
    need(it()['st'] == 'cur' and it()['start'] == DAY0, f"status {it()['st']}, started {it().get('start')}")
    await d.tap('#meOk'); await d.tap('[data-mv=diary]'); await d.wait(300)
    need('S1 E1, 2' in await d.text('.mdiary') and await d.ev("document.querySelectorAll('.mdr').length") == 1, 'the diary should have one row for the day')
    await d.tap('[data-mkey=s1]'); await d.wait(300); await d.tap('[data-ept="1x3"]')
    await d.saved(lambda: it()['st'] == 'done' and it()['fin'] == DAY0, 'the last episode did not finish the show')
    await d.tap('[data-ept="1x3"]'); await d.saved(lambda: it()['st'] == 'cur' and not it()['fin'], 'unticking the last episode left it completed')

# ---------------------------------------------------------------- the same words changed on two devices
@case
async def tick_helper_takes_any_id(env):
    """Made-up ids can start with a digit, which only works quoted."""
    kv = FakeKV(seed(**{'tasks/all': tasks(task('7ab'))})); d = await env.dev(kv, **O).open('journal'); await d.wait(400); await tick(d, '7ab')
    await d.saved(lambda: kv.get('tasks/all')['list'][0]['done'], 'not ticked')
MARK = '\n\nFrom your other device:\n'
def copies(kv): return [kv.get(p) for p in kv.rows if p.startswith('notes/n-') and p != 'notes/n-a']
async def sent_twice(d, p, kv, check):
    """Put this device back to just before it heard the answer, as if the app was closed at that moment, and let it send again."""
    old = await d.ev("p=>['','base:','outbox:'].map(x=>['ds3:'+x+p,localStorage.getItem('ds3:'+x+p)])", p)
    d.offline = False; await d.ev("dispatchEvent(new Event('online'))"); await check(); await d.wait(700); now = json.dumps(kv.get(p)); n = len(kv.rows)
    await d.shut(); await d.open('today'); await d.ev("o=>o.forEach(([k,v])=>v!=null&&localStorage.setItem(k,v))", old); await d.shut(); await d.open('journal'); await d.wait(2500)
    need(not await d.ev("p=>localStorage.getItem('ds3:outbox:'+p)", p), 'the second send never finished')
    need(json.dumps(kv.get(p)) == now, f'sending twice changed it: {kv.get(p)}'); need(len([k for k in kv.rows if k.startswith(('notes/n-', 'journal/e-'))]) <= n, 'sending twice made another document')
async def _note_both(env, late):
    """late: the device without signal made the later edit."""
    kv = FakeKV(seed(**{'notes/n-a': note('a', 'Trip')})); ls = {'jtab': 'notes'}; ta, tb = ('10:30', '10:00') if late else ('10:00', '10:30')
    A = await env.dev(kv, at=f'{DAY0}T{ta}:00', ls=ls).open('journal'); B = await env.dev(kv, at=f'{DAY0}T{tb}:00', ls=ls).open('journal')
    await A.tap('[data-n=a]'); await A.wait(200); A.offline = True; await A.type('#nEd', '<h2>Trip</h2><div>pack the tent</div>'); await A.wait(1500)
    await B.tap('[data-n=a]'); await B.wait(200); await B.type('#nEd', '<h2>Trip</h2><div>book the train</div>'); await B.saved(lambda: 'train' in kv.get('notes/n-a')['html'], 'the online edit was not saved')
    win, lose = ('tent', 'train') if late else ('train', 'tent')
    async def check():
        await A.saved(lambda: len(copies(kv)) == 1 and win in kv.get('notes/n-a')['html'], f"after both: {kv.get('notes/n-a')['html']} and {[c['html'] for c in copies(kv)]}")
        c = copies(kv)[0]; need(lose in c['html'] and win not in c['html'], f"the copy holds {c['html']}"); need('Trip (other copy)' in c['html'], f"the copy is called {c['html']}")
        need(kv.get('notes/n-' + c['id']) == c, 'the copy has the wrong id')
        await A.until("document.getElementById('jPaneN').textContent.includes('Trip (other copy)')", 'the copy is not in the list')
    await sent_twice(A, 'notes/n-a', kv, check); need(len(copies(kv)) == 1, 'a second copy was made')
@case
async def note_changed_on_both_offline_first(env): await _note_both(env, False)
@case
async def note_changed_on_both_offline_last(env): await _note_both(env, True)
@case
async def note_longer_version_needs_no_copy(env):
    for late in (False, True):
        kv = FakeKV(seed(**{'notes/n-a': note('a', 'Trip')})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'notes'}).open('journal'); await d.tap('[data-n=a]'); await d.wait(200)
        d.offline = True; await d.type('#nEd', '<h2>Trip</h2><div>pack</div>'); await d.wait(900)
        kv.put('notes/n-a', {**note('a', 'Trip'), 'html': '<h2>Trip</h2><div>pack the tent</div>'}, f"{DAY0}T{'09:50' if late else '10:30'}:00+00:00"); d.offline = False; await d.ev("dispatchEvent(new Event('online'))")
        await d.wait(2000); need('pack the tent' in kv.get('notes/n-a')['html'], f"the longer one was dropped: {kv.get('notes/n-a')['html']}"); need(not copies(kv), 'a copy nobody needs')
@case
async def open_note_takes_the_other_devices_words(env):
    """Open but not being typed in: what the other device wrote shows up, and typing on doesn't wipe it."""
    kv = FakeKV(seed(**{'notes/n-a': note('a', 'Trip')})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'jtab': 'notes'}).open('journal'); await d.tap('[data-n=a]'); await d.wait(300)
    await d.ev("document.activeElement.blur()"); await d.hide(); kv.put('notes/n-a', {**note('a', 'Trip'), 'html': '<h2>Trip</h2><div>from the laptop</div>'}, f'{DAY0}T10:30:00+00:00'); await d.clock(f'{DAY0}T11:00:00'); await d.show(2000)
    need('from the laptop' in await d.text('#nEd'), 'the open note still shows the old words')
async def _journal_both(env, late):
    p = f'journal/e-{DAY0}'; kv = FakeKV(seed(**{p: entry(DAY0, 'Morning.')})); ls = {'jtab': 'journal'}; ta, tb = ('10:30', '10:00') if late else ('10:00', '10:30')
    A = await env.dev(kv, at=f'{DAY0}T{ta}:00', ls=ls).open('journal'); B = await env.dev(kv, at=f'{DAY0}T{tb}:00', ls=ls).open('journal')
    A.offline = True; await A.type('#jText', 'Morning. Swam.'); await A.wait(1500); await B.type('#jText', 'Morning. Read.'); await B.saved(lambda: 'Read' in kv.get(p)['text'], 'the online edit was not saved')
    want = 'Morning. Swam.' + MARK + 'Morning. Read.' if late else 'Morning. Read.' + MARK + 'Morning. Swam.'
    async def check(): await A.saved(lambda: kv.get(p)['text'] == want, f"after both: {kv.get(p)['text']!r}"); await A.until("document.getElementById('jText').value.includes('From your other device:')", 'the page does not show both')
    await sent_twice(A, p, kv, check)
    # both go on writing: nothing is repeated
    await B.hide(); await B.clock(f'{DAY0}T12:00:00'); await B.show(2000); B.offline = True; await B.type('#jText', want + ' One.'); await B.wait(1500)
    await A.type('#jText', 'Early. ' + want); await A.saved(lambda: 'Early' in kv.get(p)['text'], 'not saved'); B.offline = False; await B.ev("dispatchEvent(new Event('online'))"); await B.wait(2500)
    t = kv.get(p)['text']; need('Early' in t and 'One.' in t and t.count('Swam') <= 2 and t.count('Read') <= 2, f'after going on: {t!r}')
@case
async def journal_changed_on_both_offline_first(env): await _journal_both(env, False)
@case
async def journal_changed_on_both_offline_last(env): await _journal_both(env, True)

# ---------------------------------------------------------------- the date above the title
async def _head_date(env, page, view, sel):
    d = await env.dev(FakeKV(seed()), at='2026-11-19T01:00:00', page=page).open(view); await d.wait(500)
    need('Wednesday 18 November' in (await d.text(sel)).replace(',', ''), f'at 01:00 it says {await d.text(sel)}')
    await d.clock('2026-11-19T04:59:58'); await d.wait(4500); need('Thursday 19 November' in (await d.text(sel)).replace(',', ''), f'after 05:00 it says {await d.text(sel)}')
@case
async def title_date_is_the_app_day(env): await _head_date(env, 'index.html', 'today', '#v-today .eyebrow')
@case
async def title_date_is_the_app_day_egos(env): await _head_date(env, 'body.html', 'alter', '#v-alter .eyebrow')

# ---------------------------------------------------------------- opening the app on a slow connection
DAYDOC = f'days/d-{DAY0}'
def dday(**k): return {'ticks': {}, 'water': 0, 'msg': {}, 'dw': 0, **k}
USABLE = "!document.getElementById('bootfx')&&document.querySelectorAll('#v-today.on #blocks .it').length>1"
BOX = "document.querySelector('#blocks [data-k=\"wd|08:15|Read\"]').getAttribute('aria-checked')==='true'"
async def usable(d, hash='today'):
    """Seconds from opening the page to being able to use it."""
    import time
    t = time.monotonic(); await d.open(hash, wait=False); await d.until(USABLE, 'the plan never showed', 25000); return time.monotonic() - t
async def _saved_copy(env, delay):
    """The plan is there at once from this device's copy, then what changed elsewhere comes in by itself."""
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a', st='prog')), DAYDOC: dday(dw=10)})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(4500); await d.shut()
    kv.put(DAYDOC, dday(dw=30, ticks={'wd|08:15|Read': 1}), f'{DAY0}T10:30:00+00:00'); kv.put('tasks/all', tasks(task('a', st='prog'), task('new', st='prog')), f'{DAY0}T10:30:00+00:00')
    rows = kv.get('sheet/s-weekday')['rows']; kv.put('sheet/s-weekday', {'rows': [[('Stretch more' if c == 'Stretch' else c) for c in r] for r in rows]}, f'{DAY0}T10:30:00+00:00'); kv.put('sheet/meta', {'at': f'{DAY0}T10:30:00Z'}, f'{DAY0}T10:30:00+00:00')
    d.delay = delay; t = await usable(d); need(t < 3, f'usable after {t:.1f} s')
    await d.until(BOX, 'the tick from the other device never came'); await d.until("document.getElementById('todayTasks').textContent.includes('task new')", 'the new task never came')
    await d.until("document.getElementById('blocks').textContent.includes('Stretch more')", 'the new plan never came'); await d.until("document.getElementById('syncTxt').textContent==='synced'", 'it never says synced')
    need(kv.get(DAYDOC)['dw'] == 30 and kv.get(DAYDOC)['ticks'].get('wd|08:15|Read'), f'the old copy was saved over the new one: {kv.get(DAYDOC)}'); need(not d.errs, str(d.errs))
@case
async def opens_from_its_own_copy_slow(env): await _saved_copy(env, .35)
@case
async def opens_from_its_own_copy_slowest(env): await _saved_copy(env, .8)
@case
async def tick_on_the_old_copy_is_put_together(env):
    """Ticked before the server's version of today has come: both devices' ticks and minutes are kept."""
    kv = FakeKV(seed(**{DAYDOC: dday(dw=10)})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(4500); await d.shut()
    kv.put(DAYDOC, dday(dw=30, water=2, ticks={'wd|08:15|Read': 1}), f'{DAY0}T10:30:00+00:00'); d.delay = 1.2; await usable(d); need(not await d.ev(BOX), 'too late to test')
    await d.tap('#blocks [data-k="wd|08:30|Stretch"] .box'); await d.saved(lambda: len(kv.get(DAYDOC)['ticks']) == 2, f'not both: {kv.get(DAYDOC)}', 12000)
    need(kv.get(DAYDOC)['dw'] == 30 and kv.get(DAYDOC)['water'] == 2, f'the rest was lost: {kv.get(DAYDOC)}'); await d.until(BOX, 'the other tick is not shown')
@case
async def tick_before_today_is_read_is_kept(env):
    """The first opening of a new day, on a connection so slow that the page is there before today's document is."""
    T = 'days/d-2026-11-19'; kv = FakeKV(seed(**{DAYDOC: dday()})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(4500); await d.shut(); await d.open('today', wait=False); await d.clock('2026-11-19T09:00:00'); await d.shut()
    kv.put(T, dday(dw=30, water=2, ticks={'wd|08:15|Read': 1}), '2026-11-19T08:30:00+00:00'); d.delay = 4; await usable(d); need(not await d.ev(BOX), 'too late to test')
    await d.tap('#blocks [data-k="wd|08:30|Stretch"] .box'); await d.wait(300); need(not kv.get(T)['ticks'].get('wd|08:30|Stretch'), 'saved before today was read')
    await d.saved(lambda: len(kv.get(T)['ticks']) == 2, f'not both: {kv.get(T)}', 26000); need(kv.get(T)['dw'] == 30 and kv.get(T)['water'] == 2, f'the rest was lost: {kv.get(T)}')
@case
async def timer_minutes_on_the_old_copy(env):
    """A timer ran out with the app closed, and another device added minutes and a session meanwhile."""
    kv = FakeKV(seed(**{'tools/focus': {'sessions': sess(20), 'pomo': False, 'brk': 10, 'task': ''}, DAYDOC: dday(dw=10)})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(4500)
    await d.ev("v=>localStorage.setItem('ds3:timer',JSON.stringify(v))", {'len': 25, 'end': ms(f'{DAY0}T10:00:02'), 'left': 1500, 'phase': 'focus'}); await d.shut()
    new = {'d': DAY0, 'at': f'{DAY0}T10:20:00.000Z', 'min': 50, 'task': '', 'tasks': []}; kv.put('tools/focus', {'sessions': [new] + sess(20), 'pomo': False, 'brk': 10, 'task': ''}, f'{DAY0}T10:20:00+00:00'); kv.put(DAYDOC, dday(dw=60), f'{DAY0}T10:20:00+00:00')
    d.delay = .8; await d.open(); await d.saved(lambda: kv.get(DAYDOC)['dw'] == 85 and len(kv.get('tools/focus')['sessions']) == 22, f"minutes {kv.get(DAYDOC)['dw']}, {len(kv.get('tools/focus')['sessions'])} sessions", 9000)
@case
async def first_sign_in_asks_once(env):
    """No copy on this device: everything the first page needs comes together, not one after another."""
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a', st='prog')), DAYDOC: dday(dw=30, ticks={'wd|08:15|Read': 1}), 'tools/focus': {'sessions': sess(3), 'pomo': False, 'brk': 10}})); n = []
    old = kv.handle; kv.handle = lambda m, u, b, h: (n.append(u) if m == 'GET' else None, old(m, u, b, h))[1]
    d = env.dev(kv, at=f'{DAY0}T10:00:00'); d.delay = .8; t = await usable(d); k = len(n); need(await d.ev(BOX), 'shown before today was read'); need(t < 6, f'usable after {t:.1f} s'); need(k <= 20, f'{k} requests before the page was usable')
    need(kv.get(DAYDOC)['dw'] == 30, 'the day was blanked')
@case
async def queued_edits_follow_the_server(env):
    """The queue of plan edits as this device last knew it: one that was applied while it was closed goes away and isn't sent again."""
    e = lambda t: {'item': t, 'time': '09:00', 'type': 'Habit', 'sched': 'Daily', '_new': True, '_ctx': {'block': 4, 'kind': 'weekday'}}
    kv = FakeKV(seed(**{'edits/wd:n:one': e('Walk one')})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(4500); need('Walk one' in await d.text('#blocks'), 'seed: the edit is not shown'); await d.shut()
    kv.rows.pop('edits/wd:n:one'); kv.put('edits/wd:n:two', e('Walk two'), f'{DAY0}T10:30:00+00:00'); d.delay = .35; await d.open(); await d.wait(2500)
    x = await d.text('#blocks'); need('Walk two' in x and 'Walk one' not in x, 'the plan shows the wrong edits'); o = json.dumps(kv.get('sync/ops')); need('Walk two' in o and 'Walk one' not in o, f'queued for the sheet: {o[:300]}'); need('edits/wd:n:one' not in kv, 'the applied edit came back')
@case
async def offline_start_catches_up(env):
    """Opened without signal: when it comes back, everything on show is read again, however old the change."""
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a', st='prog'))})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(4500); await d.shut()
    kv.put('tasks/all', tasks(task('a', st='prog'), task('new', st='prog')), f'{DAY0}T06:30:00+00:00'); d.offline = True; await d.open(); need('task a' in await d.text('#todayTasks'), 'nothing shown without signal')
    d.offline = False; await d.ev("dispatchEvent(new Event('online'))"); await d.until("document.getElementById('todayTasks').textContent.includes('task new')", 'it never caught up')
@case
async def a_late_part_still_gets_the_new_version(env):
    """One document this device lacks is so slow that the first check runs before the tools have been read: they must not stay on the old copy."""
    it = lambda n: {'id': 'x1', 'name': n, 'dose': 1, 'unit': 'mg', 'route': 'oral', 'times': ['08:00'], 'active': True, 'color': '#05d9e8', 'rotate': False, 'sched': {'type': 'daily'}, 'inv': {}}
    foc = lambda on: {'sessions': [], 'pomo': on, 'brk': 10}
    kv = FakeKV(seed(**{'tools/protocols': {'list': [it('Item A')]}, 'tools/focus': foc(False)})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', ls={'stackv': 'protocols'}).open('stack'); await d.wait(4500); need('Item A' in await d.text('#t-protocols'), 'seed'); await d.shut()
    kv.put('tools/protocols', {'list': [it('Item B')]}, f'{DAY0}T06:30:00+00:00'); kv.put('tools/focus', foc(True), f'{DAY0}T06:30:00+00:00')
    d.delay = 1.5; await d.open('stack'); await d.until("document.getElementById('t-protocols').textContent.includes('Item B')", 'the list stayed on the old copy'); await d.go('tools', 2500); need(await d.ev("document.getElementById('fPomo').checked"), 'the timer settings stayed on the old copy')

# ---------------------------------------------------------------- small fixes
@case
async def one_week_review_on_sunday(env):
    d = await env.dev(FakeKV(seed(**{'cal/week': {'ev': [], 'one': []}})), at='2026-11-22T10:00:00', ls={'calView': '3'}).open('week'); await d.wait(700)
    r = await d.ev("[...document.querySelectorAll('.gc-col')].slice(0,1).flatMap(c=>[...c.querySelectorAll('.gc-ev')].map(e=>[e.textContent.replace(/\\s+/g,' ').trim(),parseFloat(e.style.top)/48]))")
    need(len(r) == 1 and 'eview' in r[0][0] and round(r[0][1], 1) == 19, f'on Sunday: {r}')
@case
async def bed_wake_and_dinner_come_from_the_plan(env):
    s = seed(); rows = s['sheet/s-weekday']['rows']; i = next(i for i, r in enumerate(rows) if 'Tidy' in r); rows.insert(i, ['18:45', 'Dinner', 'Food']); s['days/d-2026-11-19'] = dday(gym=False)
    d = await env.dev(FakeKV(s), at='2026-11-19T01:00:00').open(); await d.wait(700); t = await d.text('#nowItem'); need('23:00' in t and '00:00' not in t, f'at 01:00: {t}')
    need(await d.text('#nowBlk') == '23:00–08:00', await d.text('#nowBlk')); need('08:00 wake' in await d.text('#nowSub'), await d.text('#nowSub')); need('19:30' not in await d.text('#dateline'), 'a fixed dinner time')
    await d.clock('2026-11-19T10:00:00'); await d.wait(900); need('sleep' not in await d.text('#nowItem'), 'asleep at 10:00'); a = await d.text('#dateline')
    need('dinner 18:45' in a, f'the chips say {a}'); await d.clock('2026-11-19T23:30:00'); await d.wait(900); t = await d.text('#nowItem'); need('23:00' in t, f'at 23:30, after the last block: {t}')
    d = await env.dev(FakeKV(seed()), at='2026-11-21T01:00:00').open(); await d.wait(700); need('09:00 wake' in await d.text('#nowSub'), f"before a weekend: {await d.text('#nowSub')}"); need('dinner' not in await d.text('#dateline'), 'a dinner that is not in the plan')
@case
async def new_goals_offer_what_is_used(env):
    g = {'id': 'g1', 'name': 'Practice', 'src': 'leet', 'key': '', 'start': 0, 'target': 50, 'from': '2026-11-01', 'targets': [], 'ms': [], 'man': [], 'status': 'active', 'woop': {}, 'area': 'Career'}
    kv = FakeKV(seed(**{'goals/list': {'goals': [g]}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open('goals'); OPTS = "[...document.querySelectorAll('#gS option')].map(o=>o.value)"
    await d.tap('#gNew'); await d.wait(300); o = await d.ev(OPTS); need('weight' in o and 'leet' not in o and 'apps' not in o, f'a new goal offers {o}'); await d.ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))"); await d.wait(300)
    await d.tap('[data-gedit=g1]'); await d.wait(300); need(await d.ev("document.getElementById('gS').value") == 'leet', 'the old goal lost its measure'); need('apps' not in await d.ev(OPTS), 'the other one is offered')
    await d.type('#gT', '60'); await d.tap('#gSave'); await d.saved(lambda: kv.get('goals/list')['goals'][0]['target'] == 60 and kv.get('goals/list')['goals'][0]['src'] == 'leet', f"saved as {kv.get('goals/list')['goals'][0]}")
@case
async def mood_links_need_ten_days_each(env):
    for n, shown in ((8, False), (10, True)):
        e = {}
        for i in range(24): k = addd(DAY0, -i); e[f'journal/e-{k}'] = {**entry(k, 'A long enough entry to count as having written something.' if i < n else 'x'), 'mood': 8 if i < n else 5, 'energy': 5}
        d = await env.dev(FakeKV(seed(**e)), at=f'{DAY0}T10:00:00', ls={'jtab': 'mood'}).open('journal/mood'); await d.until("/of 30/.test(document.getElementById('jPaneM').textContent)", 'the page is empty'); t = await d.text('#jPaneM')
        need('Possible links' in t and 'moves your mood' not in t, 'the list has the old name'); need(('Wrote in the journal' in t) == shown, f'with {n} days on one side the link is {"missing" if shown else "shown"}')
@case
async def only_complete_days_count(env):
    """From 2027 a day counts for the adaptive number once it is marked complete. Days before then count as they did."""
    T = '2027-01-12'; f = lambda i: {'id': f'f{i}', 'n': 'Rice', 'quick': True, 'qk': 2000, 'qp': 100, 'qc': 200, 'qf': 60}
    day = lambda i, **k: {'m': {'b': [f(i)], 'l': [], 'd': [], 's': []}, 'ex': [], 'w': 0, 'note': '', **k}
    s = {f'food/d-{addd(T, -i)}': day(i, **({'fin': 5} if i == 3 else {})) for i in range(0, 24)}; wt = {'r': [{'t': f'{addd(T, -i)}T08:00:00Z', 'kg': 80} for i in range(27, 0, -1)]}
    kv = FakeKV(seed(**s, **{'body/wt': wt, 'food/profile': {'sex': 'm', 'age': 30, 'hcm': 180, 'kg': 80, 'act': 1.4, 'rate': 0}})); d = await env.dev(kv, at=f'{T}T10:00:00', page='body.html', ls={'foodv': 'progress'}).open('food')
    N = "(document.querySelector('.fwk-tdee')||{textContent:''}).textContent.replace(/\\s+/g,' ')"; await d.until("!!document.querySelector('.fwk-tdee b')", 'no adaptive number'); t = await d.ev(N); need('complete' in t, t)
    n = int(re.search(r'(\d+) complete', t)[1]); need(n == 13, f'{n} days counted, wanted 12 from last year and 1 marked complete')
    await d.tap('#foodSeg [data-fv=log]'); await d.wait(300); need(not await d.ev("document.getElementById('fFin').checked"), 'today starts as complete'); await d.shot('food-day'); await d.tap('[data-fd="-1"]'); await d.wait(300); await d.tap('#fFin')
    await d.saved(lambda: kv.get(f'food/d-{addd(T, -1)}')['fin'] > 5, 'the tick was not saved'); await d.tap('#foodSeg [data-fv=progress]'); await d.wait(500); need('14 complete' in await d.ev(N), await d.ev(N))
    await d.tap('#foodSeg [data-fv=log]'); await d.wait(300); await d.tap('#fFin'); await d.saved(lambda: kv.get(f'food/d-{addd(T, -1)}')['fin'] < 0, 'unticking was not saved'); need(len(kv.get(f'food/d-{addd(T, -1)}')['m']['b']) == 1, 'the food went')
    for _ in range(13): await d.tap('[data-fd="-1"]')
    await d.wait(300); need(not await d.ev("!!document.getElementById('fFin')"), 'a day from before the change asks for a tick')
@case
async def today_card_counts_what_is_due(env):
    kv = FakeKV(seed(**{'tasks/all': tasks(task('a', st='prog'), task('b', d=DAY0), task('c', d=DAY0), task('e', d='2026-11-01'), task('f', d='2026-12-01'), task('g', d=DAY0, done='2026-11-18T08:00:00Z'))})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(600)
    need(await d.ev("[...document.querySelectorAll('#todayTasks [data-tk]')].map(x=>x.dataset.tk)") == ['a'], 'more than what is in progress is listed'); t = await d.text('.ttdue'); need('2 due today' in t and '1 overdue' in t, f'the line says {t!r}'); await d.shot('today-tasks')
    await d.tap('.ttdue'); await d.until("location.hash.includes('journal')&&!document.getElementById('jPaneT').hidden", 'tapping it does not open Tasks')
@case
async def wrapped_opens_on_a_year_with_something(env):
    it = {'key': 's1', 'src': 'manual', 'id': 's1', 'title': 'Test Film', 'img': '', 'kind': 'movie', 'st': 'done', 'prog': 1, 'rating': 8, 'start': '2026-10-01', 'fin': '2026-10-01', 'log': [], 'tags': [], 'genres': [], 'upd': 'x'}
    d = await env.dev(FakeKV(seed(**{'media/movies': {'items': {'s1': it, 's2': {**it, 'key': 's2', 'id': 's2', 'title': 'Test Show', 'st': 'cur', 'start': '2026-12-01', 'fin': ''}}, 'lists': [], 's10': 1}})), at='2027-01-02T10:00:00', ls={'mediak': 'movies'}, page='body.html').open('media'); await d.tap('[data-mk=movies]'); await d.wait(300); await d.tap('[data-mv=stats]'); await d.wait(400)
    need(await d.text('.wr2-y') == '2026', f"it opens on {await d.text('.wr2-y')}"); await d.tap('[data-wy="2027"]'); await d.wait(200); need(await d.text('.wr2-y') == '2027', 'the year cannot be picked')
@case
async def tasks_widget_shows_what_is_in_progress(env):
    """The home-screen widget lists the same tasks as the Today page, due date or not, and Today only talks about due dates when there are any."""
    import os
    from smoke import SRC
    src = open(os.path.join(str(SRC), 'widget', 'system-widget.js'), encoding='utf-8').read(); fn = src[src.index('async function dTasks()'):]; fn = fn[:fn.index('\n}\n') + 2]
    L = [task('a', st='prog', p=3), task('b', d=DAY0), task('c'), task('e', st='prog', p=1, d='2026-11-01'), task('f', st='prog', done='2026-11-18T08:00:00Z')]
    kv = FakeKV(seed(**{'tasks/all': tasks(*L)})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.wait(600)
    page = await d.ev("[...document.querySelectorAll('#todayTasks .ttmain b')].map(x=>x.textContent)")
    w = await d.ev("([fn,T,k])=>new Function('dayK','docs','ymd',fn+';return dTasks()')(()=>k,async()=>({'tasks/all':T}),x=>x.toISOString().slice(0,10))", [fn, kv.get('tasks/all'), DAY0])
    need([i['n'] for i in w['items']] == page == ['task e', 'task a'] and w['open'] == 2, f"widget {w}, page {page}"); need('1 due today' in await d.text('.ttdue'), 'the line about due dates went')
    d = await env.dev(FakeKV(seed(**{'tasks/all': tasks(task('a', st='prog'), task('c'))})), at=f'{DAY0}T10:00:00').open(); await d.wait(600); need(not await d.ev("!!document.querySelector('.ttdue')"), 'it talks about due dates when no task has one')
@case
async def workout_grid_counts_logged_sessions_only(env):
    """The habit widget's Workout row: a logged session with a set is green, a tick that only has a gym-like word in its name is not."""
    import os
    from smoke import SRC
    src = open(os.path.join(str(SRC), 'widget', 'system-widget.js'), encoding='utf-8').read(); fn = src[src.index('async function dYear()'):]; fn = fn[:fn.index('\n}\n') + 2]
    D = lambda n: f'2026-11-{n:02d}'; G = lambda id, n, ns: {'path': f'gym/w-{id}', 'updated_at': D(n) + 'T10:00:00Z', 'd': D(n), 's': D(n) + 'T10:00:00Z', 'ns': ns, 'n': None}
    rows = [G('lift', 10, '5'), G('cardio', 11, '1'), G('first', 12, None), G('empty', 13, '0'), {**G('x', 9, '4'), 'path': 'gym/s-2026-11-09'}, {**G('y', 8, None), 'path': 'gym/s-2026-11-08'},
            {'path': f'days/d-{D(18)}', 'updated_at': '', 'd': None, 's': None, 'ns': None, 'n': ['Post-workout shake', 'Pack gym bag', 'Gym', 'LeetCode']}]
    hb = {'habits/list': {'list': [{'id': 'r1', 'n': 'No phone while training'}, {'id': 'lc', 'n': 'LeetCode'}]}, 'habits/log': {'d': {D(18): {'r1': 1, 'mg:gym': 1}, D(17): {'r1': 1, 'lc': 1}}}}
    act = lambda done: {'startedAt': D(16) + 'T10:00:00Z', 'ex': [{'sets': [{'done': done}]}]}
    d = await env.dev(FakeKV(seed()), at=f'{DAY0}T10:00:00').open()
    run = lambda a: d.ev("""([fn,rows,hb,k])=>{const ymd=x=>x.toISOString().slice(0,10),addD=(d,n)=>{const x=new Date(d+'T12:00Z');x.setDate(x.getDate()+n);return ymd(x)};
      return new Function('dayK','addD','monOf','ymd','cache','raw','docs','WEEKS','sScore','sOne',fn+';return dYear()')(()=>k,addD,d=>addD(d,-((new Date(d+'T12:00Z').getUTCDay()+6)%7)),ymd,()=>null,
        async q=>q.includes('sleep')?[]:rows,async L=>Object.fromEntries(L.filter(p=>hb[p]).map(p=>[p,hb[p]])),51,()=>0,x=>x).then(r=>r.rows.map(x=>Object.keys(x[1]).sort()))}""", [fn, rows, {**hb, 'gym/active': act(a)}, D(18)])
    wo, _, lc = await run(False); need(wo == [D(9), D(10), D(11), D(12)], f'workout days: {wo}'); need(lc == [D(17), D(18)], f'leetcode days: {lc}')
    wo, _, _ = await run(True); need(D(16) in wo and D(18) not in wo, f'with a session open: {wo}')

# ---------------------------------------------------------------- the on-screen keyboard
# a stand-in for iOS: the keyboard shrinks the visual viewport and leaves the page (and everything fixed to it) the same size
VVJS = """(()=>{const v=new EventTarget();Object.assign(v,{scale:1,offsetTop:0,offsetLeft:0,k:0});Object.defineProperty(v,'height',{get:()=>innerHeight-v.k});Object.defineProperty(v,'width',{get:()=>innerWidth});
  Object.defineProperty(window,'visualViewport',{configurable:true,get:()=>v});window.__kb=k=>{v.k=k;v.dispatchEvent(new Event('resize'))}})()"""
async def kb_dev(env, kv, **k):
    d = env.dev(kv, at=f'{DAY0}T10:00:00', page='body.html', **k); await d._ctx(); await d.ctx.add_init_script(VVJS); return d
SEEN = "s=>{const r=document.querySelector(s).getBoundingClientRect();return r.top>=0&&r.bottom<=visualViewport.height}"
@case
async def sheet_sits_above_the_keyboard(env):
    async def one(size, kbh):
        kv = FakeKV(seed(**{'food/profile': {'sex': 'm', 'age': 30, 'hcm': 180, 'kg': 80, 'act': 1.4, 'rate': -0.5}})); d = await kb_dev(env, kv, size=size); await d.open('food')
        await d.tap('[data-fadd]'); await d.wait(500); await d.tap('#fQuick'); await d.wait(500)
        for f in ('#qaK', '#qaN', '#qaF'):
            await d.ev("s=>document.querySelector(s).focus({preventScroll:true})", f); await d.ev(f'__kb({kbh})'); await d.wait(700)
            need(await d.ev(SEEN, f), f'{size}: {f} is behind the keyboard'); need(await d.ev("document.getElementById('sheet').getBoundingClientRect().top>=0&&document.getElementById('sheetX').getBoundingClientRect().top>=0"), f'{size}: the top of the sheet is cut off')
        need(await d.ev(SEEN, '#qaOk'), f'{size}: the add button is behind the keyboard'); await d.shot(f'kb-{size[0]}')
        await d.ev('document.activeElement.blur();__kb(0)'); await d.wait(700); need(await d.ev("Math.abs(document.getElementById('sheet').getBoundingClientRect().bottom-innerHeight)<2"), f'{size}: the sheet stays raised')
        await d.ev(f"document.querySelector('#qaK').focus();__kb({kbh})"); await d.wait(500); await d.type('#qaK', '450'); await d.tap('#qaOk'); await d.wait(200); need(not await d.ev("document.activeElement.closest('#sheet')"), 'closing the sheet leaves the keyboard up')
        await d.ev('__kb(0)'); await d.wait(700); need(await d.ev("document.getElementById('sheet').getBoundingClientRect().top>=innerHeight"), f'{size}: the closed sheet peeks out')
    for size, kbh in (((390, 844), 336), ((820, 1180), 360), ((1180, 820), 420)): await one(size, kbh)  # one at a time: three big pages at once time out on a busy PC
@case
async def set_fields_stay_above_the_keyboard(env):
    ex = [{'id': f'x{i}', 'n': f'Lift {i}', 'rest': 0, 'note': '', 'sets': [{'t': 'n', 'kg': '', 'r': '', 'done': False}] * 3} for i in range(3)]
    d = await kb_dev(env, FakeKV(seed(**{'gym/active': {'id': 'a', 'name': 'T', 'startedAt': DAY0 + 'T09:30:00Z', 'note': '', 'ex': ex}}))); await d.open('gym')
    f = 'input[data-f=kg][data-at="2:2"]'; await d.ev("s=>{scrollTo(0,0);document.querySelector(s).focus({preventScroll:true})}", f); await d.ev('__kb(336)'); await d.wait(700)
    need(await d.ev(SEEN, f), 'the set being typed in is behind the keyboard')
    y = await d.ev('scrollY'); await d.ev("scrollBy(0,-300);visualViewport.dispatchEvent(new Event('scroll'))"); await d.wait(400); need(await d.ev('scrollY') < y - 200, 'scrolling while typing is fought')

# ---------------------------------------------------------------- two things recording the same night
@case
async def two_sleep_recorders_are_not_mixed(env):
    """A watch and an app both save the night: follow the fuller one and fill its holes from the other, in the app and in the widget."""
    import os
    from smoke import SRC
    Z = lambda t: f"2026-11-{'17' if t >= '22' else '18'}T{t}:00.000Z"; J = lambda *r: [[Z(a), Z(b), s] for a, b, s in r]
    one = J(('23:00', '01:00', 'core'), ('01:00', '02:00', 'deep'), ('02:00', '04:00', 'rem'), ('04:00', '07:00', 'core'))
    two = J(('22:40', '22:50', 'awake'), ('22:50', '23:30', 'core'), ('23:30', '00:30', 'awake'), ('00:30', '01:30', 'deep'), ('01:30', '03:00', 'core'), ('03:00', '03:30', 'awake'), ('03:30', '05:00', 'rem'))
    N = {'src': 'watch', 'start': Z('22:40'), 'end': Z('07:00'), 'asleep': 400, 'deep': 90, 'rem': 130, 'core': 180, 'awake': 100, 'mood': None, 'tags': [], 'note': '', 'segs': sorted(one + two)}
    solo = {**N, 'asleep': 777, 'segs': two}
    src = open(os.path.join(str(SRC), 'widget', 'system-widget.js'), encoding='utf-8').read(); fn = src[src.index('function sOne(n)'):]; fn = fn[:fn.index('\n}\n') + 2]
    kv = FakeKV(seed(**{'sleep/settings': {'goal': 8}, f'sleep/w-{DAY0}': N})); d = await env.dev(kv, at=f'{DAY0}T10:00:00', page='body.html').open('sleep'); await d.wait(800)
    w = await d.ev("([fn,a,b])=>{const f=new Function('n',fn+';return sOne(n)'),x=f(a);return [x.asleep,x.deep,x.rem,x.core,x.awake,f(x).asleep,f(b).asleep]}", [fn, N, solo])
    need(w == [490, 60, 120, 310, 10, 490, 777], f'the widget makes it {w}')
    # the fuller one stops for a while: it is still one recorder, not two short ones
    hole = {**N, 'segs': sorted([s for s in one if s[2] != 'deep'] + J(('00:30', '01:30', 'deep'), ('01:30', '05:00', 'core')))}
    g = await d.ev("([fn,a])=>{const x=new Function('n',fn+';return sOne(n)')(a);return [x.asleep,x.deep,x.rem,x.core]}", [fn, hole]); need(g == [480, 30, 120, 330], f'with a hole in it: {g}')
    t = await d.text('#sleepBody'); need(re.search(r'8\s*h\s*10', t), f'the Sleep page does not say 8h 10m: {t[:200]}'); await d.shot('two-recorders')
    await d.ev("(()=>{const r=document.querySelector('[data-wmood]');if(r){r.value='7';r.dispatchEvent(new Event('change',{bubbles:true}))}else document.querySelector('#sleepBody [data-mood]').click()})()")
    s = lambda: kv.get(f'sleep/w-{DAY0}'); await d.saved(lambda: s()['mood'] is not None, 'the rating was not saved'); need(s()['segs'] == N['segs'] and s()['asleep'] == 400, 'rating a night threw away one of its recordings')

# ---------------------------------------------------------------- the video button in the rules box
@case
async def rules_box_video_opens_and_stops(env):
    """One tap on Today opens the saved video, closing it takes the player away, and no video means no button."""
    R = {'title': 'Daily rules', 'v': 2, 'rules': [{'id': 'r1', 't': 'Rule one', 'hab': False}]}
    kv = FakeKV(seed(**{'today/dopa': {**R, 'vid': {'v': 'abcdefghijk', 't': 'Play it'}}})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.until("document.getElementById('dpVid')", 'no video button')
    need((await d.text('#dpVid')).strip().lower() == 'play it', 'the button has the wrong words'); await d.ev("document.getElementById('dpVid').scrollIntoView({block:'center'})"); await d.wait(300); await d.shot('rules-video-button')
    await d.tap('#dpVid'); await d.wait(600); need('/embed/abcdefghijk?' in (await d.ev("(document.querySelector('#sheet.on iframe')||{}).src") or ''), 'the video did not open'); await d.shot('rules-video')
    await d.tap('#sheetX'); await d.wait(300); need(not await d.ev("document.querySelector('#sheet iframe')"), 'it keeps playing after closing'); need(kv.get('today/dopa')['vid']['v'] == 'abcdefghijk', 'the video was lost')
    kv = FakeKV(seed(**{'today/dopa': R})); d = await env.dev(kv, at=f'{DAY0}T10:00:00').open(); await d.until("document.querySelector('#todayDopa [data-dpr]')", 'no rules box'); need(not await d.ev("document.getElementById('dpVid')"), 'a button with no video')
