// Cuts away the empty, see-through space around a picture so it fills its spot.
// Shared by creature.js and background.js.
async function trimPicture(blob) {
  const bmp = await createImageBitmap(blob);
  const canvas = (w, h) => new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)); // keep huge pictures quick
  const full = canvas(bmp.width * k, bmp.height * k), fx = full.getContext('2d', { willReadFrequently: true });
  fx.drawImage(bmp, 0, 0, full.width, full.height);
  const { data } = fx.getImageData(0, 0, full.width, full.height);
  const cols = new Uint32Array(full.width), rows = new Uint32Array(full.height);
  for (let y = 0, i = 3; y < full.height; y++) for (let x = 0; x < full.width; x++, i += 4) if (data[i] > 24) { cols[x]++; rows[y]++; }
  const range = (counts, across) => { // skip lines with only a stray speck in them
    const min = Math.max(1, across * 0.006), hit = n => n >= min;
    const a = counts.findIndex(hit), b = counts.findLastIndex(hit);
    return a < 0 ? [0, counts.length] : [Math.max(0, a - 2), Math.min(counts.length, b + 3)];
  };
  const [x0, x1] = range(cols, full.height), [y0, y1] = range(rows, full.width);
  const s = Math.min(1, 320 / Math.max(x1 - x0, y1 - y0));
  const out = canvas((x1 - x0) * s, (y1 - y0) * s), ox = out.getContext('2d');
  ox.imageSmoothingQuality = 'high';
  ox.drawImage(full, x0, y0, x1 - x0, y1 - y0, 0, 0, out.width, out.height);
  const bytes = new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return 'data:image/png;base64,' + btoa(bin);
}
