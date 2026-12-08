"use client";

import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import {
  Appreciation,
  AuthenticatedUser,
  Badge as BadgeRecord,
  DashboardData,
  PeopleReport,
  Submission,
  createAppreciation,
  createEmployee,
  createSubmission,
  getAppreciations,
  getBadges,
  getCurrentUser,
  getDashboard,
  getEmployees,
  getReports,
  getSubmissions,
  signIn,
  signOut,
  updateProfile,
  updateEmployee,
  updateSubmission,
} from "../lib/auth";

type Role = AuthenticatedUser["role"];
type IconName =
  | "home"
  | "users"
  | "message"
  | "heart"
  | "chart"
  | "search"
  | "bell"
  | "plus"
  | "arrow"
  | "chevron"
  | "clock"
  | "check"
  | "spark"
  | "file"
  | "user"
  | "logout"
  | "filter"
  | "download"
  | "send"
  | "award"
  | "menu"
  | "close"
  | "lock";

const iconPaths: Record<IconName, ReactNode> = {
  home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  message: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" /></>,
  heart: <><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8z" /></>,
  chart: <><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-5 5" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  chevron: <path d="m9 18 6-6-6-6" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3z" /><path d="m19 14 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2z" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></>,
  filter: <><path d="M4 7h16M7 12h10M10 17h4" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5M12 15V3" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4z" /><path d="M22 2 11 13" /></>,
  award: <><circle cx="12" cy="8" r="6" /><path d="m8.2 13.5-1.3 8.3 5.1-3 5.1 3-1.3-8.3" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
};

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconPaths[name]}
    </svg>
  );
}

type NewSubmission = Pick<Submission, "title" | "type" | "summary"> & {
  recipient_email?: string;
  badge_slug?: string;
};

const navByRole: Record<Role, { label: string; icon: IconName }[]> = {
  hr: [
    { label: "Overview", icon: "home" },
    { label: "Employees", icon: "users" },
    { label: "Feedback", icon: "message" },
    { label: "Appreciation", icon: "heart" },
    { label: "Reports", icon: "chart" },
  ],
  employee: [
    { label: "Overview", icon: "home" },
    { label: "My profile", icon: "user" },
    { label: "My submissions", icon: "message" },
    { label: "New feedback", icon: "plus" },
  ],
};

function Avatar({ initials, color = "mint", small = false }: { initials: string; color?: string; small?: boolean }) {
  return <span className={`avatar avatar-${color}${small ? " avatar-small" : ""}`}>{initials}</span>;
}

function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="heading-action">{action}</div>}
    </div>
  );
}

function StatusPill({ status }: { status: Submission["status"] }) {
  const className = status === "Resolved" ? "status-green" : status === "Action taken" ? "status-sage" : "status-amber";
  return <span className={`status-pill ${className}`}><span />{status}</span>;
}

function Login({ onLogin, initialError }: { onLogin: (email: string, password: string) => Promise<void>; initialError?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError ?? "");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await onLogin(email, password);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Sign-in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-topbar">
        <a className="brand" href="#" aria-label="PeopleFlow home">
          <span className="brand-mark"><span /><span /><span /></span>
          <span>peopleflow</span>
        </a>
        <span className="login-top-note">A little better, together.</span>
      </div>
      <div className="login-layout">
        <section className="login-story">
          <div className="story-tag"><span className="live-dot" /> YOUR PEOPLE, IN FLOW</div>
          <h1>Good work<br />starts with <em>good people.</em></h1>
          <p>A thoughtful space to share feedback, celebrate each other, and make work feel a little more human.</p>
          <div className="story-quote">
            <div className="quote-stars">★★★★★</div>
            <p>“It feels good to know my voice has a place here.”</p>
            <div className="quote-person"><Avatar initials="MC" color="peach" small /><span><b>Maya Chen</b><small>Product team</small></span></div>
          </div>
          <div className="story-decoration decoration-one" />
          <div className="story-decoration decoration-two" />
        </section>
        <section className="login-card">
          <div className="login-card-heading">
            <div className="eyebrow">WELCOME TO PEOPLEFLOW</div>
            <h2>Let&apos;s get you in.</h2>
            <p>Sign in with your PeopleFlow account.</p>
          </div>
          <form className="login-form" onSubmit={submit}>
            <label htmlFor="email">Work email</label>
            <input id="email" type="email" placeholder="you@company.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <div className="password-label"><label htmlFor="password">Password</label></div>
            <input id="password" type="password" placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            <button className="button button-primary login-submit" type="submit" disabled={submitting}>{submitting ? "Signing in..." : "Sign in"} <Icon name="arrow" size={17} /></button>
          </form>
          {error && <div className="login-error" role="alert"><Icon name="close" size={15} /><span>{error}</span></div>}
          <div className="demo-note"><Icon name="lock" size={16} /><span>Your role and workspace are determined by your account.</span></div>
          <p className="login-terms">By continuing, you agree to our <a href="#terms">Terms</a> and <a href="#privacy">Privacy Policy</a>.</p>
        </section>
      </div>
      <footer className="login-footer"><span>© 2024 PeopleFlow</span><span>Made for people, by people <span className="footer-heart">♥</span></span></footer>
    </main>
  );
}

function MetricCard({ label, value, change, icon, tone }: { label: string; value: string; change: string; icon: IconName; tone: string }) {
  return (
    <article className="metric-card">
      <div className="metric-top"><span className={`metric-icon ${tone}`}><Icon name={icon} size={19} /></span><span className="metric-change">{change}</span></div>
      <div className="metric-value">{value}</div>
      <div className="metric-label">{label}</div>
    </article>
  );
}

function Dashboard({
  user,
  onNavigate,
  items,
  data,
  appreciations,
  badges,
}: {
  user: AuthenticatedUser;
  onNavigate: (page: string) => void;
  items: Submission[];
  data: DashboardData | null;
  appreciations: Appreciation[];
  badges: BadgeRecord[];
}) {
  const isHr = user.role === "hr";
  const firstName = user.name.split(" ")[0];
  const counts = data?.counts ?? {};
  const myAwards = appreciations.filter((item) => item.recipient_id === user.id);
  const recent = data?.recent_submissions ?? items.slice(0, 3);
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).toUpperCase();
  return (
    <>
      <SectionHeading
        eyebrow={today}
        title={`Good morning, ${firstName}`}
        description={isHr ? "Here’s what’s happening with your people today." : "A little space to reflect, share, and celebrate."}
        action={<button className="button button-secondary" onClick={() => onNavigate(isHr ? "Reports" : "My profile")}><Icon name="chart" size={16} /> {isHr ? "View reports" : "View my profile"}</button>}
      />
      {isHr ? (
        <>
          <div className="metric-grid">
            <MetricCard label="Total employees" value={String(counts.employees ?? 0)} change="Persisted profiles" icon="users" tone="tone-green" />
            <MetricCard label="Open feedback" value={String(counts.open_submissions ?? 0)} change="Waiting for HR" icon="message" tone="tone-lilac" />
            <MetricCard label="Resolved this month" value={String(counts.resolved_this_month ?? 0)} change="Updated conversations" icon="check" tone="tone-peach" />
            <MetricCard label="Appreciation shared" value={String(counts.appreciations_this_month ?? 0)} change="This month" icon="heart" tone="tone-yellow" />
          </div>
          <div className="dashboard-grid">
            <section className="panel recent-panel">
              <div className="panel-heading"><div><h2>Recent feedback</h2><p>Keep a pulse on what your people are saying.</p></div><button className="text-button" onClick={() => onNavigate("Feedback")}>View inbox <Icon name="arrow" size={15} /></button></div>
              <div className="feedback-list">
                {recent.length > 0 ? recent.map((item) => (
                  <button className="feedback-row" key={item.record_id} onClick={() => onNavigate("Feedback")}>
                    <Avatar initials={item.employee_initials} color="lavender" />
                    <span className="feedback-main"><b>{item.title}</b><small>{item.employee_name} · {item.employee_team}</small></span>
                    <span className={`type-label type-${item.type.toLowerCase()}`}>{item.type}</span>
                    <span className="feedback-time">{item.date}</span>
                    <StatusPill status={item.status} />
                    <Icon name="chevron" size={16} />
                  </button>
                )) : <div className="empty-state">New conversations will appear here.</div>}
              </div>
            </section>
            <aside className="attention-card">
              <div className="attention-icon"><Icon name="spark" size={20} /></div>
              <div className="eyebrow">A GENTLE NUDGE</div>
              <h2>A few things need your attention.</h2>
              <p>Being heard makes a difference. Here are a few conversations waiting for you.</p>
              <div className="attention-item"><span className="attention-count">{String(counts.open_submissions ?? 0).padStart(2, "0")}</span><span><b>Feedback to review</b><small>Open conversations</small></span><Icon name="chevron" size={16} /></div>
              <div className="attention-item"><span className="attention-count">{String(counts.pending_invites ?? 0).padStart(2, "0")}</span><span><b>Pending invites</b><small>Profiles awaiting activation</small></span><Icon name="chevron" size={16} /></div>
              <button className="button button-dark full-button" onClick={() => onNavigate("Feedback")}>Take a look <Icon name="arrow" size={16} /></button>
            </aside>
          </div>
          <section className="appreciation-banner">
            <span className="banner-spark"><Icon name="heart" size={21} /></span>
            <div><b>Good things are happening.</b><p>Your team shared {counts.appreciations_this_month ?? 0} moments of appreciation this month. Keep that feeling going.</p></div>
            <button className="text-button" onClick={() => onNavigate("Appreciation")}>See the good <Icon name="arrow" size={15} /></button>
            <span className="banner-decoration">✳</span>
          </section>
        </>
      ) : (
        <>
          <section className="employee-welcome panel">
            <div className="welcome-copy"><span className="eyebrow">YOUR PEOPLEFLOW</span><h2>Your voice helps make work better.</h2><p>Share what’s on your mind, or take a moment to celebrate someone who made your day.</p><button className="button button-dark" onClick={() => onNavigate("New feedback")}><Icon name="plus" size={16} /> Share something</button></div>
            <div className="welcome-art"><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><span className="art-center"><Icon name="heart" size={29} /></span><span className="art-leaf leaf-one">✳</span><span className="art-leaf leaf-two">✦</span></div>
          </section>
          <div className="employee-stat-grid">
            <MetricCard label="Submissions" value={String(items.length)} change="Since you joined" icon="message" tone="tone-green" />
            <MetricCard label="Moments celebrated" value={String(counts.appreciations_received ?? 0)} change="Keep the good going" icon="heart" tone="tone-peach" />
            <MetricCard label="Badges earned" value={String(counts.badges_earned ?? 0)} change="You’re a bright spot" icon="award" tone="tone-yellow" />
          </div>
          <div className="dashboard-grid employee-lower-grid">
            <section className="panel recent-panel">
              <div className="panel-heading"><div><h2>Your recent submissions</h2><p>Stay in the loop with your ideas and feedback.</p></div><button className="text-button" onClick={() => onNavigate("My submissions")}>See all <Icon name="arrow" size={15} /></button></div>
              <div className="submission-list">
                {items.length > 0 ? items.slice(0, 2).map((item) => <SubmissionRow key={item.id} item={item} onClick={() => onNavigate("My submissions")} />) : <div className="empty-state">Your first conversation can start here.</div>}
              </div>
            </section>
            <section className="panel badge-preview">
              <div className="panel-heading"><div><h2>Your bright spots</h2><p>Little things worth celebrating.</p></div><button className="text-button" onClick={() => onNavigate("My profile")}>All badges <Icon name="arrow" size={15} /></button></div>
              {myAwards.length > 0 ? <div className="badge-row">
                {myAwards.slice(0, 3).map((award) => <Badge key={award.id} icon="award" name={award.badge_name} color={award.badge_tone} />)}
              </div> : <div className="empty-state">Your first bright spot is waiting. {badges.length > 0 && `${badges.length} badges are ready to earn.`}</div>}
            </section>
          </div>
        </>
      )}
    </>
  );
}

function SubmissionRow({ item, onClick }: { item: Submission; onClick: () => void }) {
  return (
    <button className="submission-row" onClick={onClick}>
      <span className={`submission-type-icon type-icon-${item.type.toLowerCase()}`}><Icon name={item.type === "Appreciation" ? "heart" : "message"} size={17} /></span>
      <span className="submission-row-copy"><b>{item.title}</b><small>{item.id} · {item.date}</small></span>
      <StatusPill status={item.status} />
      <Icon name="chevron" size={16} />
    </button>
  );
}

function EmployeesPage() {
  const [query, setQuery] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [employees, setEmployees] = useState<AuthenticatedUser[]>([]);
  const [metrics, setMetrics] = useState({ total: 0, active: 0, on_leave: 0, pending_invites: 0 });
  const [error, setError] = useState("");
  const filtered = employees.filter((person) => `${person.name} ${person.title} ${person.team}`.toLowerCase().includes(query.toLowerCase()));

  async function loadEmployees() {
    try {
      const result = await getEmployees();
      setEmployees(result.employees);
      setMetrics({
        total: result.total,
        active: result.active,
        on_leave: result.on_leave,
        pending_invites: result.pending_invites,
      });
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load employee records.");
    }
  }

  useEffect(() => {
    void loadEmployees();
  }, []);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await createEmployee({
        name: String(form.get("name") ?? ""),
        email: String(form.get("email") ?? ""),
        title: String(form.get("title") ?? ""),
        team: String(form.get("team") ?? ""),
      });
      setInviteOpen(false);
      setNotice("Profile saved as Pending invite. No invitation email was sent.");
      await loadEmployees();
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : "Could not create employee profile.");
    }
  }

  async function changeStatus(employee: AuthenticatedUser, status: "Active" | "On leave" | "Inactive") {
    try {
      await updateEmployee(employee.id, { status });
      await loadEmployees();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update employee status.");
    }
  }

  return (
    <>
      <SectionHeading eyebrow="YOUR PEOPLE" title="Employees" description="Get to know the people who make your team, your team." action={<button className="button button-primary" onClick={() => setInviteOpen(true)}><Icon name="plus" size={16} /> Invite employee</button>} />
      {notice && <div className="notice-banner"><Icon name="check" size={17} />{notice}<button onClick={() => setNotice("")}><Icon name="close" size={15} /></button></div>}
      {error && <div className="login-error" role="alert">{error}</div>}
      <div className="metric-grid compact-metrics">
        <MetricCard label="All employee profiles" value={String(metrics.total)} change={`${metrics.active} active`} icon="users" tone="tone-green" />
        <MetricCard label="Pending invites" value={String(metrics.pending_invites)} change="No email delivery configured" icon="spark" tone="tone-lilac" />
        <MetricCard label="On leave" value={String(metrics.on_leave)} change="Persisted status" icon="heart" tone="tone-peach" />
      </div>
      <section className="panel directory-panel">
        <div className="panel-heading directory-heading"><div><h2>Everyone, together</h2><p>A little snapshot of your growing team.</p></div><div className="directory-tools"><label className="search-field"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people..." /></label><button className="button button-secondary"><Icon name="filter" size={16} /> Filter</button></div></div>
        <div className="table-wrap">
          <table><thead><tr><th>NAME</th><th>TEAM</th><th>ROLE</th><th>STATUS</th><th /></tr></thead>
            <tbody>{filtered.map((person) => <tr key={person.id}><td><span className="table-person"><Avatar initials={person.initials} color="lavender" small /><b>{person.name}</b></span></td><td>{person.team}</td><td>{person.title}</td><td>{person.status === "Pending invite" ? <span className="employee-status"><span />{person.status}</span> : <select className="employee-status-select" aria-label={`Update status for ${person.name}`} value={person.status} onChange={(event) => void changeStatus(person, event.target.value as "Active" | "On leave" | "Inactive")}><option>Active</option><option>On leave</option><option>Inactive</option></select>}</td><td><span className="icon-button" aria-hidden="true"><Icon name="chevron" size={17} /></span></td></tr>)}</tbody>
          </table>
          {filtered.length === 0 && <div className="empty-state">{error ? "Employee records could not be loaded." : "No teammates match that search."}</div>}
        </div>
        <div className="table-footer"><span>Showing <b>{filtered.length}</b> of {metrics.total} employee profiles</span></div>
      </section>
      {inviteOpen && <Modal title="Add an employee profile" description="This saves a pending profile; invitation delivery is not configured." onClose={() => setInviteOpen(false)}><form className="modal-form" onSubmit={(event) => void invite(event)}><label>Full name<input name="name" required placeholder="e.g. Jamie Rivera" /></label><label>Work email<input name="email" type="email" required placeholder="jamie@company.com" /></label><label>Job title<input name="title" required placeholder="e.g. Product Designer" /></label><label>Team<select name="team" defaultValue="" required><option value="" disabled>Choose a team</option><option>Design</option><option>Engineering</option><option>People</option><option>Marketing</option><option>Operations</option></select></label><div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setInviteOpen(false)}>Cancel</button><button className="button button-primary" type="submit">Save profile <Icon name="arrow" size={15} /></button></div></form></Modal>}
    </>
  );
}

function FeedbackPage({ items, onUpdate }: { items: Submission[]; onUpdate: (item: Submission) => void }) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [filter, setFilter] = useState("All");
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState<Submission["status"]>("Action taken");
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const visible = items.filter((item) => filter === "All" || item.type === filter);
  const active = visible.find((item) => item.record_id === selectedId) ?? visible[0];

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || !reply.trim()) return;
    setSaving(true);
    setError("");
    try {
      const updated = await updateSubmission(active.record_id, {
        response: reply.trim(),
        status,
      });
      onUpdate(updated);
      setReply("");
      setSent(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save your response.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <SectionHeading eyebrow="LISTENING IS THE FIRST STEP" title="Feedback & care" description="Every conversation is a chance to make things better." />
      <div className="inbox-layout">
        <section className="panel inbox-panel">
          <div className="inbox-toolbar"><label className="search-field"><Icon name="search" size={17} /><input placeholder="Find a conversation..." /></label><button className="icon-button" aria-label="Filter"><Icon name="filter" size={17} /></button></div>
          <div className="filter-tabs">{["All", "Feedback", "Complaint", "Appreciation"].map((item) => <button className={filter === item ? "active" : ""} key={item} onClick={() => { setFilter(item); setSelectedId(null); }}>{item}<span>{item === "All" ? items.length : items.filter((submission) => submission.type === item).length}</span></button>)}</div>
          <div className="inbox-items">{visible.map((item) => <button key={item.record_id} className={`inbox-item${item.record_id === active?.record_id ? " selected" : ""}`} onClick={() => { setSelectedId(item.record_id); setSent(false); setError(""); }}><span className="inbox-item-top"><Avatar initials={item.employee_initials} color="lavender" small /><span><b>{item.employee_name}</b><small>{item.date}</small></span><span className={`type-label type-${item.type.toLowerCase()}`}>{item.type}</span></span><strong>{item.title}</strong><p>{item.summary}</p><StatusPill status={item.status} /></button>)}</div>
        </section>
        {active ? <section className="panel conversation-panel">
          <div className="conversation-top"><div><span className={`type-label type-${active.type.toLowerCase()}`}>{active.type}</span><span className="submission-id">{active.id}</span></div><button className="icon-button"><Icon name="menu" size={18} /></button></div>
          <h2>{active.title}</h2><div className="conversation-author"><Avatar initials={active.employee_initials} color="lavender" /><span><b>{active.employee_name}</b><small>{active.employee_title} · {active.employee_team} · Shared {active.date}</small></span></div>
          <div className="conversation-message"><p>{active.summary}</p></div>
          <div className="conversation-meta"><span><Icon name="clock" size={15} /> First response due in 1 day</span><button className="text-button">Assign to me <Icon name="chevron" size={14} /></button></div>
          <div className="timeline"><span className="timeline-line" /><div className="timeline-entry"><span className="timeline-dot" /><span><b>Conversation started</b><small>{active.date} · Shared privately with HR</small></span></div>{active.response && <div className="timeline-entry"><span className="timeline-dot done" /><span><b>HR team replied</b><small>{active.response}</small></span></div>}</div>
          {sent && <div className="reply-success"><Icon name="check" size={17} /> Your response has been saved for {active.employee_name}.</div>}
          {error && <div className="login-error" role="alert">{error}</div>}
          <form className="reply-form" onSubmit={(event) => void sendReply(event)}><label htmlFor="reply">Your response <span>Only shared with {active.employee_name}</span></label><textarea id="reply" value={reply} onChange={(event) => setReply(event.target.value)} placeholder="A thoughtful response can make all the difference..." required /><label htmlFor="response-status">Update status</label><select id="response-status" value={status} onChange={(event) => setStatus(event.target.value as Submission["status"])}><option>Action taken</option><option>Resolved</option><option>In review</option></select><div className="reply-actions"><button className="button button-primary" disabled={saving}><Icon name="send" size={15} /> {saving ? "Saving..." : "Save response"}</button></div></form>
        </section> : <section className="panel empty-state">No conversations in this category just yet.</section>}
      </div>
    </>
  );
}

function Badge({ icon, name, color }: { icon: IconName; name: string; color: string }) {
  return <div className="badge-item"><span className={`badge-medal ${color}`}><Icon name={icon} size={21} /></span><b>{name}</b><small>Earned this month</small></div>;
}

function AppreciationPage() {
  const [appreciations, setAppreciations] = useState<Appreciation[]>([]);
  const [badges, setBadges] = useState<BadgeRecord[]>([]);
  const [employees, setEmployees] = useState<AuthenticatedUser[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const [recognitions, badgeRecords, employeeData] = await Promise.all([
        getAppreciations(),
        getBadges(),
        getEmployees(),
      ]);
      setAppreciations(recognitions);
      setBadges(badgeRecords);
      setEmployees(employeeData.employees.filter((employee) => employee.status === "Active"));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load appreciation records.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function giveBadge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await createAppreciation({
        recipient_email: String(form.get("recipient_email") ?? ""),
        badge_slug: String(form.get("badge_slug") ?? ""),
        message: String(form.get("message") ?? ""),
      });
      setOpen(false);
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save appreciation.");
    }
  }

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const monthly = appreciations.filter((item) => item.created_at * 1000 >= monthStart.getTime());
  const leaderboard = Object.values(monthly.reduce<Record<string, { name: string; initials: string; count: number }>>((result, item) => {
    result[item.recipient_name] ??= { name: item.recipient_name, initials: item.recipient_initials, count: 0 };
    result[item.recipient_name].count += 1;
    return result;
  }, {})).sort((a, b) => b.count - a.count);
  return (
    <>
      <SectionHeading eyebrow="CELEBRATE THE GOOD" title="Appreciation" description="A little recognition goes a long way. Look at all the good your people are sharing." action={<button className="button button-primary" onClick={() => setOpen(true)}><Icon name="plus" size={16} /> Give a badge</button>} />
      {error && <div className="login-error" role="alert">{error}</div>}
      <div className="appreciation-hero"><div><span className="eyebrow">THIS MONTH, TOGETHER</span><h2>Good things grow<br />when we share them.</h2><p>{monthly.length} moments of appreciation shared across your team this month.</p><button className="button button-dark" onClick={() => setOpen(true)}>Share some gratitude <Icon name="arrow" size={15} /></button></div><div className="gratitude-art"><span>♡</span><i>✳</i><b>✦</b><small>✧</small></div></div>
      <div className="appreciation-columns">
        <section className="panel recognition-panel"><div className="panel-heading"><div><h2>Recent recognition</h2><p>Kind words, passed along.</p></div><button className="text-button">This month <Icon name="chevron" size={14} /></button></div>
          {appreciations.length ? appreciations.slice(0, 8).map((item) => <div className="recognition-row" key={item.id}><Avatar initials={item.recipient_initials} color="peach" /><div className="recognition-copy"><b>{item.recipient_name} <span>from {item.sender_name}</span></b><p>“{item.message}”</p><span className={`recognition-badge ${item.badge_tone}`}><Icon name="award" size={13} /> {item.badge_name}</span></div><span className="recognition-heart">♡</span></div>) : <div className="empty-state">Appreciation shared by your team will appear here.</div>}
        </section>
        <section className="panel leaderboard-panel"><div className="panel-heading"><div><h2>Kindness in action</h2><p>Appreciation shared this month.</p></div><button className="icon-button"><Icon name="menu" size={17} /></button></div>
          {leaderboard.slice(0, 5).map((person, index) => <div className="leader-row" key={person.name}><span className={`leader-rank${index === 0 ? " rank-first" : ""}`}>{String(index + 1).padStart(2, "0")}</span><Avatar initials={person.initials} color="peach" small /><b>{person.name}</b><span className="leader-count"><Icon name="heart" size={14} /> {person.count}</span></div>)}
          <div className="leader-note"><Icon name="spark" size={16} /> Every kind word makes a difference.</div>
        </section>
      </div>
      {open && <Modal title="Give a badge" description="A thoughtful note will be saved to the recipient’s PeopleFlow profile." onClose={() => setOpen(false)}><form className="modal-form" onSubmit={(event) => void giveBadge(event)}><label>Teammate<select name="recipient_email" required defaultValue=""><option value="" disabled>Choose an employee</option>{employees.map((employee) => <option key={employee.id} value={employee.email}>{employee.name} · {employee.team}</option>)}</select></label><label>Badge<select name="badge_slug" required defaultValue=""><option value="" disabled>Choose a badge</option>{badges.map((badge) => <option key={badge.id} value={badge.slug}>{badge.name}</option>)}</select></label><label>Your note<textarea name="message" rows={3} minLength={3} required placeholder="What did they do that made a difference?" /></label><div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setOpen(false)}>Cancel</button><button className="button button-primary" type="submit">Share appreciation</button></div></form></Modal>}
    </>
  );
}

function ReportsPage() {
  const [report, setReport] = useState<PeopleReport | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void getReports().then(setReport).catch((loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : "Could not load people insights.");
    });
  }, []);
  const maxCount = Math.max(1, ...(report?.months.map((month) => month.feedback_count + month.other_count) ?? []));
  return (
    <>
      <SectionHeading eyebrow="A LITTLE PERSPECTIVE" title="People insights" description="Patterns that help us take better care of each other." action={<button className="button button-secondary"><Icon name="download" size={16} /> Export report</button>} />
      {error && <div className="login-error" role="alert">{error}</div>}
      <div className="report-period"><span>Showing insights for</span><span className="button button-secondary">{report?.months.at(-1)?.month ?? "Loading"} <Icon name="chevron" size={15} /></span><span className="report-updated">From saved records</span></div>
      <div className="metric-grid">
        <MetricCard label="People who shared" value={`${report?.metrics.people_shared_percent ?? 0}%`} change="Last six months" icon="users" tone="tone-green" />
        <MetricCard label="Average response time" value={`${report?.metrics.average_response_days ?? 0} days`} change="For responded items" icon="clock" tone="tone-lilac" />
        <MetricCard label="Conversations closed" value={`${report?.metrics.closed_percent ?? 0}%`} change="Last six months" icon="check" tone="tone-peach" />
        <MetricCard label="Appreciation moments" value={String(report?.metrics.appreciations ?? 0)} change="Last six months" icon="heart" tone="tone-yellow" />
      </div>
      <div className="reports-grid">
        <section className="panel chart-panel"><div className="panel-heading"><div><h2>Listening over time</h2><p>Submissions across the last 6 months.</p></div><span className="chart-legend"><i /> Feedback</span></div>
          <div className="bar-chart"><div className="chart-y-labels"><span>{maxCount}</span><span>{Math.round(maxCount * .75)}</span><span>{Math.round(maxCount * .5)}</span><span>{Math.round(maxCount * .25)}</span><span>0</span></div><div className="chart-plot"><div className="chart-grid-lines"><i /><i /><i /><i /><i /></div><div className="chart-bars">{(report?.months ?? []).map((bar) => <div className="chart-month" key={bar.month}><div className="bar-pair"><i style={{ height: `${100 * bar.feedback_count / maxCount}%` }} /><i style={{ height: `${100 * bar.other_count / maxCount}%` }} /></div><span>{bar.month.slice(5)}</span></div>)}</div></div></div>
        </section>
        <section className="panel department-panel"><div className="panel-heading"><div><h2>By team</h2><p>People finding their voice.</p></div><Icon name="users" size={18} /></div>
          {(report?.teams ?? []).map((dept) => <div className="department-bar" key={dept.name}><div className="department-label"><b>{dept.name}</b><small>{dept.submissions} submissions · {dept.participation_percent}%</small></div><div className="progress-track"><span style={{ width: `${dept.participation_percent}%` }} /></div></div>)}
        </section>
      </div>
      <section className="insight-callout"><span className="attention-icon"><Icon name="spark" size={19} /></span><div><b>A small thing worth noticing</b><p>{report?.metrics.people_shared_percent ?? 0}% of active employees shared a conversation during this reporting period.</p></div></section>
    </>
  );
}

function ProfilePage({ onNavigate, items, user, onProfileChange }: { onNavigate: (page: string) => void; items: Submission[]; user: AuthenticatedUser; onProfileChange: (user: AuthenticatedUser) => void }) {
  const [awards, setAwards] = useState<Appreciation[]>([]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void getAppreciations().then((records) => {
      setAwards(records.filter((item) => item.recipient_id === user.id));
    }).catch((loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : "Could not load profile awards.");
    });
  }, [user.id]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const updated = await updateProfile({
        name: String(form.get("name") ?? ""),
        bio: String(form.get("bio") ?? ""),
      });
      onProfileChange(updated);
      setEditing(false);
      setError("");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update your profile.");
    }
  }
  return (
    <>
      <SectionHeading eyebrow="YOUR LITTLE CORNER" title="My profile" description="A collection of the good you bring to work." action={<button className="button button-secondary" onClick={() => setEditing(true)}><Icon name="user" size={16} /> Edit profile</button>} />
      {error && <div className="login-error" role="alert">{error}</div>}
      <section className="profile-hero panel"><div className="profile-avatar">{user.initials}</div><div className="profile-identity"><span className="eyebrow">EMPLOYEE · {user.title.toUpperCase()}</span><h2>{user.name}</h2><p>{user.bio || `${user.title} on the ${user.team} team.`}</p><div className="profile-meta"><span><Icon name="users" size={15} /> {user.team} team</span><span><Icon name="clock" size={15} /> {user.email}</span></div></div><div className="profile-stats"><div><b>{items.length}</b><span>Things shared</span></div><i /><div><b>{new Set(awards.map((award) => award.badge_slug)).size}</b><span>Badges earned</span></div></div></section>
      <div className="profile-content-grid">
        <section className="panel profile-badges-panel"><div className="panel-heading"><div><h2>Your bright spots</h2><p>Little things people notice about you.</p></div></div>{awards.length > 0 ? <div className="profile-badges">{awards.map((award) => <Badge key={award.id} icon="award" name={award.badge_name} color={award.badge_tone} />)}</div> : <div className="empty-state">Your first bright spot is waiting.</div>}</section>
        <section className="panel certificate-panel"><div className="panel-heading"><div><h2>Certificates</h2><p>Little milestones, kept safe.</p></div><Icon name="file" size={18} /></div><div className="empty-state">Certificates will appear here when available.</div></section>
      </div>
      <section className="panel profile-submissions"><div className="panel-heading"><div><h2>Your recent conversations</h2><p>What you’ve shared, and where things stand.</p></div><button className="text-button" onClick={() => onNavigate("My submissions")}>View all <Icon name="arrow" size={15} /></button></div>{items.length > 0 ? items.slice(0, 2).map((item) => <SubmissionRow key={item.id} item={item} onClick={() => onNavigate("My submissions")} />) : <div className="empty-state">Your shared conversations will appear here.</div>}</section>
      {editing && <Modal title="Edit your profile" description="Update the name and introduction shown to your team." onClose={() => setEditing(false)}><form className="modal-form" onSubmit={(event) => void saveProfile(event)}><label>Full name<input name="name" required minLength={2} defaultValue={user.name} /></label><label>About you<textarea name="bio" maxLength={500} defaultValue={user.bio} rows={3} /></label><div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setEditing(false)}>Cancel</button><button type="submit" className="button button-primary">Save profile</button></div></form></Modal>}
    </>
  );
}

function SubmissionsPage({ onNavigate, items }: { onNavigate: (page: string) => void; items: Submission[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState("All");
  const visible = items.filter((item) => filter === "All" || item.type === filter);
  const active = items.find((item) => item.id === selectedId);
  return (
    <>
      <SectionHeading       eyebrow="YOUR VOICE MATTERS" title={active ? "A conversation" : "My submissions"} description={active ? "A little progress, one thoughtful step at a time." : "Every thought you share helps shape a better workplace."} action={active ? <button className="button button-secondary" onClick={() => setSelectedId(null)}>← All submissions</button> : <button className="button button-primary" onClick={() => onNavigate("New feedback")}><Icon name="plus" size={16} /> Share something</button>} />
      {active ? <section className="panel submission-detail"><div className="conversation-top"><div><span className={`type-label type-${active.type.toLowerCase()}`}>{active.type}</span><span className="submission-id">{active.id}</span></div><StatusPill status={active.status} /></div><h2>{active.title}</h2><p className="submission-date">Shared privately with HR · {active.date}</p><div className="conversation-message"><p>{active.summary}</p></div><div className="detail-progress"><div className="progress-step complete"><span><Icon name="check" size={14} /></span><div><b>Shared with HR</b><small>{active.date}</small></div></div><div className="progress-step complete"><span><Icon name="check" size={14} /></span><div><b>Being looked into</b><small>Your HR team has picked this up</small></div></div><div className={`progress-step${active.status === "In review" ? " current" : " complete"}`}><span>{active.status === "In review" ? <Icon name="clock" size={14} /> : <Icon name="check" size={14} />}</span><div><b>{active.status === "In review" ? "In review" : active.status === "Resolved" ? "Conversation resolved" : "Action taken"}</b><small>{active.status === "In review" ? "We’ll let you know when there’s an update" : "Your feedback made a difference"}</small></div></div></div>{active.response && <div className="hr-response"><div className="response-title"><Avatar initials="HR" color="mint" small /><span><b>A note from your HR team</b><small>PeopleFlow · {active.date}</small></span></div><p>{active.response}</p></div>}</section> :
      <section className="panel my-submissions-panel"><div className="filter-tabs submission-tabs">{["All", "Feedback", "Complaint", "Appreciation"].map((item) => <button className={filter === item ? "active" : ""} key={item} onClick={() => setFilter(item)}>{item}</button>)}</div>{visible.map((item) => <button className="my-submission-card" key={item.id} onClick={() => setSelectedId(item.id)}><span className={`submission-type-icon type-icon-${item.type.toLowerCase()}`}><Icon name={item.type === "Appreciation" ? "heart" : "message"} size={17} /></span><span className="my-submission-copy"><span><b>{item.title}</b><StatusPill status={item.status} /></span><small>{item.id} · {item.date} · {item.type}</small><p>{item.summary}</p>{item.response && <span className="response-preview"><Icon name="message" size={14} /> Your HR team replied</span>}</span><Icon name="chevron" size={18} /></button>)}</section>}
    </>
  );
}

function FeedbackForm({ onSubmit, badges }: { onSubmit: (item: NewSubmission) => Promise<void>; badges: BadgeRecord[] }) {
  const [kind, setKind] = useState<"Feedback" | "Complaint" | "Appreciation">("Feedback");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError("");
    try {
      await onSubmit({
        title: String(form.get("title") ?? ""),
        type: kind,
        summary: String(form.get("message") ?? ""),
        ...(kind === "Appreciation" ? {
          recipient_email: String(form.get("recipient_email") ?? ""),
          badge_slug: String(form.get("badge_slug") ?? ""),
        } : {}),
      });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not save your message.");
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <>
      <SectionHeading eyebrow="A SAFE SPACE TO SHARE" title="What’s on your mind?" description="Your voice matters here. Share openly — your message goes straight to the People team." />
      <div className="new-feedback-layout">
        <section className="panel feedback-form-panel"><form onSubmit={(event) => void submit(event)}>
          <fieldset><legend>What would you like to share?</legend><div className="feedback-kind-options">{([{ name: "Feedback", icon: "message", desc: "An idea or thought" }, { name: "Complaint", icon: "heart", desc: "Something to address" }, { name: "Appreciation", icon: "spark", desc: "Celebrate someone" }] as const).map((item) => <button type="button" key={item.name} className={`kind-option${kind === item.name ? " selected" : ""}`} onClick={() => setKind(item.name)}><Icon name={item.icon} size={18} /><b>{item.name}</b><small>{item.desc}</small><span className="radio-dot" /></button>)}</div></fieldset>
          {kind === "Appreciation" && <><label>Teammate’s work email<input name="recipient_email" type="email" required placeholder="teammate@company.com" /></label><label>Badge<select name="badge_slug" required defaultValue=""><option value="" disabled>Choose a badge</option>{badges.map((badge) => <option key={badge.slug} value={badge.slug}>{badge.name}</option>)}</select></label></>}
          <label htmlFor="feedback-title">Give it a title<input id="feedback-title" name="title" required placeholder="A short summary of what’s on your mind" /></label>
          <label htmlFor="feedback-message">Tell us a little more<textarea id="feedback-message" name="message" required rows={5} placeholder="Take your time. The more you share, the better we can understand..." /></label>
          <div className="privacy-choice"><span className="privacy-icon"><Icon name="user" size={17} /></span><span><b>Share privately with HR</b><small>Only your People team will see your message.</small></span><span className="privacy-toggle"><i /></span></div>
          <label className="optional-file">Add a file <span>Optional</span><input type="file" /></label>
          {error && <div className="login-error" role="alert">{error}</div>}
          <div className="form-submit-row"><span><Icon name="lock" size={15} /> Your message is private and secure.</span><button className="button button-primary" disabled={submitting}>{submitting ? "Saving..." : kind === "Appreciation" ? "Share appreciation" : "Send to HR"} <Icon name="arrow" size={15} /></button></div>
        </form></section>
        <aside className="feedback-side-note"><span className="side-note-art"><Icon name="heart" size={26} /></span><h2>A little honesty can make a big difference.</h2><p>Thanks for taking a moment to help make this a better place to work. We read every message with care.</p><div className="side-note-promise"><Icon name="check" size={16} /><span><b>Always confidential</b><small>Your message is only shared with HR.</small></span></div><div className="side-note-promise"><Icon name="clock" size={16} /><span><b>We’ll get back to you</b><small>Usually within 2 business days.</small></span></div></aside>
      </div>
    </>
  );
}

function Modal({ title, description, children, onClose }: { title: string; description: string; children: ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close icon-button" onClick={onClose} aria-label="Close dialog"><Icon name="close" size={18} /></button><div className="eyebrow">PEOPLEFLOW</div><h2 id="modal-title">{title}</h2><p>{description}</p>{children}</section></div>;
}

export default function Home() {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [authCheckError, setAuthCheckError] = useState("");
  const [page, setPage] = useState("Overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [userSubmissions, setUserSubmissions] = useState<Submission[]>([]);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [badges, setBadges] = useState<BadgeRecord[]>([]);
  const [appreciations, setAppreciations] = useState<Appreciation[]>([]);
  const [dataError, setDataError] = useState("");
  const role = user?.role ?? null;
  const navigation = useMemo(() => role ? navByRole[role] : [], [role]);

  useEffect(() => {
    let active = true;
    void getCurrentUser()
      .then((authenticatedUser) => {
        if (active) {
          setUser(authenticatedUser);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setAuthCheckError(
            error instanceof Error
              ? `Unable to verify your session: ${error.message}`
              : "Unable to verify your session. Check that the PeopleFlow API is running.",
          );
        }
      })
      .finally(() => {
        if (active) setIsCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setUserSubmissions([]);
      setDashboardData(null);
      setBadges([]);
      setAppreciations([]);
      setDataError("");
      return;
    }
    let active = true;
    void Promise.all([getDashboard(), getSubmissions(), getBadges(), getAppreciations()])
      .then(([dashboard, submissions, badgeRecords, recognitionRecords]) => {
        if (!active) return;
        setDashboardData(dashboard);
        setUserSubmissions(submissions);
        setBadges(badgeRecords);
        setAppreciations(recognitionRecords);
        setDataError("");
      })
      .catch((error: unknown) => {
        if (active) {
          setDataError(error instanceof Error ? error.message : "Could not load PeopleFlow records.");
        }
      });
    return () => {
      active = false;
    };
  }, [user]);

  function navigate(nextPage: string) {
    setPage(nextPage);
    setMobileNavOpen(false);
  }

  async function finishLogin(email: string, password: string) {
    const authenticatedUser = await signIn(email, password);
    setUser(authenticatedUser);
    setAuthCheckError("");
    setPage("Overview");
  }

  async function handleSignOut() {
    try {
      await signOut();
      setUser(null);
      setPage("Overview");
      setToast("");
    } catch (error) {
      setToast(error instanceof Error ? `Could not sign out: ${error.message}` : "Could not sign out. Please try again.");
    }
  }

  async function submitFeedback(item: NewSubmission) {
    const nextSubmission = await createSubmission(item);
    setUserSubmissions((current) => [nextSubmission, ...current]);
    setDashboardData((current) => current ? {
      ...current,
      counts: { ...current.counts, submissions: (current.counts.submissions ?? 0) + 1 },
      recent_submissions: [nextSubmission, ...current.recent_submissions].slice(0, 5),
    } : current);
    setToast("Your message is on its way. Thanks for sharing with care.");
    setPage("My submissions");
  }

  async function saveSubmission(item: Submission) {
    setUserSubmissions((current) => current.map((existing) => existing.record_id === item.record_id ? item : existing));
    try {
      setDashboardData(await getDashboard());
    } catch (error) {
      setDataError(error instanceof Error ? error.message : "Could not refresh dashboard data.");
    }
  }

  if (isCheckingSession) {
    return <main className="auth-loading"><span className="brand-mark"><span /><span /><span /></span><p>Checking your PeopleFlow session…</p></main>;
  }
  if (!user) return <Login onLogin={finishLogin} initialError={authCheckError} />;

  return (
    <div className="app-shell">
      <aside className={`sidebar${mobileNavOpen ? " sidebar-open" : ""}`}>
        <div className="sidebar-top"><a className="brand" href="#" onClick={(event) => { event.preventDefault(); navigate("Overview"); }}><span className="brand-mark"><span /><span /><span /></span><span>peopleflow</span></a><button className="mobile-close icon-button" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation"><Icon name="close" /></button></div>
        <div className="workspace-switch"><span className="workspace-icon">P</span><span><b>PeopleFlow</b><small>{role === "hr" ? "HR · People team" : "Employee · Acme Studio"}</small></span><Icon name="chevron" size={15} /></div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map((item) => <button key={item.label} className={`nav-item${page === item.label || (page === "Feedback" && item.label === "Feedback") ? " active" : ""}`} onClick={() => navigate(item.label)}><Icon name={item.icon} size={18} /><span>{item.label}</span>{role === "hr" && item.label === "Feedback" && <small className="nav-count">{dashboardData?.counts.open_submissions ?? 0}</small>}</button>)}
        </nav>
        <div className="sidebar-bottom"><div className="sidebar-tip"><span className="tip-icon"><Icon name="spark" size={17} /></span><b>A little note</b><p>{role === "hr" ? "Listening is one of the kindest things we can do." : "You deserve to feel heard, every day."}</p><button className="text-button" onClick={() => navigate(role === "hr" ? "Appreciation" : "New feedback")}>Learn more <Icon name="arrow" size={14} /></button></div><button className="nav-item settings-link"><Icon name="user" size={18} /><span>Help & support</span></button><button className="sidebar-profile" onClick={() => { void handleSignOut(); }}><Avatar initials={user.initials} color={role === "hr" ? "mint" : "lavender"} small /><span><b>{user.name}</b><small>{user.title} · {role === "hr" ? "HR" : "Employee"}</small></span><Icon name="logout" size={16} /></button></div>
      </aside>
      {mobileNavOpen && <button className="mobile-scrim" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation" />}
      <main className="main-area">
        <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Icon name="menu" /></button><div className="breadcrumb"><span>PeopleFlow</span><Icon name="chevron" size={14} /><b>{page}</b></div><div className="topbar-actions"><label className="global-search"><Icon name="search" size={17} /><input placeholder="Search anything..." /></label><button className="notification-button icon-button" aria-label="Notifications"><Icon name="bell" size={18} /><i /></button><span className="topbar-divider" /><button className="topbar-user" onClick={() => { void handleSignOut(); }} aria-label={`Sign out ${user.name}`} title="Sign out"><Avatar initials={user.initials} color={role === "hr" ? "mint" : "lavender"} small /><span>{user.name}</span><small className="topbar-role">{role === "hr" ? "HR" : "Employee"}</small><Icon name="logout" size={14} /></button></div></header>
        {toast && <div className="toast"><Icon name="check" size={17} />{toast}<button onClick={() => setToast("")}><Icon name="close" size={15} /></button></div>}
        {dataError && <div className="login-error" role="alert">Could not load saved records: {dataError}</div>}
        <div className="page-content">
          {page === "Overview" && <Dashboard user={user} onNavigate={navigate} items={userSubmissions} data={dashboardData} appreciations={appreciations} badges={badges} />}
          {page === "Employees" && role === "hr" && <EmployeesPage />}
          {page === "Feedback" && role === "hr" && <FeedbackPage items={userSubmissions} onUpdate={(item) => void saveSubmission(item)} />}
          {page === "Appreciation" && role === "hr" && <AppreciationPage />}
          {page === "Reports" && role === "hr" && <ReportsPage />}
          {page === "My profile" && role === "employee" && <ProfilePage onNavigate={navigate} items={userSubmissions} user={user} onProfileChange={setUser} />}
          {page === "My submissions" && role === "employee" && <SubmissionsPage onNavigate={navigate} items={userSubmissions} />}
          {page === "New feedback" && role === "employee" && <FeedbackForm onSubmit={submitFeedback} badges={badges} />}
        </div>
        <footer className="app-footer"><span>© 2024 PeopleFlow</span><span>Made for people, by people <span className="footer-heart">♥</span></span></footer>
      </main>
    </div>
  );
}
