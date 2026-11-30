import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../../theme/opengym';

/**
 * Stroke icons from the Fitsera redesign (24×24 grid, 1.75 stroke).
 * Each entry renders its children inside the shared <Svg>.
 */
const ICONS = {
  home: <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  train: <Path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" />,
  // Fork and a full knife blade (the old knife was only half drawn).
  eat: <Path d="M4 3v6a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V3M7 3v18M20 15V3a5 5 0 0 0-5 5v5a2 2 0 0 0 2 2h3zm0 0v6" />,
  gym: <Path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3" />,
  profile: (
    <>
      <Circle cx="12" cy="8" r="4" />
      <Path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
    </>
  ),
  sliders: (
    <>
      <Path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <Circle cx="16" cy="7" r="2" />
      <Circle cx="10" cy="17" r="2" />
    </>
  ),
  back: <Path d="m15 6-6 6 6 6" />,
  chevron: <Path d="m9 6 6 6-6 6" />,
  close: <Path d="M6 6l12 12M18 6 6 18" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  water: <Path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  book: <Path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />,
  leaf: <Path d="M5 21c0-9 5-15 14-16-1 9-6 14-14 16zM5 21l7-7" />,
  edit: (
    <>
      <Path d="M4 20h4L19 9l-4-4L4 16z" />
      <Path d="m13.5 6.5 4 4" />
    </>
  ),
  camera: (
    <>
      <Path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <Circle cx="12" cy="13" r="3" />
    </>
  ),
  lock: (
    <>
      <Rect x="5" y="10" width="14" height="11" rx="2" />
      <Path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  qr: <Path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2h-2z" />,
  check: <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  search: (
    <>
      <Circle cx="11" cy="11" r="6.5" />
      <Path d="m16 16 4.5 4.5" />
    </>
  ),
  trash: <Path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  bell: <Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" />,
  info: (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 11v5M12 8h.01" />
    </>
  ),
  timer: (
    <>
      <Circle cx="12" cy="13" r="8" />
      <Path d="M12 9v4l2.5 2.5M9.5 2h5" />
    </>
  ),
  flame: <Path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5.5C10 10 11 11 12 11c0-3-1-5.5 0-8z" />,
  heart: <Path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z" />,
  pulse: <Path d="M3 12h4l2-5 4 10 2-5h6" />,
  moon: <Path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  watch: (
    <>
      <Rect x="6" y="7" width="12" height="10" rx="3" />
      <Path d="M9 7l1-4h4l1 4M9 17l1 4h4l1-4M12 10v2.5l1.5 1" />
    </>
  ),
  o2: (
    <>
      <Circle cx="9" cy="13" r="5" />
      <Path d="M16.5 15.5h3l-3 3.5h3" />
    </>
  ),
  walk: (
    <>
      <Circle cx="13" cy="4.5" r="1.75" />
      <Path d="M10 21l2.2-6.2L14.5 17v4M9 12.5l1.5-4.5 3 1 2.5 3.5M10.5 8 7.5 10v3" />
    </>
  ),
  run: (
    <>
      <Circle cx="15" cy="4.5" r="1.75" />
      <Path d="M5 21l4-5.5 3 1.5 1-4M9.5 9.5l3-1.5 3 2 2 3h2.5M12.5 8 10 13l-4 0" />
    </>
  ),
  cycle: (
    <>
      <Path d="M12 3.5a8.5 8.5 0 1 1-7.8 5.1" />
      <Path d="M12 9s2.75 2.9 2.75 4.75a2.75 2.75 0 0 1-5.5 0C9.25 11.9 12 9 12 9z" />
    </>
  ),
  calendar: (
    <>
      <Rect x="4" y="5" width="16" height="16" rx="2" />
      <Path d="M8 3v4M16 3v4M4 10h16" />
    </>
  ),
  // Crosshair: back to my location.
  locate: (
    <>
      <Circle cx="12" cy="12" r="7" />
      <Circle cx="12" cy="12" r="2.5" />
      <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  // Four corners: show the whole route.
  expand: <Path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  download: <Path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  share: <Path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />,
  medal: (
    <>
      <Circle cx="12" cy="15" r="6" />
      <Path d="M8.5 10 6 3h4l2 4 2-4h4l-2.5 7M12 12.5l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2-1.45-1.4 2-.3z" />
    </>
  ),
};

export function Icon({ name, size = 20, color = colors.label, strokeWidth = 1.75 }) {
  if (name === 'play') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
        <Path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z" />
      </Svg>
    );
  }
  const glyph = ICONS[name];
  if (!glyph) return null;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {glyph}
    </Svg>
  );
}

export default Icon;
