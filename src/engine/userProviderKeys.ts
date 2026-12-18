/**
 * Per-user AI provider API key vault bound to Firebase Google Auth UID.
 *
 * Keys live strictly in process memory while signed in and sync to the
 * authenticated owner's `/userProviderKeys/{uid}` Firestore document.
 * Credentials are NEVER persisted to localStorage, sessionStorage, or URLs.
 */

export const USER_PROVIDER_KEY_FIELDS = [
  'geminiApiKey',
  'groqApiKey',
  'cerebrasApiKey',
  'cloudflareApiToken',
  'cloudflareAccountId',
  'openrouterApiKey',
  'nvidiaApiKey',
  'mistralApiKey',
  'cohereApiKey',
  'huggingfaceApiKey',
  'githubModelsToken',
  'stabilityApiKey',
  'braveApiKey',
  'metaApiKey',
  'lmStudioEndpoint',
  'lmStudioApiToken',
] as const;

export type UserProviderKeyField = (typeof USER_PROVIDER_KEY_FIELDS)[number];
export type UserProviderKeysMap = Record<UserProviderKeyField, string>;

export const VALID_PREFERRED_TEXT_PROVIDERS = [
  'auto',
  'google-gemini',
  'groq',
  'cerebras',
  'cloudflare-workers-ai',
  'openrouter',
  'nvidia-nim',
  'mistral',
  'cohere',
  'huggingface',
  'github-models',
  'meta-model-api',
  'lm-studio',
  'ollama',
] as const;

export type PreferredTextProvider = (typeof VALID_PREFERRED_TEXT_PROVIDERS)[number];

export const VALID_PREFERRED_IMAGE_PROVIDERS = [
  'auto',
  'local-fast-raster',
  'google-gemini',
  'cloudflare-workers-ai',
  'stability-ai',
  'huggingface',
  'stable-diffusion-webui',
  'comfyui',
  'pollinations-ai',
] as const;

export type PreferredImageProvider = (typeof VALID_PREFERRED_IMAGE_PROVIDERS)[number];

export interface ProviderCredentialCatalogItem {
  readonly id: string;
  readonly label: string;
  readonly keyField: UserProviderKeyField;
  readonly accountField?: UserProviderKeyField;
  readonly placeholder: string;
  readonly accountPlaceholder?: string;
  readonly tasksSummary: string;
  readonly consoleHint: string;
  readonly isEndpoint?: boolean;
}

export const PROVIDER_CREDENTIAL_CATALOG: readonly ProviderCredentialCatalogItem[] = [
  {
    id: 'google-gemini',
    label: 'Google Gemini / AI Studio',
    keyField: 'geminiApiKey',
    placeholder: 'AIza...',
    tasksSummary: 'Images, Lyria Music, Omni Video, Genie 4 Worlds, Decisions, Qolbu Guide & Prompt Director',
    consoleHint: 'aistudio.google.com/apikey',
  },
  {
    id: 'groq',
    label: 'Groq Cloud',
    keyField: 'groqApiKey',
    placeholder: 'gsk_...',
    tasksSummary: 'Ultra-fast Prompt Director & text/code reasoning',
    consoleHint: 'console.groq.com/keys',
  },
  {
    id: 'cerebras',
    label: 'Cerebras Inference',
    keyField: 'cerebrasApiKey',
    placeholder: 'csk-...',
    tasksSummary: 'High-speed Prompt Director & game logic generation',
    consoleHint: 'cloud.cerebras.ai',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    keyField: 'openrouterApiKey',
    placeholder: 'sk-or-v1-...',
    tasksSummary: 'Multi-model text routing & free-tier game prompts',
    consoleHint: 'openrouter.ai/keys',
  },
  {
    id: 'cloudflare-workers-ai',
    label: 'Cloudflare Workers AI',
    keyField: 'cloudflareApiToken',
    accountField: 'cloudflareAccountId',
    placeholder: 'Cloudflare API Token',
    accountPlaceholder: 'Account ID (hex/alphanumeric)',
    tasksSummary: 'Text Prompt Director + FLUX.2 image generation',
    consoleHint: 'dash.cloudflare.com',
  },
  {
    id: 'nvidia-nim',
    label: 'NVIDIA NIM',
    keyField: 'nvidiaApiKey',
    placeholder: 'nvapi-...',
    tasksSummary: 'Open-weights reasoning & prompt direction',
    consoleHint: 'build.nvidia.com',
  },
  {
    id: 'mistral',
    label: 'Mistral La Plateforme',
    keyField: 'mistralApiKey',
    placeholder: 'Mistral API key',
    tasksSummary: 'Mistral text & coding generation',
    consoleHint: 'console.mistral.ai',
  },
  {
    id: 'cohere',
    label: 'Cohere API',
    keyField: 'cohereApiKey',
    placeholder: 'Cohere API key',
    tasksSummary: 'Command-R structured prompt synthesis',
    consoleHint: 'dashboard.cohere.com',
  },
  {
    id: 'huggingface',
    label: 'Hugging Face Inference',
    keyField: 'huggingfaceApiKey',
    placeholder: 'hf_...',
    tasksSummary: 'FLUX.1-schnell / SDXL images & open text models',
    consoleHint: 'huggingface.co/settings/tokens',
  },
  {
    id: 'github-models',
    label: 'GitHub Models',
    keyField: 'githubModelsToken',
    placeholder: 'github_pat_...',
    tasksSummary: 'Prototyping text & code generation quota',
    consoleHint: 'github.com/settings/tokens',
  },
  {
    id: 'stability-ai',
    label: 'Stability AI',
    keyField: 'stabilityApiKey',
    placeholder: 'sk-...',
    tasksSummary: 'Stable Image Core asset rendering',
    consoleHint: 'platform.stability.ai',
  },
  {
    id: 'brave-search',
    label: 'Brave Search API',
    keyField: 'braveApiKey',
    placeholder: 'BSA...',
    tasksSummary: 'Live web research grounding for Qolbu AI',
    consoleHint: 'brave.com/search/api',
  },
  {
    id: 'meta-model-api',
    label: 'Meta Model API (Muse)',
    keyField: 'metaApiKey',
    placeholder: 'Meta API key',
    tasksSummary: 'Creative game narrative & Prompt Director',
    consoleHint: 'llama.developer.meta.com',
  },
  {
    id: 'lm-studio',
    label: 'LM Studio (Remote / Tunnel)',
    keyField: 'lmStudioEndpoint',
    accountField: 'lmStudioApiToken',
    placeholder: 'https://your-lm-studio-tunnel or ws://127.0.0.1:1234',
    accountPlaceholder: 'Optional API Token',
    tasksSummary: 'Self-hosted or LAN local model inference',
    consoleHint: 'lmstudio.ai',
    isEndpoint: true,
  },
] as const;

export interface ServerProviderVaultSummary {
  hasVault: boolean;
  preferences: {
    preferUserKeys: boolean;
    preferredTextProvider: PreferredTextProvider;
    preferredImageProvider: PreferredImageProvider;
  };
  configuredProviders: string[];
  configuredFields: UserProviderKeyField[];
  hasPersonalGeminiKey: boolean;
  updatedAt?: string | null;
}

export interface ServerProviderVaultTransport {
  mode: 'server-metadata';
  fetchMetadata: (uid: string) => Promise<ServerProviderVaultSummary | null>;
  savePartial: (
    uid: string,
    payload: {
      preferences: {
        preferUserKeys: boolean;
        preferredTextProvider: PreferredTextProvider;
        preferredImageProvider: PreferredImageProvider;
      };
      secrets: Partial<UserProviderKeysMap>;
    },
  ) => Promise<ServerProviderVaultSummary>;
  removeProvider: (uid: string, providerId: string) => Promise<ServerProviderVaultSummary>;
  clearVault: (uid: string) => Promise<ServerProviderVaultSummary>;
}

export interface UserProviderVaultUser {
  uid: string;
  displayName: string;
  email: string | null;
  photoUrl: string | null;
}

export interface UserProviderVaultData {
  preferUserKeys: boolean;
  preferredTextProvider: PreferredTextProvider;
  preferredImageProvider: PreferredImageProvider;
  keys: UserProviderKeysMap;
}

export type UserProviderVaultStatus = 'idle' | 'loading' | 'saving' | 'synced' | 'error';

export interface UserProviderVaultSnapshot extends UserProviderVaultData {
  authReady: boolean;
  user: UserProviderVaultUser | null;
  status: UserProviderVaultStatus;
  configuredProviders: string[];
  configuredFields: UserProviderKeyField[];
  hasPersonalGeminiKey: boolean;
  serverVaultActive: boolean;
  lastSyncedAtIso: string | null;
  lastError: string | null;
}

export interface UserProviderVaultTransport {
  fetchVault: (uid: string) => Promise<UserProviderVaultData | null>;
  saveVault: (uid: string, data: UserProviderVaultData) => Promise<void>;
  clearVault: (uid: string) => Promise<void>;
}

export function createEmptyUserProviderKeys(): UserProviderKeysMap {
  return {
    geminiApiKey: '',
    groqApiKey: '',
    cerebrasApiKey: '',
    cloudflareApiToken: '',
    cloudflareAccountId: '',
    openrouterApiKey: '',
    nvidiaApiKey: '',
    mistralApiKey: '',
    cohereApiKey: '',
    huggingfaceApiKey: '',
    githubModelsToken: '',
    stabilityApiKey: '',
    braveApiKey: '',
    metaApiKey: '',
    lmStudioEndpoint: '',
    lmStudioApiToken: '',
  };
}

export function createDefaultUserProviderVaultData(): UserProviderVaultData {
  return {
    preferUserKeys: true,
    preferredTextProvider: 'auto',
    preferredImageProvider: 'auto',
    keys: createEmptyUserProviderKeys(),
  };
}

const PRINTABLE_ASCII_REGEX = /^[ -~]{0,512}$/;
const ACCOUNT_ID_REGEX = /^[A-Za-z0-9_-]{0,128}$/;

export function sanitizeProviderKeyInput(value: unknown, field: UserProviderKeyField): string {
  if (typeof value !== 'string') return '';
  const cleaned = value.trim().replace(/[\r\n\t\u0000-\u001f\u007f]/g, '');
  if (!cleaned) return '';
  if (field === 'cloudflareAccountId') {
    if (cleaned.length > 128) return '';
    return ACCOUNT_ID_REGEX.test(cleaned) ? cleaned : cleaned.replace(/[^A-Za-z0-9_-]/g, '');
  }
  if (cleaned.length > 512) return '';
  if (PRINTABLE_ASCII_REGEX.test(cleaned)) return cleaned;
  // Strip any non-printable-ASCII characters so HTTP headers & validation stay consistent.
  return Array.from(cleaned)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code <= 0x7e;
    })
    .join('')
    .slice(0, 512);
}

export function sanitizeUserProviderVaultData(raw: unknown): UserProviderVaultData {
  const defaults = createDefaultUserProviderVaultData();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const preferUserKeys = typeof obj.preferUserKeys === 'boolean' ? obj.preferUserKeys : true;
  const preferredTextProvider = VALID_PREFERRED_TEXT_PROVIDERS.includes(obj.preferredTextProvider as PreferredTextProvider)
    ? (obj.preferredTextProvider as PreferredTextProvider)
    : 'auto';
  const preferredImageProvider = VALID_PREFERRED_IMAGE_PROVIDERS.includes(obj.preferredImageProvider as PreferredImageProvider)
    ? (obj.preferredImageProvider as PreferredImageProvider)
    : 'auto';

  const rawKeys = obj.keys && typeof obj.keys === 'object' && !Array.isArray(obj.keys)
    ? (obj.keys as Record<string, unknown>)
    : {};
  const keys = createEmptyUserProviderKeys();
  for (const field of USER_PROVIDER_KEY_FIELDS) {
    keys[field] = sanitizeProviderKeyInput(rawKeys[field], field);
  }

  return {
    preferUserKeys,
    preferredTextProvider,
    preferredImageProvider,
    keys,
  };
}

export function listConfiguredUserProviders(keys: UserProviderKeysMap): string[] {
  const active: string[] = [];
  if (keys.geminiApiKey) active.push('google-gemini');
  if (keys.groqApiKey) active.push('groq');
  if (keys.cerebrasApiKey) active.push('cerebras');
  if (keys.cloudflareApiToken && keys.cloudflareAccountId) active.push('cloudflare-workers-ai');
  if (keys.openrouterApiKey) active.push('openrouter');
  if (keys.nvidiaApiKey) active.push('nvidia-nim');
  if (keys.mistralApiKey) active.push('mistral');
  if (keys.cohereApiKey) active.push('cohere');
  if (keys.huggingfaceApiKey) active.push('huggingface');
  if (keys.githubModelsToken) active.push('github-models');
  if (keys.stabilityApiKey) active.push('stability-ai');
  if (keys.braveApiKey) active.push('brave-search');
  if (keys.metaApiKey) active.push('meta-model-api');
  if (keys.lmStudioEndpoint) active.push('lm-studio');
  return active;
}

export function hasAnyNonEmptyUserKey(keys: UserProviderKeysMap): boolean {
  return USER_PROVIDER_KEY_FIELDS.some((field) => keys[field].length > 0);
}

function getKeyInfoForProviderId(
  providerId: string,
  keys: UserProviderKeysMap,
): { apiKey?: string; accountId?: string; endpointUrl?: string } | null {
  switch (providerId) {
    case 'google-gemini':
      return keys.geminiApiKey ? { apiKey: keys.geminiApiKey } : null;
    case 'groq':
      return keys.groqApiKey ? { apiKey: keys.groqApiKey } : null;
    case 'cerebras':
      return keys.cerebrasApiKey ? { apiKey: keys.cerebrasApiKey } : null;
    case 'cloudflare-workers-ai':
      return keys.cloudflareApiToken
        ? { apiKey: keys.cloudflareApiToken, ...(keys.cloudflareAccountId ? { accountId: keys.cloudflareAccountId } : {}) }
        : null;
    case 'openrouter':
      return keys.openrouterApiKey ? { apiKey: keys.openrouterApiKey } : null;
    case 'nvidia-nim':
      return keys.nvidiaApiKey ? { apiKey: keys.nvidiaApiKey } : null;
    case 'mistral':
      return keys.mistralApiKey ? { apiKey: keys.mistralApiKey } : null;
    case 'cohere':
      return keys.cohereApiKey ? { apiKey: keys.cohereApiKey } : null;
    case 'huggingface':
      return keys.huggingfaceApiKey ? { apiKey: keys.huggingfaceApiKey } : null;
    case 'github-models':
      return keys.githubModelsToken ? { apiKey: keys.githubModelsToken } : null;
    case 'stability-ai':
      return keys.stabilityApiKey ? { apiKey: keys.stabilityApiKey } : null;
    case 'meta-model-api':
      return keys.metaApiKey ? { apiKey: keys.metaApiKey } : null;
    case 'lm-studio':
      return keys.lmStudioEndpoint || keys.lmStudioApiToken
        ? {
            ...(keys.lmStudioEndpoint ? { endpointUrl: keys.lmStudioEndpoint } : {}),
            ...(keys.lmStudioApiToken ? { apiKey: keys.lmStudioApiToken } : {}),
          }
        : null;
    default:
      return null;
  }
}

export class UserProviderKeyVaultManager {
  private authReady = false;
  private user: UserProviderVaultUser | null = null;
  private status: UserProviderVaultStatus = 'idle';
  private data: UserProviderVaultData = createDefaultUserProviderVaultData();
  private serverMetadata: ServerProviderVaultSummary | null = null;
  private lastSyncedAtIso: string | null = null;
  private lastError: string | null = null;
  private transport: UserProviderVaultTransport | null = null;
  private serverTransport: ServerProviderVaultTransport | null = null;
  private listeners = new Set<() => void>();
  private cachedSnapshot: UserProviderVaultSnapshot | null = null;
  private authGeneration = 0;

  private emit(): void {
    this.cachedSnapshot = null;
    for (const listener of this.listeners) {
      listener();
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isServerVaultActive(): boolean {
    return Boolean(this.serverTransport && this.user);
  }

  private applyServerSummary(summary: ServerProviderVaultSummary): void {
    this.data = {
      preferUserKeys: typeof summary.preferences?.preferUserKeys === 'boolean' ? summary.preferences.preferUserKeys : true,
      preferredTextProvider: VALID_PREFERRED_TEXT_PROVIDERS.includes(summary.preferences?.preferredTextProvider)
        ? summary.preferences.preferredTextProvider
        : 'auto',
      preferredImageProvider: VALID_PREFERRED_IMAGE_PROVIDERS.includes(summary.preferences?.preferredImageProvider)
        ? summary.preferences.preferredImageProvider
        : 'auto',
      // In server-vault mode, secret material is NEVER held or rehydrated in browser JS memory.
      keys: createEmptyUserProviderKeys(),
    };
    this.serverMetadata = {
      hasVault: Boolean(summary.hasVault),
      preferences: {
        preferUserKeys: this.data.preferUserKeys,
        preferredTextProvider: this.data.preferredTextProvider,
        preferredImageProvider: this.data.preferredImageProvider,
      },
      configuredProviders: Array.isArray(summary.configuredProviders) ? [...summary.configuredProviders] : [],
      configuredFields: Array.isArray(summary.configuredFields) ? [...summary.configuredFields] : [],
      hasPersonalGeminiKey: Boolean(summary.hasPersonalGeminiKey),
      updatedAt: summary.updatedAt ?? null,
    };
    this.status = 'synced';
    this.lastSyncedAtIso = summary.updatedAt ?? new Date().toISOString();
    this.lastError = null;
    this.emit();
  }

  public getSnapshot(): UserProviderVaultSnapshot {
    if (!this.cachedSnapshot) {
      const serverActive = Boolean(this.serverTransport && this.user);
      const localConfiguredFields = USER_PROVIDER_KEY_FIELDS.filter((field) => this.data.keys[field].length > 0);
      this.cachedSnapshot = {
        authReady: this.authReady,
        user: this.user ? { ...this.user } : null,
        status: this.status,
        preferUserKeys: this.data.preferUserKeys,
        preferredTextProvider: this.data.preferredTextProvider,
        preferredImageProvider: this.data.preferredImageProvider,
        keys: serverActive ? createEmptyUserProviderKeys() : { ...this.data.keys },
        configuredProviders: serverActive && this.serverMetadata
          ? [...this.serverMetadata.configuredProviders]
          : listConfiguredUserProviders(this.data.keys),
        configuredFields: serverActive && this.serverMetadata
          ? [...this.serverMetadata.configuredFields]
          : localConfiguredFields,
        hasPersonalGeminiKey: serverActive && this.serverMetadata
          ? this.serverMetadata.hasPersonalGeminiKey
          : this.data.keys.geminiApiKey.length > 0,
        serverVaultActive: serverActive,
        lastSyncedAtIso: this.lastSyncedAtIso,
        lastError: this.lastError,
      };
    }
    return this.cachedSnapshot;
  }

  public setTransport(transport: UserProviderVaultTransport | null): void {
    this.transport = transport;
  }

  public setServerTransport(transport: ServerProviderVaultTransport | null): void {
    this.serverTransport = transport;
    if (!transport) {
      this.serverMetadata = null;
    } else if (this.user) {
      this.data.keys = createEmptyUserProviderKeys();
    }
    this.emit();
  }

  public async setUser(nextUser: UserProviderVaultUser | null): Promise<void> {
    this.authReady = true;
    const prevUid = this.user?.uid ?? null;
    const nextUid = nextUser?.uid ?? null;

    if (!nextUser) {
      this.authGeneration += 1;
      this.user = null;
      this.status = 'idle';
      this.serverMetadata = null;
      // Strictly wipe previous account keys from memory on sign-out.
      this.data = createDefaultUserProviderVaultData();
      this.lastSyncedAtIso = null;
      this.lastError = null;
      this.emit();
      return;
    }

    const switchingUsers = prevUid !== null && prevUid !== nextUid;
    const sessionDraft = switchingUsers ? null : { ...this.data, keys: { ...this.data.keys } };
    if (switchingUsers) {
      this.data = createDefaultUserProviderVaultData();
      this.serverMetadata = null;
    }

    this.user = { ...nextUser };
    this.lastError = null;

    if (this.serverTransport) {
      const gen = ++this.authGeneration;
      this.status = 'loading';
      this.emit();
      try {
        const draftSecrets: Partial<UserProviderKeysMap> = {};
        if (sessionDraft && hasAnyNonEmptyUserKey(sessionDraft.keys)) {
          for (const field of USER_PROVIDER_KEY_FIELDS) {
            if (sessionDraft.keys[field]) {
              draftSecrets[field] = sessionDraft.keys[field];
            }
          }
        }
        // Wipe local secret draft immediately before/after pushing so memory holds zero secrets.
        this.data.keys = createEmptyUserProviderKeys();
        let summary = await this.serverTransport.fetchMetadata(nextUser.uid);
        if (gen !== this.authGeneration) return;
        if (Object.keys(draftSecrets).length > 0) {
          summary = await this.serverTransport.savePartial(nextUser.uid, {
            preferences: {
              preferUserKeys: summary?.preferences.preferUserKeys ?? sessionDraft?.preferUserKeys ?? true,
              preferredTextProvider: summary?.preferences.preferredTextProvider ?? sessionDraft?.preferredTextProvider ?? 'auto',
              preferredImageProvider: summary?.preferences.preferredImageProvider ?? sessionDraft?.preferredImageProvider ?? 'auto',
            },
            secrets: draftSecrets,
          });
          if (gen !== this.authGeneration) return;
        }
        if (summary) {
          this.applyServerSummary(summary);
        } else {
          this.applyServerSummary({
            hasVault: false,
            preferences: { preferUserKeys: true, preferredTextProvider: 'auto', preferredImageProvider: 'auto' },
            configuredProviders: [],
            configuredFields: [],
            hasPersonalGeminiKey: false,
            updatedAt: new Date().toISOString(),
          });
        }
      } catch (error) {
        if (gen !== this.authGeneration) return;
        this.status = 'error';
        this.lastError = error instanceof Error ? error.message.slice(0, 240) : 'Failed to load server provider vault.';
        this.emit();
      }
      return;
    }

    if (!this.transport) {
      this.status = hasAnyNonEmptyUserKey(this.data.keys) ? 'synced' : 'idle';
      this.emit();
      return;
    }

    const gen = ++this.authGeneration;
    this.status = 'loading';
    this.emit();

    try {
      const cloudData = await this.transport.fetchVault(nextUser.uid);
      if (gen !== this.authGeneration) return;

      if (cloudData) {
        const sanitizedCloud = sanitizeUserProviderVaultData(cloudData);
        // Merge any unsaved pre-login session draft keys only where cloud key is empty.
        let needsPush = false;
        if (sessionDraft && hasAnyNonEmptyUserKey(sessionDraft.keys)) {
          for (const field of USER_PROVIDER_KEY_FIELDS) {
            if (!sanitizedCloud.keys[field] && sessionDraft.keys[field]) {
              sanitizedCloud.keys[field] = sessionDraft.keys[field];
              needsPush = true;
            }
          }
        }
        this.data = sanitizedCloud;
        this.status = 'synced';
        this.lastSyncedAtIso = new Date().toISOString();
        this.lastError = null;
        this.emit();
        if (needsPush) {
          await this.persistCurrentVault();
        }
      } else {
        // First time this Google account opens the vault: persist any session keys if present.
        if (sessionDraft && hasAnyNonEmptyUserKey(sessionDraft.keys)) {
          this.data = sanitizeUserProviderVaultData(sessionDraft);
          this.emit();
          await this.persistCurrentVault();
        } else {
          this.data = createDefaultUserProviderVaultData();
          this.status = 'synced';
          this.lastSyncedAtIso = new Date().toISOString();
          this.emit();
        }
      }
    } catch (error) {
      if (gen !== this.authGeneration) return;
      this.status = 'error';
      this.lastError = error instanceof Error ? error.message.slice(0, 240) : 'Failed to load account API keys.';
      this.emit();
    }
  }

  public async saveVault(partial: Partial<Omit<UserProviderVaultData, 'keys'>> & { keys?: Partial<UserProviderKeysMap> }): Promise<{ ok: boolean; error?: string }> {
    if (this.serverTransport && this.user) {
      const gen = this.authGeneration;
      const uid = this.user.uid;
      const preferUserKeys = typeof partial.preferUserKeys === 'boolean' ? partial.preferUserKeys : this.data.preferUserKeys;
      const preferredTextProvider = VALID_PREFERRED_TEXT_PROVIDERS.includes(partial.preferredTextProvider as PreferredTextProvider)
        ? (partial.preferredTextProvider as PreferredTextProvider)
        : this.data.preferredTextProvider;
      const preferredImageProvider = VALID_PREFERRED_IMAGE_PROVIDERS.includes(partial.preferredImageProvider as PreferredImageProvider)
        ? (partial.preferredImageProvider as PreferredImageProvider)
        : this.data.preferredImageProvider;

      // Blank fields leave existing server-side encrypted credentials unchanged.
      const nonEmptySecrets: Partial<UserProviderKeysMap> = {};
      if (partial.keys) {
        for (const field of USER_PROVIDER_KEY_FIELDS) {
          const cleaned = sanitizeProviderKeyInput(partial.keys[field], field);
          if (cleaned.length > 0) {
            nonEmptySecrets[field] = cleaned;
          }
        }
      }

      this.status = 'saving';
      this.lastError = null;
      this.emit();
      try {
        const updatedSummary = await this.serverTransport.savePartial(uid, {
          preferences: {
            preferUserKeys,
            preferredTextProvider,
            preferredImageProvider,
          },
          secrets: nonEmptySecrets,
        });
        if (gen === this.authGeneration) {
          this.applyServerSummary(updatedSummary);
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message.slice(0, 240) : 'Failed to save provider vault.';
        if (gen === this.authGeneration) {
          this.status = 'error';
          this.lastError = msg;
          this.emit();
        }
        return { ok: false, error: msg };
      }
    }

    const merged = sanitizeUserProviderVaultData({
      preferUserKeys: partial.preferUserKeys ?? this.data.preferUserKeys,
      preferredTextProvider: partial.preferredTextProvider ?? this.data.preferredTextProvider,
      preferredImageProvider: partial.preferredImageProvider ?? this.data.preferredImageProvider,
      keys: {
        ...this.data.keys,
        ...(partial.keys ?? {}),
      },
    });
    this.data = merged;
    this.lastError = null;
    this.emit();

    if (!this.user || !this.transport) {
      return { ok: true };
    }
    return this.persistCurrentVault();
  }

  public async removeProvider(providerId: string): Promise<{ ok: boolean; error?: string }> {
    if (this.serverTransport && this.user) {
      const gen = this.authGeneration;
      this.status = 'saving';
      this.lastError = null;
      this.emit();
      try {
        const summary = await this.serverTransport.removeProvider(this.user.uid, providerId);
        if (gen === this.authGeneration) {
          this.applyServerSummary(summary);
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message.slice(0, 240) : 'Failed to remove provider credential.';
        if (gen === this.authGeneration) {
          this.status = 'error';
          this.lastError = msg;
          this.emit();
        }
        return { ok: false, error: msg };
      }
    }

    const entry = PROVIDER_CREDENTIAL_CATALOG.find((item) => item.id === providerId);
    if (!entry) {
      return { ok: false, error: 'Unknown provider identifier.' };
    }
    const nextKeys = { ...this.data.keys };
    nextKeys[entry.keyField] = '';
    if (entry.accountField) {
      nextKeys[entry.accountField] = '';
    }
    this.data = { ...this.data, keys: nextKeys };
    this.lastError = null;
    this.emit();
    if (!this.user || !this.transport) return { ok: true };
    return this.persistCurrentVault();
  }

  private async persistCurrentVault(): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.transport) return { ok: true };
    const gen = this.authGeneration;
    const uid = this.user.uid;
    const snapshotToSave = sanitizeUserProviderVaultData(this.data);
    this.status = 'saving';
    this.emit();
    try {
      await this.transport.saveVault(uid, snapshotToSave);
      if (gen === this.authGeneration) {
        this.status = 'synced';
        this.lastSyncedAtIso = new Date().toISOString();
        this.lastError = null;
        this.emit();
      }
      return { ok: true };
    } catch (error) {
      const msg = error instanceof Error ? error.message.slice(0, 240) : 'Failed to save account API keys.';
      if (gen === this.authGeneration) {
        this.status = 'error';
        this.lastError = msg;
        this.emit();
      }
      return { ok: false, error: msg };
    }
  }

  public async clearAllKeys(): Promise<{ ok: boolean; error?: string }> {
    if (this.serverTransport && this.user) {
      const gen = this.authGeneration;
      this.status = 'saving';
      this.lastError = null;
      this.emit();
      try {
        const summary = await this.serverTransport.clearVault(this.user.uid);
        if (gen === this.authGeneration) {
          this.applyServerSummary(summary);
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message.slice(0, 240) : 'Failed to clear server provider vault.';
        if (gen === this.authGeneration) {
          this.status = 'error';
          this.lastError = msg;
          this.emit();
        }
        return { ok: false, error: msg };
      }
    }

    this.data = createDefaultUserProviderVaultData();
    this.lastError = null;
    this.emit();
    if (!this.user || !this.transport) return { ok: true };
    const gen = this.authGeneration;
    this.status = 'saving';
    this.emit();
    try {
      await this.transport.clearVault(this.user.uid);
      if (gen === this.authGeneration) {
        this.status = 'synced';
        this.lastSyncedAtIso = new Date().toISOString();
        this.lastError = null;
        this.emit();
      }
      return { ok: true };
    } catch (error) {
      const msg = error instanceof Error ? error.message.slice(0, 240) : 'Failed to clear account API keys.';
      if (gen === this.authGeneration) {
        this.status = 'error';
        this.lastError = msg;
        this.emit();
      }
      return { ok: false, error: msg };
    }
  }

  /**
   * Build compact, route-scoped headers for local session/compatibility mode ONLY.
   * When server vault mode is active, returns `{}` so secrets NEVER traverse HTTP headers.
   */
  public buildHeadersForRoute(route: string): Record<string, string> {
    if (this.isServerVaultActive()) {
      return {};
    }

    const cleanRoute = route.split('?', 1)[0] ?? '';
    const isAiOrMediaRoute =
      cleanRoute.startsWith('/api/ai/') ||
      cleanRoute.startsWith('/api/images/') ||
      cleanRoute.startsWith('/v1/generations');
    if (!isAiOrMediaRoute) return {};

    const keys = this.data.keys;
    const headers: Record<string, string> = {};

    if (!this.data.preferUserKeys) {
      headers['X-Mungil-Prefer-User-Keys'] = 'false';
    }

    const isGeminiRoute =
      cleanRoute === '/api/images/gemini' ||
      cleanRoute.startsWith('/api/ai/video') ||
      cleanRoute === '/api/ai/music' ||
      cleanRoute === '/api/ai/playable-world/session' ||
      cleanRoute === '/api/ai/decisions' ||
      cleanRoute === '/api/ai/guide' ||
      cleanRoute.startsWith('/v1/generations');

    if (isGeminiRoute && keys.geminiApiKey) {
      headers['X-Mungil-Gemini-Key'] = keys.geminiApiKey;
    }

    if (cleanRoute === '/api/ai/web/search' && keys.braveApiKey) {
      headers['X-Mungil-Search-Key'] = keys.braveApiKey;
    }

    if (cleanRoute.startsWith('/v1/generations') && keys.metaApiKey) {
      headers['X-Meta-Api-Key'] = keys.metaApiKey;
    }

    const isMultiProviderRoute =
      cleanRoute === '/api/ai/providers' ||
      cleanRoute === '/api/ai/prompt-director' ||
      cleanRoute === '/api/images/generate' ||
      cleanRoute.startsWith('/v1/generations');

    if (isMultiProviderRoute) {
      const compactVault: Partial<UserProviderKeysMap> = {};
      for (const field of USER_PROVIDER_KEY_FIELDS) {
        const val = keys[field];
        if (val) compactVault[field] = val;
      }
      if (Object.keys(compactVault).length > 0) {
        const encoded = JSON.stringify(compactVault);
        if (encoded.length <= 6144) {
          headers['X-Mungil-Provider-Keys'] = encoded;
        }
      }

      if (cleanRoute === '/api/ai/prompt-director' && this.data.preferredTextProvider !== 'auto') {
        const chosen = getKeyInfoForProviderId(this.data.preferredTextProvider, keys);
        if (chosen?.apiKey || chosen?.endpointUrl) {
          headers['X-Mungil-AI-Provider'] = this.data.preferredTextProvider;
          if (chosen.apiKey) headers['X-Mungil-AI-Key'] = chosen.apiKey;
          if (chosen.accountId) headers['X-Mungil-AI-Account'] = chosen.accountId;
          if (chosen.endpointUrl) headers['X-Mungil-AI-Endpoint'] = chosen.endpointUrl;
        }
      }
    }

    return headers;
  }
}

export const userProviderKeyVault = new UserProviderKeyVaultManager();

