import { Component, type ReactNode, Suspense, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Canvas } from '@react-three/fiber';
import cn from 'classnames';
import { renderLarge } from '@/assets';
import Ready from '@/components/Ready';
import Footer from '@/sections/Footer';
import Meta from '@/sections/Meta';
import NextPage from '@/sections/NextPage';
import SiteNav from '@/sections/SiteNav';
import { pageAt, SIZE } from '@/site';
import RoomScene, { type ViewId, VIEWS } from '@/pokoj/RoomScene';
import styles from '@/pokoj/Pokoj.module.scss';

// The room in Szafa4.blend (object Room without the hall), in millimetres
const ROOM = { width: 3985, depth: 3640, height: 2785 };
const metres = (mm: number) => (mm / 1000).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const AREA = ((ROOM.width * ROOM.depth) / 1e6).toLocaleString('pl-PL', { maximumFractionDigits: 1 });

// Without WebGL the scene cannot start; a render of the room stands in for it
class NoWebGL extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <img className={styles.still} src={renderLarge(16)} alt="" /> : this.props.children;
  }
}

const FACTS = [
  { value: `${AREA} m²`, label: `Pokój ${metres(ROOM.width)} × ${metres(ROOM.depth)} m` },
  { value: `${metres(SIZE.width)} m`, label: `Szafy na ${metres(ROOM.width)} m ściany` },
  { value: `${metres(ROOM.height)} m`, label: `Do sufitu; szafa ma ${metres(SIZE.height)} m` },
];

export default function PokojPage() {
  const [view, setView] = useState<ViewId>('room');
  const [ready, setReady] = useState(false);
  const intro = useRef(true);

  return (
    <>
      <Meta page={pageAt('/pokoj')} />
      <main>
        <section className={cn(styles.stage, { [styles.ready]: ready })} aria-labelledby="pokoj-h">
          <div className={styles.canvas} aria-hidden="true">
            <NoWebGL>
              <Canvas shadows dpr={[1, 1.75]} frameloop="demand" camera={{ fov: 60, near: 0.05, far: 60, position: [-2, 7, 2] }}>
                <Suspense fallback={null}>
                  <RoomScene view={view} intro={intro} />
                  <Ready onReady={setReady} />
                </Suspense>
              </Canvas>
            </NoWebGL>
          </div>
          <SiteNav current="/pokoj" halo />
          {!ready && (
            <p className="loading" role="status">
              Ładuję pokój
            </p>
          )}

          <div className={styles.intro}>
            <p className={styles.kicker}>Szafa na swoim miejscu</p>
            <h1 id="pokoj-h">Pokój</h1>
            <p>
              Cała ściana od podłogi do sufitu, obok okna. Obróć widok, żeby obejść szafę, albo spójrz na pokój z góry.
            </p>
          </div>

          <div className={styles.views} role="group" aria-label="Widok">
            {(Object.keys(VIEWS) as ViewId[]).map(id => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
                {VIEWS[id].label}
              </button>
            ))}
          </div>
        </section>

        <section className={styles.facts} aria-label="Pokój w liczbach">
          <dl>
            {FACTS.map(fact => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
          <p>
            Model pokoju pochodzi z tej samej sceny Blendera co szafa. Rendery z prawdziwym światłem są w{' '}
            <Link className="link" to="/galeria">
              galerii
            </Link>
            , wymiary szafy na{' '}
            <Link className="link" to="/plan">
              planie
            </Link>
            .
          </p>
        </section>

        <NextPage after="/pokoj" />
      </main>
      <Footer />
    </>
  );
}
