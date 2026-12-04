// Páginas de materias, tareas y calificaciones (docs/tareas-api.md).

export { SubjectsPage } from './SubjectsPage.jsx';
export { SubjectPage } from './SubjectPage.jsx';
export { SubmissionsPage } from './SubmissionsPage.jsx';
export { GradePage } from './GradePage.jsx';
export { GradebookPage } from './GradebookPage.jsx';

function Pending({ title }) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>Esta sección está en construcción.</p>
    </div>
  );
}

// Bloque 3 (vista del estudiante).
export const TaskPage = () => <Pending title="Tarea" />;
export const AgendaPage = () => <Pending title="Pendientes" />;
