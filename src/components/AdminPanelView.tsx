import React, { useEffect, useMemo, useState } from 'react';
import { Crown, RefreshCw, Search, ShieldAlert, ShieldCheck, Users, X } from 'lucide-react';
import {
  adminUpdateSubscriber,
  AdminSubscriberRow,
  listAllSubscribers,
} from '../lib/firestoreService';
import { SubscriptionPlan, SubscriptionStatus, UserRole } from '../types/caderno';

interface AdminPanelViewProps {
  onNotify: (msg: string) => void;
}

const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  trial: 'Teste (30d)',
  pro: 'Produtor Pro',
  cooperative: 'Cooperativa',
};

const STATUS_LABELS: Record<SubscriptionStatus, string> = {
  trialing: 'Em Teste',
  active: 'Ativa',
  past_due: 'Pendente',
  suspended: 'Suspensa',
};

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({ onNotify }) => {
  const [subscribers, setSubscribers] = useState<AdminSubscriberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<AdminSubscriberRow | null>(null);
  const [plan, setPlan] = useState<SubscriptionPlan>('pro');
  const [status, setStatus] = useState<SubscriptionStatus>('active');
  const [role, setRole] = useState<UserRole>('user');
  const [expiresAt, setExpiresAt] = useState('');
  const [maxEntries, setMaxEntries] = useState(5000);
  const [adminNotes, setAdminNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const list = await listAllSubscribers();
      setSubscribers(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const stats = useMemo(() => {
    const total = subscribers.length;
    const active = subscribers.filter((s) => s.subscriptionStatus === 'active').length;
    const trialing = subscribers.filter((s) => s.subscriptionStatus === 'trialing').length;
    const suspended = subscribers.filter((s) => s.subscriptionStatus === 'suspended').length;
    return { total, active, trialing, suspended };
  }, [subscribers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return subscribers;
    return subscribers.filter(
      (s) =>
        s.displayName.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.farmName || '').toLowerCase().includes(q)
    );
  }, [subscribers, search]);

  const openEditor = (row: AdminSubscriberRow) => {
    setEditing(row);
    setPlan(row.subscriptionPlan);
    setStatus(row.subscriptionStatus);
    setRole(row.role);
    setExpiresAt(row.expiresAt || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setMaxEntries(row.maxEntries ?? 5000);
    setAdminNotes(row.adminNotes || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await adminUpdateSubscriber(editing.uid, {
        subscriptionPlan: plan,
        subscriptionStatus: status,
        role,
        expiresAt,
        maxEntries,
        adminNotes,
      });
      setSubscribers((prev) =>
        prev.map((item) =>
          item.uid === editing.uid
            ? {
                ...item,
                subscriptionPlan: plan,
                subscriptionStatus: status,
                role,
                expiresAt,
                maxEntries,
                adminNotes,
              }
            : item
        )
      );
      setEditing(null);
      onNotify('Assinatura e acessos atualizados.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            Painel Administrativo — Assinaturas e Acessos
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Gerencie clientes, planos comerciais, prazos e bloqueios em tempo real
          </p>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          disabled={loading}
          className="min-h-[42px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141b17] text-xs font-semibold inline-flex items-center gap-2 self-start"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Atualizar Lista
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Total de Contas</span>
            <Users className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Assinaturas Ativas</span>
            <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
            {stats.active}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Em Teste (Trial)</span>
            <Crown className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num">{stats.trialing}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Suspensos</span>
            <ShieldAlert className="h-4 w-4 text-red-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-red-600 dark:text-red-400">
            {stats.suspended}
          </p>
        </div>
      </div>

      {/* Busca */}
      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar cliente por nome, e-mail ou propriedade..."
          className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] text-sm"
        />
      </div>

      {/* Lista de Assinantes */}
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-stone-500">Carregando assinantes...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-stone-500">Nenhum usuário encontrado.</div>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {filtered.map((row) => (
              <div
                key={row.uid}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                      {row.displayName}
                    </p>
                    {row.role === 'admin' && (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Admin
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                    {row.email || row.uid} · {row.farmName || 'Propriedade não informada'}
                  </p>
                  <p className="text-xs text-stone-600 dark:text-stone-300 mt-1">
                    {PLAN_LABELS[row.subscriptionPlan]} ·{' '}
                    <span
                      className={
                        row.subscriptionStatus === 'suspended'
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : row.subscriptionStatus === 'active'
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : 'text-amber-600 dark:text-amber-400 font-semibold'
                      }
                    >
                      {STATUS_LABELS[row.subscriptionStatus]}
                    </span>
                    {row.expiresAt ? (
                      <span className="font-mono-num text-stone-500"> · Vence {row.expiresAt}</span>
                    ) : null}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openEditor(row)}
                  className="min-h-[42px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap self-start sm:self-center"
                >
                  Gerenciar Acesso
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de Edição de Assinatura */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141b17] border border-stone-200 dark:border-stone-800 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">{editing.displayName}</h3>
                <p className="text-xs text-stone-500">{editing.email || editing.uid}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Plano</label>
                <select
                  value={plan}
                  onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
                  className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm"
                >
                  <option value="trial">Teste (Trial)</option>
                  <option value="pro">Produtor Pro</option>
                  <option value="cooperative">Cooperativa</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status de Acesso</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SubscriptionStatus)}
                  className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm"
                >
                  <option value="trialing">Em Teste</option>
                  <option value="active">Ativa</option>
                  <option value="past_due">Pendente</option>
                  <option value="suspended">Suspensa (Bloqueado)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Validade</label>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Papel</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm"
                >
                  <option value="user">Produtor</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setStatus('active');
                  setExpiresAt(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
                }}
                className="flex-1 min-h-[38px] rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium"
              >
                +30 dias Ativo
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatus('active');
                  setExpiresAt(new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10));
                }}
                className="flex-1 min-h-[38px] rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium"
              >
                +1 ano Ativo
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Limite de Registros</label>
              <input
                type="number"
                min={10}
                max={500000}
                value={maxEntries}
                onChange={(e) => setMaxEntries(Number(e.target.value) || 500)}
                className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Observações Internas</label>
              <input
                type="text"
                maxLength={300}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Notas de pagamento ou suporte..."
                className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="min-h-[44px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                {saving ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
