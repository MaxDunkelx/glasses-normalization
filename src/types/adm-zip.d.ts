declare module 'adm-zip' {
  export interface IZipEntry {
    entryName: string;
    isDirectory: boolean;
    getData(): Buffer;
  }

  export default class AdmZip {
    constructor(zipPath: string);
    getEntries(): IZipEntry[];
  }
}

