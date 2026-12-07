import type { Metadata } from 'next';
import Link from '@/components/Link';
import Breadcrumbs from '@/components/Breadcrumbs';
import { getMeta, lastCompleteYear } from '@/lib/data';
import { deFor, fmtDateRo, fmtDateTimeRo, fmtDec, fmtInt } from '@/lib/format';
import { getSectorLive, type OngoingGroup, type SectorLive } from '@/lib/sector-live';
import { faqJsonLd, JsonLd } from '@/lib/seo';

export const dynamic = 'error';

const SECTOR_IDS = [1, 2, 3, 4, 5, 6];

/** Names shown inline per announcement before the rest folds into <details>. */
const PTS_SHOWN = 6;

/** One Termoenergetica announcement, tagged with its sector for the city table. */
interface CityGroup extends OngoingGroup {
  sector: number;
}

interface CityLive {
  bySector: { id: number; live: SectorLive }[];
  /** Announcement groups across all sectors: avarie first, then newest start first. */
  groups: CityGroup[];
  /** Ongoing episode count across all sectors. */
  n: number;
  avarii: number;
  programate: number;
  /** Sectors with at least one ongoing episode, ascending. */
  affectedSectors: number[];
  /** Announced restore terms across all ongoing announcements, sorted. */
  restoreTerms: string[];
}

function getCityLive(lcy: number): CityLive {
  const bySector = SECTOR_IDS.map((id) => ({ id, live: getSectorLive(id, lcy) }));
  const ongoing = bySector.flatMap(({ live }) => live.ongoing);
  const groups: CityGroup[] = bySector
    .flatMap(({ id, live }) => live.groups.map((g) => ({ ...g, sector: id })))
    .sort((a, b) => {
      const aAvarie = a.cause_class === 'avarie' ? 0 : 1;
      const bAvarie = b.cause_class === 'avarie' ? 0 : 1;
      if (aAvarie !== bAvarie) return aAvarie - bAvarie;
      return b.start.localeCompare(a.start);
    });
  return {
    bySector,
    groups,
    n: ongoing.length,
    avarii: ongoing.filter((o) => o.cause_class === 'avarie').length,
    programate: ongoing.filter((o) => o.cause_class === 'programat').length,
    affectedSectors: bySector.filter((s) => s.live.ongoing.length > 0).map((s) => s.id),
    restoreTerms: bySector
      .flatMap(({ live }) => live.groups.map((g) => g.remediere_last))
      .filter((t): t is string => t !== null)
      .sort(),
  };
}

/** "o întrerupere" / "3 întreruperi" / "21 de întreruperi". */
function fmtIntreruperi(n: number): string {
  if (n === 1) return 'o întrerupere';
  if (n >= 20) return `${fmtInt(n)} de întreruperi`;
  return `${n} întreruperi`;
}

/** "un punct termic" / "3 puncte termice" / "56 de puncte termice". */
function fmtPuncteTermice(n: number): string {
  if (n === 1) return 'un punct termic';
  if (deFor(n)) return `${fmtInt(n)} de puncte termice`;
  return `${n} puncte termice`;
}

/** Median avarie duration for prose: "sub o oră" / "9 ore" / "2,5 zile". */
function fmtDurata(hours: number): string {
  if (hours < 1) return 'sub o oră';
  if (hours < 48) {
    const h = Math.round(hours);
    if (h === 1) return 'o oră';
    if (h >= 20) return `${fmtInt(h)} de ore`;
    return `${h} ore`;
  }
  return `${fmtDec(hours / 24)} zile`;
}

/** "în Sectorul 4" / "în sectoarele 2, 3 și 6". */
function fmtSectorList(ids: number[]): string {
  if (ids.length === 1) return `în Sectorul ${ids[0]}`;
  return `în sectoarele ${ids.slice(0, -1).join(', ')} și ${ids[ids.length - 1]}`;
}

/**
 * First sentence of the page and of the meta description context — dated
 * city-wide status. Cause wording mirrors app/sector/[id]/page.tsx: planned or
 * unclassified episodes are never called "avarie".
 */
function statusSentence(c: CityLive, dataThrough: string): string {
  const date = fmtDateRo(dataThrough);
  if (c.n === 0) {
    return `La ${date}, Termoenergetica nu anunța nicio avarie sau oprire de apă caldă în curs în București.`;
  }
  let detail = '';
  if (c.n === 1) {
    detail =
      c.avarii === 1
        ? ' (avarie)'
        : c.programate === 1
          ? ' (oprire programată)'
          : ' (cauză neprecizată în anunț)';
  } else if (c.avarii === c.n) {
    detail = ', toate din avarii';
  } else if (c.avarii === 0) {
    detail = c.programate === c.n ? ', toate opriri programate' : ', niciuna anunțată ca avarie';
  } else {
    detail = `, dintre care ${c.avarii} din avarii`;
  }
  return `La ${date}, Termoenergetica anunța ${fmtIntreruperi(c.n)} de apă caldă în curs în București${detail}, ${fmtSectorList(c.affectedSectors)}.`;
}

/**
 * Only the restoration term Termoenergetica announced — an operator estimate,
 * never a forecast of our own. Empty string when nothing is ongoing.
 */
function restoreSentence(c: CityLive): string {
  if (c.n === 0) return '';
  if (c.restoreTerms.length === 0) {
    return 'Anunțurile în curs nu precizau un termen de restabilire; doar Termoenergetica anunță când revine apa caldă.';
  }
  const first = c.restoreTerms[0];
  const last = c.restoreTerms[c.restoreTerms.length - 1];
  const when =
    first === last
      ? fmtDateTimeRo(last)
      : `între ${fmtDateTimeRo(first)} și ${fmtDateTimeRo(last)}, în funcție de punctul termic`;
  return `Termenul de restabilire anunțat de Termoenergetica era ${when}. E o estimare a operatorului, nu o garanție.`;
}

/** Short status for the meta description, same cause wording as the body. */
function metaStatus(c: CityLive): string {
  if (c.n === 0) return 'nicio avarie sau oprire anunțată în curs';
  if (c.n === 1) {
    if (c.avarii === 1) return 'o avarie în curs';
    return c.programate === 1
      ? 'o oprire programată în curs'
      : 'o întrerupere în curs, cauză neprecizată în anunț';
  }
  if (c.avarii === c.n) return `${fmtIntreruperi(c.n)} în curs, toate din avarii`;
  if (c.avarii === 0) {
    return c.programate === c.n
      ? `${fmtIntreruperi(c.n)} în curs, toate opriri programate`
      : `${fmtIntreruperi(c.n)} în curs, niciuna anunțată ca avarie`;
  }
  return `${fmtIntreruperi(c.n)} în curs, dintre care ${c.avarii} din avarii`;
}

// Title + layout suffix "| Fără Apă Caldă" = 56 chars. Leads with the
// searcher's own wording ("termoenergetica avarii") and answers it with the
// dated status from the last nightly build, same pattern as the sector pages.
// Candidates fall back to fit 160 chars.
export async function generateMetadata(): Promise<Metadata> {
  const meta = getMeta();
  const city = getCityLive(lastCompleteYear());
  const date = fmtDateRo(meta.data_through);
  const lead = `Avarii Termoenergetica în București, la ${date}: ${metaStatus(city)}`;
  const candidates =
    city.n > 0
      ? [
          `${lead}, cu punctele termice afectate și termenul de restabilire anunțat, pe sectoare.`,
          `${lead}, grupate pe anunț și pe sector.`,
          `${lead}.`,
        ]
      : [
          `${lead}. Lista opririlor în curs, pe anunț și pe sector, arhivată zilnic din anunțurile publice.`,
          `${lead}. Lista opririlor în curs, pe anunț și pe sector.`,
          `${lead}.`,
        ];
  const description =
    candidates.find((c) => [...c].length <= 160) ?? candidates[candidates.length - 1];
  return {
    title: 'Avarii Termoenergetica azi în București',
    description,
    alternates: { canonical: '/avarii' },
  };
}

export default function AvariiPage() {
  const meta = getMeta();
  const lcy = lastCompleteYear();
  const city = getCityLive(lcy);

  const status = statusSentence(city, meta.data_through);
  const restore = restoreSentence(city);
  const date = fmtDateRo(meta.data_through);

  // Range of per-sector median avarie durations in lcy, for the FAQ (never a
  // promise — explicitly labeled as historical medians).
  const medians = city.bySector
    .map(({ id, live }) => ({ id, h: live.medianAvarieHours }))
    .filter((m): m is { id: number; h: number } => m.h !== null)
    .sort((a, b) => a.h - b.h);
  const medianClause =
    medians.length >= 2
      ? ` Orientativ: în ${lcy}, durata mediană a unui episod de avarie încheiat a fost între ` +
        `${fmtDurata(medians[0].h)} (Sectorul ${medians[0].id}) și ` +
        `${fmtDurata(medians[medians.length - 1].h)} (Sectorul ${medians[medians.length - 1].id}).`
      : '';

  // FAQ answers are plain strings so the FAQPage JSON-LD matches the visible
  // text exactly; links live outside the answers (same rule as the sector pages).
  const faq: { question: string; answer: string }[] = [
    {
      question: 'Unde publică Termoenergetica lista avariilor?',
      answer:
        `Termoenergetica, compania municipală care a preluat în 2019 activitatea RADET, publică ` +
        `avariile și opririle pe pagina de funcționare a sistemului de termoficare de pe cmteb.ro, ` +
        `pe sectoare: punctele termice afectate, cauza și termenul estimat de restabilire. ` +
        `Fără Apă Caldă arhivează aceste anunțuri o dată pe noapte și le arată pe această pagină, ` +
        `grupate pe anunț și pe sector.`,
    },
    {
      question: 'Când se repară avaria și revine apa caldă?',
      answer:
        (city.n > 0
          ? `Doar Termoenergetica anunță când revine apa caldă. ${restore}`
          : `Doar Termoenergetica anunță când revine apa caldă, iar la ${date} nu era anunțată nicio întrerupere în curs, deci nici vreun termen de restabilire.`) +
        medianClause,
    },
    {
      question: 'Care e diferența dintre avarie și oprire programată?',
      answer:
        `O avarie e o defecțiune neplanificată în rețea; o oprire programată e o lucrare anunțată ` +
        `dinainte de Termoenergetica. Ambele opresc apa caldă și ambele apar în lista de pe ` +
        `această pagină, marcate distinct. Presiunea sau temperatura scăzută („deficiențele”) nu ` +
        `sunt opriri și se numără separat pe acest site.`,
    },
    {
      question: 'Blocul meu nu are apă caldă, dar nu apare în niciun anunț. De ce?',
      answer:
        `Datele de aici se actualizează o dată pe noapte, deci un anunț de azi poate apărea abia ` +
        `la următoarea actualizare. În plus, Termoenergetica raportează la nivel de punct termic, ` +
        `nu de bloc, iar o problemă din instalația blocului nu apare deloc în anunțuri. Verifică ` +
        `anunțurile pe cmteb.ro sau sună la dispeceratul sectorului ori la TELVERDE 0800.820.002.`,
    },
    {
      question: 'Acest site este al Termoenergetica?',
      answer:
        `Nu. Fără Apă Caldă este un proiect independent care arhivează și organizează anunțurile ` +
        `publice Termoenergetica; nu este afiliat cu compania sau cu Primăria și nu preia ` +
        `sesizări. Pentru sesizări folosește numerele oficiale ale companiei.`,
    },
  ];

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <Breadcrumbs
        items={[
          { name: 'Acasă', href: '/' },
          { name: 'Avarii azi', href: '/avarii' },
        ]}
      />
      {/* "azi" is a topic label; the dated line below says how fresh the data is
          (same convention as the sector pages). */}
      <h1 className="mt-6 font-display text-3xl font-bold">
        Avarii Termoenergetica azi: apă caldă oprită în București
      </h1>
      <p className="mt-2 text-sm text-ink-soft">
        Ultima actualizare: <time dateTime={meta.data_through}>{date}</time>, din anunțurile
        publice Termoenergetica. Proiect independent, neafiliat cu Termoenergetica sau PMB.
      </p>

      {/* Answer-first: dated city-wide status + announced restore term. */}
      <p className="mt-4 max-w-2xl leading-relaxed">
        {status}
        {restore !== '' ? ` ${restore}` : ''} Mai jos: fiecare anunț în curs, punctele termice
        afectate și situația pe sectoare.
      </p>

      <section className="mt-10">
        <h2 className="hairline-b pb-2 font-display text-xl font-bold">
          Întreruperile în curs, grupate pe anunț
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed">
          Un rând = un anunț Termoenergetica (aceeași cauză, același început și același termen de
          restabilire); o oprire care afectează zeci de puncte termice deodată apare pe un singur
          rând. Avariile sunt primele. Anunțul original e pe{' '}
          <a
            href="https://www.cmteb.ro/functionare_sistem_termoficare.php"
            className="underline"
            rel="nofollow"
          >
            pagina de funcționare a termoficării
          </a>
          .
        </p>
        {city.groups.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="mt-3 w-full border-collapse text-sm tnum">
              <thead>
                <tr className="hairline-b text-left text-xs text-ink-soft">
                  <th scope="col" className="py-2 pr-3 font-normal">Sector</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Cauză</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Început</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Termen anunțat de Termoenergetica</th>
                  <th scope="col" className="py-2 font-normal">Puncte termice afectate</th>
                </tr>
              </thead>
              <tbody>
                {city.groups.map((g) => {
                  const shown = g.pts.slice(0, PTS_SHOWN);
                  const rest = g.pts.slice(PTS_SHOWN);
                  return (
                    <tr
                      key={`${g.sector}|${g.cause_class}|${g.start}|${g.remediere_last ?? ''}`}
                      className="hairline-b align-baseline"
                    >
                      <td className="py-2 pr-3 whitespace-nowrap font-sans">
                        <Link href={`/sector/${g.sector}`} className="underline">
                          Sector {g.sector}
                        </Link>
                      </td>
                      <td
                        className={`py-2 pr-3 whitespace-nowrap ${g.cause_class === 'avarie' ? 'text-avarie' : g.cause_class === 'programat' ? 'text-programat' : 'text-ink-soft'}`}
                      >
                        {g.cause_class === 'avarie'
                          ? 'avarie'
                          : g.cause_class === 'programat'
                            ? 'programat'
                            : 'neclasificat'}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">{fmtDateTimeRo(g.start)}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {g.remediere_last !== null ? fmtDateTimeRo(g.remediere_last) : '—'}
                      </td>
                      <td className="min-w-[14rem] py-2 font-sans">
                        {g.pts.length === 1 ? (
                          <>
                            <Link href={`/punct-termic/${g.pts[0].slug}`} className="hover:underline">
                              {g.pts[0].name}
                            </Link>
                            {g.pts[0].streets.length > 0 ? (
                              <span className="text-ink-soft"> ({g.pts[0].streets.join(', ')})</span>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <span className="text-ink-soft">{fmtPuncteTermice(g.pts.length)}: </span>
                            {shown.map((p, i) => (
                              <span key={p.slug}>
                                <Link href={`/punct-termic/${p.slug}`} className="hover:underline">
                                  {p.name}
                                </Link>
                                {i < shown.length - 1 || rest.length > 0 ? ', ' : ''}
                              </span>
                            ))}
                            {rest.length > 0 ? (
                              <details className="mt-1">
                                <summary className="cursor-pointer text-xs text-ink-soft">
                                  și încă {fmtPuncteTermice(rest.length)} — vezi lista
                                </summary>
                                <p className="mt-1 leading-relaxed">
                                  {rest.map((p, i) => (
                                    <span key={p.slug}>
                                      <Link href={`/punct-termic/${p.slug}`} className="hover:underline">
                                        {p.name}
                                      </Link>
                                      {i < rest.length - 1 ? ', ' : ''}
                                    </span>
                                  ))}
                                </p>
                              </details>
                            ) : null}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 max-w-2xl text-sm leading-relaxed">
            Nicio avarie sau oprire în curs anunțată la {date}. Dacă blocul tău nu are apă caldă,{' '}
            <Link href="/cauta" className="underline">
              caută strada ta
            </Link>{' '}
            ca să vezi punctul termic care o deservește, sau verifică anunțurile oficiale pe{' '}
            <a href="https://www.cmteb.ro" className="underline" rel="nofollow">
              cmteb.ro
            </a>
            .
          </p>
        )}
        <p className="mt-3 text-xs text-ink-soft">
          Actualizat o dată pe noapte din anunțurile publice Termoenergetica. O avarie apărută azi
          poate intra pe listă abia la următoarea actualizare.
        </p>
      </section>

      <section className="mt-12">
        <h2 className="hairline-b pb-2 font-display text-xl font-bold">Situația pe sectoare</h2>
        <table className="mt-3 w-full max-w-2xl border-collapse text-sm tnum">
          <thead>
            <tr className="hairline-b text-left text-xs text-ink-soft">
              <th scope="col" className="py-1.5 pr-3 font-normal">Sector</th>
              <th scope="col" className="py-1.5 pr-3 text-right font-normal">Întreruperi în curs</th>
              <th scope="col" className="py-1.5 pr-3 text-right font-normal">din care avarii</th>
              <th scope="col" className="py-1.5 text-right font-normal">
                Puncte termice afectate, ultimele 30 de zile
              </th>
            </tr>
          </thead>
          <tbody>
            {city.bySector.map(({ id, live }) => (
              <tr key={id} className="hairline-b">
                <td className="py-1.5 pr-3 font-sans">
                  <Link href={`/sector/${id}`} className="underline">
                    Sector {id}
                  </Link>
                </td>
                <td className="py-1.5 pr-3 text-right">{fmtInt(live.ongoing.length)}</td>
                <td className="py-1.5 pr-3 text-right">
                  {fmtInt(live.ongoing.filter((o) => o.cause_class === 'avarie').length)}
                </td>
                <td className="py-1.5 text-right">
                  {fmtInt(live.ptsHit30d)} din {fmtInt(live.ptsTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed">
          Pagina fiecărui sector are avariile în curs cu termenul anunțat, cele mai afectate
          puncte termice și istoricul pe ani.
        </p>
      </section>

      <section className="mt-12">
        <h2 className="hairline-b pb-2 font-display text-xl font-bold">
          Unde suni pentru o avarie
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed">
          Sesizările se fac la Termoenergetica, nu pe acest site: TELVERDE 0800.820.002 (apel
          gratuit) pentru sesizări și reclamații, 031.9442 (non-stop) pentru mesaje preînregistrate
          despre funcționarea sistemului pe fiecare sector, plus câte un dispecerat non-stop pe
          sector. Numerele complete, pe sectoare, sunt în{' '}
          <Link
            href="/ghid/care-sunt-informatiile-de-contact-pentru-avarii-la-termoenergetica"
            className="underline"
          >
            ghidul de contact pentru avarii
          </Link>
          .
        </p>
      </section>

      <section className="mt-12">
        <h2 className="hairline-b pb-2 font-display text-xl font-bold">Întrebări frecvente</h2>
        <div className="mt-4 max-w-2xl space-y-6">
          {faq.map((item) => (
            <div key={item.question}>
              <h3 className="font-display text-lg font-bold">{item.question}</h3>
              <p className="mt-2 text-sm leading-relaxed">{item.answer}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12 border-t border-hairline pt-4 text-sm text-ink-soft">
        <p>
          Vezi și:{' '}
          <Link href="/" className="underline">
            istoricul întreruperilor pe strada ta
          </Link>{' '}
          ·{' '}
          <Link href="/harta" className="underline">
            harta punctelor termice
          </Link>{' '}
          ·{' '}
          <Link href="/metodologie" className="underline">
            metodologia
          </Link>
          .
        </p>
      </section>

      <JsonLd data={faqJsonLd(faq)} />
    </main>
  );
}
