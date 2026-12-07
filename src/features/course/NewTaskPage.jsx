import { useEffect, useRef, useState } from 'react';
import { CircleCheck, Inbox, Plus } from '../../components/icons.jsx';
import { materialHash, subjectHash, submissionsHash } from '../../hooks/useNavigation.js';
import { MaterialForm } from '../prepare/MaterialForm.jsx';
import { DueDate } from './shared.jsx';

/**
 * «Nueva tarea»: el docente pide un trabajo con instrucciones, fecha límite, nota o
 * rúbrica y modo de calificación. Por dentro es una actividad que recibe entregas
 * (docs/tareas-api.md), así que aparece también en la biblioteca y en la materia.
 */
export function NewTaskPage({ materiaId, materials, announce, onMaterialSaved }) {
  const [created, setCreated] = useState(null);
  const [round, setRound] = useState(0);
  const doneRef = useRef(null);

  const subjects = [...new Set(materials.map((m) => m.subject))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );

  // Al publicar, el foco va al título del aviso para que se lea lo que pasó.
  useEffect(() => {
    if (created) doneRef.current?.focus();
  }, [created]);

  if (created) {
    return (
      <section className="panel">
        <div className="step done-step">
          <h2 ref={doneRef} tabIndex={-1}>
            <CircleCheck size={22} /> «{created.title}» ya está publicada
          </h2>
          <div className="task-callout">
            <p>
              Los estudiantes ya pueden verla y entregarla. <DueDate dueAt={created.dueAt} />{' '}
              {created.gradingMode === 'ia'
                ? 'La IA propondrá la nota de cada entrega y tú la revisarás antes de publicarla.'
                : 'La calificarás tú; puedes pedir sugerencias a la IA.'}
            </p>
          </div>
          <div className="step-actions">
            <a className="button primary" href={submissionsHash(created.id)}>
              <Inbox size={16} /> Ver las entregas
            </a>
            <a className="button secondary" href={materialHash(created.id)}>
              Abrir la tarea
            </a>
            {created.materiaId && (
              <a className="button secondary" href={subjectHash(created.materiaId)}>
                Ir a la materia
              </a>
            )}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setCreated(null);
                setRound((r) => r + 1);
              }}
            >
              <Plus size={16} /> Crear otra tarea
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="panel" aria-label="Datos de la tarea">
      <div className="step">
        <MaterialForm
          key={round}
          taskMode
          initialMateriaId={materiaId ?? ''}
          subjects={subjects}
          announce={announce}
          submitLabel="Publicar tarea"
          onSaved={(saved, { partial } = {}) => {
            onMaterialSaved(saved);
            if (partial) return;
            setCreated(saved);
            announce(`Tarea «${saved.title}» publicada. Los estudiantes ya pueden entregarla.`);
          }}
        />
      </div>
    </section>
  );
}
