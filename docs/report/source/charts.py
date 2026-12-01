"""Charts and summary numbers for the report, computed only from load-tests/results/local/*."""
import csv, json, pathlib, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

RES = pathlib.Path.home() / 'Desktop/event-ticket-booking/load-tests/results/local'
ARCHIVE = RES.parent / 'local-archive'


def D(run):
    return ARCHIVE / run if (ARCHIVE / run).exists() else RES / run
OUT = pathlib.Path(sys.argv[1])
ONE, TWO, THREE = '#338ced', '#e76624', '#00a888'  # validated categorical order
INK, MUTED, GRID = '#17140f', '#6b6458', '#e3dccf'
plt.rcParams.update({'font.family': 'Helvetica', 'font.size': 9, 'axes.edgecolor': MUTED, 'axes.labelcolor': INK, 'xtick.color': MUTED,
                     'ytick.color': MUTED, 'axes.grid': True, 'grid.color': GRID, 'grid.linewidth': 0.6, 'axes.spines.top': False,
                     'axes.spines.right': False, 'axes.titlesize': 10, 'axes.titleweight': 'bold', 'axes.titlelocation': 'left', 'legend.frameon': False})


def rows(path):
    return list(csv.DictReader(open(path))) if path.exists() else []


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def summary(run):
    d = D(run)
    if not d.exists():
        return None
    st = {r['Name']: r for r in rows(d / 'locust_stats.csv')}
    agg = st['Aggregated']
    real_fail = sum(int(r['Failure Count']) for r in st.values() if r['Name'] != 'Aggregated')
    inst = {r['instance_id']: r for r in rows(d / 'per-instance.csv')}
    integ = rows(d / 'integrity.csv')[0]
    reg = st.get('/api/auth/register', {})
    holds_ok = int(st.get('/api/holds', {}).get('Request Count', 0))
    holds_409 = int(st.get('/api/holds [expected 409]', {}).get('Request Count', 0))
    return {
        'run': run, 'requests': int(agg['Request Count']), 'failures': real_fail, 'rps': round(float(agg['Requests/s']), 1),
        'p50': num(agg['50%']), 'p95': num(agg['95%']), 'p99': num(agg['99%']), 'avg': round(float(agg['Average Response Time']), 1),
        'reg_p95': num(reg.get('95%')), 'reg_p50': num(reg.get('50%')),
        'holds_ok': holds_ok, 'holds_409': holds_409,
        'instances': {k: {'requests': int(v['requests']), 'errors_5xx': int(v['errors_5xx']), 'avg_ms': float(v['avg_ms'])} for k, v in inst.items()},
        'bookings': int(integ['bookings']), 'seats_sold': int(integ['seats_sold']), 'duplicate_seats': int(integ['duplicate_seats']),
        'refused': int(integ['refused_attempts']),
    }


def history(run):
    """Seconds since start, requests/s, failures/s, p95 (ms) from the Aggregated history rows."""
    h = [r for r in rows(D(run) / 'locust_stats_history.csv') if r['Name'] == 'Aggregated']
    t0 = int(h[0]['Timestamp'])
    return [(int(r['Timestamp']) - t0, float(r['Requests/s']), float(r['Failures/s']), num(r['95%'])) for r in h]


def cpu(run):
    """{container: [(seconds since start, cpu%)]} — docker reports % of one core."""
    out, t0 = {}, None
    for r in rows(D(run) / 'cpu.csv'):
        t = int(r['epoch']); t0 = t0 or t
        out.setdefault(r['container'].replace('houseful-', '').replace('-1', '', 1) if r['container'].startswith('houseful-api') else 'mysql', []).append((t - t0, float(r['cpu_percent'])))
    return out


def events(run):
    ev = [l.split(',', 1) for l in (D(run) / 'events.csv').read_text().split('\n') if l]
    t0 = int(ev[0][0])
    return [(int(t) - t0, name) for t, name in ev[1:]]


def smooth(xs, k=5):
    return [sum(xs[max(0, i - k + 1): i + 1]) / len(xs[max(0, i - k + 1): i + 1]) for i in range(len(xs))]


def save(fig, name):
    fig.savefig(OUT / name, dpi=220, bbox_inches='tight', facecolor='white')
    plt.close(fig)


S = {r: summary(r) for r in ['fixed-1x-a', 'fixed-1x-b', 'fixed-1x-c', 'scaled-2x-a', 'scaled-2x-b', 'scaled-2x-c', 'burst-1x', 'burst-2x', 'failover', 'failover-before-nginx-fix', 'contention']}
S = {k: v for k, v in S.items() if v}
json.dump(S, open(OUT / 'summary.json', 'w'), indent=1)

# 1. Latency over time, steady flash-sale load: 1 vs 2 servers (same y-scale, one axis)
for tag, (r1, r2) in {'steady': ('fixed-1x-a', 'scaled-2x-a'), 'burst': ('burst-1x', 'burst-2x')}.items():
    if r1 not in S or r2 not in S:
        continue
    fig, ax = plt.subplots(figsize=(7.2, 2.6))
    for run, color, label in [(r1, ONE, '1 API server'), (r2, TWO, '2 API servers behind nginx')]:
        h = [x for x in history(run) if x[3] is not None]
        ax.plot([x[0] for x in h], smooth([x[3] for x in h]), color=color, lw=2, label=label)
    ax.set_ylabel('p95 response time (ms)'); ax.set_xlabel('seconds since test start'); ax.set_ylim(bottom=0)
    ax.set_title({'steady': 'Steady sale: p95 response time', 'burst': 'Sign-up burst: p95 response time'}[tag])
    ax.legend(loc='lower right', bbox_to_anchor=(1, 1.0), ncol=2, borderaxespad=0.2)
    save(fig, f'chart-{tag}-latency.png')

# 2. CPU of the API containers: 1 server vs 2 servers (two panels, shared y)
for tag, (r1, r2) in {'steady': ('fixed-1x-a', 'scaled-2x-a'), 'burst': ('burst-1x', 'burst-2x')}.items():
    if r1 not in S or r2 not in S:
        continue
    fig, axes = plt.subplots(1, 2, figsize=(7.2, 2.4), sharey=True)
    for ax, run, title in [(axes[0], r1, '1 server'), (axes[1], r2, '2 servers')]:
        c = cpu(run)
        for name, color in [('api-1', ONE), ('api-2', TWO)]:
            pts = c.get(name, [])
            if pts and max(v for _, v in pts) > 1:
                ax.plot([t for t, _ in pts], smooth([v for _, v in pts], 3), color=color, lw=1.8, label=name)
        ax.axhline(100, color=MUTED, lw=0.8, ls='--'); ax.set_title(title); ax.set_xlabel('seconds since test start'); ax.legend(loc='lower right', bbox_to_anchor=(1, 1.0), ncol=2, borderaxespad=0.2)
    axes[0].set_ylabel('CPU (% of its 1-core cap)'); axes[0].set_ylim(0, 125)
    save(fig, f'chart-{tag}-cpu.png')

# 3. Traffic share per server in the two-server runs
share_runs = [r for r in ['scaled-2x-a', 'scaled-2x-b', 'scaled-2x-c', 'burst-2x', 'contention', 'failover'] if r in S and len(S[r]['instances']) == 2]
if share_runs:
    fig, ax = plt.subplots(figsize=(7.2, 0.45 * len(share_runs) + 0.8))
    for i, r in enumerate(share_runs):
        inst = S[r]['instances']; tot = sum(v['requests'] for v in inst.values())
        a1, a2 = inst['api-1']['requests'] / tot * 100, inst['api-2']['requests'] / tot * 100
        ax.barh(i, a1, color=ONE, height=0.6, edgecolor='white', linewidth=2)
        ax.barh(i, a2, left=a1, color=TWO, height=0.6, edgecolor='white', linewidth=2)
        ax.text(a1 / 2, i, f'api-1  {a1:.1f}%', ha='center', va='center', color='white', fontsize=8.5, fontweight='bold')
        ax.text(a1 + a2 / 2, i, f'api-2  {a2:.1f}%', ha='center', va='center', color='white', fontsize=8.5, fontweight='bold')
    ax.set_yticks(range(len(share_runs)), share_runs); ax.invert_yaxis(); ax.set_xlim(0, 100); ax.set_xlabel('share of API requests (%)')
    ax.grid(axis='y', visible=False); ax.set_title('How nginx shared the requests between the two servers')
    save(fig, 'chart-split.png')

# 4. Failover: before and after the nginx fix (throughput and failures), with the stop/start of api-2 marked
runs = [r for r in ['failover-before-nginx-fix', 'failover'] if r in S]
if runs:
    fig, axes = plt.subplots(len(runs), 1, figsize=(7.2, 2.1 * len(runs) + 0.3), sharex=True, sharey=True)
    axes = axes if len(runs) > 1 else [axes]
    for ax, run in zip(axes, runs):
        h = history(run)
        ax.plot([x[0] for x in h], smooth([x[1] for x in h], 3), color=ONE, lw=2, label='requests/s')
        ax.plot([x[0] for x in h], [x[2] for x in h], color='#dc3c3d', lw=1.6, label='failed requests/s')
        ax.set_title('Before the fix (default 60 s connect timeout)' if 'before' in run else 'After the fix (1 s connect timeout, retry on the other server)')
        ax.set_ylabel('per second'); ax.set_ylim(0, 170)
        for t, name in events(run):
            if name in ('stop api-2', 'start api-2'):
                ax.axvline(t, color=MUTED, lw=1, ls='--')
                stop = name.startswith('stop')
                ax.text(t - 2 if stop else t + 2, 165, 'api-2 stopped' if stop else 'api-2 started', fontsize=8, color=INK, ha='right' if stop else 'left', va='top')
    axes[0].legend(loc='lower right'); axes[-1].set_xlabel('seconds since test start')
    save(fig, 'chart-failover.png')

# 5. Outlier analysis: database CPU in two identical two-server runs
if 'scaled-2x-a' in S and 'scaled-2x-b' in S:
    fig, ax = plt.subplots(figsize=(7.2, 2.3))
    for run, color in [('scaled-2x-a', ONE), ('scaled-2x-b', TWO)]:
        pts = cpu(run).get('mysql', [])
        ax.plot([t for t, _ in pts], [v for _, v in pts], color=color, lw=1.6, label=run)
    ax.set_ylabel('CPU (% of one core)'); ax.set_xlabel('seconds since test start'); ax.set_ylim(bottom=0)
    ax.set_title('MySQL CPU, two identical runs'); ax.legend(loc='lower right', bbox_to_anchor=(1, 1.0), ncol=2, borderaxespad=0.2)
    save(fig, 'chart-outlier.png')

print(json.dumps({k: {x: v[x] for x in ('requests', 'failures', 'rps', 'p50', 'p95', 'p99', 'reg_p95', 'bookings', 'duplicate_seats', 'instances')} for k, v in S.items()}, indent=0))
