import { useId, useState } from 'react';
import { MaterialPage } from './MaterialPage.jsx';

/** Vista de clase: elige una clase y la muestra como la ve un estudiante. */
export function ClassroomPage({ materials, defaultPictograms = false }) {
  const selectId = useId();
  const [materialId, setMaterialId] = useState(materials[0]?.id ?? '');
  const current = materials.some((m) => m.id === materialId) ? materialId : materials[0]?.id;

  if (!current) return <p role="status">Todavía no hay materiales publicados.</p>;

  return (
    <div className="classroom-page">
      <div className="field narrow-field">
        <label htmlFor={selectId}>Clase</label>
        <select
          id={selectId}
          value={current}
          onChange={(event) => setMaterialId(event.target.value)}
        >
          {materials.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title} · {item.subject}
            </option>
          ))}
        </select>
      </div>
      <MaterialPage
        key={current}
        materialId={current}
        defaultPictograms={defaultPictograms}
        embedded
      />
    </div>
  );
}
