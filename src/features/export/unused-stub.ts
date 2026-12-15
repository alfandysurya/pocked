// jsPDF lazy-loads html2canvas, dompurify and canvg only for doc.html() and SVG images, which the
// report never uses. vite.config.ts aliases them here so they are not built or precached (~380 KB).
const unavailable = () => { throw new Error('Not available in Pockéd') }
export default unavailable
export const Canvg = unavailable
