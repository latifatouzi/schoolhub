import { defineModel } from './base.js';

export const Classes = defineModel('classes', {
  name: 'name', level: 'level', section: 'section', maxCapacity: 'max_capacity',
  academicYear: 'academic_year', mainTeacherId: 'main_teacher_id'
}, { order: 'name ASC' });

export const Subjects = defineModel('subjects', {
  name: 'name', coefficient: 'coefficient', level: 'level', color: 'color'
}, { order: 'name ASC' });

export const Rooms = defineModel('rooms', {
  name: 'name', capacity: 'capacity', type: 'type', isAvailable: 'is_available'
}, { order: 'name ASC' });

export const Students = defineModel('students', {
  matricule: 'matricule', firstName: 'first_name', lastName: 'last_name', birthDate: 'birth_date',
  gender: 'gender', photoUrl: 'photo_url', academicYear: 'academic_year', classId: 'class_id',
  parentName: 'parent_name', parentEmail: 'parent_email', parentPhone: 'parent_phone',
  address: 'address', medicalNotes: 'medical_notes', registrationDate: 'registration_date', status: 'status'
}, { order: 'created_at DESC' });

export const Schedule = defineModel('schedule_slots', {
  academicYear: 'academic_year', classId: 'class_id', subjectId: 'subject_id', teacherId: 'teacher_id',
  roomId: 'room_id', dayOfWeek: 'day_of_week', startTime: 'start_time', endTime: 'end_time'
}, { order: 'day_of_week, start_time' });

export const Grades = defineModel('grades', {
  studentId: 'student_id', subjectId: 'subject_id', classId: 'class_id', term: 'term',
  academicYear: 'academic_year', examType: 'exam_type', score: 'score', coefficient: 'coefficient',
  date: 'grade_date', comment: 'comment'
});

export const Absences = defineModel('absences', {
  studentId: 'student_id', date: 'absence_date', durationHours: 'duration_hours', academicYear: 'academic_year',
  isJustified: 'is_justified', justificationReason: 'justification_reason',
  justifiedByParentDate: 'justified_by_parent_date', status: 'status'
}, { order: 'absence_date DESC' });

export const Payments = defineModel('payments', {
  receiptNumber: 'receipt_number', studentId: 'student_id', academicYear: 'academic_year', amount: 'amount',
  paymentDate: 'payment_date', paymentMethod: 'payment_method', tranche: 'tranche', status: 'status',
  notes: 'notes', pdfGenerated: 'pdf_generated'
}, { order: 'payment_date DESC, created_at DESC' });

export const Homeworks = defineModel('homeworks', {
  title: 'title', description: 'description', subjectId: 'subject_id', classId: 'class_id', teacherId: 'teacher_id',
  dueDate: 'due_date', academicYear: 'academic_year', attachments: 'attachments',
  correctionFile: 'correction_file', correctionPublished: 'correction_published', maxScore: 'max_score'
}, { order: 'due_date DESC', keepEmpty: ['description'] });

export const Submissions = defineModel('homework_submissions', {
  homeworkId: 'homework_id', studentId: 'student_id', submittedAt: 'submitted_at', content: 'content',
  fileName: 'file_name', score: 'score', teacherFeedback: 'teacher_feedback', gradedAt: 'graded_at',
  isLate: 'is_late', parentAcknowledged: 'parent_acknowledged', parentAcknowledgedAt: 'parent_acknowledged_at'
}, { order: 'submitted_at DESC', keepEmpty: ['content'] });

export const Messages = defineModel('messages', {
  senderId: 'sender_id', senderName: 'sender_name', senderRole: 'sender_role',
  recipientId: 'recipient_id', recipientName: 'recipient_name', recipientRole: 'recipient_role',
  studentId: 'student_id', subject: 'subject', body: 'body', sentAt: 'sent_at', isDraft: 'is_draft',
  hiddenByRecipient: 'hidden_by_recipient', downloadUrl: 'download_url', attachments: 'attachments', readAt: 'read_at'
}, { order: 'COALESCE(sent_at, created_at) DESC' });

export const Announcements = defineModel('announcements', {
  title: 'title', content: 'content', targetRole: 'target_role', publishedAt: 'published_at',
  authorName: 'author_name', isCorrective: 'is_corrective', correctedAnnouncementId: 'corrected_announcement_id'
}, { order: 'published_at DESC' });

export const AuditLogs = defineModel('audit_logs', {
  timestamp: 'created_at', userId: 'user_id', userName: 'user_name', userRole: 'user_role',
  action: 'action', entity: 'entity', entityId: 'entity_id', details: 'details'
}, { order: 'created_at DESC' });

export const Notifications = defineModel('notification_logs', {
  date: 'created_at', recipientName: 'recipient_name', recipientContact: 'recipient_contact',
  type: 'type', channel: 'channel', status: 'status', summary: 'summary'
}, { order: 'created_at DESC' });

export const Enrollments = defineModel('enrollments', {
  studentId: 'student_id', classId: 'class_id', academicYear: 'academic_year', status: 'status', enrolledAt: 'enrolled_at'
}, { order: 'enrolled_at DESC' });

export const Evaluations = defineModel('evaluations', {
  title: 'title', evalType: 'eval_type', classId: 'class_id', subjectId: 'subject_id', teacherId: 'teacher_id', roomId: 'room_id',
  date: 'eval_date', startTime: 'start_time', durationMinutes: 'duration_minutes', term: 'term', academicYear: 'academic_year',
  description: 'description'
}, { order: 'eval_date ASC, start_time ASC NULLS FIRST', keepEmpty: ['description'] });

export const SchoolEvents = defineModel('school_events', {
  title: 'title', eventType: 'event_type', startDate: 'start_date', endDate: 'end_date', classId: 'class_id',
  academicYear: 'academic_year', description: 'description'
}, { order: 'start_date ASC', keepEmpty: ['description'] });
