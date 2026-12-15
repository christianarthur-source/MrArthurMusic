// Checks the classroom server's PIN rules against an in-memory fake of the Supabase REST API.
// Run: node cloudflare/classroom.test.mjs   (no network, no real data)
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'classroom-test-'));
const out = join(dir, 'classroomCloud.mjs');
await build({ entryPoints: ['src/server/classroomCloud.ts'], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'warning' });
const { handleClassroom } = await import(pathToFileURL(out).href);
rmSync(dir, { recursive: true, force: true });

const T = {
  students: [
    { id: 'stu_a', first_name: 'Test A.', pin: '4321', class_id: 'c1', class_group: 'G', grade: '3' },
    { id: 'stu_b', first_name: 'Bea B.', pin: '9999', class_id: 'c1' },
  ],
  teachers: [
    { id: 'teach_1', name: 'Ms T', pin: 'tpin1', is_master_admin: false },
    { id: 'teach_master', name: 'Mr. Arthur', pin: '1138', school_name: 'Denti Elementary', is_master_admin: false },
  ],
  projects: [{ id: 'p_b', student_id: 'stu_b', title: 'Bea Song', updated_at: '1' }],
  classrooms: [{ id: 'c1', name: 'G', grade: '3', allow_self_register: false }],
  classroom_config: [],
};
const KEY = { classroom_config: 'key' };

globalThis.fetch = async (url, opt = {}) => {
  const u = new URL(url);
  const table = u.pathname.split('/').pop();
  const rows = T[table];
  const filters = [...u.searchParams].filter(([k]) => !['select', 'order'].includes(k));
  const match = (r) =>
    filters.every(([k, v]) => {
      const [op, ...rest] = v.split('.');
      const val = rest.join('.');
      if (op === 'eq') return String(r[k]) === val;
      if (op === 'ilike') return new RegExp('^' + val.replace(/\*/g, '.*') + '$', 'i').test(r[k]);
      throw new Error('unsupported filter ' + op);
    });
  const method = opt.method || 'GET';
  if (method === 'GET') return new Response(JSON.stringify(rows.filter(match)), { status: 200 });
  if (method === 'DELETE') {
    T[table] = rows.filter((r) => !match(r));
    return new Response(null, { status: 204 });
  }
  if (method === 'PATCH') {
    rows.filter(match).forEach((r) => Object.assign(r, JSON.parse(opt.body)));
    return new Response(null, { status: 204 });
  }
  const k = KEY[table] || 'id';
  const saved = JSON.parse(opt.body).map((n) => {
    const e = rows.find((r) => r[k] === n[k]);
    if (e) return Object.assign(e, n);
    rows.push({ created_at: 'now', ...n });
    return n;
  });
  return new Response(JSON.stringify(saved), { status: 201 });
};

const env = { SUPABASE_SECRET_KEY: 'sb_secret_test', MASTER_TEACHER_PIN: 'M4ster!' };
const call = async (payload, e = env) => {
  const res = await handleClassroom(new Request('https://x/api/classroom', { method: 'POST', body: JSON.stringify(payload) }), e);
  return [res.status, await res.json()];
};
let fails = 0;
const expect = (name, ok, got) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' -> ' + JSON.stringify(got).slice(0, 200)));
  if (!ok) fails++;
};
const mine = (id) => T.projects.filter((p) => p.student_id === id);
let r;

r = await call({ action: 'public_roster' });
expect('public roster lists no student names or PINs', r[0] === 200 && r[1].roster.length === 0 && !JSON.stringify(r[1]).includes('Test A') && !JSON.stringify(r[1]).includes('4321'), r);
r = await call({ action: 'student_login', firstName: 'test a', pin: '4321', classId: 'c1' });
expect('student login (name normalised)', r[0] === 200 && r[1].student.id === 'stu_a', r);
r = await call({ action: 'student_login', firstName: 'Test A', pin: '0000', classId: 'c1' });
expect('wrong student PIN refused', r[0] === 401, r);
r = await call({ action: 'student_login', firstName: 'Newbie', pin: '1234', classId: 'c1' });
expect('no class code: unknown name cannot make an account', r[0] === 401 && !T.students.some((x) => x.first_name.startsWith('Newbie')), r);
r = await call({ action: 'student_login', firstName: 'Test A', pin: '0000', classId: 'c1' });
const wrongPinMsg = r[1].error;
r = await call({ action: 'student_login', firstName: 'Nobody Here', pin: '0000', classId: 'c1' });
expect('unknown name and wrong PIN give the same answer', r[0] === 401 && r[1].error === wrongPinMsg, r);

// --- class join codes ---
T.classrooms.push({ id: 'c2', name: 'Open Class', grade: '4', allow_self_register: true });
T.students.push({ id: 'stu_e', first_name: 'Eli E.', pin: '5555', class_id: 'c2' });
r = await call({ action: 'teacher_join_code', mode: 'fill' });
expect('join codes need a teacher PIN', r[0] === 401, r);
r = await call({ action: 'teacher_join_code', mode: 'fill', teacherPin: 'tpin1' });
const codes = r[1].joinCodes || {};
expect('teacher fills in a code for every class', r[0] === 200 && /^[A-Z0-9]{6}$/.test(codes.c1) && /^[A-Z0-9]{6}$/.test(codes.c2) && codes.c1 !== codes.c2, r);
r = await call({ action: 'teacher_login', teacherPin: 'tpin1' });
expect('teacher portal shows the codes', r[1].joinCodes?.c2 === codes.c2, r[1].joinCodes);
r = await call({ action: 'join_code_check', code: 'ZZZZZZ' });
expect('a wrong code unlocks nothing', r[0] === 404 && !r[1].roster, r);
r = await call({ action: 'join_code_check', code: codes.c2.toLowerCase().replace(/(...)/, '$1-') });
expect('right code (any case, with a dash) shows only that class', r[0] === 200 && r[1].classroom.id === 'c2' && r[1].roster.length === 1 && r[1].roster[0].firstName === 'Eli E.' && !JSON.stringify(r[1]).includes('5555'), r);
r = await call({ action: 'student_login', firstName: 'Nora N', pin: '2468', joinCode: 'ZZZZZZ' });
expect('wrong code: no account', r[0] === 404 && !T.students.some((x) => x.first_name.startsWith('Nora')), r);
r = await call({ action: 'student_login', firstName: 'Nora N', pin: '12', joinCode: codes.c2 });
expect('new student PIN must be 4+ numbers', r[0] === 400, r);
r = await call({ action: 'student_login', firstName: 'Nora N', pin: '2468', joinCode: codes.c2, classId: 'c1' });
const nora = T.students.find((x) => x.first_name.startsWith('Nora'));
expect('with the code a new student joins the code\'s class', r[0] === 200 && nora && nora.class_id === 'c2', r);
r = await call({ action: 'student_login', firstName: 'Eli E', pin: '0000', joinCode: codes.c2 });
expect('a code cannot take over an existing name', r[0] === 401 && T.students.filter((x) => x.first_name.startsWith('Eli')).length === 1, r);
r = await call({ action: 'student_login', firstName: 'Eli E', pin: '5555' });
expect('existing students still sign in with no code', r[0] === 200 && r[1].student.id === 'stu_e', r);
r = await call({ action: 'student_login', firstName: 'Gus G', pin: '2468', joinCode: codes.c1 });
expect('class switch closed: code alone is not enough', r[0] === 403, r);
await call({ action: 'teacher_update_settings', teacherPin: 'tpin1', allowStudentSelfCreate: false });
r = await call({ action: 'student_login', firstName: 'Hal H', pin: '2468', joinCode: codes.c2 });
expect('the all-classes switch now really pauses every class', r[0] === 403, r);
await call({ action: 'teacher_update_settings', teacherPin: 'tpin1', allowStudentSelfCreate: true });
r = await call({ action: 'teacher_join_code', mode: 'new', classroomId: 'c2', teacherPin: 'tpin1' });
const newC2 = r[1].joinCodes.c2;
r = await call({ action: 'join_code_check', code: codes.c2 });
expect('a new code retires the old one', newC2 !== codes.c2 && r[0] === 404, r);
await call({ action: 'teacher_join_code', mode: 'off', classroomId: 'c2', teacherPin: 'tpin1' });
r = await call({ action: 'student_login', firstName: 'Ivy I', pin: '2468', joinCode: newC2 });
expect('code turned off: nobody new can join', r[0] === 404, r);
// teacher PIN guessing with a made-up teacher picked each time still gets paused, and a real
// PIN typed for the wrong teacher gets the same answer as a wrong PIN
r = await call({ action: 'teacher_login', teacherPin: 'tpin1', teacherId: 'teach_master' });
expect('another teacher\'s PIN looks like any wrong PIN', r[0] === 401 && r[1].error === 'Invalid Teacher PIN.', r);
T.students = T.students.filter((x) => !['c2'].includes(x.class_id));
T.classrooms = T.classrooms.filter((c) => c.id !== 'c2');
T.classroom_config = T.classroom_config.filter((c) => !['classJoinCodes', 'allowStudentSelfCreate'].includes(c.key));
r = await call({ action: 'student_projects', studentId: 'stu_b', pin: '' });
expect('songs need the PIN', r[0] === 401, r);
r = await call({ action: 'student_projects', studentId: 'stu_b', pin: '9999' });
expect('songs with the PIN', r[0] === 200 && r[1].projects.length === 1, r);
r = await call({ action: 'save_project', studentId: 'stu_a', pin: '', title: 'Hack' });
expect('save without PIN refused', r[0] === 401, r);
r = await call({ action: 'save_project', studentId: 'stu_a', pin: '4321', title: 'Mine', projectId: 'p_b' });
expect("can't overwrite another student's song", r[0] === 200 && r[1].project.id !== 'p_b' && T.projects.find((p) => p.id === 'p_b').student_id === 'stu_b', r);
r = await call({ action: 'save_project', studentId: 'stu_a', pin: '4321', title: 'mine' });
expect('same title updates the same song', mine('stu_a').length === 1, T.projects);
r = await call({ action: 'save_project', studentId: 'stu_a', pin: '4321', title: '%' });
expect('wildcard title is just a title', mine('stu_a').length === 2, T.projects);
// One tool must never write over another tool's song (staff autosave once replaced beats and DAW songs).
r = await call({ action: 'save_project', studentId: 'stu_a', pin: '4321', title: 'Groove', appType: 'beat-machine', projectData: { steps: 1 } });
const beatId = r[1].project.id;
r = await call({ action: 'save_project', studentId: 'stu_a', pin: '4321', title: 'Staff Tune', projectId: beatId, score: { tracks: [] } });
const beatRow = () => T.projects.find((p) => p.id === beatId);
expect(
  "staff save can't replace a beat (saved as a new song)",
  r[0] === 200 && r[1].project.id !== beatId && beatRow().app_type === 'beat-machine' && beatRow().project_data?.steps === 1 && beatRow().title === 'Groove',
  r,
);
r = await call({ action: 'save_project', studentId: 'stu_a', pin: '4321', title: 'Groove', score: { tracks: [] } });
expect('same title in another tool is a separate song', r[1].project.id !== beatId && beatRow().app_type === 'beat-machine', r);
r = await call({ action: 'save_project', studentId: 'stu_a', pin: '4321', title: 'Groove 2', projectId: beatId, appType: 'beat-machine', projectData: { steps: 2 } });
expect('same tool still updates its own song', r[1].project.id === beatId && beatRow().project_data?.steps === 2, r);
r = await call({ action: 'delete_project', projectId: 'p_b', studentId: 'stu_a', pin: '4321' });
expect("can't delete another student's song", T.projects.some((p) => p.id === 'p_b'), r);
r = await call({ action: 'student_projects', studentId: 'stu_b&id=neq.x', pin: '9999' });
expect('id injection harmless', r[0] === 401, r);

r = await call({ action: 'teacher_delete_student', studentId: 'stu_b' });
expect('teacher action needs a PIN', r[0] === 401 && T.students.length === 2, r);
for (const pin of ['1138', 'adminbaby']) {
  r = await call({ action: 'teacher_login', teacherPin: pin });
  expect(`old PIN ${pin} refused`, r[0] === 401, r);
}
r = await call({ action: 'teacher_login', teacherPin: 'tpin1' });
expect('teacher login (not master, no other PINs)', r[0] === 200 && !r[1].isMasterAdmin && r[1].teacherPin === 'tpin1' && r[1].teachers.every((t) => t.id === 'teach_1' || t.pin === ''), r);
r = await call({ action: 'teacher_save_teacher', teacherPin: 'tpin1', teacher: { name: 'X', pin: 'abcd' } });
expect("regular teacher can't add teachers", r[0] === 403, r);
r = await call({ action: 'teacher_login', teacherPin: 'M4ster!' });
const me = r[1].currentTeacher;
expect('master PIN signs in as Mr. Arthur', r[0] === 200 && r[1].isMasterAdmin && me.id === 'teach_master' && me.schoolName === 'Denti Elementary' && me.pin === 'M4ster!', r[1]);
expect("master account's stored PIN is never shown", r[1].teachers.find((t) => t.id === 'teach_master').pin === '' && r[1].teachers.find((t) => t.id === 'teach_1').pin === 'tpin1', r[1].teachers);
r = await call({ action: 'save_project', isTeacher: true, teacherPin: 'M4ster!', studentId: 'teach_master', title: 'Lesson 1' });
expect("master saves into Mr. Arthur's songs", r[0] === 200 && r[1].project.studentName === 'Mr. Arthur', r);
r = await call({ action: 'save_project', isTeacher: true, teacherPin: 'tpin1', studentId: 'teach_master', title: 'Sneaky' });
expect("other teachers can't save into Mr. Arthur's songs", r[0] === 403, r);
r = await call({ action: 'save_project', isTeacher: true, teacherPin: 'tpin1', studentId: 'teach_1', title: 'My lesson' });
expect('teacher saves into own list', r[0] === 200, r);
r = await call({ action: 'save_project', isTeacher: true, teacherPin: 'tpin1', studentId: 'stu_b', title: 'From teacher' });
expect("teacher saves into a student's list", r[0] === 200 && r[1].project.studentName === 'Bea B.', r);
r = await call({ action: 'teacher_save_teacher', teacherPin: 'M4ster!', teacher: { name: 'New T', pin: 'nt99' } });
expect('master adds a teacher', r[0] === 200 && r[1].teachers.length === 3, r);
r = await call({ action: 'teacher_delete_teacher', teacherPin: 'M4ster!', teacherId: 'teach_master' });
expect("master account can't be deleted", r[0] === 400, r);
r = await call({ action: 'teacher_save_student', teacherPin: 'tpin1', firstName: 'cara c', pin: '5555', classId: 'c1' });
expect('teacher adds a student', r[0] === 200 && T.students.some((s) => s.first_name === 'Cara C.'), T.students);
r = await call({ action: 'teacher_assign_project', teacherPin: 'tpin1', sourceProject: { title: 'Assign 1', appType: 'daw', projectData: { a: 1 } }, targetStudentIds: ['stu_a', 'stu_b', 'stu_fake'] });
expect('assign skips unknown students', r[0] === 200 && r[1].assignedCount === 2, r);

r = await call({ action: 'public_teachers' });
expect('teacher picker lists names, no PINs', r[0] === 200 && r[1].teachers.some((t) => t.id === 'teach_master' && t.name === 'Mr. Arthur') && r[1].teachers.some((t) => t.name === 'Ms T') && r[1].teachers.every((t) => !('pin' in t)), r);
r = await call({ action: 'teacher_login', teacherPin: 'tpin1', teacherId: 'teach_1' });
expect('picked teacher + own PIN signs in', r[0] === 200 && r[1].currentTeacher.name === 'Ms T', r);
r = await call({ action: 'teacher_login', teacherPin: 'tpin1', teacherId: 'teach_master' });
expect("another teacher's PIN is refused for Mr. Arthur", r[0] === 401, r);
r = await call({ action: 'teacher_login', teacherPin: 'M4ster!', teacherId: 'teach_1' });
expect('master PIN is refused for another teacher', r[0] === 401, r);
r = await call({ action: 'teacher_login', teacherPin: 'M4ster!', teacherId: 'teach_master' });
expect('master PIN signs in as Mr. Arthur when picked', r[0] === 200 && r[1].currentTeacher.id === 'teach_master', r);
r = await call({ action: 'teacher_set_my_classes', teacherPin: 'tpin1', classIds: ['c1', 'c1', 'c9'] });
expect('teacher saves My Classes', r[0] === 200 && r[1].myClassIds.join() === 'c1,c9', r);
r = await call({ action: 'teacher_set_my_classes', teacherPin: 'M4ster!', classIds: ['c2'] });
r = await call({ action: 'teacher_login', teacherPin: 'tpin1' });
expect('My Classes are per teacher', r[1].myClassIds.join() === 'c1,c9', r[1].myClassIds);
r = await call({ action: 'teacher_login', teacherPin: 'M4ster!' });
expect("Mr. Arthur's My Classes", r[1].myClassIds.join() === 'c2', r[1].myClassIds);
r = await call({ action: 'teacher_set_my_classes', classIds: ['c1'] });
expect('My Classes needs a PIN', r[0] === 401, r);

await call({ action: 'staff_wars_submit_score', name: 'Test A.', score: 50, level: 1 });
r = await call({ action: 'staff_wars_leaderboard', level: 1 });
expect('Staff Wars leaderboard (guest, no sign-in)', r[1].leaderboard[0].score === 50, r);
r = await call({ action: 'staff_wars_submit_score', studentId: 'stu_a', name: 'Test A.', score: 900, level: 1 });
expect('Staff Wars score under a student id needs the PIN', r[0] === 401, r);
r = await call({ action: 'staff_wars_submit_score', studentId: 'stu_a', pin: '0000', name: 'Test A.', score: 900, level: 1 });
expect('Staff Wars rejects a wrong PIN', r[0] === 401, r);
await call({ action: 'staff_wars_submit_score', studentId: 'stu_a', pin: '4321', name: 'Test A.', score: 900, level: 1 });
r = await call({ action: 'staff_wars_leaderboard', level: 1 });
expect('Staff Wars upgrades guest entry and updates score', r[1].leaderboard.length === 1 && r[1].leaderboard[0].score === 900 && r[1].leaderboard[0].studentId === 'stu_a', r);
r = await call({ action: 'staff_wars_submit_score', studentId: 'stu_a', pin: '4321', name: 'Hacker', score: 950, level: 1 });
r = await call({ action: 'staff_wars_leaderboard', level: 1 });
expect('Staff Wars uses the real student name, not the one sent', r[1].leaderboard[0].name === 'Test A.', r);
r = await call({ action: 'staff_wars_submit_score', name: 'Test A.', score: 2000, level: 2 });
r = await call({ action: 'staff_wars_leaderboard', level: 1 });
expect("A guest can't change a student's entry", r[1].leaderboard.find((e) => e.studentId === 'stu_a')?.score === 950, r);
r = await call({ action: 'staff_wars_submit_score', name: 'Speedy', score: 9_000_000, level: 3 });
expect('Staff Wars rejects an impossible score for the level', r[0] === 400, r);
T.classroom_config.push({ key: 'staff_wars_leaderboard_level_6', value: [{ id: 'sw_cam', name: 'Cameron K.', score: 34400, level: 6 }] });
await call({ action: 'staff_wars_submit_score', studentId: 'stu_a', pin: '4321', name: 'Test A.', score: 4200, level: 7, clef: 'treble' });
r = await call({ action: 'staff_wars_leaderboard', level: 1 });
expect('Staff Wars merges all levels into unified Top Pilots board', r[1].leaderboard[0]?.name === 'Cameron K.' && r[1].leaderboard[0]?.score === 34400 && r[1].leaderboard.find((e) => e.studentId === 'stu_a')?.score === 4200, r);
await call({ action: 'staff_wars_submit_score', studentId: 'stu_a', pin: '4321', name: 'Test A.', score: 1850, level: 3, clef: 'bass' });
r = await call({ action: 'staff_wars_leaderboard', level: 1, clef: 'bass' });
expect('Staff Wars keeps separate Bass Clef leaderboard while preserving higher Main Board score', r[1].leaderboard.length === 1 && r[1].leaderboard[0].score === 1850 && r[1].leaderboard[0].clef === 'bass', r);
r = await call({ action: 'staff_wars_leaderboard', level: 1 });
expect('Staff Wars Main Board retains highest overall score (4200)', r[1].leaderboard.find((e) => e.studentId === 'stu_a')?.score === 4200, r);

r = await call({ action: 'rhythm_rockstars_submit_score', studentId: 'stu_a', name: 'Test A.', pointsEarned: 250, level: 3 });
expect('Rhythm Rockstars posting needs the PIN', r[0] === 401, r);
r = await call({ action: 'rhythm_rockstars_submit_score', name: 'Guest', pointsEarned: 250, level: 3 });
expect('Rhythm Rockstars posting needs a student', r[0] === 401, r);
r = await call({ action: 'rhythm_rockstars_submit_score', studentId: 'stu_a', pin: '4321', name: 'Test A.', pointsEarned: 0, totalScore: 5_000_000, quizzesCompleted: 999, streak: 6, highestStreak: 999, levelProgress: { 5: { stars: 3, highAccuracy: 100 } }, badges: ['made_up'] });
expect('Rhythm Rockstars ignores totals and progress reported by the browser', r[0] === 200 && r[1].student.totalScore === 0 && r[1].student.quizzesCompleted === 0 && r[1].student.highestStreak === 0 && !r[1].student.levelProgress['5'] && !r[1].student.badges.includes('made_up'), r);
r = await call({ action: 'rhythm_rockstars_submit_score', studentId: 'stu_a', pin: '4321', name: 'Test A.', pointsEarned: 250, streak: 8, level: 4, stars: 2, accuracy: 88, newBadges: ['streak_5', 'made_up'] });
expect('Rhythm Rockstars adds earned points', r[0] === 200 && r[1].student.totalScore === 250 && r[1].student.highestStreak === 8 && r[1].student.highestLevel === 4 && r[1].student.badges.includes('streak_5') && !r[1].student.badges.includes('made_up'), r);
r = await call({ action: 'rhythm_rockstars_submit_score', studentId: 'stu_a', pin: '4321', name: 'Test A.', pointsEarned: 100000, streak: 1, level: 1, stars: 0, accuracy: 100 });
expect('Rhythm Rockstars trims points to one round (level 1 answer: 300)', r[0] === 200 && r[1].student.totalScore === 550, r);
r = await call({ action: 'rhythm_rockstars_submit_score', studentId: 'stu_b', pin: '9999', name: 'Bea B.', pointsEarned: 100, streak: 1, level: 1, stars: 0, accuracy: 100 });
r = await call({ action: 'rhythm_rockstars_leaderboard', studentId: 'stu_a' });
expect('Rhythm Rockstars leaderboard is public and ranked', r[0] === 200 && r[1].leaderboard[0].id === 'stu_a' && r[1].leaderboard[0].totalScore === 550 && r[1].student.totalScore === 550, r);

r = await call({ action: 'teacher_leaderboard_remove', game: 'rhythm_rockstars', studentId: 'stu_a' });
expect('Removing a leaderboard entry needs a teacher PIN', r[0] === 401, r);
r = await call({ action: 'teacher_leaderboard_remove', teacherPin: 'tpin1', game: 'rhythm_rockstars', studentId: 'stu_a' });
expect('Teacher removes a Rhythm Rockstars entry', r[0] === 200 && r[1].removed === 1, r);
r = await call({ action: 'rhythm_rockstars_leaderboard' });
expect('Removed entry is gone, others stay', r[1].leaderboard.length === 1 && r[1].leaderboard[0].id === 'stu_b', r);
r = await call({ action: 'teacher_leaderboard_remove', teacherPin: 'tpin1', game: 'staff_wars', studentId: 'stu_a' });
expect('Teacher removes a student from every Staff Wars board', r[0] === 200 && r[1].removed >= 3, r);
r = await call({ action: 'staff_wars_leaderboard', level: 1 });
const r2 = await call({ action: 'staff_wars_leaderboard', level: 1, clef: 'bass' });
expect('Staff Wars entry gone from main and clef boards', !r[1].leaderboard.some((e) => e.studentId === 'stu_a') && r2[1].leaderboard.length === 0, [r, r2]);
r = await call({ action: 'teacher_leaderboard_remove', teacherPin: 'tpin1', game: 'staff_wars', name: 'test a' });
r = await call({ action: 'staff_wars_leaderboard', level: 1 });
expect('Teacher removes a guest entry by name', !r[1].leaderboard.some((e) => !e.studentId && e.name === 'Test A.') && r[1].leaderboard.some((e) => e.name === 'Cameron K.'), r);

// ---- PIN pause: 10 wrong guesses, then about a minute; per student / teacher, never permanent ----
const realNow = Date.now;
let clock = 0;
Date.now = () => realNow() + clock;
const callFrom = async (payload, ip) => {
  const res = await handleClassroom(
    new Request('https://x/api/classroom', { method: 'POST', body: JSON.stringify(payload), headers: ip ? { 'cf-connecting-ip': ip } : {} }),
    env,
  );
  return [res.status, await res.json(), res];
};
T.students.push({ id: 'stu_c', first_name: 'Cy C.', pin: '2468', class_id: 'c1' });
T.students.push({ id: 'stu_d', first_name: 'Dee D.', pin: '1357', class_id: 'c1' });
const wrongC = () => call({ action: 'student_login', firstName: 'Cy C', pin: '0000', classId: 'c1' });
for (let i = 0; i < 9; i++) await wrongC();
r = await call({ action: 'student_login', firstName: 'Cy C', pin: '2468', classId: 'c1' });
expect('9 wrong tries then the right PIN still signs in', r[0] === 200 && r[1].student.id === 'stu_c', r);
for (let i = 0; i < 9; i++) await wrongC();
r = await call({ action: 'student_login', firstName: 'Cy C', pin: '2468', classId: 'c1' });
expect('a correct sign-in resets the count (9 more wrong tries are still fine)', r[0] === 200, r);
let last;
for (let i = 0; i < 10; i++) last = await wrongC();
expect('the 10th wrong guess is still an ordinary "incorrect PIN"', last[0] === 401, last);
r = await wrongC();
expect('11th try is paused with a friendly message', r[0] === 429 && /wait a minute/i.test(r[1].error) && /ask your teacher/i.test(r[1].error) && r[1].retryAfterSeconds > 0 && r[1].retryAfterSeconds <= 60, r);
r = await callFrom({ action: 'student_login', firstName: 'Cy C', pin: '2468', classId: 'c1' });
expect('while paused the response carries Retry-After', r[0] === 429 && Number(r[2].headers.get('retry-after')) > 0, r);
r = await call({ action: 'student_projects', studentId: 'stu_c', pin: '2468' });
expect('a paused student cannot be probed through other student actions either', r[0] === 429, r);
r = await call({ action: 'student_login', firstName: 'Dee D', pin: '1357', classId: 'c1' });
expect("another student's sign-in is never affected by Cy's failures", r[0] === 200 && r[1].student.id === 'stu_d', r);
r = await call({ action: 'student_login', firstName: 'test a', pin: '4321', classId: 'c1' });
expect('and neither is the original test student', r[0] === 200, r);
r = await wrongC();
expect('more tries during the pause do not extend it', r[0] === 429 && r[1].retryAfterSeconds <= 60, r);
clock += 61_000;
r = await call({ action: 'student_login', firstName: 'Cy C', pin: '2468', classId: 'c1' });
expect('the pause ends by itself after about a minute', r[0] === 200 && r[1].student.id === 'stu_c', r);
expect('stored PIN is untouched by all of this', T.students.find((x) => x.id === 'stu_c').pin === '2468', T.students);
for (let i = 0; i < 12; i++) await call({ action: 'student_projects', studentId: 'stu_d', pin: 'nope' });
r = await call({ action: 'student_projects', studentId: 'stu_d', pin: '1357' });
expect('wrong PINs on saved-song requests are paused too', r[0] === 429, r);
clock += 61_000;
r = await call({ action: 'student_projects', studentId: 'stu_d', pin: '1357' });
expect('...and recover', r[0] === 200, r);

// Teachers: a picked name is throttled on its own; the master account too
const wrongT1 = () => call({ action: 'teacher_login', teacherPin: 'bad-pin', teacherId: 'teach_1' });
for (let i = 0; i < 10; i++) await wrongT1();
r = await call({ action: 'teacher_login', teacherPin: 'tpin1', teacherId: 'teach_1' });
expect('teacher picked name is paused after 10 wrong PINs', r[0] === 429 && /wait a minute/i.test(r[1].error), r);
r = await call({ action: 'teacher_login', teacherPin: 'M4ster!', teacherId: 'teach_master' });
expect("another teacher's sign-in is unaffected", r[0] === 200 && r[1].isMasterAdmin, r);
r = await call({ action: 'teacher_login', teacherPin: 'tpin1' });
expect('a PIN-only request (no picked name) is not blocked by the pause on a name', r[0] === 200, r);
clock += 61_000;
r = await call({ action: 'teacher_login', teacherPin: 'tpin1', teacherId: 'teach_1' });
expect('teacher pause ends after about a minute and teacher PIN still works', r[0] === 200 && r[1].currentTeacher.name === 'Ms T' && r[1].cloud === true, r);
// a real PIN typed for the wrong name counts against that name
for (let i = 0; i < 10; i++) await call({ action: 'teacher_login', teacherPin: 'tpin1', teacherId: 'teach_master' });
r = await call({ action: 'teacher_login', teacherPin: 'M4ster!', teacherId: 'teach_master' });
expect("another teacher's PIN typed under Mr. Arthur's name counts as a wrong guess", r[0] === 429, r);
clock += 61_000;
// guesses with no picked name: limited per network address, more generously
for (let i = 0; i < 30; i++) await callFrom({ action: 'teacher_login', teacherPin: 'nope' + i }, '203.0.113.7');
r = await callFrom({ action: 'teacher_login', teacherPin: 'tpin1' }, '203.0.113.7');
expect('30 PIN-only wrong guesses from one address pause that address', r[0] === 429, r);
r = await callFrom({ action: 'teacher_login', teacherPin: 'tpin1' }, '198.51.100.2');
expect('...but not a different address', r[0] === 200, r);
r = await callFrom({ action: 'teacher_save_student', teacherPin: 'tpin1', firstName: 'Eli E', pin: '777', classId: 'c1' }, '203.0.113.7');
expect('teacher actions from the paused address wait too', r[0] === 429, r);
clock += 61_000;
r = await callFrom({ action: 'teacher_login', teacherPin: 'tpin1' }, '203.0.113.7');
expect('and recover', r[0] === 200, r);
r = await call({ action: 'teacher_update_settings', teacherPin: 'tpin1', allowStudentSelfCreate: true });
expect('settings response says it is the cloud server (optional field)', r[0] === 200 && r[1].ok === true && r[1].cloud === true, r);
Date.now = realNow;

r = await call({ action: 'public_roster' }, {});
expect('no secret key -> 503', r[0] === 503, r);
r = await call({ action: 'nope' });
expect('unknown action -> 400', r[0] === 400, r);

// A made-up teacher picked for every guess no longer dodges the pause (counted per address too).
let teacherPaused = false;
for (let i = 0; i < 40 && !teacherPaused; i++) {
  const g = await callFrom({ action: 'teacher_login', teacherPin: 'g' + i, teacherId: 'fake_' + i }, '203.0.113.9');
  teacherPaused = g[0] === 429;
}
expect('teacher PIN guessing with made-up teachers gets paused', teacherPaused, null);
// Many students' PINs guessed from one address get paused too.
let studentPaused = false;
for (let i = 0; i < 200 && !studentPaused; i++) {
  const g = await callFrom({ action: 'student_projects', studentId: 'stu_x' + (i % 30), pin: String(1000 + i) }, '203.0.113.10');
  studentPaused = g[0] === 429;
}
expect('guessing many students\' PINs from one address gets paused', studentPaused, null);
r = await callFrom({ action: 'student_login', firstName: 'test a', pin: '4321', classId: 'c1' }, '203.0.113.11');
expect('a different address is not affected', r[0] === 200, r);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
