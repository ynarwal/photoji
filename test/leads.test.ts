import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { hashPassword } from "../src/core/event";
import { deleteEvent } from "../src/features/expiry/queries";
import { emailNewLead, emailWaitingLeads } from "../src/features/leads/lead-email";
import { deleteOldAttempts, leadsFrom, LEADS_LISTED, LEADS_PER_ADDRESS_PER_HOUR, LEADS_PER_EVENT_PER_DAY } from "../src/features/leads/queries";

const ORIGIN = "https://example.com";
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const STUDIO = "Lena Park Photography";
const HOST = "lena@example.com";
const OTHER_HOST = "other@example.com";
const GOOD = { name: "Sam Lee", contact: "sam@example.com", message: "Are you free on 6 June?" };

type Event = { id: number; token: string };
type Mail = { from: string; to: string | string[]; subject: string; text: string; html: string; reply_to?: string; headers?: Record<string, string> };

let resend = vi.spyOn(globalThis, "fetch");
const mails = () => resend.mock.calls.map(([, init]) => JSON.parse(String(init?.body)) as Mail);

function stubResend(status = 200, body = "{}"): void {
  resend = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(body, { status }));
  resend.mockClear();
}

beforeEach(() => stubResend());
afterEach(() => vi.restoreAllMocks());

async function makeEvent(changes: Record<string, string | number | null> = {}, host = HOST): Promise<Event> {
  const token = crypto.randomUUID().replace(/-/g, "");
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, booking_name, booking_shown) VALUES (?, 'Ana & Theo', '2026-12-29', ?, ?, ?, 'guests_50', ?, 1) RETURNING id")
    .bind(host, token, Date.now(), Date.now() + 90 * DAY, STUDIO)
    .first<number>("id");
  const event = { id: id!, token };
  for (const [column, value] of Object.entries(changes)) await env.DB.prepare(`UPDATE events SET ${column} = ? WHERE id = ?`).bind(value, event.id).run();
  return event;
}

async function signIn(email: string): Promise<string> {
  const session = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + HOUR).run();
  return `session=${session}`;
}

async function request(path: string, { fields, cookie = "", ip = "203.0.113.1", origin = ORIGIN }: { fields?: Record<string, string>; cookie?: string; ip?: string; origin?: string } = {}): Promise<{ status: number; location: string | null; text: string }> {
  const ctx = createExecutionContext();
  const headers = { cookie, "cf-connecting-ip": ip };
  const init = fields ? { method: "POST", headers, body: new URLSearchParams(fields) } : { headers };
  const response = await app.fetch(new Request(`${origin}${path}`, { ...init, redirect: "manual" }), env, ctx);
  const text = await response.text();
  await waitOnExecutionContext(ctx);
  return { status: response.status, location: response.headers.get("location"), text };
}

const book = ({ token }: Event, fields: Record<string, string> = GOOD, from: { cookie?: string; ip?: string; origin?: string } = {}) => request(`/e/${token}/book`, { fields, ...from });
const leadsOf = async ({ id }: Event) => (await env.DB.prepare("SELECT id, name, contact_kind, contact, message, emailed_at FROM leads WHERE event_id = ? ORDER BY id").bind(id).all<{ id: number; name: string; contact_kind: string; contact: string; message: string | null; emailed_at: number | null }>()).results;

async function addLead({ id }: Event, name: string, createdAt = Date.now()): Promise<number> {
  const leadId = await env.DB.prepare("INSERT INTO leads (event_id, name, contact_kind, contact, message, created_at) VALUES (?, ?, 'phone', '0400 000 000', 'Hello', ?) RETURNING id").bind(id, name, createdAt).first<number>("id");
  return leadId!;
}

describe("asking to book the photographer", () => {
  it("saves the request and emails the host after answering", async () => {
    const event = await makeEvent();
    expect(await book(event)).toMatchObject({ status: 204, text: "" });
    const [lead] = await leadsOf(event);
    expect(lead).toMatchObject({ name: "Sam Lee", contact_kind: "email", contact: "sam@example.com", message: GOOD.message });
    expect(lead!.emailed_at).not.toBeNull();
    expect(mails()).toHaveLength(1);
  });

  it("says which field is wrong, and saves and sends nothing", async () => {
    const event = await makeEvent();
    const refused = await book(event, { ...GOOD, contact: "sam" });
    expect(refused.status).toBe(400);
    expect(JSON.parse(refused.text)).toEqual({ field: "contact", error: "That doesn’t look like an email address or phone number." });
    expect(await leadsOf(event)).toEqual([]);
    expect(resend).not.toHaveBeenCalled();
  });

  it("is refused while the host hides the button", async () => {
    for (const changes of [{ booking_shown: 0 }, { booking_shown: 0, booking_name: null }]) {
      const event = await makeEvent(changes);
      const refused = await book(event);
      expect(refused.status).toBe(404);
      expect(JSON.parse(refused.text)).toEqual({ field: null, error: "This gallery isn’t taking booking requests any more." });
      expect(await leadsOf(event)).toEqual([]);
    }
  });

  it("can't show the button without a name, even in the database", async () => {
    await expect(makeEvent({ booking_name: null })).rejects.toThrow(/CHECK/);
  });

  it("needs the password of a protected event", async () => {
    const salt = "ab".repeat(16);
    const event = await makeEvent({ password_salt: salt, password_hash: await hashPassword("open-sesame", salt) });
    expect((await book(event)).status).toBe(401);
    expect(await leadsOf(event)).toEqual([]);
    const ctx = createExecutionContext();
    const opened = await app.fetch(new Request(`${ORIGIN}/e/${event.token}/password`, { method: "POST", body: new URLSearchParams({ password: "open-sesame" }) }), env, ctx);
    await waitOnExecutionContext(ctx);
    const cookie = opened.headers.get("set-cookie")!.split(";")[0]!;
    expect((await book(event, GOOD, { cookie })).status).toBe(204);
  });

  it("needs an invite to an invite-only event", async () => {
    const event = await makeEvent({ invite_only: 1 });
    const invite = "c4".repeat(16);
    await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'guest@example.com', ?, ?)").bind(event.id, invite, Date.now()).run();
    expect((await book(event)).status).toBe(404);
    expect((await book(event, GOOD, { cookie: "invite=" + "d5".repeat(16) })).status).toBe(404);
    expect(await leadsOf(event)).toEqual([]);
    expect((await book(event, GOOD, { cookie: `invite=${invite}` })).status).toBe(204);
  });

  it("is refused with a link that doesn't exist or an event that has expired", async () => {
    const gone = await makeEvent({ expires_at: Date.now() - MINUTE });
    expect((await book(gone)).status).toBe(404);
    expect((await book({ id: 0, token: "0".repeat(32) })).status).toBe(404);
    expect(await leadsOf(gone)).toEqual([]);
  });
});

describe("a flood of requests", () => {
  it("is stopped for one address, while others can still ask", async () => {
    const event = await makeEvent();
    const answers = await Promise.all(Array.from({ length: LEADS_PER_ADDRESS_PER_HOUR + 2 }, () => book(event)));
    expect(answers.filter(({ status }) => status === 204)).toHaveLength(LEADS_PER_ADDRESS_PER_HOUR);
    const refused = await book(event);
    expect(refused.status).toBe(429);
    expect(JSON.parse(refused.text)).toMatchObject({ field: null, error: expect.stringContaining("try again later") });
    expect(mails()).toHaveLength(LEADS_PER_ADDRESS_PER_HOUR);
    expect((await book(event, GOOD, { ip: "203.0.113.2" })).status).toBe(204);
    expect((await book(await makeEvent())).status).toBe(204);
  });

  it("lets the address ask again an hour later", async () => {
    const event = await makeEvent();
    await env.DB.batch(Array.from({ length: LEADS_PER_ADDRESS_PER_HOUR }, () => env.DB.prepare("INSERT INTO lead_attempts (event_id, ip, attempted_at) VALUES (?, '203.0.113.1', ?)").bind(event.id, Date.now() - HOUR - MINUTE)));
    expect((await book(event)).status).toBe(204);
  });

  it("is stopped for the whole event after a day's worth, whatever address it comes from", async () => {
    const event = await makeEvent();
    const insert = env.DB.prepare("INSERT INTO lead_attempts (event_id, ip, attempted_at) VALUES (?, ?, ?)");
    await env.DB.batch(Array.from({ length: LEADS_PER_EVENT_PER_DAY - 1 }, (_, i) => insert.bind(event.id, `198.51.100.${i}`, Date.now() - 23 * HOUR)));
    expect((await book(event, GOOD, { ip: "203.0.113.8" })).status).toBe(204);
    expect((await book(event, GOOD, { ip: "203.0.113.9" })).status).toBe(429);
  });

  it("doesn't use up the limit with requests that were typed wrong", async () => {
    const event = await makeEvent();
    for (let i = 0; i <= LEADS_PER_ADDRESS_PER_HOUR; i++) expect((await book(event, { ...GOOD, name: "" })).status).toBe(400);
    expect((await book(event)).status).toBe(204);
  });

  it("is forgotten, with the addresses it came from, after a day", async () => {
    const insert = env.DB.prepare("INSERT INTO lead_attempts (event_id, ip, attempted_at) VALUES (1, ?, ?)");
    await env.DB.prepare("DELETE FROM lead_attempts").run();
    await env.DB.batch([insert.bind("old", Date.now() - DAY - MINUTE), insert.bind("new", Date.now() - DAY + MINUTE)]);
    await deleteOldAttempts(env);
    expect((await env.DB.prepare("SELECT ip FROM lead_attempts").all()).results).toEqual([{ ip: "new" }]);
  });
});

describe("the email about a request", () => {
  it("goes to the host, says who asked and answers to the guest", async () => {
    const event = await makeEvent();
    await book(event, { ...GOOD, message: "Hello\n\nAre you free on 6 June?" });
    const [mail] = mails();
    expect(mail).toMatchObject({ to: HOST, subject: "Someone wants to book you: Ana & Theo", reply_to: "sam@example.com" });
    for (const line of ["Name: Sam Lee", "Email: sam@example.com", "Hello", "Are you free on 6 June?", "Reply to this email to write back to them."]) expect(mail!.text.split("\n")).toContain(line);
    expect(mail!.text).toContain(`/host/events/${event.id}#leads`);
    expect(mail!.html).toContain("Are you free on 6 June?");
  });

  it("has no reply address for a phone number, and says so", async () => {
    await book(await makeEvent(), { name: "Sam", contact: "+61 400 000 000", message: "" });
    const [mail] = mails();
    expect(mail).not.toHaveProperty("reply_to");
    expect(mail!.text).toContain("Phone: +61 400 000 000");
    expect(mail!.text).toContain("A reply to this email won’t reach them.");
    expect(mail!.text).not.toContain("Message:");
  });

  it("keeps everything a guest typed out of the headers but a checked address", async () => {
    await book(await makeEvent(), { name: "Sam\r\nBcc: all@example.com", contact: "sam@example.com", message: "Subject: hi" });
    const { text, html, ...headers } = mails()[0]!;
    expect(headers).toEqual({ from: expect.any(String), to: HOST, subject: "Someone wants to book you: Ana & Theo", reply_to: "sam@example.com" });
  });

  it("shows HTML as the characters typed", async () => {
    await book(await makeEvent(), { name: "<b>Sam</b>", contact: "sam@example.com", message: '<img src=x onerror=alert(1)><a href="https://evil.example">Pay</a>' });
    const [mail] = mails();
    expect(mail!.html).toContain("&#60;b&#62;Sam&#60;/b&#62;");
    expect(mail!.html).not.toContain("<img src=x");
    expect(mail!.html).not.toContain('href="https://evil');
  });

  it("breaks up web addresses, so a mail app doesn't turn them into links", async () => {
    await book(await makeEvent(), { name: "www.evil.example", contact: "sam@example.com", message: "Pay at https://evil.example/now or evil.example." });
    const [mail] = mails();
    for (const body of [mail!.text, mail!.html]) {
      expect(body).not.toContain("evil.example");
      expect(body).not.toContain("https://evil");
      expect(body.replaceAll("\u200b", "")).toContain("Pay at https://evil.example/now or evil.example.");
    }
  });

  it("is sent again by the five-minute job when it failed, once", async () => {
    const event = await makeEvent();
    stubResend(500);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await book(event)).status).toBe(204);
    expect((await leadsOf(event))[0]!.emailed_at).toBeNull();
    stubResend();
    const soon = Date.now() + MINUTE;
    await emailWaitingLeads(env, soon);
    expect(resend).not.toHaveBeenCalled();
    const later = Date.now() + 5 * MINUTE;
    await emailWaitingLeads(env, later);
    await emailWaitingLeads(env, later);
    expect(mails().map(({ to, reply_to }) => ({ to, reply_to }))).toEqual([{ to: HOST, reply_to: "sam@example.com" }]);
    expect((await leadsOf(event))[0]!.emailed_at).toBe(later);
  });

  it("stops trying a day later, and one that keeps failing doesn't hold up the rest", async () => {
    const event = await makeEvent();
    const now = Date.now();
    await addLead(event, "Too old", now - DAY - MINUTE);
    const failing = await addLead(event, "Failing", now - HOUR);
    await addLead(event, "Next", now - HOUR);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    resend.mockImplementationOnce(async () => Promise.reject(new Error("connection lost")));
    await emailWaitingLeads(env, now);
    expect(mails().map(({ text }) => /Name: (.*)/.exec(text)?.[1])).toEqual(["Failing", "Next"]);
    const unsent = await env.DB.prepare("SELECT id FROM leads WHERE event_id = ? AND emailed_at IS NULL AND name <> 'Too old'").bind(event.id).all();
    expect(unsent.results).toEqual([{ id: failing }]);
    expect(error).toHaveBeenCalled();
  });

  it("doesn't go out twice for one request, and copes with one that was deleted", async () => {
    const event = await makeEvent();
    const lead = await addLead(event, "Sam");
    await emailNewLead(env, lead);
    await emailNewLead(env, lead);
    await emailNewLead(env, lead + 1000);
    expect(mails()).toHaveLength(1);
  });

  it("never puts the guest's details in the log", async () => {
    const logged = (["log", "warn", "error"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
    for (const status of [200, 422, 500]) {
      stubResend(status, JSON.stringify({ message: "Invalid `reply_to` field: Xavier Quill <xq@example.com>, Zanzibar" }));
      await book(await makeEvent(), { name: "Xavier Quill", contact: "xq@example.com", message: "Zanzibar" });
    }
    resend.mockRejectedValue(new Error("connection lost"));
    await book(await makeEvent(), { name: "Xavier Quill", contact: "xq@example.com", message: "Zanzibar" });
    const words = JSON.stringify(logged.flatMap((spy) => spy.mock.calls));
    expect(words).toContain("connection lost");
    expect(words).toContain("status 422");
    for (const secret of ["Xavier", "xq@", "Zanzibar"]) expect(words).not.toContain(secret);
  });
});

describe("the host's list of requests", () => {
  it("shows each one on the event's page, newest first, as plain text", async () => {
    const event = await makeEvent();
    await book(event, { name: "First <i>guest</i>", contact: "+61 400 000 000", message: "" });
    await book(event, { name: "Second", contact: "second@example.com", message: "<script>alert(1)</script>" });
    const { text } = await request(`/host/events/${event.id}`, { cookie: await signIn(HOST) });
    expect(text).toContain("Booking requests (2)");
    expect(text.indexOf("Second")).toBeLessThan(text.indexOf("First &#60;i&#62;guest&#60;/i&#62;"));
    expect(text).toContain('href="mailto:second@example.com"');
    expect(text).toContain('href="tel:+61400000000"');
    expect(text).toContain("&#60;script&#62;alert(1)&#60;/script&#62;");
    expect(text).not.toContain("<script>alert(1)");
    expect(text).toContain("This list is deleted with the event on");
    expect(text).not.toContain("Not emailed yet");
  });

  it("says when one wasn't emailed, stays when the button is hidden, and is absent with none", async () => {
    const cookie = await signIn(HOST);
    const event = await makeEvent({ booking_shown: 0 });
    expect((await request(`/host/events/${event.id}`, { cookie })).text).not.toContain("Booking requests");
    await addLead(event, "Sam");
    const { text } = await request(`/host/events/${event.id}`, { cookie });
    expect(text).toContain("Booking requests (1)");
    expect(text).toContain("Not emailed yet, so this is the only copy.");
  });

  it(`says so when it shows only the newest ${LEADS_LISTED}`, async () => {
    const event = await makeEvent();
    const insert = env.DB.prepare("INSERT INTO leads (event_id, name, contact_kind, contact, created_at) VALUES (?, ?, 'phone', '0400 000 000', 0)");
    await env.DB.batch(Array.from({ length: LEADS_LISTED + 1 }, (_, i) => insert.bind(event.id, `Guest-${i}-`)));
    const { text } = await request(`/host/events/${event.id}`, { cookie: await signIn(HOST) });
    expect(text).toContain(`It shows the newest ${LEADS_LISTED}.`);
    expect(text).toContain(`Guest-${LEADS_LISTED}-`);
    expect(text).not.toContain("Guest-0-");
  });

  it("refuses a stored request it can't read, rather than showing half of one", async () => {
    const read = async (columns: string) => leadsFrom(await env.DB.prepare(`SELECT ${columns}`).all());
    const good = "1 AS id, 'Sam' AS name, 'phone' AS contact_kind, '0400 000 000' AS contact, NULL AS message, 5 AS created_at, NULL AS emailed_at";
    expect(await read(good)).toEqual([{ id: 1, name: "Sam", contact: { kind: "phone", number: "0400 000 000" }, message: null, createdAt: 5, isEmailed: false }]);
    await expect(read(good.replace("'phone'", "'fax'"))).rejects.toThrow("contact of the wrong type");
    await expect(read(good.replace("'Sam'", "NULL"))).rejects.toThrow("column of the wrong type");
    await expect(read(good.replace("5 AS", "NULL AS"))).rejects.toThrow("has no time");
  });

  it("never reaches another host, a guest or any page under the event link", async () => {
    const event = await makeEvent();
    await book(event, { name: "Xavier Quill", contact: "xq@example.com", message: "Zanzibar" });
    const other = await signIn(OTHER_HOST);
    const guest = "guest_name=Bob";
    const pages: [string, string][] = [
      [`/host/events/${event.id}`, other],
      [`/host/events/${event.id}/edit`, other],
      [`/host/events/${event.id}`, guest],
      [`/e/${event.token}`, guest],
      [`/e/${event.token}`, other],
      [`/e/${event.token}/albums`, guest],
      [`/e/${event.token}/slideshow`, guest],
      [`/e/${event.token}/photos.zip`, guest],
      [`/e/${event.token}/photos.zip`, await signIn(HOST)],
    ];
    for (const [path, cookie] of pages) {
      const { text } = await request(path, { cookie });
      for (const secret of ["Xavier", "xq@", "Zanzibar"]) expect(text, path).not.toContain(secret);
    }
  });

  it("lets the host delete one, and only from their own event", async () => {
    const event = await makeEvent();
    const [keep, remove] = [await addLead(event, "Keep"), await addLead(event, "Remove")];
    const otherEvent = await makeEvent({}, OTHER_HOST);
    const cookie = await signIn(HOST);
    const other = await signIn(OTHER_HOST);
    expect((await request(`/host/events/${event.id}/leads/${remove}/delete`, { fields: {}, cookie: other })).status).toBe(404);
    expect((await request(`/host/events/${otherEvent.id}/leads/${remove}/delete`, { fields: {}, cookie: other })).status).toBe(404);
    expect(await leadsOf(event)).toHaveLength(2);
    expect(await request(`/host/events/${event.id}/leads/${remove}/delete`, { fields: {}, cookie })).toMatchObject({ status: 303, location: `/host/events/${event.id}#leads` });
    expect((await leadsOf(event)).map(({ id }) => id)).toEqual([keep]);
    expect((await request(`/host/events/${event.id}/leads/${remove}/delete`, { fields: {}, cookie })).status).toBe(404);
  });

  it("goes with the event, for good", async () => {
    const [event, kept] = [await makeEvent(), await makeEvent()];
    await book(event);
    await book(kept);
    await deleteEvent(env, event.id);
    expect(await leadsOf(event)).toEqual([]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM lead_attempts WHERE event_id = ?").bind(event.id).first("n")).toBe(0);
    expect(await leadsOf(kept)).toHaveLength(1);
  });
});

describe("the Book button", () => {
  const OPENER = 'id="book-open"';

  it("shows guests the business name, and says who gets their details", async () => {
    const event = await makeEvent({ booking_name: "Park & <Co>" });
    const { text } = await request(`/e/${event.token}`, { cookie: "guest_name=Bob" });
    expect(text).toContain(OPENER);
    expect(text).toContain("Your details go to Park &#38; &#60;Co&#62; by email.");
    expect(text).not.toContain("<Co>");
    expect(text).toContain(`action="/e/${event.token}/book"`);
  });

  it("is absent until the host turns it on, and from the host's own view but not their preview", async () => {
    const hidden = await makeEvent({ booking_shown: 0 });
    expect((await request(`/e/${hidden.token}`)).text).not.toContain(OPENER);
    const event = await makeEvent();
    const cookie = await signIn(HOST);
    expect((await request(`/e/${event.token}`, { cookie })).text).not.toContain(OPENER);
    expect((await request(`/e/${event.token}?preview=1`, { cookie })).text).toContain(OPENER);
  });

  it("works on a gallery only the photographer adds photos to, which is what a new event is", async () => {
    const event = await makeEvent({ just_me: 1 });
    expect((await request(`/e/${event.token}`)).text).toContain(OPENER);
    expect((await book(event)).status).toBe(204);
    expect(mails()).toHaveLength(1);
    const cookie = await signIn(HOST);
    const settings = (await request(`/host/events/${event.id}/settings`, { cookie })).text;
    expect(settings).toContain('data-sheet="booking-sheet"');
    expect(settings).toContain('id="booking-sheet"');
    expect((await request(`/host/events/${event.id}`, { cookie })).text).toContain("Booking requests (1)");
  });

  it("starts off, and its sheet asks for a name before it can show", async () => {
    const cookie = await signIn(HOST);
    const event = await makeEvent({ booking_shown: 0 });
    await env.DB.prepare("UPDATE events SET booking_name = NULL WHERE id = ?").bind(event.id).run();
    const { text } = await request(`/host/events/${event.id}/settings`, { cookie });
    expect(text).toMatch(/Book button<\/span>.*?<span class="value">Off<\/span>/s);
    expect(text).toContain("Show the button");
    expect(text).not.toContain("Hide the button");
    const refused = await request(`/host/events/${event.id}/booking`, { fields: { booking_name: " ", show: "1" }, cookie });
    expect(refused).toMatchObject({ status: 400, text: "Type your business name first." });
  });

  it("is turned on with a name and off again, which keeps the name", async () => {
    const cookie = await signIn(HOST);
    const event = await makeEvent({ booking_shown: 0 });
    const state = () => env.DB.prepare("SELECT booking_name, booking_shown FROM events WHERE id = ?").bind(event.id).first();
    const saved = await request(`/host/events/${event.id}/booking?from=settings`, { fields: { booking_name: " Park  Studio ", show: "1" }, cookie });
    expect(saved).toMatchObject({ status: 303, location: `/host/events/${event.id}/settings` });
    expect(await state()).toEqual({ booking_name: "Park Studio", booking_shown: 1 });
    expect((await request(`/host/events/${event.id}/settings`, { cookie })).text).toMatch(/Book button<\/span>.*?<span class="value">On<\/span>/s);
    await request(`/host/events/${event.id}/booking`, { fields: { booking_name: "", show: "0" }, cookie });
    expect(await state()).toEqual({ booking_name: "Park Studio", booking_shown: 0 });
  });

  it("starts the host's next event the way their last one is, but not another host's", async () => {
    const create = async (cookie: string) => {
      const { location } = await request("/host", { fields: { name: "Next", date: "2027-01-15" }, cookie });
      return env.DB.prepare("SELECT booking_name, booking_shown FROM events WHERE id = ?").bind(location!.split("/").pop()!).first();
    };
    const newcomer = await signIn("newcomer@example.com");
    expect(await create(newcomer)).toEqual({ booking_name: null, booking_shown: 0 });
    const cookie = await signIn(HOST);
    await makeEvent();
    expect(await create(cookie)).toEqual({ booking_name: STUDIO, booking_shown: 1 });
    await makeEvent({ booking_shown: 0 });
    expect(await create(cookie)).toEqual({ booking_name: STUDIO, booking_shown: 0 });
    expect(await create(newcomer)).toEqual({ booking_name: null, booking_shown: 0 });
  });
});

describe("the Book button on a company's event", () => {
  const MEMBER = "member@studio.test";
  const STUDIO_ORIGIN = "https://photos.studio.test";
  const THEME = {
    appName: "Studio North",
    colours: {
      light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
      dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
    },
    corners: "round",
    header: "filled",
    logo: null,
    privacyUrl: null,
    icon: null,
    preview: null,
    headingFont: null,
    bodyFont: null,
    headerImage: null,
  };

  async function makeCompany(): Promise<number> {
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Studio North', 0) RETURNING id").first<number>("id");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 0)").bind(site, MEMBER),
      env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, ?, 0)").bind(site, JSON.stringify(THEME)),
      env.DB.prepare("INSERT OR REPLACE INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos.studio.test', ?, 1)").bind(site),
    ]);
    return site!;
  }

  it("suggests the company's name but stays off until a member turns it on", async () => {
    const event = await makeEvent({ booking_shown: 0, booking_name: null, site_id: await makeCompany() }, MEMBER);
    const { text } = await request(`/host/events/${event.id}/settings`, { cookie: await signIn(MEMBER) });
    expect(text).toMatch(/name="booking_name" value="Studio North"/);
    const gallery = () => request(`/e/${event.token}`, { origin: STUDIO_ORIGIN });
    expect(await gallery()).toMatchObject({ status: 200, text: expect.not.stringContaining('id="book-open"') });
    await request(`/host/events/${event.id}/booking`, { fields: { booking_name: "Studio North", show: "1" }, cookie: await signIn(MEMBER) });
    expect((await gallery()).text).toContain('id="book-open"');
  });

  it("emails the company's members once the creator has left, in the company's name", async () => {
    const event = await makeEvent({ site_id: await makeCompany() }, "left@studio.test");
    expect((await book(event, GOOD, { origin: STUDIO_ORIGIN })).status).toBe(204);
    expect(mails()[0]).toMatchObject({ to: MEMBER, from: expect.stringContaining("Studio North") });
    expect((await request(`/host/events/${event.id}`, { cookie: await signIn(MEMBER) })).text).toContain("Booking requests (1)");
    expect((await request(`/host/events/${event.id}`, { cookie: await signIn("left@studio.test") })).status).toBe(404);
  });
});
