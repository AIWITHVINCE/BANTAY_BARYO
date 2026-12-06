import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { signup } from "@netlify/identity";
import { api, hostedAuth } from "./api/client";
import { IdentityCallback } from "./api/IdentityCallback";
import type { Concern, Project, ProjectStatus, BudgetRecord } from "./types/domain";
import "./styles.css";
import "./tablet.css";
import "./admin.css";
import "./admin-theme.css";
import "./visual-refresh.css";

const money = (n: number) => `₱${n.toLocaleString("en-PH", { maximumFractionDigits: 0 })}`;
const statusLabel: Record<ProjectStatus, string> = { planned: "Planned", ongoing: "Ongoing", delayed: "Delayed", completed: "Completed" };
const useDebounce = (value: string) => { const [result, setResult] = useState(value); useEffect(() => { const timer = window.setTimeout(() => setResult(value), 300); return () => window.clearTimeout(timer); }, [value]); return result; };

function Status({ status }: { status: ProjectStatus }) { const icon = status === "completed" ? "✓" : status === "delayed" ? "!" : status === "ongoing" ? "◒" : "○"; return <span className={`status ${status}`}><i>{icon}</i>{statusLabel[status]}</span>; }
function Shell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const dark = true;
  const [citizen, setCitizen] = useState(localStorage.getItem("bantay-citizen-nickname"));
  useEffect(() => {
    if (location.pathname !== "/") return;
    const main = document.querySelector("main");
    if (!main) return;
    const sections = Array.from(main.children) as HTMLElement[];
    sections.forEach(section => section.classList.add("scroll-reveal"));
    let frame = 0;
    const update = () => {
      frame = 0;
      const viewportHeight = window.innerHeight;
      const fadeDistance = Math.min(140, viewportHeight * 0.16);
      sections.forEach(section => {
        const bounds = section.getBoundingClientRect();
        const entering = Math.max(0, Math.min(1, (viewportHeight - bounds.top) / fadeDistance));
        const leaving = Math.max(0, Math.min(1, bounds.bottom / fadeDistance));
        const opacity = Math.min(entering, leaving);
        section.style.setProperty("--reveal-opacity", String(opacity));
        section.style.setProperty("--reveal-offset", `${(1 - opacity) * 18}px`);
      });
    };
    const scheduleUpdate = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      if (frame) window.cancelAnimationFrame(frame);
      sections.forEach(section => { section.classList.remove("scroll-reveal"); section.style.removeProperty("--reveal-opacity"); section.style.removeProperty("--reveal-offset"); });
    };
  }, [location.pathname]);
  useEffect(() => {
    const app = document.querySelector<HTMLElement>(".app");
    if (!app || !window.matchMedia("(min-width: 768px)").matches) return;
    const revealItems = Array.from(document.querySelectorAll<HTMLElement>("main > *, main .card, main .stat, main .project-card, main .concern"));
    revealItems.forEach(item => item.classList.add("desktop-reveal"));
    const observer = new IntersectionObserver(entries => entries.forEach(entry => entry.target.classList.toggle("is-visible", entry.isIntersecting)), { threshold: .12, rootMargin: "0px 0px -8% 0px" });
    revealItems.forEach(item => observer.observe(item));
    let activeMagnetic: HTMLElement | undefined;
    let activeCard: HTMLElement | undefined;
    const reset = (element?: HTMLElement) => {
      element?.style.setProperty("--mag-x", "0px");
      element?.style.setProperty("--mag-y", "0px");
      element?.style.setProperty("--tilt-x", "0deg");
      element?.style.setProperty("--tilt-y", "0deg");
    };
    const move = (event: PointerEvent) => {
      app.style.setProperty("--cursor-x", `${event.clientX}px`);
      app.style.setProperty("--cursor-y", `${event.clientY}px`);
      const target = event.target as HTMLElement;
      const magnetic = target.closest<HTMLElement>(".button, button:not(.nav-link-button), .chip");
      if (magnetic) {
        const bounds = magnetic.getBoundingClientRect();
        magnetic.style.setProperty("--mag-x", `${(event.clientX - (bounds.left + bounds.width / 2)) * .16}px`);
        magnetic.style.setProperty("--mag-y", `${(event.clientY - (bounds.top + bounds.height / 2)) * .16}px`);
        if (activeMagnetic && activeMagnetic !== magnetic) reset(activeMagnetic);
        activeMagnetic = magnetic;
      }
      const card = target.closest<HTMLElement>(".project-card, .concern, .about-grid > .card, .how-step, .admin-stats .stat");
      if (card) {
        const bounds = card.getBoundingClientRect();
        card.style.setProperty("--tilt-x", `${((event.clientY - bounds.top) / bounds.height - .5) * -5}deg`);
        card.style.setProperty("--tilt-y", `${((event.clientX - bounds.left) / bounds.width - .5) * 5}deg`);
        if (activeCard && activeCard !== card) reset(activeCard);
        activeCard = card;
      }
    };
    const leave = () => { reset(activeMagnetic); reset(activeCard); activeMagnetic = undefined; activeCard = undefined; };
    app.addEventListener("pointermove", move);
    app.addEventListener("pointerleave", leave);
    return () => { observer.disconnect(); revealItems.forEach(item => item.classList.remove("desktop-reveal", "is-visible")); app.removeEventListener("pointermove", move); app.removeEventListener("pointerleave", leave); leave(); };
  }, [location.pathname]);
  useEffect(() => {
    const token = localStorage.getItem("bantay-citizen-token");
    if (!token && !hostedAuth) return;
    void api.citizenMe(token ?? "").then(profile => {
      localStorage.setItem("bantay-citizen-nickname", profile.nickname);
      setCitizen(profile.nickname);
    }).catch(() => {
      localStorage.removeItem("bantay-citizen-token");
      localStorage.removeItem("bantay-citizen-nickname");
      setCitizen(null);
    });
  }, []);
  const logoutCitizen = () => {
    const token = localStorage.getItem("bantay-citizen-token") ?? "";
    void api.citizenLogout(token).catch(() => undefined).finally(() => {
      localStorage.removeItem("bantay-citizen-token");
      localStorage.removeItem("bantay-citizen-nickname");
      setCitizen(null);
      navigate("/");
    });
  };
  return <div className={`app ${dark ? "dark" : ""}`}><header><Link className="brand" to={citizen ? "/projects" : "/"} aria-label="BantayBaryo home"><img className="brand-logo" src="/bantaybaryo-logo.png" alt="" /><span>Bantay<span className="accent">Baryo</span><small>Clear information. Stronger participation.</small></span></Link><nav>{citizen ? <><Link to="/projects">Projects</Link><Link to="/budget">Budget</Link><Link to="/concerns">Community</Link><button className="nav-link-button" onClick={logoutCitizen}>Log out</button></> : <><a href="/#home">Home</a><a href="/#how-it-works">How it works</a><a href="/#org-structure">Org structure</a><Link to="/about">About</Link></>}{!citizen && <Link className="official-link" to="/admin/login">Official login</Link>}</nav></header><main>{citizen && location.pathname === "/projects" && <div className="project-welcome">Hi, {citizen}. Here&apos;s your community project monitoring dashboard.</div>}{children}</main><footer>Demo data for Barangay Anibongan, Lingig, Surigao del Sur · Built for community participation</footer><div className="tabs">{citizen ? <><Link to="/projects">◈<span>Projects</span></Link><Link to="/budget">◉<span>Budget</span></Link><Link to="/concerns">♡<span>Community</span></Link><button className="nav-link-button" onClick={logoutCitizen}>↪<span>Log out</span></button></> : <><a href="/#home">⌂<span>Home</span></a><a href="/#how-it-works">?<span>How it works</span></a><a href="/#org-structure">≡<span>Org structure</span></a><Link to="/about">☰<span>About</span></Link><Link to="/admin/login">♙<span>Official login</span></Link></>}</div></div>;
}
function ProjectCard({ project }: { project: Project }) { const progress = project.updates.at(-1)?.percent_complete ?? 0; return <article className="card project-card"><div className="card-top"><span className="category">{project.category}</span><Status status={project.status} /></div><Link to={`/projects/${project.id}`}><h3>{project.name}</h3></Link><p>{project.description}</p><div className="progress-row"><div className="ring" style={{ "--progress": `${progress * 3.6}deg` } as React.CSSProperties}><b>{progress}%</b></div><div><small>Latest progress</small><strong>{project.purok_or_location_name}</strong></div></div><div className="bar"><span style={{ width: `${Math.min(100, project.budget_allocated ? project.budget_spent / project.budget_allocated * 100 : 0)}%` }} /></div><div className="card-meta"><span>{money(project.budget_spent)} spent</span><span>of {money(project.budget_allocated)}</span></div></article>; }
function OrganizationStructure() { return <section className="organization" id="org-structure" aria-labelledby="organization-title"><div className="section-heading"><div><span className="eyebrow">HOW THE BARANGAY IS ORGANIZED</span><h2 id="organization-title">Barangay organizational structure</h2><p>Key elected leaders, administrative roles, committees, and community teams.</p></div></div><div className="org-chart"><div className="org-node org-leader"><strong>Punong Barangay</strong><span>Barangay Captain</span></div><div className="org-connector" aria-hidden="true" /><div className="org-support-row"><div className="org-node"><strong>Barangay Secretary</strong><span>Administrative support</span></div><div className="org-node"><strong>Barangay Treasurer</strong><span>Financial administration</span></div><div className="org-node org-sk"><strong>SK Chairperson</strong><span>Sangguniang Kabataan · Youth Council</span></div></div><div className="org-connector" aria-hidden="true" /><div className="org-node org-council"><strong>Barangay Council</strong><span>7 Barangay Kagawads</span></div><div className="org-connector" aria-hidden="true" /><div className="org-committee-grid"><div className="org-node"><strong>Health</strong><span>Committee</span></div><div className="org-node"><strong>Education</strong><span>Committee</span></div><div className="org-node org-peace"><strong>Peace &amp; Order</strong><span>Committee</span><div className="org-subteams"><div><strong>Barangay Tanods</strong><span>Security Team</span></div><div><strong>Lupong Tagapamayapa</strong><span>Dispute Resolution</span></div></div></div><div className="org-node"><strong>Environment</strong><span>Committee</span></div><div className="org-node"><strong>Finance</strong><span>Committee</span></div></div><div className="org-connector" aria-hidden="true" /><div className="org-community-label">Community support teams</div><div className="org-community-grid"><div className="org-node"><strong>Barangay Health Workers</strong></div><div className="org-node"><strong>Barangay Nutrition Scholars</strong></div><div className="org-node"><strong>DRRM Team</strong><span>Disaster Team</span></div><div className="org-node"><strong>Day Care Workers</strong></div></div></div></section>; }
function Home() {
  const [summary, setSummary] = useState<{ total_projects: number; by_status: Record<string, number>; total_spent: number }>();
  const [projects, setProjects] = useState<Project[]>([]);
  useEffect(() => { void Promise.all([api.summary(), api.projects("?page_size=4&sort=newest")]).then(([s, p]) => { setSummary(s); setProjects(p.items); }); }, []);
  return <><div className="landing-intro" id="home"><section className="hero"><div className="hero-copy"><span className="eyebrow">ANIBONGAN · LINGIG · SURIGAO DEL SUR · PUBLIC INFORMATION</span><h1>See how barangay projects are <em>moving forward.</em></h1><p>Follow project progress, review public spending, and see how community concerns are being addressed.</p><div className="hero-actions"><Link className="button primary" to="/signup">Sign up</Link><Link className="button secondary" to="/login">Log in</Link></div></div><div className="hero-art" aria-hidden="true" /></section><section className="stats">{[["Projects", summary?.total_projects ?? "—"], ["Ongoing", summary?.by_status.ongoing ?? "—"], ["Delayed", summary?.by_status.delayed ?? "—"], ["Budget spent", summary ? money(summary.total_spent) : "—"]].map(([label, value]) => <div className="stat" key={label}><small>{label}</small><strong>{value}</strong><span>Updated for public viewing</span></div>)}</section></div><section className="how-it-works" id="how-it-works"><div className="section-heading"><div><span className="eyebrow">HOW IT WORKS</span><h2>Stay informed in three simple steps</h2><p>Follow barangay work from the first update to community feedback.</p></div></div><div className="how-steps"><article className="card how-step"><span>01</span><h3>Create your account</h3><p>Sign up with your community email to open your resident project monitoring page.</p></article><article className="card how-step"><span>02</span><h3>Explore local projects</h3><p>Review project status, locations, budgets, and the latest progress updates.</p></article><article className="card how-step"><span>03</span><h3>Follow and participate</h3><p>Check community responses and share concerns that need barangay follow-up.</p></article></div></section><section className="section-heading"><div><span className="eyebrow">PUBLIC PROJECT MONITORING</span><h2>Latest project updates</h2></div></section><div className="grid">{projects.map(p => <ProjectCard key={p.id} project={p} />)}</div><OrganizationStructure /></>;
}
function Projects() { const [params, setParams] = useSearchParams(); const [items, setItems] = useState<Project[]>([]); const [view, setView] = useState<"grid" | "list">("grid"); const q = params.get("q") ?? ""; const [input, setInput] = useState(q); const debounced = useDebounce(input); useEffect(() => { if (debounced !== q) { const next = new URLSearchParams(params); debounced ? next.set("q", debounced) : next.delete("q"); setParams(next); } }, [debounced, q, params, setParams]); useEffect(() => { const query = new URLSearchParams(params); query.set("page_size", "100"); void api.projects(`?${query.toString()}`).then(r => setItems(r.items)); localStorage.setItem("bantay-recent-search", q); }, [params, q]); const setFilter = (status: string) => { const next = new URLSearchParams(params); status ? next.set("status", status) : next.delete("status"); setParams(next); }; return <><div className="page-title"><span className="eyebrow">PROJECT MONITORING</span><h1>Barangay projects</h1><p>Explore planned and active work, review budgets, and follow each project?s progress in Anibongan.</p><input className="wide-search" value={input} onChange={e => setInput(e.target.value)} placeholder="Search by project name or location…" aria-label="Search projects" /></div><div className="chips"><button className={!params.get("status") ? "chip active" : "chip"} onClick={() => setFilter("")}>All projects</button>{(["ongoing", "planned", "delayed", "completed"] as ProjectStatus[]).map(s => <button className={params.get("status") === s ? "chip active" : "chip"} key={s} onClick={() => setFilter(s)}>{statusLabel[s]}</button>)}<button className={view === "grid" ? "chip active" : "chip"} onClick={() => setView("grid")}>Grid</button><button className={view === "list" ? "chip active" : "chip"} onClick={() => setView("list")}>List</button><span className="result-count">{items.length} projects</span></div><div className={view === "list" ? "list" : "grid"}>{items.map(p => <ProjectCard key={p.id} project={p} />)}</div></>; }
function ProjectDetail() { const { id = "" } = useParams(); const [project, setProject] = useState<Project>(); useEffect(() => { void api.project(id).then(setProject); }, [id]); if (!project) return <div className="loading">Loading project…</div>; return <><Link className="back" to="/projects">← Back to projects</Link><section className="detail-hero"><span className="category">{project.category}</span><Status status={project.status} /><h1>{project.name}</h1><p>{project.description}</p><span>⌖ {project.purok_or_location_name} · {project.start_date} to {project.target_end_date}</span></section><div className="detail-grid"><section className="card"><div className="section-heading"><h2>Progress timeline</h2><span className="muted">{project.updates.length} updates</span></div><div className="timeline">{project.updates.map((u, i) => <div className="timeline-item" key={u.id}><span className="timeline-dot">{i + 1}</span><small>{u.date} · {u.percent_complete}% complete</small><h3>{u.note}</h3><p>Posted by {u.posted_by}</p></div>)}</div>{project.documents.length > 0 && <div className="documents"><h2>Supporting documents</h2>{project.documents.map(d => <a key={d.id} href={d.url}>{d.title} ({d.type})</a>)}</div>}</section><aside><div className="card budget-card"><small>BUDGET USED</small><strong>{money(project.budget_spent)}</strong><div className="bar"><span style={{ width: `${project.budget_allocated ? project.budget_spent / project.budget_allocated * 100 : 0}%` }} /></div><p>of {money(project.budget_allocated)} allocated</p></div><Link className="button primary full" to={`/submit?project=${project.id}`}>Report a problem</Link></aside></div></>; }
function Budget() { const [params, setParams] = useSearchParams(); const [data, setData] = useState<{ items: BudgetRecord[]; total_allocated: number; total_spent: number }>(); useEffect(() => { const query = params.toString(); void api.budget(query ? `?${query}` : "").then(setData); }, [params]); const years = useMemo(() => [...new Set(data?.items.map(b => b.fiscal_year) ?? [])], [data]); return <><div className="page-title"><span className="eyebrow">BUDGET TRANSPARENCY</span><h1>Where the budget goes</h1><p>Understand allocations and spending by program, with demo supporting records.</p></div><div className="chips"><button className={!params.get("year") ? "chip active" : "chip"} onClick={() => { const n = new URLSearchParams(params); n.delete("year"); setParams(n); }}>All years</button>{years.map(y => <button className={params.get("year") === String(y) ? "chip active" : "chip"} key={y} onClick={() => { const n = new URLSearchParams(params); n.set("year", String(y)); setParams(n); }}>FY {y}</button>)}</div>{data && <><div className="budget-overview card"><div><small>TOTAL ALLOCATED</small><strong>{money(data.total_allocated)}</strong></div><div><small>TOTAL SPENT</small><strong className="accent-text">{money(data.total_spent)}</strong></div><div className="donut"><span>{data.total_allocated ? Math.round(data.total_spent / data.total_allocated * 100) : 0}%<small>spent</small></span></div></div><div className="budget-list card">{data.items.map(b => <div className="budget-row" key={b.id}><div><b>{b.category}</b><small>FY {b.fiscal_year} · {money(b.spent)} spent</small></div><div className="bar"><span style={{ width: `${b.allocated ? b.spent / b.allocated * 100 : 0}%` }} /></div><strong>{money(b.allocated)}</strong></div>)}</div></>}</>; }
function Concerns() { const [params, setParams] = useSearchParams(); const [items, setItems] = useState<Concern[]>([]); useEffect(() => { void api.concerns(params.toString() ? `?${params}` : "").then(r => setItems(r.items)); }, [params]); const support = (c: Concern) => { if (c.type !== "petition" || localStorage.getItem(`supported-${c.id}`)) return; void api.support(c.id).then(updated => { localStorage.setItem(`supported-${c.id}`, "1"); setItems(current => current.map(item => item.id === updated.id ? updated : item)); }); }; return <><div className="page-title"><span className="eyebrow">COMMUNITY BOARD</span><h1>Questions worth following up</h1><p>See community suggestions, reports, questions, and petitions with their response status.</p><Link className="button primary" to="/submit">Share a concern →</Link></div><div className="chips"><button className="chip active" onClick={() => setParams({})}>All concerns</button>{["queued", "under_review", "responded", "resolved"].map(s => <button className="chip" key={s} onClick={() => setParams({ status: s })}>{s.replace("_", " ")}</button>)}</div><div className="concerns">{items.map(c => <article className="card concern" key={c.id}><div className="concern-icon">{c.type === "petition" ? "✋" : c.type === "question" ? "?" : c.type === "suggestion" ? "✦" : "!"}</div><div><div className="card-top"><span className="category">{c.type.replace("_", " ")}</span><span className={`concern-status ${c.status}`}>{c.status.replace("_", " ")}</span></div><h3><Link to={`/concerns/${c.id}`}>{c.title}</Link></h3><p>{c.message}</p><small>{c.submitted_by_name ?? "Anonymous resident"} · {c.petition_supporters ? `${c.petition_supporters} supporters` : "Community follow-up"}</small>{c.type === "petition" && <button className="chip support" onClick={() => support(c)}>Support petition</button>}</div></article>)}</div></>; }
function ConcernDetail() { const { id = "" } = useParams(); const [item, setItem] = useState<Concern>(); const [error, setError] = useState(""); useEffect(() => { void api.concern(id).then(setItem).catch(problem => setError(problem.message)); }, [id]); if (error) return <p className="error" role="alert">{error}</p>; if (!item) return <div className="loading">Loading concern…</div>; const steps = ["queued", "under_review", "responded", "resolved"]; return <div className="card tracker"><span className="eyebrow">CONCERN TRACKER</span><h1>{item.title}</h1><p>{item.message}</p><div className="stepper">{steps.map(step => <span className={steps.indexOf(step) <= steps.indexOf(item.status) ? "done" : ""} key={step}>{step.replace("_", " ")}</span>)}</div><p>Current status: <strong>{item.status.replace("_", " ")}</strong>{item.queue_position ? ` · You are #${item.queue_position} in line for review.` : ""}</p>{item.responses.map(response => <div className="response" key={response.id}><strong>{response.responder_name}</strong><small>{response.responder_role} · {response.date}</small><p>{response.message}</p></div>)}</div>; }
function Submit() { const [params] = useSearchParams(); const [form, setForm] = useState({ type: "question", title: "", message: "", related_project_id: params.get("project") ?? "", submitted_by_name: "" }); const [done, setDone] = useState<Concern>(); const [error, setError] = useState(""); if (done) return <div className="success card"><span>✓</span><h1>Thanks for speaking up.</h1><p>Your concern is queued for review. Your queue position is <strong>#{done.queue_position}</strong>.</p><Link className="button primary" to={`/concerns/${done.id}`}>Track this concern</Link></div>; const update = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value })); return <div className="form-card card"><span className="eyebrow">STEP 1 OF 2 · YOUR VOICE MATTERS</span><h1>Share a concern</h1><p>Ask a question, make a suggestion, or report a problem for the barangay team to review.</p><label>What kind of concern?<select value={form.type} onChange={e => update("type", e.target.value)}><option value="question">Question</option><option value="suggestion">Suggestion</option><option value="problem_report">Problem report</option><option value="petition">Petition</option></select></label><label>Title<input value={form.title} onChange={e => update("title", e.target.value)} placeholder="Give your concern a short title" /></label><label>Tell us more<textarea value={form.message} onChange={e => update("message", e.target.value)} rows={5} placeholder="Share the details…" /></label><label>Name (optional)<input value={form.submitted_by_name} onChange={e => update("submitted_by_name", e.target.value)} placeholder="Leave blank to submit anonymously" /></label>{error && <p className="error">{error}</p>}<button className="button primary" onClick={() => { setError(""); void api.createConcern({ ...form, submitted_by_name: form.submitted_by_name || null }).then(setDone).catch(e => setError(e instanceof Error ? e.message : "Unable to submit")); }}>Submit concern →</button></div>; }
function CitizenSignup() {
  const [nickname, setNickname] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  return <form className="form-card card citizen-auth-form" onSubmit={event => {
    event.preventDefault(); setError(""); setMessage("");
    void api.citizenSignup({ nickname, email, password }).then(session => {
      if (!session) { setPassword(""); setMessage("Check your email for a confirmation link before signing in."); return; }
      localStorage.setItem("bantay-citizen-token", session.token);
      localStorage.setItem("bantay-citizen-nickname", session.citizen.nickname);
      window.location.href = "/projects";
    }).catch(problem => setError(problem instanceof Error ? problem.message : "Unable to create your account"));
  }}><span className="eyebrow">CITIZEN ACCOUNT</span><h1>Create your account</h1><p>Choose a nickname and register with your Anibongan community email.</p><label>Nickname<input autoComplete="nickname" value={nickname} onChange={event => setNickname(event.target.value)} minLength={2} maxLength={40} required /></label><label>Community email<input type="email" autoComplete="email" placeholder="you@anibs.sds.ph" value={email} onChange={event => setEmail(event.target.value)} required /></label><label>Password<input type="password" autoComplete="new-password" minLength={8} maxLength={64} value={password} onChange={event => setPassword(event.target.value)} required /></label><p className="auth-note">Email addresses must end in <strong>@anibs.sds.ph</strong>. {hostedAuth ? " Confirm your email before signing in." : " Email ownership is not verified by this form."}</p>{error && <p className="error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}<button className="button primary" type="submit">Create account</button><p className="auth-switch">Already registered? <Link to="/login">Log in</Link></p></form>;
}
function CitizenLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  return <form className="form-card card citizen-auth-form" onSubmit={event => {
    event.preventDefault(); setError("");
    void api.citizenLogin(email, password).then(session => {
      localStorage.setItem("bantay-citizen-token", session.token);
      localStorage.setItem("bantay-citizen-nickname", session.citizen.nickname);
      window.location.href = "/projects";
    }).catch(problem => setError(problem instanceof Error ? problem.message : "Unable to sign in"));
  }}><span className="eyebrow">CITIZEN ACCOUNT</span><h1>Welcome back</h1><p>Log in with your @anibs.sds.ph email and password.</p><label>Community email<input type="email" autoComplete="email" placeholder="you@anibs.sds.ph" value={email} onChange={event => setEmail(event.target.value)} required /></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>{error && <p className="error">{error}</p>}<button className="button primary" type="submit">Log in</button><p className="auth-switch">New here? <Link to="/signup">Create an account</Link></p></form>;
}
function AdminLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [register, setRegister] = useState(false);
  const signIn = async () => {
    setError(""); setMessage(""); setBusy(true);
    try {
      if (register) {
        await signup(username.trim(), password);
        setRegister(false); setPassword("");
        setMessage("Check your email to confirm your account. Only approved accounts can sign in as officials.");
      } else {
        const result = await api.adminLogin(username, password);
        localStorage.removeItem("bantay-citizen-token");
        localStorage.removeItem("bantay-citizen-nickname");
        localStorage.setItem("bantay-admin-token", result.token);
        window.location.href = "/admin";
      }
    } catch (problem) {
      setError(problem instanceof TypeError ? "Couldn’t connect to the service. Please try again." : problem instanceof Error ? problem.message : "Sign-in failed. Please try again.");
    } finally { setBusy(false); }
  };
  return <div className="admin-login-wrap"><form className="form-card card admin-login" onSubmit={event => { event.preventDefault(); void signIn(); }}>
    <span className="eyebrow">BANTAYBARYO · STAFF ACCESS</span><h1>{register ? "Create an official account" : "Official sign in"}</h1>
    <p>Sign in to update project information, review community concerns, and keep public records current.</p>
    <label>{hostedAuth ? "Official email address" : "Username"}<input type={hostedAuth ? "email" : "text"} autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} required /></label>
    <label>Password<input type="password" autoComplete={register ? "new-password" : "current-password"} minLength={register ? 8 : undefined} value={password} onChange={event => setPassword(event.target.value)} required /></label>
    {error && <p className="error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <button className="button primary" type="submit" disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in to the admin workspace"}</button>
    {hostedAuth && <button type="button" className="nav-link-button" disabled={busy} onClick={() => { setRegister(!register); setPassword(""); setError(""); setMessage(""); }}>{register ? "Back to official sign-in" : "Create an official account"}</button>}
    <p className="auth-switch">Resident? <Link to="/login">Go to resident sign in</Link></p>
  </form></div>;
}
function AdminNav() { return <aside className="admin-nav card"><Link className="admin-brand" to="/admin"><img className="admin-logo" src="/bantaybaryo-logo.png" alt="" /><b>Bantay<span>Baryo</span></b><small>Official workspace</small></Link><strong>Workspace</strong><NavLink end to="/admin">Overview</NavLink><NavLink to="/admin/projects">Projects</NavLink><NavLink to="/admin/budget">Budget records</NavLink><NavLink to="/admin/concerns">Concern queue</NavLink><NavLink to="/admin/official">Project updates</NavLink><NavLink to="/admin/activity">Activity log</NavLink><button className="admin-logout" onClick={() => { const token = localStorage.getItem("bantay-admin-token") ?? ""; void api.adminLogout(token).catch(() => undefined).finally(() => { localStorage.removeItem("bantay-admin-token"); window.location.href = "/admin/login"; }); }}>Sign out</button></aside>; }
function AdminGuard({ children }: { children: React.ReactNode }) {
  const token = localStorage.getItem("bantay-admin-token");
  const [authorized, setAuthorized] = useState<boolean | null>(token ? null : false);
  useEffect(() => {
    if (!token) return;
    let active = true;
    void api.adminMe(token).then(() => { if (active) setAuthorized(true); }).catch(() => { if (active) setAuthorized(false); });
    return () => { active = false; };
  }, [token]);
  if (authorized === null) return <p className="loading">Checking official access…</p>;
  if (!authorized) return <AdminLogin />;
  return <div className="admin-layout admin-dark"><AdminNav /><section className="admin-content">{children}</section></div>;
}
function AdminDashboard() {
  const token = localStorage.getItem("bantay-admin-token") ?? "";
  const [data, setData] = useState<{ total_projects: number; by_status: Record<string, number>; pending_concerns: number; total_allocated: number; total_spent: number }>();
  useEffect(() => { void api.adminDashboard(token).then(setData); }, [token]);
  const total = data?.total_projects ?? 0;
  const statusRows = [
    { label: "Planned", key: "planned", color: "planned", count: data?.by_status.planned ?? 0 },
    { label: "Ongoing", key: "ongoing", color: "ongoing", count: data?.by_status.ongoing ?? 0 },
    { label: "Delayed", key: "delayed", color: "delayed", count: data?.by_status.delayed ?? 0 },
    { label: "Completed", key: "completed", color: "completed", count: data?.by_status.completed ?? 0 },
  ];
  const share = (count: number) => total ? count / total * 100 : 0;
  const plannedEnd = share(statusRows[0].count);
  const ongoingEnd = plannedEnd + share(statusRows[1].count);
  const delayedEnd = ongoingEnd + share(statusRows[2].count);
  const statusChart = total
    ? `conic-gradient(#91b8d6 0% ${plannedEnd}%, #e8b44f ${plannedEnd}% ${ongoingEnd}%, #df806d ${ongoingEnd}% ${delayedEnd}%, #70b59a ${delayedEnd}% 100%)`
    : "conic-gradient(#647b72 0 100%)";
  const spentPercent = data?.total_allocated ? Math.min(100, data.total_spent / data.total_allocated * 100) : 0;
  return <AdminGuard><div className="page-title"><div><span className="eyebrow">ADMIN WORKSPACE</span><h1>Good day.</h1><p>Here’s the latest on barangay projects, spending, and resident concerns.</p></div></div>{data ? <><section className="admin-overview-charts" aria-label="Project and budget charts"><article className="admin-chart-card admin-project-chart"><div><span className="eyebrow">PROJECT PORTFOLIO</span><h2>Project status</h2><p>Current distribution across all project stages.</p></div><div className="admin-chart-content"><div className="admin-status-donut" style={{ "--admin-status-chart": statusChart } as React.CSSProperties}><div><strong>{total}</strong><span>projects</span></div></div><div className="admin-status-legend">{statusRows.map(row => <div className="admin-status-row" key={row.key}><span className={`admin-status-dot ${row.color}`} /><span>{row.label}</span><strong>{row.count}</strong><small>{Math.round(share(row.count))}%</small></div>)}</div></div></article><article className="admin-chart-card admin-budget-chart"><div><span className="eyebrow">BUDGET TRACKING</span><h2>Spending overview</h2><p>Recorded project spending against the allocated budget.</p></div><div className="admin-budget-values"><div><small>SPENT</small><strong>{money(data.total_spent)}</strong></div><span>{Math.round(spentPercent)}%<small>used</small></span></div><div className="admin-budget-track" role="img" aria-label={`${Math.round(spentPercent)} percent of allocated project budget spent`}><span style={{ width: `${spentPercent}%` }} /></div><div className="admin-budget-range"><span>₱0 spent</span><strong>{money(data.total_allocated)} allocated</strong></div><div className="admin-budget-remaining"><span>Remaining allocation</span><strong>{money(Math.max(0, data.total_allocated - data.total_spent))}</strong></div></article></section><div className="admin-actions"><Link className="button primary" to="/admin/projects">View and manage projects</Link><Link className="button primary" to="/admin/concerns">Open concern queue ({data.pending_concerns})</Link></div></> : <p className="admin-loading">Loading workspace summary…</p>}</AdminGuard>;
}
function AdminProjects() { const token = localStorage.getItem("bantay-admin-token") ?? ""; const [items, setItems] = useState<Project[]>([]); const [search, setSearch] = useState(""); const [message, setMessage] = useState(""); const [newProject, setNewProject] = useState(false); const [draft, setDraft] = useState({ id: "p-new", name: "", description: "", category: "Infrastructure", purok_or_location_name: "", latitude: 14.6, longitude: 120.984, budget_allocated: 0, budget_spent: 0, start_date: "2026-01-01", target_end_date: "2026-12-31", status: "planned", updates: [], documents: [] }); const load = () => { void api.adminProjects(token, search ? `?search=${encodeURIComponent(search)}` : "").then(result => setItems(result.items)); }; useEffect(load, [token]); return <><div className="page-title"><div><span className="eyebrow">PROJECT MANAGEMENT</span><h1>Projects</h1><p>Review the public project list, find a record, or add a new project.</p></div><button className="button primary" onClick={() => setNewProject(!newProject)}>{newProject ? "Cancel" : "+ Add project"}</button></div><div className="admin-toolbar"><input className="wide-search" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={event => { if (event.key === "Enter") load(); }} placeholder="Search project names" aria-label="Search project names" /><button className="button primary" onClick={load}>Search</button></div>{newProject && <div className="card admin-form"><h2>New project details</h2><label>Project name<input placeholder="e.g. Purok 2 drainage improvement" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label><label>Project description<input placeholder="Describe the planned work" value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label><label>Category<input placeholder="Infrastructure" value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })} /></label><label>Location / Purok<input placeholder="Where the work will take place" value={draft.purok_or_location_name} onChange={e => setDraft({ ...draft, purok_or_location_name: e.target.value })} /></label><label>Allocated budget (₱)<input type="number" min="0" placeholder="0" value={draft.budget_allocated} onChange={e => setDraft({ ...draft, budget_allocated: Number(e.target.value) })} /></label><button className="button primary" onClick={() => { void api.adminCreateProject(token, draft).then(() => { setMessage("Project added successfully."); setNewProject(false); load(); }); }}>Save project</button></div>}{message && <p className="success-text" role="status">{message}</p>}<div className="admin-list card">{items.length ? items.map(project => <div className="admin-row" key={project.id}><div><strong>{project.name}</strong><small>{project.category} · {project.status.replace("_", " ")} · {money(project.budget_allocated)} allocated</small></div><button className="chip" onClick={() => { if (window.confirm(`Archive “${project.name}”? It will be removed from the public project list.`)) void api.adminArchiveProject(token, project.id).then(load); }}>Archive</button></div>) : <p className="admin-empty">No projects found. Try another search or add a project.</p>}</div></>; }
function AdminConcerns() { const token = localStorage.getItem("bantay-admin-token") ?? ""; const [items, setItems] = useState<Concern[]>([]); const [selected, setSelected] = useState<Concern>(); const [response, setResponse] = useState(""); const load = () => { void api.adminQueue(token).then(result => setItems(result.items)); }; useEffect(load, [token]); return <><div className="page-title"><div><span className="eyebrow">RESIDENT FOLLOW-UP</span><h1>Concern queue</h1><p>Review concerns in the order they arrived and send a public update to the resident.</p></div><button className="button primary" disabled={!items.length} onClick={() => { void api.adminProcessNext(token).then(item => { setSelected(item); load(); }); }}>Review oldest concern</button></div><div className="concern-workspace"><div className="admin-list card">{items.length ? items.map((item, index) => <div className="admin-row" key={item.id}><div><strong>#{index + 1} · {item.title}</strong><small>{item.type.replace("_", " ")} · Received {item.submitted_on}</small></div><button className="chip" onClick={() => setSelected(item)}>Write response</button></div>) : <p className="admin-empty">The queue is clear. New resident concerns will appear here.</p>}</div>{selected && <div className="card admin-form concern-response-panel"><h2>Respond to: {selected.title}</h2><p>Your response will be visible on the resident’s concern page.</p><textarea value={response} onChange={e => setResponse(e.target.value)} placeholder="Write a clear, helpful response" rows={4} /><button className="button primary" disabled={!response.trim()} onClick={() => { void api.adminConcern(token, selected.id, { message: response, status: "responded" }).then(() => { setSelected(undefined); setResponse(""); load(); }); }}>Publish response</button></div>}</div></>; }
function AdminOfficial() { const token = localStorage.getItem("bantay-admin-token") ?? ""; const [projects, setProjects] = useState<Project[]>([]); const [projectId, setProjectId] = useState(""); const [note, setNote] = useState(""); const [percent, setPercent] = useState(""); const [message, setMessage] = useState(""); useEffect(() => { void api.adminProjects(token).then(result => { setProjects(result.items); setProjectId(result.items[0]?.id ?? ""); }); }, [token]); return <><div className="page-title"><div><span className="eyebrow">PUBLIC PROGRESS</span><h1>Project updates</h1><p>Share a dated progress note so residents can follow the work as it moves forward.</p></div></div><div className="admin-actions"><Link className="button primary" to="/admin/concerns">Go to concern queue</Link></div><section className="card admin-form update-form"><h2>Publish a progress update</h2><label>Project<select value={projectId} onChange={e => setProjectId(e.target.value)}>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label>What changed?<input value={note} onChange={e => setNote(e.target.value)} placeholder="Describe the latest work or milestone" /></label><label>Progress complete (%)<input value={percent} onChange={e => setPercent(e.target.value)} type="number" min="0" max="100" placeholder="For example, 40" /></label><button className="button primary" disabled={!projectId || !note.trim() || percent === ""} onClick={() => { void api.adminAddUpdate(token, projectId, { note, percent_complete: Number(percent) }).then(() => { setMessage("Progress update published."); setNote(""); setPercent(""); }); }}>Publish update</button>{message && <p className="success-text" role="status">{message}</p>}</section></>; }
function AdminBudget() { const token = localStorage.getItem("bantay-admin-token") ?? ""; const [items, setItems] = useState<BudgetRecord[]>([]); useEffect(() => { void api.adminBudget(token).then(result => setItems(result.items)); }, [token]); return <><div className="page-title"><span className="eyebrow">BUDGET MANAGEMENT</span><h1>Budget records</h1><p>Review allocations and spending that appear on the public budget page.</p></div><div className="admin-list card">{items.map(item => <div className="admin-row" key={item.id}><div><strong>{item.category} · FY {item.fiscal_year}</strong><small>{item.description}</small></div><strong>{money(item.spent)} / {money(item.allocated)}</strong></div>)}</div></>; }
function AdminActivity() { const token = localStorage.getItem("bantay-admin-token") ?? ""; const [items, setItems] = useState<{ admin: string; action: string; target: string; timestamp: string }[]>([]); useEffect(() => { void api.adminActivity(token).then(result => setItems(result.items)); }, [token]); return <><div className="page-title"><span className="eyebrow">AUDIT TRAIL</span><h1>Activity log</h1></div><div className="admin-list card">{items.map((item, index) => <div className="admin-row" key={`${item.timestamp}-${index}`}><div><strong>{item.action}</strong><small>{item.admin} · {item.target}</small></div><time>{item.timestamp}</time></div>)}</div></>; }
function About() { return <div className="about"><span className="eyebrow">ABOUT BANTAYBARYO</span><h1>Clear information.<br /><em>Stronger participation.</em></h1><p>BantayBaryo brings public project details, budget records, and community follow-up into one clear, central place.</p><div className="about-grid">{[["01", "Information is scattered", "Important updates can live across boards, posts, and announcements."], ["02", "Progress is unclear", "A simple timeline makes it easier to see what is planned, ongoing, delayed, or complete."], ["03", "Follow-up is fragmented", "Questions and suggestions deserve a place where status and official responses are easy to find."]].map(([n, t, d]) => <div className="card" key={n}><b className="big-number">{n}</b><h2>{t}</h2><p>{d}</p></div>)}</div></div>; }
function App() { return <Shell>{hostedAuth && <IdentityCallback />}<Routes><Route path="/" element={<Home />} /><Route path="/projects" element={<Projects />} /><Route path="/projects/:id" element={<ProjectDetail />} /><Route path="/budget" element={<Budget />} /><Route path="/concerns" element={<Concerns />} /><Route path="/concerns/:id" element={<ConcernDetail />} /><Route path="/submit" element={<Submit />} /><Route path="/about" element={<About />} /><Route path="/signup" element={<CitizenSignup />} /><Route path="/login" element={<CitizenLogin />} /><Route path="/admin/login" element={<AdminLogin />} /><Route path="/admin" element={<AdminGuard><AdminDashboard /></AdminGuard>} /><Route path="/admin/projects" element={<AdminGuard><AdminProjects /></AdminGuard>} /><Route path="/admin/projects/new" element={<AdminGuard><AdminProjects /></AdminGuard>} /><Route path="/admin/projects/:id" element={<AdminGuard><AdminProjects /></AdminGuard>} /><Route path="/admin/budget" element={<AdminGuard><AdminBudget /></AdminGuard>} /><Route path="/admin/concerns" element={<AdminGuard><AdminConcerns /></AdminGuard>} /><Route path="/admin/official" element={<AdminGuard><AdminOfficial /></AdminGuard>} /><Route path="/admin/activity" element={<AdminGuard><AdminActivity /></AdminGuard>} /></Routes></Shell>; }
createRoot(document.getElementById("root")!).render(<React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>);
