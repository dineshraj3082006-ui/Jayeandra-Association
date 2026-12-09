import { supabase } from '../supabase';

const MEMBERS_TABLE = 'members';

// Convert database row (snake_case) to app model (camelCase)
export function toAppMember(row) {
  if (!row) return null;
  return {
    id: row.id,
    docId: row.id,
    uid: row.user_id,
    memberId: row.member_id || row.memberId || '',
    name: row.name || '',
    email: row.email || '',
    phone: row.phone || '',
    photoURL: row.photo_url || row.photoURL || '',
    batch: row.batch || '23-24',
    group: row.school_group || row.group || 'Computer Science',
    joiningDate: row.joining_date || row.joiningDate || '',
    isActive: row.is_active !== undefined ? row.is_active : true,
    role: row.role || 'member',
    notes: row.notes || '',
    createdAt: row.created_at,
  };
}

// ── Auto-generate clean unique Member ID ────────────────────────────────────
export async function generateMemberId() {
  try {
    const [{ data: memberRows }, { data: paymentRows }] = await Promise.all([
      supabase.from(MEMBERS_TABLE).select('member_id'),
      supabase.from('payments').select('member_id'),
    ]);

    const usedIds = new Set();
    let maxSeq = 0;

    for (const row of [...(memberRows || []), ...(paymentRows || [])]) {
      const id = row?.member_id;
      if (!id) continue;
      usedIds.add(id);
      const match = /^ALM(\d+)$/i.exec(id);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n < 1000 && n > maxSeq) maxSeq = n;
      }
    }

    let next = maxSeq + 1;
    while (usedIds.has(`ALM${String(next).padStart(3, '0')}`)) {
      next++;
    }
    return `ALM${String(next).padStart(3, '0')}`;
  } catch {
    const random = Math.floor(100 + Math.random() * 900);
    return `ALM${random}`;
  }
}

// ── Add a new member ─────────────────────────────────────────────────────────
export async function addMember(data, userId = null) {
  const memberId = data.memberId || (await generateMemberId());
  const payload = {
    user_id: userId,
    member_id: memberId,
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    phone: data.phone ? data.phone.trim() : '',
    photo_url: data.photoURL || '',
    batch: data.batch || '23-24',
    school_group: data.group || 'Computer Science',
    joining_date: data.joiningDate || new Date().toISOString().split('T')[0],
    is_active: data.isActive !== undefined ? data.isActive : true,
    role: data.role || 'member',
    notes: data.notes ? data.notes.trim() : '',
  };

  const { data: inserted, error } = await supabase
    .from(MEMBERS_TABLE)
    .insert([payload])
    .select()
    .single();

  if (error) throw error;
  return { id: inserted.id, memberId, member: toAppMember(inserted) };
}

// ── Update a member ──────────────────────────────────────────────────────────
export async function updateMember(docId, data) {
  const payload = {
    updated_at: new Date().toISOString(),
  };
  if (data.name !== undefined) payload.name = data.name.trim();
  if (data.email !== undefined) payload.email = data.email.trim().toLowerCase();
  if (data.phone !== undefined) payload.phone = data.phone.trim();
  if (data.batch !== undefined) payload.batch = data.batch;
  if (data.group !== undefined) payload.school_group = data.group;
  if (data.joiningDate !== undefined) payload.joining_date = data.joiningDate;
  if (data.notes !== undefined) payload.notes = data.notes.trim();
  if (data.photoURL !== undefined) payload.photo_url = data.photoURL;
  if (data.isActive !== undefined) payload.is_active = data.isActive;

  const { data: updated, error } = await supabase
    .from(MEMBERS_TABLE)
    .update(payload)
    .eq('id', docId)
    .select()
    .single();

  if (error) throw error;
  return toAppMember(updated);
}

// ── Deactivate (soft delete) ─────────────────────────────────────────────────
export async function deactivateMember(docId) {
  const { data, error } = await supabase
    .from(MEMBERS_TABLE)
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', docId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Member record could not be deactivated (permission denied or missing).');
  }
}

// ── Reactivate ───────────────────────────────────────────────────────────────
export async function reactivateMember(docId) {
  const { data, error } = await supabase
    .from(MEMBERS_TABLE)
    .update({ is_active: true, updated_at: new Date().toISOString() })
    .eq('id', docId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Member record could not be reactivated (permission denied or missing).');
  }
}

// ── Hard delete ──────────────────────────────────────────────────────────────
export async function deleteMember(docId) {
  const { data, error } = await supabase
    .from(MEMBERS_TABLE)
    .delete()
    .eq('id', docId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Member could not be deleted from database (blocked by permissions or already removed).');
  }
  return { deletedId: docId };
}

// ── Get single member ────────────────────────────────────────────────────────
export async function getMember(docId) {
  const { data, error } = await supabase
    .from(MEMBERS_TABLE)
    .select('*')
    .eq('id', docId)
    .maybeSingle();
  if (error || !data) return null;
  return toAppMember(data);
}

// ── Real-time listener for all members ──────────────────────────────────────
export function subscribeToMembers(callback) {
  const fetchAll = () => {
    supabase
      .from(MEMBERS_TABLE)
      .select('*')
      .neq('role', 'admin')
      .neq('member_id', 'ADMIN001')
      .order('member_id', { ascending: true })
      .then(({ data, error }) => {
        if (!error && data) {
          const alumniOnly = data
            .map(toAppMember)
            .filter(m => m.role !== 'admin' && m.memberId !== 'ADMIN001' && m.email !== 'jayeandraassociation@gmail.com');
          callback(alumniOnly);
        }
      });
  };

  fetchAll();

  // Real-time updates
  const channel = supabase
    .channel('members_changes_all')
    .on('postgres_changes', { event: '*', schema: 'public', table: MEMBERS_TABLE }, () => {
      fetchAll();
    })
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── Real-time listener for active members only ───────────────────────────────
export function subscribeToActiveMembers(callback) {
  const fetchActive = () => {
    supabase
      .from(MEMBERS_TABLE)
      .select('*')
      .eq('is_active', true)
      .neq('role', 'admin')
      .neq('member_id', 'ADMIN001')
      .order('member_id', { ascending: true })
      .then(({ data, error }) => {
        if (!error && data) {
          const alumniOnly = data
            .map(toAppMember)
            .filter(m => m.role !== 'admin' && m.memberId !== 'ADMIN001' && m.email !== 'jayeandraassociation@gmail.com');
          callback(alumniOnly);
        }
      });
  };

  fetchActive();

  const channel = supabase
    .channel('members_changes_active')
    .on('postgres_changes', { event: '*', schema: 'public', table: MEMBERS_TABLE }, () => {
      fetchActive();
    })
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── One-time fetch (for reports) ─────────────────────────────────────────────
export async function getAllMembers() {
  const { data, error } = await supabase
    .from(MEMBERS_TABLE)
    .select('*')
    .neq('role', 'admin')
    .neq('member_id', 'ADMIN001')
    .order('member_id', { ascending: true });
  if (error || !data) return [];
  return data
    .map(toAppMember)
    .filter(m => m.role !== 'admin' && m.memberId !== 'ADMIN001' && m.email !== 'jayeandraassociation@gmail.com');
}

// ── Get member by Supabase Auth UID ─────────────────────────────────────────
export async function getMemberByUid(uid) {
  const { data, error } = await supabase
    .from(MEMBERS_TABLE)
    .select('*')
    .eq('user_id', uid)
    .maybeSingle();
  if (error || !data) return null;
  return toAppMember(data);
}

// ── Link existing member profile to an Auth UID ─────────────────────────────
export async function linkMemberUid(docId, uid) {
  const { error } = await supabase
    .from(MEMBERS_TABLE)
    .update({ user_id: uid, updated_at: new Date().toISOString() })
    .eq('id', docId);
  if (error) throw error;
}
