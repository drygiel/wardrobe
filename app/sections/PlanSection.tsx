import { Suspense, useState } from 'react';
import cn from 'classnames';
import { PlanDrawing, type PlanView } from '@/components/PlanDrawing';
import { useReveal } from '@/hooks/useReveal';
import { SIZE } from '@/site';
import styles from './PlanSection.module.scss';

export type PlanRow = { view: PlanView; name: string; value: string; text: string; href?: string };

const ROWS: PlanRow[] = [
  { view: 'front', name: 'Widok z przodu', value: `${SIZE.width} × ${SIZE.height} mm`, text: 'Bez frontów. Podział na regał A z komodą, szafę B, wnękę C i szafę D. Paski LED w kolorze.' },
  { view: 'side', name: 'Widok z boku', value: `${SIZE.depthOverall} × ${SIZE.height} mm`, text: `Głębokość ramy ${SIZE.depth} mm, z uchwytami razem ${SIZE.depthOverall} mm.` },
  { view: 'top', name: 'Widok z góry', value: `${SIZE.width} × ${SIZE.depthOverall} mm`, text: 'Wieńce, regał A, płytsza komoda i linia frontów z uchwytami.' },
  { view: 'A', name: 'Regał A z komodą', value: '920 mm', text: 'Otwarte półki szerokości 408 mm, pod nimi komoda z czterema szufladami.' },
  { view: 'B', name: 'Szafa B', value: '1226 mm', text: 'Półki górne i siedem szuflad pod nimi.' },
  { view: 'C', name: 'Wnęka C', value: '360 mm', text: 'Cztery półki, drzwi dolne na zawiasach i LED nad wnęką.' },
  { view: 'D', name: 'Szafa D', value: '694 mm', text: 'Półki, małe półki boczne i LED z prawej.' },
];

type Props = { id?: string; title?: string; rows?: PlanRow[]; caption?: string };

export default function PlanSection({ id = 'plan', title = 'Rysunek techniczny', rows = ROWS, caption }: Props) {
  const [active, setActive] = useState(rows[0].view);
  const listRef = useReveal<HTMLDivElement>();
  const current = rows.find(r => r.view === active)!;

  return (
    <section id={id} className={styles.plan} aria-labelledby={`${id}-h`}>
      <figure className={styles.figure}>
        <Suspense fallback={<div className={styles.loading} />}>
          <PlanDrawing view={active} />
        </Suspense>
        <figcaption>{caption ?? `${current.name}. Wymiary w milimetrach, z modelu 3D.`}</figcaption>
      </figure>

      <div ref={listRef} className={styles.list}>
        <h2 id={`${id}-h`}>{title}</h2>
        <ul>
          {rows.map(row => (
            <li key={row.view} className={cn({ [styles.on]: row.view === active })}>
              <button aria-pressed={row.view === active} onMouseEnter={() => setActive(row.view)} onFocus={() => setActive(row.view)} onClick={() => setActive(row.view)}>
                <span className={styles.name}>{row.name}</span>
                <span className={styles.value}>{row.value}</span>
              </button>
              <p>{row.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
