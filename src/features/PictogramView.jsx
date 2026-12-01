import { Fragment, useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { ErrorMessage } from './common.jsx';

/**
 * Texto acompañado de pictogramas de ARASAAC (RF-17). La palabra se muestra
 * siempre debajo del pictograma, por eso la imagen es decorativa (alt="").
 */
export function PictogramText({ text }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    api(`/pictograms?text=${encodeURIComponent(text)}`)
      .then((result) => active && setData(result))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [text]);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!data) return <p className="field-hint">Cargando pictogramas…</p>;
  return (
    <figure className="pictogram-figure">
      <p className="pictogram-text">
        {data.tokens.map((token, i) => (
          <Fragment key={i}>
            {token.pictogram ? (
              <span className="picto">
                <img src={token.pictogram.url} alt="" width="72" height="72" loading="lazy" />
                <span>{token.word}</span>
              </span>
            ) : (
              <span className="picto-plain">{token.word}</span>
            )}{' '}
          </Fragment>
        ))}
      </p>
      <figcaption>
        <a href={data.attribution.url} target="_blank" rel="noreferrer">
          {data.attribution.text}
        </a>
      </figcaption>
    </figure>
  );
}
