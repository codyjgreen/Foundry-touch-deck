// Who an "apply damage/healing" key hits. Pure (no store import) so node tests can exercise it.
//
// Order: the roll's own targets (dnd5e records them on the chat message) > the GM's current
// targets > the selected tokens. A roll's speaker (the attacker) is never picked by default when
// the roll has targets.

/**
 * @param {object} o
 * @param {{tokenId?: string|null, uuid?: string|null, name: string}[]} [o.rollTargets] targets stored on the roll
 * @param {{id: string, name: string}[]} [o.targets] the GM's current targets
 * @param {{tokenId: string, name: string}[]} [o.selected] the selected tokens
 * @param {string|null} [o.speakerTokenId] token that made the roll
 * @returns {{ ids: string[], uuids: string[], names: string[], to: "roll" | "targets" | "selected" | null, self: boolean }}
 */
export function pickRecipients({ rollTargets = [], targets = [], selected = [], speakerTokenId = null } = {}) {
  const rt = (rollTargets ?? []).filter((t) => t && (t.tokenId || t.uuid));
  if (rt.length) {
    return {
      ids: rt.filter((t) => t.tokenId).map((t) => t.tokenId),
      uuids: rt.filter((t) => !t.tokenId).map((t) => t.uuid),
      names: rt.map((t) => t.name),
      to: "roll",
      self: false,
    };
  }
  if (targets?.length) return { ids: targets.map((t) => t.id), uuids: [], names: targets.map((t) => t.name), to: "targets", self: false };
  if (selected?.length) {
    const ids = selected.map((t) => t.tokenId);
    return { ids, uuids: [], names: selected.map((t) => t.name), to: "selected", self: !!speakerTokenId && ids.length === 1 && ids[0] === speakerTokenId };
  }
  return { ids: [], uuids: [], names: [], to: null, self: false };
}

/** "Apply to Golem" / "Apply to targets: A, B" / "Apply to selected: Hans". */
export function recipientsLabel(who) {
  if (!who?.to) return "";
  const list = who.names.join(", ");
  if (who.to === "roll") return `Apply to ${list}`;
  if (who.to === "targets") return `Apply to targets: ${list}`;
  return `Apply to selected: ${list}${who.self ? " (who made this roll)" : ""}`;
}
