import './globals.css';
import './workspace-extras.css';
import './terminal.css';
import './review.css';
import './desktop-theme.css';
import './views.css';
import '@xterm/xterm/css/xterm.css';
import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'Akis Studio', description: 'A desktop workspace for AI-assisted coding' };
export default function Layout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html> }
