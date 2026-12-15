import { Score } from '../types/music';
import { containsProfanity } from './profanityFilter';

export const STANDARD_GRADES = [
  '1st Grade',
  '2nd Grade',
  '3rd Grade',
  '4th Grade',
  '5th Grade',
  '6th Grade',
  '7th Grade',
  '8th Grade',
  'High School',
] as const;

export type StandardGrade = (typeof STANDARD_GRADES)[number];

export interface ClassroomRecord {
  id: string;
  name: string;
  grade: string;
  schoolName?: string;
  teacherId?: string;
  teacherName?: string;
  allowSelfRegister?: boolean;
  createdAt?: string;
}

export interface TeacherRecord {
  id: string;
  name: string;
  pin: string;
  schoolName?: string;
  gradeRange?: string;
  isMasterAdmin?: boolean;
  createdAt?: string;
}

export interface PublicStudentInfo {
  id: string;
  firstName: string;
  classGroup?: string;
  classId?: string;
  grade?: string;
}

export interface StudentSession {
  id: string;
  firstName: string;
  pin: string;
  classGroup?: string;
  classId?: string;
  grade?: string;
  schoolName?: string;
}

export interface StudentRecord {
  id: string;
  firstName: string;
  pin: string;
  classGroup?: string;
  classId?: string;
  grade?: string;
  schoolName?: string;
  createdAt?: string;
}

export type MusicLabAppType = 'staff-composer' | 'beat-machine' | 'rhythm-rockstars' | 'daw';

export interface SavedProjectRecord {
  id: string;
  studentId: string;
  studentName: string;
  title: string;
  updatedAt: string;
  createdAt?: string;
  score?: Score;
  appType?: MusicLabAppType;
  projectData?: any;
  isAssignment?: boolean;
  assignmentInstructions?: string;
  assignmentSourceTitle?: string;
  assignedByTeacher?: string;
}

export interface TeacherPortalData {
  students: StudentRecord[];
  projects: SavedProjectRecord[];
  allowStudentSelfCreate: boolean;
  teacherPin: string;
  classrooms?: ClassroomRecord[];
  teachers?: TeacherRecord[];
  isMasterAdmin?: boolean;
  currentTeacher?: TeacherRecord;
  /** Classes this teacher marked as theirs ("My Classes"). */
  myClassIds: string[];
  /** Each class's join code ({ classId: code }); a class without one takes no new students. */
  joinCodes?: Record<string, string>;
  /** True when the real class server answered (it cannot change the admin PIN or restore backups). */
  cloud?: boolean;
}

/** A teacher's name for the sign-in picker (no PIN). */
export interface PublicTeacher {
  id: string;
  name: string;
}

interface ClassroomDbShape {
  teacherPin: string;
  allowStudentSelfCreate: boolean;
  myClasses?: Record<string, string[]>;
  teachers?: TeacherRecord[];
  classrooms?: ClassroomRecord[];
  students: StudentRecord[];
  projects: SavedProjectRecord[];
}

const LOCAL_DB_KEY = 'staff_composer_classroom_db_v1';
const STUDENT_SESSION_KEY = 'staff_composer_student_session_v1';

export { normalizeStudentName, formatStudentDisplayName } from './studentNames';
import { normalizeStudentName, formatStudentDisplayName } from './studentNames';

export const DEFAULT_CLASSROOMS: ClassroomRecord[] = [
  // 1st Grade: Darois, Milne
  { id: 'cls_1_darois', name: 'Darois', grade: '1st Grade', teacherName: 'Darois', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_1_milne', name: 'Milne', grade: '1st Grade', teacherName: 'Milne', schoolName: 'Music Lab Elementary', allowSelfRegister: true },

  // 2nd Grade: Kent, Summa, Calicchia
  { id: 'cls_2_kent', name: 'Kent', grade: '2nd Grade', teacherName: 'Kent', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_2_summa', name: 'Summa', grade: '2nd Grade', teacherName: 'Summa', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_2_calicchia', name: 'Calicchia', grade: '2nd Grade', teacherName: 'Calicchia', schoolName: 'Music Lab Elementary', allowSelfRegister: true },

  // 3rd Grade: Lachacz, Falcone, Stalder, Powless, Elliott
  { id: 'cls_3_lachacz', name: 'Lachacz', grade: '3rd Grade', teacherName: 'Lachacz', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_3_falcone', name: 'Falcone', grade: '3rd Grade', teacherName: 'Falcone', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_3_stalder', name: 'Stalder', grade: '3rd Grade', teacherName: 'Stalder', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_3_powless', name: 'Powless', grade: '3rd Grade', teacherName: 'Powless', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_3_elliott', name: 'Elliott', grade: '3rd Grade', teacherName: 'Elliott', schoolName: 'Music Lab Elementary', allowSelfRegister: true },

  // 4th Grade: Cary, Shea, Fluty, Reid
  { id: 'cls_4_cary', name: 'Cary', grade: '4th Grade', teacherName: 'Cary', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_4_shea', name: 'Shea', grade: '4th Grade', teacherName: 'Shea', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_4_fluty', name: 'Fluty', grade: '4th Grade', teacherName: 'Fluty', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_4_reid', name: 'Reid', grade: '4th Grade', teacherName: 'Reid', schoolName: 'Music Lab Elementary', allowSelfRegister: true },

  // 5th Grade: Clawson, Fluty, Chambrone, Ott
  { id: 'cls_5_clawson', name: 'Clawson', grade: '5th Grade', teacherName: 'Clawson', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_5_fluty', name: 'Fluty', grade: '5th Grade', teacherName: 'Fluty', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_5_chambrone', name: 'Chambrone', grade: '5th Grade', teacherName: 'Chambrone', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_5_ott', name: 'Ott', grade: '5th Grade', teacherName: 'Ott', schoolName: 'Music Lab Elementary', allowSelfRegister: true },

  // 6th Grade: Lewha, Smith, Moore, Szczerba
  { id: 'cls_6_lewha', name: 'Lewha', grade: '6th Grade', teacherName: 'Lewha', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_6_smith', name: 'Smith', grade: '6th Grade', teacherName: 'Smith', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_6_moore', name: 'Moore', grade: '6th Grade', teacherName: 'Moore', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
  { id: 'cls_6_szczerba', name: 'Szczerba', grade: '6th Grade', teacherName: 'Szczerba', schoolName: 'Music Lab Elementary', allowSelfRegister: true },
];

export const DEFAULT_TEACHERS: TeacherRecord[] = [
  {
    id: 'teach_master',
    name: 'Mr. Arthur',
    pin: '', // no built-in PIN: teacher sign-in is checked by the server
    schoolName: 'Music Lab Elementary',
    isMasterAdmin: true,
    createdAt: new Date().toISOString(),
  },
];

// The offline copy in this browser never signs a teacher in: teacher PINs are only checked by the
// server. (Older versions accepted a built-in PIN here; that is gone.)
function isLocalMasterPin(_db: ClassroomDbShape, _pin: string): boolean {
  return false;
}

function getDefaultLocalDb(): ClassroomDbShape {
  return {
    teacherPin: '',
    allowStudentSelfCreate: true,
    teachers: [...DEFAULT_TEACHERS],
    classrooms: [...DEFAULT_CLASSROOMS],
    students: [],
    projects: [],
  };
}

function readLocalDb(): ClassroomDbShape {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) {
      const def = getDefaultLocalDb();
      localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(def));
      return def;
    }
    const parsed = JSON.parse(raw);
    const hasOldMockClassrooms =
      !Array.isArray(parsed.classrooms) ||
      parsed.classrooms.length === 0 ||
      parsed.classrooms.some((c: any) => c.id === 'cls_k' || c.id === 'cls_1a' || c.grade === 'Kindergarten');
    const classrooms = hasOldMockClassrooms ? [...DEFAULT_CLASSROOMS] : parsed.classrooms;

    return {
      teacherPin: '',
      allowStudentSelfCreate: parsed.allowStudentSelfCreate !== undefined ? Boolean(parsed.allowStudentSelfCreate) : true,
      teachers: Array.isArray(parsed.teachers) && parsed.teachers.length > 0 ? parsed.teachers : [...DEFAULT_TEACHERS],
      classrooms,
      students: Array.isArray(parsed.students) ? parsed.students : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
    };
  } catch {
    return getDefaultLocalDb();
  }
}

function writeLocalDb(db: ClassroomDbShape): void {
  try {
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Fallback handler in case the app is previewed on a purely static host without Node or PHP.
 * When Node (/api/classroom) or PHP (/api.php) responds, the server is the source of truth.
 */
function executeLocalFallback(payload: Record<string, any>): any {
  const db = readLocalDb();
  const action = String(payload.action || '');

  if (action === 'public_roster') {
    const roster = db.students
      .map((s) => ({
        id: s.id,
        firstName: s.firstName,
        classGroup: s.classGroup || '',
        classId: s.classId || '',
        grade: s.grade || '',
      }))
      .sort((a, b) => a.firstName.localeCompare(b.firstName, undefined, { sensitivity: 'base' }));
    return {
      ok: true,
      roster,
      classrooms: db.classrooms || DEFAULT_CLASSROOMS,
      allowStudentSelfCreate: db.allowStudentSelfCreate,
    };
  }

  if (action === 'student_login') {
    const firstName = String(payload.firstName || '').trim();
    const pin = String(payload.pin || '').trim();
    const classId = String(payload.classId || '').trim();
    const grade = String(payload.grade || '').trim();
    const classGroup = String(payload.classGroup || payload.className || '').trim();

    if (!firstName || !pin) {
      throw new Error('Please enter your first name and PIN.');
    }
    if (containsProfanity(firstName)) {
      throw new Error('Please use a school-appropriate student name.');
    }

    const normInput = normalizeStudentName(firstName);
    // Find matching student by normalized name, preferring matching classId or classGroup
    let found = db.students.find((s) => {
      const matchName = normalizeStudentName(s.firstName) === normInput;
      if (!matchName) return false;
      if (classId && s.classId) return s.classId === classId;
      if (classGroup && s.classGroup) return s.classGroup.toLowerCase() === classGroup.toLowerCase();
      return true;
    });

    if (found) {
      if (String(found.pin).trim() !== pin) {
        throw new Error('Incorrect PIN for ' + found.firstName + '. Please try again!');
      }
      // Update classId/grade if previously missing
      if (classId && !found.classId) found.classId = classId;
      if (grade && !found.grade) found.grade = grade;
      if (classGroup && !found.classGroup) found.classGroup = classGroup;
      writeLocalDb(db);

      const projects = db.projects
        .filter((p) => p.studentId === found.id)
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      return {
        ok: true,
        student: {
          id: found.id,
          firstName: found.firstName,
          pin: found.pin,
          classGroup: found.classGroup || classGroup || '',
          classId: found.classId || classId || '',
          grade: found.grade || grade || '',
          schoolName: found.schoolName || '',
        },
        projects,
      };
    }

    // Check if classroom allows self-registration or global allowStudentSelfCreate
    const classroom = (db.classrooms || []).find((c) => c.id === classId);
    const selfRegisterAllowed = classroom
      ? classroom.allowSelfRegister !== false
      : db.allowStudentSelfCreate !== false;

    if (!selfRegisterAllowed) {
      throw new Error('Self-registration is currently closed for this class. Ask your teacher to add your name.');
    }

    const displayName = formatStudentDisplayName(firstName);
    const newStudent: StudentRecord = {
      id: 'stu_' + Math.random().toString(36).slice(2, 10),
      firstName: displayName,
      pin,
      classGroup: classroom ? classroom.name : (classGroup || ''),
      classId: classId || '',
      grade: classroom ? classroom.grade : (grade || ''),
      schoolName: classroom?.schoolName || '',
      createdAt: new Date().toISOString(),
    };
    db.students.push(newStudent);
    writeLocalDb(db);
    return {
      ok: true,
      student: newStudent,
      projects: [],
    };
  }

  if (action === 'student_projects') {
    const studentId = String(payload.studentId || '');
    const pin = String(payload.pin || '');
    const found = db.students.find((s) => s.id === studentId && (!pin || String(s.pin) === pin));
    if (!found) {
      throw new Error('Invalid student session.');
    }
    const projects = db.projects
      .filter((p) => p.studentId === studentId)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return { ok: true, projects };
  }

  if (action === 'student_change_pin') {
    const studentId = String(payload.studentId || '');
    const currentPin = String(payload.currentPin || '');
    const newPin = String(payload.newPin || '').trim();
    if (!newPin || newPin.length < 3) {
      throw new Error('New PIN must be at least 3 digits.');
    }
    const student = db.students.find(
      (s) => s.id === studentId && (!currentPin || s.pin === currentPin)
    );
    if (!student) {
      throw new Error('Current session verification failed.');
    }
    student.pin = newPin;
    writeLocalDb(db);
    return { ok: true, newPin };
  }

  if (action === 'save_project') {
    const studentId = String(payload.studentId || '');
    const pin = String(payload.pin || '');
    const isTeacher = Boolean(payload.isTeacher);
    const teacherPin = String(payload.teacherPin || '');
    const projectId = String(payload.projectId || '');
    const title = String(payload.title || '').trim();
    const score = payload.score as Score | undefined;
    const appType = (payload.appType as MusicLabAppType) || 'staff-composer';
    const projectData = payload.projectData;

    if (!title || title.toLowerCase() === 'my composition' || title.toLowerCase() === 'untitled') {
      return { ok: false, skipped: true, reason: 'Default untitled song is not auto-saved.' };
    }

    if (containsProfanity(title)) {
      throw new Error('Please choose a school-appropriate song title.');
    }

    let authorized = false;
    let studentName = 'Student';
    const isMaster = isLocalMasterPin(db, teacherPin);
    const matchedTeacher = undefined as TeacherRecord | undefined; // teachers are verified by the server only
    if (isTeacher && (isMaster || matchedTeacher)) {
      authorized = true;
      const st = db.students.find((s) => s.id === studentId);
      if (st) {
        studentName = st.firstName;
      } else {
        const tch = (db.teachers || []).find((t) => t.id === studentId);
        if (tch) studentName = tch.name;
        else if (isMaster && (studentId === 'teach_master' || studentId === 'teacher_master')) studentName = 'Mr. Arthur';
      }
    } else {
      const st = db.students.find((s) => s.id === studentId && (!pin || String(s.pin) === pin));
      if (st) {
        authorized = true;
        studentName = st.firstName;
      }
    }

    if (!authorized) {
      throw new Error('Unauthorized save request.');
    }

    const now = new Date().toISOString();
    let existingIndex = -1;
    if (projectId) {
      existingIndex = db.projects.findIndex((p) => p.id === projectId && p.studentId === studentId);
    }
    if (existingIndex === -1) {
      existingIndex = db.projects.findIndex(
        (p) => p.studentId === studentId && p.title.toLowerCase() === title.toLowerCase()
      );
    }

    let savedProject: SavedProjectRecord;
    if (existingIndex >= 0) {
      db.projects[existingIndex] = {
        ...db.projects[existingIndex],
        title,
        studentName,
        score,
        appType,
        projectData: projectData ?? db.projects[existingIndex].projectData,
        updatedAt: now,
      };
      savedProject = db.projects[existingIndex];
    } else {
      savedProject = {
        id: 'proj_' + Math.random().toString(36).slice(2, 12),
        studentId,
        studentName,
        title,
        score,
        appType,
        projectData,
        createdAt: now,
        updatedAt: now,
      };
      db.projects.push(savedProject);
    }
    writeLocalDb(db);
    return { ok: true, project: savedProject };
  }

  if (action === 'delete_project') {
    const projectId = String(payload.projectId || '');
    const studentId = String(payload.studentId || '');
    const pin = String(payload.pin || '');
    const isTeacher = Boolean(payload.isTeacher);
    const teacherPin = String(payload.teacherPin || '');

    let authorized = false;
    const isMaster = isLocalMasterPin(db, teacherPin);
    const matchedTeacher = undefined as TeacherRecord | undefined; // teachers are verified by the server only
    if (isTeacher && (isMaster || matchedTeacher)) {
      authorized = true;
    } else {
      const st = db.students.find((s) => s.id === studentId && (!pin || String(s.pin) === pin));
      if (st) authorized = true;
    }
    if (!authorized) throw new Error('Unauthorized');

    db.projects = db.projects.filter(
      (p) => !(p.id === projectId && (isTeacher || p.studentId === studentId))
    );
    writeLocalDb(db);
    return { ok: true };
  }

  const isMasterPin = (pin: string) => isLocalMasterPin(db, pin);

  const verifyTeacher = () => {
    const teacherPin = String(payload.teacherPin || '').trim();
    const isMaster = isMasterPin(teacherPin);
    const teachers = db.teachers || [];
    const matchedTeacher = undefined as TeacherRecord | undefined;
    if (!isMaster && !matchedTeacher) {
      throw new Error('Teacher sign-in needs an internet connection. Please check the connection and try again.');
    }
    return { isMaster, teacher: matchedTeacher };
  };

  if (action === 'public_teachers') {
    const list = (db.teachers || DEFAULT_TEACHERS).map((t) => ({ id: t.id, name: t.name }));
    return { ok: true, teachers: list };
  }

  if (action === 'teacher_set_my_classes') {
    const { teacher } = verifyTeacher();
    const id = teacher?.id || 'teach_master';
    db.myClasses = { ...(db.myClasses || {}), [id]: Array.isArray(payload.classIds) ? payload.classIds.map(String) : [] };
    writeLocalDb(db);
    return { ok: true, myClassIds: db.myClasses[id] };
  }

  if (action === 'teacher_login' || action === 'teacher_overview') {
    const { isMaster, teacher } = verifyTeacher();
    const currentTeacher: TeacherRecord = teacher || {
      id: 'teach_master',
      name: 'Mr. Arthur',
      pin: db.teacherPin,
      schoolName: 'Music Lab Elementary',
      isMasterAdmin: true,
    };

    return {
      ok: true,
      isMasterAdmin: isMaster,
      currentTeacher,
      teachers: db.teachers || DEFAULT_TEACHERS,
      classrooms: db.classrooms || DEFAULT_CLASSROOMS,
      students: db.students,
      projects: db.projects,
      allowStudentSelfCreate: db.allowStudentSelfCreate,
      myClassIds: (db.myClasses || {})[currentTeacher.id] || [],
      teacherPin: db.teacherPin,
    };
  }

  if (action === 'teacher_save_classroom') {
    verifyTeacher();
    const cls = payload.classroom || {};
    const id = cls.id || 'cls_' + Math.random().toString(36).slice(2, 10);
    const name = String(cls.name || '').trim();
    const grade = String(cls.grade || '').trim();
    if (!name || !grade) {
      throw new Error('Classroom name and Grade level are required.');
    }
    if (containsProfanity(name)) {
      throw new Error('Please choose a school-appropriate classroom name.');
    }
    if (!db.classrooms) db.classrooms = [...DEFAULT_CLASSROOMS];
    const existingIdx = db.classrooms.findIndex((c) => c.id === id);
    const updatedClassroom: ClassroomRecord = {
      id,
      name,
      grade,
      schoolName: String(cls.schoolName || 'Music Lab Elementary').trim(),
      teacherId: cls.teacherId || '',
      teacherName: cls.teacherName || '',
      allowSelfRegister: cls.allowSelfRegister !== false,
      createdAt: cls.createdAt || new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      db.classrooms[existingIdx] = updatedClassroom;
    } else {
      db.classrooms.push(updatedClassroom);
    }
    writeLocalDb(db);
    return { ok: true, classrooms: db.classrooms };
  }

  if (action === 'teacher_delete_classroom') {
    verifyTeacher();
    const classroomId = String(payload.classroomId || '');
    if (db.classrooms) {
      db.classrooms = db.classrooms.filter((c) => c.id !== classroomId);
    }
    writeLocalDb(db);
    return { ok: true, classrooms: db.classrooms };
  }

  if (action === 'teacher_save_teacher') {
    const pin = String(payload.teacherPin || '').trim();
    if (!isMasterPin(pin)) {
      throw new Error('Only Master Admin can manage teacher accounts.');
    }
    const tData = payload.teacher || {};
    const id = tData.id || 'teach_' + Math.random().toString(36).slice(2, 10);
    const name = String(tData.name || '').trim();
    const teacherPin = String(tData.pin || '').trim();
    const schoolName = String(tData.schoolName || 'Music Lab Elementary').trim();
    if (!name || !teacherPin) {
      throw new Error('Teacher name and PIN are required.');
    }
    if (!db.teachers) db.teachers = [...DEFAULT_TEACHERS];
    const existingIdx = db.teachers.findIndex((t) => t.id === id);
    const updatedTeacher: TeacherRecord = {
      id,
      name,
      pin: teacherPin,
      schoolName,
      isMasterAdmin: Boolean(tData.isMasterAdmin),
      createdAt: tData.createdAt || new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      db.teachers[existingIdx] = updatedTeacher;
    } else {
      db.teachers.push(updatedTeacher);
    }
    writeLocalDb(db);
    return { ok: true, teachers: db.teachers };
  }

  if (action === 'teacher_delete_teacher') {
    const pin = String(payload.teacherPin || '').trim();
    if (!isMasterPin(pin)) {
      throw new Error('Only Master Admin can delete teacher accounts.');
    }
    const teacherId = String(payload.teacherId || '');
    if (db.teachers) {
      db.teachers = db.teachers.filter((t) => t.id !== teacherId);
    }
    writeLocalDb(db);
    return { ok: true, teachers: db.teachers };
  }

  if (action === 'teacher_save_student') {
    verifyTeacher();
    const id = String(payload.id || '').trim();
    const firstName = String(payload.firstName || '').trim();
    const pin = String(payload.pin || '').trim();
    const classGroup = String(payload.classGroup || '').trim();
    const classId = String(payload.classId || '').trim();
    const grade = String(payload.grade || '').trim();

    if (!firstName || !pin) {
      throw new Error('First name and PIN are required.');
    }

    if (containsProfanity(firstName) || containsProfanity(classGroup)) {
      throw new Error('Please use school-appropriate student and class names.');
    }

    const displayName = formatStudentDisplayName(firstName);

    if (id) {
      db.students = db.students.map((s) =>
        s.id === id ? { ...s, firstName: displayName, pin, classGroup, classId, grade } : s
      );
      db.projects = db.projects.map((p) =>
        p.studentId === id ? { ...p, studentName: displayName } : p
      );
    } else {
      db.students.push({
        id: 'stu_' + Math.random().toString(36).slice(2, 10),
        firstName: displayName,
        pin,
        classGroup,
        classId,
        grade,
        createdAt: new Date().toISOString(),
      });
    }
    writeLocalDb(db);
    return { ok: true, students: db.students, projects: db.projects };
  }

  if (action === 'teacher_bulk_add') {
    verifyTeacher();
    const entries = Array.isArray(payload.entries) ? payload.entries : [];
    for (const entry of entries) {
      const fn = String(entry.firstName || '').trim();
      const p = String(entry.pin || '').trim() || String(Math.floor(1000 + Math.random() * 9000));
      const cg = String(entry.classGroup || '').trim();
      const cid = String(entry.classId || '').trim();
      const gr = String(entry.grade || '').trim();
      if (!fn) continue;
      if (containsProfanity(fn) || containsProfanity(cg)) {
        throw new Error('Roster entries must use school-appropriate names.');
      }
      db.students.push({
        id: 'stu_' + Math.random().toString(36).slice(2, 10),
        firstName: formatStudentDisplayName(fn),
        pin: p,
        classGroup: cg,
        classId: cid,
        grade: gr,
        createdAt: new Date().toISOString(),
      });
    }
    writeLocalDb(db);
    return { ok: true, students: db.students };
  }

  if (action === 'teacher_delete_student') {
    verifyTeacher();
    const studentId = String(payload.studentId || '');
    const deleteProjects = Boolean(payload.deleteProjects);
    db.students = db.students.filter((s) => s.id !== studentId);
    if (deleteProjects) {
      db.projects = db.projects.filter((p) => p.studentId !== studentId);
    }
    writeLocalDb(db);
    return { ok: true, students: db.students, projects: db.projects };
  }

  if (action === 'teacher_rename_project') {
    verifyTeacher();
    const projectId = String(payload.projectId || '');
    const newTitle = String(payload.newTitle || '').trim();
    if (!newTitle) throw new Error('New title cannot be empty.');
    if (containsProfanity(newTitle)) {
      throw new Error('Please choose a school-appropriate song title.');
    }
    db.projects = db.projects.map((p) => {
      if (p.id !== projectId) return p;
      const updatedScore = { ...p.score, title: newTitle };
      return {
        ...p,
        title: newTitle,
        score: updatedScore,
        updatedAt: new Date().toISOString(),
      };
    });
    writeLocalDb(db);
    return { ok: true, projects: db.projects };
  }

  if (action === 'teacher_update_settings') {
    verifyTeacher();
    if (payload.newTeacherPin !== undefined) {
      const nextPin = String(payload.newTeacherPin).trim();
      if (nextPin.length >= 4) {
        db.teacherPin = nextPin;
      }
    }
    if (payload.allowStudentSelfCreate !== undefined) {
      db.allowStudentSelfCreate = Boolean(payload.allowStudentSelfCreate);
    }
    if (payload.importDb && typeof payload.importDb === 'object') {
      if (Array.isArray(payload.importDb.students)) db.students = payload.importDb.students;
      if (Array.isArray(payload.importDb.projects)) db.projects = payload.importDb.projects;
      if (Array.isArray(payload.importDb.classrooms)) db.classrooms = payload.importDb.classrooms;
      if (Array.isArray(payload.importDb.teachers)) db.teachers = payload.importDb.teachers;
    }
    writeLocalDb(db);
    return {
      ok: true,
      teacherPin: db.teacherPin,
      allowStudentSelfCreate: db.allowStudentSelfCreate,
      teachers: db.teachers || DEFAULT_TEACHERS,
      classrooms: db.classrooms || DEFAULT_CLASSROOMS,
      students: db.students,
      projects: db.projects,
    };
  }

  if (action === 'teacher_assign_project') {
    const { teacher, isMaster } = verifyTeacher();
    const sourceProject = payload.sourceProject as SavedProjectRecord | undefined;
    const targetStudentIds = (payload.targetStudentIds as string[]) || [];
    const instructions = String(payload.instructions || '').trim();
    const teacherName = teacher?.name || (isMaster ? 'Mr. Arthur' : 'Teacher');

    if (!sourceProject) {
      throw new Error('Please select or provide a song to assign.');
    }
    if (!targetStudentIds || targetStudentIds.length === 0) {
      throw new Error('Please select at least one student or classroom to assign this song to.');
    }

    const now = new Date().toISOString();
    const createdProjects: SavedProjectRecord[] = [];

    for (const studentId of targetStudentIds) {
      const student = db.students.find((s) => s.id === studentId);
      if (!student) continue;

      // Deep copy score/projectData
      const clonedScore = sourceProject.score
        ? JSON.parse(JSON.stringify(sourceProject.score))
        : undefined;
      const clonedProjectData = sourceProject.projectData
        ? JSON.parse(JSON.stringify(sourceProject.projectData))
        : undefined;

      const assignmentTitle = sourceProject.title;
      if (clonedScore) {
        clonedScore.title = assignmentTitle;
      }

      // Check if student already has this exact project title
      let existingIndex = db.projects.findIndex(
        (p) => p.studentId === studentId && p.title.toLowerCase() === assignmentTitle.toLowerCase()
      );

      const assignedRecord: SavedProjectRecord = {
        id: existingIndex >= 0 ? db.projects[existingIndex].id : 'proj_' + Math.random().toString(36).slice(2, 12),
        studentId: student.id,
        studentName: student.firstName,
        title: assignmentTitle,
        appType: sourceProject.appType || 'staff-composer',
        score: clonedScore,
        projectData: clonedProjectData,
        isAssignment: true,
        assignmentInstructions: instructions,
        assignmentSourceTitle: sourceProject.title,
        assignedByTeacher: teacherName,
        createdAt: existingIndex >= 0 ? db.projects[existingIndex].createdAt : now,
        updatedAt: now,
      };

      if (existingIndex >= 0) {
        db.projects[existingIndex] = assignedRecord;
      } else {
        db.projects.push(assignedRecord);
      }
      createdProjects.push(assignedRecord);
    }

    writeLocalDb(db);
    return {
      ok: true,
      assignedCount: createdProjects.length,
      projects: db.projects,
    };
  }

  // 17. STAFF WARS LEADERBOARD (LOCAL FALLBACK — UNIFIED ACROSS ALL LEVELS)
  const readUnifiedLocalStaffWars = (): any[] => {
    const keys = [
      'staff_wars_leaderboard',
      'staff_wars_leaderboard_level_1',
      'staff_wars_leaderboard_level_2',
      'staff_wars_leaderboard_level_3',
      'staff_wars_leaderboard_level_4',
      'staff_wars_leaderboard_level_5',
    ];
    const merged: any[] = [];
    for (const k of keys) {
      let arr: any[] = [];
      try {
        const raw = localStorage.getItem(k);
        if (raw) arr = JSON.parse(raw);
      } catch {}
      if (!Array.isArray(arr)) continue;
      for (const entry of arr) {
        if (!entry || !entry.name) continue;
        const entryScore = Number(entry.score) || 0;
        const entryLevel = Math.max(1, parseInt(entry.level, 10) || 1);
        const studentId = entry.studentId || null;
        const normName = normalizeStudentName(String(entry.name || ''));
        const idx = merged.findIndex(
          (e: any) =>
            (studentId && e.studentId === studentId) ||
            ((!studentId || !e.studentId) && normName && normalizeStudentName(String(e.name || '')) === normName)
        );
        if (idx >= 0) {
          const prev = merged[idx];
          const prevScore = Number(prev.score) || 0;
          const prevLevel = Math.max(1, parseInt(prev.level, 10) || 1);
          merged[idx] = {
            ...prev,
            ...(entryScore >= prevScore ? entry : {}),
            studentId: studentId || prev.studentId || null,
            score: Math.max(prevScore, entryScore),
            level: Math.max(prevLevel, entryLevel),
          };
        } else {
          merged.push({ ...entry, studentId, score: entryScore, level: entryLevel });
        }
      }
    }
    return merged.sort((a: any, b: any) => (Number(b.score) || 0) - (Number(a.score) || 0));
  };

  if (action === 'staff_wars_leaderboard') {
    const requestedLevel = Math.min(99, Math.max(1, parseInt(payload.level, 10) || 1));
    const rawClef = String(payload.clef || '').trim().toLowerCase();
    const validClefs = ['treble', 'bass', 'alto', 'tenor', 'grand'];
    if (validClefs.includes(rawClef)) {
      let clefList: any[] = [];
      try {
        const raw = localStorage.getItem(`staff_wars_leaderboard_clef_${rawClef}`);
        if (raw) clefList = JSON.parse(raw);
      } catch {}
      const sorted = (Array.isArray(clefList) ? clefList : []).sort(
        (a: any, b: any) => (Number(b.score) || 0) - (Number(a.score) || 0)
      );
      return { ok: true, level: requestedLevel, clef: rawClef, leaderboard: sorted.slice(0, 100) };
    }
    const list = readUnifiedLocalStaffWars();
    return { ok: true, level: requestedLevel, clef: 'all', leaderboard: list.slice(0, 100) };
  }

  if (action === 'staff_wars_submit_score') {
    const name = String(payload.name || '').trim();
    const score = parseInt(payload.score, 10);
    const level = Math.min(99, Math.max(1, parseInt(payload.level, 10) || 1));
    const studentId = payload.studentId || null;
    const rawClef = String(payload.clef || '').trim().toLowerCase();
    const validClefs = ['treble', 'bass', 'alto', 'tenor', 'grand'];
    const clef = validClefs.includes(rawClef) ? rawClef : null;
    const list = readUnifiedLocalStaffWars();
    const normName = normalizeStudentName(name);
    const existingIdx = list.findIndex(
      (e: any) =>
        (studentId && e.studentId === studentId) ||
        ((!studentId || !e.studentId) && normalizeStudentName(String(e.name || '')) === normName)
    );
    const now = new Date().toISOString();
    if (existingIdx >= 0) {
      const prevScore = Number(list[existingIdx].score) || 0;
      const prevLevel = Math.max(1, parseInt(list[existingIdx].level, 10) || 1);
      list[existingIdx].score = Math.max(prevScore, score);
      list[existingIdx].name = name;
      list[existingIdx].level = Math.max(prevLevel, level);
      if (clef && score >= prevScore) list[existingIdx].clef = clef;
      if (studentId) list[existingIdx].studentId = studentId;
      list[existingIdx].updatedAt = now;
    } else {
      list.push({
        id: 'sw_' + Math.random().toString(36).substring(2, 9),
        studentId,
        name,
        score,
        level,
        ...(clef ? { clef } : {}),
        updatedAt: now,
      });
    }
    list.sort((a: any, b: any) => (Number(b.score) || 0) - (Number(a.score) || 0));
    try {
      localStorage.setItem('staff_wars_leaderboard', JSON.stringify(list));
    } catch {}

    let clefTop: any[] | undefined;
    if (clef) {
      let clefList: any[] = [];
      try {
        const raw = localStorage.getItem(`staff_wars_leaderboard_clef_${clef}`);
        if (raw) clefList = JSON.parse(raw);
        if (!Array.isArray(clefList)) clefList = [];
      } catch {
        clefList = [];
      }
      const cIdx = clefList.findIndex(
        (e: any) =>
          (studentId && e.studentId === studentId) ||
          ((!studentId || !e.studentId) && normalizeStudentName(String(e.name || '')) === normName)
      );
      if (cIdx >= 0) {
        const prevScore = Number(clefList[cIdx].score) || 0;
        const prevLevel = Math.max(1, parseInt(clefList[cIdx].level, 10) || 1);
        clefList[cIdx].score = Math.max(prevScore, score);
        clefList[cIdx].name = name;
        clefList[cIdx].level = Math.max(prevLevel, level);
        clefList[cIdx].clef = clef;
        if (studentId) clefList[cIdx].studentId = studentId;
        clefList[cIdx].updatedAt = now;
      } else {
        clefList.push({
          id: 'sw_' + Math.random().toString(36).substring(2, 9),
          studentId,
          name,
          score,
          level,
          clef,
          updatedAt: now,
        });
      }
      clefList.sort((a: any, b: any) => (Number(b.score) || 0) - (Number(a.score) || 0));
      clefTop = clefList.slice(0, 100);
      try {
        localStorage.setItem(`staff_wars_leaderboard_clef_${clef}`, JSON.stringify(clefTop));
      } catch {}
    }
    return { ok: true, level, clef: clef || 'all', leaderboard: list.slice(0, 100), ...(clefTop ? { clefLeaderboard: clefTop } : {}) };
  }

  // 18. RHYTHM ROCKSTARS LEADERBOARD (LOCAL FALLBACK)
  if (action === 'rhythm_rockstars_leaderboard') {
    const key = 'rhythm_rockstars_leaderboard_v1';
    let list: any[] = [];
    try {
      const raw = localStorage.getItem(key);
      if (raw) list = JSON.parse(raw);
    } catch {}
    const sorted = (Array.isArray(list) ? list : [])
      .sort((a: any, b: any) => (Number(b.totalScore) || 0) - (Number(a.totalScore) || 0))
      .slice(0, 150)
      .map((item: any, idx: number) => ({ ...item, rank: idx + 1 }));
    const studentId = payload.studentId ? String(payload.studentId).trim() : '';
    const student = studentId ? sorted.find((e: any) => e.id === studentId) || null : null;
    return { ok: true, leaderboard: sorted, student };
  }

  if (action === 'rhythm_rockstars_submit_score') {
    const key = 'rhythm_rockstars_leaderboard_v1';
    let list: any[] = [];
    try {
      const raw = localStorage.getItem(key);
      if (raw) list = JSON.parse(raw);
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }

    const studentId = String(payload.studentId || '').trim();
    const rawName = String(payload.name || '').trim().slice(0, 40);
    const name = rawName ? formatStudentDisplayName(rawName) : 'Rockstar';
    const pointsEarned = Math.max(0, parseInt(payload.pointsEarned, 10) || 0);
    const reportedTotal = Math.max(0, parseInt(payload.totalScore, 10) || 0);
    const streak = Math.max(0, parseInt(payload.streak, 10) || 0);
    const reportedHighestStreak = Math.max(0, parseInt(payload.highestStreak, 10) || 0);
    const level = Math.max(1, parseInt(payload.level, 10) || 1);
    const stars = Math.max(0, Math.min(3, parseInt(payload.stars, 10) || 0));
    const accuracy = Math.max(0, Math.min(100, parseInt(payload.accuracy, 10) || 0));

    const normName = normalizeStudentName(name);
    const idx = list.findIndex(
      (e: any) =>
        (studentId && e.id === studentId) ||
        ((!studentId || !e.id) && normName && normalizeStudentName(String(e.name || '')) === normName)
    );
    const existing = idx >= 0 ? list[idx] : null;
    const now = new Date().toISOString();

    const mergedProgress: Record<string, { stars: number; highAccuracy: number }> = {
      ...(existing?.levelProgress && typeof existing.levelProgress === 'object' ? existing.levelProgress : {}),
    };
    if (payload.levelProgress && typeof payload.levelProgress === 'object') {
      for (const [k, v] of Object.entries(payload.levelProgress as Record<string, any>)) {
        const lvlNum = parseInt(k, 10);
        if (!Number.isFinite(lvlNum) || lvlNum < 1) continue;
        const prev = mergedProgress[lvlNum] || { stars: 0, highAccuracy: 0 };
        mergedProgress[lvlNum] = {
          stars: Math.max(prev.stars || 0, Math.min(3, parseInt(v?.stars, 10) || 0)),
          highAccuracy: Math.max(prev.highAccuracy || 0, Math.min(100, parseInt(v?.highAccuracy, 10) || 0)),
        };
      }
    }
    if (payload.level !== undefined && (stars > 0 || accuracy > 0 || !mergedProgress[level])) {
      const prev = mergedProgress[level] || { stars: 0, highAccuracy: 0 };
      mergedProgress[level] = {
        stars: Math.max(prev.stars || 0, stars),
        highAccuracy: Math.max(prev.highAccuracy || 0, accuracy),
      };
    }

    const badgeSet = new Set<string>([
      ...(Array.isArray(existing?.badges) ? existing.badges.map(String) : ['rockstar_rookie']),
      ...(Array.isArray(payload.badges) ? payload.badges.map(String) : []),
      ...(Array.isArray(payload.newBadges) ? payload.newBadges.map(String) : []),
    ]);
    const badges = Array.from(badgeSet);

    const baseScore = Number(existing?.totalScore) || 0;
    const totalScore = Math.max(baseScore + pointsEarned, reportedTotal);
    const highestStreak = Math.max(Number(existing?.highestStreak) || 0, streak, reportedHighestStreak);
    const incrementedQuizzes = (Number(existing?.quizzesCompleted) || 0) + (pointsEarned > 0 ? 1 : 0);
    const quizzesCompleted = Math.max(incrementedQuizzes, parseInt(payload.quizzesCompleted, 10) || 0);
    const progressLevels = Object.keys(mergedProgress)
      .map((k) => parseInt(k, 10))
      .filter((n) => Number.isFinite(n) && n >= 1);
    const highestLevel = Math.max(1, Number(existing?.highestLevel) || 1, level, ...progressLevels);
    const starsCount = Object.values(mergedProgress).reduce((sum, p) => sum + (Number(p?.stars) || 0), 0);

    const updatedRecord = {
      id: studentId || existing?.id || 'rr_' + Math.random().toString(36).slice(2, 10),
      name: rawName ? name : existing?.name || 'Rockstar',
      avatar: payload.avatar || existing?.avatar || '🎸',
      classCode: payload.classCode || existing?.classCode || 'Classroom',
      totalScore,
      highestLevel,
      highestStreak,
      quizzesCompleted,
      levelProgress: mergedProgress,
      badges,
      badgesCount: badges.length,
      starsCount,
      updatedAt: now,
    };

    if (idx >= 0) {
      list[idx] = updatedRecord;
    } else {
      list.push(updatedRecord);
    }
    list.sort((a: any, b: any) => (Number(b.totalScore) || 0) - (Number(a.totalScore) || 0));
    const top = list.slice(0, 150).map((item: any, i: number) => ({ ...item, rank: i + 1 }));
    try {
      localStorage.setItem(key, JSON.stringify(top));
    } catch {}
    const savedStudent = top.find((e: any) => e.id === updatedRecord.id) || { ...updatedRecord, rank: top.length + 1 };
    return { ok: true, student: savedStudent, leaderboard: top };
  }

  if (action === 'teacher_leaderboard_remove') {
    // Offline copy: drop the entry from this browser's cached Staff Wars boards.
    const studentId = String(payload.studentId || '');
    const normName = normalizeStudentName(String(payload.name || ''));
    let removed = 0;
    if (payload.game === 'staff_wars') {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith('staff_wars_leaderboard')) continue;
        try {
          const list = JSON.parse(localStorage.getItem(key) || '[]');
          if (!Array.isArray(list)) continue;
          const kept = list.filter((e: any) =>
            studentId ? e?.studentId !== studentId : e?.studentId || normalizeStudentName(String(e?.name || '')) !== normName
          );
          removed += list.length - kept.length;
          if (kept.length !== list.length) localStorage.setItem(key, JSON.stringify(kept));
        } catch {}
      }
    }
    return { ok: true, removed };
  }

  throw new Error('Unknown classroom action: ' + action);
}

/**
 * Sends a request to:
 * 1. The site's classroom server (/api/classroom: the Cloudflare Worker in production, the
 *    Vite dev server locally), which checks PINs and talks to the database
 * 2. A self-hosted PHP backend (/api.php), if there is one
 * 3. Browser localStorage fallback (if offline)
 *
 * When a server answers, its answer (including errors such as a wrong PIN) is final.
 */
async function callClassroomBackend(payload: Record<string, any>): Promise<any> {
  const endpoints = ['/api/classroom'];

  for (const endpoint of endpoints) {
    let data: any;
    let ok = false;
    let status = 0;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) continue;
      data = await res.json();
      ok = res.ok;
      status = res.status;
    } catch {
      continue; // offline or not available: try the next option
    }
    if (!ok || data?.error) {
      // Same message as before; the extra fields let the sign-in form tell a wrong PIN from a "wait a minute".
      throw Object.assign(new Error(data?.error || 'Server request failed'), {
        status,
        ...(data?.retryAfterSeconds ? { retryAfterSeconds: Number(data.retryAfterSeconds) } : {}),
      });
    }
    // Keep a local copy updated in localStorage as an offline cache
    try {
      executeLocalFallback(payload);
    } catch {}
    return data;
  }

  // 3. Local browser localStorage fallback (for offline use). Marked so callers can say
  // "saved on this device only" instead of claiming it reached the class account.
  const local = executeLocalFallback(payload);
  return local && typeof local === 'object' && !Array.isArray(local) ? { ...local, offline: true } : local;
}

export function getSavedStudentSession(): StudentSession | null {
  try {
    const raw = localStorage.getItem(STUDENT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.id && parsed.firstName) {
      return parsed as StudentSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStudentSession(session: StudentSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(STUDENT_SESSION_KEY);
    } else {
      localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore
  }
}

export async function fetchPublicRoster(): Promise<{
  roster: PublicStudentInfo[];
  classrooms: ClassroomRecord[];
  allowStudentSelfCreate: boolean;
}> {
  const res = await callClassroomBackend({ action: 'public_roster' });
  return {
    roster: res.roster || [],
    classrooms: res.classrooms || DEFAULT_CLASSROOMS,
    allowStudentSelfCreate: res.allowStudentSelfCreate ?? res.allowSelfRegister ?? true,
  };
}

export async function loginStudent(
  param1:
    | string
    | {
        firstName: string;
        pin: string;
        classId?: string;
        grade?: string;
        classGroup?: string;
        /** Only for a new student joining a class. */
        joinCode?: string;
      },
  param2?: string
): Promise<{ student: StudentSession; projects: SavedProjectRecord[] }> {
  let firstName = '';
  let pin = '';
  let classId = '';
  let grade = '';
  let classGroup = '';
  let joinCode = '';

  if (typeof param1 === 'object') {
    firstName = param1.firstName;
    pin = param1.pin;
    classId = param1.classId || '';
    grade = param1.grade || '';
    classGroup = param1.classGroup || '';
    joinCode = param1.joinCode || '';
  } else {
    firstName = param1;
    pin = param2 || '';
  }

  const res = await callClassroomBackend({
    action: 'student_login',
    firstName,
    pin,
    classId,
    grade,
    classGroup,
    ...(joinCode ? { joinCode: normalizeJoinCode(joinCode) } : {}),
  });

  const student: StudentSession = {
    ...res.student,
    pin: res.student?.pin || pin,
    classId: res.student?.classId || classId,
    grade: res.student?.grade || grade,
    classGroup: res.student?.classGroup || classGroup,
  };
  return {
    student,
    projects: res.projects || [],
  };
}

export async function fetchStudentProjects(
  session: StudentSession
): Promise<SavedProjectRecord[]> {
  const res = await callClassroomBackend({
    action: 'student_projects',
    studentId: session.id,
    pin: session.pin,
  });
  return res.projects || [];
}

export async function changeStudentPin(params: {
  studentId: string;
  currentPin: string;
  newPin: string;
}): Promise<string> {
  const res = await callClassroomBackend({
    action: 'student_change_pin',
    ...params,
  });
  return res.newPin || params.newPin;
}

export async function saveStudentProject(params: {
  studentId: string;
  pin?: string;
  isTeacher?: boolean;
  teacherPin?: string;
  projectId?: string | null;
  title: string;
  score?: Score;
  appType?: MusicLabAppType;
  projectData?: any;
}): Promise<{ saved: boolean; project?: SavedProjectRecord; offline?: boolean }> {
  const res = await callClassroomBackend({
    action: 'save_project',
    studentId: params.studentId,
    pin: params.pin || '',
    isTeacher: Boolean(params.isTeacher),
    teacherPin: params.teacherPin || '',
    projectId: params.projectId || '',
    title: params.title,
    score: params.score,
    appType: params.appType || 'staff-composer',
    projectData: params.projectData,
  });
  if (res.skipped) {
    return { saved: false };
  }
  // offline: the server could not be reached, so this copy is only in this browser.
  return { saved: Boolean(res.ok), project: res.project, offline: Boolean(res.offline) };
}

export async function deleteStudentProject(params: {
  projectId: string;
  studentId?: string;
  pin?: string;
  isTeacher?: boolean;
  teacherPin?: string;
}): Promise<void> {
  await callClassroomBackend({
    action: 'delete_project',
    projectId: params.projectId,
    studentId: params.studentId || '',
    pin: params.pin || '',
    isTeacher: Boolean(params.isTeacher),
    teacherPin: params.teacherPin || '',
  });
}

/** Teacher names for the sign-in picker. */
export async function fetchPublicTeachers(): Promise<PublicTeacher[]> {
  const res = await callClassroomBackend({ action: 'public_teachers' });
  return res.teachers || [];
}

/** Saves which classes are the signed-in teacher's own ("My Classes"). */
export async function setMyClasses(teacherPin: string, classIds: string[]): Promise<string[]> {
  const res = await callClassroomBackend({ action: 'teacher_set_my_classes', teacherPin, classIds });
  return res.myClassIds || classIds;
}

/** Signs a teacher in. With `teacherId` (picked from the list), the PIN must be that teacher's. */
export async function loginTeacher(teacherPin: string, teacherId?: string): Promise<TeacherPortalData> {
  const res = await callClassroomBackend({
    action: 'teacher_login',
    teacherPin,
    ...(teacherId ? { teacherId } : {}),
  });
  return {
    students: res.students || [],
    projects: res.projects || [],
    classrooms: res.classrooms || DEFAULT_CLASSROOMS,
    teachers: res.teachers || DEFAULT_TEACHERS,
    isMasterAdmin: Boolean(res.isMasterAdmin),
    currentTeacher: res.currentTeacher,
    allowStudentSelfCreate: res.allowStudentSelfCreate ?? true,
    myClassIds: res.myClassIds || [],
    joinCodes: res.joinCodes || {},
    teacherPin: res.teacherPin || teacherPin,
    cloud: res.cloud === true,
  };
}

/** Teacher: make a new code for one class, fill in codes for all classes without one, or turn one off. */
export async function teacherJoinCode(params: {
  teacherPin: string;
  mode: 'new' | 'fill' | 'off';
  classroomId?: string;
}): Promise<Record<string, string>> {
  const res = await callClassroomBackend({ action: 'teacher_join_code', ...params });
  if (res?.offline) throw new Error('Class codes need the class server. Check the internet connection.');
  return res.joinCodes || {};
}

/** Class codes as students type them: capitals and digits only (dashes and spaces dropped). */
export const normalizeJoinCode = (code: string) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);

/** Shown to teachers as "ABC 234" so it is easy to read off the board. */
export const formatJoinCode = (code: string) => {
  const c = normalizeJoinCode(code);
  return c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c;
};

/** The link a teacher shares: opens the site with the sign-in window and the class code filled in. */
export const joinLinkFor = (code: string) => `${window.location.origin}/?join=${normalizeJoinCode(code)}`;

export interface JoinCodeResult {
  classroom: ClassroomRecord;
  code: string;
  /** False while the teacher has paused new sign-ups (existing students still sign in). */
  canJoin: boolean;
  roster: PublicStudentInfo[];
}

/** A class code unlocks that class's name list on the sign-in screen and lets a new student join. */
export async function checkJoinCode(code: string): Promise<JoinCodeResult> {
  const res = await callClassroomBackend({ action: 'join_code_check', code: normalizeJoinCode(code) });
  if (res?.offline || !res?.classroom) throw new Error('Class codes need the internet. Please try again.');
  return { classroom: res.classroom, code: res.code, canJoin: res.canJoin !== false, roster: res.roster || [] };
}

// Codes this device has used, per class, so a class's name list opens without typing the code again.
const JOIN_CODES_ON_DEVICE_KEY = 'mra_class_join_codes_v1';
export function getDeviceJoinCode(classId: string): string {
  try {
    const all = JSON.parse(localStorage.getItem(JOIN_CODES_ON_DEVICE_KEY) || '{}');
    return typeof all?.[classId] === 'string' ? all[classId] : '';
  } catch {
    return '';
  }
}
export function setDeviceJoinCode(classId: string, code: string | null): void {
  try {
    const all = JSON.parse(localStorage.getItem(JOIN_CODES_ON_DEVICE_KEY) || '{}') || {};
    if (code) all[classId] = normalizeJoinCode(code);
    else delete all[classId];
    localStorage.setItem(JOIN_CODES_ON_DEVICE_KEY, JSON.stringify(all));
  } catch {
    // storage blocked: the code is simply asked for again next time
  }
}

/** A code that arrived in a ?join= link, kept for this tab until the sign-in window reads it. */
const PENDING_JOIN_KEY = 'mra_pending_join_code';
export function takePendingJoinCode(): string {
  try {
    const c = sessionStorage.getItem(PENDING_JOIN_KEY) || '';
    sessionStorage.removeItem(PENDING_JOIN_KEY);
    return c;
  } catch {
    return '';
  }
}
export function setPendingJoinCode(code: string): void {
  try {
    sessionStorage.setItem(PENDING_JOIN_KEY, normalizeJoinCode(code));
  } catch {
    // storage blocked
  }
}

/**
 * The class server's save/delete answers only say "ok" (no lists). When the answer has no student
 * list, ask for the teacher overview so the teacher's roster does not look empty afterwards.
 */
async function withTeacherLists(
  res: any,
  teacherPin: string,
  want: { students?: boolean; projects?: boolean },
): Promise<{ students: StudentRecord[]; projects: SavedProjectRecord[] }> {
  const needStudents = Boolean(want.students) && !Array.isArray(res?.students);
  const needProjects = Boolean(want.projects) && !Array.isArray(res?.projects);
  let fresh: any = null;
  if (needStudents || needProjects) {
    try {
      fresh = await callClassroomBackend({ action: 'teacher_overview', teacherPin });
    } catch {
      throw new Error('That was saved, but the list could not be refreshed. Press Refresh to see it.');
    }
  }
  return {
    students: Array.isArray(res?.students) ? res.students : fresh?.students || [],
    projects: Array.isArray(res?.projects) ? res.projects : fresh?.projects || [],
  };
}

export async function teacherSaveStudent(params: {
  teacherPin: string;
  id?: string;
  firstName: string;
  pin: string;
  classGroup?: string;
  classId?: string;
  grade?: string;
}): Promise<{ students: StudentRecord[]; projects: SavedProjectRecord[] }> {
  const res = await callClassroomBackend({
    action: 'teacher_save_student',
    ...params,
  });
  return withTeacherLists(res, params.teacherPin, { students: true, projects: true });
}

export async function teacherBulkAddStudents(params: {
  teacherPin: string;
  entries: { firstName: string; pin: string; classGroup?: string; classId?: string; grade?: string }[];
}): Promise<StudentRecord[]> {
  const res = await callClassroomBackend({
    action: 'teacher_bulk_add',
    ...params,
  });
  return (await withTeacherLists(res, params.teacherPin, { students: true })).students;
}

export async function teacherDeleteStudent(params: {
  teacherPin: string;
  studentId: string;
  deleteProjects: boolean;
}): Promise<{ students: StudentRecord[]; projects: SavedProjectRecord[] }> {
  const res = await callClassroomBackend({
    action: 'teacher_delete_student',
    ...params,
  });
  return withTeacherLists(res, params.teacherPin, { students: true, projects: true });
}

export async function teacherRenameProject(params: {
  teacherPin: string;
  projectId: string;
  newTitle: string;
}): Promise<SavedProjectRecord[]> {
  const res = await callClassroomBackend({
    action: 'teacher_rename_project',
    ...params,
  });
  return (await withTeacherLists(res, params.teacherPin, { projects: true })).projects;
}

export async function teacherSaveClassroom(params: {
  teacherPin: string;
  classroom: Partial<ClassroomRecord> & { name: string; grade: string };
}): Promise<ClassroomRecord[]> {
  const res = await callClassroomBackend({
    action: 'teacher_save_classroom',
    ...params,
  });
  return res.classrooms || [];
}

export async function teacherDeleteClassroom(params: {
  teacherPin: string;
  classroomId: string;
}): Promise<ClassroomRecord[]> {
  const res = await callClassroomBackend({
    action: 'teacher_delete_classroom',
    ...params,
  });
  return res.classrooms || [];
}

export async function teacherSaveTeacher(params: {
  teacherPin: string;
  teacher: Partial<TeacherRecord> & { name: string; pin: string };
}): Promise<TeacherRecord[]> {
  const res = await callClassroomBackend({
    action: 'teacher_save_teacher',
    ...params,
  });
  return res.teachers || [];
}

export async function teacherDeleteTeacher(params: {
  teacherPin: string;
  teacherId: string;
}): Promise<TeacherRecord[]> {
  const res = await callClassroomBackend({
    action: 'teacher_delete_teacher',
    ...params,
  });
  return res.teachers || [];
}

export async function teacherUpdateSettings(params: {
  teacherPin: string;
  newTeacherPin?: string;
  allowStudentSelfCreate?: boolean;
  importDb?: {
    students?: StudentRecord[];
    projects?: SavedProjectRecord[];
    classrooms?: ClassroomRecord[];
    teachers?: TeacherRecord[];
  };
}): Promise<TeacherPortalData> {
  const res = await callClassroomBackend({
    action: 'teacher_update_settings',
    ...params,
  });
  return {
    students: res.students || [],
    projects: res.projects || [],
    classrooms: res.classrooms || DEFAULT_CLASSROOMS,
    teachers: res.teachers || DEFAULT_TEACHERS,
    isMasterAdmin: Boolean(res.isMasterAdmin),
    currentTeacher: res.currentTeacher,
    allowStudentSelfCreate: res.allowStudentSelfCreate ?? true,
    myClassIds: res.myClassIds || [],
    teacherPin: res.teacherPin || params.newTeacherPin || params.teacherPin,
    cloud: res.cloud === true,
  };
}

export async function teacherAssignProject(params: {
  teacherPin: string;
  sourceProject: SavedProjectRecord;
  targetStudentIds: string[];
  instructions?: string;
}): Promise<{ ok: boolean; assignedCount: number; projects: SavedProjectRecord[] }> {
  const res = await callClassroomBackend({
    action: 'teacher_assign_project',
    ...params,
  });
  return {
    ok: Boolean(res.ok),
    assignedCount: Number(res.assignedCount || 0),
    projects: res.projects || [],
  };
}

/** The signed-in student's PIN, sent with a score so the server knows it's really them. */
function pinFor(studentId?: string): { pin?: string } {
  const session = getSavedStudentSession();
  return studentId && session?.id === studentId && session.pin ? { pin: session.pin } : {};
}

export async function fetchStaffWarsLeaderboard(level = 1, clef = 'all'): Promise<any[]> {
  const res = await callClassroomBackend({
    action: 'staff_wars_leaderboard',
    level: Math.min(99, Math.max(1, level || 1)),
    clef,
  });
  return res.leaderboard || [];
}

export async function submitStaffWarsScore(params: {
  name: string;
  score: number;
  level: number;
  clef?: string;
  studentId?: string;
  classGroup?: string;
}): Promise<{ leaderboard: any[]; clefLeaderboard?: any[] }> {
  const res = await callClassroomBackend({
    action: 'staff_wars_submit_score',
    ...params,
    ...pinFor(params.studentId),
    level: Math.min(99, Math.max(1, params.level || 1)),
  });
  return {
    leaderboard: res.leaderboard || [],
    ...(Array.isArray(res.clefLeaderboard) ? { clefLeaderboard: res.clefLeaderboard } : {}),
  };
}

export async function fetchRhythmRockstarsLeaderboard(studentId?: string): Promise<{
  leaderboard: any[];
  student: any | null;
}> {
  const res = await callClassroomBackend({
    action: 'rhythm_rockstars_leaderboard',
    ...(studentId ? { studentId } : {}),
  });
  return {
    leaderboard: res.leaderboard || [],
    student: res.student || null,
  };
}

export async function submitRhythmRockstarsScore(params: {
  studentId: string;
  name: string;
  avatar?: string;
  classCode?: string;
  pointsEarned?: number;
  totalScore?: number;
  streak?: number;
  highestStreak?: number;
  quizzesCompleted?: number;
  level?: number;
  stars?: number;
  accuracy?: number;
  levelProgress?: Record<number, { stars: number; highAccuracy: number }>;
  badges?: string[];
  newBadges?: string[];
}): Promise<{ student: any | null; leaderboard: any[] }> {
  const res = await callClassroomBackend({
    action: 'rhythm_rockstars_submit_score',
    ...params,
    ...pinFor(params.studentId),
  });
  return {
    student: res.student || null,
    leaderboard: res.leaderboard || [],
  };
}

/** Teacher: remove a student's (by id) or a guest's (by name) entry from a game leaderboard. */
export async function teacherRemoveLeaderboardEntry(params: {
  teacherPin: string;
  game: 'staff_wars' | 'rhythm_rockstars';
  studentId?: string;
  name?: string;
}): Promise<number> {
  const res = await callClassroomBackend({ action: 'teacher_leaderboard_remove', ...params });
  return Number(res.removed) || 0;
}

