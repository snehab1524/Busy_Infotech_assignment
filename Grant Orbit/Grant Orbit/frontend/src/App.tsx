import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, apiBlob, getToken, setToken } from "./api";

type User = { id: string; name: string; email: string; role: "ADMIN" | "PROGRAM_OFFICER" | "REVIEWER" };
type Application = {
  id: string;
  referenceCode: string;
  title: string;
  organization: string;
  applicantName?: string | null;
  applicantEmail?: string | null;
  status: string;
  requestedAmount: string;
  submissionDate: string;
  applicant?: { id: string; name: string; email: string };
  assignments?: Assignment[];
};
type Page<T> = { items: T[]; page: number; pageSize: number; total: number; pages: number };
type Criterion = { id: string; name: string; description?: string | null; weight: number; maxScore: number };
const REQUIRED_CRITERION_NAMES = ["Impact", "Feasibility", "Budget Justification"] as const;
function requiredCriteria(criteria: Criterion[]) {
  const byName = new Map(criteria.map(criterion => [criterion.name, criterion]));
  return REQUIRED_CRITERION_NAMES.flatMap(name => {
    const criterion = byName.get(name);
    return criterion ? [criterion] : [];
  });
}
type Review = {
  id: string;
  score: number | null;
  recommendation: string | null;
  strengths: string | null;
  concerns: string | null;
  comments: string | null;
  status: string;
  scores?: Array<{ criterionId: string; score: number | null; comments?: string | null; criterion: Criterion }>;
};
type Assignment = {
  id: string;
  status: string;
  declineReason?: string | null;
  dueAt?: string | null;
  reviewer?: { id: string; name: string; email: string };
  application?: { id: string; referenceCode: string; title: string; organization: string; status: string };
  review?: Review | null;
};
type BulkAssignmentResult = {
  results: Array<{ ok: boolean; applicationReference: string; reviewerId: string; assignment?: Assignment; error?: string }>;
  succeeded: number;
  failed: number;
  applications: number;
};
type ApplicationDetail = Application & {
  summary: string;
  objectives?: string | null;
  proposedSolution?: string | null;
  expectedOutcomes?: string | null;
  budgetBreakdown?: Record<string, string | number> | null;
  location?: string | null;
  applicant?: { id: string; name: string; email: string };
  fundingRound?: { id: string; name: string; criteria: Criterion[] };
  assignments: Assignment[];
  comments: Array<{ id: string; body: string; isInternal: boolean; author: { name: string; role: string }; createdAt: string }>;
  timeline: Array<{ id: string; event: string; detail?: string | null; createdAt: string; actor?: { name: string; role: string } | null }>;
  statusHistory: Array<{ id: string; previousStatus: string | null; status: string; reason?: string | null; createdAt: string; actor: { name: string; role: string } | null }>;
  documents: Array<{ id: string; originalName: string; contentType: string; sizeBytes: number; createdAt: string }>;
  decision?: { decision: string; rationale: string } | null;
};
type DecisionHistory = { id: string; decision: string; rationale: string; decidedAt: string; decidedBy: { name: string; role: string } };
type AdminUser = { id: string; name: string; email: string; role: "ADMIN" | "PROGRAM_OFFICER" | "REVIEWER"; active: boolean; accessRequestStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED"; createdAt: string };
type AdminProgram = { id: string; name: string; status: string; budget: string; requestedAmount: string; opensAt: string; closesAt: string; reviewDeadline: string | null; _count: { applications: number }; applicationStatus: Array<{ status: string; count: number }> };
type ReviewerCapacity = { id: string; name: string; activeAssignments: number; completedAssignments: number; overdueAssignments: number; maxWorkload: number; available: boolean };
type AuditEntry = { id: string; action: string; entityType: string; entityId?: string; metadata?: unknown; createdAt: string; ipAddress?: string | null; actor: { name: string; role: string } | null };
type AdminOverview = {
  activeUsersByRole: Array<{ role: string; count: number }>;
  pendingReviewerApprovals: number;
  inactiveAccounts: number;
  applicationCount: number;
  requestedAmount: string;
  requestedThisMonth: string;
  applicationStatus: Array<{ status: string; count: number }>;
  rounds: AdminProgram[];
  overdueReviews: number;
  activeConflicts: number;
};
type AdminConflict = {
  id: string;
  reason: string;
  active: boolean;
  status: string;
  createdAt: string;
  assignmentStatus: string | null;
  assignedDespiteActiveConflict: boolean;
  reviewer: { id: string; name: string; email: string; active: boolean };
  reportedBy: { id: string; name: string; role: string } | null;
  application: { id: string; referenceCode: string; title: string; status: string };
};
type SystemSettings = {
  defaultReviewDueDays: number;
  minimumSubmittedReviews: number;
  defaultReviewerWorkload: number;
  remindersEnabled: boolean;
  reminderLeadHours: number;
  updatedAt: string;
};
type OfficerRound = {
  id: string;
  name: string;
  status: string;
  budget: string;
  opensAt: string;
  closesAt: string;
  applications: number;
  requestedAmount: string;
  applicationStatus: Array<{ status: string; count: number }>;
};
type OfficerDashboardData = {
  openApplications: number;
  pendingReviews: number;
  overdueAlerts: number;
  decisionReadyApplications: number;
  requestedThisMonth: string;
  decidedPerWeek: Array<{ weekOf: string; count: number }>;
  applicationStatus: Array<{ status: string; count: number }>;
  roundAnalytics: OfficerRound[];
};
type OverdueAlert = { id: string; message: string; createdAt: string; readAt: string | null };
type FundingRoundRecord = {
  id: string;
  name: string;
  description: string | null;
  eligibilityCriteria: string | null;
  opensAt: string;
  closesAt: string;
  reviewDeadline: string | null;
  budget: string;
  minAward: string | null;
  maxAward: string | null;
  status: string;
  _count: { applications: number };
};

function dashboardPath(role: User["role"]) {
  if (role === "ADMIN") return "/admin/dashboard";
  if (role === "PROGRAM_OFFICER") return "/officer/dashboard";
  return "/reviewer/dashboard";
}

function BrandLink({ className }: { className: string }) {
  return <Link to="/" className={className}>
    <img src="/grantorbit-logo.png" alt="GrantOrbit — From Application to Impact" />
  </Link>;
}

function LandingPage() {
  const [activeShowcase, setActiveShowcase] = useState(0);
  const showcaseSlides = [
    { kind: "scorecard", label: "Review scores", eyebrow: "REVIEW DESK", title: "A scorecard built for clarity." },
    { kind: "independence", label: "Fair assignments", eyebrow: "INDEPENDENT BY DESIGN", title: "Check first. Review with confidence." },
    { kind: "decision", label: "Decision trail", eyebrow: "FROM REVIEW TO DECISION", title: "Every step has a clear record." }
  ] as const;
  const moveShowcase = (direction: number) => {
    setActiveShowcase(current => (current + direction + showcaseSlides.length) % showcaseSlides.length);
  };

  return <main className="landing-page">
    <header className="landing-nav">
      <BrandLink className="landing-brand" />
      <nav aria-label="Main navigation">
        <a href="#features">Platform</a>
        <a href="#workflow">How it works</a>
        <Link to="/login" className="landing-signin">Sign in</Link>
        <Link to="/signup" className="landing-signup">Create account</Link>
      </nav>
    </header>

    <section className="landing-hero">
      <div className="hero-copy">
        <div className="hero-kicker"><span /> GRANT REVIEW, WITHOUT THE GUESSWORK</div>
        <h1>Empowering Every Grant Decision with <span>Clarity, Collaboration &amp; Confidence.</span></h1>
        <p>Grant Orbit brings your entire grant review process together. From application submission and reviewer assignment to conflict-of-interest checks, evaluation, and final decisions — manage everything seamlessly in one intelligent platform.</p>
        <div className="hero-actions">
          <Link to="/signup" className="landing-signup">Get Started <span aria-hidden="true">→</span></Link>
          <a href="#workflow" className="landing-secondary">Discover How It Works</a>
        </div>
        <div className="hero-assurance"><span>●</span> Role-based access <span>●</span> Private application records <span>●</span> Auditable decisions</div>
      </div>
      <div className="showcase-visual" aria-label="GrantOrbit platform highlights">
        <button className="showcase-arrow showcase-previous" type="button" aria-label="Show previous highlight" onClick={() => moveShowcase(-1)}>←</button>
        <div className="showcase-window">
          <div className="showcase-track" style={{ transform: `translateX(-${activeShowcase * (100 / showcaseSlides.length)}%)` }}>
            {showcaseSlides.map((slide, index) => <article
              className={`showcase-card showcase-${slide.kind}`}
              key={slide.kind}
              id={`showcase-slide-${index}`}
              aria-hidden={activeShowcase !== index}
            >
              <div className="showcase-overline"><span>{slide.eyebrow}</span><b>GRANTORBIT</b></div>
              <h3>{slide.title}</h3>
              {slide.kind === "scorecard" ? <>
                <p className="showcase-description">A consistent rubric keeps each review focused on the same three criteria.</p>
                <div className="sample-label">ILLUSTRATIVE SCORES · NOT AN APPLICATION EVALUATION</div>
                <div className="scorecard-list">
                  {[["Impact", "4"], ["Feasibility", "5"], ["Budget Justification", "3"]].map(([criterion, score], scoreIndex) => <div className="scorecard-row" key={criterion}>
                    <span className="scorecard-index">0{scoreIndex + 1}</span><b>{criterion}</b><span className="scorecard-value">{score}<small> / 5</small></span>
                  </div>)}
                </div>
                <div className="scorecard-total"><span><small>TOTAL</small><b>12 <i>/ 15</i></b></span><span><small>AVERAGE</small><b>4.0 <i>/ 5</i></b></span></div>
              </> : slide.kind === "independence" ? <>
                <p className="showcase-description">Clear safeguards help reviewers accept work they can evaluate independently.</p>
                <div className="independence-orbit"><div className="orbit-ring orbit-ring-one" /><div className="orbit-ring orbit-ring-two" /><div className="orbit-core"><span>✓</span><b>INDEPENDENT</b></div></div>
                <div className="check-list">
                  <div><span>01</span><b>Conflict declared up front</b><i>Before review</i></div>
                  <div><span>02</span><b>Workload and due date visible</b><i>Throughout</i></div>
                  <div><span>03</span><b>Declines reach Program Officers</b><i>When needed</i></div>
                </div>
              </> : <>
                <p className="showcase-description">Keep the work visible from assignment through submission and final decision.</p>
                <div className="decision-timeline">
                  <div className="timeline-step complete"><span>✓</span><div><b>Review submitted</b><small>Scores and criterion comments saved</small></div><i>01</i></div>
                  <div className="timeline-connector" />
                  <div className="timeline-step complete"><span>✓</span><div><b>Evaluation locked</b><small>Submitted review is read-only</small></div><i>02</i></div>
                  <div className="timeline-connector" />
                  <div className="timeline-step current"><span>03</span><div><b>Decision recorded</b><small>Rationale and history retained</small></div><i>03</i></div>
                </div>
                <div className="timeline-footnote"><span>ONE SHARED RECORD</span><b>Review → decision → history</b></div>
              </>}
            </article>)}
          </div>
        </div>
        <button className="showcase-arrow showcase-next" type="button" aria-label="Show next highlight" onClick={() => moveShowcase(1)}>→</button>
        <div className="showcase-controls">
          <div className="showcase-selectors" role="group" aria-label="Choose platform highlight">
            {showcaseSlides.map((slide, index) => <button
              className={activeShowcase === index ? "active" : ""}
              type="button"
              key={slide.kind}
              aria-pressed={activeShowcase === index}
              aria-controls={`showcase-slide-${index}`}
              onClick={() => setActiveShowcase(index)}
            ><span>0{index + 1}</span>{slide.label}</button>)}
          </div>
          <div className="showcase-progress" aria-live="polite">
            <span>0{activeShowcase + 1}<small> / 0{showcaseSlides.length}</small></span>
            <div><i style={{ width: `${((activeShowcase + 1) / showcaseSlides.length) * 100}%` }} /></div>
          </div>
        </div>
      </div>
    </section>

    <section id="features" className="landing-features">
      <div className="section-intro"><div className="hero-kicker">A BETTER WAY TO REVIEW</div><h2>Everything your grant cycle needs.</h2><p>Designed for fair, focused reviews from intake through final decision.</p></div>
      <div className="feature-grid">
        <article className="feature-card"><span className="feature-icon">01</span><h3>Organized applications</h3><p>Keep submissions, supporting documents, status, and discussion in one secure record.</p></article>
        <article className="feature-card"><span className="feature-icon">02</span><h3>Confident reviewer matching</h3><p>Manage workload and availability, with conflict declarations checked before assignment.</p></article>
        <article className="feature-card"><span className="feature-icon">03</span><h3>Consistent evaluations</h3><p>Score the same three criteria, save drafts, track deadlines, and lock submitted reviews.</p></article>
        <article className="feature-card"><span className="feature-icon">04</span><h3>Transparent decisions</h3><p>Compare evaluations, record rationale, and follow the complete activity history.</p></article>
      </div>
    </section>

    <section id="workflow" className="landing-access">
      <div><div className="hero-kicker">THE RIGHT VIEW FOR EVERY ROLE</div><h2>One secure sign-in.<br />A workspace that fits.</h2><p>After login, your role determines your dashboard and the actions available to you. Permissions are enforced by the API, not just the interface.</p></div>
      <div className="access-list">
        <article><span className="access-symbol">PO</span><div><b>Program officers</b><small>Manage applications, programs, assignments, and decisions.</small></div></article>
        <article><span className="access-symbol">RV</span><div><b>Reviewers</b><small>See assigned applications and complete secure evaluations.</small></div></article>
        <article><span className="access-symbol">AD</span><div><b>Administrators</b><small>Manage access and oversee the complete grant workflow.</small></div></article>
        <div className="access-note">Reviewer registrations require administrator approval. Program Officer and Admin accounts are provisioned by an administrator.</div>
        <Link to="/login" className="landing-signup access-login">Sign in to continue <span aria-hidden="true">→</span></Link>
      </div>
    </section>
    <footer className="landing-footer"><BrandLink className="landing-brand" /><span>From Application to Impact</span></footer>
  </main>;
}

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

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
      navigate(dashboardPath(result.user.role), { replace: true });
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return <main className="auth-page">
    <BrandLink className="landing-brand" />
    <form className="auth-card" onSubmit={submit}>
      <Link to="/" className="auth-back">← Back to home</Link>
      <div className="hero-kicker">YOUR WORKSPACE IS READY</div>
      <h1>Welcome back.</h1>
      <p className="muted">Sign in with your account. We’ll take you to the right dashboard.</p>
      <label>Email address<input value={email} onChange={event => setEmail(event.target.value)} type="email" autoComplete="username" required /></label>
      <label>Password<input value={password} onChange={event => setPassword(event.target.value)} type="password" autoComplete="current-password" required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="auth-submit" disabled={submitting}>{submitting ? "Signing in…" : "Sign in"}</button>
      <p className="auth-switch"><Link to="/forgot-password">Forgot your password?</Link></p>
      <p className="auth-switch">New reviewer? <Link to="/signup">Request an account</Link></p>
      <p className="auth-footnote">Inactive accounts need administrator approval before access is enabled.</p>
    </form>
  </main>;
}

function Signup() {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirmPassword") ?? "")) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await api("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name: form.get("name"), email: form.get("email"), password })
      });
      setSubmitted(true);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return <main className="auth-page">
    <BrandLink className="landing-brand" />
    <section className="auth-card">
      <Link to="/" className="auth-back">← Back to home</Link>
      {submitted ? <>
        <div className="success-mark">✓</div>
        <div className="hero-kicker">REQUEST RECEIVED</div>
        <h1>You’re on your way.</h1>
        <p className="muted">Your reviewer account request is waiting for administrator approval. You can sign in once your account is activated.</p>
        <div className="access-note">This local setup does not send email. Your request is visible to an administrator in Users &amp; programs.</div>
        <button className="auth-submit" onClick={() => navigate("/login")}>Go to sign in</button>
      </> : <form className="auth-form" onSubmit={submit}>
        <div className="hero-kicker">JOIN THE REVIEW WORKSPACE</div>
        <h1>Request an account.</h1>
        <p className="muted">Reviewer access is approved by an administrator. Program Officer accounts are created by an administrator.</p>
        <label>Full name<input name="name" autoComplete="name" minLength={2} maxLength={200} required /></label>
        <label>Email address<input name="email" type="email" autoComplete="email" maxLength={320} required /></label>
        <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
        <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="auth-submit" disabled={submitting}>{submitting ? "Submitting…" : "Request reviewer access"}</button>
        <p className="auth-switch">Already have access? <Link to="/login">Sign in</Link></p>
      </form>}
    </section>
  </main>;
}

function AcceptInvitation() {
  const [search] = useSearchParams();
  const token = search.get("token") ?? "";
  const [invite, setInvite] = useState<{ email: string; role: string; expiresAt: string } | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    if (!token) { setError("Invitation link is missing its token."); return; }
    api<{ email: string; role: string; expiresAt: string }>(`/auth/invitations/validate?token=${encodeURIComponent(token)}`)
      .then(setInvite)
      .catch(reason => setError((reason as Error).message));
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirmPassword") ?? "")) { setError("Passwords do not match."); return; }
    setSubmitting(true);
    setError("");
    try {
      await api("/auth/accept-invitation", { method: "POST", body: JSON.stringify({ token, name: form.get("name"), password }) });
      setMessage("Invitation accepted. You can now sign in using the invited email address.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setSubmitting(false); }
  }

  return <main className="auth-page">
    <BrandLink className="landing-brand" />
    <section className="auth-card">
      <Link to="/" className="auth-back">← Back to home</Link>
      {message ? <><div className="success-mark">✓</div><div className="hero-kicker">ACCOUNT ACTIVATED</div><h1>You’re all set.</h1><p className="muted">{message}</p><Link className="auth-submit auth-submit-link" to="/login">Go to sign in</Link></> :
        <form className="auth-form" onSubmit={submit}>
          <div className="hero-kicker">INVITATION SETUP</div>
          <h1>Accept your invitation.</h1>
          {invite && <p className="muted">Set up {invite.role.replaceAll("_", " ")} access for <b>{invite.email}</b>. This link expires {new Date(invite.expiresAt).toLocaleString()}.</p>}
          {!invite && !error && <p className="muted">Checking invitation…</p>}
          {invite && <>
            <label>Full name<input name="name" autoComplete="name" minLength={2} maxLength={200} required /></label>
            <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
            <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
            <button className="auth-submit" disabled={submitting}>{submitting ? "Activating…" : "Set password & activate"}</button>
          </>}
          {error && <p className="error" role="alert">{error}</p>}
        </form>}
    </section>
  </main>;
}

function ForgotPassword() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const form = new FormData(event.currentTarget);
      const result = await api<{ message: string }>("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: form.get("email") })
      });
      setMessage(result.message);
    } catch (reason) { setError((reason as Error).message); }
    finally { setSubmitting(false); }
  }
  return <main className="auth-page">
    <BrandLink className="landing-brand" />
    <section className="auth-card">
      <Link to="/login" className="auth-back">← Back to sign in</Link>
      <form className="auth-form" onSubmit={submit}>
        <div className="hero-kicker">ACCOUNT RECOVERY</div><h1>Reset your password.</h1>
        <p className="muted">If an active account matches the email, we’ll send a one-time reset link.</p>
        <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
        {message && <p className="success" role="status">{message}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="auth-submit" disabled={submitting}>{submitting ? "Requesting…" : "Send reset link"}</button>
      </form>
    </section>
  </main>;
}

function ResetPassword() {
  const [search] = useSearchParams();
  const token = search.get("token") ?? "";
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirmPassword") ?? "")) { setError("Passwords do not match."); return; }
    setSubmitting(true);
    setError("");
    try {
      await api("/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) });
      setComplete(true);
    } catch (reason) { setError((reason as Error).message); }
    finally { setSubmitting(false); }
  }
  return <main className="auth-page">
    <BrandLink className="landing-brand" />
    <section className="auth-card">
      <Link to="/login" className="auth-back">← Back to sign in</Link>
      {complete ? <><div className="success-mark">✓</div><div className="hero-kicker">PASSWORD UPDATED</div><h1>You’re back in control.</h1><p className="muted">Your existing sessions were revoked. Sign in with your new password.</p><Link className="auth-submit auth-submit-link" to="/login">Sign in</Link></> :
        <form className="auth-form" onSubmit={submit}>
          <div className="hero-kicker">SECURE PASSWORD RESET</div><h1>Choose a new password.</h1>
          <label>New password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
          <label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="auth-submit" disabled={submitting || !token}>{submitting ? "Updating…" : "Reset password"}</button>
          {!token && <p className="error" role="alert">This reset link is missing its token.</p>}
        </form>}
    </section>
  </main>;
}

function ChangePassword({ onLogout }: { onLogout: () => void }) {
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("newPassword") ?? "");
    if (password !== String(form.get("confirmPassword") ?? "")) { setError("New passwords do not match."); return; }
    setSubmitting(true);
    setError("");
    try {
      await api("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: form.get("currentPassword"), newPassword: password })
      });
      setComplete(true);
    } catch (reason) { setError((reason as Error).message); }
    finally { setSubmitting(false); }
  }
  return <section className="panel narrow">
    <h2>Change password</h2>
    <p className="muted">Changing your password revokes all active sessions. You will need to sign in again.</p>
    {complete ? <><p className="success" role="status">Password changed. Your active sessions have been revoked.</p><button className="primary" onClick={onLogout}>Sign in again</button></> :
      <form className="form-grid" onSubmit={submit}>
        <label className="wide">Current password<input name="currentPassword" type="password" autoComplete="current-password" minLength={8} required /></label>
        <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
        <label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
        {error && <p className="error wide" role="alert">{error}</p>}
        <button className="primary">Change password</button>
      </form>}
  </section>;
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
  const navigation = user.role === "ADMIN"
    ? [
      { label: "Orbit Control", path: "/admin/dashboard" },
      { label: "Grant Tracker", path: "/applications" },
      { label: "Assignment oversight", path: "/assignments" },
      { label: "Access & programs", path: "/management" },
      { label: "Performance reports", path: "/reports" }
    ]
    : user.role === "PROGRAM_OFFICER"
      ? [
        { label: "Grant Operations", path: "/officer/dashboard" },
        { label: "Grant Tracker", path: "/applications" },
        { label: "Reviewer assignments", path: "/assignments" },
        { label: "Team & programs", path: "/management" },
        { label: "Reports", path: "/reports" }
      ]
      : [
        { label: "Review Desk", path: "/reviewer/dashboard" },
        { label: "Grant Tracker", path: "/applications" },
        { label: "My reviews", path: "/assignments" }
      ];
  const pageTitle = user.role === "ADMIN" ? "Orbit Control" : user.role === "PROGRAM_OFFICER" ? "Grant Operations" : "Review Desk";
  return <div className="layout">
    <aside>
      <BrandLink className="workspace-brand" />
      <div className="workspace-heading"><strong>{pageTitle}</strong><small>GrantOrbit Workspace</small></div>
      <nav>
        {navigation.map(item => <Link key={item.path} to={item.path}>{item.label}</Link>)}
        <Link to="/account/password">Change password</Link>
      </nav>
      <div className="profile">
        <b>{user.name}</b>
        <small>{user.role.replace("_", " ")}</small>
        <button className="ghost" onClick={onLogout}>Sign out</button>
      </div>
    </aside>
    <main className="content">
      <header>
        <div><div className="eyebrow">GRANTORBIT WORKSPACE</div><h1>{pageTitle}</h1></div>
        <div className="header-tools"><Notifications /><div className="userpill">{user.name}</div></div>
      </header>
      {children}
    </main>
  </div>;
}

function Dashboard({ user }: { user: User }) {
  if (user.role === "ADMIN") return <AdminDashboard />;
  if (user.role === "PROGRAM_OFFICER") return <OfficerDashboard />;
  return <RoleDashboard user={user} />;
}

function AdminDashboard() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [reviewers, setReviewers] = useState<ReviewerCapacity[]>([]);
  const [activity, setActivity] = useState<AuditEntry[]>([]);
  const [conflicts, setConflicts] = useState<AdminConflict[]>([]);
  const [conflictFilter, setConflictFilter] = useState("true");
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [overviewResult, userResult, reviewerResult, auditResult, conflictResult, settingsResult] = await Promise.all([
        api<AdminOverview>("/admin/overview"),
        api<AdminUser[]>("/admin/users"),
        api<ReviewerCapacity[]>("/reviews/workload"),
        api<Page<AuditEntry>>("/reports/audit?page=1&pageSize=8"),
        api<Page<AdminConflict>>(`/admin/conflicts?page=1&pageSize=8&active=${conflictFilter}`),
        api<SystemSettings>("/admin/settings")
      ]);
      setOverview(overviewResult);
      setUsers(userResult);
      setReviewers(reviewerResult);
      setActivity(auditResult.items);
      setConflicts(conflictResult.items);
      setSettings(settingsResult);
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [conflictFilter]);

  const activeUsers = overview?.activeUsersByRole.reduce((total, item) => total + item.count, 0) ?? 0;
  const pendingRequests = users.filter(account => account.accessRequestStatus === "PENDING");
  const activeRounds = overview?.rounds.filter(program => program.status === "ACTIVE").length ?? 0;
  const overdueReviews = reviewers.reduce((total, reviewer) => total + reviewer.overdueAssignments, 0);
  const atCapacity = reviewers.filter(reviewer => reviewer.activeAssignments >= reviewer.maxWorkload);

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const updated = await api<SystemSettings>("/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          defaultReviewDueDays: Number(form.get("defaultReviewDueDays")),
          minimumSubmittedReviews: Number(form.get("minimumSubmittedReviews")),
          defaultReviewerWorkload: Number(form.get("defaultReviewerWorkload")),
          remindersEnabled: form.get("remindersEnabled") === "on",
          reminderLeadHours: Number(form.get("reminderLeadHours"))
        })
      });
      setSettings(updated);
      setMessage("System settings saved. New assignments and reviews will use the updated defaults.");
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  return <div className="page-stack admin-dashboard">
    <section className="welcome admin-welcome">
      <div>
        <div className="eyebrow">ADMIN CONTROL ROOM</div>
        <h2>Oversee the grant program. Keep decisions accountable.</h2>
        <p>Manage access and funding rounds, monitor review capacity and COI controls, and trace important workspace changes. Reviews and decisions remain protected by the recorded workflow.</p>
      </div>
      <div className="admin-actions">
        <Link className="buttonlink" to="/management">Manage access & rounds</Link>
        <Link className="admin-secondary-link" to="/reports">Open performance reports</Link>
      </div>
    </section>

    {error && <p className="error" role="alert">{error} <button onClick={() => void load()}>Retry</button></p>}

    <section className="stats admin-stats" aria-label="Organization overview">
      <article className="stat"><span>Active accounts</span><strong>{loading ? "…" : activeUsers}</strong><small>Across all workspace roles</small></article>
      <article className="stat"><span>Reviewer approvals</span><strong>{loading ? "…" : overview?.pendingReviewerApprovals ?? 0}</strong><small>Waiting for an Admin decision</small></article>
      <article className="stat"><span>Active funding rounds</span><strong>{loading ? "…" : activeRounds}</strong><small>{overview?.rounds.length ?? 0} total rounds</small></article>
      <article className="stat"><span>Overdue reviews</span><strong>{loading ? "…" : overdueReviews}</strong><small>Across active reviewer assignments</small></article>
      <article className="stat"><span>Active COI declarations</span><strong>{loading ? "…" : overview?.activeConflicts ?? 0}</strong><small>Excluded from new assignments</small></article>
      <article className="stat"><span>Funding requested this month</span><strong>{overview ? formatMoney(overview.requestedThisMonth) : "—"}</strong><small>Across new applications</small></article>
    </section>

    <section className="admin-grid">
      <article className="panel">
        <div className="sectionhead"><div><h2>Inactive account access</h2><p className="muted">Review public reviewer requests and accounts with access disabled.</p></div></div>
        {pendingRequests.length ? <div className="admin-approval-list">
          {pendingRequests.slice(0, 4).map(account => <div className="admin-approval-row" key={account.id}>
            <span className="admin-avatar">{account.name.slice(0, 1).toUpperCase()}</span>
            <span><b>{account.name}</b><small>{account.email} · {account.role.replaceAll("_", " ")}</small></span>
            <span className="status">Pending</span>
          </div>)}
          <Link className="text-button" to="/management">Approve or reject requests →</Link>
        </div> : <p className="muted empty">No reviewer requests are waiting for approval.</p>}
      </article>

      <article className="panel">
        <div className="sectionhead"><div><h2>Portfolio health</h2><p className="muted">Application stage counts across all programs.</p></div><Link className="text-button" to="/applications">View portfolio →</Link></div>
        <div className="admin-status-list">
          {overview?.applicationStatus.map(item => <div className="admin-status-row" key={item.status}>
            <span>{item.status.replaceAll("_", " ")}</span><b>{item.count}</b>
          </div>)}
          {!overview?.applicationStatus.length && <p className="muted empty">{loading ? "Loading portfolio…" : "No application activity yet."}</p>}
        </div>
        <p className="admin-total">Applications <b>{overview?.applicationCount ?? "—"}</b></p>
        <p className="admin-total">Total requested <b>{overview ? formatMoney(overview.requestedAmount) : "—"}</b></p>
      </article>

      <article className="panel">
        <div className="sectionhead"><div><h2>Reviewer capacity</h2><p className="muted">Current active load versus each reviewer's configured limit.</p></div><Link className="text-button" to="/assignments">Assignment oversight →</Link></div>
        {atCapacity.length > 0 && <p className="admin-warning">{atCapacity.length} reviewer{atCapacity.length === 1 ? "" : "s"} at capacity; new assignments may be refused.</p>}
        {reviewers.length ? <div className="tablewrap"><table><thead><tr><th>Reviewer</th><th>Active / limit</th><th>Overdue</th><th>Availability</th></tr></thead><tbody>
          {reviewers.slice(0, 6).map(reviewer => <tr key={reviewer.id}>
            <td>{reviewer.name}</td><td>{reviewer.activeAssignments} / {reviewer.maxWorkload}</td><td>{reviewer.overdueAssignments}</td><td>{reviewer.available ? "Available" : "Unavailable"}</td>
          </tr>)}
        </tbody></table></div> : <p className="muted empty">{loading ? "Loading reviewer capacity…" : "No active reviewer accounts yet."}</p>}
      </article>

      <article className="panel admin-conflicts-panel">
        <div className="sectionhead"><div><h2>Conflict declarations</h2><p className="muted">Admins can inspect and monitor COIs; only Program Officers can resolve declarations with a reason.</p></div>
          <select aria-label="Filter conflict declarations" value={conflictFilter} onChange={event => setConflictFilter(event.target.value)}><option value="true">Active</option><option value="false">Resolved</option></select>
        </div>
        {conflicts.some(conflict => conflict.assignedDespiteActiveConflict) && <p className="admin-warning" role="alert">An active conflict has a non-declined assignment. Investigate this integrity warning immediately.</p>}
        {conflicts.length ? <div className="tablewrap"><table><thead><tr><th>Application</th><th>Reviewer</th><th>Declaration</th><th>Assignment</th><th>State</th></tr></thead><tbody>
          {conflicts.map(conflict => <tr key={conflict.id}>
            <td><Link to={`/applications/${conflict.application.id}`}>{conflict.application.referenceCode}</Link><small className="admin-table-subtitle">{conflict.application.title}</small></td>
            <td>{conflict.reviewer.name}</td>
            <td title={conflict.reason}>{conflict.reason}</td>
            <td>{conflict.assignmentStatus?.replaceAll("_", " ") ?? "Not assigned"}</td>
            <td>{conflict.assignedDespiteActiveConflict ? <span className="error">Integrity warning</span> : conflict.active ? "Active" : "Resolved"}</td>
          </tr>)}
        </tbody></table></div> : <p className="muted empty">{loading ? "Loading declarations…" : `No ${conflictFilter === "true" ? "active" : "resolved"} conflicts found.`}</p>}
      </article>

      <article className="panel">
        <div className="sectionhead"><div><h2>Recent audit activity</h2><p className="muted">A read-only record of important workspace changes.</p></div></div>
        {activity.length ? <ol className="admin-audit-list">{activity.map(entry => <li key={entry.id}>
          <span className="audit-marker" />
          <div><b>{entry.action.replaceAll("_", " ")}</b><small>{entry.actor?.name ?? "System"} · {entry.entityType}</small></div>
          <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleDateString()}</time>
        </li>)}</ol> : <p className="muted empty">{loading ? "Loading audit activity…" : "No audit events have been recorded yet."}</p>}
        <Link className="text-button" to="/reports">Open full audit and performance reports →</Link>
      </article>
    </section>

    <section className="panel">
      <div className="sectionhead"><div><h2>Funding round oversight</h2><p className="muted">Track round budget against application demand.</p></div><Link className="text-button" to="/management">Configure rounds →</Link></div>
      {overview?.rounds.length ? <div className="tablewrap"><table><thead><tr><th>Funding round</th><th>Status</th><th>Applications</th><th>Pipeline progress</th><th>Requested</th><th>Budget</th></tr></thead><tbody>
        {overview.rounds.map(program => <tr key={program.id}><td><b>{program.name}</b><small className="admin-table-subtitle">{new Date(program.opensAt).toLocaleDateString()} – {new Date(program.closesAt).toLocaleDateString()}</small></td><td><span className="status">{program.status.replaceAll("_", " ")}</span></td><td>{program._count.applications}</td><td>{program.applicationStatus.map(item => `${item.status.replaceAll("_", " ")}: ${item.count}`).join(" · ") || "No applications"}</td><td>{formatMoney(program.requestedAmount)}</td><td>{formatMoney(program.budget)}</td></tr>)}
      </tbody></table></div> : <p className="muted empty">{loading ? "Loading funding rounds…" : "No funding rounds configured yet."}</p>}
    </section>

    <section className="panel">
      <div className="sectionhead"><div><h2>System configuration</h2><p className="muted">Set defaults for future assignments, review decisions, criteria, and deadline notifications.</p></div></div>
      {settings && <form className="form-grid" onSubmit={saveSettings}>
        <label>Default review due in (days)<input name="defaultReviewDueDays" type="number" min="1" max="180" defaultValue={settings.defaultReviewDueDays} required /></label>
        <label>Minimum submitted reviews to decide<input name="minimumSubmittedReviews" type="number" min="1" max="20" defaultValue={settings.minimumSubmittedReviews} required /></label>
        <label>Default reviewer assignment limit<input name="defaultReviewerWorkload" type="number" min="1" max="50" defaultValue={settings.defaultReviewerWorkload} required /></label>
        <label>Reminder lead time (hours)<input name="reminderLeadHours" type="number" min="1" max="168" defaultValue={settings.reminderLeadHours} required /></label>
        <label className="check-label"><input name="remindersEnabled" type="checkbox" defaultChecked={settings.remindersEnabled} />Enable in-app deadline reminders</label>
        <button className="primary">Save configuration</button>
      </form>}
      <p className="muted">Changes are audited. Reviewer limits and due dates already set on existing records are not overwritten. The scoring rubric is fixed.</p>
      {message && <p className="success" role="status">{message}</p>}
    </section>
  </div>;
}

function formatMoney(value: string) {
  return `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function RoleDashboard({ user }: { user: User }) {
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
  const cards = [
    ["My assignments", stats?.assignments],
    ["Pending reviews", stats?.pendingReviews],
    ["Overdue reviews", stats?.overdueReviews],
    ["Completed reviews", stats?.reviews]
  ];
  return <>
    <section className="welcome">
      <div><div className="eyebrow">REVIEW DESK</div><h2>Your review queue, at a glance.</h2><p>Open assigned applications, review deadlines, and continue submitted work.</p></div>
      <Link className="buttonlink" to="/assignments">Open my reviews →</Link>
    </section>
    {error && <p className="error" role="alert">{error}</p>}
    <section className="stats">
      {cards.map(([label, value]) => <article className="stat" key={label}><span>{label}</span><strong>{value ?? "—"}</strong></article>)}
    </section>
    <section className="panel">
      <div className="sectionhead"><div><h2>Recent review assignments</h2><p className="muted">Open an assignment to complete or continue your review.</p></div></div>
      {tasks.length ? <div className="task-list">{tasks.map(task => <Link className="task-row" key={task.id} to={`/applications/${task.application?.id}`}>
        <span><b>{task.application?.referenceCode}</b> {task.application?.title}{task.dueAt && <small>Due {new Date(task.dueAt).toLocaleString()}{task.status !== "COMPLETED" && task.status !== "DECLINED" && new Date(task.dueAt) < new Date() ? " · Overdue" : ""}</small>}</span><span className="status">{task.status.replace("_", " ")}</span>
      </Link>)}</div> : <p className="muted empty">No review assignments yet.</p>}
    </section>
  </>;
}

function OfficerDashboard() {
  const [dashboard, setDashboard] = useState<OfficerDashboardData | null>(null);
  const [alerts, setAlerts] = useState<OverdueAlert[]>([]);
  const [error, setError] = useState("");

  async function load() {
    try {
      const [summary, overdue] = await Promise.all([
        api<OfficerDashboardData>("/reports/officer-dashboard"),
        api<OverdueAlert[]>("/notifications/overdue")
      ]);
      setDashboard(summary);
      setAlerts(overdue);
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  useEffect(() => { void load(); }, []);

  async function dismissAlert(id: string) {
    try {
      await api(`/notifications/${id}/read`, { method: "PATCH" });
      setAlerts(current => current.filter(alert => alert.id !== id));
      setDashboard(current => current ? { ...current, overdueAlerts: Math.max(0, current.overdueAlerts - 1) } : current);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  const cards = [
    ["Open applications", dashboard?.openApplications],
    ["Pending reviews", dashboard?.pendingReviews],
    ["Overdue alerts", dashboard?.overdueAlerts],
    ["Ready for decision", dashboard?.decisionReadyApplications],
    ["Requested this month", dashboard ? formatMoney(dashboard.requestedThisMonth) : undefined]
  ];
  return <div className="page-stack officer-dashboard">
    <section className="welcome">
      <div><div className="eyebrow">GRANT OPERATIONS</div><h2>Move applications from submission to decision.</h2><p>Coordinate reviewer assignments, track due dates, and make evidence-based funding decisions.</p></div>
      <div className="admin-actions"><Link className="buttonlink" to="/applications">Open Grant Tracker →</Link><Link className="admin-secondary-link" to="/assignments">Manage reviewer assignments →</Link></div>
    </section>
    {error && <p className="error" role="alert">{error} <button onClick={() => void load()}>Retry</button></p>}
    <section className="stats officer-stats" aria-label="Program Officer dashboard metrics">
      {cards.map(([label, value]) => <article className="stat" key={label}><span>{label}</span><strong>{value ?? "—"}</strong></article>)}
    </section>
    <section className="panel">
      <div className="sectionhead"><div><h2>Application status</h2><p className="muted">Current status distribution across your open and completed applications.</p></div></div>
      {dashboard?.applicationStatus.length
        ? <div className="admin-status-list">{dashboard.applicationStatus.map(item => <div className="admin-status-row" key={item.status}><span>{item.status.replaceAll("_", " ")}</span><b>{item.count}</b></div>)}</div>
        : <p className="muted">No applications to summarize.</p>}
    </section>
    <section className="panel">
      <div className="sectionhead"><div><h2>Decisions per week</h2><p className="muted">Funding decisions recorded during the last eight weeks.</p></div></div>
      <div className="weekly-chart">{dashboard?.decidedPerWeek.map(week => {
        const maximum = Math.max(1, ...dashboard.decidedPerWeek.map(item => item.count));
        return <div className="weekly-row" key={week.weekOf}>
          <span>{new Date(`${week.weekOf}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
          <div className="weekly-track"><i style={{ width: `${week.count / maximum * 100}%` }} /></div>
          <b>{week.count}</b>
        </div>;
      })}</div>
    </section>
    <section className="panel">
      <div className="sectionhead"><div><h2>Overdue review alerts</h2><p className="muted">Dismissed alerts return if an updated deadline passes before review completion.</p></div></div>
      {alerts.length ? <div className="task-list">{alerts.map(alert => <article className="task-row overdue-alert" key={alert.id}>
        <div><b>{alert.message}</b><small>Detected {new Date(alert.createdAt).toLocaleString()}</small></div>
        <button onClick={() => void dismissAlert(alert.id)}>Dismiss</button>
      </article>)}</div> : <p className="muted empty">No overdue reviews. New alerts appear here when an active deadline passes.</p>}
    </section>
    <section className="panel">
      <div className="sectionhead"><div><h2>Funding round analytics</h2><p className="muted">Your owned applications and requested funding, grouped by round and status.</p></div><Link className="text-button" to="/management">Manage rounds →</Link></div>
      {dashboard?.roundAnalytics.length ? <div className="tablewrap"><table><thead><tr><th>Round</th><th>Status</th><th>Applications</th><th>Pipeline</th><th>Requested</th><th>Budget</th></tr></thead><tbody>
        {dashboard.roundAnalytics.map(round => <tr key={round.id}>
          <td><b>{round.name}</b><small className="admin-table-subtitle">{new Date(round.opensAt).toLocaleDateString()} – {new Date(round.closesAt).toLocaleDateString()}</small></td>
          <td><span className="status">{round.status.replaceAll("_", " ")}</span></td>
          <td>{round.applications}</td>
          <td>{round.applicationStatus.map(item => `${item.status.replaceAll("_", " ")}: ${item.count}`).join(" · ") || "No applications"}</td>
          <td>{formatMoney(round.requestedAmount)}</td><td>{formatMoney(round.budget)}</td>
        </tr>)}
      </tbody></table></div> : <p className="muted empty">No funding rounds configured yet.</p>}
    </section>
  </div>;
}

function Applications({ user }: { user: User }) {
  const [page, setPage] = useState<Page<Application>>({ items: [], page: 1, pageSize: 25, total: 0, pages: 0 });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [fundingRoundId, setFundingRoundId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [overdue, setOverdue] = useState("");
  const [sortBy, setSortBy] = useState("submissionDate");
  const [order, setOrder] = useState("desc");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [error, setError] = useState("");
  const [programs, setPrograms] = useState<Array<{ id: string; name: string }>>([]);
  const [officers, setOfficers] = useState<Array<{ id: string; name: string }>>([]);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load(pageNumber = 1) {
    try {
      const params = new URLSearchParams({ page: String(pageNumber), pageSize: "25", sortBy, order, includeArchived: String(includeArchived) });
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      if (fundingRoundId) params.set("fundingRoundId", fundingRoundId);
      if (ownerId) params.set("ownerId", ownerId);
      if (overdue) params.set("overdue", overdue);
      setPage(await api<Page<Application>>(`/applications?${params}`));
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  useEffect(() => { void load(); }, [status, fundingRoundId, ownerId, overdue, sortBy, order, includeArchived]);
  useEffect(() => {
    api<Array<{ id: string; name: string }>>("/applications/funding-rounds").then(setPrograms).catch(reason => setError((reason as Error).message));
    if (user.role !== "REVIEWER") api<Array<{ id: string; name: string }>>("/reports/program-officers").then(setOfficers).catch(reason => setError((reason as Error).message));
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
        applicantName: form.get("applicantName"),
        applicantEmail: form.get("applicantEmail"),
        summary: form.get("summary"),
        requestedAmount: form.get("requestedAmount"),
        fundingRoundId: form.get("fundingRoundId"),
        submissionDate: new Date(`${String(form.get("submissionDate"))}T00:00:00.000Z`).toISOString()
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
      <div><h2>Grant Tracker</h2><p className="muted">Search, filter and open grant applications.</p></div>
      <div className="toolbar">
        <input aria-label="Search applications" placeholder="Search organization or contact email" value={q} onChange={event => setQ(event.target.value)} onKeyDown={event => event.key === "Enter" && void load(1)} />
        <select aria-label="Filter by status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {["DRAFT", "SUBMITTED", "ASSIGNED", "UNDER_REVIEW", "DECIDED", "SCREENING", "ADDITIONAL_INFO_REQUIRED", "DECISION_PENDING", "REVISION_REQUESTED", "APPROVED", "REJECTED", "WITHDRAWN", "ARCHIVED"].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
        </select>
        <button onClick={() => void load(1)}>Search</button>
        {user.role !== "REVIEWER" && <button className="primary" onClick={() => setCreating(value => !value)}>{creating ? "Cancel" : "New application"}</button>}
      </div>
    </div>
    <div className="toolbar application-filters">
      <select aria-label="Filter by funding round" value={fundingRoundId} onChange={event => setFundingRoundId(event.target.value)}><option value="">All funding rounds</option>{programs.map(program => <option value={program.id} key={program.id}>{program.name}</option>)}</select>
      {user.role !== "REVIEWER" && <select aria-label="Filter by owning program officer" value={ownerId} onChange={event => setOwnerId(event.target.value)}><option value="">All program officers</option>{officers.map(officer => <option value={officer.id} key={officer.id}>{officer.name}</option>)}</select>}
      <select aria-label="Filter by overdue reviews" value={overdue} onChange={event => setOverdue(event.target.value)}><option value="">Any review deadline</option><option value="true">Has overdue reviews</option><option value="false">No overdue reviews</option></select>
      <select aria-label="Sort applications" value={sortBy} onChange={event => setSortBy(event.target.value)}><option value="submissionDate">Submission date</option><option value="requestedAmount">Amount requested</option><option value="status">Status</option></select>
      <select aria-label="Sort order" value={order} onChange={event => setOrder(event.target.value)}><option value="desc">Descending</option><option value="asc">Ascending</option></select>
      <label className="check-label"><input type="checkbox" checked={includeArchived} onChange={event => setIncludeArchived(event.target.checked)} />Include archived</label>
    </div>
    {creating && <form className="form-grid create-form" onSubmit={createApplication}>
      <label>Reference<input name="referenceCode" minLength={4} maxLength={40} required /></label>
      <label>Title<input name="title" minLength={3} maxLength={200} required /></label>
      <label>Organization<input name="organization" minLength={2} required /></label>
      <label>Applicant contact name<input name="applicantName" maxLength={200} /></label>
      <label>Contact email<input name="applicantEmail" type="email" maxLength={320} required /></label>
      <label>Funding round<select name="fundingRoundId" required defaultValue=""><option value="" disabled>Select a funding round</option>{programs.map(program => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label>
      <label>Submission date<input name="submissionDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
      <label>Requested amount<input name="requestedAmount" type="number" min="0.01" step="0.01" required /></label>
      <label className="wide">Summary<textarea name="summary" minLength={10} maxLength={10000} required /></label>
      <button className="primary" disabled={saving}>{saving ? "Creating…" : "Create application"}</button>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="tablewrap"><table><thead><tr><th>Reference</th><th>Application</th><th>Organization / contact</th><th>Submitted</th><th>Owner</th><th>Status</th><th>Requested</th><th>Reviewers</th></tr></thead>
      <tbody>{page.items.map(application => <tr key={application.id}>
        <td className="ref"><Link to={`/applications/${application.id}`}>{application.referenceCode}</Link></td>
        <td><Link className="table-link" to={`/applications/${application.id}`}><b>{application.title}</b></Link></td>
        <td>{application.organization}<small className="admin-table-subtitle">{application.applicantEmail}</small></td>
        <td>{new Date(application.submissionDate).toLocaleDateString()}</td><td>{application.applicant?.name}</td>
        <td><span className="status">{application.status.replaceAll("_", " ")}</span></td>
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
  const [reviewers, setReviewers] = useState<Array<{ id: string; name: string; email: string; currentWorkload: number; maxWorkload: number; reviewerProfile?: { available: boolean } | null }>>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [rounds, setRounds] = useState<Array<{ id: string; name: string }>>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [bulkReport, setBulkReport] = useState<BulkAssignmentResult | null>(null);
  const [deadlineDrafts, setDeadlineDrafts] = useState<Record<string, string>>({});
  const [declineReasons, setDeclineReasons] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true);
    try {
      const firstPage = await api<Page<Assignment>>("/reviews/assignments?page=1&pageSize=100");
      const remainingPages = await Promise.all(
        Array.from({ length: Math.max(firstPage.pages - 1, 0) }, (_, index) =>
          api<Page<Assignment>>(`/reviews/assignments?page=${index + 2}&pageSize=100`)
        )
      );
      setItems([...firstPage.items, ...remainingPages.flatMap(page => page.items)]);
    } catch (reason) {
      setMessage((reason as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
    if (user.role !== "REVIEWER") {
      api<Array<{ id: string; name: string; email: string; currentWorkload: number; maxWorkload: number; reviewerProfile?: { available: boolean } | null }>>("/reviews/reviewers").then(setReviewers).catch(reason => setMessage((reason as Error).message));
      api<Page<Application>>("/applications?pageSize=100").then(result => setApplications(result.items)).catch(reason => setMessage((reason as Error).message));
      api<Array<{ id: string; name: string }>>("/applications/funding-rounds").then(setRounds).catch(reason => setMessage((reason as Error).message));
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
      await api(`/reviews/assignments/${id}/accept`, { method: "POST", body: JSON.stringify({ noConflict: true }) });
      await load();
      setMessage("No conflict declared; assignment accepted.");
    } catch (reason) {
      setMessage((reason as Error).message);
    }
  }

  async function decline(assignment: Assignment) {
    const reason = declineReasons[assignment.id]?.trim();
    if (!reason) {
      setMessage("Provide a reason before declining an assignment.");
      return;
    }
    try {
      await api(`/reviews/assignments/${assignment.id}/decline`, {
        method: "POST",
        body: JSON.stringify({ reason })
      });
      setMessage("Assignment declined. Program Officers have been notified.");
      await load();
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  async function bulkAssign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const reviewerIds = form.getAll("reviewerIds").map(String);
    const dueAt = String(form.get("dueAt") || "");
    try {
      const report = await api<BulkAssignmentResult>("/reviews/assignments/bulk-round", {
        method: "POST",
        body: JSON.stringify({
          fundingRoundId: form.get("fundingRoundId"),
          reviewerIds,
          ...(dueAt ? { dueAt: new Date(dueAt).toISOString() } : {})
        })
      });
      setBulkReport(report);
      setMessage(`Bulk assignment finished: ${report.succeeded} succeeded, ${report.failed} refused.`);
      await load();
    } catch (reason) {
      setMessage((reason as Error).message);
    }
  }

  async function saveDeadline(assignment: Assignment) {
    const value = deadlineDrafts[assignment.id];
    if (!value) return;
    try {
      await api(`/reviews/assignments/${assignment.id}/deadline`, {
        method: "PATCH",
        body: JSON.stringify({ dueAt: new Date(value).toISOString() })
      });
      setMessage("Review deadline updated.");
      await load();
    } catch (reason) {
      setMessage((reason as Error).message);
    }
  }

  async function removeAssignment(assignment: Assignment) {
    if (!window.confirm(`Remove ${assignment.reviewer?.name ?? "this reviewer's"} assignment?`)) return;
    try {
      await api(`/reviews/assignments/${assignment.id}`, { method: "DELETE" });
      setMessage("Reviewer assignment removed.");
      await load();
    } catch (reason) {
      setMessage((reason as Error).message);
    }
  }

  return <div className="page-stack">
    {user.role !== "REVIEWER" && <section className="panel">
      <h2>Assign reviewers</h2><p className="muted">Capacity, availability, duplicate assignment and conflict checks run in the API.</p>
      <form className="form-grid" onSubmit={assign}>
        <label>Application<select name="applicationId" required defaultValue=""><option value="" disabled>Choose an application</option>{applications.map(app => <option key={app.id} value={app.id}>{app.referenceCode} — {app.title}</option>)}</select></label>
        <label>Reviewer<select name="reviewerId" required defaultValue=""><option value="" disabled>Choose an available reviewer</option>{reviewers.map(reviewer => <option key={reviewer.id} value={reviewer.id} disabled={reviewer.reviewerProfile?.available === false || reviewer.currentWorkload >= reviewer.maxWorkload}>{reviewer.name} · {reviewer.currentWorkload}/{reviewer.maxWorkload}</option>)}</select></label>
        <label>Review deadline<input name="dueAt" type="datetime-local" /></label>
        <button className="primary">Assign reviewer</button>
      </form>
      <h3>Assign across a funding round</h3>
      <p className="muted">The API reports each application/reviewer pair as successful or refused with the eligibility reason.</p>
      <form className="form-grid" onSubmit={bulkAssign}>
        <label>Funding round<select name="fundingRoundId" required defaultValue=""><option value="" disabled>Choose a funding round</option>{rounds.map(round => <option key={round.id} value={round.id}>{round.name}</option>)}</select></label>
        <label>Reviewers<select name="reviewerIds" multiple required size={Math.min(Math.max(reviewers.length, 3), 8)}>{reviewers.map(reviewer => <option key={reviewer.id} value={reviewer.id}>{reviewer.name} · {reviewer.currentWorkload}/{reviewer.maxWorkload}</option>)}</select><small>Use Ctrl/Cmd to select multiple reviewers. Conflicts and capacity limits are checked per application.</small></label>
        <label>Review deadline<input name="dueAt" type="datetime-local" /></label>
        <button className="primary">Assign reviewers to round</button>
      </form>
      {bulkReport && <div className="tablewrap"><p className="muted">{bulkReport.applications} applications · {bulkReport.succeeded} assignments succeeded · {bulkReport.failed} refused</p>
        <table><thead><tr><th>Application</th><th>Reviewer</th><th>Result</th></tr></thead><tbody>
          {bulkReport.results.map((result, index) => <tr key={`${result.applicationReference}-${result.reviewerId}-${index}`}><td>{result.applicationReference}</td><td>{reviewers.find(reviewer => reviewer.id === result.reviewerId)?.name ?? result.reviewerId}</td><td>{result.ok ? "Assigned" : result.error}</td></tr>)}
        </tbody></table>
      </div>}
    </section>}
    <section className="panel">
      <div className="sectionhead"><div><h2>{user.role === "REVIEWER" ? "My review assignments" : "Reviewer assignments"}</h2><p className="muted">Review status and deadlines are tracked for each assignment.</p></div></div>
      {message && <p className={message.endsWith(".") ? "success" : "error"} role="status">{message}</p>}
      {loading ? <p className="muted">Loading assignments…</p> : items.length ? <div className="task-list">{items.map(assignment => <article className="task-row" key={assignment.id}>
        <div><b>{assignment.application?.referenceCode} · {assignment.application?.title}</b><small>{assignment.reviewer?.name || "Assigned reviewer"}{assignment.dueAt ? ` · Due ${new Date(assignment.dueAt).toLocaleString()}` : ""}</small></div>
        <span className="status">{assignment.status.replaceAll("_", " ")}</span>
        <div className="inline-actions"><Link className="buttonlink compact" to={`/applications/${assignment.application?.id}`}>Open</Link>{user.role === "REVIEWER" && assignment.status === "INVITED" && <button onClick={() => void accept(assignment.id)}>Confirm no conflict & accept</button>}</div>
        {user.role === "REVIEWER" && (assignment.status === "INVITED" || assignment.status === "ACCEPTED") && <form className="inline-form" onSubmit={event => { event.preventDefault(); void decline(assignment); }}>
          <label>Decline assignment with reason<textarea value={declineReasons[assignment.id] ?? ""} onChange={event => setDeclineReasons(current => ({ ...current, [assignment.id]: event.target.value }))} minLength={5} maxLength={5000} required /></label>
          <button className="danger">Decline assignment</button>
        </form>}
        {assignment.status === "DECLINED" && assignment.declineReason && <p className="muted"><b>Decline reason:</b> {assignment.declineReason}</p>}
        {user.role !== "REVIEWER" && assignment.status !== "COMPLETED" && assignment.status !== "DECLINED" && <>
          <label>Change due date<input type="datetime-local" value={deadlineDrafts[assignment.id] ?? (assignment.dueAt ? new Date(new Date(assignment.dueAt).getTime() - new Date(assignment.dueAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "")} onChange={event => setDeadlineDrafts(current => ({ ...current, [assignment.id]: event.target.value }))} /></label>
          <div className="inline-actions"><button onClick={() => void saveDeadline(assignment)}>Save deadline</button><button className="danger" onClick={() => void removeAssignment(assignment)}>Remove assignment</button></div>
        </>}
      </article>)}</div> : <p className="muted empty">No assignments found.</p>}
    </section>
  </div>;
}

function AssignmentControls({ assignment, onChanged }: { assignment: Assignment; onChanged: () => void }) {
  const [dueAt, setDueAt] = useState(assignment.dueAt
    ? new Date(new Date(assignment.dueAt).getTime() - new Date(assignment.dueAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    : "");
  const [error, setError] = useState("");

  async function saveDeadline() {
    try {
      await api(`/reviews/assignments/${assignment.id}/deadline`, {
        method: "PATCH",
        body: JSON.stringify({ dueAt: new Date(dueAt).toISOString() })
      });
      setError("");
      onChanged();
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  async function remove() {
    if (!window.confirm(`Remove ${assignment.reviewer?.name ?? "this reviewer's"} assignment?`)) return;
    try {
      await api(`/reviews/assignments/${assignment.id}`, { method: "DELETE" });
      setError("");
      onChanged();
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  return <div className="assignment-controls">
    <label>Review due date<input type="datetime-local" value={dueAt} onChange={event => setDueAt(event.target.value)} required /></label>
    <div className="inline-actions"><button onClick={() => void saveDeadline()} disabled={!dueAt}>Save deadline</button><button className="danger" onClick={() => void remove()}>Remove assignment</button></div>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

function ReviewEditor({ assignment, criteria, onSaved }: { assignment: Assignment; criteria: Criterion[]; onSaved: () => void }) {
  const saved = assignment.review;
  const [recommendation, setRecommendation] = useState(saved?.recommendation ?? "");
  const [strengths, setStrengths] = useState(saved?.strengths ?? "");
  const [concerns, setConcerns] = useState(saved?.concerns ?? "");
  const [comments, setComments] = useState(saved?.comments ?? "");
  const [criterionScores, setCriterionScores] = useState<Record<string, string>>(() =>
    Object.fromEntries((saved?.scores ?? []).flatMap(item => item.score === null ? [] : [[item.criterionId, String(item.score)]]))
  );
  const [criterionComments, setCriterionComments] = useState<Record<string, string>>(() =>
    Object.fromEntries((saved?.scores ?? []).flatMap(item => item.comments ? [[item.criterionId, item.comments]] : []))
  );
  const [message, setMessage] = useState("");

  async function save(submit: boolean) {
    try {
      const payload: Record<string, unknown> = {};
      const values = criteria.map(criterion => ({
        criterionId: criterion.id,
        ...(criterionScores[criterion.id] !== undefined && criterionScores[criterion.id] !== "" ? { score: Number(criterionScores[criterion.id]) } : {}),
        ...(criterionComments[criterion.id]?.trim() ? { comments: criterionComments[criterion.id].trim() } : {})
      })).filter(value => value.score !== undefined || value.comments !== undefined);
      if (criteria.length) payload.scores = values;
      if (recommendation) payload.recommendation = recommendation;
      if (strengths) payload.strengths = strengths;
      if (concerns) payload.concerns = concerns;
      if (comments) payload.comments = comments;
      if (submit && criteria.length !== REQUIRED_CRITERION_NAMES.length) {
        setMessage("The required evaluation criteria are not available. Contact a Program Officer.");
        return;
      }
      if (submit && criteria.some(criterion => {
        const score = Number(criterionScores[criterion.id]);
        return !Number.isInteger(score) || score < 1 || score > 5 || !criterionComments[criterion.id]?.trim();
      })) {
        setMessage("Enter a score from 1 to 5 and a comment for Impact, Feasibility, and Budget Justification.");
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

  if (saved?.status === "SUBMITTED") {
    const total = (saved.scores ?? []).reduce((sum, item) => sum + (item.score ?? 0), 0);
    return <section className="subpanel">
      <h3>Submitted review</h3>
      <p><b>Total:</b> {total}/15 · <b>Average:</b> {(total / REQUIRED_CRITERION_NAMES.length).toFixed(1)}/5</p>
      {saved.scores?.map(item => <p key={item.criterionId}><b>{item.criterion.name}:</b> {item.score}/5 · {item.comments}</p>)}
      {saved.recommendation && <p><b>Recommendation:</b> {saved.recommendation.replaceAll("_", " ")}</p>}
      {saved.strengths && <p><b>Strengths:</b> {saved.strengths}</p>}
      {saved.concerns && <p><b>Concerns:</b> {saved.concerns}</p>}
      {saved.comments && <p><b>Overall comments:</b> {saved.comments}</p>}
    </section>;
  }

  return <section className="subpanel">
    <h3>{saved?.status === "DRAFT" ? "Continue review draft" : "Evaluation"}</h3>
    <div className="form-grid">
      {criteria.map(criterion => <div className="criterion-field" key={criterion.id}>
        <label>{criterion.name} score (1–5)<input type="number" min="1" max="5" step="1" value={criterionScores[criterion.id] ?? ""} onChange={event => setCriterionScores(current => ({ ...current, [criterion.id]: event.target.value }))} /></label>
        <label>Comments for {criterion.name}<textarea value={criterionComments[criterion.id] ?? ""} onChange={event => setCriterionComments(current => ({ ...current, [criterion.id]: event.target.value }))} maxLength={5000} /></label>
      </div>)}
      {!criteria.length && <p className="error" role="alert">Required review criteria are unavailable. Contact a Program Officer.</p>}
      <label>Optional overall recommendation<select value={recommendation} onChange={event => setRecommendation(event.target.value)}><option value="">No recommendation</option>{["STRONGLY_RECOMMEND", "RECOMMEND", "NEUTRAL", "DO_NOT_RECOMMEND"].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
      <label>Optional strengths<textarea value={strengths} onChange={event => setStrengths(event.target.value)} /></label>
      <label>Optional concerns<textarea value={concerns} onChange={event => setConcerns(event.target.value)} /></label>
      <label className="wide">Optional overall comments<textarea value={comments} onChange={event => setComments(event.target.value)} /></label>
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
  const [conflictReason, setConflictReason] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const [decision, setDecision] = useState("");
  const [decisionRationale, setDecisionRationale] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState(false);
  const [decisionHistory, setDecisionHistory] = useState<DecisionHistory[]>([]);
  const [report, setReport] = useState<{ averageScore: number | null; scoreRange: { min: number; max: number } | null } | null>(null);
  const [fundingRounds, setFundingRounds] = useState<Array<{ id: string; name: string }>>([]);

  async function load() {
    setApplication(null);
    try {
      const details = await api<ApplicationDetail>(`/applications/${id}`);
      setApplication(details);
      if (user.role !== "REVIEWER") {
        const [history, individual, rounds] = await Promise.all([
          api<DecisionHistory[]>(`/reviews/applications/${id}/decision-history`),
          api<{ averageScore: number | null; scoreRange: { min: number; max: number } | null }>(`/reports/individual/${id}`),
          api<Array<{ id: string; name: string }>>("/applications/funding-rounds")
        ]);
        setDecisionHistory(history);
        setReport(individual);
        setFundingRounds(rounds);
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
  async function updateApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currentApplication = application;
    if (!currentApplication) return;
    const form = new FormData(event.currentTarget);
    try {
      await api(`/applications/${id}`, { method: "PATCH", body: JSON.stringify({
        title: form.get("title"),
        organization: form.get("organization"),
        applicantName: form.get("applicantName") || null,
        applicantEmail: form.get("applicantEmail") || null,
        summary: form.get("summary"),
        requestedAmount: form.get("requestedAmount"),
        submissionDate: new Date(`${String(form.get("submissionDate"))}T00:00:00.000Z`).toISOString(),
        ...(currentApplication.assignments.length === 0 ? { fundingRoundId: form.get("fundingRoundId") } : {})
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
  async function archiveApplication() {
    try {
      await api(`/applications/${id}/archive`, { method: "PATCH" });
      setMessage("Application archived.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function restoreApplication() {
    try {
      await api(`/applications/${id}/restore`, { method: "PATCH" });
      setMessage("Application restored to its previous status.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function startReview() {
    try {
      await api(`/applications/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: "UNDER_REVIEW", reason: "Review stage started" }) });
      setMessage("Application moved to Under Review.");
      await load();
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
      await api(`/reviews/assignments/${assignmentId}/accept`, { method: "POST", body: JSON.stringify({ noConflict: true }) });
      setMessage("No conflict declared; assignment accepted.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function declineAssignment(assignmentId: string) {
    try {
      await api(`/reviews/assignments/${assignmentId}/decline`, {
        method: "POST",
        body: JSON.stringify({ reason: declineReason })
      });
      setDeclineReason("");
      setMessage("Assignment declined. Program Officers have been notified.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }

  if (error) return <section className="panel"><p className="error" role="alert">{error}</p><Link to="/applications">Back to applications</Link></section>;
  if (!application) return <div className="loading">Loading application…</div>;
  const staff = user.role !== "REVIEWER";
  const ownAssignment = application.assignments.find(assignment => assignment.reviewer?.id === user.id);
  const completedReviews = application.assignments.filter(assignment => assignment.status === "COMPLETED" && assignment.review?.status === "SUBMITTED");
  const canEdit = staff && application.status !== "ARCHIVED" && application.status !== "DECIDED";
  const activity = [
    ...application.timeline.filter(item => item.event !== "STATUS_CHANGED").map(item => ({ ...item })),
    ...application.statusHistory.map(item => ({
      id: `status-${item.id}`,
      event: "STATUS_CHANGED",
      detail: `${item.previousStatus?.replaceAll("_", " ") ?? "Created"} → ${item.status.replaceAll("_", " ")}${item.reason ? ` · ${item.reason}` : ""}`,
      createdAt: item.createdAt,
      actor: item.actor
    }))
  ].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
  return <div className="page-stack">
    <section className="panel">
      <div className="sectionhead"><div><div className="eyebrow">{application.referenceCode}</div><h2>{application.title}</h2><p className="muted">{application.organization} · {application.fundingRound?.name}</p></div><span className="status">{application.status.replaceAll("_", " ")}</span></div>
      <div className="detail-grid"><div><b>Requested amount</b><span>₹{Number(application.requestedAmount).toLocaleString("en-IN")}</span></div><div><b>Applicant contact</b><span>{application.applicantName || application.applicant?.name || "—"} · {application.applicantEmail || "No contact email"}</span></div><div><b>Reviewers</b><span>{application.assignments.length}</span></div><div><b>Decision</b><span>{application.decision?.decision?.replaceAll("_", " ") ?? "Pending"}</span></div></div>
      <p className="detail-copy">{application.summary}</p>
      {application.objectives && <p><b>Objectives:</b> {application.objectives}</p>}
      {application.proposedSolution && <p><b>Proposed solution:</b> {application.proposedSolution}</p>}
      {application.expectedOutcomes && <p><b>Expected outcomes:</b> {application.expectedOutcomes}</p>}
      {application.budgetBreakdown && Object.keys(application.budgetBreakdown).length > 0 && <div>
        <h3>Budget breakdown</h3>
        <dl className="detail-grid">{Object.entries(application.budgetBreakdown).map(([item, amount]) => <div key={item}><dt><b>{item}</b></dt><dd>{String(amount)}</dd></div>)}</dl>
      </div>}
      {editing && staff && <form className="form-grid" onSubmit={updateApplication}>
        <label>Title<input name="title" defaultValue={application.title} minLength={3} required /></label>
        <label>Organization<input name="organization" defaultValue={application.organization} minLength={2} required /></label>
        <label>Applicant contact name<input name="applicantName" defaultValue={application.applicantName ?? ""} maxLength={200} /></label>
        <label>Contact email<input name="applicantEmail" type="email" defaultValue={application.applicantEmail ?? ""} maxLength={320} /></label>
        <label>Submission date<input name="submissionDate" type="date" defaultValue={new Date(application.submissionDate).toISOString().slice(0, 10)} required /></label>
        <label>Funding round<select name="fundingRoundId" defaultValue={application.fundingRound?.id} disabled={application.assignments.length > 0}>{fundingRounds.map(round => <option key={round.id} value={round.id}>{round.name}</option>)}</select></label>
        <label>Requested amount<input name="requestedAmount" type="number" defaultValue={application.requestedAmount} min="0.01" step="0.01" required /></label>
        <label className="wide">Summary<textarea name="summary" defaultValue={application.summary} minLength={10} required /></label>
        <button className="primary">Save changes</button><button type="button" onClick={() => setEditing(false)}>Cancel edit</button>
      </form>}
      {staff && <div className="inline-actions status-controls">
        {!editing && canEdit && <button onClick={() => setEditing(true)}>Edit application</button>}
        {application.status === "ASSIGNED" && <button className="primary" onClick={() => void startReview()}>Start review stage</button>}
        {application.status === "ARCHIVED"
          ? <button onClick={() => void restoreApplication()}>Restore application</button>
          : <button className="danger" onClick={() => void archiveApplication()}>Archive application</button>}
      </div>}
    </section>

    {message && <p className={message.endsWith(".") ? "success" : "error"} role="status">{message}</p>}

    {user.role === "REVIEWER" && ownAssignment && <section className="panel">
      <h2>Your review assignment</h2><p className="muted">Assignment status: {ownAssignment.status.replaceAll("_", " ")}</p>
      {ownAssignment.dueAt && <p className="muted">Due {new Date(ownAssignment.dueAt).toLocaleString()}</p>}
      {ownAssignment.status === "DECLINED" && ownAssignment.declineReason && <p><b>Decline reason:</b> {ownAssignment.declineReason}</p>}
      {(ownAssignment.status === "INVITED" || ownAssignment.status === "ACCEPTED") && <>
        {ownAssignment.status === "INVITED" && <p className="muted">Review the application and declare any conflict before accepting. Accepting confirms that you have no conflict of interest.</p>}
        {ownAssignment.status === "INVITED" && <button onClick={() => void acceptAssignment(ownAssignment.id)}>I have no conflict — accept assignment</button>}
        <form className="inline-form" onSubmit={declareConflict}><label>Declare conflict of interest<textarea value={conflictReason} onChange={event => setConflictReason(event.target.value)} minLength={5} required /></label><button className="danger">Declare conflict</button></form>
        <form className="inline-form" onSubmit={event => { event.preventDefault(); void declineAssignment(ownAssignment.id); }}>
          <label>Decline assignment with reason<textarea value={declineReason} onChange={event => setDeclineReason(event.target.value)} minLength={5} maxLength={5000} required /></label>
          <button className="danger">Decline assignment</button>
        </form>
        {ownAssignment.status === "ACCEPTED" && <ReviewEditor assignment={ownAssignment} criteria={requiredCriteria(application.fundingRound?.criteria ?? [])} onSaved={() => void load()} />}
      </>}
      {ownAssignment.status === "COMPLETED" && ownAssignment.review?.status === "SUBMITTED" && <ReviewEditor assignment={ownAssignment} criteria={requiredCriteria(application.fundingRound?.criteria ?? [])} onSaved={() => void load()} />}
    </section>}

    {staff && <section className="panel">
      <h2>Reviewer evaluations</h2>
      {report && <p className="muted">Average score: {report.averageScore?.toFixed(1) ?? "—"}{report.scoreRange ? ` · Range ${report.scoreRange.min}–${report.scoreRange.max}` : ""}</p>}
      {!application.assignments.length && <p className="muted">No reviewers assigned yet.</p>}
      <p className="muted">{completedReviews.length} completed review{completedReviews.length === 1 ? "" : "s"} · at least 3 required for a decision</p>
      {application.assignments.map(assignment => <article className="review-summary" key={assignment.id}>
        <b>{assignment.reviewer?.name ?? "Reviewer"}</b><span>{assignment.status.replaceAll("_", " ")}</span>
        {assignment.review?.status === "SUBMITTED" && <>
          <p>Score {assignment.review.score ?? "—"} · {assignment.review.recommendation?.replaceAll("_", " ") ?? "No recommendation"}</p>
          <p><b>Total:</b> {assignment.review.scores?.reduce((sum, item) => sum + (item.score ?? 0), 0) ?? 0}/15 · <b>Average:</b> {((assignment.review.scores?.reduce((sum, item) => sum + (item.score ?? 0), 0) ?? 0) / REQUIRED_CRITERION_NAMES.length).toFixed(1)}/5</p>
          {assignment.review.scores?.map(item => <p key={item.criterionId}><b>{item.criterion.name}:</b> {item.score}/5{item.comments ? ` · ${item.comments}` : ""}</p>)}
          {assignment.review.comments && <p><b>Comments:</b> {assignment.review.comments}</p>}
        </>}
        {staff && assignment.status !== "COMPLETED" && assignment.status !== "DECLINED" && <AssignmentControls assignment={assignment} onChanged={() => void load()} />}
      </article>)}
      {application.status === "UNDER_REVIEW" && !application.decision && completedReviews.length >= 3 && <form className="form-grid" onSubmit={submitDecision}>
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

    <section className="panel"><h2>Activity timeline</h2>{activity.length ? <ol className="timeline">{activity.map(item => <li key={item.id}><b>{item.event.replaceAll("_", " ")}</b><span>{item.detail}</span><small>{item.actor ? `${item.actor.name} · ${item.actor.role.replaceAll("_", " ")} · ` : ""}{new Date(item.createdAt).toLocaleString()}</small></li>)}</ol> : <p className="muted">No activity recorded.</p>}</section>
  </div>;
}

function Management({ user }: { user: User }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [programs, setPrograms] = useState<Array<{ id: string; name: string; status: string; budget: string; opensAt: string; closesAt: string; reviewDeadline: string | null; description?: string | null; _count: { applications: number } }>>([]);
  const [invitations, setInvitations] = useState<Array<{ id: string; email: string; role: string; expiresAt: string; acceptedAt: string | null; revokedAt: string | null; createdAt: string }>>([]);
  const [message, setMessage] = useState("");
  const [invitationFeedback, setInvitationFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [invitationUrl, setInvitationUrl] = useState("");
  const [passwordResetUrl, setPasswordResetUrl] = useState("");
  const [editingUserId, setEditingUserId] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("");
  const [editingProgramId, setEditingProgramId] = useState("");

  async function load() {
    try {
      const [userRows, programRows, invitationRows] = await Promise.all([
        api<typeof users>("/admin/users"),
        api<typeof programs>("/admin/programs"),
        api<typeof invitations>("/admin/invitations")
      ]);
      setUsers(userRows);
      setPrograms(programRows);
      setInvitations(invitationRows);
    } catch (reason) { setMessage((reason as Error).message); }
  }
  useEffect(() => { void load(); }, []);

  async function issueInvitation(email: string, role: string) {
    try {
      const result = await api<{ invitationUrl?: string; emailSent: boolean }>("/auth/invitations", {
        method: "POST",
        body: JSON.stringify({ email, role })
      });
      setInvitationUrl(result.invitationUrl ?? "");
      setInvitationFeedback({ text: result.emailSent ? "Invitation email sent." : "Invitation created. Copy the secure setup link below.", error: false });
      await load();
      return true;
    } catch (reason) {
      setInvitationFeedback({ text: (reason as Error).message, error: true });
      return false;
    }
  }
  async function createInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (await issueInvitation(String(form.get("email")), String(form.get("role")))) formElement.reset();
  }
  async function revokeInvitation(id: string) {
    try {
      await api(`/admin/invitations/${id}`, { method: "DELETE" });
      setInvitationFeedback({ text: "Invitation revoked.", error: false });
      await load();
    } catch (reason) { setInvitationFeedback({ text: (reason as Error).message, error: true }); }
  }
  async function copyInvitationLink() {
    try {
      await navigator.clipboard.writeText(invitationUrl);
      setInvitationFeedback({ text: "Invitation link copied.", error: false });
    } catch {
      setInvitationFeedback({ text: "Copy is unavailable in this browser. Select and copy the link from the field.", error: true });
    }
  }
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
  async function createProgramOfficer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api("/admin/users", { method: "POST", body: JSON.stringify({
        name: form.get("name"), email: form.get("email"), password: form.get("password"), role: "PROGRAM_OFFICER"
      }) });
      formElement.reset();
      setMessage("Program Officer account created.");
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
        ...(form.get("reviewDeadline") ? { reviewDeadline: new Date(String(form.get("reviewDeadline"))).toISOString() } : {}),
        budget: Number(form.get("budget")), status: "ACTIVE"
      }) });
      formElement.reset();
      setMessage("Funding program created.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function toggleUser(account: typeof users[number]) {
    if (account.id === user.id && account.active) {
      setMessage("You cannot deactivate your own account.");
      return;
    }
    if (!account.active && account.accessRequestStatus === "PENDING") {
      setMessage("Use the explicit approval action for pending reviewer registrations.");
      return;
    }
    try {
      await api(`/admin/users/${account.id}`, { method: "PATCH", body: JSON.stringify({ active: !account.active }) });
      setMessage(`${account.name} ${account.active ? "deactivated" : "activated"}.`);
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function processAccessRequest(account: AdminUser, action: "APPROVE" | "REJECT") {
    const reason = action === "REJECT" ? window.prompt("Enter a reason for rejecting this request:") : undefined;
    if (action === "REJECT" && !reason) return;
    try {
      await api(`/admin/users/${account.id}/access-request`, {
        method: "PATCH",
        body: JSON.stringify({ action, ...(reason ? { reason } : {}) })
      });
      setMessage(`${account.email} ${action === "APPROVE" ? "approved" : "rejected"}.`);
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function saveUser(event: FormEvent<HTMLFormElement>, account: AdminUser) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api(`/admin/users/${account.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.get("name"),
          ...(user.role === "ADMIN" && account.id !== user.id ? { role: form.get("role") } : {})
        })
      });
      setEditingUserId("");
      setMessage(`Updated ${account.email}.`);
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function revokeUserSessions(account: AdminUser) {
    if (!window.confirm(`Revoke every active session for ${account.email}?`)) return;
    try {
      const result = await api<{ revokedCount: number }>(`/admin/users/${account.id}/revoke-sessions`, { method: "POST" });
      setMessage(`${result.revokedCount} session(s) revoked for ${account.email}.`);
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function issuePasswordReset(account: AdminUser) {
    if (!window.confirm(`Revoke sessions and issue a one-time password reset for ${account.email}?`)) return;
    try {
      const result = await api<{ resetUrl?: string; emailSent: boolean }>(`/admin/users/${account.id}/reset-password`, { method: "POST" });
      setPasswordResetUrl(result.resetUrl ?? "");
      setMessage(result.emailSent ? `Password reset email sent to ${account.email}.` : `One-time reset link created for ${account.email}.`);
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function copyPasswordResetLink() {
    try {
      await navigator.clipboard.writeText(passwordResetUrl);
      setMessage("Password reset link copied.");
    } catch {
      setMessage("Copy is unavailable. Select and copy the reset link from the field.");
    }
  }
  async function setProgramStatus(program: typeof programs[number], status: string) {
    try {
      await api(`/admin/programs/${program.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      setMessage(`${program.name} updated.`);
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }
  async function saveProgram(event: FormEvent<HTMLFormElement>, programId: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api(`/admin/programs/${programId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.get("name"),
          description: form.get("description"),
          opensAt: new Date(String(form.get("opensAt"))).toISOString(),
          closesAt: new Date(String(form.get("closesAt"))).toISOString(),
          reviewDeadline: form.get("reviewDeadline") ? new Date(String(form.get("reviewDeadline"))).toISOString() : null,
          budget: Number(form.get("budget"))
        })
      });
      setEditingProgramId("");
      setMessage("Funding round updated.");
      await load();
    } catch (reason) { setMessage((reason as Error).message); }
  }

  const pendingRequests = users.filter(account => account.accessRequestStatus === "PENDING");
  const visibleUsers = users.filter(account =>
    (!userSearch || `${account.name} ${account.email}`.toLowerCase().includes(userSearch.toLowerCase())) &&
    (!userRoleFilter || account.role === userRoleFilter)
  );

  return <div className="page-stack">
    <section className="panel">
      <h2>Invite a team member</h2>
      <p className="muted">Invitations expire after 72 hours and can be used once. Without SMTP, create a setup link to share through a secure channel.</p>
      <form className="form-grid" onSubmit={createInvitation}>
        <label>Email<input name="email" type="email" required /></label>
        <label>Role<select name="role" defaultValue="REVIEWER">
          <option value="REVIEWER">Reviewer</option>
          {user.role === "ADMIN" && <><option value="PROGRAM_OFFICER">Program Officer</option><option value="ADMIN">Administrator</option></>}
        </select></label>
        <button className="primary">Create invitation</button>
      </form>
      {invitationUrl && <div className="invitation-link"><label>One-time setup link<input readOnly value={invitationUrl} onFocus={event => event.currentTarget.select()} /></label><button onClick={() => void copyInvitationLink()}>Copy link</button></div>}
      {invitations.length > 0 && <div className="tablewrap"><table><thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Expires</th><th></th></tr></thead><tbody>
        {invitations.map(invitation => {
          const status = invitation.acceptedAt ? "Accepted" : invitation.revokedAt ? "Revoked" : new Date(invitation.expiresAt) <= new Date() ? "Expired" : "Pending";
          return <tr key={invitation.id}><td>{invitation.email}</td><td>{invitation.role.replaceAll("_", " ")}</td><td>{status}</td><td>{new Date(invitation.expiresAt).toLocaleString()}</td>
            <td>{!invitation.acceptedAt && !invitation.revokedAt && <button onClick={() => void revokeInvitation(invitation.id)}>Revoke</button>}{!invitation.acceptedAt && <button onClick={() => void issueInvitation(invitation.email, invitation.role)}>Resend</button>}</td>
          </tr>;
        })}
      </tbody></table></div>}
      {invitationFeedback && <p className={invitationFeedback.error ? "error" : "success"} role="status">{invitationFeedback.text}</p>}
    </section>
    {user.role === "ADMIN" && <section className="panel">
      <h2>Program Officer accounts</h2><p className="muted">Only administrators can provision staff accounts. Share initial credentials through a secure channel.</p>
      <form className="form-grid" onSubmit={createProgramOfficer}>
        <label>Name<input name="name" minLength={2} required /></label><label>Email<input name="email" type="email" required /></label>
        <label className="wide">Initial password<input name="password" type="password" minLength={12} required /></label>
        <button className="primary">Create Program Officer</button>
      </form>
    </section>}
    {user.role === "ADMIN" && <section className="panel">
      <div className="sectionhead"><div><h2>Reviewer registration approvals</h2><p className="muted">Approve requests to activate access or reject them with a recorded reason. Rejected accounts remain preserved in history.</p></div></div>
      {pendingRequests.length ? <div className="tablewrap"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Requested</th><th>Decision</th></tr></thead>
        <tbody>{pendingRequests.map(request => <tr key={request.id}>
          <td>{request.name}</td><td>{request.email}</td><td>{new Date(request.createdAt).toLocaleDateString()}</td>
          <td className="inline-actions"><button onClick={() => void processAccessRequest(request, "APPROVE")}>Approve</button><button className="danger" onClick={() => void processAccessRequest(request, "REJECT")}>Reject</button></td>
        </tr>)}</tbody>
      </table></div> : <p className="muted empty">No reviewer registration requests are waiting for a decision.</p>}
    </section>}
    <section className="panel"><h2>Reviewer accounts</h2><p className="muted">New reviewer passwords must be at least 12 characters.</p>
      <form className="form-grid" onSubmit={createReviewer}>
        <label>Name<input name="name" minLength={2} required /></label><label>Email<input name="email" type="email" required /></label>
        <label>Initial password<input name="password" type="password" minLength={12} required /></label><label>Organization<input name="organization" /></label>
        <label className="wide">Expertise (comma-separated)<input name="expertise" /></label><button className="primary">Create reviewer</button>
      </form>
      <div className="sectionhead"><div><h2>Account directory</h2><p className="muted">Edit names and authorized roles, deactivate accounts, or end access without deleting historical records.</p></div>
        <div className="toolbar"><input aria-label="Search users" placeholder="Search name or email" value={userSearch} onChange={event => setUserSearch(event.target.value)} />
          <select aria-label="Filter users by role" value={userRoleFilter} onChange={event => setUserRoleFilter(event.target.value)}><option value="">All roles</option>{(user.role === "ADMIN" ? ["ADMIN", "PROGRAM_OFFICER", "REVIEWER"] : ["REVIEWER"]).map(role => <option key={role} value={role}>{role.replaceAll("_", " ")}</option>)}</select>
        </div>
      </div>
      {passwordResetUrl && <div className="invitation-link"><label>One-time password reset link<input readOnly value={passwordResetUrl} onFocus={event => event.currentTarget.select()} /></label><button onClick={() => void copyPasswordResetLink()}>Copy reset link</button></div>}
      <div className="tablewrap"><table><thead><tr><th>Name / email</th><th>Role</th><th>Account state</th><th>Created</th><th>Actions</th></tr></thead><tbody>
        {visibleUsers.map(account => <tr key={account.id}>
          <td>{editingUserId === account.id
            ? <form id={`user-edit-${account.id}`} className="admin-user-edit" onSubmit={event => void saveUser(event, account)}>
              <input name="name" aria-label="Edit account name" minLength={2} defaultValue={account.name} required />
              <button className="compact primary">Save</button><button type="button" className="compact" onClick={() => setEditingUserId("")}>Cancel</button>
            </form>
            : <><b>{account.name}</b><small className="admin-table-subtitle">{account.email}</small></>}
          </td>
          <td>{editingUserId === account.id && user.role === "ADMIN"
            ? <select form={`user-edit-${account.id}`} aria-label={`Role for ${account.name}`} name="role" defaultValue={account.role} disabled={account.id === user.id}>
              <option value="ADMIN">Admin</option><option value="PROGRAM_OFFICER">Program Officer</option><option value="REVIEWER">Reviewer</option>
            </select>
            : account.role.replaceAll("_", " ")}</td>
          <td>{account.active ? "Active" : account.accessRequestStatus === "PENDING" ? "Awaiting approval" : account.accessRequestStatus === "REJECTED" ? "Rejected" : "Inactive"}</td>
          <td>{new Date(account.createdAt).toLocaleDateString()}</td>
          <td className="inline-actions">
            {editingUserId !== account.id && <button onClick={() => setEditingUserId(account.id)}>Edit</button>}
            {account.role !== "ADMIN" && account.active && <button onClick={() => void toggleUser(account)}>Deactivate</button>}
            {account.role !== "ADMIN" && !account.active && user.role === "ADMIN" && account.accessRequestStatus !== "PENDING" && account.accessRequestStatus !== "REJECTED" && <button onClick={() => void toggleUser(account)}>Reactivate</button>}
            {user.role === "ADMIN" && account.id !== user.id && <><button onClick={() => void revokeUserSessions(account)}>Revoke sessions</button><button onClick={() => void issuePasswordReset(account)}>Reset password</button></>}
          </td>
        </tr>)}
      </tbody></table>{!visibleUsers.length && <p className="muted empty">No accounts match your search.</p>}</div>
    </section>
    <section className="panel"><h2>Funding programs</h2>
      <form className="form-grid" onSubmit={createProgram}>
        <label>Name<input name="name" minLength={3} required /></label><label>Budget<input name="budget" type="number" min="0.01" step="0.01" required /></label>
        <label>Opens<input name="opensAt" type="datetime-local" required /></label><label>Closes<input name="closesAt" type="datetime-local" required /></label>
        <label>Default review deadline<input name="reviewDeadline" type="datetime-local" /></label>
        <label className="wide">Description<textarea name="description" /></label><button className="primary">Create program</button>
      </form>
      {programs.map(program => <article className="review-summary" key={program.id}>
        {editingProgramId === program.id ? <form className="form-grid" onSubmit={event => void saveProgram(event, program.id)}>
          <label>Name<input name="name" minLength={3} defaultValue={program.name} required /></label>
          <label>Budget<input name="budget" type="number" min="0.01" step="0.01" defaultValue={program.budget} required /></label>
          <label>Opens<input name="opensAt" type="datetime-local" defaultValue={new Date(new Date(program.opensAt).getTime() - new Date(program.opensAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16)} required /></label>
          <label>Closes<input name="closesAt" type="datetime-local" defaultValue={new Date(new Date(program.closesAt).getTime() - new Date(program.closesAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16)} required /></label>
          <label>Review deadline<input name="reviewDeadline" type="datetime-local" defaultValue={program.reviewDeadline ? new Date(new Date(program.reviewDeadline).getTime() - new Date(program.reviewDeadline).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""} /></label>
          <label className="wide">Description<textarea name="description" defaultValue={program.description ?? ""} /></label>
          <div className="inline-actions"><button className="primary">Save round</button><button type="button" onClick={() => setEditingProgramId("")}>Cancel</button></div>
        </form> : <>
          <b>{program.name}</b><span>{program.status} · {program._count.applications} applications</span>
          <div className="inline-actions"><button onClick={() => setEditingProgramId(program.id)}>Edit round</button>
            <select aria-label={`Status for ${program.name}`} value={program.status} onChange={event => void setProgramStatus(program, event.target.value)}>{["DRAFT", "ACTIVE", "PAUSED", "CLOSED", "ARCHIVED"].map(status => <option key={status}>{status}</option>)}</select>
          </div>
        </>}
      </article>)}
    </section>
    <section className="panel"><h2>Reviewer scoring rubric</h2>
      <p className="muted">Every funding program uses these three equally weighted criteria. Each score is from 1 to 5 and requires a comment.</p>
      <ul>{REQUIRED_CRITERION_NAMES.map(name => <li key={name}>{name}</li>)}</ul>
    </section>
  </div>;
}

function Reports({ user }: { user: User }) {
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
    {user.role === "ADMIN" && <AdminAuditLogs />}
  </div>;
}

function AdminAuditLogs() {
  const [page, setPage] = useState<Page<AuditEntry>>({ items: [], page: 1, pageSize: 25, total: 0, pages: 0 });
  const [error, setError] = useState("");

  async function load(pageNumber = 1) {
    try {
      setPage(await api<Page<AuditEntry>>(`/reports/audit?page=${pageNumber}&pageSize=25`));
      setError("");
    } catch (reason) { setError((reason as Error).message); }
  }
  useEffect(() => { void load(); }, []);

  return <section className="panel">
    <div className="sectionhead"><div><h2>Immutable system audit log</h2><p className="muted">Read-only actions, actors, timestamps and recorded change details.</p></div></div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="tablewrap"><table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Record</th><th>Details</th></tr></thead><tbody>
      {page.items.map(entry => <tr key={entry.id}>
        <td>{new Date(entry.createdAt).toLocaleString()}</td>
        <td>{entry.actor ? `${entry.actor.name} (${entry.actor.role.replaceAll("_", " ")})` : "System"}</td>
        <td>{entry.action.replaceAll("_", " ")}</td>
        <td>{entry.entityType}{entry.entityId ? ` · ${entry.entityId}` : ""}</td>
        <td>{entry.metadata ? JSON.stringify(entry.metadata) : "—"}</td>
      </tr>)}
    </tbody></table>{!page.items.length && !error && <p className="muted empty">No audit entries recorded.</p>}</div>
    <div className="pagination"><span className="muted">{page.total} entries · Page {page.page} of {Math.max(page.pages, 1)}</span><div>
      <button disabled={page.page <= 1} onClick={() => void load(page.page - 1)}>Previous</button>
      <button disabled={page.page >= page.pages} onClick={() => void load(page.page + 1)}>Next</button>
    </div></div>
  </section>;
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
  if (!user) return <Routes>
    <Route path="/" element={<LandingPage />} />
    <Route path="/login" element={<Login onLogin={setUser} />} />
    <Route path="/signup" element={<Signup />} />
    <Route path="/accept-invitation" element={<AcceptInvitation />} />
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
  return <Shell user={user} onLogout={() => void logout()}>
    <Routes>
      <Route path="/" element={<Navigate to={dashboardPath(user.role)} replace />} />
      <Route path="/admin/dashboard" element={user.role === "ADMIN" ? <Dashboard user={user} /> : <Navigate to={dashboardPath(user.role)} replace />} />
      <Route path="/officer/dashboard" element={user.role === "PROGRAM_OFFICER" ? <Dashboard user={user} /> : <Navigate to={dashboardPath(user.role)} replace />} />
      <Route path="/reviewer/dashboard" element={user.role === "REVIEWER" ? <Dashboard user={user} /> : <Navigate to={dashboardPath(user.role)} replace />} />
      <Route path="/applications" element={<Applications user={user} />} />
      <Route path="/applications/:id" element={<ApplicationDetail user={user} />} />
      <Route path="/assignments" element={<AssignmentList user={user} />} />
      <Route path="/management" element={user.role === "REVIEWER" ? <Navigate to={dashboardPath(user.role)} replace /> : <Management user={user} />} />
      <Route path="/reports" element={user.role === "REVIEWER" ? <Navigate to="/" replace /> : <Reports user={user} />} />
      <Route path="/account/password" element={<ChangePassword onLogout={() => void logout()} />} />
      <Route path="*" element={<Navigate to={dashboardPath(user.role)} replace />} />
    </Routes>
  </Shell>;
}
