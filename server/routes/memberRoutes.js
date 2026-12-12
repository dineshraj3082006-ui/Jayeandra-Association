const express = require('express');
const { supabase } = require('../config/env');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  findProtectedFieldsAttempt,
  validateAndSanitizeMemberProfile,
} = require('../utils/profileValidation');

const router = express.Router();

// GET /api/members/me - Return authenticated member profile
router.get('/me', requireAuth, async (req, res) => {
  if (!req.auth.member) {
    return res.status(404).json({ error: 'Member profile not found for this account.' });
  }
  return res.json({ member: req.auth.member });
});

// PUT /api/members/me - Update ONLY authenticated member's own permitted profile columns
router.put('/me', requireAuth, async (req, res) => {
  try {
    if (!supabase) {
      return res.status(503).json({ error: 'Database configuration is missing on backend.' });
    }
    if (!req.auth.member) {
      return res.status(404).json({ error: 'Member profile not found for this account.' });
    }

    const forbiddenKeys = findProtectedFieldsAttempt(req.body);
    if (forbiddenKeys.length > 0) {
      return res.status(403).json({
        error: `Forbidden: Cannot modify administrator-controlled fields (${forbiddenKeys.join(', ')}).`,
      });
    }

    const { valid, errors, dbPayload } = validateAndSanitizeMemberProfile(req.body, {
      requireStatus: true,
    });
    if (!valid) {
      return res.status(400).json({ error: errors[0], errors });
    }

    const { data, error } = await supabase
      .from('members')
      .update({
        ...dbPayload,
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.auth.member.id)
      .select()
      .single();

    if (error) {
      return res.status(500).json({ error: error.message || 'Unable to update profile.' });
    }

    return res.json({ updated: true, member: data });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to update profile.' });
  }
});

// GET /api/members - Admin-only full member roster
router.get('/', requireAuth, requireAdmin, async (_req, res) => {
  try {
    if (!supabase) {
      return res.status(503).json({ error: 'Database configuration is missing on backend.' });
    }
    const { data, error } = await supabase
      .from('members')
      .select('*')
      .neq('role', 'admin')
      .order('member_id', { ascending: true });

    if (error) {
      return res.status(500).json({ error: error.message || 'Failed to load members.' });
    }
    return res.json({ members: data || [] });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to load members.' });
  }
});

// PATCH /api/members/:docId/status - Admin-only member activation/approval/deactivation
router.patch('/:docId/status', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!supabase) {
      return res.status(503).json({ error: 'Database configuration is missing on backend.' });
    }
    const { isActive } = req.body || {};
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'Boolean isActive flag is required.' });
    }

    const { data, error } = await supabase
      .from('members')
      .update({
        is_active: isActive,
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.docId)
      .select()
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Member record not found or could not be updated.' });
    }
    return res.json({ updated: true, member: data });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to update member status.' });
  }
});

module.exports = router;
