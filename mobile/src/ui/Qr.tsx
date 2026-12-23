/** A QR code drawn as one SVG path (qrcode-generator, pure JS, works on phone and web). */
import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export function Qr({ value, size = 200, color = '#171717', bg = '#FFFFFF' }: { value: string; size?: number; color?: string; bg?: string }) {
  const { d, n } = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(value);
    q.make();
    const count = q.getModuleCount();
    let p = '';
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (q.isDark(r, c)) p += `M${c + 2} ${r + 2}h1v1h-1z`;
    return { d: p, n: count + 4 };
  }, [value]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} accessibilityRole="image">
      <Rect width={n} height={n} fill={bg} />
      <Path d={d} fill={color} />
    </Svg>
  );
}
