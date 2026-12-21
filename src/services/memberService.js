import { supabase } from '../supabase';
import { sanitizeProfileByStatus } from './profileSchema';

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
    dateOfBirth: row.date_of_birth || row.dateOfBirth || '',
    photoURL: row.photo_url || row.photoURL || '',
    batch: row.batch || '23-24',
    group: row.school_group || row.group || 'Computer Science',
    joiningDate: row.joining_date || row.joiningDate || '',
    isActive: row.is_active !== undefined ? row.is_active : true,
    role: row.role || 'member',
    notes: row.notes || '',
    currentStatus: row.current_status || '',
    institutionName: row.institution_name || '',
    degree: row.degree || '',
    department: row.department || '',
    currentYearOfStudy: row.current_year_of_study || '',
    expectedGraduationYear: row.expected_graduation_year || '',
    registerNumber: row.register_number || '',
    collegeLocation: row.college_location || '',
    companyName: row.company_name || '',
    jobTitle: row.job_title || '',
    industry: row.industry || '',
    workLocation: row.work_location || '',
    businessName: row.business_name || '',
    businessCategory: row.business_category || '',
    profession: row.profession || '',
    startupName: row.startup_name || '',
    specialization: row.specialization || '',
    skills: row.skills || '',
    preferredJobDomain: row.preferred_job_domain || '',
    currentOccupation: row.current_occupation || '',
    additionalDescription: row.additional_description || '',
    professionalWebsite: row.professional_website || '',
    createdAt: row.created_at,
  };
}

export function buildProfileDbColumns(data) {
  const clean = sanitizeProfileByStatus(data || {});
  const orNull = (v) => (v && String(v).trim() ? String(v).trim() : null);

  return {
    date_of_birth: orNull(clean.dateOfBirth),
    current_status: orNull(clean.currentStatus),
    institution_name: orNull(clean.institutionName),
    degree: orNull(clean.degree),
    department: orNull(clean.department),
    current_year_of_study: orNull(clean.currentYearOfStudy),
    expected_graduation_year: orNull(clean.expectedGraduationYear),
    register_number: orNull(clean.registerNumber),
    college_location: orNull(clean.collegeLocation),
    company_name: orNull(clean.companyName),
    job_title: orNull(clean.jobTitle),
    industry: orNull(clean.industry),
    work_location: orNull(clean.workLocation),
    business_name: orNull(clean.businessName),
    business_category: orNull(clean.businessCategory),
    profession: orNull(clean.profession),
    startup_name: orNull(clean.startupName),
    specialization: orNull(clean.specialization),
    skills: orNull(clean.skills),
    preferred_job_domain: orNull(clean.preferredJobDomain),
    current_occupation: orNull(clean.currentOccupation),
    additional_description: orNull(clean.additionalDescription),
    professional_website: orNull(clean.professionalWebsite),
  };
}

export async function safeMemberMutation(mode, payload, docId = null) {
  const currentPayload = { ...payload };
  for (let attempt = 0; attempt < 25; attempt++) {
    const query =
      mode === 'update'
        ? supabase.from(MEMBERS_TABLE).update(currentPayload).eq('id', docId).select().single()
        : supabase.from(MEMBERS_TABLE).insert([currentPayload]).select().single();

    const { data, error } = await query;
    if (!error) return data;

    const msg = error.message || '';
    const match =
      msg.match(/column ['"]?([a-zA-Z0-9_]+)['"]? (?:of ['"]?members['"]? )?(?:does not exist|could not be found)/i) ||
      msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);

    if (match && match[1] && Object.prototype.hasOwnProperty.call(currentPayload, match[1])) {
      delete currentPayload[match[1]];
      continue;
    }
    throw error;
  }
  throw new Error('Failed to save member profile after schema fallback.');
}

// ── Auto-generate clean unique Member ID ────────────────────────────────────
export async function generateMemberId() {
  try {
    const { data: rpcId, error: rpcErr } = await supabase.rpc('next_member_id');
    if (!rpcErr && rpcId) return rpcId;
  } catch {
    // Fallback to table scan when RPC is not yet deployed
  }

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
    role: 'member',
    notes: data.notes ? data.notes.trim() : '',
    ...buildProfileDbColumns(data),
  };

  const inserted = await safeMemberMutation('insert', payload);
  return { id: inserted.id, memberId, member: toAppMember(inserted) };
}

// ── Update a member (Admin management) ──────────────────────────────────────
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
  if (data.currentStatus !== undefined || data.dateOfBirth !== undefined) {
    Object.assign(payload, buildProfileDbColumns(data));
  }

  const updated = await safeMemberMutation('update', payload, docId);
  return toAppMember(updated);
}

// ── Member self-service profile update (never allows role/is_active/member_id) ─
export async function updateOwnMemberProfile(docId, data) {
  const payload = {
    updated_at: new Date().toISOString(),
    name: data.name.trim(),
    phone: data.phone ? data.phone.trim() : '',
    batch: data.batch || '23-24',
    school_group: data.group || 'Computer Science',
    notes: data.notes ? data.notes.trim() : '',
    ...buildProfileDbColumns(data),
  };

  const updated = await safeMemberMutation('update', payload, docId);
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
            .filter(m => m.role !== 'admin' && m.memberId !== 'ADMIN001');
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
            .filter(m => m.role !== 'admin' && m.memberId !== 'ADMIN001');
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
    const alumniOnly = data
      .map(toAppMember)
      .filter(m => m.role !== 'admin' && m.memberId !== 'ADMIN001');
  return alumniOnly;
}

// Strict non-PII directory row mapper (never exposes email, phone, DOB, register_number, or payment info)
export function toDirectoryMember(row) {
  if (!row) return null;
  return {
    id: row.id,
    docId: row.id,
    memberId: row.member_id || '',
    name: row.name || '',
    photoURL: row.photo_url || '',
    batch: row.batch || '23-24',
    group: row.school_group || row.group || 'Computer Science',
    joiningDate: row.joining_date || '',
    isActive: row.is_active !== undefined ? row.is_active : true,
    currentStatus: row.current_status || '',
    notes: row.notes || '',
  };
}

export async function getDirectoryMembers() {
  try {
    const { data, error } = await supabase.rpc('get_member_directory');
    if (!error && Array.isArray(data)) {
      return data
        .map(toDirectoryMember)
        .filter((m) => m && m.memberId !== 'ADMIN001');
    }
  } catch {
    // Fall back below if RPC is not deployed or restricted in an un-migrated environment
  }

  // Public backend endpoint fallback (returns strictly non-PII columns)
  try {
    const apiBase = (process.env.REACT_APP_API_BASE_URL || '').trim().replace(/\/+$/, '');
    const res = await fetch(`${apiBase}/api/members/directory`);
    if (res.ok) {
      const payload = await res.json().catch(() => null);
      if (Array.isArray(payload?.members)) {
        return payload.members
          .map(toDirectoryMember)
          .filter((m) => m && m.memberId !== 'ADMIN001');
      }
    }
  } catch {
    // Fall back to direct safe-column Supabase query below
  }

  // Fallback with explicit safe column list (no select('*'), no PII)
  let res = await supabase
    .from(MEMBERS_TABLE)
    .select('id, member_id, name, photo_url, batch, school_group, joining_date, is_active, current_status, notes')
    .eq('is_active', true)
    .neq('role', 'admin')
    .neq('member_id', 'ADMIN001')
    .order('member_id', { ascending: true });

  if (res.error && /current_status/i.test(res.error.message || '')) {
    res = await supabase
      .from(MEMBERS_TABLE)
      .select('id, member_id, name, photo_url, batch, school_group, joining_date, is_active, notes')
      .eq('is_active', true)
      .neq('role', 'admin')
      .neq('member_id', 'ADMIN001')
      .order('member_id', { ascending: true });
  }

  if (res.error || !res.data) {
    if (res.error && (String(res.error.code || '') === '42501' || /permission denied/i.test(res.error.message || ''))) {
      const permErr = new Error('Public directory access is not enabled yet in Supabase. Apply migration 20261220210000_public_directory_and_events_registration.sql.');
      permErr.code = 'PERMISSION_DENIED';
      throw permErr;
    }
    return [];
  }
  return res.data.map(toDirectoryMember);
}

export function subscribeToDirectoryMembers(callback) {
  let active = true;
  const load = () => {
    getDirectoryMembers()
      .then((rows) => {
        if (active) callback(rows, null);
      })
      .catch((err) => {
        if (active) callback([], err?.message || 'Unable to load alumni directory right now.');
      });
  };
  load();

  const channel = supabase
    .channel('members_directory_changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: MEMBERS_TABLE }, () => {
      load();
    })
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

export async function getPublicHomeSummary() {
  try {
    const { data, error } = await supabase.rpc('get_public_home_summary');
    if (!error && data && typeof data === 'object') {
      return {
        status: 'ok',
        activeMemberCount: Number(data.activeMemberCount || 0),
        currentMonthCollected: Number(data.currentMonthCollected || 0),
      };
    }
    const reason = error?.code || error?.message || 'rpc_unavailable';
    console.warn('[HomeSummary] Public summary RPC unavailable:', error?.code || 'not_deployed');
    return { status: 'unavailable', reason: String(reason) };
  } catch (err) {
    console.warn('[HomeSummary] Public summary request failed.');
    return { status: 'unavailable', reason: 'network_error' };
  }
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
