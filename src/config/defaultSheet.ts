// กำหนด Spreadsheet ID เริ่มต้นของร้าน (หรือผ่านตัวแปรสภาพแวดล้อม VITE_DEFAULT_SPREADSHEET_ID)
// เพื่อให้ระบบผูกกับ Google Sheet นี้ให้อัตโนมัติสำหรับทุกเครื่องและลูกค้าทุกคน
export const DEFAULT_BOUND_SPREADSHEET_ID = (
  import.meta.env.VITE_DEFAULT_SPREADSHEET_ID ||
  '1ZZHddmu1oCKstos9JVYMI5LZFHtafXjQVBzsyrNKv2E'
).trim();

export const DEFAULT_BOUND_SHEET_TAB = (
  import.meta.env.VITE_DEFAULT_SHEET_TAB || 'ชีต1'
).trim();
