// Username fields that know GitHub: each field checks that the name is a real person while you
// type, and is a search box so you can find someone by name. One module serves the landing form,
// both comparison fields and the summary's compare field. See "Checking the user" and
// "Searching for people" in docs/design.md.

import { ERROR_COPY, isLogin, nameOf } from "../data/api";
import { avatarEl } from "./avatar";
import { MOTION, h, reduced } from "./anim";
import { icon } from "./icons";
import { onPhone } from "../field/layouts";

/** A person the API found. `created_year` is null until the user lookup has answered. */
export interface User {
  login: string;
  name: string | null;
  created_year: number | null;
}

type Check = { kind: "found"; user: User & { created_year: number } } | { kind: "missing"; message: string } | { kind: "unknown" };

const CHECK_WAIT_MS = 400;
const SEARCH_WAIT_MS = 250;
const FIRST_YEAR = 2008;

// ---- The two lookups, each remembered for the tab ----

const checks = new Map<string, Check>();
const inflight = new Map<string, Promise<Check>>();

/** Whether `login` is a person. Definite answers are cached; a network or 5xx failure is "unknown" and not remembered. */
export function checkUser(login: string): Promise<Check> {
  const key = login.toLowerCase();
  const hit = checks.get(key);
  if (hit) return Promise.resolve(hit);
  const running = inflight.get(key);
  if (running) return running;
  const p = (async (): Promise<Check> => {
    try {
      const res = await fetch(`/api/user/${encodeURIComponent(login)}`);
      const body = await res.json().catch(() => null);
      if (res.ok && body && typeof body.login === "string") {
        return { kind: "found", user: { login: body.login, name: body.name ?? null, created_year: Number(body.created_year) || FIRST_YEAR } };
      }
      if (res.status === 404 && (body?.code === "user_not_found" || body?.code === "is_organization")) {
        return { kind: "missing", message: body.error ?? ERROR_COPY[body.code === "is_organization" ? "organization" : "not-found"] };
      }
      if (res.status === 400) return { kind: "missing", message: ERROR_COPY.invalid };
      return { kind: "unknown" };
    } catch {
      return { kind: "unknown" };
    }
  })().then((c) => {
    if (c.kind !== "unknown") checks.set(key, c);
    inflight.delete(key);
    return c;
  });
  inflight.set(key, p);
  return p;
}

const searches = new Map<string, User[]>();

/** People matching `q`, or null when the search itself failed. Cached per query. */
async function searchPeople(q: string): Promise<User[] | null> {
  const key = q.toLowerCase();
  const hit = searches.get(key);
  if (hit) return hit;
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    if (!res.ok) return null;
    const body = await res.json();
    const results: User[] = (Array.isArray(body?.results) ? body.results : []).map((r: { login: string; name?: string | null }) => ({ login: r.login, name: r.name ?? null, created_year: null }));
    searches.set(key, results);
    return results;
  } catch {
    return null;
  }
}

// ---- One field ----

type Status =
  | { s: "idle" }
  | { s: "waiting" }
  | { s: "invalid" }
  | { s: "checking"; login: string }
  | { s: "found"; user: User }
  | { s: "missing"; message: string }
  | { s: "unknown" };

const fade = (el: HTMLElement) => {
  if (!reduced()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.errorFadeMs, easing: "linear" });
};

let uid = 0;

export class PeopleField {
  status: Status = { s: "idle" };
  /** A line that replaces the found caption, for the year clamp. Cleared by the next keystroke. */
  note = "";
  /** The caption line under the field: fixed height, so nothing around it moves. */
  readonly line = h("p", { class: "check-line", attrs: { "aria-live": "polite" } });
  private timer = 0;
  private seq = 0;
  private shown = "";
  private waiters: (() => void)[] = [];

  constructor(
    readonly input: HTMLInputElement,
    host: HTMLElement,
    private changed: () => void,
  ) {
    new Combo(input, host, (person) => this.pick(person));
    input.addEventListener("input", () => this.typed());
    this.typed(true);
  }

  /** The person once the name has been confirmed, else null. */
  found(): User | null {
    return this.status.s === "found" ? this.status.user : null;
  }

  /** Whether the form may go on with this name: a confirmed person, or a check that could not run. */
  ok(): boolean {
    const q = nameOf(this.input);
    return q !== "" && isLogin(q) && (this.status.s === "found" || this.status.s === "unknown");
  }

  /** The login to use: GitHub's casing once known. */
  login(): string {
    return this.found()?.login ?? nameOf(this.input);
  }

  /** True while a check is waiting for the debounce or on the wire. */
  pending(): boolean {
    return this.status.s === "waiting" || this.status.s === "checking";
  }

  /** Resolves once no check is pending. */
  settle(): Promise<void> {
    return this.pending() ? new Promise((r) => this.waiters.push(r)) : Promise.resolve();
  }

  setNote(text: string) {
    this.note = text;
    this.render();
  }

  /** Shows `message` as this name's answer, for a name the route already found missing. */
  missing(message: string) {
    this.seq++;
    this.set({ s: "missing", message });
  }

  private set(status: Status) {
    this.status = status;
    this.render();
    if (!this.pending()) this.waiters.splice(0).forEach((r) => r());
    this.changed();
  }

  /** The name changed by typing (or the first look at a prefilled value). */
  private typed(first = false) {
    clearTimeout(this.timer);
    this.seq++;
    this.note = "";
    const q = nameOf(this.input);
    if (!q) return this.set({ s: "idle" });
    if (first && this.input.dataset.skipcheck) return;
    const hit = isLogin(q) ? checks.get(q.toLowerCase()) : undefined;
    if (hit) return this.fromCheck(hit);
    this.set({ s: "waiting" });
    const mine = this.seq;
    this.timer = window.setTimeout(() => void this.run(mine), first ? 0 : CHECK_WAIT_MS);
  }

  private fromCheck(c: Check) {
    this.set(c.kind === "found" ? { s: "found", user: c.user } : c.kind === "missing" ? { s: "missing", message: c.message } : { s: "unknown" });
  }

  private async run(mine: number) {
    const q = nameOf(this.input);
    if (mine !== this.seq) return;
    if (!isLogin(q)) return this.set({ s: "invalid" });
    this.set({ s: "checking", login: q });
    const c = await checkUser(q);
    if (mine === this.seq) this.fromCheck(c);
  }

  /** A person chosen from the list: found at once, the account's year looked up in the background. */
  pick(person: User) {
    clearTimeout(this.timer);
    this.input.value = person.login;
    const mine = ++this.seq;
    this.note = "";
    this.set({ s: "found", user: person });
    void checkUser(person.login).then((c) => {
      if (mine === this.seq && c.kind === "found") this.set({ s: "found", user: c.user });
    });
  }

  private render() {
    const s = this.status;
    const key = `${s.s}|${s.s === "found" ? `${s.user.login}|${s.user.name}` : s.s === "missing" ? s.message : s.s === "checking" ? s.login : ""}|${this.note}`;
    if (key === this.shown) return;
    this.shown = key;
    this.line.classList.remove("is-bad", "is-muted");
    if (this.note) {
      this.line.classList.add("is-muted");
      this.line.replaceChildren(h("span", { class: "check-text", text: this.note }));
    } else if (s.s === "checking") {
      this.line.classList.add("is-muted");
      this.line.replaceChildren(h("span", { class: "check-text", text: `Checking @${s.login}` }));
    } else if (s.s === "found") {
      const u = s.user;
      this.line.replaceChildren(avatarEl(u, 20), ...(u.name ? [h("span", { class: "check-name", text: u.name })] : []), h("span", { class: "check-login mono", text: `@${u.login}` }));
    } else if (s.s === "missing" || s.s === "invalid") {
      this.line.classList.add("is-bad");
      this.line.replaceChildren(icon("alert"), h("span", { class: "check-text", text: s.s === "missing" ? s.message : ERROR_COPY.invalid }));
    } else {
      this.line.replaceChildren();
    }
    if (this.line.childNodes.length) fade(this.line);
  }
}

// ---- The search list ----

/** `text` with the part that matches `q` marked, so it reads in the title colour. */
function highlight(text: string, q: string): (Node | string)[] {
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0 || !q) return [text];
  return [text.slice(0, at), h("span", { class: "hit", text: text.slice(at, at + q.length) }), text.slice(at + q.length)];
}

class Combo {
  private list = h("ul", { class: "combo-list", attrs: { role: "listbox", hidden: "" } });
  private people: User[] = [];
  private active = -1;
  private query = "";
  private seq = 0;
  private timer = 0;
  private id = `combo-${++uid}`;

  constructor(
    private input: HTMLInputElement,
    host: HTMLElement,
    private pick: (person: User) => void,
  ) {
    this.list.id = this.id;
    host.append(this.list);
    for (const [k, v] of Object.entries({ role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": this.id, "aria-haspopup": "listbox" })) input.setAttribute(k, v);
    // A search field, not a sign-in one: phones and password managers stop offering saved passwords for it.
    input.type = "search";
    input.setAttribute("enterkeyhint", "go");
    for (const k of ["data-1p-ignore", "data-lpignore", "data-bwignore"]) input.setAttribute(k, "true");
    input.setAttribute("data-form-type", "other");
    input.addEventListener("input", () => this.typed());
    input.addEventListener("keydown", (e) => this.key(e));
    input.addEventListener("blur", () => this.close());
    // The list takes the pointer without taking focus from the field.
    this.list.addEventListener("mousedown", (e) => e.preventDefault());
    this.list.addEventListener("click", (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
      const person = row ? this.people[Number(row.dataset.i)] : undefined;
      if (person) this.choose(person);
    });
  }

  private typed() {
    clearTimeout(this.timer);
    const seq = ++this.seq;
    const q = nameOf(this.input);
    this.active = -1;
    if (q.length < 2) return this.close();
    this.query = q;
    this.timer = window.setTimeout(async () => {
      const found = await searchPeople(q);
      // Only the newest request's answer is shown.
      if (seq !== this.seq || document.activeElement !== this.input) return;
      if (found === null) return this.close();
      this.people = found.slice(0, onPhone() ? 5 : 6);
      this.open();
    }, SEARCH_WAIT_MS);
  }

  private isOpen = () => !this.list.hidden;

  private open() {
    const rows = this.people.map((p, i) => {
      const li = h("li", { class: "combo-row", attrs: { role: "option", id: `${this.id}-${i}`, "aria-selected": "false", "data-i": String(i) } });
      li.append(avatarEl(p, 20), h("span", { class: "combo-name" }, ...highlight(p.name ?? p.login, this.query)), h("span", { class: "combo-login mono" }, ...highlight(`@${p.login}`, this.query)));
      return li;
    });
    this.list.replaceChildren(...(rows.length ? rows : [h("li", { class: "combo-empty", text: "No people match", attrs: { role: "option", "aria-disabled": "true" } })]));
    const wasClosed = !this.isOpen();
    this.list.hidden = false;
    this.input.setAttribute("aria-expanded", "true");
    this.input.removeAttribute("aria-activedescendant");
    if (wasClosed && !reduced()) this.list.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.errorFadeMs, easing: "linear" });
  }

  private close() {
    this.list.hidden = true;
    this.active = -1;
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
  }

  private move(to: number) {
    const n = this.people.length;
    if (!n) return;
    this.active = (to + n) % n;
    this.list.querySelectorAll<HTMLElement>(".combo-row").forEach((row, i) => {
      const on = i === this.active;
      row.classList.toggle("is-active", on);
      row.setAttribute("aria-selected", String(on));
      if (on) {
        this.input.setAttribute("aria-activedescendant", row.id);
        row.scrollIntoView({ block: "nearest" });
      }
    });
  }

  private choose(person: User) {
    this.seq++;
    clearTimeout(this.timer);
    this.close();
    this.pick(person);
  }

  private key(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!this.isOpen()) {
        if (!this.people.length || nameOf(this.input).length < 2) return;
        this.open();
      }
      e.preventDefault();
      this.move(this.active < 0 ? (e.key === "ArrowDown" ? 0 : -1) : this.active + (e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter") {
      const person = this.isOpen() ? this.people[this.active] : undefined;
      if (person) {
        e.preventDefault();
        this.choose(person);
      }
    } else if (e.key === "Escape") {
      e.preventDefault(); // a search-type field would otherwise clear what was typed
      if (this.isOpen()) {
        e.stopPropagation();
        this.close();
      }
    } else if (e.key === "Tab") this.close();
  }
}

// ---- A form's fields together ----

export interface GroupOptions {
  /** The fields that count right now (the second compare field only when it is on). */
  fields: () => PeopleField[];
  /** Launch or Compare: disabled until every name is found. */
  button: HTMLButtonElement;
  form: HTMLFormElement;
  /** Where "Pick two different people." goes. */
  say?: (text: string) => void;
  /** The year select, when the form has one. */
  year?: { select: HTMLSelectElement; latest: () => number };
}

const SAME = "Pick two different people.";

/** Fills a year select from `hi` down to `lo`, keeping the chosen year when it is still on offer. */
function fillYears(select: HTMLSelectElement, hi: number, lo: number, keep: number | null) {
  const years = Array.from({ length: Math.max(1, hi - lo + 1) }, (_, i) => hi - i);
  // A year asked for earlier (a failed launch) stays on offer when nothing says it cannot.
  if (keep !== null && !years.includes(keep)) years.push(keep);
  select.replaceChildren(...years.map((y) => h("option", { text: String(y), attrs: { value: String(y) } })));
  if (keep !== null) select.value = String(keep);
}

export function peopleGroup(o: GroupOptions): { refresh(): void } {
  let saidSame = false;
  let lowest: number | null = null;

  const refresh = () => {
    const fs = o.fields();
    const names = fs.map((f) => nameOf(f.input).toLowerCase());
    const same = fs.length > 1 && names.every(Boolean) && names[0] === names[1];
    if (o.say && same !== saidSame) o.say(same ? SAME : "");
    saidSame = same;
    o.button.disabled = same || !fs.every((f) => f.ok());

    if (o.year) {
      const { select, latest } = o.year;
      const joined = fs.flatMap((f) => (f.found()?.created_year ? [{ f, year: Math.max(f.found()!.created_year!, FIRST_YEAR) }] : []));
      const min = joined.length ? Math.max(...joined.map((j) => j.year)) : null;
      const chosen = Number(select.value) || latest();
      const hi = latest();
      if (min !== lowest || select.options.length === 0 || Number(select.options[0]!.value) !== hi) {
        lowest = min;
        const clamped = min !== null && chosen < min;
        fillYears(select, hi, min ?? hi - 5, clamped ? hi : chosen);
        if (clamped) {
          const late = joined.find((j) => j.year === min)!;
          late.f.setNote(`@${late.f.found()!.login} joined GitHub in ${late.f.found()!.created_year}.`);
        }
      }
    }
  };

  // Enter while a check is running waits for it, then goes on if every name turned out found.
  o.form.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.defaultPrevented || !o.button.disabled) return;
    const fs = o.fields();
    if (!fs.some((f) => f.input === e.target) || !fs.some((f) => f.pending())) return;
    e.preventDefault();
    void Promise.all(fs.map((f) => f.settle())).then(() => {
      refresh();
      if (!o.button.disabled) o.form.requestSubmit();
    });
  });

  return { refresh };
}
