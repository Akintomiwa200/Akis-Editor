export {};
declare global {
  interface Window {
    desktop?: {
      chooseWorkspace: () => Promise<string|null>;
      startTerminal: (command:string,cwd:string) => Promise<{ok:boolean;error?:string}>;
      stopTerminal: () => Promise<void>;
      onTerminalData: (listener:(event:{text?:string;exitCode?:number|null;done?:boolean})=>void) => ()=>void;
    };
  }
}
