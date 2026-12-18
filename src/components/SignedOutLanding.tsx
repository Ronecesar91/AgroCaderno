import React, { useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Camera,
  CloudOff,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sprout,
  UserPlus,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface SignedOutLandingProps {
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (payload: {
    displayName: string;
    farmName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  onPasswordReset: (email: string) => Promise<boolean>;
  isSigningIn: boolean;
  notice: string | null;
  onClearNotice: () => void;
}

type AuthMode = 'login' | 'register' | 'reset';

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  isSigningIn,
  notice,
  onClearNotice,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [farmName, setFarmName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setResetSent(false);
    onClearNotice();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearNotice();

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setLocalError('Informe seu e-mail.');
      return;
    }

    if (mode === 'reset') {
      const ok = await onPasswordReset(cleanEmail);
      setResetSent(ok);
      return;
    }

    if (password.length < 6) {
      setLocalError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    if (mode === 'register') {
      if (!displayName.trim()) {
        setLocalError('Informe seu nome completo.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('As senhas digitadas não coincidem.');
        return;
      }
      await onEmailSignUp({
        displayName: displayName.trim(),
        farmName: farmName.trim(),
        email: cleanEmail,
        password,
      });
      return;
    }

    await onEmailSignIn(cleanEmail, password);
  };

  const activeAlert = localError || notice;

  return (
    <div className="min-h-screen bg-[#f7f8f6] dark:bg-[#0c110e] text-stone-900 dark:text-stone-100 flex flex-col">
      <header className="w-full border-b border-stone-200 dark:border-stone-800 bg-white/85 dark:bg-[#141b17]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <Sprout className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight">AgroCaderno</span>
          </div>
          <div className="flex items-center gap-3">
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start lg:items-center">
          {/* Card de Autenticação (aparece primeiro no celular) */}
          <div className="lg:col-span-5 order-1 lg:order-2">
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17] p-5 sm:p-8 shadow-sm">
              <div className="flex items-center gap-3 mb-5">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 shrink-0">
                  <ShieldCheck className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold">Acesse seu Caderno</h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Entre com seu e-mail e senha cadastrados
                  </p>
                </div>
              </div>

              {mode !== 'reset' ? (
                <div
                  className="grid grid-cols-2 rounded-xl bg-stone-100 dark:bg-stone-900 p-1 mb-5"
                  role="tablist"
                  aria-label="Modo de acesso"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => switchMode('login')}
                    className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
                      mode === 'login'
                        ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Entrar
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'register'}
                    onClick={() => switchMode('register')}
                    className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
                      mode === 'register'
                        ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Criar Conta
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Voltar para o login
                </button>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                        Seu Nome
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        maxLength={120}
                        required
                        autoComplete="name"
                        placeholder="Ex.: Rone César"
                        className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                        Propriedade / Lote (opcional)
                      </label>
                      <input
                        type="text"
                        value={farmName}
                        onChange={(e) => setFarmName(e.target.value)}
                        maxLength={120}
                        placeholder="Ex.: Sítio Lote 9"
                        className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    E-mail
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoComplete="email"
                      inputMode="email"
                      placeholder="voce@exemplo.com"
                      className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 pl-10 pr-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Senha
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          Esqueci minha senha
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        minLength={6}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 pl-10 pr-11 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-lg text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Confirmar Senha
                    </label>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        placeholder="Repita sua senha"
                        className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 pl-10 pr-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>
                )}

                {activeAlert && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                    {activeAlert}
                  </div>
                )}

                {resetSent && !activeAlert && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                    Se o e-mail estiver cadastrado, enviamos um link para você redefinir sua senha.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSigningIn}
                  className="w-full min-h-[46px] rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 active:scale-[0.99] transition-all disabled:opacity-60"
                >
                  {isSigningIn
                    ? 'Aguarde...'
                    : mode === 'login'
                    ? 'Entrar no AgroCaderno'
                    : mode === 'register'
                    ? 'Criar Conta e Acessar'
                    : 'Enviar Link de Redefinição'}
                </button>
              </form>

              <div className="mt-6 pt-4 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                <span>Plano inicial gratuito (30 dias)</span>
                <span>Base 100% Firebase</span>
              </div>
            </div>
          </div>

          {/* Benefícios / Apresentação */}
          <div className="lg:col-span-7 order-2 lg:order-1 space-y-6">
            <p className="text-xs font-semibold tracking-wider uppercase text-emerald-700 dark:text-emerald-400">
              Caderno de Campo Digital · Firebase + Offline
            </p>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-stone-900 dark:text-stone-50 [text-wrap:balance]">
              Registre plantios no canteiro pelo celular, mesmo sem sinal na roça.
            </h1>
            <p className="text-base sm:text-lg text-stone-600 dark:text-stone-300 leading-relaxed max-w-2xl">
              Sistema completo em Vite + React conectado diretamente ao Firebase como base de
              dados: todos os campos do seu caderno em um toque, fotos do canteiro, relatórios
              diários e lembretes de colheita.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17]">
                <CloudOff className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold">Offline e Tempo Real</h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Preencha no campo sem internet; o Firebase sincroniza automaticamente ao reconectar.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17]">
                <Database className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold">Base de Dados no Firebase</h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Dados de cada produtor isolados no Firestore com exportação CSV sob demanda.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17]">
                <Camera className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold">Notas e Fotos do Canteiro</h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Anexe imagens direto da câmera do celular junto às observações de manejo.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141b17]">
                <BellRing className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold">Alertas Push de Colheita</h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Notificações para irrigação, adubação, replantio e ponto de colheita.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
