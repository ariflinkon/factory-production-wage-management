/** ১-বিট ছবি → ESC/POS raster (GS v 0)। বাংলা যুক্তাক্ষর প্রিন্টারের ফন্টে ভাঙে, তাই সবসময় ছবি। */
export function escposRaster(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, opt: { cut?: boolean; threshold?: number } = {}): Uint8Array {
  const bytes = Math.ceil(width / 8), band = 128, out: number[] = [0x1b, 0x40];
  for (let y0 = 0; y0 < height; y0 += band) {
    const h = Math.min(band, height - y0);
    out.push(0x1d, 0x76, 0x30, 0, bytes & 255, bytes >> 8, h & 255, h >> 8);
    for (let y = y0; y < y0 + h; y++) for (let b = 0; b < bytes; b++) {
      let v = 0;
      for (let k = 0; k < 8; k++) {
        const x = b * 8 + k;
        if (x >= width) continue;
        const i = (y * width + x) * 4, a = rgba[i + 3]! / 255;
        const g = (rgba[i]! * 0.299 + rgba[i + 1]! * 0.587 + rgba[i + 2]! * 0.114) * a + 255 * (1 - a);
        if (g < (opt.threshold ?? 160)) v |= 0x80 >> k;
      }
      out.push(v);
    }
  }
  out.push(0x1b, 0x64, 4);
  if (opt.cut !== false) out.push(0x1d, 0x56, 1);
  return Uint8Array.from(out);
}
