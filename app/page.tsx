import type { Metadata } from 'next';
import Link from '@/components/Link';
import MethodologyFootnote from '@/components/MethodologyFootnote';
import MonthBars from '@/components/MonthBars';
import SearchBox from '@/components/SearchBox';
import SectorSilhouetteMap from '@/components/SectorSilhouetteMap';
import TrendBars from '@/components/TrendBars';
import {
  clientAsset,
  getCitySummary,
  getMeta,
  getPtAll,
  getPtRanking,
  getSectoareRanking,
  getStraziRanking,
  getYearSummary,
  lastCompleteYear,
} from '@/lib/data';
import { deFor, fmtDateRo, fmtDateTimeRo, fmtDec, fmtInt, fmtZile } from '@/lib/format';
import { getSectorLive, type SectorLive } from '@/lib/sector-live';
import { faqJsonLd, JsonLd } from '@/lib/seo';

export const dynamic = 'error';

// Example streets shown as hero chips — real slugs verified present in the bundle.
const HERO_CHIPS: { slug: string; name: string }[] = [
  { slug: 'sos-pantelimon', name: 'Șoseaua Pantelimon' },
  { slug: 'drm-taberei', name: 'Drumul Taberei' },
  { slug: 'cal-vitan', name: 'Calea Vitan' },
  { slug: 'bld-lacul-tei', name: 'Bulevardul Tei' },
];

const SECTOR_IDS = [1, 2, 3, 4, 5, 6];

/** Per-sector live view plus the city-wide rollup, computed once per render. */
interface CityLive {
  bySector: { id: number; live: SectorLive }[];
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
  return {
    bySector,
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

/** "în Sectorul 4" / "în sectoarele 2, 3 și 6". */
function fmtSectorList(ids: number[]): string {
  if (ids.length === 1) return `în Sectorul ${ids[0]}`;
  return `în sectoarele ${ids.slice(0, -1).join(', ')} și ${ids[ids.length - 1]}`;
}

/**
 * First sentence of the status block and of FAQ #1 — dated city-wide status.
 * Cause wording mirrors app/sector/[id]/page.tsx: planned or unclassified
 * episodes are never called "avarie".
 */
function cityStatusSentence(c: CityLive, dataThrough: string): string {
  const date = fmtDateRo(dataThrough);
  if (c.n === 0) {
    return `La ${date} nu era anunțată nicio întrerupere de apă caldă în curs în București, în anunțurile publice Termoenergetica.`;
  }
  const verb = c.n === 1 ? 'era anunțată' : 'erau anunțate';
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
  return `La ${date}, în București ${verb} ${fmtIntreruperi(c.n)} de apă caldă în curs${detail}, ${fmtSectorList(c.affectedSectors)}.`;
}

/**
 * Only the restoration term Termoenergetica announced — an operator estimate,
 * never a forecast of our own. Empty string when nothing is ongoing (the
 * status sentence already covers that case).
 */
function cityRestoreSentence(c: CityLive): string {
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
function cityMetaStatus(c: CityLive): string {
  if (c.n === 0) return 'nicio întrerupere anunțată în curs';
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

// Title stays absolute: the layout's `%s | Fără Apă Caldă` template does not
// apply within the same route segment, so the brand suffix is written out here
// (59 chars). Leads with "Apă caldă București" for the city-wide queries
// ("apa calda", "apa calda bucuresti"). "harta" queries are intentionally left
// to /harta (Site Brief v4); / only links there.
// The description answers the query with the dated status from the last
// nightly build (data_through) — the same proven pattern as the sector pages —
// then falls back through shorter candidates to fit 160 chars.
export async function generateMetadata(): Promise<Metadata> {
  const meta = getMeta();
  const city = getCityLive(lastCompleteYear());
  const date = fmtDateRo(meta.data_through);
  const lead = `Apă caldă în București, la ${date}: ${cityMetaStatus(city)}`;
  const candidates = [
    `${lead}. Câte zile pe an stă strada ta fără apă caldă? Istoric din 2021, din anunțurile Termoenergetica.`,
    `${lead}. Câte zile pe an stă strada ta fără apă caldă? Istoric din 2021.`,
    `${lead}. Istoricul pe străzi, din anunțurile Termoenergetica.`,
    `${lead}. Actualizat zilnic.`,
  ];
  const description =
    candidates.find((c) => [...c].length <= 160) ?? candidates[candidates.length - 1];
  return {
    title: { absolute: 'Apă caldă București: întreruperi pe străzi | Fără Apă Caldă' },
    description,
    alternates: { canonical: '/' },
  };
}

export default function HomePage() {
  const meta = getMeta();
  const lcy = lastCompleteYear();
  const summary = getYearSummary(lcy);
  const ptRanking = getPtRanking(lcy);
  const topPt = ptRanking.slice(0, 10);
  const cityHeadlineDays = ptRanking.reduce((a, r) => a + r.days, 0);
  // `days` summed over the ranking already equals the universe total (a PT with
  // zero outage days contributes 0 and is simply absent from the ranking), but
  // DEFICIENTA does not: the zero-outage PTs are dropped from the ranking while
  // still carrying deficiency days - 39 of them in 2025, 273 in 2026. Sum that
  // half over the full universe so the sentence below is literally true.
  const cityDeficientaDays = [...getPtAll().values()].reduce(
    (a, pt) => a + (pt.years[String(lcy)]?.days_deficienta ?? 0),
    0,
  );
  const topStrazi = getStraziRanking(lcy).slice(0, 10);
  const teaserStrazi = topStrazi.slice(0, 5);
  const teaserMax = teaserStrazi.length > 0 ? teaserStrazi[0].days : 0;
  const sectoare = getSectoareRanking(lcy);
  const trend = getCitySummary().map((s) => ({
    label: String(s.year),
    value: s.median_pt_days,
    partial: s.partial,
    href: `/clasament/puncte-termice/${s.year}`,
  }));
  const sectorValues: Record<number, number> = {};
  for (const r of sectoare) sectorValues[r.sector] = r.median_days;

  // Total reconstructed outage episodes across all years (real figure).
  const totalEpisodes = getCitySummary().reduce((acc, s) => acc + s.episodes, 0);
  const sharePct = Math.round(summary.share_universe_hit_pct);

  const city = getCityLive(lcy);
  const status = cityStatusSentence(city, meta.data_through);
  const restore = cityRestoreSentence(city);

  // FAQ answers are plain strings so the FAQPage JSON-LD matches the visible
  // text exactly; links live outside the answers (same rule as the sector pages).
  const faq: { question: string; answer: string }[] = [
    {
      question: 'De ce nu am apă caldă în București?',
      answer:
        `${status} Apa caldă vine de la punctul termic care deservește blocul, așa că o avarie ` +
        `locală îți poate opri apa chiar dacă restul orașului nu e afectat. Caută strada ta pe ` +
        `site ca să vezi punctul termic care o deservește, avariile în curs și istoricul lui complet.`,
    },
    {
      question: 'Când se dă drumul la apa caldă în București?',
      answer:
        (city.n > 0
          ? `Doar Termoenergetica anunță când se dă drumul la apa caldă. ${restore}`
          : `Doar Termoenergetica anunță când se dă drumul la apa caldă, iar la ${fmtDateRo(meta.data_through)} nu era anunțată nicio întrerupere în curs, deci nici vreun termen de restabilire.`) +
        ` Termenul fiecărui anunț apare pe pagina sectorului și pe pagina punctului termic afectat.`,
    },
    {
      question: 'Câte zile pe an stă Bucureștiul fără apă caldă?',
      answer:
        `În ${lcy}, punctul termic median din București a avut ${fmtZile(summary.median_pt_days)} ` +
        `cu opriri de apă caldă, iar ${sharePct}% din cele ${fmtInt(meta.universe_size)} ` +
        `${deFor(meta.universe_size)}puncte termice au fost afectate cel puțin o dată. Din decembrie ` +
        `2021 au fost reconstruite ${fmtInt(totalEpisodes)} ${deFor(totalEpisodes)}episoade de ` +
        `întreruperi, din anunțurile publice Termoenergetica.`,
    },
    {
      question: 'Unde anunță Termoenergetica avariile și opririle de apă caldă?',
      answer:
        `Termoenergetica, compania municipală care a preluat în 2019 activitatea RADET, publică ` +
        `avariile și opririle pe pagina de funcționare a sistemului de termoficare de pe cmteb.ro, ` +
        `pe sectoare: punctele termice afectate, cauza și termenul estimat de restabilire. ` +
        `Fără Apă Caldă arhivează aceste anunțuri o dată pe noapte și le arată pe paginile de ` +
        `sector. Proiectul este independent, nu este afiliat cu Termoenergetica și nu știe mai ` +
        `mult decât ce a anunțat compania.`,
    },
    {
      question: 'Apa călduță sau cu presiune mică se numără ca oprire?',
      answer:
        `Nu. Termoenergetica anunță separat opririle de apă caldă și deficiențele — presiune sau ` +
        `temperatură scăzută. Indicatorul principal al site-ului numără doar zilele de oprire: în ` +
        `${lcy}, punctele termice din București au adunat ${fmtZile(cityHeadlineDays)} de oprire ` +
        `și, pe lângă ele, ${fmtZile(cityDeficientaDays)} cu presiune sau temperatură scăzută, ` +
        `numărate separat.`,
    },
  ];

  return (
    <main className="mx-auto max-w-4xl px-4">
      {/* ===== search-first hero ===== */}
      <header className="hero">
        <span className="eyebrow">Înainte să semnezi chiria</span>
        <h1>Câte zile pe an stă strada ta fără apă caldă?</h1>
        <p className="sub">
          Istoricul complet al întreruperilor din București, stradă cu stradă, din 2021 până azi.
        </p>
        <div className="search-shell">
          <SearchBox variant="hero" indexUrl={clientAsset('search-index.json')} year={lcy} />
        </div>
        <div className="chips">
          {HERO_CHIPS.map((c) => (
            <Link key={c.slug} className="chip" href={`/strada/${c.slug}`}>
              {c.name}
            </Link>
          ))}
        </div>
      </header>

      {/* ===== Answer-first: dated city-wide status =====
          The one thing most "apa calda bucuresti" searchers want first: is the
          hot water off right now, and when does it come back. Same dated-status
          pattern as the sector pages; the prose stays quotable, the numeric
          table below it is data-nosnippet. */}
      <section className="section border-t border-hairline py-10">
        <h2 className="font-display text-2xl font-bold">
          Este oprită apa caldă azi în București?
        </h2>
        <p className="mt-3 max-w-2xl leading-relaxed">
          {status}
          {restore !== '' ? ` ${restore}` : ''} Detaliile fiecărei întreruperi — punctele termice
          afectate, cauza și termenul anunțat — sunt pe pagina sectorului.
        </p>
        <div className="overflow-x-auto" data-nosnippet="">
          <table className="mt-4 w-full max-w-2xl border-collapse text-sm tnum">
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
        </div>
        <p className="mt-3 max-w-2xl text-xs text-ink-soft">
          Actualizat o dată pe noapte din anunțurile publice Termoenergetica. O avarie apărută azi
          poate intra pe listă abia la următoarea actualizare; anunțul original e pe{' '}
          <a
            href="https://www.cmteb.ro/functionare_sistem_termoficare.php"
            className="underline"
            rel="nofollow"
          >
            pagina de funcționare a termoficării
          </a>
          .
        </p>
      </section>

      {/* ===== Apă caldă în București: indexable intro =====
          Deliberately NOT data-nosnippet and deliberately number-free: the
          numeric blocks below stay out of snippets, this prose is the text
          Google and answer engines can quote for city-wide queries. */}
      <section className="section border-t border-hairline py-10">
        <h2 className="font-display text-2xl font-bold">Apă caldă în București: ce găsești aici</h2>
        <p className="mt-3 max-w-2xl">
          Fără Apă Caldă arată câte zile pe an a stat fiecare stradă, punct termic și sector din
          București fără apă caldă. Istoricul e reconstruit din anunțurile publice Termoenergetica,
          arhivate din decembrie 2021, și se actualizează în fiecare noapte. Suntem un proiect
          independent, nu Termoenergetica, CMTEB sau Primăria.
        </p>
        <ul className="mt-4 max-w-2xl list-disc space-y-2 pl-5">
          <li>
            <b>Avarii azi în sectorul tău:</b>{' '}
            {SECTOR_IDS.map((id, i) => (
              <span key={id}>
                {i > 0 ? ', ' : ''}
                <Link href={`/sector/${id}`} className="underline">
                  Sector {id}
                </Link>
              </span>
            ))}
            . Vezi avariile în curs și termenul anunțat de Termoenergetica, marcat ca atare. Pentru
            situația exactă din acest moment, sursa rămâne Termoenergetica.
          </li>
          <li>
            <b>Istoricul unei adrese:</b> caută strada sau punctul termic mai sus, înainte să semnezi
            chiria sau să cumperi.
          </li>
          <li>
            <b>Pe hartă:</b>{' '}
            <Link href="/harta" className="underline">
              harta punctelor termice
            </Link>{' '}
            arată zilele fără apă caldă din fiecare an.
          </li>
          <li>
            <b>Opriri, nu presiune scăzută:</b> cifrele principale numără doar opririle; presiunea
            și temperatura scăzută sunt numărate separat (
            <Link href="/metodologie#deficiente" className="underline">
              metodologie
            </Link>
            ).
          </li>
          <li>
            <b>Pe scurt, pas cu pas:</b>{' '}
            <Link href="/ghid/apa-calda" className="underline">
              ghidul apei calde în București
            </Link>{' '}
            — unde vezi anunțul, când revine apa, cum citești cifrele.
          </li>
        </ul>
      </section>

      {/* ===== Cum stă Bucureștiul ===== */}
      <section className="section border-t border-hairline py-12">
        <h2 className="font-display text-2xl font-bold">Cum stă Bucureștiul</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Datele se actualizează singure în fiecare noapte. Ultima actualizare:{' '}
          {fmtDateRo(meta.data_through)}.
        </p>

        {/* data-nosnippet: Google was assembling the SERP snippet from these stat
            fragments instead of the meta description; keep all numeric blocks out. */}
        <div className="cards mt-7" data-nosnippet="">
          <div className="card">
            <div className="big tnum">{fmtInt(summary.median_pt_days)}</div>
            <div className="lab">zile mediane fără apă caldă pe punct termic, în {lcy}</div>
          </div>
          <div className="card">
            <div className="big tnum">{sharePct}%</div>
            <div className="lab">din punctele termice au fost afectate măcar o dată în {lcy}</div>
          </div>
          <div className="card">
            <div className="big tnum">{fmtInt(totalEpisodes)}</div>
            <div className="lab">episoade de întreruperi reconstruite, din decembrie 2021</div>
          </div>
        </div>

        <p className="mt-4 max-w-2xl text-sm text-ink-soft" data-nosnippet="">
          Cifrele de mai sus numără doar zilele de <b>oprire</b> a apei calde. În {lcy},
          punctele termice din București au adunat {fmtZile(cityHeadlineDays)} de oprire
          (punct termic × zi) și, pe lângă ele, încă{' '}
          <b>{fmtZile(cityDeficientaDays)} cu presiune sau temperatură scăzută</b> —
          numărate separat, pentru că nu sunt opriri.{' '}
          <Link href="/metodologie#deficiente" className="underline">
            Cât de mare e ce nu numărăm.
          </Link>
        </p>

        <h2 className="mt-9 mb-3.5 font-display text-xl font-bold">
          Cele mai afectate străzi în {lcy}
        </h2>
        <ul className="teaser" data-nosnippet="">
          {teaserStrazi.map((r, i) => (
            <li key={r.slug}>
              <span className="rank tnum">{i + 1}</span>
              <span className="name">
                <Link href={`/strada/${r.slug}`}>{r.name}</Link>
              </span>
              <span className="bar">
                <span
                  style={{ width: `${teaserMax > 0 ? Math.round((r.days / teaserMax) * 100) : 0}%` }}
                />
              </span>
              <span className="days tnum">
                {fmtInt(r.days)} <small>zile</small>
              </span>
            </li>
          ))}
        </ul>
        <Link className="more" href="/clasament/strazi">
          Vezi clasamentul complet →
        </Link>
      </section>

      {/* ===== existing dashboard (moved below the fold, unchanged) ===== */}
      <section className="mt-10 border-t border-hairline pt-6">
        <h2 className="font-display text-2xl font-bold">Pe luni — {lcy}</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Zile cumulate (punct termic × zi) cu întreruperi de apă caldă, pe lună.
        </p>
        <div className="mt-4" data-nosnippet="">
          <MonthBars
            values={summary.monthly_pt_days}
            year={lcy}
            ariaLabel={`Zile cumulate cu întreruperi pe lună în ${lcy}`}
          />
        </div>
      </section>

      <div className="mt-12 grid gap-x-12 gap-y-12 md:grid-cols-2" data-nosnippet="">
        <section>
          <h2 className="hairline-b pb-2 font-display text-2xl font-bold">
            Cele mai afectate puncte termice
          </h2>
          <table className="mt-3 w-full border-collapse text-sm tnum">
            <thead>
              <tr className="hairline-b text-left text-xs text-ink-soft">
                <th scope="col" className="py-1.5 pr-3 font-normal">Punct termic</th>
                <th scope="col" className="py-1.5 pr-3 font-normal">Sector</th>
                <th scope="col" className="py-1.5 text-right font-normal">Zile</th>
              </tr>
            </thead>
            <tbody>
              {topPt.map((r) => (
                <tr key={r.slug} className="hairline-b">
                  <td className="py-1.5 pr-3 font-sans">
                    <Link href={`/punct-termic/${r.slug}`} className="hover:underline">
                      {r.name}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-3">{r.sector}</td>
                  <td className="py-1.5 text-right">{fmtInt(r.days)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm">
            <Link href="/clasament/puncte-termice" className="underline">
              Clasamentul complet
            </Link>
          </p>
        </section>

        <section>
          <h2 className="hairline-b pb-2 font-display text-2xl font-bold">
            Cele mai afectate străzi
          </h2>
          <table className="mt-3 w-full border-collapse text-sm tnum">
            <thead>
              <tr className="hairline-b text-left text-xs text-ink-soft">
                <th scope="col" className="py-1.5 pr-3 font-normal">Stradă</th>
                <th scope="col" className="py-1.5 pr-3 font-normal">Sector</th>
                <th scope="col" className="py-1.5 text-right font-normal">Zile</th>
              </tr>
            </thead>
            <tbody>
              {topStrazi.map((r) => (
                <tr key={r.slug} className="hairline-b">
                  <td className="py-1.5 pr-3 font-sans">
                    <Link href={`/strada/${r.slug}`} className="hover:underline">
                      {r.name}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-3">{r.sectors.join('–')}</td>
                  <td className="py-1.5 text-right">{fmtInt(r.days)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm">
            <Link href="/clasament/strazi" className="underline">
              Clasamentul complet
            </Link>
          </p>
        </section>
      </div>

      <div className="mt-12 grid gap-x-12 gap-y-12 md:grid-cols-2" data-nosnippet="">
        <section>
          <h2 className="hairline-b pb-2 font-display text-2xl font-bold">Pe sectoare</h2>
          <table className="mt-3 w-full max-w-xs border-collapse text-sm tnum">
            <thead>
              <tr className="hairline-b text-left text-xs text-ink-soft">
                <th scope="col" className="py-1.5 pr-3 font-normal">Sector</th>
                <th scope="col" className="py-1.5 pr-3 text-right font-normal">Mediană</th>
                <th scope="col" className="py-1.5 text-right font-normal">Medie</th>
              </tr>
            </thead>
            <tbody>
              {sectoare.map((r) => (
                <tr key={r.sector} className="hairline-b">
                  <td className="py-1.5 pr-3 font-sans">
                    <Link href={`/sector/${r.sector}`} className="hover:underline">
                      Sector {r.sector}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-3 text-right">{fmtInt(r.median_days)}</td>
                  <td className="py-1.5 text-right">{fmtDec(r.mean_days)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3">
            <MethodologyFootnote anchor="ce-numaram">
              Medii pe toate punctele termice din sector, inclusiv cele fără întreruperi — valori
              indicative.
            </MethodologyFootnote>
          </div>
        </section>

        <section>
          <h2 className="hairline-b pb-2 font-display text-2xl font-bold">În oraș</h2>
          <div className="mt-4">
            {/* No "harta" wording here: /harta is the single page for map queries. */}
            <SectorSilhouetteMap
              values={sectorValues}
              ariaLabel={`Sectoarele Bucureștiului — mediana zilelor fără apă caldă în ${lcy}`}
            />
          </div>
        </section>
      </div>

      <section className="mt-12 border-t border-hairline pt-6">
        <h2 className="font-display text-2xl font-bold">Evoluție pe ani</h2>
        <div className="mt-4" data-nosnippet="">
          <TrendBars series={trend} unitLabel="mediana zilelor fără apă caldă pe punct termic" />
        </div>
        <p className="mt-4 text-sm">
          <Link href="/harta" className="underline">
            Harta apei calde pe puncte termice, an cu an →
          </Link>
        </p>
      </section>

      <section className="mt-12 border-t border-hairline pt-6">
        <h2 className="font-display text-2xl font-bold">
          Întrebări frecvente despre apa caldă în București
        </h2>
        <div className="mt-4 max-w-2xl space-y-6">
          {faq.map((item) => (
            <div key={item.question}>
              <h3 className="font-display text-lg font-bold">{item.question}</h3>
              <p className="mt-2 text-sm leading-relaxed">{item.answer}</p>
            </div>
          ))}
        </div>
      </section>

      <JsonLd data={faqJsonLd(faq)} />
    </main>
  );
}
