import { Settings } from 'lucide-react';
import { MoonIcon } from '../components/Icons';
import { useApp } from '../state/store';

export function TopBar() {
  return (
    <header className="topbar">
      <span className="wordmark">
        <MoonIcon size={20} />
        Sleepy
      </span>
      <button type="button" className="icon-btn" aria-label="Settings" onClick={() => useApp.getState().setSettingsOpen(true)}>
        <Settings size={22} strokeWidth={1.8} />
      </button>
    </header>
  );
}
