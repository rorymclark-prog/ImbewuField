'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { ArrowUpRight, Clock, Film, Layers } from 'lucide-react';
import s from './FieldStudyFilmsCard.module.css';

export type FieldStudyFilmId = 'site-study' | 'rivier-banks';

interface Chapter {
  timeS: number;
  timestamp: string;
  label: string;
}

interface FilmSpec {
  id: FieldStudyFilmId;
  shortLabel: string;
  title: string;
  sub: string;
  src: string;
  poster: string;
  captionSrc: string;
  href: string;
  linkLabel: string;
  notes: string;
  chapters: Chapter[];
}

export const FIELD_STUDY_FILMS: readonly FilmSpec[] = [
  {
    id: 'site-study',
    shortLabel: 'Before You Dig',
    title: 'Before You Dig',
    sub: 'KwaZulu-Natal Highveld site study: 962 m elevation, 1.3° north slope, 791 mm/yr summer rainfall, 120 m² roof catchment, 10,000 L tank & 1:1000 contour swale.',
    src: '/films/imbewu-site-study-720.mp4',
    poster: '/films/imbewu-site-study-poster.webp',
    captionSrc: '/films/imbewu-site-study.vtt',
    href: '/example',
    linkLabel: 'Open Highveld site report',
    notes: 'Built directly from the read-only Highveld demonstration site telemetry (DEMO_LOCATION). Press play or jump to any chapter below.',
    chapters: [
      { timeS: 0, timestamp: '0:00', label: 'Elevation (962 m) & 1.3° N slope' },
      { timeS: 12, timestamp: '0:12', label: '791 mm/yr summer storm & 1:1000 swale' },
      { timeS: 26, timestamp: '0:26', label: '120 m² roof & 10,000 L tank carry' },
      { timeS: 42, timestamp: '0:42', label: 'Loam profile (pH 6.5) & solar arc' },
    ],
  },
  {
    id: 'rivier-banks',
    shortLabel: 'Sixteen Beds on Two Banks',
    title: 'Sixteen Beds on Two Banks',
    sub: 'Rivier Uitsig spatial layout: four traced fields (F01 1.04 ha, F02 1.36 ha, F03 1.242 ha, V01 0.846 ha) and sixteen 1.2 m × 24 m beds across Banks A & B.',
    src: '/films/imbewu-rivier-banks-720.mp4',
    poster: '/films/imbewu-rivier-banks-poster.webp',
    captionSrc: '/films/imbewu-rivier-banks.vtt',
    href: '/samples/rivier-uitsig',
    linkLabel: 'Open Rivier Uitsig explorer',
    notes: 'Traced field outlines and 460.8 m² bed layout from Rivier Uitsig; practice crop dates and yields are fictional examples.',
    chapters: [
      { timeS: 0, timestamp: '0:00', label: 'Whole-farm traced outlines (F01–V01)' },
      { timeS: 11, timestamp: '0:11', label: 'Zooming into vegetable area V01' },
      { timeS: 24, timestamp: '0:24', label: 'Banks A & B (16 × 28.8 m² = 460.8 m²)' },
      { timeS: 38, timestamp: '0:38', label: 'Practice sow → field note → harvest' },
    ],
  },
];

export default function FieldStudyFilmsCard({
  defaultFilm = 'site-study',
}: {
  defaultFilm?: FieldStudyFilmId;
}) {
  const [selectedId, setSelectedId] = useState<FieldStudyFilmId>(defaultFilm);
  const [currentTime, setCurrentTime] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const film = FIELD_STUDY_FILMS.find((f) => f.id === selectedId) ?? FIELD_STUDY_FILMS[0];

  const activeChapterIdx = film.chapters.reduce((best, ch, idx) => (
    currentTime >= ch.timeS ? idx : best
  ), 0);

  const handleSelectFilm = (id: FieldStudyFilmId) => {
    setSelectedId(id);
    setCurrentTime(0);
  };

  const handleSeekChapter = (timeS: number) => {
    setCurrentTime(timeS);
    if (videoRef.current) {
      videoRef.current.currentTime = timeS;
    }
  };

  return (
    <section className={s.root} aria-labelledby="field-study-films-title">
      <div className={s.header}>
        <div>
          <span className={s.eyebrow}>
            <Film size={14} aria-hidden />
            Field-study films · 720p narrated walkthroughs
          </span>
          <h2 id="field-study-films-title" className={s.title}>
            {film.title}
          </h2>
          <p className={s.sub}>{film.sub}</p>
        </div>

        <div className={s.switcher} role="group" aria-label="Choose field-study film">
          {FIELD_STUDY_FILMS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`${s.filmBtn} ${entry.id === film.id ? s.filmBtnActive : ''}`}
              aria-pressed={entry.id === film.id}
              onClick={() => handleSelectFilm(entry.id)}
            >
              <Layers size={14} aria-hidden />
              {entry.shortLabel}
            </button>
          ))}
        </div>
      </div>

      <figure className={s.figure}>
        <video
          ref={videoRef}
          key={film.id}
          className={s.video}
          src={film.src}
          poster={film.poster}
          controls
          playsInline
          preload="none"
          width={1280}
          height={720}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          aria-label={`${film.title} field-study film`}
        >
          <track kind="captions" src={film.captionSrc} srcLang="en" label="English" default />
          Your browser cannot play this film.
        </video>

        <div className={s.chaptersWrap}>
          <span className={s.chaptersLabel}>
            <Clock size={13} aria-hidden />
            Chapters (click to seek)
          </span>
          <div className={s.chaptersGrid} role="group" aria-label="Film chapters">
            {film.chapters.map((chapter, idx) => (
              <button
                key={chapter.timestamp}
                type="button"
                className={`${s.chapterBtn} ${idx === activeChapterIdx ? s.chapterBtnActive : ''}`}
                aria-pressed={idx === activeChapterIdx}
                onClick={() => handleSeekChapter(chapter.timeS)}
              >
                <span className={s.chapterTime}>{chapter.timestamp}</span>
                <span className={s.chapterTitle}>{chapter.label}</span>
              </button>
            ))}
          </div>
        </div>

        <figcaption className={s.footer}>
          <p className={s.caption}>{film.notes}</p>
          <Link href={film.href} className={s.filmLink} prefetch={false}>
            {film.linkLabel}
            <ArrowUpRight size={15} aria-hidden />
          </Link>
        </figcaption>
      </figure>
    </section>
  );
}
