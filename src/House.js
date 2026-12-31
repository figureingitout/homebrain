import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useTheme } from './theme';

// The windows are lit only while the PC is answering.
export function House({ lit, width, height }) {
  const t = useTheme();
  const win = lit ? t.lit : t.unlit;
  return (
    <Svg width={width} height={height} viewBox="0 0 390 400" preserveAspectRatio="xMidYMax slice" accessible={false}>
      <Rect x={-60} y={-60} width={510} height={450} fill={t.sky} />
      <G fill={t.star}>
        <Circle cx={48} cy={128} r={1.6} /><Circle cx={92} cy={176} r={1.2} /><Circle cx={150} cy={122} r={1.4} /><Circle cx={318} cy={134} r={1.6} />
        <Circle cx={352} cy={192} r={1.2} /><Circle cx={34} cy={218} r={1.2} /><Circle cx={262} cy={114} r={1.1} />
      </G>
      <Path d="M-60 300 L0 290 C70 238 150 262 214 272 C290 284 330 236 390 248 L450 256 V390 H-60Z" fill={t.far} />
      <Rect x={55} y={262} width={6} height={74} fill={t.roof} />
      <Path d="M58 172 C84 206 90 246 82 278 C74 296 42 296 34 278 C26 246 32 206 58 172Z" fill={t.side} />
      <Path d="M58 172 C84 206 90 246 82 278 C78 288 68 292 58 292Z" fill={t.roof} opacity={0.35} />
      <Rect x={250} y={156} width={22} height={50} fill={t.side} /><Rect x={246} y={150} width={30} height={9} rx={2} fill={t.roof} />
      <Path d="M126 232 L206 160 L286 232 V342 H126Z" fill={t.wall} />
      <Path d="M126 232 L206 160 L286 232 V244 L206 174 L126 244Z" fill={t.roof} opacity={0.28} />
      <Path d="M106 238 L206 146 L306 238 L297 248 L206 166 L115 248Z" fill={t.roof} />
      <Rect x={148} y={236} width={66} height={60} rx={4} fill={t.roof} />
      {[[153, 241], [183, 241], [153, 268], [183, 268]].map(([x, y]) => <Rect key={x + '-' + y} x={x} y={y} width={26} height={23} fill={win} />)}
      <Circle cx={206} cy={204} r={11} fill={t.roof} /><Circle cx={206} cy={204} r={7.5} fill={win} />
      <Path d="M234 342 V262 a18 18 0 0 1 36 0 V342Z" fill={t.roof} /><Circle cx={262} cy={302} r={2.4} fill={win} />
      <Path d="M-60 360 L0 352 C90 318 160 334 230 336 C300 338 340 322 390 330 L450 340 V394 H-60Z" fill={t.near} />
      {lit && <Path d="M150 337 L212 337 L246 394 L100 394Z" fill={t.lit} opacity={0.28} />}
      <Path d="M-60 384 H0 C120 372 260 378 390 380 H450 V401 H-60Z" fill={t.bg} />
    </Svg>
  );
}

export function HouseGlyph({ lit, size = 22 }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22">
      <Path d="M2 10.500 11 3l9 7.500V19a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 2 19Z" fill={t.ink} />
      <Rect x={7.500} y={11} width={7} height={6} rx={1} fill={lit ? t.lit : t.dark ? t.surf : t.unlit} />
    </Svg>
  );
}
