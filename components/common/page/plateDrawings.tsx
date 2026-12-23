import React from 'react';

/*
 * The drawn placeholders a picture frame shows until there is a picture: ink lines on the
 * picture ground. They
 * are drawn with the page's own colours, so they follow its mood. Which drawing suits a
 * scene is the DM's choice; the frame draws the one it is given.
 */

export type PlateDrawing = 'harbour' | 'cellar' | 'lighthouse' | 'beehive' | 'portrait';

interface DrawingProps {
  /** What the picture shows, spoken. */
  label: string;
  /** A strip across a narrow page: the middle of the drawing, cut to fit. */
  band: boolean;
}

const FRAME = 'block h-auto w-full bg-rw-plate';
const BAND = 'block h-[8.125rem] w-full bg-rw-plate';
const LINE = 'fill-none stroke-rw-ink';
const SHAPE = 'fill-rw-plate stroke-rw-ink';

const hatch = (from: number, to: number, step: number, right: number): string =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => `M8 ${from + i * step}H${right}`).join(' ');

/** The harbour's water: each line's height, dash pattern and where the pattern starts. */
const WATER: ReadonlyArray<readonly [y: number, dash: string, offset: number]> = [
  [164, '46 9', 0],
  [175, '30 14', 12],
  [186, '58 11', 30],
  [197, '22 16', 5],
  [208, '40 12', 20],
  [219, '64 14', 8],
  [230, '28 18', 16],
  [241, '50 10', 34],
  [252, '36 15', 3],
];
const LAMPS = [48, 112, 176, 240, 304, 368] as const;
const BARRELS = [96, 174, 252] as const;

/** A harbour wall with lit lamps under a moon. */
export const HarbourDrawing: React.FC<DrawingProps> = ({ label, band }) => (
  <svg
    viewBox={band ? '0 20 408 136' : '0 0 408 260'}
    preserveAspectRatio={band ? 'xMidYMid slice' : undefined}
    role="img"
    aria-label={label}
    className={band ? BAND : FRAME}
  >
    <path d={hatch(10, 138, 8, 400)} className={LINE} strokeWidth="0.7" strokeOpacity="0.5" />
    <circle cx="300" cy={band ? 62 : 58} r={band ? 22 : 24} className={SHAPE} strokeWidth="1" />
    <path d={LAMPS.map((x) => `M${x} 146V132`).join(' ')} className={LINE} strokeWidth="1.3" />
    {LAMPS.map((x) => (
      <circle key={x} cx={x} cy="128" r="4" className={SHAPE} strokeWidth="1.3" />
    ))}
    {band ? (
      <rect x="0" y="146" width="408" height="10" className="fill-rw-ink" />
    ) : (
      <>
        <rect x="8" y="146" width="392" height="7" className="fill-rw-ink" />
        {WATER.map(([y, dash, offset]) => (
          <path
            key={y}
            d={`M8 ${y}H400`}
            className={LINE}
            strokeWidth="1"
            strokeOpacity="0.75"
            strokeDasharray={dash}
            strokeDashoffset={offset}
          />
        ))}
        <path d="M284 169H316 M289 180H311 M293 191H307 M296 202H304" className={LINE} strokeWidth="2.4" />
      </>
    )}
  </svg>
);

/** Barrels under a stone arch, with one candle. */
export const CellarDrawing: React.FC<DrawingProps> = ({ label, band }) => (
  <svg
    viewBox="0 0 408 260"
    preserveAspectRatio={band ? 'xMidYMid slice' : undefined}
    role="img"
    aria-label={label}
    className={band ? BAND : FRAME}
  >
    <path d={hatch(12, 242, 10, 400)} className={LINE} strokeWidth="0.7" strokeOpacity="0.45" />
    <path d="M52 250V128A152 96 0 0 1 356 128V250Z" className={SHAPE} strokeWidth="1.3" />
    <path d="M66 250V132A138 84 0 0 1 342 132V250" className={LINE} strokeWidth="0.7" />
    {BARRELS.map((x) => (
      <React.Fragment key={x}>
        <rect x={x} y="168" width="60" height="82" rx="15" className={SHAPE} strokeWidth="1.3" />
        <path d={`M${x + 1} 190H${x + 59} M${x + 1} 228H${x + 59}`} className={LINE} strokeWidth="1.3" />
      </React.Fragment>
    ))}
    <path d="M204 60V84" className={LINE} strokeWidth="1" />
    <rect x="200" y="96" width="8" height="20" className={SHAPE} strokeWidth="1.2" />
    <path d="M204 94C198 88 202 82 204 76C206 82 210 88 204 94Z" className="fill-rw-ink" />
    <path d="M8 250H400" className={LINE} strokeWidth="3" />
  </svg>
);

/** A lighthouse on a headland. */
export const LighthouseDrawing: React.FC<DrawingProps> = ({ label, band }) => (
  <svg
    viewBox="0 0 388 300"
    preserveAspectRatio={band ? 'xMidYMid slice' : undefined}
    role="img"
    aria-label={label}
    className={band ? BAND : FRAME}
  >
    <path d={hatch(12, 222, 10, 380)} className={LINE} strokeWidth="0.7" strokeOpacity="0.45" />
    <path d="M8 262C70 240 130 232 196 232C262 232 322 242 380 264V292H8Z" className="fill-rw-ink" />
    <path d="M168 236L180 100H212L224 236Z" className={SHAPE} strokeWidth="1.4" />
    <path d="M176 146H216 M172 192H220" className={LINE} strokeWidth="1" />
    <rect x="172" y="90" width="48" height="10" className={SHAPE} strokeWidth="1.4" />
    <rect x="182" y="62" width="28" height="28" className={SHAPE} strokeWidth="1.4" />
    <path d="M191 62V90 M201 62V90" className={LINE} strokeWidth="1" />
    <path d="M176 62L196 40L216 62Z" className="fill-rw-ink" />
    <path d="M190 236V218A6 6 0 0 1 202 218V236" className={SHAPE} strokeWidth="1.2" />
  </svg>
);

const BEES = [
  [286, 118],
  [300, 150],
  [98, 136],
  [112, 100],
] as const;

/** A straw beehive on a bench. */
export const BeehiveDrawing: React.FC<DrawingProps> = ({ label, band }) => (
  <svg
    viewBox="0 0 388 250"
    preserveAspectRatio={band ? 'xMidYMid slice' : undefined}
    role="img"
    aria-label={label}
    className={band ? BAND : FRAME}
  >
    <path d={hatch(12, 192, 10, 380)} className={LINE} strokeWidth="0.7" strokeOpacity="0.45" />
    <path d="M134 206C134 96 254 96 254 206Z" className={SHAPE} strokeWidth="1.4" />
    <path d="M137 188H251 M143 168H245 M152 148H236 M166 130H222" className={LINE} strokeWidth="1" />
    <path d="M184 206V196A10 10 0 0 1 204 196V206Z" className="fill-rw-ink" />
    <rect x="96" y="206" width="196" height="8" className="fill-rw-ink" />
    <path d="M120 214V240 M268 214V240" className={LINE} strokeWidth="3" />
    {BEES.map(([x, y]) => (
      <circle key={x} cx={x} cy={y} r="2.6" className="fill-rw-ink" />
    ))}
  </svg>
);

/** A person's initial in an oval frame. */
/** The band's ruled ground: lines far wider than any page, so a wide band is ruled edge to edge. */
const BAND_RULES = Array.from({ length: 13 }, (_, i) => `M-4000 ${5 + i * 10}H4388`).join(' ');

export const PortraitDrawing: React.FC<DrawingProps & { initial: string }> = ({ label, band, initial }) =>
  band ? (
    // A band is a strip 130px tall at any width. A cut of the tall frame lost the top and the
    // bottom of the oval and of the letter; the band draws its own smaller
    // oval, whole, centred ("meet"), on rules that run to both edges.
    <svg viewBox="0 0 388 130" preserveAspectRatio="xMidYMid meet" role="img" aria-label={label} className={BAND}>
      <path d={BAND_RULES} className={LINE} strokeWidth="0.7" strokeOpacity="0.45" />
      <ellipse cx="194" cy="65" rx="47" ry="58" className={SHAPE} strokeWidth="1.3" />
      <ellipse cx="194" cy="65" rx="43" ry="54" className={LINE} strokeWidth="0.7" />
      <text x="194" y="88" textAnchor="middle" fontSize="70" fontWeight="500" className="fill-rw-ink font-display">
        {initial}
      </text>
    </svg>
  ) : (
    <svg viewBox="0 0 388 300" role="img" aria-label={label} className={FRAME}>
      <path d={hatch(12, 282, 10, 380)} className={LINE} strokeWidth="0.7" strokeOpacity="0.45" />
      <ellipse cx="194" cy="150" rx="96" ry="124" className={SHAPE} strokeWidth="1.3" />
      <ellipse cx="194" cy="150" rx="88" ry="116" className={LINE} strokeWidth="0.7" />
      <text x="194" y="196" textAnchor="middle" fontSize="150" fontWeight="500" className="fill-rw-ink font-display">
        {initial}
      </text>
    </svg>
  );
