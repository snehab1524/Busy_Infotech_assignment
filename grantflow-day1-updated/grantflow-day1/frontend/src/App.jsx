import { useEffect, useState } from 'react';
import {
  Activity, Bell, BriefcaseBusiness, ChartNoAxesCombined, ChevronDown,
  CircleDollarSign, ClipboardCheck, FileText, FolderKanban, LayoutDashboard,
  LifeBuoy, Search, Settings, ShieldCheck, Users, WalletCards
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const navigation = [
  { label: 'Overview', icon: LayoutDashboard, active: true },
  { label: 'Applications', icon: FileText },
  { label: 'Reviewers', icon: Users },
  { label: 'Assignments', icon: ClipboardCheck },
  { label: 'Reports', icon: ChartNoAxesCombined }
];

function App() {
  const [apiStatus, setApiStatus] = useState('checking');
  const [apiMessage, setApiMessage] = useState('Checking API connection…');

  useEffect(() => {
    let isMounted = true;
    fetch(`${API_URL}/api/health`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'API unavailable');
        return data;
      })
      .then((data) => {
        if (!isMounted) return;
        setApiStatus(data.database === 'connected' ? 'connected' : 'warning');
        setApiMessage(data.message);
      })
      .catch((error) => {
        if (!isMounted) return;
        setApiStatus('offline');
        setApiMessage(error.message || 'Could not reach the API.');
      });

    return () => { isMounted = false; };
  }, []);

  const cards = [
    { label: 'Open applications', value: '—', note: 'Application data will appear here', icon: FolderKanban },
    { label: 'Overdue reviews', value: '—', note: 'Tracked from reviewer due dates', icon: Bell },
    { label: 'Ready for decision', value: '—', note: 'Requires 3 completed reviews', icon: ShieldCheck },
    { label: 'Requested this month', value: '—', note: 'Exact amounts from applications', icon: WalletCards }
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><CircleDollarSign size={21} /></div>
          <div><div className="brand-name">GrantFlow</div><div className="brand-caption">FUNDING WORKSPACE</div></div>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <nav className="nav-list" aria-label="Main navigation">
          {navigation.map(({ label, icon: Icon, active }) => (
            <a className={`nav-item ${active ? 'active' : ''}`} href="#" key={label} onClick={(event) => event.preventDefault()}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {label === 'Applications' && <span className="nav-count">—</span>}
            </a>
          ))}
        </nav>

        <div className="workspace-label tools-label">MANAGE</div>
        <nav className="nav-list" aria-label="Management navigation">
          <a className="nav-item" href="#" onClick={(event) => event.preventDefault()}><Activity size={18} /><span>Activity history</span></a>
          <a className="nav-item" href="#" onClick={(event) => event.preventDefault()}><Settings size={18} /><span>Settings</span></a>
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><LifeBuoy size={17} /></div><div><strong>Need a hand?</strong><span>Workspace guide</span></div></div>
          <div className="profile-row"><div className="avatar">PO</div><div className="profile-copy"><strong>Program Officer</strong><span>Demo workspace</span></div><ChevronDown size={16} className="profile-chevron" /></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>Overview</strong></div>
          <div className="topbar-actions"><button className="icon-button" aria-label="Search"><Search size={18} /></button><button className="icon-button notification-button" aria-label="Notifications"><Bell size={18} /><i /></button><div className="topbar-avatar">PO</div></div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div><div className="eyebrow">GRANT REVIEW WORKSPACE</div><h1>Your workspace</h1><p>Here’s an overview of your grant review workspace.</p></div>
            <button className="primary-button" disabled><BriefcaseBusiness size={16} /> New application <span className="coming-soon">Coming soon</span></button>
          </section>

          <section className="setup-notice">
            <div className="notice-icon"><Activity size={19} /></div>
            <div className="notice-copy"><strong>Day 1 · Foundation is being set up</strong><span>This workspace is the starting point. Application data and live metrics will appear as the modules are built.</span></div>
            <span className={`connection-pill ${apiStatus}`}><i />{apiStatus === 'connected' ? 'API & database connected' : apiStatus === 'warning' ? 'Database warning' : apiStatus === 'offline' ? 'API offline' : 'Checking connection'}</span>
          </section>

          <section className="section-heading"><div><h2>At a glance</h2><p>Key indicators across your funding rounds</p></div><span className="period-label">Current month <ChevronDown size={14} /></span></section>
          <section className="stat-grid">
            {cards.map(({ label, value, note, icon: Icon }) => <article className="stat-card" key={label}><div className="stat-top"><span>{label}</span><div className="stat-icon"><Icon size={18} /></div></div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></article>)}
          </section>

          <section className="content-grid">
            <article className="panel status-panel"><div className="panel-heading"><div><h2>Applications by status</h2><p>Track progress through the review lifecycle</p></div><span className="muted-tag">Live data pending</span></div><div className="empty-chart"><div className="empty-chart-icon"><ChartNoAxesCombined size={23} /></div><strong>Your application pipeline will show here</strong><span>Once applications are added, you’ll see their status distribution.</span></div><div className="status-legend"><span><i className="dot submitted" />Submitted</span><span><i className="dot assigned" />Assigned</span><span><i className="dot review" />Under review</span><span><i className="dot decided" />Decided</span></div></article>
            <article className="panel rounds-panel"><div className="panel-heading"><div><h2>Funding rounds</h2><p>Application volume by round</p></div><button className="more-button" aria-label="More options">···</button></div><div className="round-empty"><div className="round-illustration"><CircleDollarSign size={28} /></div><strong>No funding rounds yet</strong><span>Funding round summaries will appear here.</span></div></article>
          </section>

          <section className="panel activity-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>A transparent record of changes in your workspace</p></div><button className="text-button" disabled>View activity <span>→</span></button></div><div className="activity-empty"><div className="activity-line-icon"><Activity size={18} /></div><div><strong>Activity will appear here</strong><span>Application creation, reviewer assignments and status changes will be recorded in the timeline.</span></div></div></section>

          <footer className="footer"><span>© 2026 GrantFlow · Grant application review management</span><span className="api-footnote" title={apiMessage}>System status: {apiStatus === 'connected' ? 'Connected' : apiStatus === 'checking' ? 'Checking' : 'Not connected'}</span></footer>
        </div>
      </main>
    </div>
  );
}

export default App;
