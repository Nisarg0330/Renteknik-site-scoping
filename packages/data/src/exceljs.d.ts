// ExcelJS's prebuilt 'bare' browser bundle (no global polyfills) runs on Hermes; its main entry needs Node's fs/stream.
declare module 'exceljs/dist/exceljs.bare.min.js' {
  import ExcelJS from 'exceljs';
  export default ExcelJS;
}
