// ── Supabase client (loaded from CDN in each HTML page) ───────
// Wraps all database operations with clean async functions.

// Who gets notified when a learner completes a course + its quiz.
const ADMIN_NOTIFY_EMAIL = 'tanya.awasthi@honorvet.com';

let _sb = null;

function sb() {
  if (!_sb) {
    if (typeof supabase === 'undefined') throw new Error('Supabase SDK not loaded');
    _sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON);
  }
  return _sb;
}

// ── Auth ──────────────────────────────────────────────────────
const Auth = {
  async signIn(email, password) {
    const { data, error } = await sb().auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },
  async signUp(email, password, meta) {
    const { data, error } = await sb().auth.signUp({ email, password, options: { data: meta } });
    if (error) throw error;
    return data;
  },
  async signOut() {
    await sb().auth.signOut();
  },
  async getSession() {
    const { data } = await sb().auth.getSession();
    return data.session;
  },
  onAuthChange(cb) {
    return sb().auth.onAuthStateChange(cb);
  },
  async sendPasswordReset(email) {
    const redirectTo = new URL('change-password.html', window.location.href).toString();
    const { error } = await sb().auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  },
  async updatePassword(newPassword) {
    const { error } = await sb().auth.updateUser({ password: newPassword });
    if (error) throw error;
  },
};

// ── Users ─────────────────────────────────────────────────────
const Users = {
  async getCurrent() {
    const session = await Auth.getSession();
    if (!session) return null;
    const { data, error } = await sb()
      .from('users')
      .select('*')
      .eq('id', session.user.id)
      .single();
    if (error) return null;
    return data;
  },
  async getAll() {
    const { data, error } = await sb()
      .from('users')
      .select('*, enrollments!enrollments_user_id_fkey(count)')
      .order('name');
    if (error) throw error;
    return data;
  },
  async upsert(id, fields) {
    const { data, error } = await sb()
      .from('users')
      .upsert({ id, ...fields }, { onConflict: 'id' })
      .select()
      .single();
    if (error) throw error;
    return data;
  },
  // For editing an existing user — a plain UPDATE, unlike upsert() which
  // needs every NOT NULL column (like email) in the payload since it can
  // also insert a fresh row.
  async update(id, fields) {
    const { data, error } = await sb()
      .from('users')
      .update(fields)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },
  async clearMustChangePassword(id) {
    const { error } = await sb().from('users').update({ must_change_password: false }).eq('id', id);
    if (error) throw error;
  },
  async importBulk(rows) {
    // rows: [{email, name, role, department}]
    // Creates auth users + user records
    const results = { success: 0, failed: [] };
    for (const row of rows) {
      try {
        const tempPassword = Math.random().toString(36).slice(2) + 'Aa1!';
        const { data: authData, error: authErr } = await sb().auth.admin
          ? await sb().auth.admin.createUser({ email: row.email, password: tempPassword, email_confirm: true })
          : { data: null, error: new Error('Admin API requires service role key') };
        if (authErr) throw authErr;
        await Users.upsert(authData.user.id, {
          email: row.email, name: row.name,
          role: row.role || 'employee',
          department: row.department || null,
        });
        results.success++;
      } catch (e) {
        results.failed.push({ email: row.email, error: e.message });
      }
    }
    return results;
  },
};

// ── Courses ───────────────────────────────────────────────────
const Courses = {
  _cache: null,

  async getAll() {
    if (this._cache) return this._cache;
    const { data, error } = await sb()
      .from('courses')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) throw error;
    this._cache = data || [];
    return this._cache;
  },

  async getById(id) {
    const all = await this.getAll();
    return all.find(c => c.id === id) || null;
  },

  async upsert(course) {
    const { data, error } = await sb()
      .from('courses')
      .upsert(course, { onConflict: 'id' })
      .select()
      .single();
    if (error) throw error;
    this._cache = null;
    return data;
  },

  async remove(id) {
    const { error } = await sb()
      .from('courses')
      .delete()
      .eq('id', id);
    if (error) throw error;
    this._cache = null;
  },

  invalidate() { this._cache = null; },
};

// ── Enrollments ───────────────────────────────────────────────
const Enrollments = {
  async getMine(userId) {
    const { data, error } = await sb()
      .from('enrollments')
      .select('*')
      .eq('user_id', userId);
    if (error) throw error;
    return data || [];
  },

  async getForCourse(courseId) {
    const { data, error } = await sb()
      .from('enrollments')
      .select('*, users!enrollments_user_id_fkey(name, email, role, department)')
      .eq('course_id', courseId);
    if (error) throw error;
    return data || [];
  },

  async getAll() {
    const { data, error } = await sb()
      .from('enrollments')
      .select('*, users!enrollments_user_id_fkey(name, email, role, department)');
    if (error) throw error;
    return data || [];
  },

  // A learner enrolling themselves (catalog "Enrol", or opening a course page directly).
  // An existing enrolment is returned untouched, so its status and source are never reset.
  async enroll(userId, courseId, source = 'self') {
    const { data: existing } = await sb().from('enrollments').select('*').eq('user_id', userId).eq('course_id', courseId).maybeSingle();
    if (existing) return existing;
    const row = { user_id: userId, course_id: courseId, status: 'not_started', enrollment_source: source };
    let { data, error } = await sb().from('enrollments').insert(row).select().single();
    if (error && /enrollment_source/.test(error.message)) {   // supabase-enrollment-source.sql not run yet
      ({ data, error } = await sb().from('enrollments').insert({ user_id: userId, course_id: courseId, status: 'not_started' }).select().single());
    }
    if (error) throw error;
    return data;
  },

  async updateProgress(userId, courseId, status, progress = 100) {
    const updates = { status, progress };
    if (status === 'completed') updates.completed_at = new Date().toISOString();
    const { data, error } = await sb().from('enrollments').update(updates).eq('user_id', userId).eq('course_id', courseId).select().single();
    if (error) throw error;
    if (status === 'completed') {
      try {
        const course = await Courses.getById(courseId);
        const title  = course?.title || courseId;
        await Notifications.create(userId, 'course_completed',
          `Course completed: ${title}`,
          `You successfully completed "${title}". Great work!`,
          { course_id: courseId, course_title: title });
        await Certificates.issue(userId, courseId);
        await Notifications.create(userId, 'certificate_issued',
          'Certificate earned!',
          `Your certificate for "${title}" is ready to download.`,
          { course_id: courseId, course_title: title });

        // Let the admin know a learner passed the quiz and finished a course.
        const { data: learner } = await sb().from('users').select('name, email').eq('id', userId).maybeSingle();
        const { data: admin }   = await sb().from('users').select('id').ilike('email', ADMIN_NOTIFY_EMAIL).maybeSingle();
        const learnerLabel = learner?.name || learner?.email || 'A learner';
        if (admin) {
          await Notifications.create(admin.id, 'learner_completed_course',
            `${learnerLabel} completed: ${title}`,
            `${learnerLabel} passed the quiz and completed "${title}".`,
            { course_id: courseId, course_title: title, learner_name: learner?.name, learner_email: learner?.email });
        }
      } catch(e) { console.warn('Certificate/notification error:', e.message); }
    }
    return data;
  },

  async unassign(userId, courseId) {
    // .select() so we can tell a real delete apart from a silent no-op —
    // a missing RLS delete policy lets this "succeed" with zero rows affected.
    const { data, error } = await sb().from('enrollments').delete().eq('user_id', userId).eq('course_id', courseId).select();
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Nothing was removed — this account may be missing the enrollments delete permission (run supabase-unassign.sql).');
    }
  },

  async bulkAssign(courseId, userIds, assignedBy = null, dueDate = null) {
    // Split into new vs already-enrolled: an upsert would blindly reset
    // status/progress back to 'not_started' for anyone who already
    // completed this course, so existing rows only get assigned_by updated.
    const { data: existing, error: existingErr } = await sb().from('enrollments').select('user_id').eq('course_id', courseId).in('user_id', userIds);
    if (existingErr) throw existingErr;
    const existingIds = new Set((existing || []).map(e => e.user_id));
    const newIds = userIds.filter(uid => !existingIds.has(uid));

    if (newIds.length) {
      const rows = newIds.map(uid => ({ user_id: uid, course_id: courseId, status: 'not_started', assigned_by: assignedBy, enrollment_source: 'assigned', due_date: dueDate || null }));
      let { error } = await sb().from('enrollments').insert(rows);
      if (error && /enrollment_source|due_date/.test(error.message)) {   // a newer SQL file has not been run yet
        if (dueDate && /due_date/.test(error.message)) throw new Error('Run supabase-due-dates.sql in the Supabase SQL Editor to use due dates.');
        ({ error } = await sb().from('enrollments').insert(rows.map(({ enrollment_source, due_date, ...r }) => r)));
      }
      if (error) throw error;
    }
    if (existingIds.size) {
      const { error } = await sb().from('enrollments').update({ assigned_by: assignedBy }).eq('course_id', courseId).in('user_id', Array.from(existingIds));
      if (error) throw error;
      if (dueDate) {   // a new due date applies to anyone who hasn't finished
        const { error: dErr } = await sb().from('enrollments').update({ due_date: dueDate }).eq('course_id', courseId).in('user_id', Array.from(existingIds)).neq('status', 'completed');
        if (dErr) throw dErr;
      }
    }
    if (newIds.length) {
      try {
        const course = await Courses.getById(courseId);
        await Notifications.bulkCreate(newIds, 'course_assigned',
          `New course assigned: ${course?.title || courseId}`,
          `You have been enrolled in "${course?.title || courseId}"${dueDate ? `, due ${new Date(dueDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}. Log in to start learning.`,
          { course_id: courseId, course_title: course?.title || courseId });
      } catch(e) { console.warn('Notification error:', e.message); }
    }
  },
};

// ── Notifications ─────────────────────────────────────────────
const Notifications = {
  async getUnread(userId) {
    const { data } = await sb().from('notifications').select('*').eq('user_id', userId).eq('read', false).order('created_at', { ascending: false }).limit(20);
    return data || [];
  },
  async getAll(userId) {
    const { data } = await sb().from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50);
    return data || [];
  },
  async markAllRead(userId) {
    await sb().from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false);
  },
  async create(userId, type, title, body, data = {}) {
    await sb().from('notifications').insert({ user_id: userId, type, title, body, data });
  },
  async bulkCreate(userIds, type, title, body, data = {}) {
    if (!userIds.length) return;
    await sb().from('notifications').insert(userIds.map(uid => ({ user_id: uid, type, title, body, data })));
  },
};

// ── Certificates ───────────────────────────────────────────────
const Certificates = {
  async issue(userId, courseId) {
    const { data, error } = await sb().from('certificates').upsert({ user_id: userId, course_id: courseId }, { onConflict: 'user_id,course_id' }).select().single();
    if (error) throw error;
    return data;
  },
  async getMine(userId) {
    const { data, error } = await sb().from('certificates').select('*, courses(title, icon)').eq('user_id', userId).order('issued_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },
  async getAll() {
    const { data, error } = await sb().from('certificates').select('*, users(name, email), courses(title)').order('issued_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },
};

// ── Quiz (one assessment per course) ────────────────────────────
const Quiz = {
  async getQuestions(courseId) {
    const { data, error } = await sb().from('quiz_questions').select('*').eq('course_id', courseId).order('position');
    if (error) throw error;
    return data || [];
  },
  async upsertQuestion(question) {
    const { data, error } = await sb().from('quiz_questions').upsert(question, { onConflict: 'id' }).select().single();
    if (error) throw error;
    return data;
  },
  async deleteQuestion(id) {
    const { error } = await sb().from('quiz_questions').delete().eq('id', id);
    if (error) throw error;
  },
  async getSettings(courseId) {
    // select('*') so quizzes keep working even before the timer column exists
    const { data, error } = await sb().from('courses').select('*').eq('id', courseId).single();
    if (error) throw error;
    return data;
  },
  async updateSettings(courseId, { quiz_passing_score, quiz_max_attempts, quiz_minutes_per_question }) {
    const { error } = await sb().from('courses').update({ quiz_passing_score, quiz_max_attempts, quiz_minutes_per_question }).eq('id', courseId);
    if (error) throw error;
  },
  async getAttempts(userId, courseId) {
    const { data, error } = await sb().from('quiz_attempts').select('*').eq('user_id', userId).eq('course_id', courseId).order('attempt_number');
    if (error) throw error;
    return data || [];
  },
  async recordAttempt(userId, courseId, attemptNumber, score, passed, answers) {
    const { data, error } = await sb().from('quiz_attempts').insert({
      id: 'attempt-' + Date.now(),
      user_id: userId, course_id: courseId,
      attempt_number: attemptNumber, score, passed, answers,
    }).select().single();
    if (error) throw error;
    return data;
  },
  // Admin/hr/manager only (per RLS) — every attempt by every user, for reporting.
  async getAllAttempts() {
    const { data, error } = await sb().from('quiz_attempts').select('*').order('attempt_number');
    if (error) throw error;
    return data || [];
  },
  // Wipes a learner's attempts for a course so they get a fresh set. If the
  // course was already completed it goes back to in-progress, otherwise the
  // quiz would stay hidden. Returns how many attempts were deleted.
  async resetAttempts(userId, courseId) {
    const { data, error } = await sb().from('quiz_attempts').delete().eq('user_id', userId).eq('course_id', courseId).select();
    if (error) throw error;
    const deleted = (data || []).length;
    if (deleted) {
      const { error: enrErr } = await sb().from('enrollments')
        .update({ status: 'in_progress', progress: 10, completed_at: null })
        .eq('user_id', userId).eq('course_id', courseId).eq('status', 'completed');
      if (enrErr) throw enrErr;
    }
    return deleted;
  },
  // Every question across every course, for cross-referencing an attempt's
  // raw `answers` against `correct_answers` in reporting.
  async getAllQuestions() {
    const { data, error } = await sb().from('quiz_questions').select('*').order('position');
    if (error) throw error;
    return data || [];
  },
};

// ── Training Needs Identification (manager observation form) ─────
const TNI = {
  async submit(row) {
    const { data, error } = await sb().from('tni_submissions').insert({ id: 'tni-' + Date.now(), ...row }).select().single();
    if (error) throw error;
    return data;
  },
  async getAll() {   // RLS: managers get their own, admin/hr get everyone's
    const { data, error } = await sb().from('tni_submissions').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },
  async remove(id) {
    const { error } = await sb().from('tni_submissions').delete().eq('id', id);
    if (error) throw error;
  },
};

// ── Microlearning videos ("Get a coffee and sit with us") ────────
// Everyone can read; admin/hr manage. A video is a pasted link or an uploaded
// file kept in the public "microlearning" storage bucket.
const MicroVideos = {
  BUCKET: 'microlearning',
  async getAll() {
    const { data, error } = await sb().from('micro_videos').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },
  async save(video) {
    if (video.id) {
      const { id, ...fields } = video;
      const { data, error } = await sb().from('micro_videos').update(fields).eq('id', id).select().single();
      if (error) throw error;
      return data;
    }
    const { data, error } = await sb().from('micro_videos').insert({ id: 'mv-' + Date.now(), ...video }).select().single();
    if (error) throw error;
    return data;
  },
  async upload(file) {
    const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_');
    const path = `${Date.now()}-${safe}`;
    const { error } = await sb().storage.from(this.BUCKET).upload(path, file, { contentType: file.type || 'video/mp4', upsert: false });
    if (error) throw error;
    const { data } = sb().storage.from(this.BUCKET).getPublicUrl(path);
    return { path, url: data.publicUrl };
  },
  async removeFile(path) {
    if (!path) return;
    await sb().storage.from(this.BUCKET).remove([path]);
  },
  async remove(video) {
    const { error } = await sb().from('micro_videos').delete().eq('id', video.id);
    if (error) throw error;
    await this.removeFile(video.storage_path);
  },
  // ── Watch tracking ──
  async startView(videoId, userId) {
    const id = `mvv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const { error } = await sb().from('micro_video_views').insert({ id, video_id: videoId, user_id: userId });
    if (error) throw error;
    return id;
  },
  async saveView(id, seconds) {
    const { error } = await sb().from('micro_video_views')
      .update({ watched_seconds: Math.max(0, Math.round(seconds)), updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
  },
  async finishView(id) {   // the learner pressed "I've finished watching"
    const { error } = await sb().from('micro_video_views').update({ finished_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
  },
  async getViews() {   // admin/hr: everyone's views (RLS limits others to their own)
    const { data, error } = await sb().from('micro_video_views').select('*');
    if (error) throw error;
    return data || [];
  },
  // ── Assignments ──
  async getAssignments() {   // admin/hr: everyone's (RLS limits others to their own)
    const { data, error } = await sb().from('micro_video_assignments').select('*');
    if (error) throw error;
    return data || [];
  },
  // Assigns every video to every user. Pairs that already exist are left untouched.
  async assign(videoIds, userIds, dueDate, assignedBy) {
    const stamp = Date.now();
    const rows = [];
    videoIds.forEach((vid, vi) => userIds.forEach((uid, ui) => rows.push({
      id: `mva-${stamp}-${vi}-${ui}`, video_id: vid, user_id: uid, assigned_by: assignedBy, due_date: dueDate || null,
    })));
    const { error } = await sb().from('micro_video_assignments').upsert(rows, { onConflict: 'video_id,user_id', ignoreDuplicates: true });
    if (error) throw error;
  },
  async setDueDate(id, dueDate) {
    const { error } = await sb().from('micro_video_assignments').update({ due_date: dueDate || null }).eq('id', id);
    if (error) throw error;
  },
  async unassign(id) {
    const { data, error } = await sb().from('micro_video_assignments').delete().eq('id', id).select();
    if (error) throw error;
    if (!data || !data.length) throw new Error('Nothing was removed. Run supabase-microlearning-assign.sql first.');
  },
};

// ── Live Quiz (one-on-one trainer-led sessions, admin/hr only) ──
// A quiz (live_quizzes) is created once and then assigned to employees; each
// assignment is a live_quiz_sessions row that becomes a scored result.
const LiveQuiz = {
  async getQuizzes() {
    const { data, error } = await sb().from('live_quizzes').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },
  async saveQuiz(quiz) {
    if (quiz.id) {
      const { id, ...fields } = quiz;
      const { data, error } = await sb().from('live_quizzes').update(fields).eq('id', id).select().single();
      if (error) throw error;
      return data;
    }
    const { data, error } = await sb().from('live_quizzes').insert({ id: 'lqz-' + Date.now(), ...quiz }).select().single();
    if (error) throw error;
    return data;
  },
  async removeQuiz(id) {
    const { data, error } = await sb().from('live_quizzes').delete().eq('id', id).select();
    if (error) throw error;
    return (data || []).length;
  },
  async getAll() {
    const { data, error } = await sb().from('live_quiz_sessions').select('*').order('conducted_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },
  async getMine() {   // own sessions, summary only (see supabase-my-quizzes.sql)
    const { data, error } = await sb().rpc('my_quiz_sessions');
    if (error) throw error;
    return data || [];
  },
  async start(id) {
    const { data, error } = await sb().rpc('start_my_quiz', { p_id: id });
    if (error) throw error;
    return data;
  },
  async submit(id, answers) {
    const { data, error } = await sb().rpc('submit_my_quiz', { p_id: id, p_answers: answers });
    if (error) throw error;
    return data;
  },
  async assign(quiz, userIds) {
    const stamp = Date.now();
    const rows = userIds.map((uid, i) => ({
      id: `lq-${stamp}-${i}`, quiz_id: quiz.id, user_id: uid, title: quiz.title,
      passing_score: quiz.passing_score, status: 'assigned', assigned_at: new Date().toISOString(),
    }));
    const { data, error } = await sb().from('live_quiz_sessions').insert(rows).select();
    if (error) throw error;
    await Notifications.bulkCreate(userIds, 'quiz_assigned', `1:1 quiz assigned: ${quiz.title}`,
      'Open My 1:1 Sessions to take it.');
    return data || [];
  },
  async complete(id, fields) {
    const { data, error } = await sb().from('live_quiz_sessions')
      .update({ ...fields, status: 'completed', conducted_at: new Date().toISOString() }).eq('id', id).select().single();
    if (error) throw error;
    await Notifications.create(data.user_id, 'quiz_result', `1:1 result: ${data.title}`,
      `You scored ${data.score}% (${data.passed ? 'passed' : 'not passed'}). See My 1:1 Sessions.`);
    return data;
  },
  async remove(id) {
    const { data, error } = await sb().from('live_quiz_sessions').delete().eq('id', id).select();
    if (error) throw error;
    return (data || []).length;
  },
};

// ── Path Quiz (one capstone assessment per learning path) ───────
const PathQuiz = {
  async getQuestions(pathId) {
    const { data, error } = await sb().from('path_quiz_questions').select('*').eq('path_id', pathId).order('position');
    if (error) throw error;
    return data || [];
  },
  async upsertQuestion(question) {
    const { data, error } = await sb().from('path_quiz_questions').upsert(question, { onConflict: 'id' }).select().single();
    if (error) throw error;
    return data;
  },
  async deleteQuestion(id) {
    const { error } = await sb().from('path_quiz_questions').delete().eq('id', id);
    if (error) throw error;
  },
  async getSettings(pathId) {
    const { data, error } = await sb().from('learning_paths').select('quiz_passing_score, quiz_max_attempts').eq('id', pathId).single();
    if (error) throw error;
    return data;
  },
  async updateSettings(pathId, { quiz_passing_score, quiz_max_attempts }) {
    const { error } = await sb().from('learning_paths').update({ quiz_passing_score, quiz_max_attempts }).eq('id', pathId);
    if (error) throw error;
  },
  async getAttempts(userId, pathId) {
    const { data, error } = await sb().from('path_quiz_attempts').select('*').eq('user_id', userId).eq('path_id', pathId).order('attempt_number');
    if (error) throw error;
    return data || [];
  },
  async recordAttempt(userId, pathId, attemptNumber, score, passed, answers) {
    const { data, error } = await sb().from('path_quiz_attempts').insert({
      id: 'pattempt-' + Date.now(),
      user_id: userId, path_id: pathId,
      attempt_number: attemptNumber, score, passed, answers,
    }).select().single();
    if (error) throw error;
    return data;
  },
};

// ── Learning Paths ─────────────────────────────────────────────
const LearningPaths = {
  async getAll() {
    const { data, error } = await sb().from('learning_paths').select('*, learning_path_courses(course_id, position)').order('created_at');
    if (error) throw error;
    return data || [];
  },
  async getMine(userId) {
    const { data, error } = await sb().from('path_enrollments').select('*, learning_paths(*, learning_path_courses(course_id, position))').eq('user_id', userId);
    if (error) throw error;
    return (data || []).map(pe => ({
      ...pe.learning_paths,
      assigned_at: pe.assigned_at,
      path_status: pe.status,
      path_completed_at: pe.completed_at,
    }));
  },
  async completePath(userId, pathId) {
    const { data, error } = await sb().from('path_enrollments')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('user_id', userId).eq('path_id', pathId)
      .select().single();
    if (error) throw error;
    try {
      const paths = await LearningPaths.getAll();
      const title = paths.find(p => p.id === pathId)?.title || pathId;
      await Notifications.create(userId, 'path_completed',
        `Learning path completed: ${title}`,
        `You successfully completed the "${title}" learning path. Great work!`,
        { path_id: pathId });
    } catch (e) { console.warn('Notification error:', e.message); }
    return data;
  },
  async upsert(path) {
    const { data, error } = await sb().from('learning_paths').upsert(path, { onConflict: 'id' }).select().single();
    if (error) throw error;
    return data;
  },
  async remove(id) {
    const { error } = await sb().from('learning_paths').delete().eq('id', id);
    if (error) throw error;
  },
  async setCourses(pathId, courseIds) {
    await sb().from('learning_path_courses').delete().eq('path_id', pathId);
    if (!courseIds.length) return;
    const { error } = await sb().from('learning_path_courses').insert(courseIds.map((id, i) => ({ path_id: pathId, course_id: id, position: i })));
    if (error) throw error;
  },
  async getAllEnrollments() {   // admin/hr/manager: every path assignment
    const { data, error } = await sb().from('path_enrollments').select('*');
    if (error) throw error;
    return data || [];
  },
  async assign(pathId, userIds, assignedBy = null) {
    if (!userIds.length) return;
    const prow = uid => ({ user_id: uid, path_id: pathId, assigned_by: assignedBy });
    let { error } = await sb().from('path_enrollments').upsert(userIds.map(prow), { onConflict: 'user_id,path_id' });
    if (error && /assigned_by/.test(error.message)) {   // supabase-enrollment-source.sql not run yet
      ({ error } = await sb().from('path_enrollments').upsert(userIds.map(uid => ({ user_id: uid, path_id: pathId })), { onConflict: 'user_id,path_id' }));
    }
    if (error) throw error;
    // Enroll users in the path's courses, and notify. Anyone already enrolled in a course keeps their
    // progress and their original assigned-by / source: only missing enrolments are created.
    const paths = await LearningPaths.getAll();
    const path = paths.find(p => p.id === pathId);
    if (path?.learning_path_courses?.length) {
      for (const pc of path.learning_path_courses) {
        const { data: have } = await sb().from('enrollments').select('user_id').eq('course_id', pc.course_id).in('user_id', userIds);
        const haveIds = new Set((have || []).map(r => r.user_id));
        const rows = userIds.filter(uid => !haveIds.has(uid)).map(uid => ({ user_id: uid, course_id: pc.course_id, status: 'not_started', assigned_by: assignedBy, enrollment_source: 'path' }));
        if (!rows.length) continue;
        let { error: e2 } = await sb().from('enrollments').insert(rows);
        if (e2 && /enrollment_source/.test(e2.message)) {
          ({ error: e2 } = await sb().from('enrollments').insert(rows.map(({ enrollment_source, ...r }) => r)));
        }
        if (e2) throw e2;
      }
    }
    await Notifications.bulkCreate(userIds, 'path_assigned', 'Learning path assigned',
      `You have been enrolled in the learning path: "${path?.title || pathId}"`, { path_id: pathId });
  },
};

// ── Reports ───────────────────────────────────────────────────
const Reports = {
  async getOverview() {
    const [enrollments, users, courses] = await Promise.all([
      Enrollments.getAll(),
      Users.getAll(),
      Courses.getAll(),
    ]);
    const completed  = enrollments.filter(e => e.status === 'completed').length;
    const inProgress = enrollments.filter(e => e.status === 'in_progress').length;
    const mandatory  = courses.filter(c => c.is_mandatory);
    const mandatoryEnrollments = enrollments.filter(e => mandatory.some(m => m.id === e.course_id));
    const complianceRate = mandatoryEnrollments.length
      ? Math.round(mandatoryEnrollments.filter(e => e.status === 'completed').length / mandatoryEnrollments.length * 100)
      : 100;
    return { totalUsers: users.length, totalCourses: courses.length, completed, inProgress, complianceRate };
  },

  async getCompletionByUser() {
    const [enrollments, courses] = await Promise.all([Enrollments.getAll(), Courses.getAll()]);
    const byUser = {};
    for (const e of enrollments) {
      const uid = e.user_id;
      if (!byUser[uid]) byUser[uid] = { user: e.users, total: 0, completed: 0 };
      byUser[uid].total++;
      if (e.status === 'completed') byUser[uid].completed++;
    }
    return Object.values(byUser).map(u => ({
      ...u,
      percent: u.total ? Math.round(u.completed / u.total * 100) : 0,
    })).sort((a, b) => b.percent - a.percent);
  },
};
