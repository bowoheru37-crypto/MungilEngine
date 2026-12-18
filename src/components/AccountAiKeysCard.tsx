import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { signInWithGoogleForCloudSave, signOutFromCloudSave } from '../engine/firebaseClient';
import { useUserProviderKeys } from '../engine/useUserProviderKeys';
import {
  PROVIDER_CREDENTIAL_CATALOG,
  USER_PROVIDER_KEY_FIELDS,
  VALID_PREFERRED_TEXT_PROVIDERS,
  createEmptyUserProviderKeys,
  sanitizeProviderKeyInput,
  userProviderKeyVault,
  type PreferredTextProvider,
  type UserProviderKeyField,
  type UserProviderKeysMap,
} from '../engine/userProviderKeys';

interface AccountAiKeysCardProps {
  compact?: boolean;
  expandTrigger?: number;
  onVaultUpdated?: () => void;
}

const TEXT_PROVIDER_LABELS: Record<PreferredTextProvider, string> = {
  auto: 'Auto (Utamakan Kunci Pribadi Terpasang)',
  'google-gemini': 'Google Gemini',
  groq: 'Groq Cloud',
  cerebras: 'Cerebras Inference',
  'cloudflare-workers-ai': 'Cloudflare Workers AI',
  openrouter: 'OpenRouter',
  'nvidia-nim': 'NVIDIA NIM',
  mistral: 'Mistral La Plateforme',
  cohere: 'Cohere API',
  huggingface: 'Hugging Face',
  'github-models': 'GitHub Models',
  'meta-model-api': 'Meta Model API',
  'lm-studio': 'LM Studio Tunnel',
  ollama: 'Ollama',
};

function isPermissionDeniedError(msg: string | null): boolean {
  if (!msg) return false;
  return /permission[_ -]?denied|missing or insufficient permissions/i.test(msg);
}

export const AccountAiKeysCard: React.FC<AccountAiKeysCardProps> = ({
  compact = false,
  expandTrigger = 0,
  onVaultUpdated,
}) => {
  const snap = useUserProviderKeys();
  const [expanded, setExpanded] = useState(!compact);
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [draftKeys, setDraftKeys] = useState<UserProviderKeysMap>(() => ({ ...snap.keys }));
  const [draftPreferUserKeys, setDraftPreferUserKeys] = useState<boolean>(snap.preferUserKeys);
  const [draftPreferredText, setDraftPreferredText] = useState<PreferredTextProvider>(snap.preferredTextProvider);
  const [revealed, setRevealed] = useState<Partial<Record<UserProviderKeyField, boolean>>>({});

  // Keep draft inputs synchronized whenever Google login loads or clears another user's vault.
  const syncedSignature = useMemo(
    () =>
      JSON.stringify({
        uid: snap.user?.uid ?? null,
        prefer: snap.preferUserKeys,
        text: snap.preferredTextProvider,
        keys: snap.keys,
        serverActive: snap.serverVaultActive,
        fields: snap.configuredFields,
      }),
    [snap.user?.uid, snap.preferUserKeys, snap.preferredTextProvider, snap.keys, snap.serverVaultActive, snap.configuredFields]
  );

  useEffect(() => {
    setDraftKeys({ ...snap.keys });
    setDraftPreferUserKeys(snap.preferUserKeys);
    setDraftPreferredText(snap.preferredTextProvider);
    setConfirmClear(false);
    // Intentionally depend on serialized vault snapshot so external login sync resets cleanly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncedSignature]);

  useEffect(() => {
    if (expandTrigger > 0) {
      setExpanded(true);
    }
  }, [expandTrigger]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthNotice(null);
    setSaveNotice(null);
    try {
      const res = await signInWithGoogleForCloudSave();
      if (!res.ok) {
        setAuthNotice(res.error || 'Google Sign-In gagal atau dibatalkan.');
      } else {
        onVaultUpdated?.();
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthBusy(true);
    setAuthNotice(null);
    setSaveNotice(null);
    try {
      await signOutFromCloudSave();
      setRevealed({});
      onVaultUpdated?.();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleFieldChange = (field: UserProviderKeyField, rawValue: string) => {
    const cleaned = sanitizeProviderKeyInput(rawValue, field);
    setDraftKeys((prev) => ({ ...prev, [field]: cleaned }));
    setSaveNotice(null);
  };

  const handleSaveVault = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaveNotice(null);
    setConfirmClear(false);
    const cleanedKeys = createEmptyUserProviderKeys();
    for (const field of USER_PROVIDER_KEY_FIELDS) {
      cleanedKeys[field] = sanitizeProviderKeyInput(draftKeys[field], field);
    }

    const res = await userProviderKeyVault.saveVault({
      preferUserKeys: draftPreferUserKeys,
      preferredTextProvider: draftPreferredText,
      keys: cleanedKeys,
    });

    if (res.ok) {
      if (snap.serverVaultActive) {
        setDraftKeys(createEmptyUserProviderKeys());
        setRevealed({});
      }
      setSaveNotice({
        tone: snap.user ? 'ok' : 'warn',
        text: snap.user
          ? `API key tersimpan & terhubung otomatis ke akun ${snap.user.displayName}.`
          : 'API key aktif untuk sesi browser ini. Login Google untuk sinkronisasi otomatis ke akun Anda.',
      });
      onVaultUpdated?.();
    } else if (isPermissionDeniedError(res.error ?? null)) {
      setSaveNotice({
        tone: 'warn',
        text: 'API key aktif di sesi akun ini, tetapi sinkronisasi cloud menunggu deploy firestore.rules pada project Firebase.',
      });
      onVaultUpdated?.();
    } else {
      setSaveNotice({
        tone: 'err',
        text: res.error || 'Gagal menyimpan API key.',
      });
    }
  };

  const handleRemoveProvider = async (providerId: string, label: string) => {
    setSaveNotice(null);
    setConfirmClear(false);
    const catalogEntry = PROVIDER_CREDENTIAL_CATALOG.find((item) => item.id === providerId);
    if (catalogEntry) {
      setDraftKeys((prev) => ({
        ...prev,
        [catalogEntry.keyField]: '',
        ...(catalogEntry.accountField ? { [catalogEntry.accountField]: '' } : {}),
      }));
    }
    const res = await userProviderKeyVault.removeProvider(providerId);
    if (res.ok) {
      setSaveNotice({ tone: 'ok', text: `Kredensial ${label} telah dihapus.` });
      onVaultUpdated?.();
    } else {
      setSaveNotice({
        tone: 'err',
        text: res.error || `Gagal menghapus kredensial ${label}.`,
      });
    }
  };

  const handleClearAll = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setDraftKeys(createEmptyUserProviderKeys());
    setDraftPreferredText('auto');
    setRevealed({});
    const res = await userProviderKeyVault.clearAllKeys();
    if (res.ok) {
      setSaveNotice({ tone: 'ok', text: 'Semua API key pribadi telah dihapus.' });
      onVaultUpdated?.();
    } else {
      setSaveNotice({
        tone: 'warn',
        text: isPermissionDeniedError(res.error ?? null)
          ? 'Key sesi dibersihkan dari memori browser.'
          : res.error || 'Gagal menghapus key cloud.',
      });
    }
  };

  const configuredCount = snap.configuredProviders.length;
  const syncLabel = !snap.user
    ? 'Belum Login'
    : snap.status === 'loading'
      ? 'Memuat Akun...'
      : snap.status === 'saving'
        ? 'Menyimpan...'
        : snap.status === 'synced'
          ? 'Terhubung Akun'
          : snap.status === 'error'
            ? 'Aktif di Sesi'
            : 'Siap';

  return (
    <section
      data-testid="account-ai-keys-card"
      aria-label="Google Account & Personal AI API Keys"
      className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 dark:border-slate-800 dark:bg-[#101725]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {snap.user?.photoUrl ? (
            <img
              src={snap.user.photoUrl}
              alt={snap.user.displayName}
              referrerPolicy="no-referrer"
              className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-700"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300">
              <KeyRound className="h-4 w-4" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="truncate text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                {snap.user ? snap.user.displayName : 'Akun Google & API Key Pribadi'}
              </h2>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                  snap.hasPersonalGeminiKey
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {snap.hasPersonalGeminiKey ? 'Gemini Key Aktif' : `${configuredCount} Provider Aktif`}
              </span>
              <span className="rounded-md bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                {syncLabel}
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {snap.user
                ? `${snap.user.email || snap.user.uid} · Otomatis pakai API key akun Anda sendiri (${configuredCount}/14 provider)`
                : 'Login Google agar Gemini & semua API key AI terhubung otomatis ke akun masing-masing'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {snap.user ? (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleGoogleSignOut()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="google-signin-ai-keys-btn"
              disabled={authBusy}
              onClick={() => void handleGoogleSignIn()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{authBusy ? 'Menghubungkan...' : 'Login Google'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="toggle-ai-keys-drawer-btn"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-bold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{expanded ? 'Tutup Vault Key' : 'Atur API Key'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {authNotice && (
        <div
          role="alert"
          className="mt-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200"
        >
          {authNotice}
        </div>
      )}

      {snap.status === 'error' && snap.lastError && (
        <div
          role="status"
          className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {isPermissionDeniedError(snap.lastError)
              ? 'Sinkronisasi cloud Firestore menunggu deploy firestore.rules pada project Firebase; key yang Anda masukkan tetap dipakai otomatis pada sesi ini.'
              : snap.lastError}
          </span>
        </div>
      )}

      {expanded && (
        <form onSubmit={(e) => void handleSaveVault(e)} className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#090d16] cursor-pointer">
              <div>
                <div className="font-bold text-slate-900 dark:text-white">
                  Utamakan API Key Akun Pribadi
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Hemat kuota server &amp; langsung gunakan kuota/tier akun pribadi
                </div>
              </div>
              <input
                type="checkbox"
                checked={draftPreferUserKeys}
                onChange={(e) => {
                  setDraftPreferUserKeys(e.target.checked);
                  setSaveNotice(null);
                }}
                className="h-4 w-4 shrink-0 accent-amber-500"
              />
            </label>

            <label className="block rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#090d16]">
              <span className="mb-1 block font-bold text-slate-900 dark:text-white">
                Provider Teks Utama (Prompt Director)
              </span>
              <select
                aria-label="Provider Teks Utama"
                value={draftPreferredText}
                onChange={(e) => {
                  setDraftPreferredText(e.target.value as PreferredTextProvider);
                  setSaveNotice(null);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101725] dark:text-white"
              >
                {VALID_PREFERRED_TEXT_PROVIDERS.map((pid) => (
                  <option key={pid} value={pid}>
                    {TEXT_PROVIDER_LABELS[pid]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {PROVIDER_CREDENTIAL_CATALOG.map((item) => {
              const primaryValue = draftKeys[item.keyField];
              const secondaryField = item.accountField;
              const secondaryValue = secondaryField ? draftKeys[secondaryField] : '';
              const primaryVisible = Boolean(revealed[item.keyField]);
              const secondaryVisible = secondaryField ? Boolean(revealed[secondaryField]) : false;
              const primarySavedOnServer = snap.serverVaultActive && snap.configuredFields.includes(item.keyField);
              const secondarySavedOnServer = Boolean(
                secondaryField && snap.serverVaultActive && snap.configuredFields.includes(secondaryField),
              );
              const hasPrimary = primarySavedOnServer || Boolean(primaryValue);
              const hasSecondary = secondarySavedOnServer || Boolean(secondaryValue);
              const isConfigured = secondaryField && item.id === 'cloudflare-workers-ai'
                ? (hasPrimary && hasSecondary)
                : hasPrimary;

              return (
                <div
                  key={item.id}
                  data-testid={`provider-key-card-${item.id}`}
                  className={`rounded-xl border p-3 space-y-2 ${
                    item.id === 'google-gemini'
                      ? 'border-amber-500/45 bg-amber-500/5 dark:bg-amber-500/10 md:col-span-2'
                      : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#090d16]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {item.label}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            isConfigured
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {isConfigured ? 'Aktif' : 'Kosong'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.tasksSummary} · <span className="font-mono">{item.consoleHint}</span>
                      </p>
                    </div>
                    {isConfigured && (
                      <button
                        type="button"
                        data-testid={`remove-provider-${item.id}`}
                        disabled={snap.status === 'saving'}
                        onClick={() => void handleRemoveProvider(item.id, item.label)}
                        className="shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:border-rose-400 hover:text-rose-600 disabled:opacity-50 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-300 cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type={primaryVisible || item.isEndpoint ? 'text' : 'password'}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={512}
                      aria-label={`${item.label} credential`}
                      data-testid={`input-${item.keyField}`}
                      value={primaryValue}
                      onChange={(e) => handleFieldChange(item.keyField, e.target.value)}
                      placeholder={primarySavedOnServer ? 'Tersimpan terenkripsi (isi untuk ganti)' : item.placeholder}
                      className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#101725] dark:text-white"
                    />
                    {!item.isEndpoint && (
                      <button
                        type="button"
                        aria-label={primaryVisible ? `Sembunyikan ${item.label}` : `Tampilkan ${item.label}`}
                        onClick={() => setRevealed((prev) => ({ ...prev, [item.keyField]: !prev[item.keyField] }))}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-300 cursor-pointer"
                      >
                        {primaryVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    )}
                  </div>

                  {secondaryField && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type={secondaryVisible || item.id === 'cloudflare-workers-ai' ? 'text' : 'password'}
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={secondaryField === 'cloudflareAccountId' ? 128 : 512}
                        aria-label={`${item.label} ${item.accountPlaceholder || 'secondary credential'}`}
                        data-testid={`input-${secondaryField}`}
                        value={secondaryValue}
                        onChange={(e) => handleFieldChange(secondaryField, e.target.value)}
                        placeholder={secondarySavedOnServer ? 'Tersimpan terenkripsi (isi untuk ganti)' : (item.accountPlaceholder || 'Account / Token')}
                        className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#101725] dark:text-white"
                      />
                      {item.id !== 'cloudflare-workers-ai' && (
                        <button
                          type="button"
                          aria-label={secondaryVisible ? 'Sembunyikan token' : 'Tampilkan token'}
                          onClick={() => setRevealed((prev) => ({ ...prev, [secondaryField]: !prev[secondaryField] }))}
                          className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-300 cursor-pointer"
                        >
                          {secondaryVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {snap.serverVaultActive
                ? 'Kunci terenkripsi AES-256-GCM per UID di server (tidak disimpan di localStorage atau browser).'
                : 'Disimpan terpisah per UID Google pada Firestore (tidak pernah masuk ke localStorage).'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleClearAll()}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                  confirmClear
                    ? 'border-rose-500 bg-rose-500 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-rose-400 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-300'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{confirmClear ? 'Konfirmasi Hapus Semua' : 'Hapus Semua'}</span>
              </button>

              <button
                type="submit"
                data-testid="save-ai-keys-btn"
                disabled={snap.status === 'saving'}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {snap.status === 'saving'
                    ? 'Menyimpan...'
                    : snap.user
                      ? 'Simpan ke Akun Google'
                      : 'Aktifkan untuk Sesi Ini'}
                </span>
              </button>
            </div>
          </div>

          {saveNotice && (
            <div
              role="status"
              className={`rounded-xl border px-3 py-2 text-xs ${
                saveNotice.tone === 'ok'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                  : saveNotice.tone === 'warn'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200'
              }`}
            >
              {saveNotice.text}
            </div>
          )}
        </form>
      )}
    </section>
  );
};
