"""The fake server both test suites use. Nothing here reaches the real account."""
import datetime, json, urllib.parse

class FakeKV:
    """Enough of PostgREST for the app's kv calls: filters, upsert, plain insert (409 on a clash), conditional update, delete."""
    def __init__(self, seed=None, at='2026-01-01T00:00:00+00:00'):
        self.rows = {p: {'path': p, 'data': json.loads(json.dumps(v)), 'updated_at': at} for p, v in (seed or {}).items()}
        self.log = []; self.fail = lambda method, path: False
    def get(self, p): return (self.rows.get(p) or {}).get('data')
    def put(self, p, v, at): self.rows[p] = {'path': p, 'data': json.loads(json.dumps(v)), 'updated_at': at}
    # read it like a dict of documents
    def __getitem__(self, p): return self.rows[p]['data']
    def __contains__(self, p): return p in self.rows
    def reset(self, seed): self.__init__(seed)
    def match(self, qs):
        out = []
        for r in self.rows.values():
            ok = True
            for col in ('path', 'updated_at'):
                for f in qs.get(col, []):
                    op, _, v = f.partition('.'); x = r[col]
                    if col == 'updated_at' and op in ('eq', 'gt', 'gte', 'lt', 'lte'):
                        x, v = (datetime.datetime.fromisoformat(z.replace('Z', '+00:00')) for z in (x, v))
                    if op == 'eq': ok &= x == v
                    elif op == 'gt': ok &= x > v
                    elif op == 'gte': ok &= x >= v
                    elif op == 'lt': ok &= x < v
                    elif op == 'lte': ok &= x <= v
                    elif op == 'like': ok &= x.startswith(v.replace('\\_', '_').replace('\\%', '%').rstrip('%*'))
                    elif op == 'in': ok &= x in [z.strip('"') for z in v.strip('()').split(',')]
                    else: raise Exception('fake kv: filter ' + f)
            if ok: out.append(r)
        return sorted(out, key=lambda r: r['path'])
    def handle(self, method, url, body, headers):
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(url).query); pref = headers.get('prefer', '')
        cols = [c for c in (qs.get('select', ['*'])[0]).split(',')]
        shape = lambda rs: [r if cols == ['*'] else {c: r[c] for c in cols if c in r} for r in rs]
        if method == 'GET':
            rs = self.match(qs); off = int(qs.get('offset', ['0'])[0]); lim = int(qs.get('limit', ['1000'])[0])
            return 200, shape(rs[off:off + lim])
        if method == 'POST':
            rows = json.loads(body); rows = rows if isinstance(rows, list) else [rows]
            for r in rows:
                if r['path'] in self.rows and 'merge-duplicates' not in pref:
                    return 409, {'code': '23505', 'message': 'duplicate key value violates unique constraint', 'details': None, 'hint': None}
            for r in rows: self.put(r['path'], r.get('data'), r['updated_at']); self.log.append(('set', r['path']))
            return 201, shape([self.rows[r['path']] for r in rows]) if 'return=representation' in pref else []
        if method == 'PATCH':
            rs = self.match(qs); d = json.loads(body)
            for r in rs: r.update({k: v for k, v in d.items() if k in ('data', 'updated_at')}); self.log.append(('set', r['path']))
            return 200, shape(rs) if 'return=representation' in pref else []
        if method == 'DELETE':
            rs = self.match(qs)
            for r in rs: self.rows.pop(r['path']); self.log.append(('del', r['path']))
            return 200, shape(rs) if 'return=representation' in pref else []
        return 405, {}
