import React, { useState } from 'react';
import { Database, KeyRound, LogOut, Moon, Sun, Trash2, X } from 'lucide-react';
import { firebaseProjectInfo, sendPasswordReset } from '../lib/firebase';
import { updateUserProfileSettings } from '../lib/firestoreService';
import { SCHEMA_LIMITS, UserAccount } from '../types/caderno';
import { PWAInstallButton } from './PWAInstallButton';

interface AccountModalProps {
  open: boolean;
  account: UserAccount;
  email: string | null;
  darkMode: boolean;
  onToggleDark: () => void;
  onClose: () => void;
  onAccountUpdated: (patch: Partial<UserAccount>) => void;
  onClearDatabase: () => void;
  onSignOut: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  account,
  email,
  darkMode,
  onToggleDark,
  onClose,
  onAccountUpdated,
  onClearDatabase,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(account.displayName);
  const [farmName, setFarmName] = useState(account.farmName || '');
  const [saving, setSaving] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateUserProfileSettings(account.uid, { displayName, farmName });
      onAccountUpdated({ displayName, farmName });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email) return;
    await sendPasswordReset(email);
    setResetSent(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141b17] border border-stone-200 dark:border-stone-800 p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <h3 className="text-base font-bold">Minha Conta e Firebase</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 truncate">{email || account.uid}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-500"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span>
              Plano: <strong className="uppercase">{account.subscriptionPlan}</strong> · {account.subscriptionStatus}
            </span>
            {account.expiresAt && (
              <span className="font-mono-num text-stone-500">Até {account.expiresAt}</span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200/70 dark:border-stone-800">
            <Database className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span className="truncate font-mono-num">
              Firebase: {firebaseProjectInfo.projectId}
            </span>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Seu Nome</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
              required
              className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nome da Propriedade / Lote</label>
            <input
              type="text"
              value={farmName}
              onChange={(e) => setFarmName(e.target.value)}
              maxLength={SCHEMA_LIMITS.FARM_NAME_MAX}
              placeholder="Ex.: Sítio Lote 9"
              className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[44px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            {saving ? 'Salvando...' : 'Salvar Perfil'}
          </button>
        </form>

        <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
              Aparência do Aplicativo
            </span>
            <button
              type="button"
              onClick={onToggleDark}
              className="min-h-[40px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {darkMode ? 'Modo Claro' : 'Modo Escuro'}
            </button>
          </div>
          {email && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
                Segurança da Senha
              </span>
              <button
                type="button"
                onClick={handleResetPassword}
                className="min-h-[40px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {resetSent ? 'Link enviado!' : 'Alterar Senha'}
              </button>
            </div>
          )}
          <PWAInstallButton compact />

          <div className="pt-2 border-t border-stone-200/70 dark:border-stone-800/80">
            <button
              type="button"
              onClick={() => {
                onClose();
                onClearDatabase();
              }}
              className="w-full min-h-[42px] rounded-xl border border-amber-300 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-950/40 inline-flex items-center justify-center gap-2"
            >
              <Trash2 className="h-4 w-4" />
              Limpar Toda a Base de Dados
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[44px] rounded-xl border border-red-200 dark:border-red-900/50 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center justify-center gap-2"
        >
          <LogOut className="h-4 w-4" />
          Sair da Conta
        </button>
      </div>
    </div>
  );
};
