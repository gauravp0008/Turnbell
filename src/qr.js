import QRCode from '../vendor/qr/index.js';
import levels from '../vendor/qr/QRErrorCorrectLevel.js';

// Encode the server's own ASCII IPv4 URL. No external QR service or tracking.
export function qrSvg(url) {
  const qr = new QRCode(0, levels.M);
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (qr.isDark(y,x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges">
    <rect width="100%" height="100%" fill="white"/><path fill="#102e28" d="${path}"/></svg>`;
}
