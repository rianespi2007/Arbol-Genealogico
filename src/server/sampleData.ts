import { randomUUID } from 'node:crypto';

export function buildSampleFamilyDataset(createdByUserId: string) {
  const founderId = randomUUID();
  const matriarchId = randomUUID();
  const daughterId = randomUUID();
  const sonInLawId = randomUUID();
  const sonId = randomUUID();
  const granddaughterId = randomUUID();
  const grandsonId = randomUUID();

  const persons = [
    {
      id: founderId,
      first_name: 'Don Aurelio',
      last_name: 'Mendoza Navarro',
      gender: 'male',
      birth_date: '1938-05-14',
      birth_place: 'Villa de Leyva, Boyacá',
      death_date: '2016-11-02',
      death_place: 'Tunja, Boyacá',
      is_living: false,
      avatar_url: '/src/assets/images/sample_founder_portrait_1795891153005.jpg',
      biography:
        'Maestro ebanista y cronista aficionado. Fundó el taller familiar en 1964 y conservó las primeras cartas manuscritas de los abuelos.',
      notes: 'Registro de ejemplo eliminable.',
      is_sample: true,
      created_by: createdByUserId,
    },
    {
      id: matriarchId,
      first_name: 'Doña Carmen',
      last_name: 'Salazar de Mendoza',
      gender: 'female',
      birth_date: '1942-09-22',
      birth_place: 'Chiquinquirá, Boyacá',
      death_date: null,
      death_place: null,
      is_living: true,
      avatar_url: '/src/assets/images/sample_matriarch_portrait_1795891153022.jpg',
      biography:
        'Guardiana de las recetas familiares, la huerta de olivos y la memoria oral de cuatro generaciones.',
      notes: 'Registro de ejemplo eliminable.',
      is_sample: true,
      created_by: createdByUserId,
    },
    {
      id: daughterId,
      first_name: 'Lucía',
      last_name: 'Mendoza Salazar',
      gender: 'female',
      birth_date: '1970-03-19',
      birth_place: 'Tunja, Boyacá',
      death_date: null,
      death_place: null,
      is_living: true,
      avatar_url: '/src/assets/images/sample_heir_portrait_1795891153239.jpg',
      biography:
        'Arquitecta restauradora dedicada a preservar la casona familiar y digitalizar el álbum fotográfico de los abuelos.',
      notes: 'Registro de ejemplo eliminable.',
      is_sample: true,
      created_by: createdByUserId,
    },
    {
      id: sonInLawId,
      first_name: 'Martín',
      last_name: 'Cárdenas Ruiz',
      gender: 'male',
      birth_date: '1968-12-10',
      birth_place: 'Bogotá',
      death_date: null,
      death_place: null,
      is_living: true,
      avatar_url: null,
      biography: 'Ingeniero agrónomo, apasionado por la historia regional y la fotografía documental.',
      notes: 'Registro de ejemplo eliminable.',
      is_sample: true,
      created_by: createdByUserId,
    },
    {
      id: sonId,
      first_name: 'Joaquín',
      last_name: 'Mendoza Salazar',
      gender: 'male',
      birth_date: '1974-07-08',
      birth_place: 'Tunja, Boyacá',
      death_date: null,
      death_place: null,
      is_living: true,
      avatar_url: null,
      biography: 'Médico rural y músico aficionado de tiple y guitarra.',
      notes: 'Registro de ejemplo eliminable.',
      is_sample: true,
      created_by: createdByUserId,
    },
    {
      id: granddaughterId,
      first_name: 'Sofía',
      last_name: 'Cárdenas Mendoza',
      gender: 'female',
      birth_date: '2001-12-18',
      birth_place: 'Bogotá',
      death_date: null,
      death_place: null,
      is_living: true,
      avatar_url: null,
      biography: 'Historiadora y promotora del archivo digital familiar entre los nietos.',
      notes: 'Registro de ejemplo eliminable.',
      is_sample: true,
      created_by: createdByUserId,
    },
    {
      id: grandsonId,
      first_name: 'Mateo',
      last_name: 'Cárdenas Mendoza',
      gender: 'male',
      birth_date: '2006-04-03',
      birth_place: 'Bogotá',
      death_date: null,
      death_place: null,
      is_living: true,
      avatar_url: null,
      biography: 'Estudiante de diseño industrial y aprendiz de ebanistería en el taller del abuelo.',
      notes: 'Registro de ejemplo eliminable.',
      is_sample: true,
      created_by: createdByUserId,
    },
  ];

  const parentChildRelations = [
    { parent_id: founderId, child_id: daughterId, relation_role: 'father', is_sample: true },
    { parent_id: matriarchId, child_id: daughterId, relation_role: 'mother', is_sample: true },
    { parent_id: founderId, child_id: sonId, relation_role: 'father', is_sample: true },
    { parent_id: matriarchId, child_id: sonId, relation_role: 'mother', is_sample: true },
    { parent_id: daughterId, child_id: granddaughterId, relation_role: 'mother', is_sample: true },
    { parent_id: sonInLawId, child_id: granddaughterId, relation_role: 'father', is_sample: true },
    { parent_id: daughterId, child_id: grandsonId, relation_role: 'mother', is_sample: true },
    { parent_id: sonInLawId, child_id: grandsonId, relation_role: 'father', is_sample: true },
  ];

  const unions = [
    {
      partner_a_id: founderId,
      partner_b_id: matriarchId,
      union_type: 'marriage',
      status: 'widowed',
      start_date: '1966-08-20',
      end_date: '2016-11-02',
      location: 'Villa de Leyva',
      notes: 'Cincuenta años de matrimonio celebrados en el patio de los olivos.',
      is_sample: true,
    },
    {
      partner_a_id: daughterId,
      partner_b_id: sonInLawId,
      union_type: 'marriage',
      status: 'active',
      start_date: '1998-06-12',
      end_date: null,
      location: 'Tunja',
      notes: 'Matrimonio celebrado en la casa solariega.',
      is_sample: true,
    },
  ];

  const storyId1 = randomUUID();
  const storyId2 = randomUUID();

  const stories = [
    {
      id: storyId1,
      title: 'Construcción de la casona de piedra y el patio de los olivos',
      category: 'milestone',
      event_date: '1967-04-15',
      location: 'Villa de Leyva, Boyacá',
      summary: 'Aurelio y Carmen levantaron la casa familiar con piedra tallada y vigas de roble.',
      content:
        'Durante el verano de 1967, con ayuda de vecinos y tíos, Don Aurelio y Doña Carmen terminaron las vigas del corredor principal y plantaron los primeros tres olivos en el patio central, lugar donde hasta hoy se reúne toda la familia cada diciembre.',
      cover_url: '/src/assets/images/sample_family_estate_1795891154858.jpg',
      is_sample: true,
      created_by: createdByUserId,
    },
    {
      id: storyId2,
      title: 'El cuaderno azul de recetas y cartas de 1972',
      category: 'anecdote',
      event_date: '1972-10-08',
      location: 'Tunja, Boyacá',
      summary: 'Anécdota sobre cómo se salvó el recetario manuscrito durante una mudanza lluviosa.',
      content:
        'En medio de una tormenta de octubre, Doña Carmen protegió dentro de una lata de galletas el cuaderno azul donde anotaba tanto las recetas de amasijos como las fechas exactas de bautizo y nacimiento de sobrinos y nietos.',
      cover_url: null,
      is_sample: true,
      created_by: createdByUserId,
    },
  ];

  const storyMembers = [
    { story_id: storyId1, person_id: founderId },
    { story_id: storyId1, person_id: matriarchId },
    { story_id: storyId1, person_id: daughterId },
    { story_id: storyId2, person_id: matriarchId },
    { story_id: storyId2, person_id: sonId },
  ];

  const mediaId1 = randomUUID();
  const mediaId2 = randomUUID();

  const mediaAssets = [
    {
      id: mediaId1,
      title: 'Patio de la casona familiar en la tarde',
      description: 'Fotografía documental de la casa solariega y la mesa familiar en el corredor.',
      media_type: 'photo',
      storage_path: null,
      file_url: '/src/assets/images/sample_family_estate_1795891154858.jpg',
      mime_type: 'image/jpeg',
      captured_date: '2014-08-19',
      location: 'Villa de Leyva',
      story_id: storyId1,
      is_sample: true,
      uploaded_by: createdByUserId,
    },
    {
      id: mediaId2,
      title: 'Retrato de Don Aurelio en su estudio',
      description: 'Retrato formal conservado en el álbum principal.',
      media_type: 'photo',
      storage_path: null,
      file_url: '/src/assets/images/sample_founder_portrait_1795891153005.jpg',
      mime_type: 'image/jpeg',
      captured_date: '2012-05-14',
      location: 'Tunja',
      story_id: null,
      is_sample: true,
      uploaded_by: createdByUserId,
    },
  ];

  const mediaMembers = [
    { media_id: mediaId1, person_id: matriarchId },
    { media_id: mediaId1, person_id: daughterId },
    { media_id: mediaId1, person_id: grandsonId },
    { media_id: mediaId2, person_id: founderId },
  ];

  return {
    persons,
    parentChildRelations,
    unions,
    stories,
    storyMembers,
    mediaAssets,
    mediaMembers,
  };
}
