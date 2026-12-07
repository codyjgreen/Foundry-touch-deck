// Group damage with saves: pick the save, roll it for every target, adjust any row, apply all, undo.
// Opened from a damage card (Rolls tab, Token tab result) or a typed amount (Token tab targets).
import { useEffect, useRef, useState } from "preact/hooks";
import { Dices, Undo2, RotateCcw, ShieldCheck, ShieldX, Check } from "lucide-preact";
import { state, toast, consumeRollPrefs } from "../store.js";
import { request, on } from "../net/socket.js";
import { Btn, Drawer, Segmented, Img } from "./ui.jsx";
import {
  groupDamage, lastDamageUndo, ON_SAVE, ON_SAVE_PF2E, OUTCOME_LABEL, passed, rowsFromPrep, rowAmount, toggleOutcome, toggleMultiplier, isImmune, sumRows,
  applyPayload, initialSave, resultLine, hpAfter, applyPlayerSave,
} from "../lib/groupDamage.js";

const LAST_SAVE_KEY = "ftd.lastSave";
const lastSave = () => { try { return JSON.parse(localStorage.getItem(LAST_SAVE_KEY) ?? "null"); } catch { return null; } };

export function GroupDamage() {
  const g = groupDamage.value;
  if (!g) return null;
  return <GroupDamageDrawer key={g.openedAt} g={g} />;
}

function GroupDamageDrawer({ g }) {
  const { src } = g;
  const saveOptions = state.value.saveOptions ?? [];
  const system = state.value.system?.id ?? null;
  const [save, setSave] = useState(() => initialSave(src, saveOptions, lastSave(), system));
  const [useSave, setUseSave] = useState(() => !!save && !src.heal);
  const [prep, setPrep] = useState(null);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(null); // "roll" | "apply" | "undo" | row key
  const [result, setResult] = useState(null); // damage.applyRows answer
  const [err, setErr] = useState(null);
  // Players roll their characters' saves themselves (asked in Foundry, like Party › Players roll). Per device.
  const [playerSaves, setPlayerSavesState] = useState(() => localStorage.getItem("ftd.playerSaves") === "1");
  const setPlayerSaves = (v) => { setPlayerSavesState(v); localStorage.setItem("ftd.playerSaves", v ? "1" : "0"); };
  // The party.request these rows wait on. A ref, read by a listener set up before asking: an answer (or a player
  // leaving) can arrive between the request going out and its reply coming back.
  const ask = useRef({ id: null, dc: null, onSave: "half", actorIds: [], early: new Map(), closed: false });
  const rowsRef = useRef([]);
  rowsRef.current = rows;
  // The GM decides for someone who was asked (rolls here, sets Pass/Fail, closes, starts over): take back their
  // prompt in Foundry. → { ok: reached Foundry, cancelled: the prompt was still open }.
  const cancelOne = (requestId, actorId) => (requestId && actorId
    ? request("party.requestCancel", { requestId, actorId }).then((r) => ({ ok: true, cancelled: !!r?.cancelled }), () => ({ ok: false, cancelled: false }))
    : Promise.resolve({ ok: true, cancelled: false }));
  const cancelAsk = (row) => cancelOne(ask.current.id, row.actorId);
  const cancelAll = () => { const { id } = ask.current; for (const r of rowsRef.current) if (r.ask) cancelOne(id, r.actorId); };
  useEffect(() => on("party.rollResult", (r) => {
    // The GM's own take-back (this deck or another) isn't a save: the GM records the outcome here.
    if (!r?.requestId || r.gmDecided) return;
    const a = ask.current;
    if (r.requestId === a.id) { setRows((rs) => applyPlayerSave(rs, r, a.dc, a.onSave)); return; }
    // Maybe ours, before party.request has answered: keep it for a moment.
    const list = a.early.get(r.requestId) ?? [];
    a.early.set(r.requestId, [...list, r].slice(-16));
    if (a.early.size > 8) a.early.delete(a.early.keys().next().value);
  }), []);
  // Closing with players still asked: take the prompts back so nobody rolls for damage that was never applied.
  const close = () => { ask.current.closed = true; cancelAll(); groupDamage.value = null; };
  const onSave = prep?.save?.onSave ?? save?.onSave ?? "half";
  const hasSave = !!prep?.save;
  const total = Math.abs(src.total);
  const kind = src.heal ? "healing" : "damage";

  const prepare = async ({ roll, only } = {}) => {
    const prefs = roll ? consumeRollPrefs() : {};
    const who = only ? { ids: only.tokenId ? [only.tokenId] : [], uuids: only.tokenId ? [] : [only.uuid] } : src.who;
    const sv = useSave && save?.key ? { key: save.key, dc: save.dc === "" ? null : save.dc, onSave: save.onSave } : null;
    if (sv) localStorage.setItem(LAST_SAVE_KEY, JSON.stringify({ key: sv.key, dc: sv.dc, onSave: sv.onSave }));
    return request("damage.prepare", { tokenIds: who.ids, uuids: who.uuids, parts: src.parts, amount: src.total, heal: !!src.heal, save: sv, roll: !!roll && !!sv, mode: prefs.mode, rollMode: prefs.rollMode, playerSaves: !only && playerSaves });
  };

  const start = async (roll) => {
    setBusy("roll"); setErr(null);
    try {
      cancelAll(); // starting over: the previous batch's prompts go away
      ask.current = { ...ask.current, id: null, early: new Map() };
      const p = await prepare({ roll });
      setPrep(p); setRows(rowsFromPrep(p)); setResult(null);
      const asked = (p.rows ?? []).filter((r) => r.ask && r.actorId);
      if (asked.length && p.save) {
        const label = `${(saveOptions.find((o) => o.key === p.save.key)?.label ?? p.save.key).toString()} save`;
        const q = await request("party.request", { actorIds: asked.map((r) => r.actorId), kind: "save", key: p.save.key, label });
        const a = ask.current;
        const early = a.early.get(q.requestId) ?? [];
        ask.current = { ...a, id: q.requestId, dc: p.save.dc, onSave: p.save.onSave, early: new Map() };
        // Closed while asking: take the prompts straight back.
        if (a.closed) { for (const r of asked) cancelOne(q.requestId, r.actorId); return; }
        setRows((rs) => {
          let out = rs;
          // Anyone the module couldn't ask after all: stop waiting on them. Then any answer that beat the reply.
          for (const r of q.results ?? []) if (!r.waiting) out = applyPlayerSave(out, { actorId: r.actorId, offline: !!r.offline, declined: !!r.down }, p.save.dc, p.save.onSave);
          for (const r of early) out = applyPlayerSave(out, r, p.save.dc, p.save.onSave);
          return out;
        });
        toast(`Asked ${asked.length} ${asked.length === 1 ? "player" : "players"} to roll`, "ok", 2000);
      }
    } catch (e) { setErr(e.message); }
    setBusy(null);
  };
  const waitingOn = rows.filter((r) => r.ask).length;
  const promptMayBeOpen = (row) => toast(`Couldn't reach Foundry: ${row.name}'s roll prompt may still be open.`, "info", 6000);
  /** Pass/Fail by hand. For someone still asked: take their prompt back first, unless their answer just came in. */
  const decide = async (row) => {
    if (row.ask) {
      const batch = ask.current.id;
      const res = await cancelAsk(row);
      if (!res.ok) promptMayBeOpen(row);
      if (ask.current.id !== batch) return; // started over meanwhile: this row is gone
      const now = rowsRef.current.find((x) => x.key === row.key);
      if (now?.save?.byPlayer) return; // their roll arrived meanwhile: keep it (tap again to change it)
      // Taking it back for a GM decision: the first tap records Pass.
      set(row.key, (x) => ({ ...toggleOutcome({ ...x, outcome: "failure" }, onSave), ask: false, error: null }));
      return;
    }
    set(row.key, (x) => ({ ...toggleOutcome(x, onSave), ask: false }));
  };
  // Healing and "no save" go straight to the table; with a known save the GM taps Roll saves.
  useEffect(() => { if (src.heal || !save) start(false); }, []);

  const reroll = async (row) => {
    setBusy(row.key);
    try {
      // Rolling here for someone who was asked: close their prompt in Foundry so they don't roll too.
      if (row.ask) { const res = await cancelAsk(row); if (!res.ok) promptMayBeOpen(row); }
      const p = await prepare({ roll: true, only: row });
      const [fresh] = rowsFromPrep(p);
      if (fresh) setRows((rs) => rs.map((r) => (r.key === row.key ? fresh : r)));
    } catch (e) { toast(e.message, "error", 4000); }
    setBusy(null);
  };

  const apply = async () => {
    setBusy("apply"); setErr(null);
    try {
      const r = await request("damage.applyRows", applyPayload(src, rows));
      setResult(r);
      if (r.undoId) lastDamageUndo.value = { undoId: r.undoId, label: src.label ?? "Group damage", at: Date.now() };
    } catch (e) { setErr(e.message); }
    setBusy(null);
  };

  const undo = async (force = false) => {
    const id = result?.undoId ?? lastDamageUndo.value?.undoId;
    if (!id) return;
    setBusy("undo");
    try {
      const u = await request("damage.undo", { undoId: id, force });
      if (u.skipped.length) {
        toast(`Undid ${u.restored.length}. Skipped ${u.skipped.map((x) => `${x.name} (${x.reason === "changed" ? "HP changed since" : "not found"})`).join(", ")}.`, "info", 5000);
        setResult((r) => ({ ...r, undoId: u.undoId, undone: !u.undoId, partly: true }));
      } else {
        toast(`Put back HP for ${u.restored.map((x) => x.name).join(", ")}`, "ok", 2400);
        setResult((r) => ({ ...r, undoId: null, undone: true, restored: u.restored }));
      }
      if (!u.undoId && lastDamageUndo.value?.undoId === id) lastDamageUndo.value = null;
    } catch (e) { toast(e.message, "error", 4000); setResult((r) => ({ ...r, undoId: null })); }
    setBusy(null);
  };

  const set = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? (typeof patch === "function" ? patch(r) : { ...r, ...patch }) : r)));
  const types = [...new Set((src.parts ?? []).map((p) => p.type).filter(Boolean))].join(", ");
  const title = src.heal ? `Heal ${total}` : `${total} damage${types ? ` · ${types}` : ""}`;

  return (
    <Drawer open onClose={close} title={title} wide>
      {src.label && <p class="text-ink-2 mb-3">{src.label}{src.who.names?.length ? ` → ${src.who.names.join(", ")}` : ""}</p>}

      {!src.heal && !result && (
        <section class="leaf mb-4" aria-label="Saving throw">
          <div class="bar flex items-center gap-2">Saving throw
            {save?.from && <span class="bar-note">{save.guessed ? `From the save on ${save.from}` : `From ${save.from}`}</span>}
          </div>
          <div class="p-3 flex flex-col gap-3">
            <label class="inline-flex items-center gap-2 cursor-pointer min-h-11">
              <input type="checkbox" class="w-5 h-5 accent-[var(--ox)]" checked={useSave} disabled={!saveOptions.length} onChange={(e) => setUseSave(e.currentTarget.checked)} />
              <span class="font-semibold">Targets roll a save</span>
              {!saveOptions.length && <span class="text-sm text-ink-2">(not available in this game system)</span>}
            </label>
            {useSave && save && <>
              <div class="flex flex-wrap items-center gap-2">
                <span class="cap text-ink-2 w-20">Save</span>
                <Segmented label="Which save" value={save.key} onChange={(key) => setSave({ ...save, key })}
                  options={saveOptions.map((o) => ({ value: o.key, label: o.label.length > 4 && saveOptions.length > 4 ? o.key.toUpperCase() : o.label }))} />
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <label class="flex items-center gap-2"><span class="cap text-ink-2 w-20">DC</span>
                  <input class="inp !w-20 text-center num !text-xl" inputMode="numeric" placeholder="—" aria-label="DC" value={save.dc ?? ""}
                    onInput={(e) => { const v = e.currentTarget.value.replace(/\D/g, "").slice(0, 2); setSave({ ...save, dc: v === "" ? null : Number(v) }); }} />
                </label>
                <span class="cap text-ink-2 ml-2">On a save</span>
                <Segmented label="Damage on a successful save" value={save.onSave} onChange={(v) => setSave({ ...save, onSave: v })} options={system === "pf2e" || save.onSave === "basic" ? ON_SAVE_PF2E : ON_SAVE} />
              </div>
              {save.dc == null && <p class="text-sm text-ink-2">No DC: you'll see each total and mark Pass or Fail yourself.</p>}
              <label class="flex items-center gap-3 min-h-11 cursor-pointer">
                <input type="checkbox" class="w-5 h-5 accent-[var(--ox)]" checked={playerSaves} onChange={(e) => setPlayerSaves(e.currentTarget.checked)} />
                <span>Players roll their own saves <span class="text-sm text-ink-2">(asked in Foundry; you roll for monsters and anyone offline)</span></span>
              </label>
            </>}
            <div class="flex flex-wrap gap-2">
              {useSave && save ? <>
                <Btn tone={prep ? "slate" : "red"} size={prep ? "md" : "lg"} disabled={!!busy} onClick={() => start(true)}><Dices size={18} aria-hidden="true" />{prep ? "Roll all saves again" : "Roll saves"}</Btn>
                {!prep && <Btn disabled={!!busy} onClick={() => start(false)}>Skip the roll, set results by hand</Btn>}
              </> : !prep && <Btn tone="red" size="lg" disabled={!!busy} onClick={() => start(false)}>Show damage per target</Btn>}
            </div>
            {busy === "roll" && <p class="text-ink-2" role="status">Rolling…</p>}
          </div>
        </section>
      )}

      {err && <p class="text-bad font-semibold mb-3" role="alert">{err}</p>}

      {prep && !result && (
        <>
          <div class="leaf ruled mb-3" role="table" aria-label={`${kind} per target`}>
            {rows.map((r) => {
              const amt = rowAmount(r, total);
              const after = r.hp ? hpAfter(r.hp, amt, !!src.heal) : null;
              const immune = isImmune(r, total);
              const pass = passed(r.outcome), fail = r.outcome === "failure" || r.outcome === "critFailure";
              return (
                <div key={r.key} role="row" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 min-h-14">
                  <Img src={r.img} alt="" class="w-9 h-9 rounded object-cover shrink-0" />
                  <div class="flex-1 min-w-32" role="cell">
                    <div class="font-semibold truncate">{r.name}{r.pc ? "" : <span class="text-sm text-ink-3 font-normal"> · NPC</span>}</div>
                    <div class="text-sm text-ink-2 num">{r.hp ? <>HP {r.hp[0]}/{r.hp[1]}{r.hp[2] ? ` +${r.hp[2]}` : ""} <span class={after === 0 && !src.heal ? "text-bad font-semibold" : "text-ink"}>→ {after}{after === 0 && !src.heal ? ", down" : ""}</span></> : ""}</div>
                  </div>
                  {hasSave && (
                    <div class="flex items-center gap-2" role="cell">
                      {r.ask ? <span class="text-sm text-ink-2 max-w-40">Waiting for the player…</span>
                        : r.error ? <span class="text-sm text-bad max-w-40">{r.error}</span>
                        : r.save ? <span class="num text-2xl w-9 text-right" aria-label={`Save ${r.save.total}`}>{r.save.total}</span>
                        : <span class="text-sm text-ink-3 w-9 text-right">—</span>}
                      <button type="button" aria-pressed={pass} aria-label={`${r.name}: ${OUTCOME_LABEL[r.outcome] ?? "no result"}. Tap to change`}
                        onClick={() => decide(r)}
                        class={`press cap text-sm rounded-[3px] px-2 min-h-11 min-w-16 inline-flex items-center justify-center gap-1 border ${pass ? "bg-ok-fill text-white border-transparent" : fail ? "bg-bad-fill text-white border-transparent" : "border-rule-strong text-ink-2"}`}>
                        {pass ? <ShieldCheck size={15} aria-hidden="true" /> : fail ? <ShieldX size={15} aria-hidden="true" /> : null}
                        {OUTCOME_LABEL[r.outcome] ?? "Set"}
                      </button>
                      <button type="button" class="press min-h-11 min-w-11 px-2 text-ink-2 hover:text-ink rounded" aria-label={`Re-roll ${r.name}'s save`} disabled={!!busy} onClick={() => reroll(r)}>
                        <RotateCcw size={16} aria-hidden="true" class={busy === r.key ? "animate-spin motion-reduce:animate-none" : ""} />
                      </button>
                    </div>
                  )}
                  <div class="flex items-center gap-1.5" role="cell">
                    {!src.heal && <Segmented label={`${r.name}: half or double`} value={r.override == null ? r.multiplier : null} onChange={(m) => set(r.key, (x) => toggleMultiplier(x, m, onSave, hasSave))}
                      options={[{ value: 0.5, label: "½" }, { value: 2, label: "×2" }]} />}
                    <input class="inp !w-20 text-center num !text-2xl" inputMode="numeric" aria-label={`${r.name}: ${kind} to apply`} value={amt}
                      onInput={(e) => { const v = e.currentTarget.value.replace(/\D/g, "").slice(0, 4); set(r.key, { override: v === "" ? null : Number(v) }); }} />
                  </div>
                  {immune && <span class="w-full text-sm text-ink-2 pl-12">Immune or resists all of it: takes 0.</span>}
                  {r.override != null && <span class="w-full text-sm text-ink-2 pl-12">Typed amount: applied exactly, ignoring resistances.</span>}
                </div>
              );
            })}
          </div>
          <div class="flex flex-wrap items-center gap-2 border-t border-rule pt-3">
            <Btn tone={src.heal ? "emerald" : "red"} size="lg" disabled={!!busy || !rows.length || waitingOn > 0} onClick={apply}>
              <Check size={18} aria-hidden="true" />{src.heal ? "Heal" : "Apply"} all · <span class="num">{sumRows(rows, total)}</span> total
            </Btn>
            <span class="text-sm text-ink-2">{waitingOn ? `Waiting for ${waitingOn} ${waitingOn === 1 ? "player" : "players"} to roll. Tap Pass/Fail or re-roll to decide for them.` : src.heal ? "" : "Undo stays available after applying. It puts HP back, not concentration or death saves."}</span>
          </div>
        </>
      )}

      {result && (
        <section class="leaf mb-3" aria-label="Applied">
          <div class="bar">{result.undone ? "Undone" : "Applied"}</div>
          <div class="ruled">
            {result.undone && result.restored
              ? result.restored.map((a) => <div key={a.name} class="px-3 py-2 min-h-11 flex items-center num text-lg">{a.name}{a.hp ? `: back to ${a.hp[0]}/${a.hp[1]}` : ""}</div>)
              : result.applied.map((a) => <div key={a.key} class="px-3 py-2 min-h-11 flex items-center num text-lg">{resultLine(a)}</div>)}
            {result.skipped?.map((a) => <div key={a.key} class="px-3 py-2 text-ink-2">{a.name}: not found on this scene</div>)}
          </div>
          <div class="p-3 flex flex-wrap gap-2 border-t border-rule">
            {result.undoId && <Btn disabled={!!busy} onClick={() => undo(result.partly)}><Undo2 size={16} aria-hidden="true" />{result.partly ? "Undo anyway" : "Undo"}</Btn>}
            <Btn tone="red" onClick={close}>Done</Btn>
          </div>
        </section>
      )}
    </Drawer>
  );
}

/** Open the drawer. src: { parts?, total, heal?, who: {ids, uuids, names}, save?, label? }. */
export function openGroupDamage(src) {
  groupDamage.value = { src, openedAt: Date.now() };
}
