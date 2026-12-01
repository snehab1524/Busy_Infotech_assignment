import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { api, apiBlob, getToken, setToken } from "./api";

type User = { id: string; name: string; email: string; role: "ADMIN" | "PROGRAM_OFFICER" | "REVIEWER" };
type Application = {
  id: string;
  referenceCode: string;
  title: string;
  organization: string;
  status: string;
  requestedAmount: string;
  assignments?: Assignment[];
};
type Page<T> = { items: T[]; page: number; pageSize: number; total: number; pages: number };
type Criterion = { id: string; name: string; description?: string; weight: number; maxScore: number };
type Review = {
  id: string;
  score: number | null;
  recommendation: string | null;
  strengths: string | null;
  concerns: string | null;
  comments: string | null;
  status: string;
  scores?: Array<{ criterionId: string; score: number; comments?: string | null }>;
};
type Assignment = {
  id: string;
  status: string;
  dueAt?: string | null;
  reviewer?: { id: string; name: string; email: string };
  application?: { id: string; referenceCode: string; title: string; organization: string; status: string };
  review?: Review | null;
};
type ApplicationDetail = Application & {
  summary: string;
  objectives?: string | null;
  proposedSolution?: string | null;
  expectedOutcomes?: string | null;
  location?: string | null;
  applicant?: { id: string; name: string; email: string };
  fundingRound?: { id: string; name: string; criteria: Criterion[] };
  assignments: Assignment[];
  comments: Array<{ id: string; body: string; isInternal: boolean; author: { name: string; role: string }; createdAt: string }>;
  timeline: Array<{ id: string; event: string; detail?: string | null; createdAt: string }>;
  documents: Array<{ id: string; originalName: string; contentType: string; sizeBytes: number; createdAt: string }>;
  decision?: { decision: string; rationale: string } | null;
};
type DecisionHistory = { id: string; decision: string; rationale: string; decidedAt: string; decidedBy: { name: string; role: string } };

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const result = await api<{ accessToken: string; refreshToken: string; user: User }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      setToken(result.accessToken);
      localStorage.setItem("refreshToken", result.refreshToken);
      onLogin(result.user);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return <main className="login">
    <form className="panel loginbox" onSubmit={submit}>
      <div className="eyebrow">GRANT MANAGEMENT PLATFORM</div>
      <h1>Welcome back</h1>
      <p className="muted">Sign in to your review workspace.</p>
      <label>Email<input value={email} onChange={event => setEmail(event.target.value)} type="email" autoComplete="username" required /></label>
      <label>Password<input value={password} onChange={event => setPassword(event.target.value)} type="password" autoComplete="current-password" required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={submitting}>{submitting ? "Signing in…" : "Sign in"}</button>
    </form>
  </main>;
}

function Notifications() {
  const [items, setItems] = useState<Array<{ id: string; message: string; readAt: string | null; createdAt: string }>>([]);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    api<typeof items>("/notifications")
      .then(setItems)
      .catch(reason => setError((reason as Error).message));
  }, []);
  const unread = items.filter(item => !item.readAt).length;
  async function markAllRead() {
    try {
      await api("/notifications/read-all", { method: "PATCH" });
      setItems(current => current.map(item => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  async function markRead(id: string) {
    try {
      await api(`/notifications/${id}/read`, { method: "PATCH" });
      setItems(current => current.map(item => item.id === id ? { ...item, readAt: new Date().toISOString() } : item));
    } catch (reason) { setError((reason as Error).message); }
  }
  return <div className="notification-tools">
    <button className="text-button" onClick={() => setOpen(value => !value)} aria-expanded={open}>Notifications ({unread})</button>
    {open && <div className="notification-menu">
      {unread > 0 && <button className="text-button" onClick={() => void markAllRead()}>Mark all read</button>}
      {items.length ? items.map(item => <article className={item.readAt ? "notification-item read" : "notification-item"} key={item.id}>
        <p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString()}</small>
        {!item.readAt && <button className="text-button" onClick={() => void markRead(item.id)}>Mark read</button>}
      </article>) : <p className="muted">No notifications.</p>}
    </div>}
    {error && <span className="error">{error}</span>}
  </div>;
}

function Shell({ user, onLogout, children }: { user: User; onLogout: () => void; children: ReactNode }) {
  const staff = user.role !== "REVIEWER";
  return <div className="layout">
    <aside>
      <div className="brand">G<span>R</span><small>Grant Review</small></div>
      <nav>
        <Link to="/">Overview</Link>
        <Link to="/applications">Applications</Link>
        <Link to="/assignments">{staff ? "Assignments" : "My reviews"}</Link>
        {staff && <Link to="/management">Users & programs</Link>}
        {staff && <Link to="/reports">Reports</Link>}
      </nav>
      <div className="profile">
        <b>{user.name}</b>
        <small>{user.role.replace("_", " ")}</small>
        <button className="ghost" onClick={onLogout}>Sign out</button>
      </div>
    </aside>
    <main className="content">
      <header>
        <div><div className="eyebrow">GRANT REVIEW WORKSPACE</div><h1>Grant application review</h1></div>
        <div className="header-tools"><Notifications /><div className="userpill">{user.name}</div></div>
      </header>
      {children}
    </main>
  </div>;
}

function Dashboard({ user }: { user: User }) {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [tasks, setTasks] = useState<Assignment[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Record<string, number>>("/reports/summary").then(setStats).catch(reason => setError((reason as Error).message));
    if (user.role === "REVIEWER") {
      api<Page<Assignment>>("/reviews/assignments?pageSize=5")
        .then(result => setTasks(result.items))
        .catch(reason => setError((reason as Error).message));
    }
  }, [user.role]);
  const cards = user.role === "REVIEWER"
    ? [["My assignments", stats?.assignments], ["Pending reviews", stats?.underReview], ["Submitted reviews", stats?.reviews]]
    : [["Total applications", stats?.total], ["Submitted", stats?.submitted], ["Under review", stats?.underReview], ["Approved", stats?.approved], ["Reviews completed", stats?.reviews]];
  return <>
    <section className="welcome">
      <div><div className="eyebrow">{user.role === "REVIEWER" ? "REVIEWER WORKSPACE" : "PROGRAM OPERATIONS"}</div><h2>{user.role === "REVIEWER" ? "Your review queue, at a glance." : "Good work starts with a clear view."}</h2><p>Track submissions, reviewer activity and funding decisions in one place.</p></div>
      <Link className="buttonlink" to={user.role === "REVIEWER" ? "/assignments" : "/applications"}>{user.role === "REVIEWER" ? "Open my reviews →" : "View applications →"}</Link>
    </section>
    {error && <p className="error" role="alert">{error}</p>}
    <section className="stats">
      {cards.map(([label, value]) => <article className="stat" key={label}><span>{label}</span><strong>{value ?? "—"}</strong></article>)}
    </section>
    {user.role === "REVIEWER" ? <section className="panel">
      <div className="sectionhead"><div><h2>Recent review assignments</h2><p className="muted">Open an assignment to complete or continue your review.</p></div></div>
      {tasks.length ? <div className="task-list">{tasks.map(task => <Link className="task-row" key={task.id} to={`/applications/${task.application?.id}`}>
        <span><b>{task.application?.referenceCode}</b> {task.application?.title}</span><span className="status">{task.status.replace("_", " ")}</span>
      </Link>)}</div> : <p className="muted empty">No review assignments yet.</p>}
    </section> : <section className="panel">
      <div className="sectionhead"><div><h2>Review workflow</h2><p className="muted">Applications move through persisted review and decision stages.</p></div></div>
      <div className="steps">{["Intake", "Screening", "Reviewer assignment", "Scoring & review", "Funding decision"].map((stage, index) => <div key={stage}><span>{String(index + 1).padStart(2, "0")}</span><b>{stage}</b></div>)}</div>
    </section>}
  </>;
}

function Applications({ user }: { user: User }) {
  const [page, setPage] = useState<Page<Application>>({ items: [], page: 1, pageSize: 25, total: 0, pages: 0 });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [programs, setPrograms] = useState<Array<{ id: string; name: string }>>([]);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load(pageNumber = 1) {
    try {
      const params = new URLSearchParams({ page: String(pageNumber), pageSize: "25" });
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      setPage(await api<Page<Application>>(`/applications?${params}`));
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  useEffect(() => { void load(); }, [status]);
  useEffect(() => {
    if (user.role !== "REVIEWER") api<Array<{ id: string; name: string }>>("/admin/programs").then(setPrograms).catch(reason => setError((reason as Error).message));
  }, [user.role]);

  async function createApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    try {
      await api("/applications", { method: "POST", body: JSON.stringify({
        referenceCode: form.get("referenceCode"),
        title: form.get("title"),
        organization: form.get("organization"),
        summary: form.get("summary"),
        requestedAmount: Number(form.get("requestedAmount")),
        fundingRoundId: form.get("fundingRoundId")
      }) });
      setCreating(false);
      formElement.reset();
      await load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel">
    <div className="sectionhead">
      <div><h2>Applications</h2><p className="muted">Search, filter and open grant applications.</p></div>
      <div className="toolbar">
        <input aria-label="Search applications" placeholder="Search title, organization, reference" value={q} onChange={event => setQ(event.target.value)} onKeyDown={event => event.key === "Enter" && void load(1)} />
        <select aria-label="Filter by status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {["DRAFT", "SUBMITTED", "SCREENING", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED", "DECISION_PENDING", "REVISION_REQUESTED", "APPROVED", "REJECTED", "WITHDRAWN", "ARCHIVED"].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
        </select>
        <button onClick={() => void load(1)}>Search</button>
        {user.role !== "REVIEWER" && <button className="primary" onClick={() => setCreating(value => !value)}>{creating ? "Cancel" : "New application"}</button>}
      </div>
    </div>
    {creating && <form className="form-grid create-form" onSubmit={createApplication}>
      <label>Reference<input name="referenceCode" minLength={4} maxLength={40} required /></label>
      <label>Title<input name="title" minLength={3} maxLength={200} required /></label>
      <label>Organization<input name="organization" minLength={2} required /></label>
      <label>Funding program<select name="fundingRoundId" required defaultValue=""><option value="" disabled>Select a program</option>{programs.map(program => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label>
      <label>Requested amount<input name="requestedAmount" type="number" min="0.01" step="0.01" required /></label>
      <label className="wide">Summary<textarea name="summary" minLength={10} maxLength={10000} required /></label>
      <button className="primary" disabled={saving}>{saving ? "Creating…" : "Create application"}</button>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="tablewrap"><table><thead><tr><th>Reference</th><th>Application</th><th>Organization</th><th>Status</th><th>Requested</th><th>Reviewers</th></tr></thead>
      <tbody>{page.items.map(application => <tr key={application.id}>
        <td className="ref"><Link to={`/applications/${application.id}`}>{application.referenceCode}</Link></td>
        <td><Link className="table-link" to={`/applications/${application.id}`}><b>{application.title}</b></Link></td>
        <td>{application.organization}</td><td><span className="status">{application.status.replaceAll("_", " ")}</span></td>
        <td>₹{Number(application.requestedAmount).toLocaleString("en-IN")}</td><td>{application.assignments?.length ?? 0}</td>
      </tr>)}</tbody></table>
      {!page.items.length && !error && <p className="muted empty">No applications found.</p>}
    </div>
    <div className="pagination"><span className="muted">{page.total} applications · Page {page.page} of {Math.max(page.pages, 1)}</span>
      <div><button disabled={page.page <= 1} onClick={() => void load(page.page - 1)}>Previous</button><button disabled={page.page >= page.pages} onClick={() => void load(page.page + 1)}>Next</button></div>
    </div>
  </section>;
}

function AssignmentList({ user }: { user: User }) {
  const [items, setItems] = useState<Assignment[]>([]);
  const [reviewers, setReviewers] = useState<Array<{ id: string; name: string; email: string; currentWorkload: number; reviewerProfile?: { maxWorkload: number; available: boolean } | null }>>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const result = await api<Page<Assignment>>("/reviews/assignments?pageSize=100");
      setItems(result.items);
    } catch (reason) {
      setMessage((reason as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
    if (user.role !== "REVIEWER") {
      api<Array<{ id: string; name: string; email: string; currentWorkload: number; reviewerProfile?: { maxWorkload: number; available: boolean } | null }>>("/reviews/reviewers").then(setReviewers).catch(reason => setMessage((reason as Error).message));
      api<Page<Application>>("/applications?pageSize=100").then(result => setApplications(result.items)).catch(reason => setMessage((reason as Error).message));
    }
  }, [user.role]);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api("/reviews/assignments", { method: "POST", body: JSON.stringify({ applicationId: form.get("applicationId"), reviewerId: form.get("reviewerId"), dueAt: form.get("dueAt") ? new Date(String(form.get("dueAt"))).toISOString() : undefined }) });
      setMessage("Reviewer assigned.");
      formElement.reset();
      await load();
    } catch (reason) {
      setMessage((reason as Error).message);
    }
  }

  async function accept(id: string) {
    try {
      await api(`/reviews/assignments/${id}/accept`, { method: "POST" });
      await load();
      setMessage("Assignment accepted.");
    } catch (reason) {
      setMessage((reason as Error).message);
    }
  }

  return <div className="page-stack">
    {user.role !== "REVIEWER" && <section className="panel">
      <h2>Assign reviewers</h2><p className="muted">Capacity, availability, duplicate assignment and conflict checks run in the API.</p>
      <form className="form-grid" onSubmit={assign}>
        <label>Application<select name="applicationId" required defaultValue=""><option value="" disabled>Choose an application</option>{applications.map(app => <option key={app.id} value={app.id}>{app.referenceCode} — {app.title}</option>)}</select></label>
        <label>Reviewer<select name="reviewerId" required defaultValue=""><option value="" disabled>Choose an available reviewer</option>{reviewers.map(reviewer => <option key={reviewer.id} value={reviewer.id} disabled={reviewer.reviewerProfile?.available === false || reviewer.currentWorkload >= (reviewer.reviewerProfile?.maxWorkload ?? 5)}>{reviewer.name} · {reviewer.currentWorkload}/{reviewer.reviewerProfile?.maxWorkload ?? 5}</option>)}</select></label>
        <label>Review deadline<input name="dueAt" type="datetime-local" /></label>
        <button className="primary">Assign reviewer</button>
      </form>
    </section>}
    <section className="panel">
      <div className="sectionhead"><div><h2>{user.role === "REVIEWER" ? "My review assignments" : "Reviewer assignments"}</h2><p className="muted">Review status and deadlines are tracked for each assignment.</p></div></div>
      {message && <p className={message.endsWith(".") ? "success" : "error"} role="status">{message}</p>}
      {loading ? <p className="muted">Loading assignments…</p> : items.length ? <div className="task-list">{items.map(assignment => <article className="task-row" key={assignment.id}>
        <div><b>{assignment.application?.referenceCode} · {assignment.application?.title}</b><small>{assignment.reviewer?.name || "Assigned reviewer"}{assignment.dueAt ? ` · Due ${new Date(assignment.dueAt).toLocaleString()}` : ""}</small></div>
        <span className="status">{assignment.status.replaceAll("_", " ")}</span>
        <div className="inline-actions"><Link className="buttonlink compact" to={`/applications/${assignment.application?.id}`}>Open</Link>{user.role === "REVIEWER" && assignment.status === "INVITED" && <button onClick={() => void accept(assignment.id)}>Accept</button>}</div>
      </article>)}</div> : <p className="muted empty">No assignments found.</p>}
    </section>
  </div>;
}

function ReviewEditor({ assignment, criteria, onSaved }: { assignment: Assignment; criteria: Criterion[]; onSaved: () => void }) {
  const saved = assignment.review;
  const [score, setScore] = useState(String(saved?.score ?? ""));
  const [recommendation, setRecommendation] = useState(saved?.recommendation ?? "");
  const [strengths, setStrengths] = useState(saved?.strengths ?? "");
  const [concerns, setConcerns] = useState(saved?.concerns ?? "");
  const [comments, setComments] = useState(saved?.comments ?? "");
  const [criterionScores, setCriterionScores] = useState<Record<string, string>>(() =>
    Object.fromEntries((saved?.scores ?? []).map(item => [item.criterionId, String(item.score)]))
  );
  const [message, setMessage] = useState("");

  async function save(submit: boolean) {
    try {
      const payload: Record<string, unknown> = {};
      if (criteria.length) {
        const values = criteria.filter(criterion => criterionScores[criterion.id] !== undefined && criterionScores[criterion.id] !== "");
        if (values.length) payload.scores = values.map(criterion => ({ criterionId: criterion.id, score: Number(criterionScores[criterion.id]) }));
      } else if (score !== "") payload.score = Number(score);
      if (recommendation) payload.recommendation = recommendation;
      if (strengths) payload.strengths = strengths;
      if (concerns) payload.concerns = concerns;
      if (comments) payload.comments = comments;
      if (submit && criteria.length && criteria.some(criterion => criterionScores[criterion.id] === undefined || criterionScores[criterion.id] === "")) {
        setMessage("Enter a score for every evaluation criterion.");
        return;
      }
      await api(submit ? `/reviews/assignments/${assignment.id}/submit` : `/reviews/assignments/${assignment.id}/draft`, {
        method: submit ? "POST" : "PUT",
        body: JSON.stringify(payload)
      });
      setMessage(submit ? "Review submitted. Submitted reviews are locked." : "Draft saved.");
      onSaved();
    } catch (reason) {
      setMessage((reason as Error).message);
    }
  }

  if (saved?.status === "SUBMITTED") return <section className="subpanel"><h3>Submitted review</h3><p><b>Score:</b> {saved.score ?? "—"} · <b>Recommendation:</b> {saved.recommendation?.replaceAll("_", " ")}</p><p><b>Strengths:</b> {saved.strengths}</p><p><b>Concerns:</b> {saved.concerns}</p><p><b>Comments:</b> {saved.comments}</p></section>;

  return <section className="subpanel">
    <h3>{saved?.status === "DRAFT" ? "Continue review draft" : "Evaluation"}</h3>
    <div className="form-grid">
      {criteria.length ? criteria.map(criterion => <label key={criterion.id}>{criterion.name} · weight {criterion.weight}<input type="number" min="0" max={criterion.maxScore} value={criterionScores[criterion.id] ?? ""} onChange={event => setCriterionScores(current => ({ ...current, [criterion.id]: event.target.value }))} /></label>)
        : <label>Score (0–100)<input type="number" min="0" max="100" value={score} onChange={event => setScore(event.target.value)} /></label>}
      <label>Recommendation<select value={recommendation} onChange={event => setRecommendation(event.target.value)}><option value="">Choose recommendation</option>{["STRONGLY_RECOMMEND", "RECOMMEND", "NEUTRAL", "DO_NOT_RECOMMEND"].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
      <label>Strengths<textarea value={strengths} onChange={event => setStrengths(event.target.value)} /></label>
      <label>Concerns<textarea value={concerns} onChange={event => setConcerns(event.target.value)} /></label>
      <label className="wide">Comments<textarea value={comments} onChange={event => setComments(event.target.value)} /></label>
    </div>
    {message && <p className={message.includes("saved") || message.includes("submitted") ? "success" : "error"} role="status">{message}</p>}
    <div className="inline-actions"><button onClick={() => void save(false)}>Save draft</button><button className="primary" onClick={() => void save(true)}>Submit review</button></div>
  </section>;
}

function ApplicationDetail({ user }: { user: User }) {
  const { id = "" } = useParams();
  const [application, setApplication] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [comment, setComment] = useState("");
  const [internalComment, setInternalComment] = useState(false);
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [conflictReason, setConflictReason] = useState("");
  const [decision, setDecision] = useState("");
  const [decisionRationale, setDecisionRationale] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState(false);
  const [decisionHistory, setDecisionHistory] = useState<DecisionHistory[]>([]);
  const [report, setReport] = useState<{ averageScore: number | null; scoreRange: { min: number; max: number } | null } | null>(null);

  async function load() {
    setApplication(null);
    try {
      const details = await api<ApplicationDetail>(`/applications/${id}`);
      setApplication(details);
      setStatus(details.status);
      if (user.role !== "REVIEWER") {
        const [history, individual] = await Promise.all([
          api<DecisionHistory[]>(`/reviews/applications/${id}/decision-history`),
          api<{ averageScore: number | null; scoreRange: { min: number; max: number } | null }>(`/reports/individual/${id}`)
        ]);
        setDecisionHistory(history);
        setReport(individual);
      }
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  useEffect(() => { void load(); }, [id]);

  async function addComment(event: FormEvent) {
    event.preventDefault();
    try {
      await api(`/applications/${id}/comments`, { method: "POST", body: JSON.stringify({ body: comment, isInternal: internalComment }) });
      setComment("");
      setMessage("Comment added.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function changeStatus() {
    try {
      await api(`/applications/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, reason: reason || undefined }) });
      setMessage("Application status updated.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function updateApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api(`/applications/${id}`, { method: "PATCH", body: JSON.stringify({
        title: form.get("title"),
        organization: form.get("organization"),
        summary: form.get("summary"),
        requestedAmount: Number(form.get("requestedAmount"))
      }) });
      setEditing(false);
      setMessage("Application updated.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function submitDecision(event: FormEvent) {
    event.preventDefault();
    try {
      await api(`/reviews/applications/${id}/decision`, { method: "POST", body: JSON.stringify({ decision, rationale: decisionRationale }) });
      setMessage("Funding decision recorded and notifications sent.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function declareConflict(event: FormEvent) {
    event.preventDefault();
    try {
      await api("/reviews/conflicts", { method: "POST", body: JSON.stringify({ applicationId: id, reason: conflictReason }) });
      setConflictReason("");
      setMessage("Conflict declared. This assignment is blocked.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function uploadDocument(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    try {
      await api(`/documents/applications/${id}/documents`, { method: "POST", body: form });
      setFile(null);
      setMessage("Document uploaded.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function removeDocument(documentId: string) {
    if (!window.confirm("Remove this document?")) return;
    try {
      await api(`/documents/${documentId}`, { method: "DELETE" });
      setMessage("Document removed.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function removeApplication() {
    if (!window.confirm("Permanently delete this draft application?")) return;
    try {
      await api(`/applications/${id}`, { method: "DELETE" });
      window.location.assign("/applications");
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function downloadDocument(documentId: string, name: string) {
    try {
      const blob = await apiBlob(`/documents/${documentId}/download`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function acceptAssignment(assignmentId: string) {
    try {
      await api(`/reviews/assignments/${assignmentId}/accept`, { method: "POST" });
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }

  if (error) return <section className="panel"><p className="error" role="alert">{error}</p><Link to="/applications">Back to applications</Link></section>;
  if (!application) return <div className="loading">Loading application…</div>;
  const staff = user.role !== "REVIEWER";
  const ownAssignment = application.assignments.find(assignment => assignment.reviewer?.id === user.id);
  const allReviewsSubmitted = application.assignments.length > 0 && application.assignments.every(assignment => assignment.review?.status === "SUBMITTED");
  return <div className="page-stack">
    <section className="panel">
      <div className="sectionhead"><div><div className="eyebrow">{application.referenceCode}</div><h2>{application.title}</h2><p className="muted">{application.organization} · {application.fundingRound?.name}</p></div><span className="status">{application.status.replaceAll("_", " ")}</span></div>
      <div className="detail-grid"><div><b>Requested amount</b><span>₹{Number(application.requestedAmount).toLocaleString("en-IN")}</span></div><div><b>Applicant</b><span>{application.applicant?.name ?? "—"} · {application.applicant?.email ?? ""}</span></div><div><b>Reviewers</b><span>{application.assignments.length}</span></div><div><b>Decision</b><span>{application.decision?.decision?.replaceAll("_", " ") ?? "Pending"}</span></div></div>
      <p className="detail-copy">{application.summary}</p>
      {application.objectives && <p><b>Objectives:</b> {application.objectives}</p>}
      {application.proposedSolution && <p><b>Proposed solution:</b> {application.proposedSolution}</p>}
      {application.expectedOutcomes && <p><b>Expected outcomes:</b> {application.expectedOutcomes}</p>}
      {editing && staff && <form className="form-grid" onSubmit={updateApplication}>
        <label>Title<input name="title" defaultValue={application.title} minLength={3} required /></label>
        <label>Organization<input name="organization" defaultValue={application.organization} minLength={2} required /></label>
        <label>Requested amount<input name="requestedAmount" type="number" defaultValue={application.requestedAmount} min="0.01" step="0.01" required /></label>
        <label className="wide">Summary<textarea name="summary" defaultValue={application.summary} minLength={10} required /></label>
        <button className="primary">Save changes</button><button type="button" onClick={() => setEditing(false)}>Cancel edit</button>
      </form>}
      {staff && <div className="inline-actions status-controls">
        {!editing && <button onClick={() => setEditing(true)}>Edit application</button>}
        <label>Change status<select value={status} onChange={event => setStatus(event.target.value)}>{["DRAFT", "SUBMITTED", "SCREENING", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED", "DECISION_PENDING", "REVISION_REQUESTED", "APPROVED", "REJECTED", "WITHDRAWN", "ARCHIVED"].map(value => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
        <label>Reason<input value={reason} onChange={event => setReason(event.target.value)} placeholder="Optional status note" /></label>
        <button onClick={() => void changeStatus()}>Update status</button>
        {application.status === "DRAFT" && application.assignments.length === 0 && <button className="danger" onClick={() => void removeApplication()}>Delete draft</button>}
      </div>}
    </section>

    {message && <p className={message.endsWith(".") ? "success" : "error"} role="status">{message}</p>}

    {user.role === "REVIEWER" && ownAssignment && <section className="panel">
      <h2>Your review assignment</h2><p className="muted">Assignment status: {ownAssignment.status.replaceAll("_", " ")}</p>
      {ownAssignment.status === "INVITED" && <button onClick={() => void acceptAssignment(ownAssignment.id)}>Accept assignment</button>}
      {ownAssignment.status !== "DECLINED" && ownAssignment.status !== "COMPLETED" && <>
        <ReviewEditor assignment={ownAssignment} criteria={application.fundingRound?.criteria ?? []} onSaved={() => void load()} />
        <form className="inline-form" onSubmit={declareConflict}><label>Declare conflict of interest<textarea value={conflictReason} onChange={event => setConflictReason(event.target.value)} minLength={5} required /></label><button className="danger">Declare conflict</button></form>
      </>}
    </section>}

    {staff && <section className="panel">
      <h2>Reviewer evaluations</h2>
      {report && <p className="muted">Average score: {report.averageScore?.toFixed(1) ?? "—"}{report.scoreRange ? ` · Range ${report.scoreRange.min}–${report.scoreRange.max}` : ""}</p>}
      {!application.assignments.length && <p className="muted">No reviewers assigned yet.</p>}
      {application.assignments.map(assignment => <article className="review-summary" key={assignment.id}>
        <b>{assignment.reviewer?.name ?? "Reviewer"}</b><span>{assignment.status.replaceAll("_", " ")}</span>
        {assignment.review && <p>Score {assignment.review.score ?? "—"} · {assignment.review.recommendation?.replaceAll("_", " ") ?? "Draft"}</p>}
      </article>)}
      {allReviewsSubmitted && <form className="form-grid" onSubmit={submitDecision}>
        <label>Funding decision<select value={decision} onChange={event => setDecision(event.target.value)} required><option value="">Choose decision</option>{["APPROVED", "REJECTED", "WAITLISTED", "REVISION_REQUESTED"].map(value => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
        <label className="wide">Rationale<textarea value={decisionRationale} onChange={event => setDecisionRationale(event.target.value)} minLength={10} required /></label>
        <button className="primary">Record decision</button>
      </form>}
      <h3>Decision history</h3>
      {decisionHistory.length ? <ol className="timeline">{decisionHistory.map(item => <li key={item.id}><b>{item.decision.replaceAll("_", " ")}</b><span>{item.rationale}</span><small>{item.decidedBy.name} · {new Date(item.decidedAt).toLocaleString()}</small></li>)}</ol> : <p className="muted">No funding decision has been recorded.</p>}
    </section>}

    <section className="panel">
      <div className="sectionhead"><div><h2>Application documents</h2><p className="muted">Private files are available only to staff and assigned reviewers.</p></div></div>
      {staff && <form className="inline-form" onSubmit={uploadDocument}><label>Upload PDF, PNG or JPEG (up to 10 MB)<input type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" onChange={event => setFile(event.target.files?.[0] ?? null)} required /></label><button disabled={!file}>Upload document</button></form>}
      {application.documents.length ? <div className="task-list">{application.documents.map(document => <div className="task-row" key={document.id}><span>{document.originalName} · {(document.sizeBytes / 1024).toFixed(0)} KB</span><div className="inline-actions"><button onClick={() => void downloadDocument(document.id, document.originalName)}>Download</button>{staff && <button className="danger" onClick={() => void removeDocument(document.id)}>Remove</button>}</div></div>)}</div> : <p className="muted">No documents uploaded.</p>}
    </section>

    <section className="panel">
      <h2>Comments & discussion</h2>
      <div className="task-list">{application.comments.map(item => <article className="comment" key={item.id}><b>{item.author.name}</b><small>{new Date(item.createdAt).toLocaleString()}{item.isInternal ? " · Internal" : ""}</small><p>{item.body}</p></article>)}</div>
      <form className="inline-form" onSubmit={addComment}><label>New comment<textarea value={comment} onChange={event => setComment(event.target.value)} minLength={1} maxLength={5000} required /></label>
        {staff && <label className="check-label"><input type="checkbox" checked={internalComment} onChange={event => setInternalComment(event.target.checked)} /> Internal staff-only note</label>}
        <button className="primary">Add comment</button>
      </form>
    </section>

    <section className="panel"><h2>Activity timeline</h2>{application.timeline.length ? <ol className="timeline">{application.timeline.map(item => <li key={item.id}><b>{item.event.replaceAll("_", " ")}</b><span>{item.detail}</span><small>{new Date(item.createdAt).toLocaleString()}</small></li>)}</ol> : <p className="muted">No activity recorded.</p>}</section>
  </div>;
}

function Management() {
  const [users, setUsers] = useState<Array<{ id: string; name: string; email: string; role: string; active: boolean }>>([]);
  const [programs, setPrograms] = useState<Array<{ id: string; name: string; status: string; _count: { applications: number } }>>([]);
  const [selectedProgram, setSelectedProgram] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    try {
      const [userRows, programRows] = await Promise.all([
        api<typeof users>("/admin/users"),
        api<typeof programs>("/admin/programs")
      ]);
      setUsers(userRows);
      setPrograms(programRows);
      if (!selectedProgram && programRows[0]) setSelectedProgram(programRows[0].id);
    } catch (reason) { setMessage((reason as Error).message); }
  }
  useEffect(() => { void load(); }, []);

  async function createReviewer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api("/admin/users", { method: "POST", body: JSON.stringify({
        name: form.get("name"), email: form.get("email"), password: form.get("password"), role: "REVIEWER",
        reviewerProfile: { organization: form.get("organization"), expertise: String(form.get("expertise") || "").split(",").map(value => value.trim()).filter(Boolean) }
      }) });
      formElement.reset();
      setMessage("Reviewer account created.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function createProgram(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api("/admin/programs", { method: "POST", body: JSON.stringify({
        name: form.get("name"), description: form.get("description"),
        opensAt: new Date(String(form.get("opensAt"))).toISOString(),
        closesAt: new Date(String(form.get("closesAt"))).toISOString(),
        budget: Number(form.get("budget")), status: "ACTIVE"
      }) });
      formElement.reset();
      setMessage("Funding program created.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function createCriterion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api(`/admin/programs/${selectedProgram}/criteria`, { method: "POST", body: JSON.stringify({
        name: form.get("name"), description: form.get("description"),
        weight: Number(form.get("weight")), maxScore: Number(form.get("maxScore"))
      }) });
      formElement.reset();
      setMessage("Evaluation criterion added.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function toggleUser(user: typeof users[number]) {
    try {
      await api(`/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ active: !user.active }) });
      setMessage(`${user.name} ${user.active ? "deactivated" : "activated"}.`);
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function setProgramStatus(program: typeof programs[number], status: string) {
    try {
      await api(`/admin/programs/${program.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      setMessage(`${program.name} updated.`);
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }

  return <div className="page-stack">
    <section className="panel"><h2>Reviewer accounts</h2><p className="muted">New reviewer passwords must be at least 12 characters.</p>
      <form className="form-grid" onSubmit={createReviewer}>
        <label>Name<input name="name" minLength={2} required /></label><label>Email<input name="email" type="email" required /></label>
        <label>Initial password<input name="password" type="password" minLength={12} required /></label><label>Organization<input name="organization" /></label>
        <label className="wide">Expertise (comma-separated)<input name="expertise" /></label><button className="primary">Create reviewer</button>
      </form>
      <div className="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th></th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td>{user.name}</td><td>{user.email}</td><td>{user.role.replaceAll("_", " ")}</td><td>{user.active ? "Yes" : "No"}</td><td>{user.role === "REVIEWER" && <button onClick={() => void toggleUser(user)}>{user.active ? "Deactivate" : "Activate"}</button>}</td></tr>)}</tbody></table></div>
    </section>
    <section className="panel"><h2>Funding programs</h2>
      <form className="form-grid" onSubmit={createProgram}>
        <label>Name<input name="name" minLength={3} required /></label><label>Budget<input name="budget" type="number" min="0.01" step="0.01" required /></label>
        <label>Opens<input name="opensAt" type="datetime-local" required /></label><label>Closes<input name="closesAt" type="datetime-local" required /></label>
        <label className="wide">Description<textarea name="description" /></label><button className="primary">Create program</button>
      </form>
      {programs.map(program => <article className="review-summary" key={program.id}><b>{program.name}</b><span>{program.status} · {program._count.applications} applications</span>
        <select value={program.status} onChange={event => void setProgramStatus(program, event.target.value)}>{["DRAFT", "ACTIVE", "PAUSED", "CLOSED", "ARCHIVED"].map(status => <option key={status}>{status}</option>)}</select>
      </article>)}
    </section>
    <section className="panel"><h2>Evaluation criteria</h2>
      <label>Funding program<select value={selectedProgram} onChange={event => setSelectedProgram(event.target.value)}>{programs.map(program => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label>
      <form className="form-grid" onSubmit={createCriterion}>
        <label>Name<input name="name" required /></label><label>Weight<input name="weight" type="number" min="1" max="100" required /></label>
        <label>Maximum score<input name="maxScore" type="number" min="1" max="100" required /></label><label>Description<input name="description" /></label>
        <button className="primary" disabled={!selectedProgram}>Add criterion</button>
      </form>
      {message && <p className={message.endsWith(".") ? "success" : "error"} role="status">{message}</p>}
    </section>
  </div>;
}

function Reports() {
  const [statusCounts, setStatusCounts] = useState<Array<{ status: string; count: number }>>([]);
  const [workload, setWorkload] = useState<Array<{ id: string; name: string; totalAssignments: number; pendingAssignments: number; completedReviews: number; overdueAssignments: number; averageScore: number | null }>>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api<typeof statusCounts>("/reports/applications/status").then(setStatusCounts).catch(reason => setError((reason as Error).message));
    api<typeof workload>("/reports/reviewers/performance").then(setWorkload).catch(reason => setError((reason as Error).message));
  }, []);
  async function download() {
    try {
      const blob = await apiBlob("/reports/applications.csv");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "grant-application-report.csv";
      anchor.click();
      URL.revokeObjectURL(url);
      setError("");
    } catch (reason) { setError((reason as Error).message); }
  }
  return <div className="page-stack">
    <section className="panel"><div className="sectionhead"><div><h2>Reports & exports</h2><p className="muted">Live application and reviewer data from PostgreSQL.</p></div><button className="download" onClick={() => void download()}>Export CSV ↓</button></div>
      {error && <p className="error" role="alert">{error}</p>}
      <h3>Application status</h3><div className="stats">{statusCounts.map(item => <article className="stat" key={item.status}><span>{item.status.replaceAll("_", " ")}</span><strong>{item.count}</strong></article>)}</div>
    </section>
    <section className="panel"><h2>Reviewer performance & workload</h2><div className="tablewrap"><table><thead><tr><th>Reviewer</th><th>Assigned</th><th>Pending</th><th>Completed</th><th>Overdue</th><th>Average score</th></tr></thead><tbody>{workload.map(reviewer => <tr key={reviewer.id}><td>{reviewer.name}</td><td>{reviewer.totalAssignments}</td><td>{reviewer.pendingAssignments}</td><td>{reviewer.completedReviews}</td><td>{reviewer.overdueAssignments}</td><td>{reviewer.averageScore?.toFixed(1) ?? "—"}</td></tr>)}</tbody></table>{!workload.length && <p className="muted empty">No reviewer activity yet.</p>}</div></section>
  </div>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const navigate = useNavigate();
  useEffect(() => {
    if (getToken()) {
      api<User>("/auth/me").then(setUser).catch(() => {
        setToken("");
        localStorage.removeItem("refreshToken");
      }).finally(() => setChecking(false));
    }
  }, []);
  async function logout() {
    const refreshToken = localStorage.getItem("refreshToken");
    try {
      await api("/auth/logout", { method: "POST", body: JSON.stringify({ refreshToken }) });
    } finally {
      localStorage.removeItem("refreshToken");
      setToken("");
      setUser(null);
      navigate("/");
    }
  }
  if (checking) return <div className="loading">Loading workspace…</div>;
  if (!user) return <Login onLogin={setUser} />;
  return <Shell user={user} onLogout={() => void logout()}>
    <Routes>
      <Route path="/" element={<Dashboard user={user} />} />
      <Route path="/applications" element={<Applications user={user} />} />
      <Route path="/applications/:id" element={<ApplicationDetail user={user} />} />
      <Route path="/assignments" element={<AssignmentList user={user} />} />
      <Route path="/management" element={user.role === "REVIEWER" ? <Navigate to="/" replace /> : <Management />} />
      <Route path="/reports" element={user.role === "REVIEWER" ? <Navigate to="/" replace /> : <Reports />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </Shell>;
}
