const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/**
 * Détection de conflits (fonction pure, testable) — mêmes règles que l'application d'origine :
 * chevauchement horaire le même jour/année avec même enseignant, même salle ou même classe.
 * names : { teacher, room, class } pour des messages explicites.
 */
export function findScheduleConflict(existingSlots, slot, { ignoreId = null, names = {} } = {}) {
  const start = toMin(slot.startTime);
  const end = toMin(slot.endTime);
  if (start >= end) return "L'heure de début doit être antérieure à l'heure de fin.";
  for (const ex of existingSlots) {
    if (ex.id === ignoreId || ex.academicYear !== slot.academicYear || ex.dayOfWeek !== slot.dayOfWeek) continue;
    const overlaps = Math.max(start, toMin(ex.startTime)) < Math.min(end, toMin(ex.endTime));
    if (!overlaps) continue;
    const when = `${ex.dayOfWeek} ${ex.startTime}-${ex.endTime}`;
    if (ex.teacherId === slot.teacherId) return `Conflit d'enseignant : ${names.teacher || 'Cet enseignant'} est déjà en cours sur ce créneau (${when}).`;
    if (ex.roomId === slot.roomId) return `Conflit de salle : ${names.room || 'La salle'} est déjà occupée sur ce créneau (${when}).`;
    if (ex.classId === slot.classId) return `Conflit de classe : la classe ${names.class || ''} a déjà un cours programmé (${when}).`;
  }
  return null;
}
