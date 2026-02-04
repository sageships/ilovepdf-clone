declare module '@neslinesli93/qpdf-wasm' {
  interface QpdfModule {
    FS: {
      writeFile(path: string, data: Uint8Array): void;
      readFile(path: string): Uint8Array;
      unlink(path: string): void;
    };
    callMain(args: string[]): number;
  }
  
  interface CreateModuleOptions {
    locateFile?: () => string;
    noInitialRun?: boolean;
    preRun?: Array<(module: QpdfModule) => void>;
  }
  
  export default function createModule(options?: CreateModuleOptions): Promise<QpdfModule>;
}
