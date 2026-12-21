import {normalizeRecord, reconcile, recordKey} from './account-sync.mjs';

// Explicit owner-scoped adapter. UI must keep the local snapshot and base durable
// until a successful reconciliation has been applied; failed writes are retryable.
export function createAccountSync(client, owner) {
  if (!owner) throw Error('Account required.');
  async function checkOwner() {
    const {data,error} = await client.auth.getUser();
    if (error || data?.user?.id !== owner || data.user.is_anonymous)
      throw Error('Sign in to the correct account to sync.');
  }
  async function snapshot() {
    await checkOwner();
    // Keyset traversal avoids the backend's default 1,000-row response cap.
    // Use tuple order via the six fixed kinds, then record_id within each kind.
    const rows=[];
    for (const kind of ['trip','fuel','budget','expense','profile','provider']) {
      let cursor=null;
      for (;;) {
        let q=client.from('driver_records').select('*').eq('user_id',owner).eq('kind',kind)
          .order('record_id').limit(100);
        if(cursor!==null) q=q.gt('record_id',cursor);
        const {data,error}=await q;
        if(error || !Array.isArray(data)) throw Error('Could not download account records.');
        for(const row of data) rows.push(normalizeRecord(row,owner));
        if(data.length<100) break;
        const next=data.at(-1).record_id;
        if(next===cursor) throw Error('Account records could not be paginated.');
        cursor=next;
      }
    }
    await checkOwner();
    return rows;
  }
  async function plan(base,local) {
    return reconcile({owner,base,local,remote:await snapshot()});
  }
  async function write(change) {
    await checkOwner();
    const {data,error}=await client.rpc('write_driver_record',{...change,p_owner_id:owner});
    if(error) throw Error('Account changes could not be saved. Keep the local copy and retry.');
    if(!data?.length) return {conflict:true};
    const row=normalizeRecord(data[0],owner);
    if(recordKey(row.kind,row.record_id)!==recordKey(change.p_kind,change.p_record_id))
      throw Error('Unexpected saved record.');
    return {row};
  }
  return {snapshot,plan,write};
}
