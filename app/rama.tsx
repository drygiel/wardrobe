import { Link } from 'react-router';
import { Icon } from '@/editor/icons';
import { FrameShowcase } from '@/components/FrameShowcase';
import Showcase from '@/sections/Showcase';
import CutList from '@/sections/CutList';
import LedSection from '@/sections/LedSection';
import Footer from '@/sections/Footer';
import Meta from '@/sections/Meta';
import NextPage from '@/sections/NextPage';
import { measure } from '@/home/layers';
import { COUNTS, pageAt, SIZE } from '@/site';

// The measuring page with the frame alone, seen from the front left: its dowels and the strips in its grooves stay,
// the strips that lie on interior boards are switched off one by one
const FRAME_MEASURE = `${measure('frame', 'dowels', 'led')}&off=LED_B_Shelf-02,LED_B_Side-L,LED_B_Side-R,LED_C_Side-R-Lower,LED_D_Side-R&pos=3.107,2.563,2.306&target=-0.463,1.283,-0.335`;

export default function RamaPage() {
  return (
    <>
      <Meta page={pageAt('/rama')} />
      <Showcase
        current="/rama"
        heading={
          <>
            Rama szafy:{' '}
            <Link className="mention" to="#zamowienie">
              {COUNTS.framePieces} formatek
            </Link>{' '}
            z trzech płyt dębowych.
          </>
        }
        facts={
          <>
            Płyty 3000 × 620 × 40 mm.{' '}
            <Link className="mention" to="#led">
              Frezy pod LED
            </Link>{' '}
            i ścięcia 45°.
          </>
        }
        hint="Przeciągnij, aby obrócić."
        actions={
          <>
            <Link className="btn" to={FRAME_MEASURE}>
              <Icon name="measure" />
              Zmierz ramę
            </Link>
            <Link className="btn" to="#rozkroj">
              Rozłóż na płyty
              <Icon name="down" />
            </Link>
          </>
        }
        id="rozkroj"
        label="Z płyty do ramy"
        chapters={[
          {
            title: 'Trzy płyty z litego dębu',
            text: (
              <>
                Cała rama mieści się na{' '}
                <Link className="mention" to="#zamowienie">
                  trzech płytach 3000 × 620 × 40 mm
                </Link>
                . Rozbieramy ją od lewego boku, formatka po formatce, i odkładamy każdą tam, skąd została wycięta.
              </>
            ),
          },
          {
            title: `Rozkrój na ${COUNTS.framePieces} formatek`,
            text: (
              <>
                Formatki ułożone tak, żeby zostało jak najmniej odpadu. Między listwami 5 mm na rzaz. Każda ma{' '}
                <Link className="mention" to="#zamowienie">
                  swój kod, od P01 do P15
                </Link>
                .
              </>
            ),
          },
          {
            title: 'Montaż od prawej ściany',
            text: (
              <>
                Najpierw słupki i poprzeczki szafy D przy prawej ścianie, potem wieńce dolne. Wieńce górne z{' '}
                <Link className="mention" to="/plan">
                  wnęką C
                </Link>{' '}
                skręca się na podłodze i wsuwa w prawo na podporach. Lewy bok zamyka ramę na końcu, wsuwany od lewej.
              </>
            ),
          },
          {
            title: `Rama ${SIZE.height} mm do sufitu`,
            text: (
              <>
                <Link className="mention" to="#led">
                  Frezy pod LED
                </Link>{' '}
                i ścięcia 45° składają się w jedną ramę. Wymiary i otwory każdej formatki są niżej, w liście do stolarni.
              </>
            ),
            link: { to: '#zamowienie', label: 'Lista do stolarni' },
          },
        ]}
        scene={progress => <FrameShowcase progress={progress} />}
      />
      <main>
        <CutList />
        <LedSection />
        <NextPage after="/rama" />
      </main>
      <Footer />
    </>
  );
}
