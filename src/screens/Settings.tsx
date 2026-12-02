import { Check, Download, Eye, EyeOff, Loader2, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { exportBackup, importBackup } from '../lib/backup';
import { toast } from 'sonner';
import { SwitchVisual } from '../components/Controls';
import { Sheet } from '../components/Sheet';
import { checkKey } from '../lib/elevenlabs';
import { searchYouTube, SearchError } from '../lib/youtube';
import { useApp } from '../state/store';

type Status = { tone: 'ok' | 'bad' | 'muted'; text: string } | null;

function KeyField({
  id,
  label,
  saved,
  placeholder,
  onSave,
  onRemove,
  test,
}: {
  id: string;
  label: string;
  saved?: string;
  placeholder: string;
  onSave: (v: string) => Promise<void>;
  onRemove: () => Promise<void>;
  test: (v: string) => Promise<Status>;
}) {
  const [value, setValue] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const masked = saved ? `•••• ${saved.slice(-4)}` : '';

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    setBusy(true);
    const result = await test(v);
    setStatus(result);
    if (result?.tone !== 'bad') {
      await onSave(v);
      setValue('');
      toast.success(`${label} saved on this device`);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save}>
      <div className="field" style={{ marginBottom: 10 }}>
        <label className="field-label" htmlFor={id}>
          <span>{label}</span>
          {saved && <span className="tabular">{masked}</span>}
        </label>
        <div className="input-group">
          <input
            id={id}
            className="input"
            type={show ? 'text' : 'password'}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder={saved ? 'Paste a new key to replace it' : placeholder}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setStatus(null);
            }}
            aria-invalid={status?.tone === 'bad'}
          />
          <button type="button" className="icon-btn" aria-label={show ? 'Hide key' : 'Show key'} onClick={() => setShow(!show)}>
            {show ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button type="submit" className="btn btn-primary" disabled={!value.trim() || busy}>
          {busy ? <Loader2 size={17} className="spinner" aria-hidden="true" /> : null}
          {busy ? 'Checking…' : saved ? 'Replace key' : 'Save key'}
        </button>
        {saved && !value && (
          <>
            <button
              type="button"
              className="btn btn-quiet"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setStatus(await test(saved));
                setBusy(false);
              }}
            >
              Test
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                await onRemove();
                setStatus(null);
                toast(`${label} removed`);
              }}
            >
              Remove
            </button>
          </>
        )}
        {status && (
          <span className="key-status" data-tone={status.tone} role="status">
            {status.tone === 'ok' ? <Check size={15} /> : status.tone === 'bad' ? <X size={15} /> : null}
            {status.text}
          </span>
        )}
      </div>
    </form>
  );
}

export function SettingsSheet() {
  const open = useApp((s) => s.settingsOpen);
  const settings = useApp((s) => s.settings);
  const { setSettingsOpen, updateSettings } = useApp.getState();

  return (
    <Sheet open={open} onOpenChange={setSettingsOpen} title="Settings">
      <div className="settings-group">
        <h3>ElevenLabs</h3>
        <p>
          Powers Create a sound. Your key is stored only in this browser on this device and is sent only to ElevenLabs.
          Find it in your ElevenLabs profile under API keys.
        </p>
        <KeyField
          id="el-key"
          label="ElevenLabs API key"
          saved={settings.elevenLabsKey}
          placeholder="sk_…"
          onSave={(v) => updateSettings({ elevenLabsKey: v })}
          onRemove={() => updateSettings({ elevenLabsKey: undefined })}
          test={async (v) => {
            const r = await checkKey(v);
            if (r.ok) return { tone: 'ok', text: r.credits ? `Works · ${r.credits}` : 'Key works' };
            if (r.error.kind === 'network') return { tone: 'muted', text: 'Couldn’t check (offline?). Saved anyway.' };
            if (r.error.kind === 'bad-key') return { tone: 'bad', text: 'ElevenLabs rejected this key' };
            // Keys restricted to sound effects may not read the subscription: accept them.
            return { tone: 'muted', text: 'Saved. It’ll be checked on your first sound.' };
          }}
        />
      </div>

      <div className="settings-group">
        <h3>YouTube search</h3>
        <p>Optional. A YouTube Data API v3 key turns on search in Watch. Pasting links works without one.</p>
        <KeyField
          id="yt-key"
          label="YouTube API key"
          saved={settings.youtubeKey}
          placeholder="AIza…"
          onSave={(v) => updateSettings({ youtubeKey: v })}
          onRemove={() => updateSettings({ youtubeKey: undefined })}
          test={async (v) => {
            try {
              await searchYouTube(v, 'rain');
              return { tone: 'ok', text: 'Key works' };
            } catch (e) {
              if (e instanceof SearchError && e.kind === 'bad-key') return { tone: 'bad', text: 'YouTube rejected this key' };
              if (e instanceof SearchError && e.kind === 'quota') return { tone: 'muted', text: 'Valid, but out of quota today' };
              return { tone: 'muted', text: 'Couldn’t check (offline?). Saved anyway.' };
            }
          }}
        />
      </div>

      <div className="settings-group">
        <h3>Dailymotion</h3>
        <p>
          Optional. Adds a Dailymotion tab to Watch. Dailymotion only plays inside sites with their own player: on a
          computer, open Dailymotion Studio → Embed → Players → Create player, then paste its ID here (it starts with x,
          like x1ab2c).
        </p>
        <KeyField
          id="dm-player"
          label="Dailymotion player ID"
          saved={settings.dailymotionPlayerId}
          placeholder="x1ab2c"
          onSave={(v) => updateSettings({ dailymotionPlayerId: v.replace(/^.*\/player\//, '').replace(/\.html.*$/, '') })}
          onRemove={() => updateSettings({ dailymotionPlayerId: undefined })}
          test={async (v) => {
            const id = v.replace(/^.*\/player\//, '').replace(/\.html.*$/, '');
            return /^[a-z0-9]{3,20}$/i.test(id)
              ? { tone: 'ok', text: 'Saved. Try a Dailymotion video.' }
              : { tone: 'bad', text: 'That doesn’t look like a player ID' };
          }}
        />
      </div>

      <div className="settings-group">
        <h3>Playback</h3>
        <button
          type="button"
          className="toggle-row"
          role="switch"
          aria-checked={Boolean(settings.lockScreenMode)}
          onClick={() => updateSettings({ lockScreenMode: !settings.lockScreenMode })}
        >
          <span>
            <span style={{ display: 'block', fontWeight: 600 }}>Keep playing when locked</span>
            <span className="row-sub" style={{ whiteSpace: 'normal' }}>
              Plays the mix through a media stream so iOS treats it like music. Turn off if you hear nothing.
            </span>
          </span>
          <SwitchVisual on={Boolean(settings.lockScreenMode)} />
        </button>
      </div>

      <BackupGroup />

      <div className="settings-group" style={{ marginBottom: 8 }}>
        <h3>About</h3>
        <p style={{ marginBottom: 0 }}>
          Sleepy keeps everything (mixes, your sounds, keys, recents) on this device. Nothing is uploaded except the
          requests you make to ElevenLabs and YouTube.
        </p>
      </div>
    </Sheet>
  );
}

function BackupGroup() {
  const [includeKeys, setIncludeKeys] = useState(true);
  const [busy, setBusy] = useState<'save' | 'restore' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function save() {
    setBusy('save');
    try {
      const file = await exportBackup(includeKeys);
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        // iPhone: opens the share sheet, where "Save to Files" keeps it in iCloud Drive.
        await navigator.share({ files: [file], title: 'Sleepy backup' });
      } else {
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
      toast.success('Backup ready');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error('Couldn’t make the backup. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function restore(file: File) {
    setBusy('restore');
    try {
      const r = await importBackup(file);
      toast.success(
        `Restored ${r.mixes} ${r.mixes === 1 ? 'mix' : 'mixes'} and ${r.sounds} ${r.sounds === 1 ? 'sound' : 'sounds'}${r.keys ? ', plus your keys' : ''}`,
      );
      // Reload so every screen picks up the restored data cleanly.
      setTimeout(() => location.reload(), 900);
    } catch (e) {
      toast.error((e as Error).message || 'Couldn’t restore that file.');
      setBusy(null);
    }
  }

  return (
    <div className="settings-group">
      <h3>Backup</h3>
      <p>
        Your mixes, sounds and keys already stay saved on this device. A backup file keeps them safe if Safari’s data is
        cleared, and moves them to a new phone or the iPhone app later.
      </p>
      <button
        type="button"
        className="toggle-row"
        role="switch"
        aria-checked={includeKeys}
        onClick={() => setIncludeKeys(!includeKeys)}
        style={{ marginBottom: 8 }}
      >
        <span>
          <span style={{ display: 'block', fontWeight: 600 }}>Include API keys</span>
          <span className="row-sub" style={{ whiteSpace: 'normal' }}>
            Handy for restoring, but keep the file private if this is on.
          </span>
        </span>
        <SwitchVisual on={includeKeys} />
      </button>
      <div className="btn-row">
        <button type="button" className="btn btn-quiet" onClick={save} disabled={busy !== null}>
          {busy === 'save' ? <Loader2 size={17} className="spinner" aria-hidden="true" /> : <Download size={17} aria-hidden="true" />}
          Save backup
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
          {busy === 'restore' ? <Loader2 size={17} className="spinner" aria-hidden="true" /> : <Upload size={17} aria-hidden="true" />}
          Restore
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (f) restore(f);
        }}
      />
    </div>
  );
}
