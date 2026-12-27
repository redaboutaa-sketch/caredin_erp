import Link from "next/link";
import { notFound } from "next/navigation";
import { formatLocal, formatMinutes } from "@/lib/domain/clock";
import { languageCheck } from "@/lib/domain/language";
import { COLOURS, STATUS_LABEL } from "@/lib/domain/light";
import { can } from "@/lib/domain/permissions";
import { currentUser } from "@/lib/session";
import { BUTTONS } from "@/lib/services/actions";
import { accountCard } from "@/lib/services/context";
import { NotFound, topics } from "@/lib/services/core";
import { cannedReplies, CHANNELS, getQuestion } from "@/lib/services/questions";
import { addNote, askBlock, changeColour, changeStatus, pressButton, sendReply } from "@/app/actions";
import { Flash, Head, Light, Sla } from "@/components/ui";

export default async function Question({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; blocked?: string; use?: string; tone?: string }> }) {
  const me = await currentUser(), id = Number((await params).id), sp = await searchParams;
  const data = await getQuestion(me, id).catch((e) => { if (e instanceof NotFound) notFound(); throw e; });
  const { question: q, messages, shift } = data;
  const card = q.accountId ? await accountCard(me, q.accountId) : null;
  const account = card?.account;
  const allTopics = await topics(), canned = await cannedReplies();
  const topic = allTopics.find((t) => t.name === (q.topic ?? q.topicSuggested));
  const firstName = q.who.name.split(" ")[0];
  const picked = canned.find((c) => String(c.id) === sp.use);
  const business = sp.tone ? sp.tone === "business" : account?.type === "institution";
  const text = picked ? (business ? picked.business : picked.informal).replaceAll("{name}", firstName) : q.draft ?? "";
  const hits = q.draft && !picked ? languageCheck(q.draft) : [];
  const canReply = can(me.role, "reply"), solved = q.status === "solved";
  return (
    <>
      <Head title={`#${q.id} ${q.subject}`} sub={`${q.who.name} · ${q.who.sub} · ${CHANNELS[q.channel] ?? q.channel} · received ${formatLocal(q.receivedAt)}`}>
        <Light colour={q.colour} /><Sla s={q.sla} />
      </Head>
      <Flash ok={sp.ok} error={sp.error} />
      {q.restricted && <div className="flash err" role="note"><strong>Restricted list.</strong> Safety or fraud: not in the inbox, not in search, no AI. Every opening of this question is recorded.</div>}
      <div className="split">
        <div>
          <div className="thread">
            {messages.map((m) => (
              <div key={m.id} className={`msg ${m.kind}`}>
                <div className="meta">
                  {m.kind === "in" ? q.who.name : m.kind === "out" ? `${m.author ?? "Support"} (reply)` : m.kind === "note" ? `${m.author ?? "Support"} · internal note` : m.kind === "signal" ? "Platform" : "System"}
                  {m.channel ? ` · ${CHANNELS[m.channel] ?? m.channel}` : ""} · {formatLocal(m.at)}
                </div>
                <div className="body">{m.body}</div>
                {m.attachments.map((a, i) => <span key={i} className={`att ${a.removed ? "rm" : ""}`}>{a.name}</span>)}
              </div>
            ))}
          </div>

          {canReply && !solved && (
            <div className="card" style={{ marginTop: 14 }}>
              <h3>Reply</h3>
              {(sp.blocked || hits.length > 0) && hits.length > 0 && (
                <div className="blocked" role="alert">
                  <strong>Not sent.</strong> The language check found {hits.length === 1 ? "one thing" : `${hits.length} things`} to change. Your text is kept below.
                  <ul>{hits.map((h, i) => <li key={i}>&ldquo;{h.text}&rdquo;: {h.why}. {h.fix}.</li>)}</ul>
                </div>
              )}
              <form action={`/q/${q.id}`} className="row" style={{ marginBottom: 8 }}>
                <select name="use" defaultValue={sp.use ?? ""} aria-label="Canned reply" style={{ flex: "1 1 240px" }}>
                  <option value="">Start from a canned reply...</option>
                  {canned.map((c) => <option key={c.id} value={c.id}>{c.topic}: {c.title}</option>)}
                </select>
                <select name="tone" defaultValue={business ? "business" : "informal"} aria-label="Tone"><option value="informal">Informal</option><option value="business">Business</option></select>
                <button className="btn" type="submit">Use</button>
              </form>
              <form action={sendReply} className="stack">
                <input type="hidden" name="id" value={q.id} />
                <textarea name="body" defaultValue={text} aria-label="Reply text" required />
                <div className="row">
                  <select name="then" defaultValue="wait_customer" aria-label="After sending">
                    <option value="wait_customer">Then: wait on the customer</option><option value="progress">Then: keep in progress</option>
                  </select>
                  <button className="btn primary" type="submit">Check and send</button>
                  <span className="small muted">Every text is checked before it leaves. A text with a hit is not sent.</span>
                </div>
              </form>
              {topic?.noAi && <p className="locked" style={{ marginTop: 10 }}>No AI draft on this topic ({topic.name}): Wet DBA, money, disputes and safety are written by a person.</p>}
            </div>
          )}
          {!canReply && <p className="locked" style={{ marginTop: 14 }}>This role cannot send a reply.</p>}

          {can(me.role, "note") && (
            <form action={addNote} className="card stack" style={{ marginTop: 12 }}>
              <h3>Internal note</h3>
              <input type="hidden" name="id" value={q.id} />
              <textarea name="body" aria-label="Note" style={{ minHeight: 60 }} required />
              <div><button className="btn" type="submit">Save note</button></div>
            </form>
          )}
        </div>

        <div>
          <div className="card">
            <h3>Deadline</h3>
            <dl className="kv">
              <dt>Colour</dt><dd><Light colour={q.colour} /> <span className="small muted">{q.why}</span></dd>
              <dt>Reply within</dt><dd>{formatMinutes(q.sla.target)}{q.colour === "red" ? " (urgent line hours)" : q.colour === "grey" ? " (calendar time)" : " (opening hours)"}</dd>
              <dt>Used</dt><dd>{formatMinutes(q.sla.used)}</dd>
              <dt>Status</dt><dd>{STATUS_LABEL[q.status]}</dd>
              <dt>Topic</dt><dd>{q.topic ?? (q.topicSuggested ? `${q.topicSuggested} (suggested)` : "Not set")}</dd>
            </dl>
            {can(me.role, "note") && (
              <form action={changeStatus} className="stack" style={{ marginTop: 10 }}>
                <input type="hidden" name="id" value={q.id} />
                <div className="row">
                  <select name="status" defaultValue={q.status} aria-label="Status">{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <select name="topic" defaultValue={q.topic ?? q.topicSuggested ?? ""} aria-label="Topic (needed to close)">
                    <option value="">Topic (needed to close)</option>{allTopics.map((t) => <option key={t.name}>{t.name}</option>)}
                  </select>
                  <button className="btn" type="submit">Set</button>
                </div>
              </form>
            )}
            {can(me.role, "colour") && (
              <form action={changeColour} className="row" style={{ marginTop: 8 }}>
                <input type="hidden" name="id" value={q.id} />
                <select name="colour" defaultValue={q.manualColour ?? ""} aria-label="Colour"><option value="">Colour by the rules</option>{COLOURS.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                <button className="btn" type="submit">Set colour</button>
              </form>
            )}
          </div>

          <div className="card">
            <h3>Customer card <span className="tag info">read from the platform</span></h3>
            {!account && <p className="small">This sender is not linked to an account. Ask for the e-mail address they use for Caredin.</p>}
            {account?.type === "freelancer" && (
              <dl className="kv">
                <dt>Name</dt><dd><Link href={`/customers/${account.id}`}>{account.name}</Link></dd>
                <dt>Role</dt><dd>{account.role}</dd><dt>Region</dt><dd>{account.region}</dd><dt>App</dt><dd>{account.app}</dd>
                <dt>WhatsApp consent</dt><dd>{account.whatsappConsent ? "Yes" : "No: do not write first on WhatsApp"}</dd>
                <dt>Sign-up</dt><dd>{account.signup.done ? "Complete" : `Stuck at: ${account.signup.step}`}</dd>
                {Object.entries(account.checks).map(([k, c]) => <span key={k} style={{ display: "contents" }}><dt>{k.toUpperCase()}</dt><dd>{c.state}{c.note ? ` · ${c.note}` : ""}</dd></span>)}
              </dl>
            )}
            {account?.type === "institution" && (
              <dl className="kv">
                <dt>Institution</dt><dd><Link href={`/customers/${account.id}`}>{account.name}</Link></dd>
                <dt>Sector</dt><dd>{account.sector}</dd><dt>Region</dt><dd>{account.region}</dd>
                <dt>Open fee invoices</dt><dd>{account.feeInvoices.filter((i) => i.state === "Unpaid").map((i) => i.number).join(", ") || "None"}</dd>
              </dl>
            )}
          </div>

          {shift && (
            <div className="card">
              <h3>Shift <span className="tag info">read from the platform</span></h3>
              <dl className="kv">
                <dt>Shift</dt><dd><Link href={`/shifts/${shift.id}`}>{shift.id}</Link> · {shift.kind}</dd>
                <dt>Where</dt><dd>{shift.place}</dd><dt>Start</dt><dd>{formatLocal(shift.start)}</dd>
                <dt>State</dt><dd>{shift.status}{shift.cancel ? ` · ${shift.cancel}` : ""}</dd>
                {shift.hours && <><dt>Hours</dt><dd>{shift.hours}</dd></>}
              </dl>
            </div>
          )}

          <div className="card">
            <h3>Buttons towards the platform</h3>
            {can(me.role, "buttons") ? (
              <div className="stack">
                {BUTTONS.filter((b) => (b.needs === "shift" ? !!shift : b.needs === "freelancer" ? account?.type === "freelancer" : !!account)).map((b) => (
                  <form key={b.id} action={pressButton}><input type="hidden" name="id" value={q.id} /><input type="hidden" name="button" value={b.id} /><button className="btn block" type="submit">{b.label}</button></form>
                ))}
              </div>
            ) : <p className="small muted">This role cannot use the buttons.</p>}
            {can(me.role, "block:request") && account && (
              <form action={askBlock} className="stack" style={{ marginTop: 10 }}>
                <input type="hidden" name="id" value={q.id} />
                <label>Ask IT to block this account<input name="reason" placeholder="Reason" required /></label>
                <button className="btn danger" type="submit">Request a block</button>
              </form>
            )}
            <p className="locked" style={{ marginTop: 10 }}>Not here on purpose: assigning a freelancer, changing or advising a rate, marking a freelancer&apos;s invoice as paid. The platform stays a platform.</p>
          </div>
        </div>
      </div>
    </>
  );
}
