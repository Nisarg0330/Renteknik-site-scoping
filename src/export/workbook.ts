// Web: the shared workbook builder with ExcelJS loaded lazily, returned as a Blob.
import { workbookBytes, type WorkbookInput } from '../data/repo';

export { PALETTE_KEYS, type MissingPhoto, type Palette, type WorkbookInput } from '../data/repo';
export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function buildWorkbook(input: WorkbookInput): Promise<Blob> {
  const excel = (await import('exceljs')).default;
  return new Blob([await workbookBytes(input, excel)], { type: XLSX });
}
