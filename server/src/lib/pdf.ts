/** the server's print-to-PDF (the same print pages as the ERP, rendered by the server's headless browser);
 *  set once at start-up by server.ts, so routes can hand out a bill's PDF (Customer app) */
export type PdfMaker = (link: string, companyId: number) => Promise<Buffer>;
let maker: PdfMaker | null = null;
export const setPdfMaker = (m: PdfMaker) => { maker = m; };
export const pdfMakerOf = () => maker;
