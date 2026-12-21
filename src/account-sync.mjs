// Three-way record reconciliation. No network or device storage side effects.
const kinds = new Set(['trip','fuel','budget','expense','profile','provider']);
const canonical = value => value === null || typeof value !== 'object' ? JSON.stringify(value)
  : Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']'
  : '{' + Object.keys(value).sort().map(k => JSON.stringify(k)+':'+canonical(value[k])).join(',') + '}';
const equal = (a,b) => canonical(a) === canonical(b);
export const recordKey = (kind,id) => JSON.stringify([kind,id]);
export function normalizeRecord(row, owner) {
  if (!row || !kinds.has(row.kind) || typeof row.record_id !== 'string' ||
      !row.record_id.length || row.record_id.length > 128 ||
      (['profile','provider'].includes(row.kind) && row.record_id !== 'settings') ||
      (owner && row.user_id !== owner) || typeof row.deleted !== 'boolean' ||
      !Number.isSafeInteger(row.revision) || row.revision < 1 ||
      (row.deleted ? row.payload !== null : row.kind === 'provider'
        ? typeof row.payload !== 'string' : !row.payload || typeof row.payload !== 'object' || Array.isArray(row.payload)))
    throw Error('Unexpected account record.');
  return row;
}
const value = row => !row || row.deleted ? null : row.payload;
export function reconcile({owner, base, local, remote}) {
  if (!owner) throw Error('Account required.');
  const index = rows => {
    const result = new Map();
    for (const r of rows) {
      const row = normalizeRecord(r,owner);
      const key = recordKey(row.kind,row.record_id);
      if (result.has(key)) throw Error('Duplicate account record.');
      result.set(key,row);
    }
    return result;
  };
  const b = index(base), r = index(remote);
  const writes = [], downloads = [], conflicts = [];
  for (const key of new Set([...b.keys(),...local.keys(),...r.keys()])) {
    const [kind,id] = JSON.parse(key);
    if (!kinds.has(kind) || typeof id !== 'string' || !id.length || id.length > 128)
      throw Error('Unexpected local record key.');
    const before = b.get(key), server = r.get(key);
    if (before && (!server || server.revision < before.revision)) throw Error('Account snapshot incomplete or stale.');
    const old = value(before), mine = local.get(key) ?? null, theirs = value(server);
    if (equal(mine,theirs)) continue;
    if (equal(mine,old)) downloads.push({key,payload:theirs});
    else if (equal(theirs,old) && (!server?.deleted || before?.deleted)) {
      writes.push({p_kind:kind,p_record_id:id,p_payload:mine,p_deleted:mine===null,p_expected_revision:server?.revision ?? 0});
    } else conflicts.push({key,local:mine,remote:theirs,revision:server?.revision ?? 0});
  }
  return {writes,downloads,conflicts};
}
// Only send account data, not device-specific document links.
export function accountTrip(trip) {
  const {rateconId, ...data} = trip;
  return data;
}
