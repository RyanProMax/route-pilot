// One subscription remains visible; old and format-specific counters never overlap.
export function withClientUsage(rows, links) {
  const byID = new Map(rows.map(row => [row.id, row]));
  const children = new Set(links.map(link => link.member_id));
  const groups = new Map();
  for (const {parent_id, member_id, client, history_uplink, history_downlink, history_at} of links) {
    if (!groups.has(parent_id)) groups.set(parent_id, new Map());
    const counter = byID.get(member_id);
    groups.get(parent_id).set(client, history_at == null ? counter : {
      ...counter, at: Math.max(counter?.at ?? 0, history_at),
      uplink: (counter?.uplink ?? 0) + history_uplink,
      downlink: (counter?.downlink ?? 0) + history_downlink,
    });
  }
  return rows.filter(row => !children.has(row.id)).map(row => {
    const group = groups.get(row.id);
    if (!group) return row;
    const clientUsage = [
      ['shadowrocket', group.get('shadowrocket')],
      ['clash', group.get('clash')],
    ].map(([client, counter]) => ({
      client, at: counter?.at ?? null,
      uplink: counter?.uplink ?? null, downlink: counter?.downlink ?? null,
      gaps: counter?.gaps ?? 0,
    }));
    // Historical allocations already belong to the parent total. Do not add them twice.
    const observed = [row, ...links.filter(x => x.parent_id === row.id).map(x => byID.get(x.member_id))]
      .filter(x => x?.at != null);
    const counters = [row, ...group.values()].filter(Boolean);
    const total = key => observed.length ? observed.reduce((sum, x) => sum + (x[key] ?? 0), 0) : null;
    return {...row, clientUsage, at: observed.length ? Math.max(...observed.map(x => x.at)) : null,
      uplink: total('uplink'), downlink: total('downlink'), gaps: total('gaps'),
      online: counters.some(x => x.online === true) ? true : counters.some(x => x.online === false) ? false : null};
  });
}
export async function hasSplitUsage(db, id) {
  return !!(await db.prepare('SELECT 1 FROM credential_client_usage WHERE parent_id=?1 OR member_id=?1 LIMIT 1').bind(id).first());
}
