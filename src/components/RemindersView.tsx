import React, { useState } from 'react';
import { Bell, BellRing, Check, Clock, Plus, Trash2 } from 'lucide-react';
import { PushPermissionState } from '../hooks/usePushNotifications';
import { createFieldReminder, deleteFieldReminder, updateFieldReminder } from '../lib/firestoreService';
import { FieldReminder, SCHEMA_LIMITS } from '../types/caderno';

interface RemindersViewProps {
  userId: string;
  reminders: FieldReminder[];
  permission: PushPermissionState;
  onRequestPermission: () => Promise<PushPermissionState>;
  onTestPush: (title: string, body: string) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

export const RemindersView: React.FC<RemindersViewProps> = ({
  userId,
  reminders,
  permission,
  onRequestPermission,
  onTestPush,
  onNotify,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [titulo, setTitulo] = useState('');
  const [cultura, setCultura] = useState('');
  const [setor, setSetor] = useState('');
  const [dueDate, setDueDate] = useState(todayIso);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) return;
    setSaving(true);
    try {
      await createFieldReminder(userId, {
        titulo,
        cultura,
        setor,
        dueDate,
        notifyPush: true,
        notes,
      });
      setTitulo('');
      setCultura('');
      setSetor('');
      setNotes('');
      onNotify('Lembrete agendado.');
    } finally {
      setSaving(false);
    }
  };

  const handlePostpone = async (rem: FieldReminder) => {
    const base = new Date(`${rem.dueDate}T12:00:00`);
    const next = Number.isNaN(base.getTime()) ? new Date() : base;
    next.setDate(next.getDate() + 3);
    await updateFieldReminder(userId, rem.id, {
      dueDate: next.toISOString().slice(0, 10),
      status: 'pendente',
    });
    onNotify('Lembrete adiado em 3 dias.');
  };

  const handleComplete = async (rem: FieldReminder) => {
    await updateFieldReminder(userId, rem.id, { status: 'concluido' });
    onNotify('Lembrete concluído.');
  };

  const pending = reminders.filter((r) => r.status !== 'concluido');
  const completed = reminders.filter((r) => r.status === 'concluido');

  return (
    <div className="space-y-6">
      {/* Push Notification Card */}
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400">
            <BellRing className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Notificações Push de Campo
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {permission === 'granted'
                ? 'Notificações ativadas neste dispositivo para colheitas, irrigação e adubação.'
                : permission === 'denied'
                ? 'Permissão bloqueada no navegador. Libere nas configurações do site para receber alertas.'
                : permission === 'unsupported'
                ? 'Seu navegador atual não suporta notificações push nativas.'
                : 'Ative os alertas no celular para ser avisado no dia certo de colher ou adubar.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {permission === 'granted' ? (
            <button
              type="button"
              onClick={async () => {
                const ok = await onTestPush(
                  'AgroCaderno — Alerta de Teste',
                  'Seus lembretes push de plantio e colheita estão funcionando.'
                );
                onNotify(ok ? 'Notificação de teste enviada!' : 'Não foi possível disparar a notificação.');
              }}
              className="min-h-[42px] px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
            >
              Testar Push
            </button>
          ) : permission !== 'unsupported' ? (
            <button
              type="button"
              onClick={async () => {
                const res = await onRequestPermission();
                if (res === 'granted') {
                  onNotify('Notificações push ativadas!');
                }
              }}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              Ativar Notificações
            </button>
          ) : null}
        </div>
      </div>

      {/* Novo Lembrete */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-5 space-y-4"
      >
        <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
          Agendar Novo Lembrete
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            maxLength={SCHEMA_LIMITS.REMINDER_TITULO_MAX}
            placeholder="Ex.: Adubação de cobertura, Colheita..."
            required
            className="sm:col-span-2 min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
          />
          <input
            type="text"
            value={cultura}
            onChange={(e) => setCultura(e.target.value)}
            maxLength={SCHEMA_LIMITS.CULTURA_MAX}
            placeholder="Cultura (opcional)"
            className="min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
          />
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            required
            className="min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 text-sm font-mono-num"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={setor}
            onChange={(e) => setSetor(e.target.value)}
            maxLength={SCHEMA_LIMITS.SETOR_MAX}
            placeholder="Setor (ex.: 2, Ito)"
            className="sm:w-40 min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={SCHEMA_LIMITS.REMINDER_NOTES_MAX}
            placeholder="Observação rápida..."
            className="flex-1 min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Agendar
          </button>
        </div>
      </form>

      {/* Lista de Pendentes */}
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
          <h3 className="text-sm font-bold">Lembretes Pendentes ({pending.length})</h3>
        </div>
        {pending.length === 0 ? (
          <div className="p-8 text-center text-sm text-stone-500 dark:text-stone-400">
            <Bell className="h-6 w-6 mx-auto mb-2 text-stone-400" />
            Nenhum lembrete pendente. Novos plantios podem gerar lembretes automáticos de colheita.
          </div>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {pending.map((rem) => {
              const overdue = rem.dueDate < todayIso;
              const isToday = rem.dueDate === todayIso;
              return (
                <div
                  key={rem.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                        {rem.titulo}
                      </p>
                      {(overdue || isToday) && (
                        <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                          {overdue ? 'Atrasado' : 'Hoje'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      <span className="font-mono-num">{rem.dueDate}</span>
                      {rem.cultura ? ` · ${rem.cultura}` : ''}
                      {rem.setor ? ` · Setor ${rem.setor}` : ''}
                      {rem.notes ? ` · ${rem.notes}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePostpone(rem)}
                      className="min-h-[40px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 inline-flex items-center gap-1"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      +3d
                    </button>
                    <button
                      type="button"
                      onClick={() => handleComplete(rem)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 inline-flex items-center gap-1"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Concluir
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteFieldReminder(userId, rem.id)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      aria-label="Excluir lembrete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {completed.length > 0 && (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] overflow-hidden">
          <div className="px-5 py-3 border-b border-stone-200 dark:border-stone-800">
            <h3 className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Concluídos ({completed.length})
            </h3>
          </div>
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {completed.slice(0, 10).map((rem) => (
              <div key={rem.id} className="px-5 py-3 flex items-center justify-between text-xs text-stone-500">
                <span className="line-through truncate">{rem.titulo}</span>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono-num">{rem.dueDate}</span>
                  <button
                    type="button"
                    onClick={() => deleteFieldReminder(userId, rem.id)}
                    className="text-stone-400 hover:text-red-600 p-1"
                    aria-label="Remover"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
