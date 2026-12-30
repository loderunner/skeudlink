import { type ReleasePage } from '@/shared/api';
import { LOGOTYPE, SERVICE_LOGOS } from '@/shared/logos';

/** Width of a card, the one that messaging apps expect. */
export const CARD_WIDTH = 1200;

/** Height of a card. */
export const CARD_HEIGHT = 630;

const LONGEST_LARGE_TITLE = 14;

// The light colors of `src/ui/styles.css`.
const createColors = (hue: number | null) => {
  const angle = hue ?? 0;
  const vivid = hue === null ? 0 : 1;
  return {
    page: `oklch(0.9 ${0.125 * vivid} ${angle})`,
    ink: `oklch(0.24 ${0.035 * vivid} ${angle})`,
    soft: `oklch(0.42 ${0.06 * vivid} ${angle})`,
    label: `oklch(0.69 ${0.18 * vivid} ${angle - 57})`,
  };
};

type SignatureProps = {
  colors: ReturnType<typeof createColors>;
};

// Below the cover and the text, where it never meets a long title.
function Signature({ colors }: SignatureProps) {
  const { viewBox, letters, dot } = LOGOTYPE;
  return (
    <svg
      viewBox={viewBox}
      width={164}
      height={22}
      style={{ position: 'absolute', right: 55, bottom: 32 }}
    >
      <path d={letters} fill={colors.soft} />
      <circle {...dot} r={29} fill={colors.soft} />
      <circle {...dot} r={14} fill={colors.label} />
    </svg>
  );
}

/** Props of `Card`. */
export type CardProps = {
  /** The shared page. */
  page: ReleasePage;
  /** Address of the cover. `null` to show the record only. */
  cover: string | null;
  /** Font families, in order. */
  families: string[];
};

/**
 * The image that messaging apps show for a shared page. It looks like the page:
 * the cover, with a record sticking out. It is drawn by Takumi, not a browser.
 */
export function Card({ page, cover, families }: CardProps) {
  const { title, artist, hue, links } = page;
  const colors = createColors(hue);
  const record = [
    `radial-gradient(circle, ${colors.page} 0 4%, ${colors.label} 4.5% 33%, transparent 33.5%)`,
    'conic-gradient(from 20deg, transparent 0 8%, rgb(255 255 255 / 0.22) 14%, transparent 20% 58%, rgb(255 255 255 / 0.22) 64%, transparent 70%)',
    'repeating-radial-gradient(circle, #1d1a15 0 3px, #2e2a23 4px 5px)',
  ];
  return (
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        backgroundColor: colors.page,
        color: colors.ink,
        fontFamily: families.join(', '),
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 205,
          top: 90,
          width: 450,
          height: 450,
          borderRadius: '50%',
          backgroundImage: record.join(', '),
        }}
      />
      {cover !== null && (
        <img
          alt=""
          src={cover}
          style={{
            position: 'absolute',
            left: 70,
            top: 75,
            width: 480,
            height: 480,
            borderRadius: 16,
            objectFit: 'cover',
            boxShadow: '0 24px 50px rgb(0 0 0 / 0.33)',
          }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          left: 705,
          right: 55,
          top: 75,
          height: 480,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 18,
        }}
      >
        {title !== '' && (
          <div
            style={{
              fontSize: title.length > LONGEST_LARGE_TITLE ? 62 : 82,
              fontWeight: 700,
              lineHeight: 1,
              letterSpacing: '-0.025em',
              lineClamp: 4,
              overflowWrap: 'anywhere',
              textWrap: 'balance',
            }}
          >
            {title}
          </div>
        )}
        {artist !== '' && (
          <div
            style={{
              fontSize: 40,
              lineHeight: 1.1,
              lineClamp: 2,
              overflowWrap: 'anywhere',
              color: colors.soft,
            }}
          >
            {artist}
          </div>
        )}
        <div style={{ display: 'flex', gap: 22, marginTop: 26 }}>
          {links.map(({ service }) => (
            <svg key={service} viewBox="0 0 24 24" width={42} height={42}>
              <path d={SERVICE_LOGOS[service]} fill={colors.ink} />
            </svg>
          ))}
        </div>
      </div>
      <Signature colors={colors} />
    </div>
  );
}
