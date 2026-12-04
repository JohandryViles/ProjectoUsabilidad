// Páginas de materias, tareas y calificaciones (docs/tareas-api.md).
// Fase 0: rutas reservadas. Cada bloque reemplaza su página.

function Pending({ title }) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>Esta sección está en construcción.</p>
    </div>
  );
}

export const SubjectsPage = () => <Pending title="Materias" />;
export const SubjectPage = () => <Pending title="Materia" />;
export const TaskPage = () => <Pending title="Tarea" />;
export const SubmissionsPage = () => <Pending title="Entregas" />;
export const GradePage = () => <Pending title="Calificar" />;
export const GradebookPage = () => <Pending title="Libro de calificaciones" />;
export const AgendaPage = () => <Pending title="Pendientes" />;
