export {};
declare global {
  interface Window {
    desktop?: {
      chooseWorkspace: () => Promise<string|null>;
      terminalShells: () => Promise<{ id: string; label: string }[]>;
      createTerminal: (options: { cwd: string; shell?: string; cols?: number; rows?: number }) => Promise<{
        ok: boolean;
        id?: string;
        shell?: string;
        label?: string;
        cwd?: string;
        availableShells?: { id: string; label: string }[];
        error?: string;
      }>;
      sendTerminalInput: (id: string, data: string) => Promise<{ ok: boolean }>;
      resizeTerminal: (id: string, cols: number, rows: number) => Promise<{ ok: boolean }>;
      closeTerminal: (id: string) => Promise<{ ok: boolean }>;
      closeAllTerminals: () => Promise<{ ok: boolean }>;
      onTerminalData: (listener: (event: { id: string; text: string }) => void) => () => void;
      onTerminalExit: (listener: (event: { id: string; exitCode: number }) => void) => () => void;
    };
  }
}
